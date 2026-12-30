(()=>{
'use strict';
const $=id=>document.getElementById(id);const q=(s,r=document)=>r.querySelector(s);const $$=(s,r=document)=>[...r.querySelectorAll(s)];
let MEMBERS=[];let creatingArtist=false;
let listener=null, listenerVersion=0, listenerMode='login', listenerBusy=false, pendingFavorite=null;
let favoriteIds=new Set();
const savingFavorites=new Map(),HEART_ICON="<svg class=\"ui-icon heart-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M20.7 5.5a5 5 0 0 0-7.1 0L12 7.1l-1.6-1.6a5 5 0 0 0-7.1 7.1L12 21l8.7-8.4a5 5 0 0 0 0-7.1Z\"/></svg>";
const artistToken=name=>encodeURIComponent(name).replace(/'/g,'%27');
const audio=$('audio');const queueTools=window.NBCPlaybackTools;
const QUEUE_ICON='<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>';
const QUEUE_ADD_ICON='<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h12M4 12h8M4 18h8M18 11v10M13 16h10"/></svg>';
const PLAYLIST_ADD_ICON='<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4.2l2 2h6.8a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M12 10.5v5M9.5 13h5"/></svg>';
function queueAddButton(t){return `<button class="circle-btn queue-add" onclick="NBCAddQueue('${esc(t.id)}')" aria-label="Añadir a la cola: ${esc(t.title)}" title="Añadir a la cola">${QUEUE_ADD_ICON}</button>`}
function playlistAddButton(t){return `<button type="button" class="circle-btn" data-add-playlist-track="${esc(t.id)}" aria-label="Añadir ${esc(t.title)} a una lista" title="Añadir a una lista">${PLAYLIST_ADD_ICON}</button>`}
let queueVisible=false,queueLimit=50,artworkSeq=0,artworkKey='',artworkData=null;
const ICONS={"play":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"m8 5 11 7-11 7z\"/></svg>","pause":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M8 5v14M16 5v14\"/></svg>","previous":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 5v14m14-14-10 7 10 7z\"/></svg>","next":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M19 5v14M5 5l10 7-10 7z\"/></svg>","shuffle":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 6h2c5 0 7 12 12 12h2M4 18h2c2.2 0 3.9-2.3 5.5-5.3M13 9.3C14.5 7.4 16 6 18 6h2\"/><path d=\"m17 3 3 3-3 3m0 6 3 3-3 3\"/></svg>","repeat":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 10V8a3 3 0 0 1 3-3h13M20 14v2a3 3 0 0 1-3 3H4\"/><path d=\"m17 2 3 3-3 3M7 16l-3 3 3 3\"/></svg>","volume":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 9h4l5-4v14l-5-4H4zM17 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14\"/></svg>","mute":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M4 9h4l5-4v14l-5-4H4zM17 9l5 6m0-6-5 6\"/></svg>","back":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M20 12H4m6-6-6 6 6 6\"/></svg>","close":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"m6 6 12 12M6 18 18 6\"/></svg>","upload":"<svg class=\"ui-icon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M12 16V4m-4 4 4-4 4 4M5 16v3h14v-3\"/></svg>"};
let pendingPlaybackMessage='';const failedTracks=new Set();let consecutiveSkips=0;
let tracks=[],albumsMeta=[],artists=[],albums=[];let user=false,canEnableEditor=false,libraryLoaded=false,libraryError='',currentView='home',currentAlbumId=null,currentArtist=null,searchFilter='all',studioTab='batch',studioCatalogFilter='all';
let dailyPlays=new Map(),weeklyPlays=new Map(),monthlyPlays=new Map(),topPeriod='day',savedAlbumIds=new Set(),userPlaylists=[],galleryMode='overview',activePlaylistId=null,songsSort='newest',songsArtistFilters=new Set(),songsTypeFilter='all',pendingAlbumSave=null,pendingPlaylistTrack=null,pickerTrackId=null;
let currentTrack=null,isStarting=false,isBuffering=false,wantsPlayback=false,playSeq=0;let deferredPrompt=null;let uploadBusy=false;
let visibleSongsLimit=50;const SONGS_PAGE=50;let studioCatalogLimit=120;const STUDIO_CATALOG_PAGE=120;let albumEditNewItems=[];let albumEditReplaceFiles=new Map();let albumRemoveIds=new Set();
const readStorageFlag=k=>{try{return localStorage.getItem(k)==='1'}catch{return false}};
const playback={queue:[],pos:-1,manualEnd:0,manualEntries:[],source:{type:'radio',id:null,name:'Radio de la clika'},primaryLength:0,history:[],radioSeen:new Set(),radioDeck:[],shuffle:readStorageFlag('nbc_shuffle'),repeat:readStorageFlag('nbc_repeat')};
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
const ALBUM_FALLBACK='<svg class="album-fallback-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="12" cy="12" r="3.2"/><path d="M12 8.8v6.4"/></svg>';
const EDIT_ICON='<svg class="row-action-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 16.8-.8 3 3-.8L18.6 7.6a2.2 2.2 0 0 0-3.1-3.1z"/><path d="m14.2 5.8 4 4"/></svg>';
const TRASH_ICON='<svg class="row-action-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15"/><path d="M9 4.5h6"/><path d="m7 7 .7 12h8.6L17 7"/><path d="M10 10.5v5M14 10.5v5"/></svg>';
const norm=v=>String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const initials=v=>String(v||'NBC').split(/\s+/).map(x=>x[0]).join('').slice(0,3).toUpperCase();
const fmt=s=>{s=Math.floor(Number(s)||0);return s?`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`:'—'};
const fmtLong=s=>{s=Math.floor(Number(s)||0);const h=Math.floor(s/3600),m=Math.floor((s%3600)/60);return h?`${h} h ${m} min`:`${m} min`};
const formatBytes=n=>{n=Number(n)||0;if(n<1024)return`${n} B`;const u=['KB','MB','GB','TB'];let i=-1;do{n/=1024;i++}while(n>=1024&&i<u.length-1);return`${n.toFixed(n>=100?0:n>=10?1:2)} ${u[i]}`};
const coverStyle=url=>url?`style="background-image:url('${esc(url)}')"`:'';const mediaUrl=key=>key?`/media/${String(key).split('/').map(encodeURIComponent).join('/')}`:'';
const trackById=id=>tracks.find(t=>t.id===id)||null;const albumById=id=>albums.find(a=>a.id===id)||null;const artistByName=name=>artists.find(a=>a.name===name)||{name,bio:null,photo_key:null};
function toast(msg){const e=$('toast');e.textContent=msg;e.classList.add('show');clearTimeout(window.__toast);window.__toast=setTimeout(()=>e.classList.remove('show'),2800)}
async function api(path,opt={}){const options={credentials:'same-origin',...opt,headers:{...(opt.body instanceof Blob||opt.body instanceof File?{}:{'Content-Type':'application/json'}),...(opt.headers||{})}};let r;try{r=await fetch(path,options)}catch{throw new Error(navigator.onLine?'No se pudo conectar con el servidor. Inténtalo de nuevo.':'No hay conexión. Inténtalo cuando vuelva.')}let data={};try{data=await r.json()}catch{}if(!r.ok)throw Object.assign(new Error(data.error||`Error ${r.status}`),{status:r.status});return data}
function trackArtists(t){return Array.isArray(t?.artists)?t.artists:[]}function artistText(t){return trackArtists(t).join(' × ')}
function albumCover(a){return a?.cover_key?mediaUrl(a.cover_key):''}function trackCover(t){if(t?.cover_key)return mediaUrl(t.cover_key);if(t?.album_id)return albumCover(albumById(t.album_id));return''}
function rebuildAlbums(){albums=albumsMeta.map(m=>{const list=tracks.filter(t=>t.album_id===m.id).sort((a,b)=>(a.track_number||999)-(b.track_number||999));return{...m,tracks:list,artists:[...new Set(list.flatMap(trackArtists))],duration:list.reduce((n,t)=>n+(Number(t.duration_seconds)||0),0)}}).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')))}
const DEFAULT_SITE_MESSAGES={hero_title:'La música de la clika, en un solo sitio.',top_subtitle:'La biblioteca de la clika.',banner_badge:'1er aniversario',banner_text:'🥂🖤 Broskis, açò només comença. Feliç aniversari BENIFACLIKAAAAA!!! 🎉🔥',banner_visible:true,hero_variants:[],banner_variants:[]};
let siteMessages={...DEFAULT_SITE_MESSAGES};
let activeHeroVariant=null,activeBannerVariant=null;
function currentTimeSlot(){const h=new Date().getHours();if(h>=6&&h<14)return'morning';if(h>=14&&h<21)return'afternoon';return'night'}
function normalizeHeroVariants(m){
 if(Array.isArray(m?.hero_variants)&&m.hero_variants.length)return m.hero_variants;
 return [{text:m?.hero_title||DEFAULT_SITE_MESSAGES.hero_title,slot:'any'}];
}
function normalizeBannerVariants(m){
 if(Array.isArray(m?.banner_variants)&&m.banner_variants.length)return m.banner_variants;
 const b=m?.banner_badge??DEFAULT_SITE_MESSAGES.banner_badge,t=m?.banner_text??DEFAULT_SITE_MESSAGES.banner_text;
 return (b||t)?[{badge:b,text:t,slot:'any'}]:[];
}
function pickVariant(variants,storageKey){
 if(!Array.isArray(variants)||!variants.length)return null;
 const slot=currentTimeSlot();
 let candidates=variants.filter(v=>v.slot===slot);
 if(!candidates.length)candidates=variants.filter(v=>v.slot==='any');
 if(!candidates.length)candidates=variants;
 if(candidates.length===1)return candidates[0];
 let lastIdx=-1;
 try{if(typeof sessionStorage!=='undefined')lastIdx=Number(sessionStorage.getItem(storageKey))}catch{}
 const pool=candidates.map((_,i)=>i).filter(i=>i!==lastIdx);
 const idx=pool[Math.floor(Math.random()*pool.length)]??0;
 try{if(typeof sessionStorage!=='undefined')sessionStorage.setItem(storageKey,String(idx))}catch{}
 return candidates[idx];
}
function bannerDismissKey(m=activeBannerVariant||siteMessages){return `${m?.badge??m?.banner_badge??''}|${m?.text??m?.banner_text??''}`}
function applySiteMessages(raw=null,{repick=false}={}){
 siteMessages={...DEFAULT_SITE_MESSAGES,...(raw&&typeof raw==='object'?raw:{})};
 if(repick||!activeHeroVariant)activeHeroVariant=pickVariant(normalizeHeroVariants(siteMessages),'nbc_msg_hero_idx');
 if(repick||!activeBannerVariant)activeBannerVariant=pickVariant(normalizeBannerVariants(siteMessages),'nbc_msg_banner_idx');
 const heroText=activeHeroVariant?.text||siteMessages.hero_title||DEFAULT_SITE_MESSAGES.hero_title;
 const bannerBadge=activeBannerVariant?activeBannerVariant.badge:(siteMessages.banner_badge||'');
 const bannerText=activeBannerVariant?activeBannerVariant.text:(siteMessages.banner_text||'');
 if($('homeHeroTitle'))$('homeHeroTitle').textContent=heroText;
 if($('topSubtitle'))$('topSubtitle').textContent=siteMessages.top_subtitle||DEFAULT_SITE_MESSAGES.top_subtitle;
 if($('anniversaryBadge'))$('anniversaryBadge').textContent=bannerBadge;
 if($('anniversaryText'))$('anniversaryText').textContent=bannerText;
 if($('anniversaryBanner')){
  let dismissed=false;
  try{dismissed=localStorage.getItem('nbc_anniv_dismissed_v2')===bannerDismissKey({badge:bannerBadge,text:bannerText})}catch{}
  const hasContent=Boolean(String(bannerBadge||'').trim()||String(bannerText||'').trim());
  $('anniversaryBanner').hidden=!siteMessages.banner_visible||!hasContent||dismissed;
 }
}
const TOP_PERIOD_META={
 day:{title:'Top 10 más escuchadas hoy',unit:'hoy',empty:'Lo más sonado del día · Se actualiza al escuchar',ctx:'TOP 10 DEL DÍA',queueName:'Top 10 del día',counted:n=>`${n} ${n===1?'canción escuchada':'canciones escuchadas'} hoy`},
 week:{title:'Top 10 más escuchadas de la semana',unit:'7 días',empty:'Lo más sonado de los últimos 7 días',ctx:'TOP 10 SEMANAL',queueName:'Top 10 semanal',counted:n=>`${n} ${n===1?'canción escuchada':'canciones escuchadas'} esta semana`},
 month:{title:'Top 10 más escuchadas del mes',unit:'30 días',empty:'Lo más sonado de los últimos 30 días',ctx:'TOP 10 MENSUAL',queueName:'Top 10 mensual',counted:n=>`${n} ${n===1?'canción escuchada':'canciones escuchadas'} este mes`},
};
function topPeriodPlaysMap(period=topPeriod){return period==='week'?weeklyPlays:(period==='month'?monthlyPlays:dailyPlays)}
function periodPlayCount(id,period=topPeriod){return Number(topPeriodPlaysMap(period).get(id)||0)}
function dailyPlayCount(id){return Number(dailyPlays.get(id)||0)}
const playTracker={seq:-1,trackId:null,listenedSec:0,lastPos:null,lastTickAt:0,startedAt:0,recorded:false,sending:false,retryAfter:0};
function playRecordThreshold(durationSec){
 const d=Number(durationSec)||0;
 return d>0?Math.max(5,Math.min(30,d*0.5)):25;
}
function resetPlayTracker(trackId=null,seq=playSeq){
 playTracker.seq=seq;playTracker.trackId=trackId;playTracker.listenedSec=0;
 playTracker.lastPos=null;playTracker.lastTickAt=0;playTracker.startedAt=Date.now();
 playTracker.recorded=false;playTracker.sending=false;playTracker.retryAfter=0;
}
function pausePlayTracker(){playTracker.lastPos=null;playTracker.lastTickAt=0}
async function commitTrackPlay(trackId,seq){
 if(!trackId||playTracker.sending)return;
 playTracker.sending=true;playTracker.recorded=true;
 try{
  const res=await api('/api/tracks/'+encodeURIComponent(trackId)+'/play',{method:'POST'});
  if(typeof res?.plays==='number'){
   const prev=dailyPlays.get(trackId)||0,next=res.plays,delta=Math.max(0,next-prev);
   dailyPlays.set(trackId,next);
   if(delta){
    weeklyPlays.set(trackId,(weeklyPlays.get(trackId)||0)+delta);
    monthlyPlays.set(trackId,(monthlyPlays.get(trackId)||0)+delta);
   }
   if(currentView==='songs')renderSongs();
  }
 }catch{
  if(playTracker.seq===seq&&playTracker.trackId===trackId){
   playTracker.recorded=false;playTracker.retryAfter=Date.now()+10000;
  }
 }finally{
  if(playTracker.seq===seq&&playTracker.trackId===trackId)playTracker.sending=false;
 }
}
function flushCompletedTrackPlay(){
 if(!currentTrack||!wantsPlayback||playTracker.trackId!==currentTrack.id||playTracker.recorded||playTracker.sending)return;
 const dur=seekDuration()||Number(currentTrack.duration_seconds)||0;
 const threshold=playRecordThreshold(dur);
 const elapsed=playTracker.startedAt?(Date.now()-playTracker.startedAt)/1000:0;
 if(playTracker.listenedSec>=threshold||elapsed>=threshold){
  commitTrackPlay(currentTrack.id,playTracker.seq);
 }
}
function trackPlayProgress(){
 if(!currentTrack||audio.paused||audio.ended||!wantsPlayback||isStarting||isBuffering){pausePlayTracker();return}
 if(playTracker.seq!==playSeq||playTracker.trackId!==currentTrack.id){resetPlayTracker(currentTrack.id,playSeq)}
 const timing=typeof transport!=='undefined'&&transport.getTiming?transport.getTiming():{position:Number(audio.currentTime)||0,duration:Number(audio.duration)||0};
 const pos=Number(timing.position)||0,dur=Number(timing.duration)||Number(currentTrack.duration_seconds)||0,now=Date.now();
 if(playTracker.lastPos!==null){
  const loopFrom=dur>0?Math.max(4,Math.min(10,dur*0.5)):10;
  const loopLow=Math.min(3,loopFrom*0.5);
  if(playTracker.recorded&&playTracker.lastPos>=loopFrom&&pos<loopLow){
   playTracker.listenedSec=0;playTracker.recorded=false;playTracker.sending=false;
   playTracker.startedAt=now;playTracker.lastPos=pos;playTracker.lastTickAt=now;playTracker.retryAfter=0;
   return;
  }
  const delta=pos-playTracker.lastPos;
  const wallDelta=playTracker.lastTickAt?(now-playTracker.lastTickAt)/1000:0;
  if(delta>0&&delta<=Math.max(4,wallDelta*1.6+1)){
   playTracker.listenedSec+=delta;
  }
 }
 playTracker.lastPos=pos;playTracker.lastTickAt=now;
 const threshold=playRecordThreshold(dur);
 if(!playTracker.recorded&&!playTracker.sending&&now>=playTracker.retryAfter&&playTracker.listenedSec>=threshold){
  commitTrackPlay(currentTrack.id,playSeq);
 }
}
async function loadAll(){libraryError='';try{const data=await api('/api/bootstrap');tracks=data.tracks||[];albumsMeta=data.albums||[];artists=data.artists||[];dailyPlays=new Map((Array.isArray(data.daily_plays)?data.daily_plays:[]).map(r=>[r.track_id,Number(r.plays||0)]));weeklyPlays=new Map((Array.isArray(data.weekly_plays)?data.weekly_plays:[]).map(r=>[r.track_id,Number(r.plays||0)]));monthlyPlays=new Map((Array.isArray(data.monthly_plays)?data.monthly_plays:[]).map(r=>[r.track_id,Number(r.plays||0)]));applySiteMessages(data.settings?.messages,{repick:true});libraryLoaded=true;failedTracks.clear();MEMBERS=artists.map(artist=>artist.name);rebuildAlbums();queueTools.reconcile(playback,id=>!!trackById(id));if(currentTrack&&trackById(currentTrack.id))currentTrack=trackById(currentTrack.id);renderAll();restoreTrackOnce()}catch(e){libraryLoaded=true;libraryError=e?.message||'Error de conexión.';renderAll();toast(`No se pudo cargar la biblioteca: ${libraryError}`)}}
function libraryErrorHtml(){return`<div class="search-empty library-error"><strong>No se pudo cargar la biblioteca</strong><span>${esc(libraryError)}</span><button type="button" class="primary-action" onclick="NBCRetryLoad()">Reintentar</button></div>`}
window.NBCRetryLoad=()=>loadAll();
async function authStatus(){try{const x=await api('/api/auth/status');user=!!x.authenticated;canEnableEditor=!!(x.can_enable||x.authenticated);setEditorUI()}catch{user=false;canEnableEditor=false;setEditorUI()}}
function renderAll(){renderCurrent();$('anniversaryCounts').textContent=`${tracks.length} ${tracks.length===1?'tema':'temas'} · ${albums.length} ${albums.length===1?'álbum':'álbumes'}`;updateNowUI()}
function renderCurrent(){if(currentView==='home')renderHome();else if(currentView==='songs')renderSongs();else if(currentView==='albums')renderAlbums();else if(currentView==='artists')renderArtists();else if(currentView==='favorites')renderFavorites();else if(currentView==='albumDetail')renderAlbumDetail(currentAlbumId);else if(currentView==='artistDetail')renderArtistDetail(currentArtist);else if(currentView==='search')renderSearch($('globalSearch').value);else if(currentView==='studio'){if(user)renderStudio();else showView('home',{scroll:false})}syncPlaybackCards()}
function isMobileSearchViewport(){return !!matchMedia('(max-width: 760px)')?.matches}
function openMobileSearch(){
 if(!isMobileSearchViewport())return;
 $('searchWrap')?.classList?.add('mobile-search-open');
 document.body?.classList?.add('mobile-search-open');
 $('globalSearch')?.focus();
 renderSuggestions($('globalSearch')?.value||'');
}
function closeMobileSearch(){
 $('searchWrap')?.classList?.remove('mobile-search-open');
 document.body?.classList?.remove('mobile-search-open');
 $('searchSuggest')?.classList?.remove('show');
}
function syncSearchClear(){const btn=$('clearSearchBtn'),inp=$('globalSearch');if(btn)btn.hidden=!inp?.value}
function resetSearch(){const i=$('globalSearch');i.value='';syncSearchClear();closeMobileSearch();$('searchSuggest').innerHTML='';searchFilter='all';$$('#searchFilters .chip').forEach(b=>b.classList.toggle('active',b.dataset.filter==='all'))}
function showView(v,{scroll=true}={}){if(v==='studio'&&!user){openModal('loginModal');return}if(currentView==='studio'&&v!=='studio'){if(albumDraft&&!uploadBusy)persistAlbumDraft();if(profilePreviewUrl){URL.revokeObjectURL(profilePreviewUrl);profilePreviewUrl=''}}currentView=v;$$('.view').forEach(x=>x.classList.toggle('active',x.id===`view-${v}`));$$('[data-nav]').forEach(x=>{const on=x.dataset.nav===v;x.classList.toggle('active',on);if(on)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current')});setEditorActiveButtons();renderCurrent();if(scroll)scrollTo({top:0,behavior:'auto'})}
function routeUrl(route){const u=new URL(location.href);u.search='';if(['songs','albums','artists','favorites','studio'].includes(route.view))u.searchParams.set('view',route.view);else if(route.view==='albumDetail')u.searchParams.set('album',route.album);else if(route.view==='artistDetail')u.searchParams.set('artist',route.artist);else if(route.view==='search')u.searchParams.set('search',route.query);return u}
function pushRoute(route){history.pushState({nbc:true,route},'',routeUrl(route))}
function navigate(v){resetSearch();showView(v);pushRoute({view:v})}
$$('[data-nav]').forEach(b=>b.onclick=()=>{const v=b.dataset.nav;if(v==='favorites'){galleryMode='overview';activePlaylistId=null}if(currentView===v){resetSearch();if(v==='favorites')renderFavorites();scrollTo({top:0});return}navigate(v)});
window.NBCBack=()=>history.length>1?history.back():showView('home');
window.addEventListener('popstate',e=>{closeMobileSearch();closeSheetDirect('nowPlayingSheet');const r=e.state?.route||routeFromUrl();applyRoute(r,false)});
function routeFromUrl(){const p=new URLSearchParams(location.search);if(p.get('album'))return{view:'albumDetail',album:p.get('album')};if(p.get('artist'))return{view:'artistDetail',artist:p.get('artist')};if(p.get('search'))return{view:'search',query:p.get('search')};if(['songs','albums','artists','favorites','studio'].includes(p.get('view')))return{view:p.get('view')};return{view:'home'}}
function applyRoute(r,scroll=true){if(r.view==='albumDetail'){currentAlbumId=r.album;showView('albumDetail',{scroll})}else if(r.view==='artistDetail'){currentArtist=r.artist;showView('artistDetail',{scroll})}else if(r.view==='search'){$('globalSearch').value=r.query||'';syncSearchClear();showView('search',{scroll})}else if(r.view==='studio'){showView(user?'studio':'home',{scroll})}else showView(['songs','albums','artists','favorites'].includes(r.view)?r.view:'home',{scroll})}
function releaseCard(x){return x.type==='album'?albumCard(x.data):singleCard(x.data)}
function cardPlaybackState(type,id){const current=!!currentTrack&&(type==='album'?currentTrack.album_id===id&&playback.source.type==='album'&&playback.source.id===id:currentTrack.id===id);return {current,playing:current&&!audio.paused&&!audio.ended&&!audio.error&&!transport.recoveryNeeded}}
function cardPlayContent(playing){return `${playing?ICONS.pause:ICONS.play} ${playing?'Pausa':'Play'}`}
function syncPlaybackCards(){
  $$('.media-card[data-track-id],.media-card[data-album-id]').forEach(card=>{
    const album=card.dataset.albumId,state=cardPlaybackState(album?'album':'track',album||card.dataset.trackId);
    card.classList.toggle('is-current',state.current);card.classList.toggle('playing',state.playing);
    const button=q('.btn-play',card);
    if(button){const content=button.classList.contains('card-play-fab')?(state.playing?ICONS.pause:ICONS.play):cardPlayContent(state.playing);if(button.innerHTML!==content)button.innerHTML=content;const title=q('.card-meta strong',card)?.textContent||'';button.setAttribute('aria-label',`${state.playing?'Pausar':'Reproducir'} ${title}`)}
  });
  $$('[data-play-album]').forEach(button=>{
    const playing=cardPlaybackState('album',button.dataset.playAlbum).playing;
    button.innerHTML=`${playing?ICONS.pause:ICONS.play} ${playing?'Pausa':'Play'}`;
    button.setAttribute('aria-label',`${playing?'Pausar':'Reproducir'} álbum ${albumById(button.dataset.playAlbum)?.title||''}`);
  });
}
function albumCard(a){const cover=albumCover(a),state=cardPlaybackState('album',a.id),isSaved=savedAlbumIds.has(a.id);return`<article class="media-card${state.current?' is-current':''}${state.playing?' playing':''}" data-album-id="${esc(a.id)}"><div class="cover-wrap"><button class="cover" aria-label="Abrir álbum ${esc(a.title)}" onclick="NBCOpenAlbum('${esc(a.id)}')" ${coverStyle(cover)}>${cover?'':`<span class="album-fallback">${ALBUM_FALLBACK}</span>`}</button></div><button class="card-meta" onclick="NBCOpenAlbum('${esc(a.id)}')"><strong>${esc(a.title)}</strong><span>${esc(a.artists.join(' × '))}</span><span>${a.tracks.length} pistas · ${fmtLong(a.duration)}</span></button><div class="card-actions"><button class="btn-sm btn-open" onclick="NBCOpenAlbum('${esc(a.id)}')" aria-label="Ver álbum ${esc(a.title)}">Ver álbum</button><button class="btn-sm btn-edit" type="button" data-save-album-id="${esc(a.id)}" aria-pressed="${isSaved}" aria-label="${isSaved?'Quitar álbum de galería':'Guardar álbum en galería'}">${isSaved?'Guardado':'Guardar'}</button></div></article>`}
function singleCard(t){const c=trackCover(t),state=cardPlaybackState('track',t.id);return`<article class="media-card${state.current?' is-current':''}${state.playing?' playing':''}" data-track-id="${esc(t.id)}"><div class="cover-wrap"><button class="cover" aria-label="Reproducir ${esc(t.title)}" ${coverStyle(c)} onclick="NBCPlayTrack('${esc(t.id)}')">${c?'':`<span class="initial">${esc(initials(trackArtists(t)[0]))}</span>`}</button>${favoriteButton(t,true)}<button class="card-play-fab btn-play" aria-label="${state.playing?'Pausar':'Reproducir'} ${esc(t.title)}" onclick="NBCPlayTrack('${esc(t.id)}')">${state.playing?ICONS.pause:ICONS.play}</button></div><button class="card-meta" onclick="NBCPlayTrack('${esc(t.id)}')"><strong>${esc(t.title)}</strong><span>${esc(artistText(t))}</span><span>Single</span></button><div class="card-actions">${playlistAddButton(t)}${queueAddButton(t)}</div></article>`}
function artistCard(name){const a=artistByName(name),photo=a.photo_key?mediaUrl(a.photo_key):'',list=tracks.filter(t=>trackArtists(t).includes(name)),collabs=list.filter(t=>trackArtists(t).length>1).length;return`<article class="media-card artist-card"><div class="cover-wrap"><button class="cover" ${coverStyle(photo)} onclick="NBCOpenArtist('${artistToken(name)}')" aria-label="Abrir perfil de ${esc(name)}">${photo?'':`<span class="initial">${esc(initials(name))}</span>`}</button></div><button class="card-meta" onclick="NBCOpenArtist('${artistToken(name)}')"><strong>${esc(name)}</strong><span>${list.length} temas · ${collabs} collabs</span></button><div class="card-actions"><button class="btn-sm btn-play" onclick="NBCPlayArtist('${artistToken(name)}')" aria-label="Reproducir ${esc(name)}">${ICONS.play}<span>Play</span></button><button class="btn-sm btn-edit" onclick="NBCOpenArtist('${artistToken(name)}')" aria-label="Ver perfil de ${esc(name)}"><span>Perfil</span></button></div></article>`}
function eqBarsHtml(){return'<span class="eq-bars" aria-hidden="true"><i></i><i></i><i></i></span>'}
function trackRow(t,{albumId=null,rank=0,showPlays=false,playlistId=null,studioActions=false}={}){const play=albumId?`NBCPlayAlbumTrack('${esc(albumId)}','${esc(t.id)}')`:`NBCPlayTrack('${esc(t.id)}')`,c=trackCover(t),playing=currentTrack?.id===t.id&&!audio.paused&&!audio.ended&&!audio.error&&!transport.recoveryNeeded,plays=showPlays?dailyPlayCount(t.id):0;return`<div class="track-row ${playing?'playing':''}" data-track-id="${esc(t.id)}" data-playing-state="${playing?'1':'0'}"><button class="row-cover" aria-label="Reproducir ${esc(t.title)}" ${coverStyle(c)} onclick="${play}">${playing?eqBarsHtml():(c?'':esc(initials(trackArtists(t)[0])))}</button><button class="row-main" onclick="${play}"><strong>${rank?`<span class="top-rank">#${rank}</span>`:''}${esc(t.title)}</strong><span>${esc(artistText(t))}${t.album_id?` · ${esc(albumById(t.album_id)?.title||'')}`:''}</span><div class="row-submeta">${fmt(t.duration_seconds)}${plays?` · <span class="plays-pill">${plays} hoy</span>`:''}</div></button><div class="row-actions">${favoriteButton(t)}${playlistAddButton(t)}${playlistId?`<button type="button" class="circle-btn" data-remove-playlist-track="${esc(t.id)}" data-playlist-id="${esc(playlistId)}" aria-label="Quitar ${esc(t.title)} de la lista" title="Quitar de la lista">×</button>`:''}${studioActions&&user?`<button type="button" class="circle-btn" onclick="NBCEditTrack('${esc(t.id)}')" aria-label="Editar ${esc(t.title)}" title="Editar canción">${EDIT_ICON}</button><button type="button" class="circle-btn delete-track-btn" onclick="NBCDeleteTrack('${esc(t.id)}')" aria-label="Borrar ${esc(t.title)}" title="Borrar canción">${TRASH_ICON}</button>`:''}${queueAddButton(t)}</div></div>`}
function skeletonCards(n=4){return Array.from({length:n},()=>'<div class="skeleton-card" aria-hidden="true"><div class="skeleton-box"></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div>').join('')}
function skeletonRows(n=6){return Array.from({length:n},()=>'<div class="skeleton-row" aria-hidden="true"><div class="skeleton-box"></div><div><div class="skeleton-line"></div><div class="skeleton-line short"></div></div></div>').join('')}
function renderHomeQuick(){
 const box=$('homeQuick');if(!box)return;
 const newest=(a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''));
 const latestAlbum=[...albums].sort(newest)[0],latestSingle=tracks.filter(t=>!t.album_id).sort(newest)[0];
 const latest=latestAlbum?{title:latestAlbum.title,sub:'Último álbum',cover:albumCover(latestAlbum),action:`NBCOpenAlbum('${esc(latestAlbum.id)}')`}:latestSingle?{title:latestSingle.title,sub:'Último sencillo',cover:trackCover(latestSingle),action:`NBCPlayTrack('${esc(latestSingle.id)}')`}:null;
 const favCount=listener?favoriteTracks().length:0;
 const items=[
  {title:'Radio de la clika',sub:`${tracks.length} ${tracks.length===1?'tema':'temas'}`,icon:ICONS.play,action:'NBCPlayRadio()'},
  {title:'Tu galería',sub:listener?`${favCount} favs · ${userPlaylists.length} listas`:'Favoritos, listas y álbumes',icon:HEART_ICON,action:"NBCNav('favorites')"},
  latest?{title:latest.title,sub:latest.sub,cover:latest.cover,icon:ICONS.play,action:latest.action}:{title:'Álbumes',sub:'Explorar lanzamientos',icon:ALBUM_FALLBACK,action:"NBCNav('albums')"},
  {title:'Modo aleatorio',sub:'Mezcla toda la biblioteca',icon:ICONS.shuffle,action:'NBCShuffleAll()'},
 ];
 box.innerHTML=items.map(item=>`<button type="button" class="quick-card" onclick="${item.action}"><span class="quick-thumb" ${item.cover?coverStyle(item.cover):''}>${item.cover?'':item.icon}</span><span class="quick-meta"><strong>${esc(item.title)}</strong><small>${esc(item.sub)}</small></span></button>`).join('');
}
window.NBCNav=v=>navigate(v);
window.NBCPlayRadio=()=>{if(!tracks.length)return toast('Todavía no hay canciones.');consecutiveSkips=0;failedTracks.clear();buildQueue({type:'radio',id:null,name:'Radio de la clika'});playTrack(playback.queue[0],{queueIndex:0})};
window.NBCShuffleAll=()=>{if(!tracks.length)return toast('Todavía no hay canciones.');consecutiveSkips=0;failedTracks.clear();playback.shuffle=true;try{localStorage.setItem('nbc_shuffle','1')}catch{}renderModes();buildQueue({type:'radio',id:null,name:'Radio de la clika'});playTrack(playback.queue[0],{queueIndex:0});toast('Reproducción aleatoria activada.')};
function renderHome(){
 if(!libraryLoaded){$('homeSingles').innerHTML=skeletonCards(4);$('homeAlbums').innerHTML=skeletonCards(4);$('homeArtists').innerHTML=Array.from({length:6},()=>'<div class="skeleton-artist" aria-hidden="true"><div class="skeleton-circle" style="width:110px"></div><div class="skeleton-line short" style="width:70px"></div></div>').join('');renderHomeQuick();return}
 renderHomeQuick();
 const newest=(a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''));
 const singles=tracks.filter(t=>!t.album_id).sort(newest).slice(0,8),latestAlbums=[...albums].sort(newest).slice(0,8);
 $('homeSingles').innerHTML=libraryError&&!tracks.length?libraryErrorHtml():(singles.map(singleCard).join('')||'<div class="search-empty">Todavía no hay sencillos.</div>');
 $('homeAlbums').innerHTML=libraryError&&!albums.length?libraryErrorHtml():(latestAlbums.map(albumCard).join('')||'<div class="search-empty">Todavía no hay álbumes.</div>');
 $('homeArtists').innerHTML=MEMBERS.map(name=>{const a=artistByName(name),p=a.photo_key?mediaUrl(a.photo_key):'';return`<button class="artist-pill-card" onclick="NBCOpenArtist('${artistToken(name)}')"><span class="artist-avatar" ${coverStyle(p)}>${p?'':esc(initials(name))}</span><strong>${esc(name)}</strong></button>`}).join('');
}
function topDailyTracks(period=topPeriod){
 return [...tracks].filter(t=>t?.audio_key).sort((a,b)=>(periodPlayCount(b.id,period)-periodPlayCount(a.id,period))||String(b.created_at||'').localeCompare(String(a.created_at||''))).slice(0,10);
}
function topDailyCard(t,rank){
 const c=trackCover(t),state=cardPlaybackState('track',t.id),plays=periodPlayCount(t.id,topPeriod),unit=(TOP_PERIOD_META[topPeriod]||TOP_PERIOD_META.day).unit;
 return`<article class="media-card top-daily-card${state.current?' is-current':''}${state.playing?' playing':''}" data-track-id="${esc(t.id)}"><div class="cover-wrap"><span class="top-rank-badge">#${rank}</span><button class="cover" aria-label="Reproducir ${esc(t.title)}" ${coverStyle(c)} onclick="NBCPlayTrack('${esc(t.id)}')">${c?'':`<span class="initial">${esc(initials(trackArtists(t)[0]))}</span>`}</button><button class="card-play-fab btn-play" aria-label="${state.playing?'Pausar':'Reproducir'} ${esc(t.title)}" onclick="NBCPlayTrack('${esc(t.id)}')">${state.playing?ICONS.pause:ICONS.play}</button></div><button class="card-meta" onclick="NBCPlayTrack('${esc(t.id)}')"><strong>${esc(t.title)}</strong><span>${esc(artistText(t))}</span>${plays?`<span class="plays-pill">${plays} ${unit}</span>`:''}</button></article>`;
}
function filteredSongs(){
 let list=[...tracks];
 if(songsTypeFilter==='singles')list=list.filter(t=>!t.album_id);
 else if(songsTypeFilter==='albums')list=list.filter(t=>!!t.album_id);
 else if(songsTypeFilter==='collabs')list=list.filter(t=>trackArtists(t).length>1);
 if(songsArtistFilters.size>0)list=list.filter(t=>trackArtists(t).some(a=>songsArtistFilters.has(a)));
 if(songsSort==='oldest')list.sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||'')));
 else if(songsSort==='alpha')list.sort((a,b)=>String(a.title||'').localeCompare(String(b.title||''),'es'));
 else list.sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
 return list;
}
function syncSongsControls(){
 for(const a of [...songsArtistFilters])if(!MEMBERS.includes(a))songsArtistFilters.delete(a);
 const artistBox=$('songsArtistFilters');
 if(artistBox){
  const prevScroll=typeof artistBox.scrollLeft==='number'?artistBox.scrollLeft:0;
  const allActive=songsArtistFilters.size===0;
  artistBox.innerHTML=`<button type="button" class="chip${allActive?' active':''}" data-artist-filter="__all__" aria-pressed="${allActive}">Todos los artistas</button>`+MEMBERS.map(n=>{const on=songsArtistFilters.has(n);return`<button type="button" class="chip${on?' active':''}" data-artist-filter="${esc(n)}" aria-pressed="${on}">${esc(n)}</button>`}).join('');
  if(typeof artistBox.scrollLeft==='number')artistBox.scrollLeft=prevScroll;
  $$('[data-artist-filter]',artistBox).forEach(btn=>{
   btn.onclick=()=>{
    const name=btn.dataset.artistFilter;
    if(name==='__all__')songsArtistFilters.clear();
    else if(songsArtistFilters.has(name))songsArtistFilters.delete(name);
    else songsArtistFilters.add(name);
    visibleSongsLimit=SONGS_PAGE;renderSongs();
   };
  });
 }
 const sortSel=$('songsSort');
 if(sortSel){
  if(!['newest','oldest','alpha'].includes(songsSort))songsSort='newest';
  sortSel.value=songsSort;
  sortSel.onchange=()=>{songsSort=sortSel.value;visibleSongsLimit=SONGS_PAGE;renderSongs()};
 }
 $$('[data-songs-type]').forEach(btn=>{
  btn.classList.toggle('active',btn.dataset.songsType===songsTypeFilter);
  btn.onclick=()=>{songsTypeFilter=btn.dataset.songsType;visibleSongsLimit=SONGS_PAGE;renderSongs()};
 });
 $$('[data-top-period]').forEach(btn=>{
  const active=btn.dataset.topPeriod===topPeriod;
  btn.classList.toggle('active',active);
  btn.setAttribute('aria-selected',String(active));
  btn.onclick=()=>{
   const p=btn.dataset.topPeriod;
   if(!['day','week','month'].includes(p)||p===topPeriod)return;
   topPeriod=p;renderSongs();
  };
 });
 if($('playTopDailyBtn'))$('playTopDailyBtn').onclick=()=>{
  const top=topDailyTracks(topPeriod);if(!top.length)return;
  consecutiveSkips=0;top.forEach(t=>failedTracks.delete(t.id));
  buildQueue({type:'top10',id:topPeriod,name:(TOP_PERIOD_META[topPeriod]||TOP_PERIOD_META.day).queueName});
  playTrack(playback.queue[0],{queueIndex:0});
 };
}
function renderSongs(){
 if(!libraryLoaded){$('songsCount').textContent='Cargando…';if($('songsTopDailySection'))$('songsTopDailySection').hidden=true;$('songsList').innerHTML=skeletonRows(6);$('songsLoadMoreWrap').innerHTML='';return}
 syncSongsControls();
 const meta=TOP_PERIOD_META[topPeriod]||TOP_PERIOD_META.day,top=topDailyTracks(topPeriod),topSec=$('songsTopDailySection');
 if(topSec&&$('songsTopDaily')){
  const activePlays=top.filter(t=>periodPlayCount(t.id,topPeriod)>0).length;
  topSec.hidden=!top.length;
  if($('songsTopDailyTitle'))$('songsTopDailyTitle').textContent=meta.title;
  if($('songsTopDailyMeta'))$('songsTopDailyMeta').textContent=activePlays?meta.counted(activePlays):meta.empty;
  $('songsTopDaily').innerHTML=top.map((t,i)=>topDailyCard(t,i+1)).join('');
 }
 const list=filteredSongs(),show=list.slice(0,visibleSongsLimit);
 const hasSongFilters=songsTypeFilter!=='all'||songsArtistFilters.size>0;
 $('songsCount').textContent=`${list.length} ${list.length===1?'tema':'temas'}`;
 $('songsList').innerHTML=libraryError&&!tracks.length?libraryErrorHtml():(show.map(t=>trackRow(t)).join('')||(hasSongFilters?'<div class="search-empty"><span>No hay canciones con esos filtros.</span><button type="button" class="secondary" onclick="NBCClearSongFilters()">Limpiar filtros</button></div>':'<div class="search-empty">Todavía no hay canciones.</div>'));
 $('songsLoadMoreWrap').innerHTML=visibleSongsLimit<list.length?'<button class="secondary" onclick="NBCMoreSongs()">Cargar más canciones</button>':''
}
window.NBCClearSongFilters=()=>{songsTypeFilter='all';songsArtistFilters.clear();visibleSongsLimit=SONGS_PAGE;renderSongs()};
window.NBCMoreSongs=()=>{visibleSongsLimit+=SONGS_PAGE;renderSongs()};function renderAlbums(){if(!libraryLoaded){$('albumsCount').textContent='Cargando…';$('albumsGrid').innerHTML=skeletonCards(4);return}$('albumsCount').textContent=`${albums.length} ${albums.length===1?'álbum':'álbumes'}`;$('albumsGrid').innerHTML=libraryError&&!albums.length?libraryErrorHtml():(albums.map(albumCard).join('')||'<div class="search-empty">No hay álbumes.</div>')}function renderArtists(){$('artistsGrid').innerHTML=MEMBERS.map(artistCard).join('')}
window.NBCOpenAlbum=id=>{currentAlbumId=id;showView('albumDetail');pushRoute({view:'albumDetail',album:id})};window.NBCOpenArtist=e=>{currentArtist=decodeURIComponent(e);showView('artistDetail');pushRoute({view:'artistDetail',artist:currentArtist})};
function renderAlbumDetail(id){const a=albumById(id);if(!a)return $('albumDetail').innerHTML='<div class="search-empty">Álbum no encontrado.</div>';const c=albumCover(a),isSaved=savedAlbumIds.has(a.id);$('albumDetail').innerHTML=`<button class="page-back" onclick="NBCBack()">${ICONS.back}<span>Volver</span></button><div class="detail-hero"><div class="detail-art" ${coverStyle(c)}>${c?'':ALBUM_FALLBACK}</div><div class="detail-copy"><span class="kicker">Álbum</span><h2>${esc(a.title)}</h2><p>${esc(a.artists.join(' × '))}</p><div class="statline"><span class="stat">${a.tracks.length} pistas</span><span class="stat">${fmtLong(a.duration)}</span></div><div class="detail-actions"><button class="primary-action" data-play-album="${esc(a.id)}" onclick="NBCPlayAlbum('${esc(a.id)}')">${cardPlayContent(cardPlaybackState('album',a.id).playing)}</button><button class="ghost-action" type="button" data-save-album-id="${esc(a.id)}" aria-pressed="${isSaved}">${isSaved?'En tu galería':'Guardar álbum'}</button>${user?`<button class="ghost-action" onclick="NBCEditAlbum('${esc(a.id)}')">${EDIT_ICON} Editar álbum</button>`:''}</div></div></div><section class="content-section"><div class="section-head"><h2>Canciones</h2></div><div class="track-list">${a.tracks.map(t=>trackRow(t,{albumId:a.id})).join('')}</div></section>`;applyAmbientColor(q('.detail-hero',$('albumDetail')),c,'--hero-ambient')}
function renderArtistDetail(name){if(!MEMBERS.includes(name)){return $('artistDetail').innerHTML='<button class="page-back" onclick="NBCBack()">Volver</button><div class="search-empty">Artista no encontrado.</div>'}const a=artistByName(name),photo=a.photo_key?mediaUrl(a.photo_key):'',list=tracks.filter(t=>trackArtists(t).includes(name)).sort((x,y)=>String(y.created_at).localeCompare(String(x.created_at))),collabs=list.filter(t=>trackArtists(t).length>1),als=albums.filter(x=>x.artists.includes(name));$('artistDetail').innerHTML=`<button class="page-back" onclick="NBCBack()">${ICONS.back}<span>Volver</span></button><div class="detail-hero"><div class="detail-art round" ${coverStyle(photo)}>${photo?'':esc(initials(name))}</div><div class="detail-copy"><span class="kicker">Artista</span><h2>${esc(name)}</h2><p>${a.bio?esc(a.bio):'Miembro de New BenifaClika.'}</p><div class="statline"><span class="stat">${list.length} ${list.length===1?'tema':'temas'}</span><span class="stat">${collabs.length} ${collabs.length===1?'colaboración':'colaboraciones'}</span><span class="stat">${als.length} ${als.length===1?'álbum':'álbumes'}</span></div><div class="detail-actions"><button class="primary-action" onclick="NBCPlayArtist('${artistToken(name)}')">${ICONS.play} Reproducir artista</button>${user?`<button class="ghost-action" onclick="NBCEditArtist('${artistToken(name)}')">${EDIT_ICON} Editar perfil</button>`:''}</div></div></div>${als.length?`<section class="content-section"><div class="section-head"><h2>Álbumes</h2></div><div class="card-grid">${als.map(albumCard).join('')}</div></section>`:''}${collabs.length?`<section class="content-section"><div class="section-head"><h2>Colaboraciones</h2></div><div class="track-list">${collabs.map(t=>trackRow(t)).join('')}</div></section>`:''}<section class="content-section"><div class="section-head"><h2>Todas las canciones</h2></div><div class="track-list">${list.map(t=>trackRow(t)).join('')||'<div class="search-empty">Sin canciones.</div>'}</div></section>`;applyAmbientColor(q('.detail-hero',$('artistDetail')),photo,'--hero-ambient')}
function searchData(v){const n=norm(v);if(!n)return{tracks:[],albums:[],artists:[]};return{tracks:tracks.filter(t=>norm(`${t.title} ${artistText(t)} ${albumById(t.album_id)?.title||''}`).includes(n)),albums:albums.filter(a=>norm(`${a.title} ${a.artists.join(' ')}`).includes(n)),artists:MEMBERS.filter(name=>norm(name).includes(n)||tracks.some(t=>trackArtists(t).includes(name)&&norm(`${t.title} ${albumById(t.album_id)?.title||''}`).includes(n)))}}
function renderSuggestions(v){const box=$('searchSuggest'),isMobileOpen=$('searchWrap')?.classList?.contains('mobile-search-open');if(!v.trim()){if(isMobileOpen){box.innerHTML='<div class="search-empty-mobile">Escribe para buscar canciones, álbumes o artistas.</div>';box.classList.add('show')}else{box.classList.remove('show');box.innerHTML=''}return}const r=searchData(v);const group=(h,items,fn)=>items.length?`<div class="suggest-group"><strong>${h}</strong>${items.slice(0,4).map(fn).join('')}</div>`:'';box.innerHTML=group('Artistas',r.artists,n=>{const p=artistByName(n).photo_key?mediaUrl(artistByName(n).photo_key):'';return`<button class="suggest-item" data-a="${artistToken(n)}"><span class="suggest-thumb round" ${coverStyle(p)}>${p?'':esc(initials(n))}</span><span><strong>${esc(n)}</strong><span>Artista</span></span></button>`})+group('Álbumes',r.albums,a=>`<button class="suggest-item" data-al="${esc(a.id)}"><span class="suggest-thumb" ${coverStyle(albumCover(a))}>${albumCover(a)?'':ALBUM_FALLBACK}</span><span><strong>${esc(a.title)}</strong><span>${esc(a.artists.join(' × '))}</span></span></button>`)+group('Canciones',r.tracks,t=>`<button class="suggest-item" data-t="${esc(t.id)}"><span class="suggest-thumb" ${coverStyle(trackCover(t))}>${trackCover(t)?'':esc(initials(trackArtists(t)[0]))}</span><span><strong>${esc(t.title)}</strong><span>${esc(artistText(t))}</span></span></button>`)+`<button class="suggest-more" id="showSearchAll">Ver todos los resultados</button>`;box.classList.add('show');$$('[data-a]',box).forEach(b=>b.onclick=()=>{closeMobileSearch();NBCOpenArtist(b.dataset.a)});$$('[data-al]',box).forEach(b=>b.onclick=()=>{closeMobileSearch();NBCOpenAlbum(b.dataset.al)});$$('[data-t]',box).forEach(b=>b.onclick=()=>{closeMobileSearch();NBCPlayTrack(b.dataset.t)});$('showSearchAll').onclick=()=>openSearch(v)}
function openSearch(v){closeMobileSearch();$('globalSearch').value=v;syncSearchClear();showView('search');pushRoute({view:'search',query:v})}function renderSearch(v){const r=searchData(v),f=searchFilter;$('searchSummary').textContent=v?`Resultados para “${v}”`:'Escribe algo para buscar';let h='';if(f==='all'||f==='artists')h+=`<section class="search-group"><div class="search-group-head"><h3>Artistas</h3><span>${r.artists.length}</span></div><div class="card-grid">${r.artists.map(artistCard).join('')||'<div class="search-empty">Sin artistas.</div>'}</div></section>`;if(f==='all'||f==='albums')h+=`<section class="search-group"><div class="search-group-head"><h3>Álbumes</h3><span>${r.albums.length}</span></div><div class="card-grid">${r.albums.map(albumCard).join('')||'<div class="search-empty">Sin álbumes.</div>'}</div></section>`;if(f==='all'||f==='tracks')h+=`<section class="search-group"><div class="search-group-head"><h3>Canciones</h3><span>${r.tracks.length}</span></div><div class="track-list">${r.tracks.map(t=>trackRow(t)).join('')||'<div class="search-empty">Sin canciones.</div>'}</div></section>`;$('searchResults').innerHTML=h}
let searchTimer;$('globalSearch').oninput=e=>{syncSearchClear();clearTimeout(searchTimer);searchTimer=setTimeout(()=>renderSuggestions(e.target.value),100)};$('globalSearch').onfocus=()=>{if(isMobileSearchViewport())openMobileSearch()};$('globalSearch').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();openSearch(e.target.value)}};if($('clearSearchBtn'))$('clearSearchBtn').onclick=()=>{clearTimeout(searchTimer);$('globalSearch').value='';syncSearchClear();renderSuggestions('');if(currentView==='search')renderSearch('');$('globalSearch').focus()};if($('searchTriggerBtn'))$('searchTriggerBtn').onclick=()=>{if(isMobileSearchViewport())openMobileSearch();else $('globalSearch')?.focus()};if($('closeMobileSearchBtn'))$('closeMobileSearchBtn').onclick=()=>{resetSearch();$('globalSearch')?.blur()};document.addEventListener('click',e=>{if(!e.target?.closest?.('.search-wrap'))$('searchSuggest').classList.remove('show')});$$('#searchFilters .chip').forEach(b=>b.onclick=()=>{$$('#searchFilters .chip').forEach(x=>x.classList.remove('active'));b.classList.add('active');searchFilter=b.dataset.filter;renderSearch($('globalSearch').value)});
function shuffleArray(a){const o=[...a];for(let i=o.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[o[i],o[j]]=[o[j],o[i]]}return o}
function sourceIds(source){if(source.type==='favorites')return favoriteTracks().map(t=>t.id);if(source.type==='playlist'){const pl=userPlaylists.find(p=>p.id===source.id);return(pl?.track_ids||[]).filter(id=>trackById(id)?.audio_key)}if(source.type==='top10')return topDailyTracks(source.id||'day').map(t=>t.id);if(source.type==='album')return(albumById(source.id)?.tracks||[]).map(t=>t.id);if(source.type==='artist')return tracks.filter(t=>trackArtists(t).includes(source.id)).map(t=>t.id);return tracks.map(t=>t.id)}
const RECENT_PLAYS_KEY='nbc_recent_plays_v1',RECENT_PLAYS_MAX=60;
function readRecentPlays(){try{const raw=localStorage.getItem(RECENT_PLAYS_KEY);const parsed=raw?JSON.parse(raw):[];return Array.isArray(parsed)?parsed.filter(x=>typeof x==='string'&&x):[]}catch{return[]}}
let recentPlays=readRecentPlays();
function recordRecentPlay(id){if(!id)return;recentPlays=recentPlays.filter(x=>x!==id);recentPlays.push(id);if(recentPlays.length>RECENT_PLAYS_MAX)recentPlays=recentPlays.slice(-RECENT_PLAYS_MAX);try{localStorage.setItem(RECENT_PLAYS_KEY,JSON.stringify(recentPlays))}catch{}playback.radioSeen.add(id)}
function primaryArtistOf(id){const t=trackById(id);return(t&&trackArtists(t)[0])||''}
function spreadOrder(items,prevId=null){const arr=shuffleArray(items);let prevArtist=prevId?primaryArtistOf(prevId):'';for(let i=0;i<arr.length;i++){if(prevArtist&&primaryArtistOf(arr[i])===prevArtist){const swapIdx=arr.findIndex((id,idx)=>idx>i&&primaryArtistOf(id)!==prevArtist);if(swapIdx!==-1)[arr[i],arr[swapIdx]]=[arr[swapIdx],arr[i]]}prevArtist=primaryArtistOf(arr[i])}return arr}
function smartShuffle(ids,{excludeFirst=null}={}){const unique=[...new Set(ids)];if(unique.length<=1)return unique;const combined=[];for(const id of [...recentPlays,...playback.history]){const idx=combined.indexOf(id);if(idx!==-1)combined.splice(idx,1);combined.push(id)}const uniqueSet=new Set(unique),recentInList=combined.filter(id=>uniqueSet.has(id));const cooldownCount=Math.min(Math.floor(unique.length*0.45),25);const coolList=recentInList.slice(-cooldownCount),coolSet=new Set(coolList);const fresh=unique.filter(id=>!coolSet.has(id));const freshOrdered=spreadOrder(fresh,excludeFirst);const mid=Math.floor(coolList.length/2);const tailOlder=spreadOrder(coolList.slice(0,mid),freshOrdered.at(-1)||excludeFirst);const tailNewer=spreadOrder(coolList.slice(mid),tailOlder.at(-1)||freshOrdered.at(-1)||excludeFirst);const result=[...freshOrdered,...tailOlder,...tailNewer];if(excludeFirst&&result.length>1&&result[0]===excludeFirst){const k=result.findIndex((id,idx)=>idx>0&&id!==excludeFirst);if(k!==-1)[result[0],result[k]]=[result[k],result[0]]}return result}
function appendRadio(count=28){
 const allIds=tracks.map(t=>t.id);
 if(!allIds.length)return;
 const validSet=new Set(allIds),upcoming=new Set(playback.queue.slice(Math.max(0,playback.pos+1)));
 playback.radioDeck=playback.radioDeck.filter(id=>validSet.has(id)&&!upcoming.has(id));
 let addedCycles=0;
 while(playback.radioDeck.length<count&&addedCycles<1){
  const inDeck=new Set(playback.radioDeck);
  let remaining=allIds.filter(id=>!playback.radioSeen.has(id)&&!upcoming.has(id)&&!inDeck.has(id));
  if(!remaining.length){
   playback.radioSeen.clear();
   if(currentTrack?.id&&allIds.length>1)playback.radioSeen.add(currentTrack.id);
   const skipCurrent=allIds.length>1&&playback.radioDeck.length===0&&upcoming.size===0?currentTrack?.id:null;
   remaining=allIds.filter(id=>!upcoming.has(id)&&!inDeck.has(id)&&id!==skipCurrent);
   if(!remaining.length)remaining=allIds.filter(id=>!upcoming.has(id)&&!inDeck.has(id));
   if(!remaining.length)break;
   addedCycles++;
  }
  const anchor=playback.radioDeck.at(-1)||playback.queue.at(-1)||currentTrack?.id||null;
  const batch=playback.shuffle?smartShuffle(remaining,{excludeFirst:anchor}):remaining;
  batch.forEach(id=>playback.radioSeen.add(id));
  playback.radioDeck.push(...batch);
  if(!playback.shuffle)break;
 }
 const take=playback.radioDeck.splice(0,count);
 if(take.length)playback.queue.push(...take);
}
function buildQueue(source,startId=null){
 let ids=sourceIds(source);
 if(playback.shuffle)ids=smartShuffle(ids,{excludeFirst:startId||currentTrack?.id||null});
 if(startId&&ids.includes(startId)){const i=ids.indexOf(startId);ids=[startId,...ids.slice(0,i),...ids.slice(i+1)]}
 playback.queue=ids;playback.pos=0;playback.manualEnd=1;playback.manualEntries=[];playback.primaryLength=ids.length;playback.source=source;playback.history=[];playback.radioDeck=[];playback.radioSeen=new Set(ids);
 if(playback.queue.length<10)appendRadio();
}
function shuffleUpcomingQueue(){
 const next=Math.max(0,playback.pos+1),future=playback.queue.slice(next);
 if(new Set(future).size!==future.length){queueTools.shuffle(playback);return}
 const past=playback.queue.slice(0,next);
 if(['favorites','album','artist','playlist','top10'].includes(playback.source?.type)&&next<playback.primaryLength){
  const primaryPart=smartShuffle(playback.queue.slice(next,playback.primaryLength),{excludeFirst:currentTrack?.id||past.at(-1)||null});
  const radioPart=smartShuffle(playback.queue.slice(playback.primaryLength),{excludeFirst:primaryPart.at(-1)||currentTrack?.id||null});
  playback.queue=[...past,...primaryPart,...radioPart];
  playback.primaryLength=next+primaryPart.length;
 }else{
  const ordered=smartShuffle(future,{excludeFirst:currentTrack?.id||past.at(-1)||null});
  playback.queue=[...past,...ordered];
 }
 playback.manualEntries=[];playback.manualEnd=next;
}
function ensureQueue(){if(playback.queue.length-playback.pos<8)appendRadio();if(wantsPlayback&&!isStarting&&!isBuffering)prepareNextTrack();renderQueue()}
function contextText(){if(playback.pos>=playback.primaryLength)return'RADIO DE LA CLIKA';if(playback.source.type==='favorites')return'FAVORITOS';if(playback.source.type==='playlist')return`LISTA · ${String(playback.source.name||'').toUpperCase()}`;if(playback.source.type==='top10')return(TOP_PERIOD_META[playback.source.id]?.ctx||'TOP 10 DEL DÍA');if(playback.source.type==='album')return`ÁLBUM · ${String(playback.source.name||'').toUpperCase()}`;if(playback.source.type==='artist')return`ARTISTA · ${String(playback.source.name||'').toUpperCase()}`;return'RADIO DE LA CLIKA'}
function needsPlaybackResume(){return audio.paused||audio.ended||!!audio.error||transport.recoveryNeeded||transport.blocked}
function setPlayState(){if(document.hidden){return}const loading=!!currentTrack&&(isStarting||isBuffering),playing=!!currentTrack&&!audio.paused&&!audio.ended&&!audio.error&&!transport.recoveryNeeded&&!loading,needsResume=!!currentTrack&&(transport.recoveryNeeded||transport.blocked);['playBtn','nowPlayBtn'].forEach(id=>{const b=$(id);b?.classList.toggle('loading',loading);const i=b?.querySelector('.play-icon');if(i)i.innerHTML=playing?ICONS.pause:ICONS.play;const label=playing?'Pausar':(transport.blocked?'Reanudar reproducción':(transport.recoveryNeeded?'Reintentar reproducción':'Reproducir'));b?.setAttribute('aria-label',label);b?.setAttribute('title',label)});$('player').classList.toggle('playing',playing);$('player').classList.toggle('needs-resume',needsResume);const resumeText=transport.blocked?'PULSA PLAY PARA REANUDAR':(transport.recoveryNeeded?'PULSA PLAY PARA REINTENTAR':'');const ctxText=resumeText||contextText();if($('playerContext').textContent!==ctxText)$('playerContext').textContent=ctxText;if($('nowLargeContext').textContent!==ctxText)$('nowLargeContext').textContent=ctxText;$$('.track-row[data-track-id]').forEach(r=>{const isRowPlaying=playing&&r.dataset.trackId===currentTrack?.id;r.classList.toggle('playing',isRowPlaying);const rc=q('.row-cover',r),nextState=isRowPlaying?'1':'0';if(rc&&r.dataset.playingState!==nextState){r.dataset.playingState=nextState;const t=trackById(r.dataset.trackId),c=t?trackCover(t):'';rc.innerHTML=isRowPlaying?eqBarsHtml():(c?'':esc(initials(trackArtists(t)[0])))}});$$('[data-track-id]').forEach(r=>r.classList.toggle('playing',playing&&r.dataset.trackId===currentTrack?.id));syncPlaybackCards();renderQueue()}
function renderModes(){[['shuffleBtn',playback.shuffle],['nowShuffleBtn',playback.shuffle],['repeatBtn',playback.repeat],['nowRepeatBtn',playback.repeat]].forEach(([id,on])=>{const b=$(id);if(!b)return;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));const s=b.querySelector('small');if(s)s.textContent=on?'ON':'OFF'});const effectiveRepeat=playback.repeat&&!(typeof sleepTimer!=='undefined'&&sleepTimer.pendingEnd);if(typeof transport!=='undefined'&&transport.setRepeat)transport.setRepeat(effectiveRepeat);else audio.loop=effectiveRepeat}
function paintProgress(el,pct){if(!el)return;const value=Math.max(0,Math.min(100,Number(pct)||0));el.value=value;el.style.setProperty('--played',value+'%')}
let progressPreview=null;
function seekDuration(){
 if(typeof transport!=='undefined'&&transport.getDuration)return transport.getDuration();
 const duration=Number(audio.duration);
 return Number.isFinite(duration)&&duration>0?duration:0;
}
function renderProgress(position,duration){
 if(document.hidden)return;
 const percent=duration?(position/duration)*100:0;
 ['progress','nowProgress'].forEach(id=>paintProgress($(id),percent));
 const elapsed=position>=1?fmt(position):'0:00',total=duration?fmt(duration):'0:00';
 $('currentTime').textContent=$('nowCurrentTime').textContent=elapsed;
 $('duration').textContent=$('nowDuration').textContent=total;
}
function updateProgress(){
 const timing=typeof transport!=='undefined'&&transport.getTiming?transport.getTiming():{duration:seekDuration(),position:Math.max(0,Math.min(Number(audio.currentTime)||0,seekDuration()))};
 const duration=timing.duration,position=timing.position;
 const preview=progressPreview?.sequence===playSeq?progressPreview:null;
 renderProgress(preview?duration*preview.fraction:position,duration);
 try{
  if('mediaSession' in navigator){
   if(duration)navigator.mediaSession.setPositionState({duration,playbackRate:audio.playbackRate||1,position});
   else navigator.mediaSession.setPositionState();
  }
 }catch{}
}
const coverColorCache=new Map();
function extractCoverColor(url){
 if(!url||typeof document.createElement!=='function'||typeof Image!=='function'||!window.NBCTheme?.isDynamicCoverEnabled?.())return Promise.resolve(null);
 if(coverColorCache.has(url))return coverColorCache.get(url);
 const job=new Promise(resolve=>{
  try{
   const img=new Image();
   img.crossOrigin='anonymous';
   img.onload=()=>{
    try{
     const canvas=document.createElement('canvas');canvas.width=canvas.height=24;
     const ctx=canvas.getContext('2d');if(!ctx)return resolve(null);
     ctx.drawImage(img,0,0,24,24);
     const data=ctx.getImageData(0,0,24,24).data;
     let rSum=0,gSum=0,bSum=0,weightSum=0;
     for(let i=0;i<data.length;i+=4){
      const a=data[i+3];if(a<128)continue;
      const r=data[i],g=data[i+1],b=data[i+2];
      const max=Math.max(r,g,b),min=Math.min(r,g,b),sat=max?(max-min)/max:0,lum=(max+min)/510;
      if(lum<0.08||lum>0.92)continue;
      const w=0.35+sat*2.2;
      rSum+=r*w;gSum+=g*w;bSum+=b*w;weightSum+=w;
     }
     if(!weightSum)return resolve(null);
     const r=Math.round(rSum/weightSum)/255,g=Math.round(gSum/weightSum)/255,b=Math.round(bSum/weightSum)/255;
     const max=Math.max(r,g,b),min=Math.min(r,g,b);
     let h=0,s=0;const l=(max+min)/2;
     if(max!==min){const d=max-min;s=l>0.5?d/(2-max-min):d/(max+min);if(max===r)h=(g-b)/d+(g<b?6:0);else if(max===g)h=(b-r)/d+2;else h=(r-g)/d+4;h/=6}
     const hue=Math.round(h*360),satPct=Math.round(Math.max(42,Math.min(76,s*100))),lumPct=Math.round(Math.max(38,Math.min(54,l*100)));
     resolve(`hsl(${hue} ${satPct}% ${lumPct}%)`);
    }catch{resolve(null)}
   };
   img.onerror=()=>resolve(null);
   img.src=new URL(url,location.origin).href;
  }catch{resolve(null)}
 });
 coverColorCache.set(url,job);
 return job;
}
function applyAmbientColor(el,url,cssVar){
 if(!el?.style?.setProperty)return;
 if(!url||!window.NBCTheme?.isDynamicCoverEnabled?.()){el.style.removeProperty(cssVar);return}
 extractCoverColor(url).then(color=>{
  if(color&&window.NBCTheme?.isDynamicCoverEnabled?.())el.style.setProperty(cssVar,color);
  else el.style.removeProperty(cssVar);
 });
}
function updateNowUI({syncSession=true}={}){if(!document.hidden)syncNowFavorite();applyAudioOutput();syncBoostUI();if(document.hidden){document.title=currentTrack?`${currentTrack.title} · New BenifaClika`:'New BenifaClika';if(syncSession)syncMediaSession();return}const t=currentTrack,c=t?trackCover(t):'';const title=t?.title||'Selecciona una canción',artist=t?artistText(t):'New BenifaClika',ctx=contextText();[['playerCover',c,t],['nowLargeCover',c,t]].forEach(([id,url,tr])=>{const e=$(id);e.style.backgroundImage=url?`url("${url}")`:'';e.textContent=url?'':tr?initials(trackArtists(tr)[0]):'NBC'});$('playerTitle').textContent=title;$('nowLargeTitle').textContent=title;$('playerArtist').textContent=artist;const nowArtist=$('nowLargeArtist');if(nowArtist){if(t&&trackArtists(t).length)nowArtist.innerHTML=trackArtists(t).map(n=>`<button type="button" class="now-meta-link" data-now-artist="${artistToken(n)}">${esc(n)}</button>`).join(' × ');else nowArtist.textContent='New BenifaClika'}const nowAlbumEl=$('nowLargeAlbum'),alb=t?.album_id?albumById(t.album_id):null;if(nowAlbumEl){if(alb){nowAlbumEl.hidden=false;nowAlbumEl.innerHTML=`Álbum: <button type="button" class="now-meta-link" data-now-album="${esc(alb.id)}">${esc(alb.title)}</button>`}else{nowAlbumEl.hidden=true;nowAlbumEl.innerHTML=''}}$('playerContext').textContent=ctx;$('nowLargeContext').textContent=ctx;document.title=t?`${t.title} · New BenifaClika`:'New BenifaClika';applyAmbientColor($('nowPlayingSheet'),c,'--now-ambient');applyAmbientColor(q('.main'),c,'--ambient');if(syncSession)syncMediaSession();setPlayState()}
async function playTrack(id,{record=true,queueIndex=null}={}){
 const t=trackById(id);if(!t)return;
 if(queueIndex===null&&currentTrack?.id===id&&audio.getAttribute('src')){if(!needsPlaybackResume())transport.pause();else await startCurrent();return}
 if(queueIndex===null)failedTracks.delete(id);
 const seq=++playSeq;currentTrack=t;playback.pos=queueIndex??Math.max(0,playback.queue.indexOf(id));
 if(typeof resetPlayTracker==='function')resetPlayTracker(id,seq);
 if(record&&playback.history.at(-1)!==id)playback.history.push(id);
 if(record&&typeof recordRecentPlay==='function')recordRecentPlay(id);
 // Android can snapshot metadata as soon as play() acquires audio focus.
 // Publish the next song and clear the previous timeline before starting its source.
 syncMediaSession();try{navigator.mediaSession?.setPositionState()}catch{}
 const attempt=transport.select(mediaUrl(t.audio_key),{id:t.id,queueIndex:playback.pos});updateNowUI({syncSession:false});ensureQueue();
 if(await attempt&&seq===playSeq){try{localStorage.setItem('nbc_current_track',id)}catch{}}
}

