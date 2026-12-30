import { handleListener } from './listeners.js';

const SESSION_COOKIE = 'nbc_session';
const DEFAULT_SESSION_DAYS = 365;
const DEFAULT_STORAGE_SOFT_LIMIT = 9 * 1024 * 1024 * 1024; // 9 GiB guardrail
const MAX_UPLOAD_BYTES = 95 * 1024 * 1024; // below Free plan 100 MB request body cap
const INITIAL_ARTISTS = ['Neggoneko', 'erizo eskizo', 'xAMMO', 'TGT', 'Perrancos', 'Dasito'];
const ARTIST_CATALOG_KEY = 'artists_catalog_initialized';
const artistSeeds = new WeakMap();
const dailyPlaysReady = new WeakMap();
const PLAY_DAY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
function formatMadridDay(date) {
  try {
    const parts = PLAY_DAY_FORMATTER.formatToParts(date);
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const d = parts.find(p => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {}
  return date.toISOString().slice(0, 10);
}
function todayKey() {
  return formatMadridDay(new Date());
}
function dayKeyOffset(daysAgo = 0) {
  const [y, m, d] = todayKey().split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - daysAgo)).toISOString().slice(0, 10);
}
function ensureDailyPlays(env) {
  let ready = dailyPlaysReady.get(env.DB);
  if (!ready) {
    ready = env.DB.batch([
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS daily_plays (day_key TEXT NOT NULL, track_id TEXT NOT NULL, plays INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY (day_key, track_id))`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_daily_plays_day ON daily_plays(day_key, plays DESC)`),
    ]).catch(error => { dailyPlaysReady.delete(env.DB); throw error; });
    dailyPlaysReady.set(env.DB, ready);
  }
  return ready;
}
async function recordTrackPlay(env, trackId) {
  const id = String(trackId || '').trim();
  if (!id || id.length > 120) return json({ error: 'ID no válido.' }, 400);
  await ensureDailyPlays(env);
  const exists = await env.DB.prepare(`SELECT id FROM tracks WHERE id=?`).bind(id).first();
  if (!exists) return json({ error: 'Canción no encontrada.' }, 404);
  const day = todayKey();
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(`
    INSERT INTO daily_plays (day_key, track_id, plays, updated_at)
    VALUES (?, ?, 1, ?)
    ON CONFLICT(day_key, track_id) DO UPDATE SET plays = daily_plays.plays + 1, updated_at = excluded.updated_at
  `).bind(day, id, now).run();
  const row = await env.DB.prepare(`SELECT plays FROM daily_plays WHERE day_key=? AND track_id=?`).bind(day, id).first();
  return json({ ok: true, track_id: id, day_key: day, plays: Number(row?.plays || 1) });
}
function ensureArtists(env) {
  let ready = artistSeeds.get(env.DB);
  if (!ready) {
    ready = (async () => {
      const initialized = await env.DB.prepare('SELECT value FROM app_settings WHERE key=?').bind(ARTIST_CATALOG_KEY).first();
      if (initialized) return;
      const existing = await env.DB.prepare('SELECT COUNT(*) AS count FROM artists').first();
      // Existing catalogs are authoritative. Only seed a genuinely empty database.
      const initial = Number(existing?.count) ? [] : INITIAL_ARTISTS;
      // The condition is also inside each statement: concurrent isolates must never reseed a managed catalog.
      await env.DB.batch([
        ...initial.map((name, index) => env.DB.prepare(
          'INSERT OR IGNORE INTO artists(name, sort_order) SELECT ?,? WHERE NOT EXISTS (SELECT 1 FROM app_settings WHERE key=?)'
        ).bind(name, index + 1, ARTIST_CATALOG_KEY)),
        env.DB.prepare('INSERT OR IGNORE INTO app_settings(key,value) VALUES(?,?)').bind(ARTIST_CATALOG_KEY, '1'),
      ]);
    })().catch(error => { artistSeeds.delete(env.DB); throw error; });
    artistSeeds.set(env.DB, ready);
  }
  return ready;
}
async function artistNames(env) {
  return ((await env.DB.prepare('SELECT name FROM artists ORDER BY sort_order,name').all()).results || []).map(a => a.name);
}
function artistName(value) {
  if (typeof value !== 'string') return '';
  const name = value.trim().replace(/\s+/g, ' ');
  return name && name.length <= 80 && !/[\u0000-\u001f\u007f]/.test(name) ? name : '';
}
async function artistNameTaken(env, name, exclude = null) {
  const key = value => value.normalize('NFKC').toLocaleLowerCase('es');
  return (await artistNames(env)).some(existing => existing !== exclude && key(existing) === key(name));
}
function artistConflict(error) {
  return /unique constraint/i.test(String(error?.message || error));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/media/')) return handleMedia(request, env, url);
      if (url.pathname === '/api/listener' || url.pathname.startsWith('/api/listener/')) return await handleListener(request, env, url);
      if (url.pathname.startsWith('/api/')) return handleApi(request, env, url);
      return env.ASSETS.fetch(request);
    } catch (error) {
      console.error(error);
      return json({ error: 'Error interno del servidor.' }, 500);
    }
  },
};

