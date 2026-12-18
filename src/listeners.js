const COOKIE = '__Host-nbc_listener';
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const readiness = new WeakMap();
const encoder = new TextEncoder();
const keyPattern = /^NBC-[A-Za-z0-9_-]{32}$/;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}
const fail = (error, status) => json({ error }, status);

function initialize(db) {
  if (!readiness.has(db)) {
    const tables = [
      `CREATE TABLE IF NOT EXISTS listener_accounts (
        id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, access_hash TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS listener_sessions (
        token_hash TEXT PRIMARY KEY, listener_id TEXT NOT NULL REFERENCES listener_accounts(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS listener_sessions_expiry ON listener_sessions(expires_at)`,
      `CREATE INDEX IF NOT EXISTS listener_sessions_account ON listener_sessions(listener_id)`,
      `CREATE TABLE IF NOT EXISTS listener_favorites (
        listener_id TEXT NOT NULL REFERENCES listener_accounts(id) ON DELETE CASCADE,
        track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
        added_at INTEGER NOT NULL,
        PRIMARY KEY (listener_id, track_id)
      )`,
      `CREATE INDEX IF NOT EXISTS listener_favorites_track ON listener_favorites(track_id)`,
      `CREATE TABLE IF NOT EXISTS listener_saved_albums (
        listener_id TEXT NOT NULL REFERENCES listener_accounts(id) ON DELETE CASCADE,
        album_id TEXT NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
        added_at INTEGER NOT NULL,
        PRIMARY KEY (listener_id, album_id)
      )`,
      `CREATE INDEX IF NOT EXISTS listener_saved_albums_album ON listener_saved_albums(album_id)`,
      `CREATE TABLE IF NOT EXISTS listener_playlists (
        id TEXT PRIMARY KEY,
        listener_id TEXT NOT NULL REFERENCES listener_accounts(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS listener_playlists_owner ON listener_playlists(listener_id, updated_at DESC)`,
      `CREATE TABLE IF NOT EXISTS listener_playlist_tracks (
        playlist_id TEXT NOT NULL REFERENCES listener_playlists(id) ON DELETE CASCADE,
        track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
        position INTEGER NOT NULL DEFAULT 0,
        added_at INTEGER NOT NULL,
        PRIMARY KEY (playlist_id, track_id)
      )`,
      `CREATE INDEX IF NOT EXISTS listener_playlist_tracks_pl ON listener_playlist_tracks(playlist_id, position, added_at)`,
    ];
    readiness.set(db, db.batch(tables.map(sql => db.prepare(sql))).catch(error => {
      readiness.delete(db);
      throw error;
    }));
  }
  return readiness.get(db);
}
function randomToken(bytes) {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
}
function cookie(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}
function sessionToken(request) {
  const token = (request.headers.get('Cookie') || '').split(';')
    .map(v => v.trim()).find(v => v.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  return tokenPattern.test(token || '') ? token : null;
}
function usernameOf(value) {
  if (typeof value !== 'string') return '';
  const name = value.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_.-]{2,23}$/.test(name) ? name : '';
}
async function smallJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  let text = '', size = 0;
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) { await reader.cancel(); return null; }
      text += decoder.decode(value, { stream: true });
    }
    const data = JSON.parse(text + decoder.decode());
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch { return null; }
}
async function identify(db, tokenHash) {
  return db.prepare(`
    SELECT a.id, a.username FROM listener_sessions s
    JOIN listener_accounts a ON a.id=s.listener_id
    WHERE s.token_hash=? AND s.expires_at>?
  `).bind(tokenHash, Date.now()).first();
}
async function favorites(db, id) {
  const { results } = await db.prepare(
    'SELECT track_id FROM listener_favorites WHERE listener_id=? ORDER BY added_at DESC, track_id'
  ).bind(id).all();
  return (results || []).map(row => row.track_id);
}
function safeDecode(value) {
  if (typeof value !== 'string') return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
function cleanRouteId(raw) {
  const value = safeDecode(raw);
  if (!value || value.includes('..') || value.includes('\0') || value.startsWith('/')) return '';
  return value;
}
function cleanPlaylistTitle(value) {
  if (typeof value !== 'string') return '';
  const title = value.trim().replace(/\s+/g, ' ');
  if (!title || title.length > 80 || /[\u0000-\u001f\u007f]/.test(title)) return '';
  return title;
}
async function loadLibrary(db, listenerId) {
  const [albumsRes, playlistsRes, tracksRes] = await Promise.all([
    db.prepare('SELECT album_id FROM listener_saved_albums WHERE listener_id=? ORDER BY added_at DESC, album_id').bind(listenerId).all(),
    db.prepare('SELECT id, title, created_at, updated_at FROM listener_playlists WHERE listener_id=? ORDER BY updated_at DESC, created_at DESC').bind(listenerId).all(),
    db.prepare(`
      SELECT pt.playlist_id, pt.track_id
      FROM listener_playlist_tracks pt
      JOIN listener_playlists p ON p.id = pt.playlist_id
      WHERE p.listener_id = ?
      ORDER BY pt.position ASC, pt.added_at ASC
    `).bind(listenerId).all(),
  ]);
  const trackMap = new Map();
  for (const row of tracksRes.results || []) {
    if (!trackMap.has(row.playlist_id)) trackMap.set(row.playlist_id, []);
    trackMap.get(row.playlist_id).push(row.track_id);
  }
  return {
    saved_albums: (albumsRes.results || []).map(r => r.album_id),
    playlists: (playlistsRes.results || []).map(p => ({
      id: p.id,
      title: p.title,
      created_at: p.created_at,
      updated_at: p.updated_at,
      track_ids: trackMap.get(p.id) || [],
    })),
  };
}
async function startSession(db, account, previousHash, accessKey = null) {
  const token = randomToken(32), now = Date.now();
  const statements = [db.prepare('DELETE FROM listener_sessions WHERE expires_at<=?').bind(now)];
  if (previousHash) statements.push(db.prepare('DELETE FROM listener_sessions WHERE token_hash=?').bind(previousHash));
  if (accessKey) statements.push(db.prepare('INSERT INTO listener_accounts(id, username, access_hash) VALUES(?,?,?)')
    .bind(account.id, account.username, await digest(accessKey)));
  statements.push(db.prepare('INSERT INTO listener_sessions(token_hash, listener_id, expires_at) VALUES(?,?,?)')
    .bind(await digest(token), account.id, now + SESSION_SECONDS * 1000));
  await db.batch(statements);
  const data = { username: account.username, favorites: accessKey ? [] : await favorites(db, account.id) };
  if (accessKey) data.accessKey = accessKey;
  return json(data, accessKey ? 201 : 200, { 'Set-Cookie': cookie(token, SESSION_SECONDS) });
}

export async function handleListener(request, env, url) {
  const method = request.method, path = url.pathname;
  if (method !== 'GET' && request.headers.get('Origin') !== url.origin) return fail('Solicitud no autorizada.', 403);
  const db = env.DB, token = sessionToken(request);
  if (path === '/api/listener' && method === 'GET' && !token) return json({ username: null, favorites: [] });
  if (path === '/api/listener/library' && method === 'GET' && !token) return json({ saved_albums: [], playlists: [] });

  const register = path === '/api/listener/register' && method === 'POST';
  const login = path === '/api/listener/login' && method === 'POST';
  const logout = path === '/api/listener/logout' && method === 'POST';
  const remove = path === '/api/listener' && method === 'DELETE';
  const status = path === '/api/listener' && method === 'GET';
  const libraryStatus = path === '/api/listener/library' && method === 'GET';
  const favorite = path.match(/^\/api\/listener\/favorites\/([\w-]{1,100})$/);
  const savedAlbum = path.match(/^\/api\/listener\/albums\/([^/]{1,120})$/);
  const playlistsRoot = path === '/api/listener/playlists' && method === 'POST';
  const playlistItem = path.match(/^\/api\/listener\/playlists\/([^/]{1,120})$/);
  const playlistTrack = path.match(/^\/api\/listener\/playlists\/([^/]{1,120})\/tracks\/([^/]{1,120})$/);
  if (
    !register && !login && !logout && !remove && !status && !libraryStatus &&
    !(favorite && ['PUT', 'DELETE'].includes(method)) &&
    !(savedAlbum && ['PUT', 'DELETE'].includes(method)) &&
    !playlistsRoot &&
    !(playlistItem && ['PUT', 'DELETE'].includes(method)) &&
    !(playlistTrack && ['PUT', 'DELETE'].includes(method))
  ) {
    return fail('Ruta no encontrada.', 404);
  }

  if (register || login || remove) {
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    if (env.LISTENER_AUTH_LIMIT && !(await env.LISTENER_AUTH_LIMIT.limit({ key: ip })).success) {
      return json({ error: 'Demasiados intentos. Espera un minuto.' }, 429, { 'Retry-After': '60' });
    }
  }
  await initialize(db);
  const tokenHash = token ? await digest(token) : null;

  if (logout) {
    if (tokenHash) await db.prepare('DELETE FROM listener_sessions WHERE token_hash=?').bind(tokenHash).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
  }
  if (register || login) {
    const data = await smallJson(request), username = usernameOf(data?.username);
    if (!username) return fail('Usa de 3 a 24 caracteres: letras, números, puntos, guiones o guiones bajos.', 400);
    if (register) {
      try {
        return await startSession(db, { id: crypto.randomUUID(), username }, tokenHash, 'NBC-' + randomToken(24));
      } catch (error) {
        if (/UNIQUE constraint failed: listener_accounts.username/i.test(String(error?.message))) {
          return fail('Ese nombre de usuario ya está ocupado.', 409);
        }
        throw error;
      }
    }
    const key = typeof data?.accessKey === 'string' ? data.accessKey.trim() : '';
    if (!keyPattern.test(key)) return fail('Usuario o clave de acceso incorrectos.', 401);
    const account = await db.prepare('SELECT id, username FROM listener_accounts WHERE username=? AND access_hash=?')
      .bind(username, await digest(key)).first();
    if (!account) return fail('Usuario o clave de acceso incorrectos.', 401);
    return startSession(db, account, tokenHash);
  }
  const account = tokenHash ? await identify(db, tokenHash) : null;
  if (status) return json(account
    ? { username: account.username, favorites: await favorites(db, account.id) }
    : { username: null, favorites: [] });
  if (libraryStatus) return json(account
    ? await loadLibrary(db, account.id)
    : { saved_albums: [], playlists: [] });
  if (!account) return fail('Entra en tu cuenta para guardar en tu galería.', 401);
  if (remove) {
    const data = await smallJson(request);
    const key = typeof data?.accessKey === 'string' ? data.accessKey.trim() : '';
    if (!keyPattern.test(key)) return fail('La clave de acceso no coincide.', 403);
    const result = await db.prepare('DELETE FROM listener_accounts WHERE id=? AND access_hash=?')
      .bind(account.id, await digest(key)).run();
    if (!result.meta.changes) return fail('La clave de acceso no coincide.', 403);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
  }
  if (savedAlbum) {
    const albumId = cleanRouteId(savedAlbum[1]);
    if (!albumId) return fail('Álbum no válido.', 400);
    if (method === 'PUT') {
      const result = await db.prepare(`
        INSERT OR IGNORE INTO listener_saved_albums(listener_id, album_id, added_at)
        SELECT ?, id, ? FROM albums WHERE id=?
      `).bind(account.id, Date.now(), albumId).run();
      if (!result.meta.changes && !await db.prepare('SELECT id FROM albums WHERE id=?').bind(albumId).first()) {
        return fail('El álbum ya no está disponible.', 404);
      }
    } else {
      await db.prepare('DELETE FROM listener_saved_albums WHERE listener_id=? AND album_id=?').bind(account.id, albumId).run();
    }
    return json({ saved: method === 'PUT' });
  }
  if (playlistsRoot) {
    const data = await smallJson(request);
    const title = cleanPlaylistTitle(data?.title);
    if (!title) return fail('Ponle un nombre válido a la lista (máx. 80 caracteres).', 400);
    const id = crypto.randomUUID();
    const now = Date.now();
    await db.prepare('INSERT INTO listener_playlists(id, listener_id, title, created_at, updated_at) VALUES(?,?,?,?,?)')
      .bind(id, account.id, title, now, now).run();
    return json({ playlist: { id, title, created_at: now, updated_at: now, track_ids: [] } }, 201);
  }
  if (playlistItem) {
    const playlistId = cleanRouteId(playlistItem[1]);
    if (!playlistId) return fail('Lista no válida.', 400);
    const own = await db.prepare('SELECT id, title, created_at FROM listener_playlists WHERE id=? AND listener_id=?').bind(playlistId, account.id).first();
    if (!own) return fail('Lista no encontrada.', 404);
    if (method === 'PUT') {
      const data = await smallJson(request);
      const title = cleanPlaylistTitle(data?.title);
      if (!title) return fail('Ponle un nombre válido a la lista (máx. 80 caracteres).', 400);
      const now = Date.now();
      await db.prepare('UPDATE listener_playlists SET title=?, updated_at=? WHERE id=? AND listener_id=?')
        .bind(title, now, playlistId, account.id).run();
      return json({ ok: true, id: playlistId, title, updated_at: now });
    }
    await db.prepare('DELETE FROM listener_playlists WHERE id=? AND listener_id=?').bind(playlistId, account.id).run();
    return json({ ok: true });
  }
  if (playlistTrack) {
    const playlistId = cleanRouteId(playlistTrack[1]);
    const trackId = cleanRouteId(playlistTrack[2]);
    if (!playlistId || !trackId) return fail('Identificador no válido.', 400);
    const own = await db.prepare('SELECT id FROM listener_playlists WHERE id=? AND listener_id=?').bind(playlistId, account.id).first();
    if (!own) return fail('Lista no encontrada.', 404);
    const now = Date.now();
    if (method === 'PUT') {
      const posRow = await db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM listener_playlist_tracks WHERE playlist_id=?').bind(playlistId).first();
      const pos = Number(posRow?.next_pos || 0);
      const result = await db.prepare(`
        INSERT OR IGNORE INTO listener_playlist_tracks(playlist_id, track_id, position, added_at)
        SELECT ?, id, ?, ? FROM tracks WHERE id=?
      `).bind(playlistId, pos, now, trackId).run();
      if (!result.meta.changes && !await db.prepare('SELECT id FROM tracks WHERE id=?').bind(trackId).first()) {
        return fail('La canción ya no está disponible.', 404);
      }
      await db.prepare('UPDATE listener_playlists SET updated_at=? WHERE id=?').bind(now, playlistId).run();
      return json({ ok: true, added: true });
    }
    await db.prepare('DELETE FROM listener_playlist_tracks WHERE playlist_id=? AND track_id=?').bind(playlistId, trackId).run();
    await db.prepare('UPDATE listener_playlists SET updated_at=? WHERE id=?').bind(now, playlistId).run();
    return json({ ok: true, removed: true });
  }
  const trackId = favorite[1];
  if (method === 'PUT') {
    const result = await db.prepare(`
      INSERT OR IGNORE INTO listener_favorites(listener_id,track_id,added_at)
      SELECT ?, id, ? FROM tracks WHERE id=?
    `).bind(account.id, Date.now(), trackId).run();
    if (!result.meta.changes && !await db.prepare('SELECT id FROM tracks WHERE id=?').bind(trackId).first()) {
      return fail('La canción ya no está disponible.', 404);
    }
  } else {
    await db.prepare('DELETE FROM listener_favorites WHERE listener_id=? AND track_id=?').bind(account.id, trackId).run();
  }
  return json({ favorite: method === 'PUT' });
}