function preserveManualEntries(){return (playback.manualEntries||[]).filter(e=>e.index>playback.pos&&playback.queue[e.index]===e.id).map(e=>e.id)}
window.NBCPlayTrack=id=>{const t=trackById(id);if(!t)return;consecutiveSkips=0;failedTracks.delete(id);if(currentTrack?.id===id&&audio.getAttribute('src'))return playTrack(id);const manual=preserveManualEntries();buildQueue({type:'radio',id:null,name:'Radio de la clika'},id);for(const mid of manual)queueTools.add(playback,mid,id);playTrack(id,{queueIndex:0})};window.NBCPlayAlbum=id=>{const a=albumById(id);if(!a?.tracks.length)return;consecutiveSkips=0;a.tracks.forEach(t=>failedTracks.delete(t.id));if(currentTrack?.album_id===id&&playback.source.type==='album'&&playback.source.id===id&&audio.getAttribute('src'))return playTrack(currentTrack.id);buildQueue({type:'album',id,name:a.title});playTrack(playback.queue[0])};window.NBCPlayArtist=e=>{const name=decodeURIComponent(e),list=tracks.filter(t=>trackArtists(t).includes(name));if(!list.length)return toast('Este artista todavía no tiene canciones.');consecutiveSkips=0;list.forEach(t=>failedTracks.delete(t.id));buildQueue({type:'artist',id:name,name});playTrack(playback.queue[0])};
window.NBCPlayAlbumTrack=(albumId,id)=>{
 const a=albumById(albumId);if(!a?.tracks.some(t=>t.id===id))return;
 consecutiveSkips=0;failedTracks.delete(id);
 if(currentTrack?.id===id&&playback.source.type==='album'&&playback.source.id===albumId)return playTrack(id);
 buildQueue({type:'album',id:albumId,name:a.title},playback.shuffle?id:null);
 playTrack(id,{queueIndex:playback.queue.indexOf(id)});
};
async function startCurrent(){
 if(!currentTrack){if(playback.queue.length){playback.pos=0;return playTrack(playback.queue[0],{queueIndex:0})}if(tracks[0]){buildQueue({type:'radio',id:null,name:'Radio de la clika'},tracks[0].id);return playTrack(tracks[0].id)}return}
 failedTracks.delete(currentTrack.id);const attempt=transport.resume();updateNowUI();prepareNextTrack();return attempt;
}
function nextTrack(manual=true){
 if(playback.repeat&&manual)audio.loop=false;
 let next=queueTools.nextIndex(playback,currentTrack?.id,failedTracks);
 if(!playback.queue[next]){appendRadio();next=queueTools.nextIndex(playback,currentTrack?.id,failedTracks)}
 const id=playback.queue[next];if(id)playTrack(id,{queueIndex:next});else{transport.pause();setPlayState()}
 if(playback.repeat&&manual&&!transport.isContinuous?.())audio.loop=true;
}