async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && request.headers.has('Origin') && request.headers.get('Origin') !== url.origin) {
    return json({ error: 'Solicitud no autorizada.' }, 403);
  }

  if (path === '/api/health' && method === 'GET') {
    return json({ ok: true, service: 'new-benifaclika-cloudflare', database: 'D1', media: 'R2' });
  }
  if (path === '/api/auth/status' && method === 'GET') {
    const session = await readSession(request, env);
    return json({ authenticated: Boolean(session && session.active !== false), can_enable: Boolean(session) });
  }
  if (path === '/api/auth/login' && method === 'POST') return login(request, env);
  if (path === '/api/auth/mode' && method === 'POST') return toggleAuthMode(request, env);
  if (path === '/api/auth/logout' && method === 'POST') return logout();
  if (path === '/api/bootstrap' && method === 'GET') return bootstrap(env);
  const playMatch = path.match(/^\/api\/tracks\/([^/]+)\/play$/);
  if (playMatch && method === 'POST') {
    const trackId = safeDecode(playMatch[1]);
    if (!trackId || trackId.includes('..') || trackId.includes('\0') || trackId.startsWith('/')) {
      return json({ error: 'ID no válido.' }, 400);
    }
    return recordTrackPlay(env, trackId);
  }

  const authenticated = await isAuthenticated(request, env);
  if (!authenticated) return json({ error: 'Inicia sesión para editar.' }, 401);
  await ensureArtists(env);

  if (path === '/api/storage' && method === 'GET') return storageStatus(env);
  if (path === '/api/storage/recount' && method === 'POST') return recountStorage(env);
  if (path === '/api/settings/messages' && method === 'PUT') return updateSiteMessages(request, env);
  if (path === '/api/settings/boost' && method === 'PUT') return updateTrackBoost(request, env);
  if (path === '/api/upload' && method === 'POST') return uploadFile(request, env, url);
  if (path === '/api/files' && method === 'DELETE') return deleteFileEndpoint(env, url);

  if (path === '/api/tracks' && method === 'POST') return createTrack(request, env);
  const trackMatch = path.match(/^\/api\/tracks\/([^/]+)$/);
  if (trackMatch && (method === 'PUT' || method === 'DELETE')) {
    const trackId = safeDecode(trackMatch[1]);
    if (!trackId || trackId.includes('..') || trackId.includes('\0') || trackId.startsWith('/')) {
      return json({ error: 'ID no válido.' }, 400);
    }
    return method === 'PUT' ? updateTrack(request, env, trackId) : deleteTrack(env, trackId);
  }

  if (path === '/api/albums' && method === 'POST') return createAlbum(request, env);
  const albumMatch = path.match(/^\/api\/albums\/([^/]+)$/);
  if (albumMatch && (method === 'PUT' || method === 'DELETE')) {
    const albumId = safeDecode(albumMatch[1]);
    if (!albumId || albumId.includes('..') || albumId.includes('\0') || albumId.startsWith('/')) {
      return json({ error: 'ID no válido.' }, 400);
    }
    return method === 'PUT' ? updateAlbum(request, env, albumId) : deleteAlbum(env, albumId);
  }

  if (path === '/api/artists' && method === 'POST') return createArtist(request, env);
  const artistMatch = path.match(/^\/api\/artists\/(.+)$/);
  if (artistMatch && (method === 'PUT' || method === 'DELETE')) {
    const name = safeDecode(artistMatch[1]);
    if (!name || name.includes('\0')) {
      return json({ error: 'Artista no válido.' }, 400);
    }
    return method === 'PUT' ? updateArtist(request, env, name) : deleteArtist(request, env, name);
  }

  return json({ error: 'Ruta no encontrada.' }, 404);
}

async function passwordVersion(env) {
  return (await sign('pwv:' + (env.ADMIN_PASSWORD || ''), env.SESSION_SECRET)).slice(0, 24);
}

async function issueSessionCookie(env, active) {
  const days = Math.max(1, Math.min(365, Number(env.SESSION_DAYS || DEFAULT_SESSION_DAYS)));
  const exp = Math.floor(Date.now() / 1000) + days * 86400;
  const pwv = await passwordVersion(env);
  const payload = b64url(JSON.stringify({ exp, pwv, active: !!active, nonce: crypto.randomUUID() }));
  const signature = await sign(payload, env.SESSION_SECRET);
  return {
    exp,
    cookie: `${SESSION_COOKIE}=${payload}.${signature}; Path=/; Max-Age=${days * 86400}; HttpOnly; Secure; SameSite=Strict`,
  };
}

async function readSession(request, env) {
  if (!env.SESSION_SECRET || !env.ADMIN_PASSWORD) return null;
  const cookies = parseCookies(request.headers.get('Cookie') || '');
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = await sign(payload, env.SESSION_SECRET);
  if (!(await safeEqual(signature, expected))) return null;
  try {
    const data = JSON.parse(fromB64url(payload));
    if (Number(data.exp) <= Math.floor(Date.now() / 1000)) return null;
    if (typeof data.pwv !== 'string' || !(await safeEqual(data.pwv, await passwordVersion(env)))) return null;
    return data;
  } catch {
    return null;
  }
}

async function login(request, env) {
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    return json({ error: 'Faltan ADMIN_PASSWORD o SESSION_SECRET en Cloudflare.' }, 503);
  }
  const body = await readJson(request);
  const supplied = String(body.password || '');
  if (!supplied || !(await safeEqual(supplied, env.ADMIN_PASSWORD))) {
    await sleep(180);
    return json({ error: 'Contraseña incorrecta.' }, 401);
  }
  const issued = await issueSessionCookie(env, true);
  const response = json({ ok: true, authenticated: true, can_enable: true, expires_at: issued.exp });
  response.headers.append('Set-Cookie', issued.cookie);
  return response;
}

async function toggleAuthMode(request, env) {
  const session = await readSession(request, env);
  if (!session) {
    const response = json({ error: 'Introduce la contraseña de editor.' }, 401);
    response.headers.append('Set-Cookie', `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`);
    return response;
  }
  const body = await readJson(request);
  const active = body.active === true;
  const issued = await issueSessionCookie(env, active);
  const response = json({ ok: true, authenticated: active, can_enable: true });
  response.headers.append('Set-Cookie', issued.cookie);
  return response;
}

function logout() {
  const response = json({ ok: true });
  response.headers.append('Set-Cookie', `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`);
  return response;
}

async function isAuthenticated(request, env) {
  const session = await readSession(request, env);
  return Boolean(session && session.active !== false);
}