function previousTrack(){consecutiveSkips=0;if(transport.getPosition()>4){transport.seek(0);updateProgress();return}if(playback.pos>0){playback.pos--;playTrack(playback.queue[playback.pos],{queueIndex:playback.pos})}else{transport.seek(0);updateProgress()}}
function toggleShuffle(){playback.shuffle=!playback.shuffle;playback.radioDeck=[];try{localStorage.setItem('nbc_shuffle',playback.shuffle?'1':'0')}catch{}if(playback.shuffle){shuffleUpcomingQueue();renderQueue();prepareNextTrack()}renderModes();toast(playback.shuffle?'Aleatorio activado':'Aleatorio desactivado')}
function toggleRepeat(){playback.repeat=!playback.repeat;try{localStorage.setItem('nbc_repeat',playback.repeat?'1':'0')}catch{}renderModes();prepareNextTrack();toast(playback.repeat?'Bucle activado':'Bucle desactivado')}
function animateTransport(button){button.classList.remove('play-feedback');void button.offsetWidth;button.classList.add('play-feedback')}
['playBtn','nowPlayBtn'].forEach(id=>$(id).addEventListener('animationend',event=>{if(event.target===$(id))$(id).classList.remove('play-feedback')}));
$('playBtn').onclick=$('nowPlayBtn').onclick=event=>{animateTransport(event.currentTarget);if(needsPlaybackResume()){consecutiveSkips=0;startCurrent()}else transport.pause()};$('prevBtn').onclick=$('nowPrevBtn').onclick=previousTrack;$('nextBtn').onclick=$('nowNextBtn').onclick=()=>{consecutiveSkips=0;nextTrack(true)};$('shuffleBtn').onclick=$('nowShuffleBtn').onclick=toggleShuffle;$('repeatBtn').onclick=$('nowRepeatBtn').onclick=toggleRepeat;
const SLEEP_PREFS_KEY='nbc_sleep_prefs_v1';
function readSleepPrefs(){try{const raw=localStorage.getItem(SLEEP_PREFS_KEY);const p=raw?JSON.parse(raw):null;const minutes=Math.max(1,Math.min(720,Math.round(Number(p?.minutes)||30)));return{minutes,roundToTrackEnd:!!p?.roundToTrackEnd}}catch{return{minutes:30,roundToTrackEnd:false}}}
function saveSleepPrefs(minutes,roundToTrackEnd){const clean=Math.max(1,Math.min(720,Math.round(Number(minutes)||30)));sleepPrefs={minutes:clean,roundToTrackEnd:!!roundToTrackEnd};try{localStorage.setItem(SLEEP_PREFS_KEY,JSON.stringify(sleepPrefs))}catch{}}
let sleepPrefs=readSleepPrefs();
const sleepTimer={active:false,endsAt:0,roundToTrackEnd:sleepPrefs.roundToTrackEnd,pendingEnd:false,timeoutId:null,tickId:null,savedRepeat:null};
function fmtSleepBadge(ms){if(sleepTimer.pendingEnd)return'FIN';const totalSec=Math.max(0,Math.ceil(ms/1000));if(totalSec>=3600)return`${Math.floor(totalSec/3600)}h${String(Math.floor((totalSec%3600)/60)).padStart(2,'0')}`;if(totalSec>=60)return`${Math.ceil(totalSec/60)}m`;return`${totalSec}s`}
function fmtSleepCountdown(ms){const totalSec=Math.max(0,Math.ceil(ms/1000));const h=Math.floor(totalSec/3600),m=Math.floor((totalSec%3600)/60),s=totalSec%60;return h?`${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`}
function fmtSleepMinutesLabel(totalMin){const n=Math.max(1,Math.min(720,Math.round(Number(totalMin)||1)));const h=Math.floor(n/60),m=n%60;if(h&&m)return`${h} h ${m} min`;if(h)return`${h} h`;return`${m} min`}
function clearSleepTimers(){if(sleepTimer.timeoutId!==null){clearTimeout(sleepTimer.timeoutId);sleepTimer.timeoutId=null}if(sleepTimer.tickId!==null){clearTimeout(sleepTimer.tickId);sleepTimer.tickId=null}}
function renderSleepTimerUI(){
 const active=sleepTimer.active,remaining=active&&!sleepTimer.pendingEnd?Math.max(0,sleepTimer.endsAt-Date.now()):0;
 const badge=active?fmtSleepBadge(remaining):'OFF';
 const tip=active?(sleepTimer.pendingEnd?'Temporizador: al terminar la canción actual':`Temporizador: ${fmtSleepCountdown(remaining)} restantes`):'Temporizador';
 ['sleepTimerBtn','nowSleepTimerBtn'].forEach(id=>{const b=$(id);if(!b)return;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));b.setAttribute('title',tip);const s=b.querySelector('small');if(s)s.textContent=badge});
 const live=$('sleepTimerLive');
 if(live){
  live.hidden=!active;
  if(active){
   if($('sleepTimerLiveLabel'))$('sleepTimerLiveLabel').textContent=sleepTimer.pendingEnd?'Esperando fin de canción':(sleepTimer.roundToTrackEnd?'Restante (con redondeo)':'Tiempo restante');
   if($('sleepTimerCountdown'))$('sleepTimerCountdown').textContent=sleepTimer.pendingEnd?'Al acabar':fmtSleepCountdown(remaining);
  }
 }
 if($('sleepStartBtn'))$('sleepStartBtn').textContent=active?'Actualizar temporizador':'Iniciar temporizador';
 if($('sleepSecondaryBtn'))$('sleepSecondaryBtn').textContent=active?'Cerrar':'Cancelar';
}
function finishSleepTimer(silent=false){
 clearSleepTimers();
 const restoreRepeat=sleepTimer.savedRepeat;
 sleepTimer.active=false;sleepTimer.pendingEnd=false;sleepTimer.endsAt=0;sleepTimer.savedRepeat=null;
 if(restoreRepeat!==null){if(typeof transport!=='undefined'&&transport.setRepeat)transport.setRepeat(playback.repeat);else audio.loop=playback.repeat}
 transport.pause();
 setPlayState();renderSleepTimerUI();
 if(!silent)reportPlaybackProblem('Temporizador finalizado. Música pausada.');
}
function cancelSleepTimer(showToast=true){
 clearSleepTimers();
 const restoreRepeat=sleepTimer.savedRepeat;
 sleepTimer.active=false;sleepTimer.pendingEnd=false;sleepTimer.endsAt=0;sleepTimer.savedRepeat=null;
 if(restoreRepeat!==null){if(typeof transport!=='undefined'&&transport.setRepeat)transport.setRepeat(playback.repeat);else audio.loop=playback.repeat}
 if(typeof prepareNextTrack==='function')prepareNextTrack();
 renderSleepTimerUI();
 if(showToast)toast('Temporizador desactivado.');
}
function armSleepPendingEnd(){
 clearSleepTimers();
 sleepTimer.pendingEnd=true;
 if(playback.repeat&&sleepTimer.savedRepeat===null){sleepTimer.savedRepeat=true;if(typeof transport!=='undefined'&&transport.setRepeat)transport.setRepeat(false);else audio.loop=false}
 if(typeof prepareNextTrack==='function')prepareNextTrack();
 renderSleepTimerUI();
 if(!document.hidden)toast('Temporizador agotado: se pausará al terminar la canción actual.');
}
function checkSleepTimer(){
 if(!sleepTimer.active)return;
 if(sleepTimer.pendingEnd){
  if(!wantsPlayback||audio.paused||!currentTrack){finishSleepTimer(true);return}
  const timing=typeof transport!=='undefined'&&transport.getTiming?transport.getTiming():{position:Number(audio.currentTime)||0,duration:Number(audio.duration)||0};
  if(timing.duration>0&&timing.position>=timing.duration-0.35){finishSleepTimer();return}
  return;
 }
 if(Date.now()>=sleepTimer.endsAt){
  const timing=typeof transport!=='undefined'&&transport.getTiming?transport.getTiming():{position:Number(audio.currentTime)||0,duration:Number(audio.duration)||0};
  if(sleepTimer.roundToTrackEnd&&wantsPlayback&&!audio.paused&&currentTrack){
   if(timing.duration>0&&timing.position>=timing.duration-0.35)finishSleepTimer();
   else armSleepPendingEnd();
  }else{
   finishSleepTimer();
  }
 }
}
function scheduleSleepTick(){
 clearSleepTimers();
 if(!sleepTimer.active||sleepTimer.pendingEnd)return;
 const delay=Math.min(Math.max(0,sleepTimer.endsAt-Date.now())+50,2147483647);
 sleepTimer.timeoutId=setTimeout(()=>{sleepTimer.timeoutId=null;checkSleepTimer()},delay);
 const tick=()=>{sleepTimer.tickId=null;if(!sleepTimer.active||sleepTimer.pendingEnd)return;renderSleepTimerUI();checkSleepTimer();if(sleepTimer.active&&!sleepTimer.pendingEnd)sleepTimer.tickId=setTimeout(tick,1000)};
 sleepTimer.tickId=setTimeout(tick,1000);
}
function startSleepTimer(totalMinutes,roundToTrackEnd){
 const clean=Math.max(1,Math.min(720,Math.round(Number(totalMinutes)||30)));
 saveSleepPrefs(clean,roundToTrackEnd);
 if(sleepTimer.savedRepeat!==null){sleepTimer.savedRepeat=null;if(typeof transport!=='undefined'&&transport.setRepeat)transport.setRepeat(playback.repeat);else audio.loop=playback.repeat}
 sleepTimer.active=true;sleepTimer.pendingEnd=false;sleepTimer.roundToTrackEnd=!!roundToTrackEnd;sleepTimer.endsAt=Date.now()+clean*60000;
 if(typeof prepareNextTrack==='function')prepareNextTrack();
 scheduleSleepTick();renderSleepTimerUI();
 toast(`Temporizador: ${fmtSleepMinutesLabel(clean)}${sleepTimer.roundToTrackEnd?' (con redondeo)':''}.`);
}
function syncSleepFormInputs(totalMinutes){
 const clean=Math.max(1,Math.min(720,Math.round(Number(totalMinutes)||1)));
 const h=Math.floor(clean/60),m=clean%60;
 if($('sleepHoursInput'))$('sleepHoursInput').value=String(h);
 if($('sleepMinsInput'))$('sleepMinsInput').value=String(m);
 if($('sleepMinutesSlider'))$('sleepMinutesSlider').value=String(Math.min(120,clean));
 if($('sleepSelectedText'))$('sleepSelectedText').textContent=fmtSleepMinutesLabel(clean);
 $$('#sleepPresets [data-sleep-min]').forEach(btn=>btn.classList.toggle('active',Number(btn.dataset.sleepMin)===clean));
}
function readSleepFormMinutes(){
 const h=Math.max(0,Math.min(12,Math.floor(Number($('sleepHoursInput')?.value)||0)));
 const m=Math.max(0,Math.min(59,Math.floor(Number($('sleepMinsInput')?.value)||0)));
 return Math.max(1,Math.min(720,h*60+m));
}
function openSleepTimerModal(){
 const defaultMins=sleepTimer.active&&!sleepTimer.pendingEnd?Math.max(1,Math.ceil((sleepTimer.endsAt-Date.now())/60000)):sleepPrefs.minutes;
 syncSleepFormInputs(defaultMins);
 if($('sleepRoundToggle'))$('sleepRoundToggle').checked=sleepTimer.active?sleepTimer.roundToTrackEnd:sleepPrefs.roundToTrackEnd;
 renderSleepTimerUI();
 openModal('sleepTimerModal');
}
if($('sleepTimerBtn'))$('sleepTimerBtn').onclick=openSleepTimerModal;
if($('nowSleepTimerBtn'))$('nowSleepTimerBtn').onclick=openSleepTimerModal;
$$('#sleepPresets [data-sleep-min]').forEach(btn=>btn.onclick=()=>syncSleepFormInputs(Number(btn.dataset.sleepMin)));
if($('sleepMinutesSlider'))$('sleepMinutesSlider').oninput=e=>syncSleepFormInputs(Number(e.target.value));
['sleepHoursInput','sleepMinsInput'].forEach(id=>{const el=$(id);if(el)el.oninput=()=>{const h=Math.max(0,Math.min(12,Math.floor(Number($('sleepHoursInput')?.value)||0))),m=Math.max(0,Math.min(59,Math.floor(Number($('sleepMinsInput')?.value)||0)));const total=h*60+m;if($('sleepSelectedText'))$('sleepSelectedText').textContent=total>0?fmtSleepMinutesLabel(total):'1 min';if($('sleepMinutesSlider'))$('sleepMinutesSlider').value=String(Math.max(1,Math.min(120,total||1)));$$('#sleepPresets [data-sleep-min]').forEach(btn=>btn.classList.toggle('active',Number(btn.dataset.sleepMin)===total))}});
if($('sleepAdd5Btn'))$('sleepAdd5Btn').onclick=()=>{if(!sleepTimer.active)return;const base=sleepTimer.pendingEnd?Date.now():Math.max(Date.now(),sleepTimer.endsAt);if(sleepTimer.pendingEnd){sleepTimer.pendingEnd=false;if(sleepTimer.savedRepeat!==null){sleepTimer.savedRepeat=null;if(typeof transport!=='undefined'&&transport.setRepeat)transport.setRepeat(playback.repeat);else audio.loop=playback.repeat}}sleepTimer.endsAt=base+5*60000;if(typeof prepareNextTrack==='function')prepareNextTrack();scheduleSleepTick();renderSleepTimerUI();syncSleepFormInputs(Math.max(1,Math.ceil((sleepTimer.endsAt-Date.now())/60000)));toast('Se añadieron 5 minutos al temporizador.')};
if($('sleepCancelQuickBtn'))$('sleepCancelQuickBtn').onclick=()=>{cancelSleepTimer(true);closeModal('sleepTimerModal')};
if($('sleepSecondaryBtn'))$('sleepSecondaryBtn').onclick=()=>closeModal('sleepTimerModal');
if($('sleepTimerForm'))$('sleepTimerForm').onsubmit=e=>{e.preventDefault();const mins=readSleepFormMinutes();const round=!!$('sleepRoundToggle')?.checked;startSleepTimer(mins,round);closeModal('sleepTimerModal')};
renderSleepTimerUI();
const BOOST_STORAGE_KEY='nbc_track_boosts_v1';
let masterVolume=(()=>{try{const v=Number(localStorage.getItem('nbc_volume')??1);return Number.isFinite(v)?Math.max(0,Math.min(1,v)):1}catch{return 1}})();
function readLocalBoosts(){try{const raw=localStorage.getItem(BOOST_STORAGE_KEY);const parsed=raw?JSON.parse(raw):{};return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{}}catch{return{}}}
let localTrackBoosts=readLocalBoosts();
let boostCtx=null,boostSource=null,boostGain=null,boostLimiter=null;
let keepaliveCtx=null,keepaliveOsc=null,keepaliveGain=null,keepaliveRetryCount=0;
function clampBoost(v){const n=Math.round(Number(v));return Number.isFinite(n)?Math.max(0,Math.min(300,n)):100}
function getTrackBoost(id){
 if(!id)return 100;
 if(Object.prototype.hasOwnProperty.call(localTrackBoosts,id))return clampBoost(localTrackBoosts[id]);
 return 100;
}
function setLocalTrackBoost(id,pct){
 if(!id)return;
 localTrackBoosts[id]=clampBoost(pct);
 try{localStorage.setItem(BOOST_STORAGE_KEY,JSON.stringify(localTrackBoosts))}catch{}
}
function resumeBoostCtx(){if(boostCtx&&boostCtx.state!=='running')boostCtx.resume().catch(()=>{})}
function suspendPlaybackKeepalive(){
 try{if(keepaliveCtx&&keepaliveCtx.state!=='closed')keepaliveCtx.suspend?.().catch(()=>{})}catch{}
}
function ensurePlaybackKeepalive(){
 if(!isMobileAudioDevice()||boostGain||transport.isContinuous?.()||!wantsPlayback||transport.blocked||transport.recoveryNeeded)return false;
 if(keepaliveCtx){
  if(keepaliveCtx.state==='closed'){keepaliveCtx=null;keepaliveOsc=null;keepaliveGain=null}
  else{
   try{if(keepaliveCtx.state!=='running')keepaliveCtx.resume?.().catch(()=>{})}catch{}
   return true;
  }
 }
 if(document.hidden&&!navigator.userActivation?.isActive)return false;
 const Ctx=typeof AudioContext==='function'?AudioContext:(typeof webkitAudioContext==='function'?webkitAudioContext:null);
 if(!Ctx)return false;
 let ctx=null;
 try{
  try{ctx=new Ctx({latencyHint:'playback'})}catch{ctx=new Ctx()}
  const osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.type='sine';osc.frequency.value=45;gain.gain.value=0.0008;
  osc.connect(gain);gain.connect(ctx.destination);osc.start();
  ctx.addEventListener?.('statechange',()=>{
   if(ctx!==keepaliveCtx||ctx.state==='closed')return;
   if(ctx.state==='running'){keepaliveRetryCount=0;return}
   if(isMobileAudioDevice()&&!boostGain&&wantsPlayback&&!transport.blocked&&!transport.recoveryNeeded&&keepaliveRetryCount<1){
    keepaliveRetryCount++;
    try{ctx.resume?.().catch(()=>{})}catch{}
   }
  });
  keepaliveCtx=ctx;keepaliveOsc=osc;keepaliveGain=gain;keepaliveRetryCount=0;
  return true;
 }catch{
  try{ctx?.close?.().catch(()=>{})}catch{}
  keepaliveCtx=null;keepaliveOsc=null;keepaliveGain=null;
  return false;
 }
}
function syncPlaybackKeepalive(state=null){
 const wanted=state?state.wanted:wantsPlayback,blocked=state?state.blocked:transport.blocked,recoveryNeeded=state?state.recoveryNeeded:transport.recoveryNeeded;
 if(wanted&&!blocked&&!recoveryNeeded){
  if(boostGain){suspendPlaybackKeepalive();resumeBoostCtx()}
  else if(transport.isContinuous?.())suspendPlaybackKeepalive();
  else ensurePlaybackKeepalive();
 }else{
  suspendPlaybackKeepalive();
 }
}
function ensureBoostGraph(allowCreate=false){
 if(boostGain){suspendPlaybackKeepalive();resumeBoostCtx();return true}
 if(document.hidden)return false;
 if(!allowCreate&&!navigator.userActivation?.isActive)return false;
 const Ctx=typeof AudioContext==='function'?AudioContext:(typeof webkitAudioContext==='function'?webkitAudioContext:null);
 if(!Ctx||typeof audio?.addEventListener!=='function')return false;
 try{
  try{boostCtx=new Ctx({latencyHint:'playback'})}catch{boostCtx=new Ctx()}
  boostCtx.addEventListener?.('statechange',()=>{if(wantsPlayback&&!audio.paused&&boostCtx&&boostCtx.state!=='running')boostCtx.resume().catch(()=>{})});
  boostSource=boostCtx.createMediaElementSource(audio);
  boostGain=boostCtx.createGain();
  boostLimiter=boostCtx.createDynamicsCompressor();
  boostLimiter.threshold.value=-2;boostLimiter.knee.value=6;boostLimiter.ratio.value=12;
  boostLimiter.attack.value=0.003;boostLimiter.release.value=0.15;
  boostSource.connect(boostGain);boostGain.connect(boostLimiter);boostLimiter.connect(boostCtx.destination);
  suspendPlaybackKeepalive();
  return true;
 }catch{return false}
}
function applyAudioOutput({allowCreate=false}={}){
 const pct=currentTrack?getTrackBoost(currentTrack.id):100;
 if(pct>100&&ensureBoostGraph(allowCreate)){
  audio.volume=masterVolume;
  try{boostGain.gain.setValueAtTime(pct/100,boostCtx.currentTime)}catch{boostGain.gain.value=pct/100}
  resumeBoostCtx();
 }else if(boostGain){
  audio.volume=masterVolume;
  try{boostGain.gain.setValueAtTime(pct/100,boostCtx.currentTime)}catch{boostGain.gain.value=pct/100}
  if(!audio.paused||wantsPlayback)resumeBoostCtx();
 }else{
  audio.volume=Math.max(0,Math.min(1,masterVolume*(pct/100)));
 }
}
function syncBoostUI(){
 const pct=currentTrack?getTrackBoost(currentTrack.id):100;
 const barPct=`${((pct/300)*100).toFixed(2)}%`;
 const toggleBtn=$('boostToggleBtn'),toggleLabel=$('boostToggleLabel'),valLabel=$('boostValueLabel'),slider=$('boostSlider');
 const nowVal=$('nowBoostValue'),nowSlider=$('nowBoostSlider');
 if(toggleLabel)toggleLabel.textContent=`${pct}%`;
 if(toggleBtn){toggleBtn.classList.toggle('is-boosted',pct!==100);toggleBtn.disabled=!currentTrack}
 if(valLabel)valLabel.textContent=`${pct}%`;
 if(slider){slider.value=String(pct);slider.disabled=!currentTrack;slider.style?.setProperty?.('--boost-pct',barPct)}
 if(nowVal)nowVal.textContent=`${pct}%`;
 if(nowSlider){nowSlider.value=String(pct);nowSlider.disabled=!currentTrack;nowSlider.style?.setProperty?.('--boost-pct',barPct)}
 if($('boostResetBtn'))$('boostResetBtn').disabled=!currentTrack||pct===100;
 if($('nowBoostResetBtn'))$('nowBoostResetBtn').disabled=!currentTrack||pct===100;
}
function handleBoostInput(raw){
 if(!currentTrack)return;
 const pct=clampBoost(raw);
 setLocalTrackBoost(currentTrack.id,pct);
 applyAudioOutput({allowCreate:true});
 syncBoostUI();
}
if($('boostToggleBtn'))$('boostToggleBtn').onclick=e=>{
 e.stopPropagation();
 const pop=$('boostPopover');if(!pop)return;
 const open=pop.hidden;
 pop.hidden=!open;
 $('boostToggleBtn').setAttribute('aria-expanded',String(open));
};
if($('boostSlider'))$('boostSlider').oninput=e=>handleBoostInput(e.target.value);
if($('nowBoostSlider'))$('nowBoostSlider').oninput=e=>handleBoostInput(e.target.value);
if($('boostResetBtn'))$('boostResetBtn').onclick=()=>handleBoostInput(100);
if($('nowBoostResetBtn'))$('nowBoostResetBtn').onclick=()=>handleBoostInput(100);
document.addEventListener('click',e=>{
 const pop=$('boostPopover');
 if(pop&&!pop.hidden&&!e.target.closest?.('.boost-anchor')){pop.hidden=true;$('boostToggleBtn')?.setAttribute('aria-expanded','false')}
});
audio.volume=masterVolume;$('volume').value=masterVolume;$('volume').style?.setProperty?.('--vol',`${Math.round(masterVolume*100)}%`);audio.muted=readStorageFlag('nbc_muted');$('muteBtn').innerHTML=audio.muted?ICONS.mute:ICONS.volume;$('muteBtn').setAttribute('aria-label',audio.muted?'Activar sonido':'Silenciar');$('volume').oninput=e=>{const v=Number(e.target.value);masterVolume=Number.isFinite(v)?Math.max(0,Math.min(1,v)):1;e.target.style?.setProperty?.('--vol',`${Math.round(masterVolume*100)}%`);try{localStorage.setItem('nbc_volume',String(masterVolume))}catch{}applyAudioOutput()};$('muteBtn').onclick=()=>{audio.muted=!audio.muted;try{localStorage.setItem('nbc_muted',audio.muted?'1':'0')}catch{}$('muteBtn').innerHTML=audio.muted?ICONS.mute:ICONS.volume;$('muteBtn').setAttribute('aria-label',audio.muted?'Activar sonido':'Silenciar')};syncBoostUI();
for(const id of ['progress','nowProgress']){
 const slider=$(id);
 slider.addEventListener('input',()=>{
  if(progressPreview?.slider!==slider)progressPreview={slider,sequence:playSeq,fraction:0};
  if(progressPreview.sequence!==playSeq)return;
  const duration=seekDuration();
  progressPreview.fraction=Number(slider.value)/100;
  renderProgress(duration*progressPreview.fraction,duration);
 });
 slider.addEventListener('change',()=>{
  if(progressPreview?.slider!==slider)return;
  const {sequence,fraction}=progressPreview;
  progressPreview=null;
  const duration=seekDuration();
  if(sequence===playSeq&&duration)transport.seek(fraction*duration);
  updateProgress();
 });
 const cancelPreview=()=>{
  if(progressPreview?.slider!==slider)return;
  progressPreview=null;
  updateProgress();
 };
 slider.addEventListener('pointercancel',cancelPreview);
 slider.addEventListener('blur',cancelPreview);
}
function isMobileAudioDevice(){return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent||'')}
function getUpcomingTracks(count=2){
 if(playback.repeat||(typeof sleepTimer!=='undefined'&&sleepTimer.pendingEnd)||!tracks.length)return[];
 if(playback.queue.length-playback.pos<count+3)appendRadio();
 const out=[],sim={queue:[...playback.queue],pos:playback.pos,manualEnd:playback.manualEnd,primaryLength:playback.primaryLength,shuffle:playback.shuffle,repeat:false};
 let simId=currentTrack?.id||null;
 for(let i=0;i<count;i++){
  const nextIdx=queueTools.nextIndex(sim,simId,failedTracks);
  if(nextIdx<0||nextIdx>=sim.queue.length||nextIdx===sim.pos)break;
  const nextId=sim.queue[nextIdx];
  const t=trackById(nextId);
  sim.pos=nextIdx;
  if(!t?.audio_key)continue;
  simId=t.id;
  out.push({id:t.id,url:mediaUrl(t.audio_key),queueIndex:nextIdx});
 }
 return out;
}
function prepareNextTrack(){
 if(transport.isContinuous?.()){transport.syncQueue?.(getUpcomingTracks(2));return}
 if(isMobileAudioDevice()){transport.clearPrefetch();return}
 const next=trackById(playback.queue[queueTools.nextIndex(playback,currentTrack?.id,failedTracks)]);
 transport.prefetch(!playback.repeat&&next?mediaUrl(next.audio_key):'',{saveData:!!navigator.connection?.saveData});
}
function reportPlaybackProblem(message){if(document.hidden)pendingPlaybackMessage=message;else toast(message)}
const transport=new NBCBackgroundAudio({
 audio,
 continuousStream:true,
 getUpcoming:count=>getUpcomingTracks(count),
 onSegmentChange(seg){
  if(typeof sleepTimer!=='undefined'&&sleepTimer.active&&(sleepTimer.pendingEnd||Date.now()>=sleepTimer.endsAt)){finishSleepTimer();return}
  const t=trackById(seg?.id);if(!t)return;
  flushCompletedTrackPlay();
  playSeq++;currentTrack=t;
  playback.pos=(Number.isInteger(seg.queueIndex)&&playback.queue[seg.queueIndex]===t.id)?seg.queueIndex:Math.max(0,playback.queue.indexOf(t.id));
  if(playback.history.at(-1)!==t.id)playback.history.push(t.id);
  recordRecentPlay(t.id);
  try{localStorage.setItem('nbc_current_track',t.id)}catch{}
  consecutiveSkips=0;
  applyAudioOutput();
  refreshNativeSession();
  updateNowUI({syncSession:false});
  ensureQueue();
  resetPlayTracker(t.id,playSeq);
 },
 onUpcomingError(item){
  if(item?.id)failedTracks.add(item.id);
 },
 onState(state){
  wantsPlayback=state.wanted;isStarting=state.starting;isBuffering=state.buffering;
  syncPlaybackKeepalive(state);
  refreshNativeSession();
  if(state.wanted&&!state.starting&&!state.buffering)prepareNextTrack()
  setPlayState();
 },
 onEnded(){flushCompletedTrackPlay();if(typeof sleepTimer!=='undefined'&&sleepTimer.pendingEnd){finishSleepTimer();return}if(!playback.repeat)nextTrack(false)},
 onMetadata:refreshNativeSession,
 onUnavailable(){
  if(currentTrack)failedTracks.add(currentTrack.id);
  consecutiveSkips++;
  if(consecutiveSkips>=3||failedTracks.size>=tracks.length){
   consecutiveSkips=0;failedTracks.clear();transport.pause();
   reportPlaybackProblem('No se pudo reproducir el audio. Pulsa Play para reintentar o revisa la conexión.');
  }
  else nextTrack(false);
 },
 onProblem:reportPlaybackProblem
});
// Refresh at native lifecycle boundaries as Android may recreate its notification
// after ended/load, independently of the play() promise and page visibility.
function refreshNativeSession(){
 syncMediaSession();updateProgress();
 try{navigator.mediaSession.playbackState=wantsPlayback&&!transport.blocked&&!transport.recoveryNeeded?'playing':'paused'}catch{}
}
function ensureAudioSession(){try{if(navigator.audioSession&&navigator.audioSession.type!=='playback')navigator.audioSession.type='playback'}catch{}}
ensureAudioSession();
audio.addEventListener('play',()=>{ensureAudioSession();keepaliveRetryCount=0;ensurePlaybackKeepalive();resumeBoostCtx();applyAudioOutput()});
audio.addEventListener('canplay',()=>{if(wantsPlayback&&!audio.paused)resumeBoostCtx()});
audio.addEventListener('playing',()=>{consecutiveSkips=0;keepaliveRetryCount=0;ensurePlaybackKeepalive();resumeBoostCtx();applyAudioOutput();refreshNativeSession();trackPlayProgress()});
audio.addEventListener('pause',pausePlayTracker);
audio.addEventListener('durationchange',refreshNativeSession);
audio.addEventListener('seeked',()=>{pausePlayTracker();updateProgress()});audio.addEventListener('ratechange',updateProgress);
audio.addEventListener('timeupdate',()=>{if(typeof checkSleepTimer==='function')checkSleepTimer();if(typeof trackPlayProgress==='function')trackPlayProgress();updateProgress()});audio.addEventListener('emptied',()=>{if(wantsPlayback&&currentTrack)return;updateProgress()});
window.addEventListener('online',()=>transport.recover());

if('mediaSession'in navigator){const action=(n,f)=>{try{navigator.mediaSession.setActionHandler(n,f)}catch{}};action('play',()=>{consecutiveSkips=0;startCurrent()});action('pause',()=>transport.pause());action('stop',()=>transport.pause());action('previoustrack',previousTrack);action('nexttrack',()=>{consecutiveSkips=0;nextTrack(true)});action('seekbackward',d=>{transport.seek(Math.max(0,transport.getPosition()-(d.seekOffset||10)));updateProgress()});action('seekforward',d=>{const dur=seekDuration();if(dur)transport.seek(Math.min(dur,transport.getPosition()+(d.seekOffset||10)));updateProgress()});action('seekto',d=>{if(Number.isFinite(d.seekTime)){const dur=seekDuration(),target=dur?Math.max(0,Math.min(dur,d.seekTime)):Math.max(0,d.seekTime);transport.seek(target,{fastSeek:!!d.fastSeek});updateProgress()}})}
renderModes();function restoreTrackOnce(){if(window.__restored||currentTrack)return;window.__restored=true;let id=null;try{id=localStorage.getItem('nbc_current_track')}catch{}if(id&&trackById(id)){currentTrack=trackById(id);buildQueue({type:'radio',id:null,name:'Radio de la clika'},id);transport.setPendingMeta?.({id:currentTrack.id,queueIndex:playback.pos});audio.src=mediaUrl(currentTrack.audio_key);updateNowUI()}}
const sheetCloseTimers=new Map();let sheetEnterTimer=0;
function resetSheet(id){const backdrop=$(id),sheet=q('.now-sheet',backdrop);clearTimeout(sheetEnterTimer);clearTimeout(sheetCloseTimers.get(id));sheetCloseTimers.delete(id);backdrop.classList.remove('show','closing','opening');sheet?.classList.remove('dragging');sheet?.style.removeProperty('--sheet-drag');document.body.classList.remove('has-now-sheet')}
function openSheet(id,showQueue=false){resetSheet(id);setQueueView(showQueue);$(id).classList.add('show','opening');sheetEnterTimer=setTimeout(()=>$(id).classList.remove('opening'),280);document.body.classList.add('has-now-sheet');history.pushState({nbc:true,overlay:id},'',location.href);q('[data-sheet-close]',$(id))?.focus()}
function closeSheetDirect(id,{restoreFocus=true}={}){const backdrop=$(id);if(!backdrop?.classList.contains('show')||backdrop.classList.contains('closing'))return;const sheet=q('.now-sheet',backdrop);sheet?.classList.remove('dragging');backdrop.classList.add('closing');const opener=queueVisible?'nowQueueBtn':'openNowPlayingBtn';const finish=()=>{resetSheet(id);setQueueView(false);if(restoreFocus)$(opener).focus()};if(matchMedia('(prefers-reduced-motion: reduce)').matches)return finish();sheetCloseTimers.set(id,setTimeout(finish,260))}
function closeSheet(id){if(!$(id)?.classList.contains('show')||$(id).classList.contains('closing'))return;closeSheetDirect(id);if(history.state?.overlay===id)history.back()}
function navigateFromNowSheet(route){
 closeSheetDirect('nowPlayingSheet',{restoreFocus:false});
 if(route.view==='artistDetail')currentArtist=route.artist;
 else if(route.view==='albumDetail')currentAlbumId=route.album;
 showView(route.view);
 if(history.state?.overlay==='nowPlayingSheet')history.replaceState({nbc:true,route},'',routeUrl(route));
 else pushRoute(route);
}
$('openNowPlayingBtn').onclick=()=>openSheet('nowPlayingSheet');$$('[data-sheet-close]').forEach(b=>b.onclick=()=>closeSheet(b.dataset.sheetClose));
const nowSheet=q('.now-sheet',$('nowPlayingSheet'));let sheetDrag=null,sheetFrame=0;
function paintSheetDrag(){sheetFrame=0;if(sheetDrag)nowSheet.style.setProperty('--sheet-drag',`${sheetDrag.distance}px`)}
function beginSheetDrag(point,target,kind){
  if($('nowPlayingSheet').classList.contains('closing')||target.closest('button,input,a,select,textarea,.now-controls,.now-timeline')||(nowSheet.scrollTop>2&&!target.closest('.now-sheet-header')))return;
  sheetDrag={id:point.id,kind,x:point.x,y:point.y,lastY:point.y,lastTime:point.time,distance:0,velocity:0,active:false};
}
function moveSheetDrag(point){
  const drag=sheetDrag;if(!drag||point.id!==drag.id)return false;const dy=point.y-drag.y,dx=point.x-drag.x;
  if(!drag.active){if(Math.max(Math.abs(dx),Math.abs(dy))<8)return false;if(dy<=0||Math.abs(dx)>dy){sheetDrag=null;return false}drag.active=true;clearTimeout(sheetEnterTimer);$('nowPlayingSheet').classList.remove('opening');if(drag.kind==='pointer')nowSheet.setPointerCapture(drag.id);nowSheet.classList.add('dragging')}
  drag.distance=Math.max(0,dy);const dt=point.time-drag.lastTime;if(dt>0)drag.velocity=(point.y-drag.lastY)/dt;drag.lastY=point.y;drag.lastTime=point.time;if(!sheetFrame)sheetFrame=requestAnimationFrame(paintSheetDrag);return true;
}
function finishSheetDrag(point,cancelled=false){
  if(!sheetDrag||point.id!==sheetDrag.id)return;const drag=sheetDrag;sheetDrag=null;cancelAnimationFrame(sheetFrame);sheetFrame=0;nowSheet.classList.remove('dragging');if(drag.kind==='pointer'&&nowSheet.hasPointerCapture(drag.id))nowSheet.releasePointerCapture(drag.id);
  const threshold=Math.max(72,Math.min(nowSheet.clientHeight*.18,140)),velocity=point.time-drag.lastTime>100?0:drag.velocity;
  if(!cancelled&&(drag.distance>=threshold||(drag.distance>35&&velocity>.65))){nowSheet.style.setProperty('--sheet-drag',`${drag.distance}px`);closeSheet('nowPlayingSheet')}else nowSheet.style.removeProperty('--sheet-drag');
}
const pointerPoint=event=>({id:event.pointerId,x:event.clientX,y:event.clientY,time:event.timeStamp});
nowSheet.addEventListener('pointerdown',event=>{if(event.pointerType!=='touch'&&event.isPrimary&&event.button===0)beginSheetDrag(pointerPoint(event),event.target,'pointer')});
nowSheet.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')moveSheetDrag(pointerPoint(event))});
nowSheet.addEventListener('pointerup',event=>{if(event.pointerType!=='touch')finishSheetDrag(pointerPoint(event))});
nowSheet.addEventListener('pointercancel',event=>{if(event.pointerType!=='touch')finishSheetDrag(pointerPoint(event),true)});
nowSheet.addEventListener('lostpointercapture',event=>{if(event.pointerType!=='touch')finishSheetDrag(pointerPoint(event),true)});
const touchPoint=(touch,event)=>({id:touch.identifier,x:touch.clientX,y:touch.clientY,time:event.timeStamp});
nowSheet.addEventListener('touchstart',event=>{
  if(event.touches.length!==1){if(sheetDrag)finishSheetDrag({id:sheetDrag.id,time:event.timeStamp},true);return}
  beginSheetDrag(touchPoint(event.touches[0],event),event.target,'touch');
},{passive:true});
nowSheet.addEventListener('touchmove',event=>{
  if(!sheetDrag||sheetDrag.kind!=='touch')return;
  if(event.touches.length!==1||!event.cancelable){finishSheetDrag({id:sheetDrag.id,time:event.timeStamp},true);return}
  const touch=[...event.touches].find(item=>item.identifier===sheetDrag.id);if(touch&&moveSheetDrag(touchPoint(touch,event)))event.preventDefault();
},{passive:false});
function endSheetTouch(event,cancelled){if(!sheetDrag||sheetDrag.kind!=='touch')return;const touch=[...event.changedTouches].find(item=>item.identifier===sheetDrag.id);if(touch)finishSheetDrag(touchPoint(touch,event),cancelled)}
nowSheet.addEventListener('touchend',event=>endSheetTouch(event,false));nowSheet.addEventListener('touchcancel',event=>endSheetTouch(event,true));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!q('.modal-backdrop.show')&&$('nowPlayingSheet').classList.contains('show')){event.preventDefault();closeSheet('nowPlayingSheet')}});


function renderQueue(){
 if(document.hidden){return}
 const next=Math.max(0,playback.pos+1),upcoming=playback.queue.slice(next),count=upcoming.length;
 $('nowQueueBtn').setAttribute('aria-label',`Ver cola: ${count} canciones`);
 $('nowQueueBtn').setAttribute('aria-expanded',String(queueVisible));
 if(!queueVisible)return;
 $('queueSummary').textContent=`${count} ${count===1?'canción':'canciones'} a continuación`;
 const t=currentTrack,c=t?trackCover(t):'';
 $('queueCurrent').innerHTML=t?`<span class="queue-thumb" ${coverStyle(c)}>${c?'':esc(initials(trackArtists(t)[0]))}</span><div><small>Ahora suena</small><strong>${esc(t.title)}</strong><span>${esc(artistText(t))}</span></div>`:'<p>Añade canciones y pulsa Play para empezar.</p>';
 $('queueList').innerHTML=upcoming.slice(0,queueLimit).map((id,offset)=>{
  const track=trackById(id);if(!track)return'';const index=next+offset,cover=trackCover(track),added=queueTools.isManual(playback,index);
  return `<li class="queue-row"><button class="queue-song" onclick="NBCPlayQueue(${index})"><span class="queue-thumb" ${coverStyle(cover)}>${cover?'':esc(initials(trackArtists(track)[0]))}</span><span><strong>${esc(track.title)}</strong><small>${esc(artistText(track))}</small>${added?'<em>Añadida a la cola</em>':''}</span></button><button class="circle-btn" onclick="NBCRemoveQueue(${index})" aria-label="Quitar de la cola: ${esc(track.title)}">${ICONS.close}</button></li>`;
 }).join('')||'<li class="queue-empty">La cola está vacía.</li>';
 $('queueMore').hidden=count<=queueLimit;
}
function setQueueView(visible){
 queueVisible=visible;syncNowFavorite();queueLimit=50;$('nowPlaybackPanel').hidden=queueVisible;$('nowQueuePanel').hidden=!queueVisible;$('nowPlayingSheet')?.classList?.toggle?.('is-queue-mode',queueVisible);
 $('nowQueueBtn').classList.toggle('active',queueVisible);$('nowSheetTitle').textContent=visible?'Cola de reproducción':'Ahora suena';nowSheet.setAttribute('aria-label',$('nowSheetTitle').textContent);q('[data-sheet-close]',$('nowPlayingSheet'))?.setAttribute('aria-label',visible?'Cerrar cola':'Cerrar Ahora suena');nowSheet.scrollTop=0;renderQueue();
}
$('nowQueueBtn').innerHTML=QUEUE_ICON;$('nowQueueBtn').onclick=()=>openSheet('nowPlayingSheet',true);
$('queueMore').onclick=()=>{queueLimit+=50;renderQueue()};
window.NBCAddQueue=id=>{const t=trackById(id);if(!t)return;queueTools.add(playback,id,currentTrack?.id);renderQueue();prepareNextTrack();toast(`“${t.title}” añadida a la cola.`)};
window.NBCRemoveQueue=index=>{if(queueTools.remove(playback,index)){renderQueue();prepareNextTrack();toast('Canción quitada de la cola.')}};
window.NBCPlayQueue=index=>{if(index<=playback.pos||index>=playback.queue.length)return;consecutiveSkips=0;failedTracks.delete(playback.queue[index]);playTrack(playback.queue[index],{queueIndex:index})};
function syncMediaSession(){
 if(!('mediaSession'in navigator)||typeof MediaMetadata==='undefined')return;
 const t=currentTrack,cover=t?trackCover(t):'',key=t?`${t.id}:${cover}`:'';
 if(key!==artworkKey){artworkKey=key;artworkData=null;const seq=++artworkSeq;if(cover)prepareSessionArtwork(cover,seq)}
 const data=queueTools.metadata(t,t?albumById(t.album_id):null,cover,location.origin);
 if(data&&artworkData)data.artwork=[{src:artworkData,sizes:'512x512',type:'image/png'},...data.artwork];
 try{navigator.mediaSession.metadata=data?new MediaMetadata(data):null}catch{}
}
async function prepareSessionArtwork(cover,seq){
 try{const image=new Image();image.src=new URL(cover,location.origin).href;await image.decode();if(seq!==artworkSeq)return;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=512;const ctx=canvas.getContext('2d');if(!ctx)return;
  ctx.fillStyle='#15171b';ctx.fillRect(0,0,512,512);const size=Math.min(image.naturalWidth,image.naturalHeight),x=(image.naturalWidth-size)/2,y=(image.naturalHeight-size)/2;
  ctx.drawImage(image,x,y,size,size,0,0,512,512);const png=canvas.toDataURL('image/png');if(seq!==artworkSeq)return;artworkData=png;syncMediaSession();
 }catch{/* Keep the original accessible artwork if decoding is unavailable. */}
}
document.addEventListener('visibilitychange',()=>{
 syncMediaSession();
 if(!document.hidden){if(typeof checkSleepTimer==='function')checkSleepTimer();if(typeof renderSleepTimerUI==='function')renderSleepTimerUI();if(wantsPlayback&&!transport.blocked&&!transport.recoveryNeeded){keepaliveRetryCount=0;ensurePlaybackKeepalive()}resumeBoostCtx();transport.recover();if(wantsPlayback&&audio.ended&&!isStarting&&!playback.repeat)nextTrack(false);else if(wantsPlayback&&audio.paused&&!audio.ended&&!isStarting&&!transport.blocked)transport.resume();updateNowUI();renderQueue();updateProgress();if(pendingPlaybackMessage){toast(pendingPlaybackMessage);pendingPlaybackMessage=''}}
 else if(!isMobileAudioDevice())prepareNextTrack();
});