async function bootstrap(env) {
  await ensureArtists(env);
  await ensureDailyPlays(env).catch(() => {});
  const day = todayKey();
  const weekStart = dayKeyOffset(6);
  const monthStart = dayKeyOffset(29);
  const [trackResult, albumResult, artistResult, settingsResult, dailyResult, weeklyResult, monthlyResult] = await Promise.all([
    env.DB.prepare(`
      SELECT t.id, t.title, t.album_id, t.track_number, t.duration_seconds,
             t.audio_key, t.cover_key, t.created_at, t.updated_at,
             ta.artist_name, ta.position
      FROM tracks t
      LEFT JOIN track_artists ta ON ta.track_id = t.id
      ORDER BY t.created_at DESC, ta.position ASC
    `).all(),
    env.DB.prepare(`SELECT id, title, cover_key, created_at, updated_at FROM albums ORDER BY created_at DESC`).all(),
    env.DB.prepare(`SELECT name, photo_key, bio, sort_order FROM artists ORDER BY sort_order, name`).all(),
    env.DB.prepare(`SELECT key, value FROM app_settings WHERE key IN ('site_messages','track_boosts')`).all().catch(() => ({ results: [] })),
    env.DB.prepare(`SELECT track_id, plays FROM daily_plays WHERE day_key=? ORDER BY plays DESC LIMIT 100`).bind(day).all().catch(() => ({ results: [] })),
    env.DB.prepare(`SELECT track_id, SUM(plays) AS plays FROM daily_plays WHERE day_key>=? GROUP BY track_id ORDER BY plays DESC LIMIT 100`).bind(weekStart).all().catch(() => ({ results: [] })),
    env.DB.prepare(`SELECT track_id, SUM(plays) AS plays FROM daily_plays WHERE day_key>=? GROUP BY track_id ORDER BY plays DESC LIMIT 100`).bind(monthStart).all().catch(() => ({ results: [] })),
  ]);

  const map = new Map();
  for (const row of trackResult.results || []) {
    if (!map.has(row.id)) {
      map.set(row.id, {
        id: row.id,
        title: row.title,
        album_id: row.album_id,
        track_number: row.track_number,
        duration_seconds: row.duration_seconds,
        audio_key: row.audio_key,
        cover_key: row.cover_key,
        created_at: row.created_at,
        updated_at: row.updated_at,
        artists: [],
      });
    }
    if (row.artist_name) map.get(row.id).artists.push(row.artist_name);
  }

  let messages = null;
  let trackBoosts = {};
  for (const row of settingsResult?.results || []) {
    try {
      const parsed = JSON.parse(row.value);
      if (row.key === 'site_messages' && parsed && typeof parsed === 'object') messages = parsed;
      if (row.key === 'track_boosts' && parsed && typeof parsed === 'object' && !Array.isArray(parsed)) trackBoosts = parsed;
    } catch {}
  }

  return json({
    tracks: [...map.values()],
    albums: albumResult.results || [],
    artists: artistResult.results || [],
    settings: { messages, track_boosts: trackBoosts },
    daily_plays: (dailyResult?.results || []).map(r => ({ track_id: r.track_id, plays: Number(r.plays || 0) })),
    weekly_plays: (weeklyResult?.results || []).map(r => ({ track_id: r.track_id, plays: Number(r.plays || 0) })),
    monthly_plays: (monthlyResult?.results || []).map(r => ({ track_id: r.track_id, plays: Number(r.plays || 0) })),
  }, 200, { 'Cache-Control': 'no-store' });
}

async function storageStatus(env) {
  const current = await getStorageBytes(env);
  const limit = getStorageLimit(env);
  return json({
    bytes: current,
    limit_bytes: limit,
    percent: limit ? Math.min(100, (current / limit) * 100) : 0,
    free_tier_reference_bytes: 10 * 1024 * 1024 * 1024,
  });
}