const modalFocus=new Map();
let confirmResolver=null;
function finishConfirm(answer){const r=confirmResolver;confirmResolver=null;$('confirmModal')?.classList?.remove('show');modalFocus.get('confirmModal')?.focus?.();r?.(answer)}
function confirmDialog({title='Confirmar acción',message='',confirmText='Confirmar',danger=false}={}){
 if(confirmResolver)finishConfirm(false);
 $('confirmTitle').textContent=title;$('confirmMessage').textContent=message;
 const ok=$('confirmOkBtn');ok.textContent=confirmText;ok.className=danger?'danger':'primary';
 modalFocus.set('confirmModal',document.activeElement);
 $('confirmModal').classList.add('show');
 setTimeout(()=>$('confirmCancelBtn')?.focus(),0);
 return new Promise(resolve=>{confirmResolver=resolve});
}
if($('confirmCancelBtn'))$('confirmCancelBtn').onclick=()=>finishConfirm(false);
if($('confirmCloseBtn'))$('confirmCloseBtn').onclick=()=>finishConfirm(false);
if($('confirmOkBtn'))$('confirmOkBtn').onclick=()=>finishConfirm(true);
function openModal(id){const modal=$(id);modalFocus.set(id,document.activeElement);modal.classList.add('show');const dialog=q('.modal',modal);if(dialog){dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label',q('h3',dialog)?.textContent||'Editar');}setTimeout(()=>q('input:not([type=hidden]):not([type=file]),select,button',modal)?.focus(),0)}
function closeModal(id,force=false){if(id==='confirmModal'){finishConfirm(false);return}const modal=$(id);if(!modal)return;if(!force&&modal.dataset.busy==='true'){toast('Espera a que termine el guardado.');return}if(id==='listenerModal')clearListenerSecrets();if(id==='trackModal'&&trackCoverPreviewUrl){URL.revokeObjectURL(trackCoverPreviewUrl);trackCoverPreviewUrl=''}if(id==='albumEditModal'&&albumEditCoverPreviewUrl){URL.revokeObjectURL(albumEditCoverPreviewUrl);albumEditCoverPreviewUrl=''}modal.classList.remove('show');modalFocus.get(id)?.focus?.()}
function lockForm(id){
  const form=$(id),container=form.closest('.modal-backdrop')||form.closest('#view-studio')||form,controls=$$('input,textarea,select,button',container),wasDisabled=controls.map(control=>control.disabled);
  uploadBusy=true;container.dataset.busy='true';form.setAttribute('aria-busy','true');controls.forEach(control=>control.disabled=true);
  return ()=>{controls.forEach((control,i)=>control.disabled=wasDisabled[i]);uploadBusy=false;delete container.dataset.busy;form.removeAttribute('aria-busy')};
}
async function refreshAfterSave(){try{await loadAll()}catch{toast('Guardado. No se pudo refrescar la biblioteca; recarga la página.')}loadStorageStatus()}
$$('.status').forEach(status=>{status.setAttribute('role','status');status.setAttribute('aria-live','polite')});
$('toast').setAttribute('role','status');$('toast').setAttribute('aria-live','polite');
document.addEventListener('keydown',event=>{
  if($('imageCropDialog').open)return;
  if(event.key==='Escape'&&$('searchWrap')?.classList?.contains('mobile-search-open')&&!$$('.modal-backdrop.show').length){event.preventDefault();closeMobileSearch();$('globalSearch')?.blur();return}
  const modal=$$('.modal-backdrop.show').at(-1);if(!modal)return;
  if(event.key==='Escape'){event.preventDefault();closeModal(modal.id);return}
  if(event.key==='Tab'){
    const items=$$('button,input,textarea,select,[tabindex="0"]',modal).filter(item=>!item.disabled&&item.type!=='hidden'&&item.getClientRects().length);
    if(!items.length)return;const first=items[0],last=items.at(-1);
    if(event.shiftKey&&(document.activeElement===first||!modal.contains(document.activeElement))){event.preventDefault();last.focus()}
    else if(!event.shiftKey&&(document.activeElement===last||!modal.contains(document.activeElement))){event.preventDefault();first.focus()}
  }
});$$('[data-modal-close]').forEach(b=>b.onclick=()=>closeModal(b.dataset.modalClose));
function pickerHtml(selected=[]){return MEMBERS.map(n=>`<label class="artist-option"><input type="checkbox" value="${esc(n)}" ${selected.includes(n)?'checked':''}><span>${esc(n)}</span></label>`).join('')}function selectedArtists(root){return $$('input:checked',root).map(i=>i.value)}function setPicker(root,selected){root.innerHTML=pickerHtml(selected)}
function setEditorActiveButtons(){const onStudio=user&&currentView==='studio';[$('editBtn'),$('sideEditBtn'),$('mobileEditBtn')].forEach(b=>{if(!b)return;b.hidden=!user;b.classList?.toggle('active',onStudio);if(onStudio)b.setAttribute?.('aria-current','page');else b.removeAttribute?.('aria-current')})}
async function setEditorMode(active){
 try{
  const res=await api('/api/auth/mode',{method:'POST',body:JSON.stringify({active:!!active})});
  user=!!res.authenticated;canEnableEditor=true;setEditorUI();return true;
 }catch{
  user=false;canEnableEditor=false;setEditorUI();return false;
 }
}
function syncAccountEditToggle(){
 const toggle=$('accountEditToggle'),state=$('accountEditState'),studioBtn=$('accountOpenStudioBtn');
 if(toggle)toggle.checked=!!user;
 if(state)state.textContent=user?'Activado · Puedes usar Clika For Artists y editar textos':(canEnableEditor?'Desactivado · Actívalo sin volver a escribir la contraseña':'Desactivado · Introduce la contraseña de editor para activar');
 if(studioBtn)studioBtn.hidden=!user;
}
if($('accountEditToggle'))$('accountEditToggle').onchange=async e=>{
 const next=e.target.checked;
 if(next){
  if(!user&&canEnableEditor){
   const ok=await setEditorMode(true);
   if(ok){toast('Modo edición activado.');return}
  }
  if(!user){
   e.target.checked=false;
   closeModal('listenerModal',true);
   $('loginStatus').textContent='';
   openModal('loginModal');
   $('loginPassword')?.focus();
  }
 }else if(user){
  await setEditorMode(false);
  if(currentView==='studio')navigate('home');
  toast('Modo edición desactivado.');
 }
};
if($('accountOpenStudioBtn'))$('accountOpenStudioBtn').onclick=()=>{closeModal('listenerModal',true);openStudio('batch')};
function setEditorUI(){const logged=user;setEditorActiveButtons();const label=$('editBtnLabel');if(label)label.textContent='Clika For Artists';if($('editSiteMessagesHomeBtn'))$('editSiteMessagesHomeBtn').hidden=!logged;syncBoostUI();syncAccountEditToggle();if(!logged&&currentView==='studio')showView('home',{scroll:false});else renderCurrent()}
const SLOT_OPTIONS='<option value="any">Siempre / aleatorio</option><option value="morning">Mañana (6–14h)</option><option value="afternoon">Tarde (14–21h)</option><option value="night">Noche (21–6h)</option>';
function appendHeroVariantRow(v={text:'',slot:'any'}){
 const row=document.createElement('div');row.className='msg-variant-row';
 row.innerHTML=`<input class="msg-hero-input" maxlength="160" placeholder="Título de portada" value="${esc(v.text||'')}"><select class="msg-variant-slot" aria-label="Franja horaria">${SLOT_OPTIONS}</select><button type="button" class="x-btn" aria-label="Quitar título">×</button>`;
 q('.msg-variant-slot',row).value=v.slot||'any';
 q('.x-btn',row).onclick=()=>{if($$('.msg-variant-row',$('heroVariantsList')).length>1)row.remove();else toast('Debe haber al menos un título.')};
 $('heroVariantsList').appendChild(row);
}
function appendBannerVariantRow(v={badge:'',text:'',slot:'any'}){
 const row=document.createElement('div');row.className='msg-variant-row is-banner';
 row.innerHTML=`<input class="msg-banner-badge-input" maxlength="40" placeholder="Etiqueta" value="${esc(v.badge||'')}"><input class="msg-banner-text-input" maxlength="280" placeholder="Mensaje del aviso" value="${esc(v.text||'')}"><select class="msg-variant-slot" aria-label="Franja horaria">${SLOT_OPTIONS}</select><button type="button" class="x-btn" aria-label="Quitar aviso">×</button>`;
 q('.msg-variant-slot',row).value=v.slot||'any';
 q('.x-btn',row).onclick=()=>row.remove();
 $('bannerVariantsList').appendChild(row);
}
function openSiteMessagesModal(){
 if(!user)return;
 $('msgTopSubtitle').value=siteMessages.top_subtitle||'';
 $('msgBannerVisible').checked=siteMessages.banner_visible!==false;
 $('heroVariantsList').innerHTML='';
 normalizeHeroVariants(siteMessages).forEach(v=>appendHeroVariantRow(v));
 $('bannerVariantsList').innerHTML='';
 const bVars=normalizeBannerVariants(siteMessages);
 if(bVars.length)bVars.forEach(v=>appendBannerVariantRow(v));
 else appendBannerVariantRow();
 $('siteMessagesStatus').textContent='';
 openModal('siteMessagesModal');
}
if($('addHeroVariantBtn'))$('addHeroVariantBtn').onclick=()=>appendHeroVariantRow();
if($('addBannerVariantBtn'))$('addBannerVariantBtn').onclick=()=>appendBannerVariantRow();
if($('editSiteMessagesHomeBtn'))$('editSiteMessagesHomeBtn').onclick=openSiteMessagesModal;
if($('openMessagesModalBtn'))$('openMessagesModalBtn').onclick=openSiteMessagesModal;
if($('siteMessagesForm'))$('siteMessagesForm').onsubmit=async e=>{
 e.preventDefault();if(uploadBusy)return;
 const heroVariants=$$('.msg-variant-row',$('heroVariantsList')).map(r=>({text:q('.msg-hero-input',r).value.trim(),slot:q('.msg-variant-slot',r).value})).filter(v=>v.text);
 if(!heroVariants.length){$('siteMessagesStatus').textContent='Añade al menos un título de portada.';return}
 const bannerVariants=$$('.msg-variant-row',$('bannerVariantsList')).map(r=>({badge:q('.msg-banner-badge-input',r).value.trim(),text:q('.msg-banner-text-input',r).value.trim(),slot:q('.msg-variant-slot',r).value})).filter(v=>v.badge||v.text);
 const payload={
  hero_title:heroVariants[0].text,
  top_subtitle:$('msgTopSubtitle').value.trim(),
  banner_badge:bannerVariants[0]?.badge||'',
  banner_text:bannerVariants[0]?.text||'',
  banner_visible:$('msgBannerVisible').checked,
  hero_variants:heroVariants,
  banner_variants:bannerVariants,
 };
 const unlock=lockForm('siteMessagesForm');$('siteMessagesStatus').innerHTML='<span class="spinner"></span>Guardando…';
 try{
  const res=await api('/api/settings/messages',{method:'PUT',body:JSON.stringify(payload)});
  try{localStorage.setItem('nbc_anniv_dismissed_v2','')}catch{}
  applySiteMessages(res.messages||payload,{repick:true});
  closeModal('siteMessagesModal',true);toast('Textos actualizados.');
 }catch(err){$('siteMessagesStatus').textContent=err.message}finally{unlock()}
};
function openStudio(tab=studioTab){if(!user){openModal('loginModal');return}studioTab=tab;showView('studio');pushRoute({view:'studio'});loadStorageStatus()}
async function editorEntry(){if(user){openStudio();return}if(canEnableEditor&&await setEditorMode(true)){openStudio();return}openModal('loginModal')}$('editBtn').onclick=$('sideEditBtn').onclick=$('mobileEditBtn').onclick=editorEntry;
$('loginForm').onsubmit=async e=>{e.preventDefault();$('loginStatus').innerHTML='<span class="spinner"></span>Entrando…';try{await api('/api/auth/login',{method:'POST',body:JSON.stringify({password:$('loginPassword').value})});user=true;canEnableEditor=true;$('loginPassword').value='';$('loginStatus').textContent='';closeModal('loginModal');setEditorUI();openStudio('batch')}catch(err){$('loginStatus').textContent=err.message}};
$('logoutAction').onclick=async()=>{await setEditorMode(false);if(currentView==='studio')navigate('home');toast('Modo edición desactivado.')};
async function loadStorageStatus(){try{const s=await api('/api/storage');$('storageText').textContent=`${formatBytes(s.bytes)} / ${formatBytes(s.limit_bytes)} (${s.percent.toFixed(1)}%)`;$('storageBar').style.width=`${Math.min(100,s.percent)}%`;$('storageBar').style.background=s.percent>90?'#ff8b8b':s.percent>75?'#f6cf65':'var(--active)'}catch{$('storageText').textContent='No disponible'}}$('recountStorageBtn').onclick=async()=>{try{$('storageText').textContent='Recalculando…';const s=await api('/api/storage/recount',{method:'POST'});toast(`R2 recalculado: ${formatBytes(s.bytes)}`);loadStorageStatus()}catch(e){toast(e.message)}};
// Encadre cuadrado en píxeles de origen, compartido por la vista previa y el archivo final.
function cropRect(width,height,zoom,x,y){
 const size=Math.min(width,height)/zoom;
 return {size,x:(width-size)*x,y:(height-size)*y};
}
const framedImages=new WeakMap();
function selectedImage(input){
 const original=input?.files[0],entry=framedImages.get(input);
 return entry&&entry.original===original?entry.file:original;
}
function isGifFile(file){return Boolean(file&&(file.type==='image/gif'||/\.gif$/i.test(file.name||'')))}
function bindImageCrop(input,circle=false,onSelect=()=>{}){
 input.onchange=()=>{
  const original=input.files[0];if(!original)return;
  if(isGifFile(original)){
   framedImages.set(input,{original,file:original});
   onSelect(original);
   toast('GIF animado seleccionado (se conserva la animación).');
   return;
  }
  const dialog=$('imageCropDialog'),frame=$('imageCropFrame'),canvas=$('imageCropPreview'),status=$('imageCropStatus');
  const zoom=$('imageCropZoom'),horizontal=$('imageCropX'),vertical=$('imageCropY'),apply=$('imageCropApply');
  const originalButton=$('imageCropOriginal'),cancel=$('imageCropCancel');
  const previous=framedImages.get(input);
  let bitmap=null,drag=null,result=null;
  const url=URL.createObjectURL(original),img=new Image();
  const rect=()=>cropRect(bitmap.naturalWidth,bitmap.naturalHeight,Number(zoom.value),Number(horizontal.value)/1000,Number(vertical.value)/1000);
  const controls=[zoom,horizontal,vertical];
  function draw(target){
   const ctx=target.getContext('2d'),r=rect();
   ctx.clearRect(0,0,target.width,target.height);
   ctx.drawImage(bitmap,r.x,r.y,r.size,r.size,0,0,target.width,target.height);
  }
  const redraw=()=>{if(bitmap)draw(canvas)};
  frame.classList.toggle('crop-circle',circle);zoom.value='1';horizontal.value=vertical.value='500';
  canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
  status.textContent='Cargando imagen…';apply.disabled=true;originalButton.disabled=false;cancel.disabled=false;
  controls.forEach(control=>{control.disabled=true;control.oninput=redraw});
  canvas.onpointerdown=e=>{
   if(!bitmap||apply.disabled||e.button!==0)return;
   const r=rect(),bounds=canvas.getBoundingClientRect();
   drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:Number(horizontal.value),top:Number(vertical.value),step:r.size/bounds.width};
   canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
   if(!drag||e.pointerId!==drag.id)return;
   const r=rect(),clamp=value=>Math.max(0,Math.min(1000,value));
   const roomX=bitmap.naturalWidth-r.size,roomY=bitmap.naturalHeight-r.size;
   if(roomX>0)horizontal.value=String(clamp(drag.left-(e.clientX-drag.x)*drag.step*1000/roomX));
   if(roomY>0)vertical.value=String(clamp(drag.top-(e.clientY-drag.y)*drag.step*1000/roomY));
   redraw();
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null};
  cancel.onclick=()=>dialog.close();
  originalButton.onclick=()=>{result=original;dialog.close()};
  apply.onclick=async()=>{
   if(!bitmap||apply.disabled)return;
   apply.disabled=true;originalButton.disabled=true;cancel.disabled=true;status.textContent='Preparando imagen…';
   try{
    const output=document.createElement('canvas'),size=Math.min(1200,Math.max(1,Math.round(rect().size)));
    output.width=output.height=size;draw(output);
    const blob=await new Promise(resolve=>output.toBlob(resolve,'image/webp',.94));
    if(!blob)throw new Error();
    if(!dialog.open||dialog.onclose!==closeCrop)return;
    result=new File([blob],fileBase(original)+(blob.type==='image/webp'?'.webp':'.png'),{type:blob.type});dialog.close();
   }catch{if(dialog.open){status.textContent='No se pudo recortar la imagen. Puedes reintentar o usar la original.';apply.disabled=originalButton.disabled=cancel.disabled=false}}
  };
  function closeCrop(){
   URL.revokeObjectURL(url);
   if(input.files[0]!==original)return;
   if(!result){
    input.value='';
    if(previous){const restored=new DataTransfer();restored.items.add(previous.original);input.files=restored.files;framedImages.set(input,{original:input.files[0],file:previous.file})}
    return;
   }
   framedImages.set(input,{original,file:result});onSelect(result);
  }
  dialog.onclose=closeCrop;
  dialog.showModal();
  img.onload=()=>{
   if(!dialog.open||dialog.onclose!==closeCrop||input.files[0]!==original)return;
   bitmap=img;redraw();status.textContent='';apply.disabled=false;controls.forEach(control=>control.disabled=false);
  };
  img.onerror=()=>{if(dialog.open&&dialog.onclose===closeCrop)status.textContent='No se puede previsualizar este formato. Puedes usar el original o elegir otra imagen.'};
  img.src=url;
 };
}

async function optimizeImage(file,max=1400,quality=.86){if(!file||!file.type.startsWith('image/')||isGifFile(file))return file;if(file.size<420000)return file;const bitmap=await createImageBitmap(file);const scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();const blob=await new Promise(r=>canvas.toBlob(r,'image/webp',quality));return new File([blob],file.name.replace(/\.[^.]+$/,'.webp'),{type:'image/webp'})}
function audioDuration(file){return new Promise((resolve,reject)=>{const u=URL.createObjectURL(file),a=new Audio();a.preload='metadata';a.onloadedmetadata=()=>{const d=Math.round(a.duration)||null;URL.revokeObjectURL(u);resolve(d)};a.onerror=()=>{URL.revokeObjectURL(u);reject(new Error(`No se pudo leer ${file.name}`))};a.src=u})}
async function uploadFile(file,kind,onProgress,uploadId=null){
  if(!file)throw new Error('Vuelve a seleccionar el archivo pendiente.');
  const f=kind==='audio'?file:await optimizeImage(file);
  const url=`/api/upload?kind=${encodeURIComponent(kind)}&name=${encodeURIComponent(f.name)}${uploadId?'&upload_id='+encodeURIComponent(uploadId):''}`;
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open('POST',url);xhr.withCredentials=true;xhr.timeout=180000;
    xhr.setRequestHeader('Content-Type',f.type||(isGifFile(f)?'image/gif':'application/octet-stream'));xhr.setRequestHeader('X-File-Size',String(f.size));
    xhr.upload.onprogress=event=>{if(event.lengthComputable)onProgress?.(event.loaded/event.total)};
    xhr.onload=()=>{let data={};try{data=JSON.parse(xhr.responseText)}catch{}if(xhr.status>=200&&xhr.status<300){onProgress?.(1);resolve(data)}else reject(new Error(data.error||`No se pudo subir ${f.name} (error ${xhr.status}).`))};
    xhr.onerror=()=>reject(new Error('Se ha interrumpido la conexión.'));
    xhr.ontimeout=()=>reject(new Error('La subida ha tardado demasiado.'));
    xhr.onabort=()=>reject(new Error('Subida interrumpida.'));xhr.send(f);
  });
}
async function rollbackKeys(keys){for(const key of [...keys].reverse()){try{await api(`/api/files?key=${encodeURIComponent(key)}`,{method:'DELETE'})}catch{}}}
function bindDropzone(box,input,onFiles){
 if(!box||!input)return;
 ['dragover','dragenter'].forEach(ev=>box.addEventListener(ev,e=>{e.preventDefault();if(!uploadBusy)box.classList.add('dragging')}));
 ['dragleave','drop'].forEach(ev=>box.addEventListener(ev,e=>{e.preventDefault();box.classList.remove('dragging')}));
 box.addEventListener('drop',e=>{if(!uploadBusy)onFiles(e.dataTransfer.files)});
 box.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&!uploadBusy){e.preventDefault();input.click()}});
}
function setProgressBar(boxId,textId,pctId,barId,text,pct){
 const box=$(boxId);if(!box)return;
 box.classList.add('show');
 const v=Math.max(0,Math.min(100,Math.round(Number(pct)||0)));
 $(textId).textContent=text;$(pctId).textContent=`${v}%`;$(barId).style.width=`${v}%`;
}

// Track modal editor
let trackRemoveCover=false,trackCoverPreviewUrl='';
function setTrackPreview(url){
 const p=$('trackCoverPreview');if(!p)return;
 p.style.backgroundImage=url?`url("${url}")`:'';
 p.textContent=url?'':'NBC';
}
bindImageCrop($('trackCover'),false,file=>{
 if(trackCoverPreviewUrl)URL.revokeObjectURL(trackCoverPreviewUrl);
 trackCoverPreviewUrl=URL.createObjectURL(file);trackRemoveCover=false;
 setTrackPreview(trackCoverPreviewUrl);
 if($('trackCoverClearBtn'))$('trackCoverClearBtn').hidden=false;
});
if($('trackCoverClearBtn'))$('trackCoverClearBtn').onclick=()=>{
 if(trackCoverPreviewUrl){URL.revokeObjectURL(trackCoverPreviewUrl);trackCoverPreviewUrl=''}
 framedImages.delete($('trackCover'));$('trackCover').value='';
 trackRemoveCover=true;setTrackPreview('');$('trackCoverClearBtn').hidden=true;
};
function setTrackAudioFile(file){
 if(!file)return;
 if(!file.type.startsWith('audio/')&&!/\.(mp3|m4a|wav|ogg|mpeg)$/i.test(file.name))return toast('Selecciona un archivo de audio válido.');
 const dt=new DataTransfer();dt.items.add(file);$('trackAudio').files=dt.files;
 $('trackAudioSummary').textContent=`${file.name} (${formatBytes(file.size)})`;
 if($('trackAudioClearBtn'))$('trackAudioClearBtn').hidden=false;
 if(!$('trackTitle').value.trim())$('trackTitle').value=fileBase(file);
}
if($('trackAudioClearBtn'))$('trackAudioClearBtn').onclick=()=>{
 $('trackAudio').value='';
 $('trackAudioSummary').textContent=$('trackId').value?'Audio guardado (arrastra otro para reemplazar)':'Selecciona o arrastra un audio';
 $('trackAudioClearBtn').hidden=true;
};
$('trackAudio').onchange=e=>{const f=e.target.files[0];if(f)setTrackAudioFile(f)};
bindDropzone($('trackAudioDropzone'),$('trackAudio'),files=>{if(files[0])setTrackAudioFile(files[0])});
function syncReplacedCurrentAudio(replacedIds){
 if(!currentTrack||!replacedIds?.includes(currentTrack.id))return;
 const updated=trackById(currentTrack.id);
 if(!updated)return;
 const wasPlaying=wantsPlayback&&!audio.paused&&!transport.blocked;
 currentTrack=updated;
 transport.reset();
 if(wasPlaying){
  transport.select(mediaUrl(updated.audio_key),{id:updated.id,queueIndex:playback.pos});
 }else{
  transport.setPendingMeta?.({id:updated.id,queueIndex:playback.pos});
  audio.src=mediaUrl(updated.audio_key);
 }
 updateNowUI();
}
function openTrackEditor(id=null){
 const t=id?trackById(id):null;
 if(trackCoverPreviewUrl){URL.revokeObjectURL(trackCoverPreviewUrl);trackCoverPreviewUrl=''}
 trackRemoveCover=false;
 const sub=$('trackModalSubtitle');
 if(t&&t.album_id){
  $('trackModalTitle').textContent='Editar canción del álbum';
  if(sub)sub.textContent=`Álbum: ${albumById(t.album_id)?.title||''} · Puedes editar título, artistas o sobrescribir el audio.`;
 }else if(t){
  $('trackModalTitle').textContent='Editar sencillo';
  if(sub)sub.textContent='Puedes editar título, artistas, portada o sobrescribir el archivo de audio.';
 }else{
  $('trackModalTitle').textContent='Añadir tema';
  if(sub)sub.textContent='La fecha de publicación se conserva automáticamente.';
 }
 $('trackId').value=t?.id||'';$('trackTitle').value=t?.title||'';
 $('trackAudio').value='';$('trackAudioSummary').textContent=t?'Audio guardado (arrastra otro para reemplazar)':'Selecciona o arrastra un audio';
 if($('trackAudioClearBtn'))$('trackAudioClearBtn').hidden=true;
 framedImages.delete($('trackCover'));$('trackCover').value='';
 $('trackCoverLabel').style.display=t?.album_id?'none':'';
 const existingCover=t&&!t.album_id&&t.cover_key?mediaUrl(t.cover_key):'';
 setTrackPreview(existingCover);
 if($('trackCoverClearBtn'))$('trackCoverClearBtn').hidden=!existingCover;
 $('trackUploadProgress').classList.remove('show');
 setPicker($('trackArtists'),t?trackArtists(t):[]);
 $('trackStatus').textContent='';openModal('trackModal');
}
window.NBCEditTrack=id=>openTrackEditor(id);
$('trackForm').onsubmit=async e=>{
 e.preventDefault();if(uploadBusy)return;
 const id=$('trackId').value||null,t=id?trackById(id):null,title=$('trackTitle').value.trim(),artistsSel=selectedArtists($('trackArtists')),audioFile=$('trackAudio').files[0],coverFile=selectedImage($('trackCover'));
 if(!title||!artistsSel.length)return $('trackStatus').textContent='Falta título o artistas.';
 if(!id&&!audioFile)return $('trackStatus').textContent='Selecciona un audio.';
 const unlock=lockForm('trackForm');$('trackStatus').innerHTML='<span class="spinner"></span>Guardando…';const uploaded=[];
 try{
  let audio_key=t?.audio_key,cover_key=trackRemoveCover?null:t?.cover_key,duration=t?.duration_seconds||null;
  if(audioFile){
   setProgressBar('trackUploadProgress','trackProgressText','trackProgressPct','trackProgressBar','Leyendo audio…',5);
   duration=await audioDuration(audioFile);
   const up=await uploadFile(audioFile,'audio',f=>setProgressBar('trackUploadProgress','trackProgressText','trackProgressPct','trackProgressBar','Subiendo audio…',5+f*(coverFile?70:85)));
   audio_key=up.key;uploaded.push(up.key);
  }
  if(coverFile){
   const up=await uploadFile(coverFile,'cover',f=>setProgressBar('trackUploadProgress','trackProgressText','trackProgressPct','trackProgressBar','Subiendo portada…',75+f*18));
   cover_key=up.key;uploaded.push(up.key);
  }
  setProgressBar('trackUploadProgress','trackProgressText','trackProgressPct','trackProgressBar','Guardando en biblioteca…',96);
  const payload={title,artists:artistsSel,audio_key,cover_key,duration_seconds:duration};
  if(id)await api(`/api/tracks/${encodeURIComponent(id)}`,{method:'PUT',body:JSON.stringify(payload)});
  else await api('/api/tracks',{method:'POST',body:JSON.stringify(payload)});
  setProgressBar('trackUploadProgress','trackProgressText','trackProgressPct','trackProgressBar','Listo.',100);
  closeModal('trackModal',true);await refreshAfterSave();if(id&&audioFile)syncReplacedCurrentAudio([id]);toast(id?'Tema actualizado.':'Tema añadido.');
 }catch(err){await rollbackKeys(uploaded);$('trackStatus').textContent=err.message}finally{unlock()}
};
window.NBCDeleteTrack=async id=>{
 const t=trackById(id);if(!t)return;
 if(!await confirmDialog({title:'Borrar canción',message:`¿Borrar “${t.title}”? Esta acción eliminará su audio de la biblioteca.`,confirmText:'Borrar',danger:true}))return;
 try{await api(`/api/tracks/${encodeURIComponent(id)}`,{method:'DELETE'});if(currentTrack?.id===id){transport.reset();currentTrack=null;audio.removeAttribute?.('src');audio.load?.();try{localStorage.setItem('nbc_current_track','')}catch{}updateNowUI()}await loadAll();loadStorageStatus();toast('Tema borrado.')}catch(e){toast(e.message)}
};
function fileBase(f){return f.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim()}

// Studio & Batch Single Upload
let batchItems=[],batchDefaultArtists=[],batchSharedCover={file:null,url:'',key:null},batchCoverTargetId=null;
const BATCH_STATUS_LABEL={pending:'Pendiente',uploading:'Subiendo…',done:'Subida',error:'Error'};
function syncBatchSummary(){
 const pending=batchItems.filter(x=>x.status==='pending'||x.status==='error').length;
 const btn=$('batchSubmitBtn');
 if(btn)btn.textContent=pending?`Subir ${pending} ${pending===1?'canción':'canciones'}`:'Subir canciones';
}
function renderBatchDefaults(){
 batchDefaultArtists=batchDefaultArtists.filter(a=>MEMBERS.includes(a));
 const box=$('batchDefaultArtists');
 if(box){
  setPicker(box,batchDefaultArtists);
  box.onchange=()=>{batchDefaultArtists=selectedArtists(box)};
 }
 const prev=$('batchSharedCoverPreview'),sum=$('batchSharedCoverSummary'),clr=$('batchSharedCoverClear');
 if(prev){prev.style.backgroundImage=batchSharedCover.url?`url("${batchSharedCover.url}")`:'';prev.textContent=batchSharedCover.url?'':'NBC'}
 if(sum)sum.textContent=batchSharedCover.file?`Portada compartida: ${batchSharedCover.file.name}`:'Sin portada compartida';
 if(clr)clr.hidden=!batchSharedCover.file;
}
function renderBatchRows(){
 const box=$('batchRows');if(!box)return;
 syncBatchSummary();
 if(!batchItems.length){
  box.innerHTML='<div class="batch-empty">Todavía no has añadido archivos. Arrastra tus canciones arriba para empezar.</div>';
  return;
 }
 box.innerHTML=batchItems.map((item,i)=>{
  const coverUrl=item.coverUrl||batchSharedCover.url||'';
  const badge=BATCH_STATUS_LABEL[item.status]||'Pendiente';
  const locked=item.status==='done'||item.status==='uploading';
  return`<div class="batch-row is-${item.status}" data-batch-id="${esc(item.id)}">
   <div class="batch-row-top">
    <button type="button" class="batch-cover-btn" data-batch-cover="${esc(item.id)}" title="Elegir portada individual" aria-label="Portada de ${esc(item.title)}" ${coverStyle(coverUrl)} ${locked?'disabled':''}>${coverUrl?'':'<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.5"/><path d="m21 16-5-5-6 6-3-3-4 4"/></svg>'}</button>
    <div class="batch-row-main">
     <input class="batch-row-title" maxlength="120" value="${esc(item.title)}" placeholder="Título de la canción" ${locked?'disabled':''}>
     <div class="batch-row-meta"><span>#${i+1} · ${esc(item.file.name)}</span><span>${formatBytes(item.file.size)}</span>${item.duration?`<span>${fmt(item.duration)}</span>`:''}<span class="batch-badge is-${item.status}">${badge}</span></div>
    </div>
    <button type="button" class="circle-btn" data-batch-remove="${esc(item.id)}" aria-label="Quitar ${esc(item.title)}" title="Quitar" ${locked?'disabled':''}>${ICONS.close}</button>
   </div>
   <div class="artist-picker batch-row-artists">${pickerHtml(item.artists)}</div>
   <div class="batch-row-bar"><i style="width:${item.progress}%"></i></div>
   ${item.error?`<div class="batch-row-error">${esc(item.error)}</div>`:''}
  </div>`;
 }).join('');
 $$('.batch-row',box).forEach(el=>{
  const id=el.dataset.batchId,item=batchItems.find(x=>x.id===id);if(!item)return;
  const titleEl=q('.batch-row-title',el);
  if(titleEl)titleEl.oninput=()=>{item.title=titleEl.value;if(item.status==='error')item.error=''};
  const artEl=q('.batch-row-artists',el);
  if(artEl){
   if(item.status==='done'||item.status==='uploading')$$('input',artEl).forEach(inp=>inp.disabled=true);
   artEl.onchange=()=>{item.artists=selectedArtists(artEl)};
  }
 });
 $$('[data-batch-cover]',box).forEach(btn=>btn.onclick=()=>{
  if(uploadBusy)return;
  batchCoverTargetId=btn.dataset.batchCover;
  $('batchRowCoverInput').value='';$('batchRowCoverInput').click();
 });
 $$('[data-batch-remove]',box).forEach(btn=>btn.onclick=()=>{
  if(uploadBusy)return;
  const idx=batchItems.findIndex(x=>x.id===btn.dataset.batchRemove);if(idx<0)return;
  const [removed]=batchItems.splice(idx,1);
  if(removed?.coverUrl)URL.revokeObjectURL(removed.coverUrl);
  renderBatchRows();
 });
}
function addBatchFiles(files){
 if(uploadBusy)return;
 const list=[...files].filter(f=>f.type.startsWith('audio/')||/\.(mp3|m4a|wav|ogg|mpeg)$/i.test(f.name));
 if(!list.length)return toast('Selecciona archivos de audio.');
 const defArtists=[...batchDefaultArtists];
 let added=0;
 for(const file of list){
  const dup=batchItems.some(x=>x.file.name===file.name&&x.file.size===file.size&&x.file.lastModified===file.lastModified);
  if(dup)continue;
  const item={id:crypto.randomUUID(),file,title:fileBase(file),artists:[...defArtists],duration:null,coverFile:null,coverUrl:'',status:'pending',progress:0,error:''};
  batchItems.push(item);added++;
  audioDuration(file).then(d=>{item.duration=d;const row=q(`[data-batch-id="${item.id}"] .batch-row-meta`,$('batchRows'));if(row&&d&&!row.textContent.includes(fmt(d))){const sp=document.createElement('span');sp.textContent=fmt(d);row.insertBefore(sp,q('.batch-badge',row))}}).catch(()=>{});
 }
 if(!added)return toast('Esos archivos ya están en la lista.');
 $('batchMultiAudio').value='';
 $('batchStatus').textContent='';
 renderBatchRows();
}
bindDropzone($('batchDropzone'),$('batchMultiAudio'),addBatchFiles);
if($('batchMultiAudio'))$('batchMultiAudio').onchange=e=>addBatchFiles(e.target.files);
if($('batchApplyArtistsBtn'))$('batchApplyArtistsBtn').onclick=()=>{
 const sel=selectedArtists($('batchDefaultArtists'));
 if(!sel.length)return toast('Elige al menos un artista por defecto.');
 batchDefaultArtists=sel;
 batchItems.forEach(item=>{if(item.status==='pending'||item.status==='error')item.artists=[...sel]});
 renderBatchRows();toast('Artistas aplicados a la lista.');
};
if($('batchSharedCover'))bindImageCrop($('batchSharedCover'),false,file=>{
 if(batchSharedCover.url)URL.revokeObjectURL(batchSharedCover.url);
 batchSharedCover={file,url:URL.createObjectURL(file),key:null};
 renderBatchDefaults();renderBatchRows();
});
if($('batchSharedCoverClear'))$('batchSharedCoverClear').onclick=()=>{
 if(batchSharedCover.url)URL.revokeObjectURL(batchSharedCover.url);
 batchSharedCover={file:null,url:'',key:null};$('batchSharedCover').value='';framedImages.delete($('batchSharedCover'));
 renderBatchDefaults();renderBatchRows();
};
if($('batchRowCoverInput'))bindImageCrop($('batchRowCoverInput'),false,file=>{
 const item=batchItems.find(x=>x.id===batchCoverTargetId);batchCoverTargetId=null;
 if(!item)return;
 if(item.coverUrl)URL.revokeObjectURL(item.coverUrl);
 item.coverFile=file;item.coverUrl=URL.createObjectURL(file);
 renderBatchRows();
});
if($('batchClearBtn'))$('batchClearBtn').onclick=async()=>{
 if(uploadBusy||!batchItems.length)return;
 const hasPending=batchItems.some(x=>x.status==='pending'||x.status==='error');
 if(hasPending&&!await confirmDialog({title:'Limpiar lista',message:'Se quitarán las canciones pendientes de la cola de subida.',confirmText:'Limpiar'}))return;
 batchItems.forEach(x=>{if(x.coverUrl)URL.revokeObjectURL(x.coverUrl)});
 batchItems=[];$('batchProgress').classList.remove('show');$('batchStatus').textContent='';
 renderBatchRows();
};
function updateBatchRowVisual(item){
 const row=q(`[data-batch-id="${item.id}"]`,$('batchRows'));if(!row)return;
 row.className=`batch-row is-${item.status}`;
 const badge=q('.batch-badge',row);if(badge){badge.className=`batch-badge is-${item.status}`;badge.textContent=BATCH_STATUS_LABEL[item.status]||'Pendiente'}
 const bar=q('.batch-row-bar i',row);if(bar)bar.style.width=`${item.progress}%`;
 let errEl=q('.batch-row-error',row);
 if(item.error){if(!errEl){errEl=document.createElement('div');errEl.className='batch-row-error';row.appendChild(errEl)}errEl.textContent=item.error}
 else if(errEl)errEl.remove();
}
if($('batchForm'))$('batchForm').onsubmit=async e=>{
 e.preventDefault();if(uploadBusy)return;
 const pending=batchItems.filter(x=>x.status==='pending'||x.status==='error');
 if(!pending.length)return $('batchStatus').textContent='Añade al menos una canción pendiente.';
 for(const item of pending){
  if(!item.title.trim()||!item.artists.length){
   item.status='error';item.error='Falta título o artista.';renderBatchRows();
   return $('batchStatus').textContent='Revisa las canciones marcadas en rojo: necesitan título y artista.';
  }
 }
 const unlock=lockForm('batchForm');
 $('batchStatus').textContent='';
 let sharedUploadedInRun=false,okCount=0,errCount=0;
 try{
  const needsShared=batchSharedCover.file&&!batchSharedCover.key&&pending.some(x=>!x.coverFile);
  if(needsShared){
   setProgressBar('batchProgress','batchProgressText','batchProgressPct','batchProgressBar','Subiendo portada compartida…',2);
   const up=await uploadFile(batchSharedCover.file,'cover');
   batchSharedCover.key=up.key;sharedUploadedInRun=true;
  }
  for(let i=0;i<pending.length;i++){
   const item=pending[i],itemUploaded=[];
   item.status='uploading';item.error='';item.progress=4;updateBatchRowVisual(item);
   try{
    if(!item.duration)item.duration=await audioDuration(item.file);
    let cover_key=batchSharedCover.key||null;
    if(item.coverFile){
     const cup=await uploadFile(item.coverFile,'cover');
     cover_key=cup.key;itemUploaded.push(cup.key);
    }
    const up=await uploadFile(item.file,'audio',f=>{
     item.progress=Math.round(8+f*84);
     updateBatchRowVisual(item);
     setProgressBar('batchProgress','batchProgressText','batchProgressPct','batchProgressBar',`Subiendo ${i+1}/${pending.length}: ${item.title.trim()}`,((i+f)/pending.length)*100);
    });
    itemUploaded.push(up.key);
    item.progress=95;updateBatchRowVisual(item);
    await api('/api/tracks',{method:'POST',body:JSON.stringify({title:item.title.trim(),artists:item.artists,audio_key:up.key,cover_key,duration_seconds:item.duration})});
    item.status='done';item.progress=100;okCount++;updateBatchRowVisual(item);
   }catch(err){
    await rollbackKeys(itemUploaded);
    item.status='error';item.progress=0;item.error=err.message;errCount++;updateBatchRowVisual(item);
   }
  }
  if(!okCount&&sharedUploadedInRun&&batchSharedCover.key){
   await rollbackKeys([batchSharedCover.key]);batchSharedCover.key=null;
  }
  setProgressBar('batchProgress','batchProgressText','batchProgressPct','batchProgressBar',errCount?`Completado: ${okCount} subidas, ${errCount} con error.`:`${okCount} ${okCount===1?'canción subida':'canciones subidas'}.`,100);
  if(okCount>0)await refreshAfterSave();
  renderBatchRows();
  toast(errCount?`${okCount} subidas · ${errCount} con error.`:`${okCount} ${okCount===1?'canción subida':'canciones subidas'}.`);
 }catch(err){
  $('batchStatus').textContent=err.message;
 }finally{unlock()}
};

// Album Draft Upload
let albumDraft=null,draftTimer,draftWrites=Promise.resolve(),albumCoverPreviewUrl='',albumDefaultArtists=[];
const fileInfo=file=>file?{name:file.name,size:file.size,lastModified:file.lastModified,type:file.type}:null;
const fileNameKey=name=>String(name||'').trim().toLowerCase();
function draftRow(){return {id:crypto.randomUUID(),title:'',artists:[...albumDefaultArtists],file:null,fileInfo:null,uploadId:crypto.randomUUID(),key:null,duration:null}}
function newAlbumDraft(){return {version:1,id:crypto.randomUUID(),title:'',cover:{file:null,fileInfo:null,uploadId:crypto.randomUUID(),key:null},rows:Array.from({length:4},draftRow),cleanupKeys:[],commitAttempted:false}}
function rememberOldKey(item){if(item.key)(albumDraft.cleanupKeys||=[]).push(item.key)}
function readAlbumFields(){
  if(!albumDraft)return;
  albumDraft.title=$('albumTitle').value;
  $$('.album-track',$('albumRows')).forEach((element,i)=>{
    const row=albumDraft.rows[i];if(!row)return;
    row.title=q('.album-row-title',element).value;
    row.artists=selectedArtists(q('.album-row-artists',element));
  });
}
function persistAlbumDraft(){
  clearTimeout(draftTimer);
  if(!albumDraft)return Promise.resolve();
  readAlbumFields();
  const snapshot=structuredClone(albumDraft);
  draftWrites=draftWrites.catch(()=>{}).then(async()=>{
    const result=await NBCAlbumDraft.save(snapshot);
    if(albumDraft?.id!==snapshot.id)return;
    $('albumDraftNotice').textContent=result.filesStored?'Borrador guardado en este navegador. Puedes cerrar y continuar después.':result.persistent?'Datos y avances guardados. Si cierras, tendrás que volver a seleccionar los archivos pendientes.':'Este navegador no permite guardar el borrador. Mantén esta pestaña abierta para conservarlo.';
  });
  return draftWrites;
}
function scheduleAlbumDraft(){clearTimeout(draftTimer);draftTimer=setTimeout(persistAlbumDraft,450)}
function draftAudioText(row){return row.key?'✓ Audio subido':row.file?'Listo: '+row.file.name:row.fileInfo?'Vuelve a seleccionar '+row.fileInfo.name:'Selecciona un audio'}
function syncAlbumDefaultArtists(){
 albumDefaultArtists=albumDefaultArtists.filter(a=>MEMBERS.includes(a));
 const box=$('albumDefaultArtists');if(!box)return;
 setPicker(box,albumDefaultArtists);
 box.onchange=()=>{albumDefaultArtists=selectedArtists(box)};
}
function syncAlbumCoverPreview(){
 const prev=$('albumCoverPreview');if(!prev)return;
 if(albumCoverPreviewUrl){URL.revokeObjectURL(albumCoverPreviewUrl);albumCoverPreviewUrl=''}
 let url='';
 if(albumDraft?.cover?.key)url=mediaUrl(albumDraft.cover.key);
 else if(albumDraft?.cover?.file){albumCoverPreviewUrl=URL.createObjectURL(albumDraft.cover.file);url=albumCoverPreviewUrl}
 prev.style.backgroundImage=url?`url("${url}")`:'';
 prev.textContent=url?'':'NBC';
}
function moveAlbumDraftRow(from,to){
 if(uploadBusy||!albumDraft||to<0||to>=albumDraft.rows.length||from===to)return;
 readAlbumFields();
 const [item]=albumDraft.rows.splice(from,1);
 albumDraft.rows.splice(to,0,item);
 renderAlbumDraft();persistAlbumDraft();
}
function removeAlbumDraftRow(index){
 if(uploadBusy||!albumDraft||albumDraft.rows.length<=1)return;
 readAlbumFields();
 const [removed]=albumDraft.rows.splice(index,1);
 if(removed)rememberOldKey(removed);
 renderAlbumDraft();persistAlbumDraft();
}
function renderAlbumDraft(){
 syncAlbumDefaultArtists();syncAlbumCoverPreview();
 $('albumTrackCount').value=albumDraft.rows.length;
 $('albumFilesSummary').textContent=`${albumDraft.rows.filter(row=>row.key||row.file).length}/${albumDraft.rows.length} audios preparados`;
 $('albumCover').required=false;
 $('albumCoverSummary').textContent=albumDraft.cover.key?'✓ Portada subida':albumDraft.cover.file?'Portada preparada: '+albumDraft.cover.file.name:albumDraft.cover.fileInfo?'Vuelve a seleccionar '+albumDraft.cover.fileInfo.name:'Selecciona una portada';
 $('albumRows').innerHTML=albumDraft.rows.map((row,i)=>`<div class="album-track" data-index="${i}" draggable="true"><div class="album-track-head"><div class="reorder-controls"><span class="drag-handle" title="Arrastrar para reordenar" aria-hidden="true">⋮⋮</span><strong>Pista ${i+1}</strong></div><div class="album-track-tools"><span>${row.key?'Subida':row.fileInfo?esc(row.fileInfo.name):`${i+1}/${albumDraft.rows.length}`}</span><button type="button" class="reorder-btn" data-draft-move="-1" data-row-idx="${i}" aria-label="Subir pista ${i+1}" ${i===0?'disabled':''}>↑</button><button type="button" class="reorder-btn" data-draft-move="1" data-row-idx="${i}" aria-label="Bajar pista ${i+1}" ${i===albumDraft.rows.length-1?'disabled':''}>↓</button>${albumDraft.rows.length>1?`<button type="button" class="album-remove-track" data-draft-remove="${i}">Quitar</button>`:''}</div></div><label>Título<input class="album-row-title" maxlength="120" value="${esc(row.title)}" required></label><fieldset><legend>Artistas / colaboradores</legend><div class="artist-picker album-row-artists">${pickerHtml(row.artists)}</div></fieldset><label>Audio<input class="album-row-audio" type="file" accept="audio/*,.mp3,.mpeg,.m4a,.wav,.ogg"><small class="selected-audio">${esc(draftAudioText(row))}</small></label></div>`).join('');
 $$('.album-row-audio',$('albumRows')).forEach((input,i)=>input.onchange=async ()=>{
   const file=input.files[0];if(!file)return;readAlbumFields();const row=albumDraft.rows[i];
   const key=fileNameKey(file.name);
   const dup=albumDraft.rows.some((other,j)=>j!==i&&fileNameKey(other.file?.name||other.fileInfo?.name)===key);
   if(dup&&!await confirmDialog({title:'Archivo duplicado',message:`El archivo “${file.name}” ya está en este álbum. ¿Quieres subirlo igualmente?`,confirmText:'Añadir igualmente'})){
    input.value='';return;
   }
   rememberOldKey(row);Object.assign(row,{file,fileInfo:fileInfo(file),uploadId:crypto.randomUUID(),key:null,duration:null});
   if(!row.title)row.title=fileBase(file);renderAlbumDraft();persistAlbumDraft();
 });
 $$('[data-draft-move]',$('albumRows')).forEach(btn=>btn.onclick=()=>moveAlbumDraftRow(Number(btn.dataset.rowIdx),Number(btn.dataset.rowIdx)+Number(btn.dataset.draftMove)));
 $$('[data-draft-remove]',$('albumRows')).forEach(btn=>btn.onclick=()=>removeAlbumDraftRow(Number(btn.dataset.draftRemove)));
 let dragIdx=null;
 $$('.album-track',$('albumRows')).forEach(el=>{
  el.ondragstart=e=>{if(e.target.closest('input,button'))return e.preventDefault();dragIdx=Number(el.dataset.index);el.classList.add('is-dragging');e.dataTransfer.effectAllowed='move'};
  el.ondragend=()=>{dragIdx=null;$$('.album-track',$('albumRows')).forEach(x=>x.classList.remove('is-dragging','drag-over'))};
  el.ondragover=e=>{if(dragIdx===null)return;e.preventDefault();el.classList.add('drag-over')};
  el.ondragleave=()=>el.classList.remove('drag-over');
  el.ondrop=e=>{if(dragIdx===null)return;e.preventDefault();const target=Number(el.dataset.index);if(dragIdx!==target)moveAlbumDraftRow(dragIdx,target)};
 });
 $('saveAlbumBtn').textContent=albumDraft.rows.some(row=>row.key)||albumDraft.cover.key?'Continuar subida':'Subir álbum';
}
function buildAlbumRows(n){
  if(uploadBusy||!albumDraft)return;
  readAlbumFields();n=Math.max(1,Math.min(50,Number(n)||1));
  if(n<albumDraft.rows.length){albumDraft.rows.slice(n).forEach(rememberOldKey);albumDraft.rows=albumDraft.rows.slice(0,n)}
  while(albumDraft.rows.length<n)albumDraft.rows.push(draftRow());
  renderAlbumDraft();persistAlbumDraft();
}
async function setAlbumFiles(files){
  if(uploadBusy||!albumDraft)return;readAlbumFields();
  const list=[...files].filter(file=>file.type.startsWith('audio/')||/\.(mp3|m4a|wav|ogg|mpeg)$/i.test(file.name));
  if(list.length>50)return toast('Puedes seleccionar hasta 50 audios por álbum.');
  if(!list.length)return toast('Selecciona archivos de audio.');
  const existingNames=new Set(albumDraft.rows.map(r=>fileNameKey(r.file?.name||r.fileInfo?.name)).filter(Boolean));
  let added=0;
  for(const file of list){
    const key=fileNameKey(file.name);
    if(existingNames.has(key)){
      const allow=await confirmDialog({title:'Archivo duplicado',message:`El archivo “${file.name}” ya está en este álbum. ¿Quieres subirlo igualmente?`,confirmText:'Añadir igualmente'});
      if(!allow)continue;
    }
    let index=albumDraft.rows.findIndex(row=>!row.key&&!row.file&&!row.fileInfo);
    if(index<0){if(albumDraft.rows.length>=50){toast('Máximo 50 canciones por álbum.');break}index=albumDraft.rows.length;albumDraft.rows.push(draftRow())}
    existingNames.add(key);
    const row=albumDraft.rows[index];
    rememberOldKey(row);row.uploadId=crypto.randomUUID();row.key=null;row.duration=null;
    row.file=file;row.fileInfo=fileInfo(file);if(!row.title)row.title=fileBase(file);
    added++;
  }
  $('albumMultiAudio').value='';
  while(albumDraft.rows.length>1){const row=albumDraft.rows.at(-1);if(row.title||row.file||row.key||row.fileInfo)break;albumDraft.rows.pop()}
  if(added){renderAlbumDraft();persistAlbumDraft()}
}
async function ensureAlbumDraftReady(){
 if(uploadBusy)return;await draftWrites.catch(()=>{});
 if(!albumDraft){const stored=await NBCAlbumDraft.read();albumDraft=stored&&!stored.cleared?stored:newAlbumDraft()}
 $('albumTitle').value=albumDraft.title;framedImages.delete($('albumCover'));$('albumCover').value='';$('albumMultiAudio').value='';
 $('albumUploadStatus').textContent='';$('albumUploadProgress').classList.remove('show');
 renderAlbumDraft();persistAlbumDraft();
}
if($('albumApplyArtistsBtn'))$('albumApplyArtistsBtn').onclick=()=>{
 if(uploadBusy||!albumDraft)return;
 const sel=selectedArtists($('albumDefaultArtists'));
 if(!sel.length)return toast('Elige al menos un artista por defecto.');
 readAlbumFields();albumDefaultArtists=sel;
 albumDraft.rows.forEach(r=>r.artists=[...sel]);
 renderAlbumDraft();persistAlbumDraft();toast('Artistas aplicados a todas las pistas.');
};
$('buildAlbumRows').onclick=()=>buildAlbumRows($('albumTrackCount').value);
$('albumTrackCount').onchange=()=>buildAlbumRows($('albumTrackCount').value);
$('albumMultiAudio').onchange=e=>setAlbumFiles(e.target.files);
bindImageCrop($('albumCover'),false,file=>{if(!albumDraft)return;readAlbumFields();rememberOldKey(albumDraft.cover);albumDraft.cover={file,fileInfo:fileInfo(file),uploadId:crypto.randomUUID(),key:null};renderAlbumDraft();persistAlbumDraft()});
$('albumUploadForm').addEventListener('input',scheduleAlbumDraft);
$('albumUploadForm').addEventListener('change',scheduleAlbumDraft);
bindDropzone($('albumDropzone'),$('albumMultiAudio'),setAlbumFiles);
function uploadProgress(text,pct){setProgressBar('albumUploadProgress','albumProgressText','albumProgressPct','albumProgressBar',text,pct)}
async function clearAlbumDraft(){
  clearTimeout(draftTimer);await draftWrites.catch(()=>{});await NBCAlbumDraft.clear();albumDraft=null;
  if(albumCoverPreviewUrl){URL.revokeObjectURL(albumCoverPreviewUrl);albumCoverPreviewUrl=''}
}
$('discardAlbumDraftBtn').onclick=async()=>{
  if(uploadBusy||!albumDraft)return;
  if(!await confirmDialog({title:'Descartar borrador',message:'¿Descartar este borrador y los archivos pendientes de subida?',confirmText:'Descartar',danger:true}))return;
  readAlbumFields();const keys=[albumDraft.cover.key,...albumDraft.rows.map(row=>row.key),...(albumDraft.cleanupKeys||[])].filter(Boolean);
  const unlock=lockForm('albumUploadForm');
  try{
    const data=await api('/api/bootstrap');
    if(data.albums.some(album=>album.id===albumDraft.id)){await clearAlbumDraft();await ensureAlbumDraftReady();await refreshAfterSave();return toast('El álbum ya estaba guardado en la biblioteca.')}
    for(const key of [...new Set(keys)])await api(`/api/files?key=${encodeURIComponent(key)}`,{method:'DELETE'});
    await clearAlbumDraft();await ensureAlbumDraftReady();loadStorageStatus();toast('Borrador descartado.');
  }catch(error){$('albumUploadStatus').textContent='No se pudo descartar: '+error.message+' El borrador se conserva.'}finally{unlock()}
};
async function submitAlbum(){
  const prepared=albumDraft;
  try{
    if(prepared.commitAttempted){
      const data=await api('/api/bootstrap');
      if(data.albums.some(album=>album.id===prepared.id)){
        const existingId=prepared.id;
        await clearAlbumDraft();await ensureAlbumDraftReady();await refreshAfterSave();
        NBCOpenAlbum(existingId);
        toast('El álbum ya estaba guardado. No se ha duplicado.');return;
      }
    }
    if(!navigator.onLine)throw new Error('No hay conexión. Puedes continuar cuando vuelva.');
    $('albumUploadStatus').textContent='';
    await persistAlbumDraft();
    if(!prepared.cover.key){
      uploadProgress('Subiendo portada…',2);
      const up=await uploadFile(prepared.cover.file,'cover',fraction=>uploadProgress('Subiendo portada…',fraction*8),prepared.cover.uploadId);
      prepared.cover.key=up.key;prepared.cover.file=null;await persistAlbumDraft();
    }
    for(let i=0;i<prepared.rows.length;i++){
      const row=prepared.rows[i];if(row.key)continue;
      uploadProgress(`Leyendo pista ${i+1}/${prepared.rows.length}…`,8+i/prepared.rows.length*82);
      row.duration=await audioDuration(row.file);
      const up=await uploadFile(row.file,'audio',fraction=>uploadProgress(`Subiendo ${i+1}/${prepared.rows.length}: ${row.title}`,8+(i+fraction)/prepared.rows.length*82),row.uploadId);
      row.key=up.key;row.file=null;await persistAlbumDraft();q('.selected-audio',$$('.album-track',$('albumRows'))[i]).textContent='✓ Audio subido';
    }
    prepared.commitAttempted=true;await persistAlbumDraft();uploadProgress('Guardando álbum…',94);
    const created=await api('/api/albums',{method:'POST',body:JSON.stringify({
      upload_id:prepared.id,title:prepared.title.trim(),cover_key:prepared.cover.key,
      tracks:prepared.rows.map(row=>({title:row.title.trim(),artists:row.artists,audio_key:row.key,duration_seconds:row.duration}))
    })});
    uploadProgress('Álbum listo.',100);
    const leftovers=prepared.cleanupKeys||[],title=prepared.title,createdId=created?.id||prepared.id;
    await clearAlbumDraft();await ensureAlbumDraftReady();await refreshAfterSave();await rollbackKeys(leftovers);loadStorageStatus();
    NBCOpenAlbum(createdId);
    toast(`Álbum “${title}” añadido.`);
  }catch(error){
    await persistAlbumDraft();
    $('albumUploadStatus').textContent=error.message+' Se conserva lo preparado y lo subido. Pulsa Continuar subida para reintentar.';
    $('saveAlbumBtn').textContent='Continuar subida';
  }
}
$('albumUploadForm').onsubmit=async e=>{
  e.preventDefault();if(uploadBusy||!albumDraft)return;readAlbumFields();
  if(!albumDraft.title.trim()||(!albumDraft.cover.key&&!albumDraft.cover.file))return $('albumUploadStatus').textContent='El álbum necesita nombre y portada.';
  for(let i=0;i<albumDraft.rows.length;i++){const row=albumDraft.rows[i];if(!row.title.trim()||!row.artists.length||(!row.key&&!row.file))return $('albumUploadStatus').textContent=`Revisa la pista ${i+1}: título, artistas y audio.`}
  const unlock=lockForm('albumUploadForm');
  try{
    if(navigator.locks)await navigator.locks.request('nbc-album-upload',{ifAvailable:true},async lock=>{if(!lock)throw new Error('Hay otra pestaña subiendo un álbum. Espera a que termine.');await submitAlbum()});
    else await submitAlbum();
  }catch(error){$('albumUploadStatus').textContent=error.message}
  finally{unlock()}
};