async function recountStorage(env) {
  let cursor;
  let total = 0;
  let objects = 0;
  do {
    const page = await env.MEDIA.list({ limit: 1000, cursor });
    for (const object of page.objects) {
      total += object.size;
      objects += 1;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  await setStorageBytes(env, total);
  return json({ ok: true, bytes: total, objects, limit_bytes: getStorageLimit(env) });
}

async function uploadFile(request, env, url) {
  const kind = url.searchParams.get('kind');
  if (!['audio', 'cover', 'artist'].includes(kind)) return json({ error: 'Tipo de archivo no válido.' }, 400);

  const fileSize = Number(request.headers.get('X-File-Size') || request.headers.get('Content-Length') || 0);
  if (!Number.isFinite(fileSize) || fileSize <= 0) return json({ error: 'No se pudo determinar el tamaño del archivo.' }, 400);
  if (fileSize > MAX_UPLOAD_BYTES) return json({ error: 'El archivo supera el máximo de 95 MB.' }, 413);

  const original = sanitizeFilename(url.searchParams.get('name') || 'file');
  let contentType = request.headers.get('Content-Type') || 'application/octet-stream';
  if (kind !== 'audio' && contentType === 'application/octet-stream' && /\.gif$/i.test(original)) contentType = 'image/gif';
  if (kind === 'audio' && !contentType.startsWith('audio/')) return json({ error: 'El archivo no parece ser audio.' }, 415);
  if (kind !== 'audio' && !contentType.startsWith('image/')) return json({ error: 'El archivo no parece ser una imagen.' }, 415);

  const ext = extensionFromName(original, contentType);
  const prefix = kind === 'audio' ? 'audio' : kind === 'artist' ? 'artists' : 'covers';
  const uploadId = url.searchParams.get('upload_id');
  if (uploadId && !isUuid(uploadId)) return json({ error: 'Identificador de subida no válido.' }, 400);
  const key = `${prefix}/${uploadId || crypto.randomUUID()}${ext}`;
  if (uploadId) {
    const existing = await env.MEDIA.head(key);
    if (existing) {
      if (existing.size !== fileSize || existing.customMetadata?.originalName !== original) {
        return json({ error: 'Este identificador pertenece a otro archivo.' }, 409);
      }
      return json({ key, size: existing.size, url: `/media/${encodeKey(key)}`, reused: true });
    }
  }

  const used = await getStorageBytes(env);
  const limit = getStorageLimit(env);
  if (used + fileSize > limit) {
    return json({
      error: 'La subida superaría el límite de almacenamiento configurado para mantener la app dentro del nivel gratuito.',
      used_bytes: used,
      requested_bytes: fileSize,
      limit_bytes: limit,
    }, 507);
  }

  if (!request.body) return json({ error: 'Falta el cuerpo del archivo.' }, 400);
  const object = await env.MEDIA.put(key, request.body, {
    httpMetadata: {
      contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
    customMetadata: { originalName: original },
  });
  if (!object) return json({ error: 'R2 no pudo guardar el archivo.' }, 500);
  const rawSize = Number(object?.size ?? fileSize);
  const storedSize = Number.isFinite(rawSize) && rawSize >= 0 ? rawSize : fileSize;
  await setStorageBytes(env, used + storedSize);
  return json({ key, size: storedSize, url: `/media/${encodeKey(key)}` });
}

async function deleteFileEndpoint(env, url) {
  const rawKey = url.searchParams.get('key');
  if (!rawKey) return json({ error: 'Falta key.' }, 400);
  const key = cleanKey(rawKey);
  if (!key) return json({ error: 'Key no válida.' }, 400);
  const inUse = await fileIsReferenced(env, key);
  if (inUse) return json({ error: 'El archivo sigue en uso por la biblioteca.' }, 409);
  await deleteR2Object(env, key);
  return json({ ok: true });
}

function mimeFromKey(key) {
  const ext = (String(key || '').match(/(\.[a-zA-Z0-9]{1,6})$/)?.[1] || '').toLowerCase();
  return {
    '.mp3': 'audio/mpeg',
    '.mpeg': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.ogg': 'audio/ogg',
    '.opus': 'audio/ogg',
    '.wav': 'audio/wav',
    '.flac': 'audio/flac',
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
  }[ext] || '';
}

function matchesIfRange(ifRangeHeader, object) {
  const raw = String(ifRangeHeader || '').trim();
  if (!raw || !object) return false;
  if (raw.startsWith('W/') || raw.startsWith('w/')) return false;
  const unquote = v => {
    const s = String(v || '').trim();
    return s.startsWith('"') && s.endsWith('"') && s.length >= 2 ? s.slice(1, -1) : s;
  };
  if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
    const target = raw.slice(1, -1);
    const httpEtag = String(object.httpEtag || '').trim();
    if (httpEtag && !httpEtag.startsWith('W/') && !httpEtag.startsWith('w/') && unquote(httpEtag) === target) return true;
    const etag = String(object.etag || '').trim();
    if (etag && !etag.startsWith('W/') && !etag.startsWith('w/') && unquote(etag) === target) return true;
    return false;
  }
  const parsedDate = Date.parse(raw);
  if (Number.isFinite(parsedDate) && object.uploaded) {
    const uploadedMs = new Date(object.uploaded).getTime();
    if (Number.isFinite(uploadedMs)) {
      return Math.floor(uploadedMs / 1000) === Math.floor(parsedDate / 1000);
    }
  }
  const httpEtag = String(object.httpEtag || '').trim();
  if (httpEtag && !httpEtag.startsWith('W/') && !httpEtag.startsWith('w/') && unquote(httpEtag) === raw) return true;
  const etag = String(object.etag || '').trim();
  if (etag && !etag.startsWith('W/') && !etag.startsWith('w/') && unquote(etag) === raw) return true;
  return false;
}

async function handleMedia(request, env, url) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method Not Allowed', { status: 405 });
  const key = decodeKey(url.pathname.slice('/media/'.length));
  if (!key) return new Response('Not Found', { status: 404 });

  if (request.method === 'HEAD') {
    const object = await env.MEDIA.head(key);
    if (!object) return new Response('Not Found', { status: 404 });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    const ct = headers.get('Content-Type');
    if (!ct || ct === 'application/octet-stream') {
      const fallback = mimeFromKey(key);
      if (fallback) headers.set('Content-Type', fallback);
    }
    headers.set('ETag', object.httpEtag);
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Content-Length', String(object.size));
    headers.set('Cache-Control', headers.get('Cache-Control') || 'public, max-age=31536000, immutable');
    return new Response(null, { status: 200, headers });
  }

  const hasRange = request.headers.has('Range');
  let useRange = hasRange;
  if (hasRange && request.headers.has('If-Range')) {
    const headObj = await env.MEDIA.head(key);
    if (!headObj) return new Response('Not Found', { status: 404 });
    useRange = matchesIfRange(request.headers.get('If-Range'), headObj);
  }
  let object;
  try {
    object = useRange
      ? await env.MEDIA.get(key, { range: request.headers })
      : hasRange
        ? await env.MEDIA.get(key)
        : await env.MEDIA.get(key, { onlyIf: request.headers });
  } catch (err) {
    if (useRange && /10039|invalid.*range|range not satisfiable/i.test(String(err?.message || err))) {
      const headObj = await env.MEDIA.head(key).catch(() => null);
      return new Response(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${headObj ? headObj.size : '*'}`,
          'Accept-Ranges': 'bytes',
        },
      });
    }
    throw err;
  }
  if (!object) return new Response('Not Found', { status: 404 });

  if (!('body' in object)) {
    const condHeaders = new Headers();
    condHeaders.set('ETag', object.httpEtag);
    condHeaders.set('Accept-Ranges', 'bytes');
    condHeaders.set('Cache-Control', 'public, max-age=31536000, immutable');
    const condStatus = (request.headers.has('If-Match') || request.headers.has('If-Unmodified-Since')) ? 412 : 304;
    return new Response(null, { status: condStatus, headers: condHeaders });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  const ct = headers.get('Content-Type');
  if (!ct || ct === 'application/octet-stream') {
    const fallback = mimeFromKey(key);
    if (fallback) headers.set('Content-Type', fallback);
  }
  headers.set('ETag', object.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', headers.get('Cache-Control') || 'public, max-age=31536000, immutable');
  let status = 200;
  if (useRange && object.range) {
    let start = 0;
    let end = object.size - 1;
    let length = 0;
    if (Number.isFinite(object.range.offset) && Number.isFinite(object.range.length)) {
      start = object.range.offset;
      length = object.range.length;
      end = start + length - 1;
    } else if (Number.isFinite(object.range.suffix)) {
      length = Math.min(object.size, object.range.suffix);
      start = Math.max(0, object.size - length);
      end = object.size - 1;
    } else if (Number.isFinite(object.range.offset)) {
      start = object.range.offset;
      end = object.size - 1;
      length = Math.max(0, object.size - start);
    }
    end = Math.min(object.size - 1, end);
    length = end - start + 1;
    if (length <= 0 || start < 0 || start >= object.size || end < start) {
      return new Response(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${object.size}`,
          'Accept-Ranges': 'bytes',
        },
      });
    }
    headers.set('Content-Range', `bytes ${start}-${end}/${object.size}`);
    headers.set('Content-Length', String(length));
    status = 206;
  } else {
    headers.set('Content-Length', String(object.size));
  }
  return new Response(object.body, { status, headers });
}