// Album Edit Modal (Visual reorder + DnD)
let albumEditCoverPreviewUrl='';
function populateAlbumSelect(preselect=null){$('albumEditSelect').innerHTML=albums.map(a=>`<option value="${esc(a.id)}" ${a.id===preselect?'selected':''}>${esc(a.title)}</option>`).join('');renderAlbumEdit($('albumEditSelect').value)}
function refreshEditTrackHeadings(){
 const list=$('albumEditExistingList');if(!list)return;
 const rows=$$('[data-edit-track]',list);
 rows.forEach((row,idx)=>{
  const head=q('.album-track-head strong',row);if(head)head.textContent=`Pista ${idx+1}`;
  const up=q('[data-edit-move="-1"]',row),dn=q('[data-edit-move="1"]',row);
  if(up)up.disabled=idx===0;if(dn)dn.disabled=idx===rows.length-1;
 });
}
function moveEditTrackRow(row,delta){
 const list=$('albumEditExistingList');if(!list||!row)return;
 const rows=$$('[data-edit-track]',list),idx=rows.indexOf(row),target=idx+delta;
 if(target<0||target>=rows.length)return;
 if(delta<0)list.insertBefore(row,rows[target]);
 else list.insertBefore(row,rows[target].nextSibling);
 refreshEditTrackHeadings();
}
function readAlbumEditNewFields(){
 const box=$('albumEditNewRows');if(!box)return;
 $$('[data-new-track]',box).forEach((row,i)=>{
  const item=albumEditNewItems[i];if(!item)return;
  item.title=q('.album-new-title',row)?.value??item.title;
  item.artists=selectedArtists(q('.album-new-artists',row));
 });
}
function renderAlbumEditNewRows(){
 const box=$('albumEditNewRows');if(!box)return;
 box.innerHTML=albumEditNewItems.map((item,i)=>`<div class="album-track" data-new-track="${i}"><div class="album-track-head"><strong>Nueva canción ${i+1}</strong><div class="album-track-tools"><span>${esc(item.file.name)}</span><button type="button" class="album-remove-track" data-remove-new-idx="${i}">Quitar</button></div></div><label>Título<input class="album-new-title" value="${esc(item.title)}" required></label><fieldset><legend>Artistas</legend><div class="artist-picker album-new-artists">${pickerHtml(item.artists)}</div></fieldset></div>`).join('');
 $$('[data-new-track]',box).forEach((row,i)=>{
  const item=albumEditNewItems[i];if(!item)return;
  const titleEl=q('.album-new-title',row);if(titleEl)titleEl.oninput=()=>{item.title=titleEl.value};
  const artEl=q('.album-new-artists',row);if(artEl)artEl.onchange=()=>{item.artists=selectedArtists(artEl)};
 });
 $$('[data-remove-new-idx]',box).forEach(btn=>btn.onclick=()=>{
  if(uploadBusy)return;
  readAlbumEditNewFields();
  albumEditNewItems.splice(Number(btn.dataset.removeNewIdx),1);
  renderAlbumEditNewRows();
 });
}
function renderAlbumEdit(id){
 const a=albumById(id);albumEditNewItems=[];albumEditReplaceFiles=new Map();albumRemoveIds=new Set();
 if(albumEditCoverPreviewUrl){URL.revokeObjectURL(albumEditCoverPreviewUrl);albumEditCoverPreviewUrl=''}
 if(!a){$('albumEditFields').innerHTML='<div class="search-empty">No hay álbumes.</div>';return}
 const c=albumCover(a);
 $('albumEditFields').innerHTML=`<input id="albumEditingId" type="hidden" value="${esc(a.id)}"><label>Nombre<input id="albumEditTitle" value="${esc(a.title)}" required></label><div class="field-stack"><span class="theme-label">Portada del álbum</span><div class="cover-upload-card"><div id="albumEditCoverPreview" class="cover-preview-box" ${coverStyle(c)}>${c?'':'NBC'}</div><div class="cover-upload-info"><small id="albumEditCoverSummary">${c?'Portada actual':'Sin portada'}</small><div class="cover-upload-actions"><label class="secondary cover-pick-btn">Cambiar portada<input id="albumEditCover" type="file" accept="image/*,.gif" hidden></label></div></div></div></div><div class="section-head"><div><h2 style="font-size:15px">Canciones</h2><p>Arrastra o usa ↑ ↓ para reordenar las pistas.</p></div></div><div id="albumEditExistingList" class="album-builder">${a.tracks.map((t,i)=>`<div class="album-track" data-edit-track="${esc(t.id)}" draggable="true"><div class="album-track-head"><div class="reorder-controls"><span class="drag-handle" title="Arrastrar para reordenar" aria-hidden="true">⋮⋮</span><strong>Pista ${i+1}</strong></div><div class="album-track-tools"><span>${fmt(t.duration_seconds)}</span><button type="button" class="reorder-btn" data-edit-move="-1" aria-label="Subir pista" ${i===0?'disabled':''}>↑</button><button type="button" class="reorder-btn" data-edit-move="1" aria-label="Bajar pista" ${i===a.tracks.length-1?'disabled':''}>↓</button><button type="button" class="album-remove-track" onclick="NBCMarkRemove('${esc(t.id)}')">Eliminar</button></div></div><label>Título<input class="album-edit-title" value="${esc(t.title)}" required></label><fieldset><legend>Artistas</legend><div class="artist-picker album-edit-artists">${pickerHtml(trackArtists(t))}</div></fieldset><div class="album-replace-audio"><label class="secondary album-replace-btn">Reemplazar audio<input type="file" class="album-edit-audio" accept="audio/*,.mp3,.mpeg,.m4a,.wav,.ogg" hidden></label><span class="album-replace-name">Audio actual guardado</span><button type="button" class="text-btn album-replace-clear" hidden>Quitar</button></div></div>`).join('')}</div><div class="content-section"><div class="section-head"><div><h2 style="font-size:15px">Añadir canciones</h2><p>Arrastra uno o varios audios para sumarlos al álbum.</p></div></div><div class="batch-default-block" style="margin-bottom:12px"><div class="batch-default-head"><span class="theme-label">Artistas para nuevas pistas</span><button type="button" id="albumEditApplyNewArtists" class="text-btn">Aplicar a nuevas</button></div><div id="albumEditNewDefaultArtists" class="artist-picker">${pickerHtml([])}</div></div><div id="albumEditDropzone" class="audio-dropzone compact-dropzone" tabindex="0"><strong><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m-4 4 4-4 4 4M5 16v3h14v-3"/></svg><span>Arrastra aquí nuevos audios</span></strong><small>o pulsa para añadir canciones al álbum (se acumulan)</small><input id="albumEditAddAudio" type="file" accept="audio/*,.mp3,.mpeg,.m4a,.wav,.ogg" multiple></div><div id="albumEditNewRows" class="album-builder" style="margin-top:12px"></div></div>`;
 bindImageCrop($('albumEditCover'),false,file=>{
  if(albumEditCoverPreviewUrl)URL.revokeObjectURL(albumEditCoverPreviewUrl);
  albumEditCoverPreviewUrl=URL.createObjectURL(file);
  const p=$('albumEditCoverPreview');if(p){p.style.backgroundImage=`url("${albumEditCoverPreviewUrl}")`;p.textContent=''}
  const s=$('albumEditCoverSummary');if(s)s.textContent=`Nueva portada: ${file.name}`;
 });
 const existingList=$('albumEditExistingList');
 $$('[data-edit-move]',existingList).forEach(btn=>btn.onclick=()=>moveEditTrackRow(btn.closest('[data-edit-track]'),Number(btn.dataset.editMove)));
 let dragRow=null;
 $$('[data-edit-track]',existingList).forEach(row=>{
  const tid=row.dataset.editTrack,fileInput=q('.album-edit-audio',row),nameSpan=q('.album-replace-name',row),clearBtn=q('.album-replace-clear',row);
  if(fileInput)fileInput.onchange=e=>{
   const f=e.target.files?.[0];if(!f)return;
   if(!f.type.startsWith('audio/')&&!/\.(mp3|m4a|wav|ogg|mpeg)$/i.test(f.name)){e.target.value='';return toast('Selecciona un archivo de audio válido.')}
   albumEditReplaceFiles.set(tid,f);
   if(nameSpan)nameSpan.textContent=`Nuevo audio: ${f.name} (${formatBytes(f.size)})`;
   if(clearBtn)clearBtn.hidden=false;
  };
  if(clearBtn)clearBtn.onclick=()=>{
   albumEditReplaceFiles.delete(tid);
   if(fileInput)fileInput.value='';
   if(nameSpan)nameSpan.textContent='Audio actual guardado';
   clearBtn.hidden=true;
  };
  row.ondragstart=e=>{if(e.target.closest('input,button,label'))return e.preventDefault();dragRow=row;row.classList.add('is-dragging');e.dataTransfer.effectAllowed='move'};
  row.ondragend=()=>{dragRow=null;$$('[data-edit-track]',existingList).forEach(x=>x.classList.remove('is-dragging','drag-over'))};
  row.ondragover=e=>{if(!dragRow||dragRow===row)return;e.preventDefault();row.classList.add('drag-over')};
  row.ondragleave=()=>row.classList.remove('drag-over');
  row.ondrop=e=>{
   if(!dragRow||dragRow===row)return;e.preventDefault();
   const rows=$$('[data-edit-track]',existingList);
   const from=rows.indexOf(dragRow),to=rows.indexOf(row);
   if(from<to)existingList.insertBefore(dragRow,row.nextSibling);
   else existingList.insertBefore(dragRow,row);
   refreshEditTrackHeadings();
  };
 });
 const addFilesToEdit=async files=>{
  const list=[...files].filter(f=>f.type.startsWith('audio/')||/\.(mp3|m4a|wav|ogg|mpeg)$/i.test(f.name));
  if(!list.length)return toast('Selecciona archivos de audio.');
  readAlbumEditNewFields();
  const defSel=selectedArtists($('albumEditNewDefaultArtists'));
  const existingNames=new Set(albumEditNewItems.map(item=>fileNameKey(item.file?.name)).filter(Boolean));
  let added=0;
  for(const file of list){
   const key=fileNameKey(file.name);
   if(existingNames.has(key)){
    const allow=await confirmDialog({title:'Archivo duplicado',message:`El archivo “${file.name}” ya está en la lista de nuevas pistas. ¿Quieres añadirlo igualmente?`,confirmText:'Añadir igualmente'});
    if(!allow)continue;
   }
   existingNames.add(key);
   albumEditNewItems.push({id:crypto.randomUUID(),file,title:fileBase(file),artists:[...defSel]});
   added++;
  }
  $('albumEditAddAudio').value='';
  if(added)renderAlbumEditNewRows();
 };
 $('albumEditAddAudio').onchange=e=>addFilesToEdit(e.target.files);
 bindDropzone($('albumEditDropzone'),$('albumEditAddAudio'),addFilesToEdit);
 if($('albumEditApplyNewArtists'))$('albumEditApplyNewArtists').onclick=()=>{
  const sel=selectedArtists($('albumEditNewDefaultArtists'));
  if(!sel.length)return toast('Elige al menos un artista.');
  readAlbumEditNewFields();
  albumEditNewItems.forEach(item=>item.artists=[...sel]);
  renderAlbumEditNewRows();
  toast('Artistas aplicados a las nuevas pistas.');
 };
}
window.NBCMarkRemove=id=>{const escId=typeof CSS!=='undefined'&&CSS.escape?CSS.escape(id):id;const row=q(`[data-edit-track="${escId}"]`,$('albumEditFields'));if(!row)return;if(albumRemoveIds.has(id))albumRemoveIds.delete(id);else albumRemoveIds.add(id);row.classList.toggle('marked-delete',albumRemoveIds.has(id));q('.album-remove-track',row).textContent=albumRemoveIds.has(id)?'Mantener':'Eliminar'};
function openAlbumManager(id=null){if(!albums.length)return toast('Todavía no hay álbumes.');populateAlbumSelect(id||albums[0].id);$('albumEditStatus').textContent='';$('albumEditProgress')?.classList?.remove('show');openModal('albumEditModal')}$('albumEditSelect').onchange=e=>renderAlbumEdit(e.target.value);window.NBCEditAlbum=id=>openAlbumManager(id);
$('albumEditForm').onsubmit=async e=>{
 e.preventDefault();if(uploadBusy)return;
 const id=$('albumEditingId')?.value,a=albumById(id);if(!a)return;
 const title=$('albumEditTitle').value.trim(),coverFile=selectedImage($('albumEditCover')),existingRows=$$('[data-edit-track]',$('albumEditFields')),newRows=$$('[data-new-track]',$('albumEditFields'));
 if(!title)return $('albumEditStatus').textContent='Pon un nombre al álbum.';
 if(existingRows.filter(r=>!albumRemoveIds.has(r.dataset.editTrack)).length+newRows.length<1)return $('albumEditStatus').textContent='Un álbum necesita al menos una canción.';
 $('albumEditStatus').innerHTML='<span class="spinner"></span>Guardando…';
 const unlock=lockForm('albumEditForm');const uploaded=[];
 try{
  let cover_key=a.cover_key;
  if(coverFile){
   const up=await uploadFile(coverFile,'cover',f=>setProgressBar('albumEditProgress','albumEditProgressText','albumEditProgressPct','albumEditProgressBar','Subiendo portada…',f*15));
   cover_key=up.key;uploaded.push(up.key);
  }
  const existing=[];const replacedTrackIds=[];let order=0;
  const activeExistingRows=existingRows.filter(r=>!albumRemoveIds.has(r.dataset.editTrack));
  const replaceCount=activeExistingRows.filter(r=>albumEditReplaceFiles.has(r.dataset.editTrack)).length;
  const totalUploads=replaceCount+newRows.length;
  let uploadedIdx=0;
  for(const row of activeExistingRows){
   const tid=row.dataset.editTrack;
   const titleValue=q('.album-edit-title',row).value.trim(),artistsSel=selectedArtists(q('.album-edit-artists',row));
   if(!titleValue||!artistsSel.length)throw new Error('Revisa las canciones existentes.');
   const entry={id:tid,title:titleValue,artists:artistsSel,track_number:++order};
   const replFile=albumEditReplaceFiles.get(tid);
   if(replFile){
    const step=uploadedIdx++;
    $('albumEditStatus').innerHTML=`<span class="spinner"></span>Reemplazando audio ${step+1}/${totalUploads}: ${esc(titleValue)}`;
    const duration=await audioDuration(replFile);
    const up=await uploadFile(replFile,'audio',f=>setProgressBar('albumEditProgress','albumEditProgressText','albumEditProgressPct','albumEditProgressBar',`Reemplazando ${step+1}/${totalUploads}: ${titleValue}`,15+((step+f)/Math.max(1,totalUploads))*78));
    uploaded.push(up.key);entry.audio_key=up.key;entry.duration_seconds=duration;replacedTrackIds.push(tid);
   }
   existing.push(entry);
  }
  const add=[];
  for(let i=0;i<newRows.length;i++){
   const row=newRows[i],file=albumEditNewItems[i]?.file,titleValue=q('.album-new-title',row).value.trim(),artistsSel=selectedArtists(q('.album-new-artists',row));
   if(!file||!titleValue||!artistsSel.length)throw new Error(`Revisa la nueva canción ${i+1}.`);
   const step=uploadedIdx++;
   $('albumEditStatus').innerHTML=`<span class="spinner"></span>Subiendo ${step+1}/${totalUploads}: ${esc(titleValue)}`;
   const duration=await audioDuration(file);
   const up=await uploadFile(file,'audio',f=>setProgressBar('albumEditProgress','albumEditProgressText','albumEditProgressPct','albumEditProgressBar',`Subiendo ${step+1}/${totalUploads}: ${titleValue}`,15+((step+f)/Math.max(1,totalUploads))*78));
   uploaded.push(up.key);add.push({title:titleValue,artists:artistsSel,audio_key:up.key,duration_seconds:duration});
  }
  setProgressBar('albumEditProgress','albumEditProgressText','albumEditProgressPct','albumEditProgressBar','Guardando álbum…',96);
  await api(`/api/albums/${encodeURIComponent(id)}`,{method:'PUT',body:JSON.stringify({title,cover_key,existing,add,remove_ids:[...albumRemoveIds]})});
  albumEditReplaceFiles=new Map();
  closeModal('albumEditModal',true);await refreshAfterSave();if(replacedTrackIds.length)syncReplacedCurrentAudio(replacedTrackIds);toast('Álbum actualizado.');$('albumEditStatus').textContent='';
 }catch(err){await rollbackKeys(uploaded);$('albumEditStatus').textContent=err.message}finally{unlock()}
};
window.NBCDeleteAlbumDirect=async id=>{
 const a=albumById(id);if(!a)return;
 if(!await confirmDialog({title:'Borrar álbum',message:`¿Borrar el álbum “${a.title}” y todas sus canciones?`,confirmText:'Borrar álbum',danger:true}))return;
 try{await api(`/api/albums/${encodeURIComponent(id)}`,{method:'DELETE'});if(currentTrack&&(currentTrack.album_id===id||a.tracks.some(t=>t.id===currentTrack.id))){transport.reset();currentTrack=null;audio.removeAttribute?.('src');audio.load?.();try{localStorage.setItem('nbc_current_track','')}catch{}updateNowUI()}closeModal('albumEditModal',true);await loadAll();loadStorageStatus();if(currentView==='albumDetail'&&currentAlbumId===id)showView('albums');toast('Álbum borrado.')}catch(e){toast(e.message)}
};
$('deleteAlbumBtn').onclick=()=>{const id=$('albumEditingId')?.value;if(id)NBCDeleteAlbumDirect(id)};

// Studio Tabs & Catalog
function renderStudioCatalog(){
 const listBox=$('studioCatalogList');if(!listBox)return;
 const qText=norm($('studioCatalogSearch')?.value||''),filter=studioCatalogFilter;
 const matchedAlbums=albums.filter(a=>!qText||norm(`${a.title} ${a.artists.join(' ')}`).includes(qText));
 const matchedTracks=tracks.filter(t=>!qText||norm(`${t.title} ${artistText(t)} ${albumById(t.album_id)?.title||''}`).includes(qText));
 let html='';
 if(filter==='all'||filter==='albums'){
  html+=`<div class="studio-catalog-group"><h4>Álbumes (${matchedAlbums.length})</h4><div class="studio-album-grid">${matchedAlbums.map(a=>{const c=albumCover(a);return`<div class="studio-album-item"><div class="studio-album-thumb" ${coverStyle(c)}>${c?'':ALBUM_FALLBACK}</div><div class="studio-album-meta"><strong>${esc(a.title)}</strong><span>${a.tracks.length} pistas · ${esc(a.artists.join(' × '))}</span></div><div class="row-actions"><button type="button" class="circle-btn" onclick="NBCEditAlbum('${esc(a.id)}')" aria-label="Editar ${esc(a.title)}">${EDIT_ICON}</button><button type="button" class="circle-btn delete-track-btn" onclick="NBCDeleteAlbumDirect('${esc(a.id)}')" aria-label="Borrar ${esc(a.title)}">${TRASH_ICON}</button></div></div>`}).join('')||'<div class="search-empty">Sin álbumes coincidentes.</div>'}</div></div>`;
 }
 if(filter==='all'||filter==='tracks'){
  const showTracks=matchedTracks.slice(0,studioCatalogLimit);
  html+=`<div class="studio-catalog-group"><h4>Canciones (${matchedTracks.length})</h4><div class="track-list">${showTracks.map(t=>trackRow(t,{studioActions:true})).join('')||'<div class="search-empty">Sin canciones coincidentes.</div>'}</div>${studioCatalogLimit<matchedTracks.length?`<div class="load-more-wrap"><button type="button" class="secondary" id="studioCatalogMoreBtn">Mostrar más (${matchedTracks.length-studioCatalogLimit} restantes)</button></div>`:''}</div>`;
 }
 listBox.innerHTML=html;
 if($('studioCatalogMoreBtn'))$('studioCatalogMoreBtn').onclick=()=>{studioCatalogLimit+=STUDIO_CATALOG_PAGE;renderStudioCatalog()};
}
if($('studioCatalogSearch'))$('studioCatalogSearch').oninput=()=>{studioCatalogLimit=STUDIO_CATALOG_PAGE;renderStudioCatalog()};
$$('[data-catalog-filter]').forEach(btn=>btn.onclick=()=>{
 $$('[data-catalog-filter]').forEach(x=>x.classList.toggle('active',x===btn));
 studioCatalogFilter=btn.dataset.catalogFilter;studioCatalogLimit=STUDIO_CATALOG_PAGE;renderStudioCatalog();
});

function renderStudioArtists(){
 const box=$('studioArtistList');if(!box)return;
 const current=$('profileArtist')?.value||'';
 box.innerHTML=MEMBERS.map(name=>{
  const a=artistByName(name),p=a.photo_key?mediaUrl(a.photo_key):'',count=tracks.filter(t=>trackArtists(t).includes(name)).length;
  return`<button type="button" class="studio-artist-item${current===name?' active':''}" data-studio-artist="${artistToken(name)}"><span class="studio-artist-avatar" ${coverStyle(p)}>${p?'':esc(initials(name))}</span><span><strong>${esc(name)}</strong><small>${count} ${count===1?'tema':'temas'}</small></span></button>`;
 }).join('');
 $$('[data-studio-artist]',box).forEach(btn=>btn.onclick=()=>{
  const name=decodeURIComponent(btn.dataset.studioArtist);
  fillArtists();$('profileArtist').value=name;
  framedImages.delete($('profilePhoto'));$('profilePhoto').value='';$('profileStatus').textContent='';
  refreshProfile();renderStudioArtists();
 });
}
function setStudioTab(tab){
 if(!['batch','album','catalog','artists'].includes(tab))tab='batch';
 if(tab!=='artists'&&profilePreviewUrl){URL.revokeObjectURL(profilePreviewUrl);profilePreviewUrl=''}
 studioTab=tab;
 $$('[data-studio-tab]').forEach(btn=>{
  const on=btn.dataset.studioTab===tab;
  btn.classList.toggle('active',on);btn.setAttribute('aria-selected',String(on));
 });
 ['batch','album','catalog','artists'].forEach(key=>{
  const panel=$(`studio-tab-${key}`);if(panel)panel.hidden=key!==tab;
 });
 if(tab==='batch'){renderBatchDefaults();renderBatchRows()}
 else if(tab==='album'){ensureAlbumDraftReady()}
 else if(tab==='catalog'){renderStudioCatalog()}
 else if(tab==='artists'){fillArtists();if(!$('profileArtist').value&&!creatingArtist)$('profileArtist').value=MEMBERS[0]||'';renderStudioArtists();refreshProfile()}
}
$$('[data-studio-tab]').forEach(btn=>btn.onclick=()=>{if(!uploadBusy)setStudioTab(btn.dataset.studioTab)});
function renderStudio(){
 if($('studioStats'))$('studioStats').textContent=`${tracks.length} ${tracks.length===1?'tema':'temas'} · ${albums.length} ${albums.length===1?'álbum':'álbumes'} · ${MEMBERS.length} ${MEMBERS.length===1?'artista':'artistas'}`;
 setStudioTab(studioTab);
}

function fillArtists(){ $('profileArtist').innerHTML='<option value="">Crear artista…</option>'+MEMBERS.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('') }
let profilePreviewUrl='';
function refreshProfile(){
 if(profilePreviewUrl){URL.revokeObjectURL(profilePreviewUrl);profilePreviewUrl=''}
 const name=$('profileArtist').value;creatingArtist=!name;const a=artistByName(name),p=a.photo_key?mediaUrl(a.photo_key):'';
 $('profileModalTitle').textContent=creatingArtist?'Añadir artista':'Editar artista';$('profileName').value=name;$('profileBio').value=a.bio||'';
 $('profilePreview').style.backgroundImage=p?`url("${p}")`:'';$('profilePreview').textContent=p?'':initials(name);
 $('removeProfilePhotoBtn').hidden=creatingArtist||!a.photo_key;$('removeArtistBtn').disabled=creatingArtist||MEMBERS.length<2;
 $('profileSaveBtn').textContent=creatingArtist?'Crear artista':'Guardar artista';
 $$('[data-studio-artist]').forEach(b=>b.classList.toggle('active',decodeURIComponent(b.dataset.studioArtist)===name));
}
function openProfile(name=null){
 studioTab='artists';
 if(user){showView('studio');pushRoute({view:'studio'});loadStorageStatus()}
 else{openModal('loginModal');return}
 fillArtists();$('profileArtist').value=name&&MEMBERS.includes(name)?name:MEMBERS[0]||'';
 framedImages.delete($('profilePhoto'));$('profilePhoto').value='';$('profileStatus').textContent='';
 refreshProfile();renderStudioArtists();
}
$('profileArtist').onchange=()=>{framedImages.delete($('profilePhoto'));$('profilePhoto').value='';$('profileStatus').textContent='';refreshProfile();renderStudioArtists()};
$('addArtistBtn').onclick=()=>{$('profileArtist').value='';framedImages.delete($('profilePhoto'));$('profilePhoto').value='';$('profileStatus').textContent='';refreshProfile();renderStudioArtists();$('profileName').focus()};
window.NBCEditArtist=e=>openProfile(decodeURIComponent(e));
bindImageCrop($('profilePhoto'),true,file=>{if(profilePreviewUrl)URL.revokeObjectURL(profilePreviewUrl);profilePreviewUrl=URL.createObjectURL(file);$('profilePreview').style.backgroundImage=`url("${profilePreviewUrl}")`;$('profilePreview').textContent=''});
function applyArtistMutation(oldName,nextName,profile=null){
 const rename=list=>[...new Set(list.map(name=>name===oldName?nextName:name).filter(Boolean))];
 if(oldName){
  artists=artists.flatMap(artist=>artist.name===oldName?(profile?[{...artist,...profile,name:nextName}]:[]):[artist]);
  tracks=tracks.map(track=>({...track,artists:rename(trackArtists(track))}));
  if(playback.source.type==='artist'&&playback.source.id===oldName){playback.source=nextName?{type:'artist',id:nextName,name:nextName}:{type:'radio',id:null,name:'Radio de la clika'}}
  if(albumDraft){readAlbumFields();albumDraft.rows.forEach(row=>row.artists=rename(row.artists));MEMBERS=artists.map(artist=>artist.name);renderAlbumDraft();persistAlbumDraft()}
  if(currentArtist===oldName){currentArtist=nextName;if(!profile){showView('artists');history.replaceState({nbc:true,route:{view:'artists'}},'',routeUrl({view:'artists'}))}else if(currentView==='artistDetail'){history.replaceState({nbc:true,route:{view:'artistDetail',artist:nextName}},'',routeUrl({view:'artistDetail',artist:nextName}))}}
 }else if(profile)artists.push({...profile,name:nextName});
 MEMBERS=artists.map(artist=>artist.name);if(currentTrack)currentTrack=trackById(currentTrack.id)||currentTrack;rebuildAlbums();renderAll();
}
$('profileForm').onsubmit=async e=>{
 e.preventDefault();if(uploadBusy)return;
 const oldName=$('profileArtist').value,name=$('profileName').value.trim(),bio=$('profileBio').value.trim(),file=selectedImage($('profilePhoto')),a=artistByName(oldName);
 if(!name||name.length>80)return $('profileStatus').textContent='Escribe un nombre de entre 1 y 80 caracteres.';
 if(MEMBERS.some(n=>n!==oldName&&n.normalize('NFKC').toLocaleLowerCase('es')===name.normalize('NFKC').toLocaleLowerCase('es')))return $('profileStatus').textContent='Ya existe un artista con ese nombre.';
 const unlock=lockForm('profileForm');$('profileStatus').innerHTML='<span class="spinner"></span>Guardando…';const uploaded=[];let committed=false;
 try{
  let photo_key=a.photo_key||null;if(file){const up=await uploadFile(file,'artist');photo_key=up.key;uploaded.push(up.key)}
  const result=await api(oldName?`/api/artists/${artistToken(oldName)}`:'/api/artists',{method:oldName?'PUT':'POST',body:JSON.stringify({name,bio,photo_key})});committed=true;
  applyArtistMutation(oldName,result.name,{bio,photo_key});fillArtists();$('profileArtist').value=result.name;refreshProfile();renderStudioArtists();await refreshAfterSave();
  toast(oldName?(oldName===result.name?'Artista actualizado.':'Nombre actualizado en sus canciones y colaboraciones.'):'Artista añadido.');
 }catch(err){if(!committed)await rollbackKeys(uploaded);$('profileStatus').textContent=err.message}finally{unlock()}
};
$('removeProfilePhotoBtn').onclick=async()=>{
 const name=$('profileArtist').value;if(!name)return;const unlock=lockForm('profileForm');
 try{await api(`/api/artists/${artistToken(name)}`,{method:'PUT',body:JSON.stringify({photo_key:null})});await loadAll();refreshProfile();renderStudioArtists();loadStorageStatus();toast('Foto eliminada.')}catch(e){$('profileStatus').textContent=e.message}finally{unlock()}
};
$('removeArtistBtn').onclick=()=>{
 const name=$('profileArtist').value;if(!name)return;const count=tracks.filter(t=>trackArtists(t).includes(name)).length;
 $('artistRemoveName').value=name;$('artistRemoveText').textContent=count?`“${name}” aparece en ${count} ${count===1?'canción':'canciones'}. Elige quién recibirá sus canciones y colaboraciones.`:`Se quitará el perfil de “${name}”.`;
 $('artistReplacement').innerHTML='<option value="">Selecciona un artista</option>'+MEMBERS.filter(n=>n!==name).map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('');
 $('artistReplacement').required=count>0;$('artistReplacementLabel').hidden=count===0;$('artistRemoveStatus').textContent='';openModal('artistRemoveModal');
};
$('artistRemoveForm').onsubmit=async e=>{
 e.preventDefault();if(uploadBusy)return;const name=$('artistRemoveName').value,replacement=$('artistReplacement').value;const unlock=lockForm('artistRemoveForm');
 try{await api(`/api/artists/${artistToken(name)}`,{method:'DELETE',body:JSON.stringify({replacement})});applyArtistMutation(name,replacement||null);closeModal('artistRemoveModal',true);fillArtists();$('profileArtist').value=MEMBERS[0]||'';refreshProfile();renderStudioArtists();await refreshAfterSave();toast('Artista quitado. Las canciones se conservan.')}
 catch(error){$('artistRemoveStatus').textContent=error.message}finally{unlock()}
};
window.addEventListener('beforeunload',e=>{if(uploadBusy){e.preventDefault();e.returnValue=''}});
function isStandalone(){return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}function isMobileInstallContext(){return matchMedia('(max-width:760px)').matches||/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)}function refreshInstall(){const b=$('installBtn');if(!b)return;if(isStandalone()){b.style.display='none';return}b.style.display=(deferredPrompt||isMobileInstallContext())?'inline-flex':'none'}function showInstallHelp(){const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent),title=$('installHelpTitle'),text=$('installHelpText');if(ios){title.textContent='Instalar en iPhone / iPad';text.textContent='Abre esta página en Safari, pulsa Compartir y elige “Añadir a pantalla de inicio”.'}else{title.textContent='Instalar en el móvil';text.textContent='Abre el menú de tu navegador y elige “Instalar aplicación” o “Añadir a pantalla de inicio”.'}openModal('installModal')}window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredPrompt=e;refreshInstall()});window.addEventListener('appinstalled',()=>{deferredPrompt=null;refreshInstall();toast('New BenifaClika instalada.')});window.addEventListener('pageshow',refreshInstall);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshInstall()});try{matchMedia('(display-mode: standalone)').addEventListener('change',refreshInstall)}catch{}$('installBtn').onclick=async()=>{if(!deferredPrompt){showInstallHelp();return}const p=deferredPrompt;deferredPrompt=null;await p.prompt();refreshInstall()};
$('copyrightYear').textContent=new Date().getFullYear();
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});window.addEventListener('online',loadAll);document.addEventListener('keydown',e=>{if($('imageCropDialog')?.open||q('.modal-backdrop.show')||e.target?.matches?.('input,textarea,select,button,a,summary'))return;if(e.code==='Space'){e.preventDefault();needsPlaybackResume()?startCurrent():transport.pause()}else if(e.key==='ArrowRight'){const dur=seekDuration();if(dur)transport.seek(Math.min(dur,transport.getPosition()+5))}else if(e.key==='ArrowLeft')transport.seek(Math.max(0,transport.getPosition()-5))});
function favoriteButton(track,card=false){
 const saved=favoriteIds.has(track.id), label=saved?'Quitar de favoritos':'Guardar en favoritos';
 return `<button type="button" class="${card?'card-favorite':'circle-btn'} favorite-btn" data-favorite-id="${esc(track.id)}" aria-pressed="${saved}" aria-label="${label}: ${esc(track.title)}" title="${label}"${savingFavorites.has(track.id)?' disabled':''}>${HEART_ICON}</button>`;
}
function favoriteTracks(){return [...favoriteIds].map(trackById).filter(track=>track?.audio_key)}
$('playFavoritesBtn').onclick=()=>{
 if(!listener||!favoriteTracks().length)return;
 consecutiveSkips=0;favoriteTracks().forEach(t=>failedTracks.delete(t.id));
 buildQueue({type:'favorites',id:null,name:'Favoritos'});
 playTrack(playback.queue[0],{queueIndex:0});
};
window.NBCPlayPlaylist=id=>{
 const pl=userPlaylists.find(p=>p.id===id);
 if(!pl)return;
 const list=(pl.track_ids||[]).map(trackById).filter(t=>t?.audio_key);
 if(!list.length)return toast('Esta lista todavía no tiene canciones.');
 consecutiveSkips=0;list.forEach(t=>failedTracks.delete(t.id));
 buildQueue({type:'playlist',id:pl.id,name:pl.title});
 playTrack(playback.queue[0],{queueIndex:0});
};
function playlistCoverHtml(pl){
 const covers=[...new Set((pl.track_ids||[]).map(trackById).filter(Boolean).map(t=>trackCover(t)).filter(Boolean))].slice(0,4);
 if(!covers.length)return`<div class="cover playlist-mosaic"><span class="playlist-mosaic-empty">${esc(initials(pl.title))}</span></div>`;
 if(covers.length===1)return`<div class="cover" ${coverStyle(covers[0])}></div>`;
 const cells=Array.from({length:4},(_,i)=>covers[i%covers.length]);
 return`<div class="cover playlist-mosaic">${cells.map(u=>`<img src="${esc(u)}" alt="">`).join('')}</div>`;
}
function renderFavorites(){
 const count=$('favoritesCount'),list=$('favoritesList'),heading=$('galleryHeading'),saved=listener?favoriteTracks():[];
 const overview=$('galleryOverview'),grid=$('galleryGrid'),favPanel=$('galleryFavoritesPanel'),plPanel=$('galleryPlaylistPanel'),plDetail=$('galleryPlaylistDetail');
 $('playFavoritesBtn').hidden=!saved.length;
 if($('createPlaylistBtn'))$('createPlaylistBtn').hidden=!listener;
 if(!listener){
  if(heading)heading.textContent='Galería';
  count.textContent='Tu colección personal';
  if(overview)overview.hidden=false;if(favPanel)favPanel.hidden=true;if(plPanel)plPanel.hidden=true;
  if(grid)grid.innerHTML='<div class="search-empty" style="grid-column:1/-1"><strong>Guarda canciones, álbumes y crea tus propias listas.</strong><button type="button" class="primary" data-listener-account>Entrar o crear una cuenta</button></div>';
  list.innerHTML='';
  return;
 }
 if(galleryMode==='playlist'){
  const pl=userPlaylists.find(p=>p.id===activePlaylistId);
  if(!pl){galleryMode='overview';activePlaylistId=null}
  else{
   const plTracks=(pl.track_ids||[]).map(trackById).filter(t=>t?.audio_key);
   if(heading)heading.textContent=pl.title;
   count.textContent=`Lista personalizada · ${plTracks.length} ${plTracks.length===1?'tema':'temas'}`;
   if(overview)overview.hidden=true;if(favPanel)favPanel.hidden=true;if(plPanel)plPanel.hidden=false;
   if(plDetail)plDetail.innerHTML=`<div class="gallery-subbar"><button class="page-back" type="button" data-gallery-back>${ICONS.back}<span>Volver a Galería</span></button><div class="page-head-actions">${plTracks.length?`<button type="button" class="primary-action" onclick="NBCPlayPlaylist('${esc(pl.id)}')">${ICONS.play} Reproducir lista</button>`:''}<button type="button" class="secondary-action" data-rename-playlist="${esc(pl.id)}">Renombrar</button><button type="button" class="danger" data-delete-playlist="${esc(pl.id)}">Eliminar</button></div></div><div class="track-list">${plTracks.length?plTracks.map(t=>trackRow(t,{playlistId:pl.id})).join(''):'<div class="search-empty">Esta lista está vacía. Pulsa el icono de lista en cualquier canción para añadir temas.</div>'}</div>`;
   return;
  }
 }
 if(galleryMode==='favorites'){
  if(heading)heading.textContent='Canciones favoritas';
  count.textContent=`${saved.length} ${saved.length===1?'canción guardada':'canciones guardadas'}`;
  if(overview)overview.hidden=true;if(favPanel)favPanel.hidden=false;if(plPanel)plPanel.hidden=true;
  list.innerHTML=saved.length?saved.map(t=>trackRow(t)).join(''):'<div class="search-empty">Pulsa el corazón de una canción para guardarla aquí.</div>';
  return;
 }
 if(heading)heading.textContent='Galería';
 const savedAlbums=[...savedAlbumIds].map(albumById).filter(Boolean);
 count.textContent=`${saved.length} favoritos · ${userPlaylists.length} ${userPlaylists.length===1?'lista':'listas'} · ${savedAlbums.length} ${savedAlbums.length===1?'álbum':'álbumes'}`;
 if(overview)overview.hidden=false;if(favPanel)favPanel.hidden=true;if(plPanel)plPanel.hidden=true;
 const favCard=`<article class="media-card"><div class="cover-wrap"><button type="button" class="cover gallery-fav-cover" data-open-fav-album aria-label="Abrir Canciones favoritas">${HEART_ICON}</button></div><button type="button" class="card-meta" data-open-fav-album><strong>Canciones favoritas</strong><span>Tus canciones con me gusta</span><span>${saved.length} ${saved.length===1?'canción':'canciones'}</span></button><div class="card-actions"><button type="button" class="btn-sm btn-open" data-open-fav-album>Abrir</button>${saved.length?`<button type="button" class="btn-sm btn-play" onclick="document.getElementById('playFavoritesBtn').click()">${ICONS.play} Play</button>`:''}</div></article>`;
 const plCards=userPlaylists.map(pl=>{
  const valid=(pl.track_ids||[]).map(trackById).filter(t=>t?.audio_key);
  return`<article class="media-card" data-playlist-card="${esc(pl.id)}"><div class="cover-wrap" data-open-playlist="${esc(pl.id)}" style="cursor:pointer">${playlistCoverHtml(pl)}</div><button type="button" class="card-meta" data-open-playlist="${esc(pl.id)}"><strong>${esc(pl.title)}</strong><span>Lista personalizada</span><span>${valid.length} ${valid.length===1?'tema':'temas'}</span></button><div class="card-actions"><button type="button" class="btn-sm btn-open" data-open-playlist="${esc(pl.id)}">Abrir</button>${valid.length?`<button type="button" class="btn-sm btn-play" onclick="NBCPlayPlaylist('${esc(pl.id)}')">${ICONS.play} Play</button>`:''}</div></article>`;
 }).join('');
 const albumCards=savedAlbums.map(albumCard).join('');
 if(grid)grid.innerHTML=favCard+plCards+albumCards;
}
function paintFavorite(button,id){
 const saved=favoriteIds.has(id),label=saved?'Quitar de favoritos':'Guardar en favoritos';
 const track=trackById(id);
 button.setAttribute('aria-pressed',String(saved));
 button.setAttribute('aria-label',track?`${label}: ${track.title}`:label);
 button.title=label;button.disabled=savingFavorites.has(id);
}
function syncNowFavorite(){
 const targets=[{el:$('nowFavoriteBtn'),hide:queueVisible||!currentTrack},{el:$('playerFavoriteBtn'),hide:!currentTrack}];
 for(const item of targets){
  if(!item.el)continue;
  item.el.hidden=item.hide;
  if(currentTrack){item.el.dataset.favoriteId=currentTrack.id;paintFavorite(item.el,currentTrack.id)}
 }
 if($('nowAddPlaylistBtn'))$('nowAddPlaylistBtn').hidden=queueVisible||!currentTrack;
}
function syncFavoriteButtons(){
 $$('[data-favorite-id]').forEach(b=>paintFavorite(b,b.dataset.favoriteId));syncNowFavorite();
}
function syncSaveAlbumButtons(){
 $$('[data-save-album-id]').forEach(btn=>{
  const saved=savedAlbumIds.has(btn.dataset.saveAlbumId);
  btn.setAttribute('aria-pressed',String(saved));
  if(btn.classList.contains('ghost-action'))btn.textContent=saved?'En tu galería':'Guardar álbum';
  else btn.textContent=saved?'Guardado':'Guardar';
 });
}
async function loadListenerLibrary(){
 const version=listenerVersion;
 if(!listener){savedAlbumIds=new Set();userPlaylists=[];return}
 try{
  const data=await api('/api/listener/library');
  if(version!==listenerVersion)return;
  savedAlbumIds=new Set(Array.isArray(data?.saved_albums)?data.saved_albums:[]);
  userPlaylists=Array.isArray(data?.playlists)?data.playlists:[];
  syncSaveAlbumButtons();renderHomeQuick();
  if(currentView==='favorites')renderFavorites();
 }catch{}
}
function setListener(data,{loadLibrary=true}={}){
 listenerVersion++;savingFavorites.clear();
 listener=data.username?{username:data.username}:null;
 favoriteIds=new Set(Array.isArray(data.favorites)?data.favorites:[]);
 if(!listener){savedAlbumIds=new Set();userPlaylists=[]}
 $('listenerAccountBtn').classList.toggle('active',!!listener);
 $('listenerAccountBtn').setAttribute('aria-label',listener?`Mi cuenta: ${listener.username}`:'Mi cuenta');
 renderCurrent();renderHomeQuick();syncFavoriteButtons();syncSaveAlbumButtons();
 if(listener&&loadLibrary)void loadListenerLibrary();
}
async function loadListener(){
 const version=listenerVersion;
 try{const data=await api('/api/listener');if(version===listenerVersion)setListener(data)}catch{}
}
function clearListenerSecrets(){
 $('listenerKey').value='';$('listenerIssuedKey').value='';pendingFavorite=null;pendingAlbumSave=null;pendingPlaylistTrack=null;
}
function setListenerMode(mode){
 listenerMode=mode;const register=mode==='register';
 $('listenerSignInTab').classList.toggle('active',!register);$('listenerRegisterTab').classList.toggle('active',register);
 $('listenerSignInTab').setAttribute('aria-pressed',String(!register));$('listenerRegisterTab').setAttribute('aria-pressed',String(register));
 $('listenerKeyLabel').hidden=register;$('listenerKey').required=!register;
 $('listenerRegisterHint').hidden=!register;$('listenerSubmit').textContent=register?'Crear cuenta':'Entrar';$('listenerStatus').textContent='';
}
function openListenerAccount(trackId=null){
 clearListenerSecrets();pendingFavorite=trackId;
 $('listenerGuest').hidden=!!listener;$('listenerMember').hidden=!listener;$('listenerNewKey').hidden=true;
 $('listenerDisplayName').textContent=listener?.username||'';
 syncAccountEditToggle();
 setListenerMode('login');openModal('listenerModal');
}
function setListenerBusy(value){
 listenerBusy=value;$('listenerModal').dataset.busy=String(value);
 ['listenerSignInTab','listenerRegisterTab','listenerSubmit','listenerLogout'].forEach(id=>{$(id).disabled=value});
}
async function toggleFavorite(id){
 if(!trackById(id)||savingFavorites.has(id))return;
 if(!listener){openListenerAccount(id);return}
 const version=listenerVersion,next=!favoriteIds.has(id),request={};
 savingFavorites.set(id,request);syncFavoriteButtons();
 try{
  const data=await api('/api/listener/favorites/'+encodeURIComponent(id),{method:next?'PUT':'DELETE'});
  if(version!==listenerVersion)return;
  if(data.favorite)favoriteIds=new Set([id,...favoriteIds]);else favoriteIds.delete(id);
  if(currentView==='favorites')renderCurrent();
 }catch(error){if(version===listenerVersion){if(error.status===401)setListener({username:null,favorites:[]});toast(error.message)}}
 finally{if(savingFavorites.get(id)===request){savingFavorites.delete(id);syncFavoriteButtons()}}
}
$('listenerAccountBtn').onclick=()=>openListenerAccount();
$('listenerSignInTab').onclick=()=>setListenerMode('login');
$('listenerRegisterTab').onclick=()=>setListenerMode('register');
$('listenerForm').onsubmit=async e=>{
 e.preventDefault();if(listenerBusy)return;
 const register=listenerMode==='register',toSave=pendingFavorite,toSaveAlbum=pendingAlbumSave,toPlaylistTrack=pendingPlaylistTrack;
 const body={username:$('listenerUsername').value};
 if(!register)body.accessKey=$('listenerKey').value;
 setListenerBusy(true);
 $('listenerStatus').textContent=register?'Creando cuenta…':'Entrando…';
 try{
  const data=await api('/api/listener/'+(register?'register':'login'),{method:'POST',body:JSON.stringify(body)});
  setListener(data,{loadLibrary:!toPlaylistTrack});clearListenerSecrets();$('listenerStatus').textContent='';
  if(register){
   $('listenerGuest').hidden=true;$('listenerNewKey').hidden=false;
   $('listenerIssuedKey').value=data.accessKey;$('listenerIssuedKey').focus();
  }else{closeModal('listenerModal',true);toast('Sesión iniciada.')}
  if(toSave&&!favoriteIds.has(toSave))void toggleFavorite(toSave);
  if(toSaveAlbum)void toggleSaveAlbum(toSaveAlbum);
  if(toPlaylistTrack)void loadListenerLibrary().then(()=>openPlaylistPicker(toPlaylistTrack));
 }catch(error){$('listenerStatus').textContent=error.message}
 finally{setListenerBusy(false)}
};
$('listenerCopyKey').onclick=async()=>{
 const key=$('listenerIssuedKey');
 try{await navigator.clipboard.writeText(key.value);$('listenerStatus').textContent='Clave copiada.'}
 catch{key.select();$('listenerStatus').textContent='Copia la clave seleccionada.'}
};
$('listenerOpenFavorites').onclick=()=>{closeModal('listenerModal');navigate('favorites')};
async function endListenerSession(){
 if(listenerBusy)return;
 setListenerBusy(true);$('listenerStatus').textContent='Cerrando sesión…';
 try{
  await api('/api/listener/logout',{method:'POST'});
  setListener({username:null,favorites:[]});closeModal('listenerModal',true);
  toast('Sesión cerrada.');
 }catch(error){$('listenerStatus').textContent=error.message}
 finally{setListenerBusy(false)}
}
$('listenerLogout').onclick=()=>endListenerSession();
async function toggleSaveAlbum(albumId){
 if(!albumById(albumId))return;
 if(!listener){openListenerAccount();pendingAlbumSave=albumId;return}
 const next=!savedAlbumIds.has(albumId);
 try{
  await api('/api/listener/albums/'+encodeURIComponent(albumId),{method:next?'PUT':'DELETE'});
  if(next)savedAlbumIds.add(albumId);else savedAlbumIds.delete(albumId);
  syncSaveAlbumButtons();renderHomeQuick();
  if(currentView==='favorites')renderFavorites();
  toast(next?'Álbum guardado en Galería.':'Álbum quitado de Galería.');
 }catch(err){if(err.status===401)setListener({username:null,favorites:[]});toast(err.message)}
}
function openPlaylistForm(playlistId=null){
 if(!listener){openListenerAccount();return}
 const pl=playlistId?userPlaylists.find(p=>p.id===playlistId):null;
 if($('playlistFormId'))$('playlistFormId').value=pl?.id||'';
 if($('playlistFormTitle'))$('playlistFormTitle').textContent=pl?'Renombrar lista':'Nueva lista';
 if($('playlistNameInput'))$('playlistNameInput').value=pl?.title||'';
 if($('playlistFormStatus'))$('playlistFormStatus').textContent='';
 openModal('playlistFormModal');
 $('playlistNameInput')?.focus();
}
function renderPlaylistPicker(){
 const box=$('playlistPickerList'),empty=$('playlistPickerEmpty'),t=trackById(pickerTrackId);
 if(!box)return;
 if($('playlistPickerTrackTitle'))$('playlistPickerTrackTitle').textContent=t?`${t.title} · ${artistText(t)}`:'';
 if(empty)empty.hidden=userPlaylists.length>0;
 box.innerHTML=userPlaylists.map(pl=>{
  const has=(pl.track_ids||[]).includes(pickerTrackId);
  return`<button type="button" class="picker-row" data-pick-playlist="${esc(pl.id)}"><div><strong>${esc(pl.title)}</strong><small>${(pl.track_ids||[]).length} canciones</small></div><span class="plays-pill">${has?'En lista · Quitar':'+ Añadir'}</span></button>`;
 }).join('');
}
function openPlaylistPicker(trackId){
 if(!trackById(trackId))return;
 if(!listener){openListenerAccount();pendingPlaylistTrack=trackId;return}
 pickerTrackId=trackId;
 renderPlaylistPicker();
 openModal('playlistPickerModal');
}
async function updatePlaylistTrack(playlistId,trackId){
 const pl=userPlaylists.find(p=>p.id===playlistId);if(!pl||!trackById(trackId))return;
 const exists=(pl.track_ids||[]).includes(trackId);
 try{
  await api(`/api/listener/playlists/${encodeURIComponent(playlistId)}/tracks/${encodeURIComponent(trackId)}`,{method:exists?'DELETE':'PUT'});
  pl.track_ids=exists?(pl.track_ids||[]).filter(x=>x!==trackId):[...(pl.track_ids||[]),trackId];
  renderPlaylistPicker();renderHomeQuick();
  if(currentView==='favorites')renderFavorites();
  toast(exists?`Quitada de «${pl.title}».`:`Añadida a «${pl.title}».`);
 }catch(err){toast(err.message)}
}
async function deletePlaylist(playlistId){
 const pl=userPlaylists.find(p=>p.id===playlistId);if(!pl)return;
 const ok=await confirmDialog({title:'Eliminar playlist',message:`¿Eliminar "${pl.title}"? Las canciones seguirán en la biblioteca.`,confirmText:'Eliminar',danger:true});
 if(!ok)return;
 try{
  await api('/api/listener/playlists/'+encodeURIComponent(playlistId),{method:'DELETE'});
  userPlaylists=userPlaylists.filter(p=>p.id!==playlistId);
  if(activePlaylistId===playlistId){galleryMode='overview';activePlaylistId=null}
  renderHomeQuick();renderFavorites();toast('Lista eliminada.');
 }catch(err){toast(err.message)}
}
if($('createPlaylistBtn'))$('createPlaylistBtn').onclick=()=>{pickerTrackId=null;openPlaylistForm()};
if($('galleryBackFromFavBtn'))$('galleryBackFromFavBtn').onclick=()=>{galleryMode='overview';activePlaylistId=null;renderFavorites()};
if($('nowAddPlaylistBtn'))$('nowAddPlaylistBtn').onclick=()=>{if(currentTrack)openPlaylistPicker(currentTrack.id)};
if($('playlistPickerCreateBtn'))$('playlistPickerCreateBtn').onclick=()=>{closeModal('playlistPickerModal',true);openPlaylistForm()};
if($('playlistForm'))$('playlistForm').onsubmit=async e=>{
 e.preventDefault();
 const id=$('playlistFormId').value.trim(),title=$('playlistNameInput').value.trim();
 if(!title)return;
 const unlock=lockForm('playlistForm');
 $('playlistFormStatus').textContent='Guardando…';
 try{
  if(id){
   const res=await api('/api/listener/playlists/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify({title})});
   const pl=userPlaylists.find(p=>p.id===id);
   if(pl)pl.title=res.title||title;
   closeModal('playlistFormModal',true);
   toast('Lista actualizada.');
  }else{
   const res=await api('/api/listener/playlists',{method:'POST',body:JSON.stringify({title})});
   if(res.playlist)userPlaylists.unshift(res.playlist);
   closeModal('playlistFormModal',true);
   if(pickerTrackId&&res.playlist?.id){await updatePlaylistTrack(res.playlist.id,pickerTrackId);pickerTrackId=null}
   toast('Lista creada.');
  }
  renderHomeQuick();if(currentView==='favorites')renderFavorites();
 }catch(err){$('playlistFormStatus').textContent=err.message}finally{unlock()}
};
document.addEventListener('click',e=>{
 const target=e.target;if(!target?.closest)return;
 const fav=target.closest('[data-favorite-id]');
 if(fav){toggleFavorite(fav.dataset.favoriteId);return}
 const saveAlbum=target.closest('[data-save-album-id]');
 if(saveAlbum){toggleSaveAlbum(saveAlbum.dataset.saveAlbumId);return}
 const addPl=target.closest('[data-add-playlist-track]');
 if(addPl){openPlaylistPicker(addPl.dataset.addPlaylistTrack);return}
 const pickPl=target.closest('[data-pick-playlist]');
 if(pickPl&&pickerTrackId){updatePlaylistTrack(pickPl.dataset.pickPlaylist,pickerTrackId);return}
 const remPl=target.closest('[data-remove-playlist-track]');
 if(remPl){updatePlaylistTrack(remPl.dataset.playlistId,remPl.dataset.removePlaylistTrack);return}
 if(target.closest('[data-open-fav-album]')){galleryMode='favorites';activePlaylistId=null;renderFavorites();return}
 if(target.closest('[data-gallery-back]')){galleryMode='overview';activePlaylistId=null;renderFavorites();return}
 const openPl=target.closest('[data-open-playlist]');
 if(openPl){galleryMode='playlist';activePlaylistId=openPl.dataset.openPlaylist;renderFavorites();return}
 const renPl=target.closest('[data-rename-playlist]');
 if(renPl){openPlaylistForm(renPl.dataset.renamePlaylist);return}
 const delPl=target.closest('[data-delete-playlist]');
 if(delPl){deletePlaylist(delPl.dataset.deletePlaylist);return}
 const nowArtist=target.closest('[data-now-artist]');
 if(nowArtist){navigateFromNowSheet({view:'artistDetail',artist:decodeURIComponent(nowArtist.dataset.nowArtist)});return}
 const nowAlbum=target.closest('[data-now-album]');
 if(nowAlbum){navigateFromNowSheet({view:'albumDetail',album:nowAlbum.dataset.nowAlbum});return}
 if(target.closest('[data-listener-account]'))openListenerAccount();
});

function renderThemeModal(){
 const apiTheme=window.NBCTheme;if(!apiTheme)return;
 const current=apiTheme.get(),box=$('themePresets');
 if(box){
  box.innerHTML=apiTheme.PRESETS.map(p=>`<button type="button" class="theme-preset-btn${current.preset===p.id?' active':''}" data-theme-preset="${esc(p.id)}" aria-pressed="${current.preset===p.id}"><span class="theme-swatch" style="background:${p.hex}"></span><span>${esc(p.name)}</span></button>`).join('');
  $$('[data-theme-preset]',box).forEach(btn=>btn.onclick=()=>{apiTheme.set({preset:btn.dataset.themePreset});renderThemeModal()});
 }
 const customInput=$('themeCustomColor'),customHex=$('themeCustomHex');
 if(customInput)customInput.value=current.activeHex;
 if(customHex)customHex.textContent=current.activeHex.toUpperCase();
 $$('[data-surface-choice]').forEach(btn=>{
  const active=current.surface===btn.dataset.surfaceChoice;
  btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',String(active));
  btn.onclick=()=>{apiTheme.set({surface:btn.dataset.surfaceChoice});renderThemeModal()};
 });
 const dyn=$('themeDynamicCover');
 if(dyn){
  dyn.checked=!!current.dynamicCover;
  dyn.onchange=()=>{apiTheme.set({dynamicCover:dyn.checked});updateNowUI();renderCurrent()};
 }
}
if($('themeBtn'))$('themeBtn').onclick=()=>{renderThemeModal();openModal('themeModal')};
if($('themeCustomColor'))$('themeCustomColor').oninput=e=>{window.NBCTheme?.set({preset:'custom',customHex:e.target.value});renderThemeModal()};
if($('themeResetBtn'))$('themeResetBtn').onclick=()=>{window.NBCTheme?.reset();renderThemeModal();updateNowUI();renderCurrent();toast('Tema restablecido.')};
applySiteMessages();
setEditorActiveButtons();
if($('dismissAnniversaryBtn'))$('dismissAnniversaryBtn').onclick=()=>{
 if($('anniversaryBanner'))$('anniversaryBanner').hidden=true;
 try{localStorage.setItem('nbc_anniv_dismissed_v2',bannerDismissKey())}catch{}
};

(async()=>{const route=routeFromUrl();history.replaceState({nbc:true,route},'',location.href);applyRoute(route,false);await Promise.all([loadAll(),authStatus(),loadListener()]);applyRoute(route,false);refreshInstall()})();
})();