async function createTrack(request, env) {
  const allowedArtists = await artistNames(env);
  const body = await readJson(request);
  const title = cleanText(body.title, 120);
  const artists = validateArtists(body.artists, allowedArtists);
  const audioKey = cleanKey(body.audio_key);
  const coverKey = body.cover_key ? cleanKey(body.cover_key) : null;
  if (body.cover_key && !coverKey) return json({ error: 'Portada no válida.' }, 400);
  const duration = cleanDuration(body.duration_seconds);
  if (!title || !artists.length || !audioKey) return json({ error: 'Faltan título, artistas o audio.' }, 400);

  const duplicate = await findDuplicate(env, title, null, artists);
  if (duplicate) return json({ error: 'Ya existe una canción con ese título y esos artistas.' }, 409);

  const id = crypto.randomUUID();
  const statements = [
    env.DB.prepare(`INSERT INTO tracks(id,title,album_id,track_number,duration_seconds,audio_key,cover_key) VALUES(?,?,?,?,?,?,?)`)
      .bind(id, title, null, null, duration, audioKey, coverKey),
    ...artistInsertStatements(env, id, artists),
  ];
  await env.DB.batch(statements);
  return json({ ok: true, id }, 201);
}

async function updateTrack(request, env, id) {
  const allowedArtists = await artistNames(env);
  const old = await env.DB.prepare(`SELECT * FROM tracks WHERE id=?`).bind(id).first();
  if (!old) return json({ error: 'Canción no encontrada.' }, 404);
  const body = await readJson(request);
  const title = cleanText(body.title, 120);
  const artists = validateArtists(body.artists, allowedArtists);
  if (!title || !artists.length) return json({ error: 'Faltan título o artistas.' }, 400);

  const audioKey = body.audio_key ? cleanKey(body.audio_key) : old.audio_key;
  if (body.audio_key && !audioKey) return json({ error: 'Audio no válido.' }, 400);
  const coverKey = old.album_id ? null : (body.cover_key === null ? null : body.cover_key ? cleanKey(body.cover_key) : old.cover_key);
  if (body.cover_key && !cleanKey(body.cover_key)) return json({ error: 'Portada no válida.' }, 400);
  const duration = body.duration_seconds == null ? old.duration_seconds : cleanDuration(body.duration_seconds);

  const duplicate = await findDuplicate(env, title, old.album_id, artists, id);
  if (duplicate) return json({ error: 'Ya existe una canción con ese título y esos artistas.' }, 409);

  const statements = [
    env.DB.prepare(`UPDATE tracks SET title=?,duration_seconds=?,audio_key=?,cover_key=?,updated_at=datetime('now') WHERE id=?`)
      .bind(title, duration, audioKey, coverKey, id),
    env.DB.prepare(`DELETE FROM track_artists WHERE track_id=?`).bind(id),
    ...artistInsertStatements(env, id, artists),
  ];
  await env.DB.batch(statements);
  if (old.audio_key !== audioKey) await deleteIfUnused(env, old.audio_key);
  if (old.cover_key && old.cover_key !== coverKey) await deleteIfUnused(env, old.cover_key);
  return json({ ok: true });
}

async function deleteTrack(env, id) {
  const old = await env.DB.prepare(`SELECT * FROM tracks WHERE id=?`).bind(id).first();
  if (!old) return json({ error: 'Canción no encontrada.' }, 404);
  await env.DB.batch([env.DB.prepare(`DELETE FROM track_artists WHERE track_id=?`).bind(id),env.DB.prepare(`DELETE FROM tracks WHERE id=?`).bind(id)]);
  await deleteIfUnused(env, old.audio_key);
  if (old.cover_key) await deleteIfUnused(env, old.cover_key);
  return json({ ok: true });
}

async function createAlbum(request, env) {
  const allowedArtists = await artistNames(env);
  const body = await readJson(request);
  const title = cleanText(body.title, 120);
  const coverKey = body.cover_key ? cleanKey(body.cover_key) : null;
  const list = Array.isArray(body.tracks) ? body.tracks : [];
  if (!title || !coverKey || !list.length) return json({ error: 'El álbum necesita nombre, portada y canciones.' }, 400);
  if (list.length > 50) return json({ error: 'Máximo 50 canciones por álbum.' }, 400);

  if (body.upload_id && !isUuid(body.upload_id)) return json({ error: 'Identificador de álbum no válido.' }, 400);
  const id = body.upload_id || crypto.randomUUID();
  if (body.upload_id) {
    const previous = await existingAlbumResult(env, id, coverKey, list);
    if (previous) return previous;
  }
  const statements = [env.DB.prepare(`INSERT INTO albums(id,title,cover_key) VALUES(?,?,?)`).bind(id, title, coverKey)];
  const created = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i] || {};
    const trackTitle = cleanText(item.title, 120);
    const artists = validateArtists(item.artists, allowedArtists);
    const audioKey = cleanKey(item.audio_key);
    if (!trackTitle || !artists.length || !audioKey) return json({ error: `La pista ${i + 1} no está completa.` }, 400);
    const tid = crypto.randomUUID();
    created.push(tid);
    statements.push(env.DB.prepare(`INSERT INTO tracks(id,title,album_id,track_number,duration_seconds,audio_key,cover_key) VALUES(?,?,?,?,?,?,NULL)`)
      .bind(tid, trackTitle, id, i + 1, cleanDuration(item.duration_seconds), audioKey));
    statements.push(...artistInsertStatements(env, tid, artists));
  }
  try {
    await env.DB.batch(statements);
  } catch (error) {
    // A concurrent retry may have completed the same atomic D1 batch.
    if (body.upload_id) {
      const previous = await existingAlbumResult(env, id, coverKey, list);
      if (previous) return previous;
    }
    throw error;
  }
  return json({ ok: true, id, track_ids: created }, 201);
}

async function existingAlbumResult(env, id, coverKey, list) {
  const album = await env.DB.prepare('SELECT id,cover_key FROM albums WHERE id=?').bind(id).first();
  if (!album) return null;
  const saved = (await env.DB.prepare('SELECT id,audio_key FROM tracks WHERE album_id=? ORDER BY track_number').bind(id).all()).results || [];
  if (album.cover_key !== coverKey || saved.length !== list.length || saved.some((track,i)=>track.audio_key !== list[i].audio_key)) {
    return json({ error: 'Este álbum ya se guardó. Actualiza la biblioteca para editarlo.' }, 409);
  }
  return json({ ok: true, id, track_ids: saved.map(track=>track.id), reused: true });
}
function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function updateAlbum(request, env, id) {
  const allowedArtists = await artistNames(env);
  const oldAlbum = await env.DB.prepare(`SELECT * FROM albums WHERE id=?`).bind(id).first();
  if (!oldAlbum) return json({ error: 'Álbum no encontrado.' }, 404);
  const oldTracks = (await env.DB.prepare(`SELECT * FROM tracks WHERE album_id=? ORDER BY track_number`).bind(id).all()).results || [];
  const oldById = new Map(oldTracks.map(t => [t.id, t]));

  const body = await readJson(request);
  const title = cleanText(body.title, 120);
  const coverKey = body.cover_key ? cleanKey(body.cover_key) : oldAlbum.cover_key;
  if (body.cover_key && !coverKey) return json({ error: 'Portada no válida.' }, 400);
  const existing = Array.isArray(body.existing) ? body.existing : [];
  const additions = Array.isArray(body.add) ? body.add : [];
  const removeIds = new Set(Array.isArray(body.remove_ids) ? body.remove_ids.map(String) : []);
  if (!title) return json({ error: 'El álbum necesita un nombre.' }, 400);

  const statements = [
    env.DB.prepare(`UPDATE albums SET title=?,cover_key=?,updated_at=datetime('now') WHERE id=?`).bind(title, coverKey, id),
  ];

  const replacedAudioKeys = [];
  for (const row of existing) {
    const tid = String(row.id || '');
    if (!oldById.has(tid) || removeIds.has(tid)) continue;
    const oldTrack = oldById.get(tid);
    const trackTitle = cleanText(row.title, 120);
    const artists = validateArtists(row.artists, allowedArtists);
    const number = Math.max(1, Math.min(999, Number(row.track_number) || 1));
    if (!trackTitle || !artists.length) return json({ error: 'Todas las canciones necesitan título y artista.' }, 400);
    const audioKey = row.audio_key ? cleanKey(row.audio_key) : oldTrack.audio_key;
    if (row.audio_key && !audioKey) return json({ error: 'Audio no válido.' }, 400);
    const duration = row.duration_seconds == null ? oldTrack.duration_seconds : cleanDuration(row.duration_seconds);
    statements.push(env.DB.prepare(`UPDATE tracks SET title=?,track_number=?,audio_key=?,duration_seconds=?,updated_at=datetime('now') WHERE id=? AND album_id=?`).bind(trackTitle, number, audioKey, duration, tid, id));
    statements.push(env.DB.prepare(`DELETE FROM track_artists WHERE track_id=?`).bind(tid));
    statements.push(...artistInsertStatements(env, tid, artists));
    if (oldTrack.audio_key && oldTrack.audio_key !== audioKey) replacedAudioKeys.push(oldTrack.audio_key);
  }

  const addedIds = [];
  let nextNumber = Math.max(0, ...existing.filter(r => !removeIds.has(String(r.id))).map(r => Number(r.track_number) || 0));
  for (let i = 0; i < additions.length; i++) {
    const item = additions[i] || {};
    const trackTitle = cleanText(item.title, 120);
    const artists = validateArtists(item.artists, allowedArtists);
    const audioKey = cleanKey(item.audio_key);
    if (!trackTitle || !artists.length || !audioKey) return json({ error: `La nueva pista ${i + 1} no está completa.` }, 400);
    const tid = crypto.randomUUID();
    addedIds.push(tid);
    const trackNumber = Number(item.track_number) || ++nextNumber;
    statements.push(env.DB.prepare(`INSERT INTO tracks(id,title,album_id,track_number,duration_seconds,audio_key,cover_key) VALUES(?,?,?,?,?,?,NULL)`)
      .bind(tid, trackTitle, id, trackNumber, cleanDuration(item.duration_seconds), audioKey));
    statements.push(...artistInsertStatements(env, tid, artists));
  }

  for (const tid of removeIds) {
    if (oldById.has(tid)) { statements.push(env.DB.prepare(`DELETE FROM track_artists WHERE track_id=?`).bind(tid)); statements.push(env.DB.prepare(`DELETE FROM tracks WHERE id=? AND album_id=?`).bind(tid, id)); }
  }

  if (existing.filter(r => !removeIds.has(String(r.id))).length + additions.length < 1) {
    return json({ error: 'Un álbum debe conservar al menos una canción.' }, 400);
  }

  await env.DB.batch(statements);
  for (const oldKey of replacedAudioKeys) await deleteIfUnused(env, oldKey);
  for (const tid of removeIds) {
    const t = oldById.get(tid);
    if (t) await deleteIfUnused(env, t.audio_key);
  }
  if (oldAlbum.cover_key && oldAlbum.cover_key !== coverKey) await deleteIfUnused(env, oldAlbum.cover_key);
  return json({ ok: true, added_ids: addedIds });
}

async function deleteAlbum(env, id) {
  const album = await env.DB.prepare(`SELECT * FROM albums WHERE id=?`).bind(id).first();
  if (!album) return json({ error: 'Álbum no encontrado.' }, 404);
  const tracks = (await env.DB.prepare(`SELECT id,audio_key FROM tracks WHERE album_id=?`).bind(id).all()).results || [];
  const deleteStatements = [];
  for (const track of tracks) deleteStatements.push(env.DB.prepare(`DELETE FROM track_artists WHERE track_id=?`).bind(track.id));
  deleteStatements.push(env.DB.prepare(`DELETE FROM tracks WHERE album_id=?`).bind(id));
  deleteStatements.push(env.DB.prepare(`DELETE FROM albums WHERE id=?`).bind(id));
  await env.DB.batch(deleteStatements);
  for (const track of tracks) await deleteIfUnused(env, track.audio_key);
  if (album.cover_key) await deleteIfUnused(env, album.cover_key);
  return json({ ok: true });
}

async function createArtist(request, env) {
  const body = await readJson(request), name = artistName(body.name);
  if (!name) return json({ error: 'Escribe un nombre de artista de entre 1 y 80 caracteres.' }, 400);
  if (await artistNameTaken(env, name)) return json({ error: 'Ya existe un artista con ese nombre.' }, 409);
  const bio = cleanText(body.bio || '', 800) || null;
  const photoKey = body.photo_key ? cleanKey(body.photo_key) : null;
  if (body.photo_key && !photoKey) return json({ error: 'La foto no es válida.' }, 400);
  try {
    await env.DB.prepare('INSERT INTO artists(name,photo_key,bio,sort_order) SELECT ?,?,?,COALESCE(MAX(sort_order),0)+1 FROM artists')
      .bind(name, photoKey, bio).run();
  } catch (error) {
    if (artistConflict(error)) return json({ error: 'Ya existe un artista con ese nombre.' }, 409);
    throw error;
  }
  return json({ ok: true, name }, 201);
}
async function updateArtist(request, env, name) {
  const old = await env.DB.prepare('SELECT * FROM artists WHERE name=?').bind(name).first();
  if (!old) return json({ error: 'Artista no encontrado. Actualiza la biblioteca.' }, 404);
  const body = await readJson(request);
  const nextName = body.name === undefined ? name : artistName(body.name);
  if (!nextName) return json({ error: 'Escribe un nombre de artista de entre 1 y 80 caracteres.' }, 400);
  if (nextName !== name && await artistNameTaken(env, nextName, name)) return json({ error: 'Ya existe un artista con ese nombre.' }, 409);
  const bio = body.bio === undefined ? old.bio : cleanText(body.bio || '', 800) || null;
  const photoKey = body.photo_key === null ? null : body.photo_key ? cleanKey(body.photo_key) : old.photo_key;
  if (body.photo_key && !photoKey) return json({ error: 'La foto no es válida.' }, 400);
  try {
    if (nextName !== name) {
      const result = await env.DB.batch([
        env.DB.prepare('INSERT INTO artists(name,photo_key,bio,sort_order,created_at) SELECT ?,?,?,sort_order,created_at FROM artists WHERE name=?').bind(nextName, photoKey, bio, name),
        env.DB.prepare('UPDATE track_artists SET artist_name=? WHERE artist_name=?').bind(nextName, name),
        env.DB.prepare('DELETE FROM artists WHERE name=?').bind(name),
      ]);
      if (result[0]?.meta?.changes === 0) return json({ error: 'Este artista cambió en otra sesión. Actualiza la biblioteca.' }, 409);
    } else {
      await env.DB.prepare("UPDATE artists SET photo_key=?,bio=?,updated_at=datetime('now') WHERE name=?").bind(photoKey, bio, name).run();
    }
  } catch (error) {
    if (artistConflict(error)) return json({ error: 'Ya existe un artista con ese nombre.' }, 409);
    throw error;
  }
  if (old.photo_key && old.photo_key !== photoKey) await deleteIfUnused(env, old.photo_key).catch(error => console.warn('Artist photo cleanup:', error));
  return json({ ok: true, name: nextName, previous_name: name });
}
async function deleteArtist(request, env, name) {
  const old = await env.DB.prepare('SELECT * FROM artists WHERE name=?').bind(name).first();
  if (!old) return json({ error: 'Artista no encontrado. Actualiza la biblioteca.' }, 404);
  const body = await readJson(request), replacement = typeof body.replacement === 'string' ? body.replacement : '';
  const names = await artistNames(env);
  if (names.length <= 1) return json({ error: 'La biblioteca necesita al menos un artista.' }, 409);
  if (replacement && (replacement === name || !names.includes(replacement))) return json({ error: 'Selecciona otro artista para las canciones.' }, 400);
  const linked = await env.DB.prepare('SELECT COUNT(*) AS count FROM track_artists WHERE artist_name=?').bind(name).first();
  if (Number(linked?.count) && !replacement) return json({ error: 'Selecciona a quién reasignar sus canciones. La música se conservará.' }, 409);
  const statements = [];
  if (replacement) statements.push(env.DB.prepare('INSERT OR IGNORE INTO track_artists(track_id,artist_name,position) SELECT track_id,?,position FROM track_artists WHERE artist_name=?').bind(replacement, name));
  statements.push(
    env.DB.prepare('DELETE FROM track_artists WHERE artist_name=? AND ?<>\'\'').bind(name, replacement),
    env.DB.prepare('DELETE FROM artists WHERE name=? AND (SELECT COUNT(*) FROM artists)>1').bind(name)
  );
  try { const result = await env.DB.batch(statements); if (result.at(-1)?.meta?.changes === 0) return json({ error: 'La biblioteca necesita al menos un artista. Actualiza la lista.' }, 409); }
  catch (error) {
    if (/foreign key constraint/i.test(String(error?.message || error))) return json({ error: 'El artista tiene nuevas canciones. Actualiza y selecciona un artista de destino.' }, 409);
    throw error;
  }
  if (old.photo_key) await deleteIfUnused(env, old.photo_key).catch(error => console.warn('Artist photo cleanup:', error));
  return json({ ok: true, name, replacement: replacement || null });
}

async function findDuplicate(env, title, albumId, artists, excludeId = null) {
  const normalized = title.trim().toLowerCase();
  const result = await env.DB.prepare(`
    SELECT t.id, t.title
    FROM tracks t
    WHERE lower(trim(t.title)) = ?
      AND ((? IS NULL AND t.album_id IS NULL) OR t.album_id = ?)
      ${excludeId ? 'AND t.id <> ?' : ''}
  `).bind(...(excludeId ? [normalized, albumId, albumId, excludeId] : [normalized, albumId, albumId])).all();
  for (const row of result.results || []) {
    const a = (await env.DB.prepare(`SELECT artist_name FROM track_artists WHERE track_id=? ORDER BY position`).bind(row.id).all()).results.map(x => x.artist_name);
    if (sameSet(a, artists)) return row.id;
  }
  return null;
}

function artistInsertStatements(env, trackId, artists) {
  return artists.map((artist, i) => env.DB.prepare(`INSERT INTO track_artists(track_id,artist_name,position) VALUES(?,?,?)`).bind(trackId, artist, i));
}

function validateArtists(value, allowedArtists) {
  if (!Array.isArray(value)) return [];
  const unique = [...new Set(value.map(x => String(x || '').trim()).filter(Boolean))];
  return unique.every(name => allowedArtists.includes(name)) ? unique.slice(0, allowedArtists.length) : [];
}

async function fileIsReferenced(env, key) {
  const row = await env.DB.prepare(`
    SELECT 1 AS used FROM tracks WHERE audio_key=? OR cover_key=?
    UNION ALL SELECT 1 FROM albums WHERE cover_key=?
    UNION ALL SELECT 1 FROM artists WHERE photo_key=?
    LIMIT 1
  `).bind(key, key, key, key).first();
  return !!row;
}

async function deleteIfUnused(env, key) {
  if (!key) return;
  if (await fileIsReferenced(env, key)) return;
  await deleteR2Object(env, key);
}

async function deleteR2Object(env, key) {
  const object = await env.MEDIA.head(key);
  if (!object) return;
  await env.MEDIA.delete(key);
  const used = await getStorageBytes(env);
  await setStorageBytes(env, Math.max(0, used - object.size));
}

async function getStorageBytes(env) {
  const row = await env.DB.prepare(`SELECT value FROM app_settings WHERE key='storage_bytes'`).first();
  return Math.max(0, Number(row?.value || 0));
}

async function setStorageBytes(env, bytes) {
  await env.DB.prepare(`INSERT INTO app_settings(key,value) VALUES('storage_bytes',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`)
    .bind(String(Math.max(0, Math.floor(bytes)))).run();
}

async function readJsonSetting(env, key, fallback) {
  try {
    const row = await env.DB.prepare(`SELECT value FROM app_settings WHERE key=?`).bind(key).first();
    if (!row?.value) return fallback;
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

async function writeJsonSetting(env, key, value) {
  await env.DB.prepare(`INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`)
    .bind(key, JSON.stringify(value)).run();
}

async function updateSiteMessages(request, env) {
  const body = await readJson(request);
  const validSlot = s => (s === 'morning' || s === 'afternoon' || s === 'night' ? s : 'any');
  const heroVariants = Array.isArray(body.hero_variants)
    ? body.hero_variants.slice(0, 20).map(v => ({ text: cleanText(v?.text, 160), slot: validSlot(v?.slot) })).filter(v => v.text)
    : [];
  const bannerVariants = Array.isArray(body.banner_variants)
    ? body.banner_variants.slice(0, 20).map(v => ({ badge: cleanText(v?.badge, 40), text: cleanText(v?.text, 280), slot: validSlot(v?.slot) })).filter(v => v.badge || v.text)
    : [];
  const messages = {
    hero_title: heroVariants[0]?.text || cleanText(body.hero_title, 160) || 'La música de la clika, en un solo sitio.',
    top_subtitle: cleanText(body.top_subtitle, 100) || 'La biblioteca de la clika.',
    banner_badge: bannerVariants[0]?.badge ?? cleanText(body.banner_badge, 40),
    banner_text: bannerVariants[0]?.text ?? cleanText(body.banner_text, 280),
    banner_visible: body.banner_visible !== false,
    hero_variants: heroVariants,
    banner_variants: bannerVariants,
  };
  await writeJsonSetting(env, 'site_messages', messages);
  return json({ ok: true, messages });
}

async function updateTrackBoost(request, env) {
  const body = await readJson(request);
  const trackId = typeof body.track_id === 'string' ? body.track_id.trim() : '';
  const rawBoost = Number(body.boost);
  if (!trackId || trackId.length > 100 || !Number.isFinite(rawBoost)) {
    return json({ error: 'Datos de volumen no válidos.' }, 400);
  }
  const boost = Math.max(0, Math.min(300, Math.round(rawBoost)));
  const boosts = await readJsonSetting(env, 'track_boosts', {});
  if (boost === 100) delete boosts[trackId];
  else boosts[trackId] = boost;
  await writeJsonSetting(env, 'track_boosts', boosts);
  return json({ ok: true, track_id: trackId, boost, track_boosts: boosts });
}

function getStorageLimit(env) {
  const n = Number(env.STORAGE_SOFT_LIMIT_BYTES || DEFAULT_STORAGE_SOFT_LIMIT);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_STORAGE_SOFT_LIMIT;
}

function cleanText(value, max) {
  const s = String(value ?? '').trim().replace(/\s+/g, ' ');
  return s.slice(0, max);
}
function cleanKey(value) {
  const s = String(value || '').trim();
  if (!s || s.includes('..') || s.includes('\0') || s.includes('\\') || s.startsWith('/') || !/^(audio|covers|artists)\//.test(s)) return '';
  return s.slice(0, 512);
}
function cleanDuration(value) {
  const n = Math.round(Number(value) || 0);
  return n > 0 && n < 24 * 3600 ? n : null;
}
function sanitizeFilename(name) {
  return String(name || 'file').replace(/[\r\n]/g, '').replace(/[^\p{L}\p{N}._ -]+/gu, '_').slice(-160) || 'file';
}
function extensionFromName(name, type) {
  const match = String(name).match(/(\.[a-zA-Z0-9]{1,6})$/);
  if (match) return match[1].toLowerCase();
  const map = { 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/ogg': '.ogg', 'audio/wav': '.wav', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
  return map[type] || '';
}
function safeDecode(value) {
  if (typeof value !== 'string') return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
function encodeKey(key) { return key.split('/').map(encodeURIComponent).join('/'); }
function decodeKey(key) {
  if (typeof key !== 'string' || !key || key.startsWith('/')) return '';
  const parts = key.split('/');
  const decoded = [];
  for (const part of parts) {
    if (!part) return '';
    const seg = safeDecode(part);
    if (seg === null || !seg || seg === '.' || seg === '..' || seg.includes('..') || seg.includes('/') || seg.includes('\\') || seg.includes('\0')) {
      return '';
    }
    decoded.push(seg);
  }
  return decoded.join('/');
}
function parseCookies(header) {
  return Object.fromEntries(header.split(';').map(v => v.trim()).filter(Boolean).map(v => {
    const i = v.indexOf('=');
    return i < 0 ? [v, ''] : [v.slice(0, i), v.slice(i + 1)];
  }));
}
async function readJson(request) {
  try { return await request.json(); } catch { return {}; }
}
function json(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  return new Response(JSON.stringify(data), { status, headers });
}
function sameSet(a, b) {
  return a.length === b.length && [...a].sort().every((v, i) => v === [...b].sort()[i]);
}
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function b64url(value) {
  const bytes = new TextEncoder().encode(value);
  let str = '';
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function fromB64url(value) {
  const base = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base + '='.repeat((4 - base.length % 4) % 4);
  const raw = atob(padded);
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
async function sign(payload, secret) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)));
  let raw = '';
  for (const b of sig) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
async function safeEqual(a, b) {
  const ha = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(a))));
  const hb = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(b))));
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}
