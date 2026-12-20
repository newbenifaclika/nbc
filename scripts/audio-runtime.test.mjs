import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../public/audio-runtime.js',import.meta.url),'utf8'),c={window:{},setTimeout,clearTimeout};vm.runInNewContext(source,c);const Runtime=c.window.NBCBackgroundAudio;
class Audio {
 constructor(){this.events={};this.paused=true;this.ended=false;this.error=null;this.loop=false;this.currentTime=0;this.duration=180;this.calls=[];this._src='';this.playFailure=null}
 set src(value){this._src=value;this.error=null;this.ended=false;this.currentTime=0;this.calls.push('src:'+value)}
 get src(){return this._src}
 getAttribute(){return this.src}
 addEventListener(type,handler){(this.events[type]||=[]).push(handler)}
 emit(type){for(const fn of this.events[type]||[])fn()}
 play(){this.calls.push('play:'+this.src);this.paused=false;if(this.playFailure)return Promise.reject(this.playFailure);return Promise.resolve()}
 pause(){this.paused=true;this.calls.push('pause');this.emit('pause')}
 load(){this.calls.push('load')}
 removeAttribute(name){this.calls.push('removeAttribute:'+name);this._src=''}
}
function setup(options={}){
 const audio=new Audio(),states=[],problems=[],timers=new Map(),timerDelays=[],warmer=new Audio();let nextTimer=0,online=true;
 const runtime=new Runtime({audio,onState:s=>states.push(s),onProblem:p=>problems.push(p),createAudio:()=>warmer,isOnline:()=>online,setTimer:(fn,ms)=>{timers.set(++nextTimer,fn);timerDelays.push(ms);return nextTimer},clearTimer:id=>timers.delete(id),...options});
 return{audio,runtime,states,problems,warmer,timers,timerDelays,setOnline:value=>online=value,runTimer(){const [id,fn]=[...timers][0];timers.delete(id);fn()}};
}
test('source and play are started synchronously before UI callbacks or promises',async()=>{
 const audio=new Audio(),order=audio.calls;const runtime=new Runtime({audio,onState:()=>order.push('ui'),isOnline:()=>true});
 const pending=runtime.select('/media/one.mp3');assert.deepEqual(order.slice(0,3),['src:/media/one.mp3','play:/media/one.mp3','ui']);assert.equal(await pending,true);assert.equal(order.includes('load'),false);
});
test('an ended track and its internal pause immediately advance a locked-screen playlist',async()=>{
 const s=setup();s.runtime.onEnded=()=>s.runtime.select('/media/two.mp3');await s.runtime.select('/media/one.mp3');
 s.audio.ended=true;s.audio.paused=true;s.audio.emit('pause');assert.equal(s.runtime.wanted,true);
 s.audio.emit('ended');assert.equal(s.audio.src,'/media/two.mp3');assert.equal(s.audio.calls.at(-1),'play:/media/two.mp3');
});
test('a pause caused by changing the source cannot cancel the next song',async()=>{
 const s=setup();const pending=s.runtime.select('/media/next.mp3');s.audio.emit('pause');assert.equal(s.runtime.wanted,true);await pending;assert.equal(s.runtime.wanted,true);
});
test('the next song is preloaded without playing a second audio element',async()=>{
 const s=setup();await s.runtime.select('/media/one.mp3');s.runtime.prefetch('/media/two.mp3');s.runtime.prefetch('/media/two.mp3');
 assert.equal(s.warmer.preload,'auto');assert.equal(s.warmer.src,'/media/two.mp3');assert.deepEqual(s.warmer.calls,['src:/media/two.mp3','load']);assert.equal(s.warmer.muted,true);
 s.runtime.prefetch('/media/manual.mp3');assert.equal(s.warmer.src,'/media/manual.mp3');
});
test('pausing cancels pending retries and preloading; stale errors cannot resume audio',async()=>{
 const s=setup();await s.runtime.select('/media/one.mp3');s.runtime.prefetch('/media/two.mp3');s.audio.error={code:2};s.audio.emit('error');assert.equal(s.timers.size,1);
 s.runtime.pause();assert.equal(s.timers.size,0);assert.equal(s.warmer.src,'');s.audio.emit('error');assert.equal(s.timers.size,0);assert.equal(s.runtime.wanted,false);
});
test('network retry preserves position and never changes queue or source track',async()=>{
 const s=setup();await s.runtime.select('/media/one.mp3');s.audio.currentTime=42;s.audio.error={code:2};s.audio.emit('error');s.runTimer();
 assert.equal(s.audio.src,'/media/one.mp3');s.audio.emit('loadedmetadata');assert.equal(s.audio.currentTime,42);
});
test('offline playback can recover on a connection event without skipping the chosen track',async()=>{
 const s=setup();await s.runtime.select('/media/one.mp3');s.setOnline(false);s.audio.error={code:2};s.audio.emit('error');assert.equal(s.timers.size,0);assert.equal(s.runtime.wanted,true);
 s.setOnline(true);assert.equal(s.runtime.recover(),true);assert.equal(s.audio.src,'/media/one.mp3');
});
test('autoplay rejection retains the selected track and waits for an explicit Play gesture',async()=>{
 const s=setup();s.audio.playFailure={name:'NotAllowedError'};assert.equal(await s.runtime.select('/media/one.mp3'),false);
 assert.equal(s.runtime.wanted,false);assert.equal(s.runtime.blocked,true);assert.equal(s.timers.size,0);assert.equal(s.audio.src,'/media/one.mp3');assert.equal(s.problems.length,1);
});
test('a restored player retains its media URL when resuming and retrying',async()=>{
 const s=setup();s.audio.src='/media/restored.mp3';await s.runtime.resume();s.audio.error={code:2};s.audio.emit('error');s.runTimer();assert.equal(s.audio.src,'/media/restored.mp3');
});
test('repeat mode never advances the playlist on ended',async()=>{
 let count=0;const s=setup({onEnded:()=>count++});await s.runtime.select('/media/one.mp3');s.audio.loop=true;s.audio.ended=true;s.audio.emit('ended');assert.equal(count,0);
});
test('an error from an earlier selection cannot schedule a retry over the newer song',async()=>{
 const s=setup();s.audio.playFailure={name:'NetworkError'};const old=s.runtime.select('/media/old.mp3');s.audio.playFailure=null;const newer=s.runtime.select('/media/new.mp3');await old;await newer;assert.equal(s.timers.size,0);assert.equal(s.audio.src,'/media/new.mp3');
});

test('a current interrupted play request clears loading and never resumes by itself',async()=>{
 const s=setup();s.audio.playFailure={name:'AbortError'};assert.equal(await s.runtime.select('/media/one.mp3'),false);
 assert.equal(s.runtime.wanted,false);assert.equal(s.runtime.starting,false);assert.equal(s.timers.size,0);
});

test('unsupported media advances immediately when a playlist handler is provided',async()=>{
 const s=setup();await s.runtime.select('/media/unsupported.mp3');
 s.runtime.onUnavailable=()=>s.runtime.select('/media/next.mp3');s.audio.error={code:4};s.audio.emit('error');
 assert.equal(s.audio.src,'/media/next.mp3');assert.equal(s.timers.size,0);
});
test('a late error event cleared by a newer source cannot restart that source',async()=>{
 const s=setup();await s.runtime.select('/media/new.mp3');s.audio.error=null;s.audio.emit('error');assert.equal(s.timers.size,0);
});
test('track-to-track transitions replace audio.src directly without removeAttribute, load, or pause',async()=>{
 const s=setup();s.runtime.onEnded=()=>s.runtime.select('/media/three.mp3');
 await s.runtime.select('/media/one.mp3');
 s.audio.calls.length=0;
 await s.runtime.select('/media/two.mp3');
 assert.deepEqual(s.audio.calls,['src:/media/two.mp3','play:/media/two.mp3']);
 s.audio.calls.length=0;s.audio.ended=true;s.audio.paused=true;s.audio.emit('ended');
 await Promise.resolve();
 assert.deepEqual(s.audio.calls,['src:/media/three.mp3','play:/media/three.mp3']);
});
test('stalled during active chunked playback does not reload src, and frozen paused playback tries play() before reloading',async()=>{
 for(const readyState of [2,undefined]){
  const s=setup();await s.runtime.select('/media/one.mp3');
  s.audio.calls.length=0;s.audio.readyState=readyState;s.audio.currentTime=10;
  s.audio.emit('stalled');
  assert.equal(s.timers.size,1);assert.equal(s.timerDelays[0],8000);assert.equal(s.runtime.buffering,true);
  s.audio.currentTime=12;s.runTimer();
  assert.deepEqual(s.audio.calls,[]);assert.equal(s.runtime.buffering,false);assert.equal(s.timers.size,0);
 }
 const frozen=setup();await frozen.runtime.select('/media/one.mp3');
 frozen.audio.calls.length=0;frozen.audio.readyState=2;frozen.audio.currentTime=25;frozen.audio.paused=true;
 frozen.audio.emit('stalled');
 assert.equal(frozen.timerDelays[0],8000);
 frozen.runTimer();
 await Promise.resolve();
 assert.deepEqual(frozen.audio.calls,['play:/media/one.mp3']);
 assert.equal(frozen.timers.size,1);assert.equal(frozen.timerDelays[1],2500);
 frozen.audio.paused=true;frozen.runTimer();
 await Promise.resolve();
 assert.deepEqual(frozen.audio.calls,['play:/media/one.mp3','src:/media/one.mp3','play:/media/one.mp3']);
 frozen.audio.emit('loadedmetadata');assert.equal(frozen.audio.currentTime,25);
});
test('nearEnd pause 0.75s before duration does not prematurely clear wanted before ended',async()=>{
 const s=setup();s.runtime.onEnded=()=>s.runtime.select('/media/two.mp3');
 await s.runtime.select('/media/one.mp3');
 s.audio.duration=180;s.audio.currentTime=179.25;s.audio.ended=false;s.audio.paused=true;
 s.audio.emit('pause');
 assert.equal(s.runtime.wanted,true);
 s.audio.ended=true;s.audio.emit('ended');
 assert.equal(s.audio.src,'/media/two.mp3');
 const mid=setup();await mid.runtime.select('/media/one.mp3');
 mid.audio.duration=180;mid.audio.currentTime=170;mid.audio.ended=false;mid.audio.paused=true;
 mid.audio.emit('pause');
 assert.equal(mid.runtime.wanted,false);
});

function makeSyntheticMp3(frameBytes=400,{id3v2Bytes=0,id3v1=false}={}){
 const header=id3v2Bytes>0?10+id3v2Bytes:0;
 const tail=id3v1?128:0;
 const buf=new Uint8Array(header+frameBytes+tail);
 if(id3v2Bytes>0){
  buf[0]=0x49;buf[1]=0x44;buf[2]=0x33;buf[3]=3;buf[4]=0;buf[5]=0;
  buf[6]=(id3v2Bytes>>21)&0x7f;buf[7]=(id3v2Bytes>>14)&0x7f;
  buf[8]=(id3v2Bytes>>7)&0x7f;buf[9]=id3v2Bytes&0x7f;
 }
 buf[header]=0xFF;buf[header+1]=0xFB;buf[header+2]=0x90;buf[header+3]=0x00;
 if(id3v1){const s=header+frameBytes;buf[s]=0x54;buf[s+1]=0x41;buf[s+2]=0x47}
 return buf.buffer;
}
function createMockRanges(list){
 return {
  get length(){return list.length},
  start(i){return list[i][0]},
  end(i){return list[i][1]}
 };
}
function setupMse({upcoming=[],fetchMap={},failAppendOn=null,trackDuration=10,initialOffset=0,setTimer=setTimeout,clearTimer=clearTimeout,quotaBytes=Infinity,chunkSecPerByte=0}={}){
 const audio=new Audio(),states=[],changes=[],problems=[],fetched=[],revoked=[],appends=[],removes=[];
 let blobSeq=0,activeSb=null,activeMs=null,maxLiveBytes=0;
 class MockSourceBuffer{
  constructor(){
   this.mode='segments';this.updating=false;this.timestampOffset=0;this.events={};this._ranges=[];this._chunks=[];
   this.buffered=createMockRanges(this._ranges);
   activeSb=this;
  }
  get liveBytes(){return this._chunks.reduce((sum,c)=>sum+c.bytes,0)}
  addEventListener(type,fn){(this.events[type]||=[]).push(fn)}
  removeEventListener(type,fn){if(this.events[type])this.events[type]=this.events[type].filter(x=>x!==fn)}
  _emit(type){const list=this.events[type]||[];this.events[type]=[];for(const fn of list)fn()}
  appendBuffer(bytes){
   appends.push({len:bytes.byteLength,offset:this.timestampOffset,mode:this.mode});
   if(failAppendOn&&failAppendOn(appends.length))throw new Error('append failed');
   if(this.liveBytes+bytes.byteLength>quotaBytes){const err=new Error('SourceBuffer quota exceeded');err.name='QuotaExceededError';throw err}
   const start=this._ranges.length?Math.max(this._ranges.at(-1)[1],this.timestampOffset):Math.max(0,this.timestampOffset+initialOffset);
   const dur=chunkSecPerByte>0?bytes.byteLength*chunkSecPerByte:trackDuration;
   const end=start+dur;
   this._chunks.push({start,end,bytes:bytes.byteLength});
   maxLiveBytes=Math.max(maxLiveBytes,this.liveBytes);
   if(this._ranges.length&&start<=this._ranges.at(-1)[1]+0.05)this._ranges.at(-1)[1]=end;
   else this._ranges.push([start,end]);
   this.timestampOffset=end;
   this.updating=true;
   queueMicrotask(()=>{this.updating=false;this._emit('updateend')});
  }
  remove(start,end){
   removes.push([start,end]);
   const next=[];
   for(const [s,e] of this._ranges){
    if(e<=start||s>=end){next.push([s,e]);continue}
    if(s<start)next.push([s,start]);
    if(e>end)next.push([end,e]);
   }
   this._ranges=next;
   this._chunks=this._chunks.flatMap(c=>{
    if(c.end<=start||c.start>=end)return [c];
    const kept=[];const dur=c.end-c.start||1;
    if(c.start<start)kept.push({start:c.start,end:start,bytes:c.bytes*((start-c.start)/dur)});
    if(c.end>end)kept.push({start:end,end:c.end,bytes:c.bytes*((c.end-end)/dur)});
    return kept;
   });
   this.buffered=createMockRanges(this._ranges);
   this.updating=true;
   queueMicrotask(()=>{this.updating=false;this._emit('updateend')});
  }
 }
 class MockMediaSource{
  static isTypeSupported(mime){return mime==='audio/mpeg'}
  constructor(){this.readyState='closed';this.events={};this.sourceBuffers=[];activeMs=this}
  addEventListener(type,fn){(this.events[type]||=[]).push(fn)}
  removeEventListener(type,fn){if(this.events[type])this.events[type]=this.events[type].filter(x=>x!==fn)}
  addSourceBuffer(mime){assert.equal(mime,'audio/mpeg');const sb=new MockSourceBuffer();this.sourceBuffers.push(sb);return sb}
  _open(){this.readyState='open';const list=this.events.sourceopen||[];this.events.sourceopen=[];for(const fn of list)fn()}
 }
 const urlApi={
  createObjectURL:ms=>{const u='blob:nbc-'+(++blobSeq);queueMicrotask(()=>ms._open());return u},
  revokeObjectURL:u=>revoked.push(u)
 };
 class MockAbortController{
  constructor(){this.signal={aborted:false}}
  abort(){this.signal.aborted=true}
 }
 const fetchImpl=async(url,opts)=>{
  if(opts?.signal?.aborted){const err=new Error('Aborted');err.name='AbortError';throw err}
  fetched.push(url);
  if(fetchMap[url])return fetchMap[url]();
  return {ok:true,status:200,arrayBuffer:async()=>makeSyntheticMp3(400,{id3v2Bytes:64,id3v1:true})};
 };
 const runtime=new Runtime({
  audio,
  continuousStream:true,
  onState:s=>states.push(s),
  onSegmentChange:seg=>changes.push(seg),
  onProblem:p=>problems.push(p),
  getUpcoming:()=>upcoming,
  mediaSourceCtor:MockMediaSource,
  abortControllerCtor:MockAbortController,
  fetchImpl,
  urlApi,
  setTimer,
  clearTimer,
  isOnline:()=>true
 });
 return {audio,runtime,states,changes,problems,fetched,revoked,appends,removes,getSb:()=>activeSb,getMs:()=>activeMs,getMaxLiveBytes:()=>maxLiveBytes,setUpcoming:u=>{upcoming=u}};
}
async function flush(){for(let i=0;i<12;i++)await new Promise(setImmediate)}

test('stripMp3Metadata removes leading ID3v2 and trailing ID3v1 while preserving MPEG sync frame',()=>{
 const raw=makeSyntheticMp3(400,{id3v2Bytes:120,id3v1:true});
 const stripped=Runtime.stripMp3Metadata(raw);
 assert.equal(stripped.byteLength,400);
 assert.equal(stripped[0],0xFF);
 assert.equal((stripped[1]&0xE0),0xE0);
});
test('continuous MSE select opens one blob URL, defers play until first appendBuffer, and appends 2 upcoming tracks',async()=>{
 const s=setupMse({upcoming:[{id:'t2',url:'/media/two.mp3',queueIndex:1},{id:'t3',url:'/media/three.mp3',queueIndex:2}]});
 const p=s.runtime.select('/media/one.mp3',{id:'t1',queueIndex:0});
 assert.match(s.audio.src,/^blob:nbc-1$/);
 assert.equal(s.audio.calls.includes('play:blob:nbc-1'),false);
 assert.equal(await p,true);
 assert.ok(s.appends.length>=1);
 assert.equal(s.audio.calls.includes('play:blob:nbc-1'),true);
 await flush();
 assert.equal(s.audio.src,'blob:nbc-1');
 assert.equal(s.appends.length,3);
 assert.equal(s.appends[0].mode,'sequence');
 assert.equal(s.appends[0].len,400);
 assert.deepEqual(s.fetched,['/media/one.mp3','/media/two.mp3','/media/three.mp3']);
 assert.equal(s.runtime.isContinuous(),true);
 assert.equal(s.runtime.getDuration(),10);
});
test('advancing across MSE segments triggers onSegmentChange, updates relative timing, evicts old segments, and fills ahead',async()=>{
 const s=setupMse({upcoming:[{id:'t2',url:'/media/two.mp3',queueIndex:1},{id:'t3',url:'/media/three.mp3',queueIndex:2}]});
 await s.runtime.select('/media/one.mp3',{id:'t1',queueIndex:0});
 await flush();
 s.setUpcoming([{id:'t3',url:'/media/three.mp3',queueIndex:2},{id:'t4',url:'/media/four.mp3',queueIndex:3}]);
 s.audio.currentTime=10.1;s.audio.emit('timeupdate');await flush();
 assert.equal(s.changes.at(-1).id,'t2');
 assert.ok(Math.abs(s.runtime.getPosition()-0.1)<0.05);
 assert.equal(s.fetched.includes('/media/four.mp3'),true);
 s.setUpcoming([{id:'t4',url:'/media/four.mp3',queueIndex:3},{id:'t5',url:'/media/five.mp3',queueIndex:4}]);
 s.audio.currentTime=20.2;s.audio.emit('timeupdate');await flush();
 assert.equal(s.changes.at(-1).id,'t3');
 assert.ok(s.removes.length>=1);
});
test('selecting an already-buffered next or previous MSE segment seeks directly without refetching or swapping src',async()=>{
 const s=setupMse({upcoming:[{id:'t2',url:'/media/two.mp3',queueIndex:1},{id:'t3',url:'/media/three.mp3',queueIndex:2}]});
 await s.runtime.select('/media/one.mp3',{id:'t1',queueIndex:0});await flush();
 const fetchCount=s.fetched.length;
 await s.runtime.select('/media/two.mp3',{id:'t2',queueIndex:1});
 assert.equal(s.audio.src,'blob:nbc-1');
 assert.equal(s.fetched.length,fetchCount);
 assert.ok(s.audio.currentTime>=10&&s.audio.currentTime<11);
 await s.runtime.select('/media/one.mp3',{id:'t1',queueIndex:0});
 assert.equal(s.audio.src,'blob:nbc-1');
 assert.equal(s.fetched.length,fetchCount);
 assert.ok(s.audio.currentTime<1);
});
test('MSE repeat keeps audio.loop false and loops currentTime back to segment start',async()=>{
 const s=setupMse({upcoming:[{id:'t2',url:'/media/two.mp3',queueIndex:1}]});
 await s.runtime.select('/media/one.mp3',{id:'t1',queueIndex:0});await flush();
 s.runtime.setRepeat(true);
 assert.equal(s.audio.loop,false);
 s.audio.currentTime=9.85;s.audio.emit('timeupdate');
 assert.ok(s.audio.currentTime<0.5);
 assert.equal(s.changes.length,0);
});
test('syncQueue trims stale future buffered segments and appends the newly queued track',async()=>{
 const s=setupMse({upcoming:[{id:'t2',url:'/media/two.mp3',queueIndex:1},{id:'t3',url:'/media/three.mp3',queueIndex:2}]});
 await s.runtime.select('/media/one.mp3',{id:'t1',queueIndex:0});await flush();
 s.runtime.syncQueue([{id:'manual',url:'/media/manual.mp3',queueIndex:1},{id:'t2',url:'/media/two.mp3',queueIndex:2}]);
 await flush();
 assert.ok(s.removes.length>=1);
 assert.equal(s.fetched.includes('/media/manual.mp3'),true);
});
test('MSE append failure tears down MediaSource and falls back cleanly to direct audio.src',async()=>{
 const s=setupMse({upcoming:[],failAppendOn:n=>n===1});
 const ok=await s.runtime.select('/media/one.mp3',{id:'t1',queueIndex:0});
 assert.equal(ok,true);
 assert.equal(s.runtime.isContinuous(),false);
 assert.equal(s.audio.src,'/media/one.mp3');
 assert.equal(s.revoked.length,1);
});
test('MSE initial MP3 priming offset seeks audio.currentTime inside buffered start(0) so first play never hangs at 0.000',async()=>{
 const s=setupMse({upcoming:[],initialOffset:0.04,trackDuration:10});
 const ok=await s.runtime.select('/media/one.mp3',{id:'t1',queueIndex:0});
 assert.equal(ok,true);
 assert.equal(s.runtime.isContinuous(),true);
 assert.equal(s.runtime.activeSegment().start,0.04);
 assert.equal(s.runtime.getDuration(),10);
 assert.ok(s.audio.currentTime>=0.04&&s.audio.currentTime<0.2);
});
test('MSE first-play recovery auto-executes Pause then Resume when initial play() hangs',async()=>{
 const timers=new Map(),delays=[];let nextId=0;
 const setTimer=(fn,ms)=>{const id=++nextId;timers.set(id,{fn,ms});delays.push(ms);return id};
 const clearTimer=id=>timers.delete(id);
 const runNext=()=>{const entry=[...timers.entries()][0];assert.ok(entry,'expected timer');timers.delete(entry[0]);entry[1].fn();return entry[1].ms};
 const s=setupMse({upcoming:[],setTimer,clearTimer,trackDuration:10});
 let playCount=0;
 const origPlay=s.audio.play.bind(s.audio);
 s.audio.play=()=>{
  playCount++;
  s.audio.calls.push('play:'+s.audio.src);
  s.audio.paused=false;
  if(playCount===1)return new Promise(()=>{});
  return origPlay();
 };
 s.runtime.select('/media/one.mp3',{id:'t1',queueIndex:0});
 await flush();
 assert.equal(playCount,1);
 assert.equal(s.runtime.wanted,true);
 assert.equal(s.runtime.starting,true);
 assert.equal(runNext(),350);
 assert.equal(s.audio.paused,true);
 assert.equal(s.runtime.wanted,true);
 assert.equal(runNext(),60);
 await flush();
 assert.equal(playCount,2);
 assert.equal(s.audio.paused,false);
 assert.equal(s.runtime.wanted,true);
 assert.equal(s.runtime.starting,false);
 assert.ok(s.audio.calls.includes('pause'));
});
test('MSE Case 2 jump records real buffered start and seek(0) stays inside buffered range',async()=>{
 const s=setupMse({upcoming:[],initialOffset:0.04,trackDuration:10});
 await s.runtime.select('/media/one.mp3',{id:'t1',queueIndex:0});
 await flush();
 const sb=s.getSb();
 const origAppend=sb.appendBuffer.bind(sb);
 sb.appendBuffer=bytes=>{
  const ts=sb.timestampOffset;
  origAppend(bytes);
  const last=sb._ranges.at(-1);
  if(last&&last[0]<=ts+0.01){last[0]=ts+0.04;last[1]=ts+10.04}
 };
 await s.runtime.select('/media/jump.mp3',{id:'jump',queueIndex:0});
 await flush();
 const seg=s.runtime.activeSegment();
 const rangeStart=sb.buffered.start(sb.buffered.length-1);
 assert.ok(seg.start>=rangeStart-0.01);
 s.runtime.seek(0);
 assert.ok(s.audio.currentTime>=rangeStart+0.019);
});
test('continuous MSE rolling 55s chunk feeder plays 10 consecutive 3.5 MB songs under a 3 MB quota without changing audio.src',async()=>{
 const SONG_BYTES=Math.round(3.5*1024*1024);
 const QUOTA_BYTES=3*1024*1024;
 const SONG_SEC=180;
 const songs=['t1','t2','t3','t4','t5','t6','t7','t8','t9','t10'].map((id,i)=>({id,url:`/media/${id}.mp3`,queueIndex:i}));
 const fetchMap={};
 for(const song of songs){
  fetchMap[song.url]=()=>({ok:true,status:200,arrayBuffer:async()=>makeSyntheticMp3(SONG_BYTES)});
 }
 const s=setupMse({upcoming:songs.slice(1,3),fetchMap,quotaBytes:QUOTA_BYTES,chunkSecPerByte:SONG_SEC/SONG_BYTES});
 await s.runtime.select(songs[0].url,songs[0]);
 await flush();
 assert.equal(s.audio.src,'blob:nbc-1');
 for(let i=0;i<songs.length;i++){
  s.setUpcoming(songs.slice(i+1,i+3));
  for(const offset of [30,60,90,120,150,180]){
   const t=i*SONG_SEC+offset;
   if(i===songs.length-1&&offset===180)continue;
   s.audio.currentTime=t;
   s.audio.emit('timeupdate');
   await flush();
   assert.equal(s.audio.src,'blob:nbc-1');
   assert.ok(s.getMaxLiveBytes()<=QUOTA_BYTES,`live bytes ${s.getMaxLiveBytes()} exceeded ${QUOTA_BYTES}`);
  }
 }
 assert.deepEqual(s.changes.map(c=>c.id),['t2','t3','t4','t5','t6','t7','t8','t9','t10']);
 assert.ok(s.removes.length>=10);
 assert.ok(s.getMaxLiveBytes()<=QUOTA_BYTES);
});
test('seeking to an evicted start of the current MSE segment re-appends cleanly without changing audio.src',async()=>{
 const s=setupMse({upcoming:[{id:'t2',url:'/media/t2.mp3',queueIndex:1}],trackDuration:120});
 await s.runtime.select('/media/t1.mp3',{id:'t1',queueIndex:0});
 await flush();
 const sb=s.getSb();
 const appendsBefore=s.appends.length;
 sb.remove(0,60);
 await flush();
 s.audio.currentTime=80;
 s.runtime.seek(0);
 await flush();
 assert.equal(s.audio.src,'blob:nbc-1');
 assert.ok(s.appends.length>appendsBefore);
 assert.equal(s.runtime.activeSegment().id,'t1');
 assert.ok(s.audio.currentTime>=s.runtime.activeSegment().start);
});
test('MSE runtime never invokes setTimer or clearTimer with the instance as this (no Illegal invocation)',async()=>{
 function strictSet(fn,ms){
  if(this!==undefined&&this!==globalThis)throw new TypeError('Illegal invocation');
  return setTimeout(fn,ms);
 }
 function strictClear(id){
  if(this!==undefined&&this!==globalThis)throw new TypeError('Illegal invocation');
  return clearTimeout(id);
 }
 const s=setupMse({upcoming:[{id:'t2',url:'/media/t2.mp3',queueIndex:1}],setTimer:strictSet,clearTimer:strictClear,trackDuration:10});
 s.audio.readyState=1;
 const ok=await s.runtime.select('/media/t1.mp3',{id:'t1',queueIndex:0});
 await flush();
 assert.equal(ok,true);
 assert.equal(s.runtime.isContinuous(),true);
 assert.equal(s.audio.src,'blob:nbc-1');
 s.runtime.pause();
});
test('MSE first forward seek past initial ~55s buffer jumps straight to target position instead of snapping back to minute 1',async()=>{
 const SONG_BYTES=Math.round(3.5*1024*1024);
 const SONG_SEC=180;
 const s=setupMse({
  upcoming:[],
  fetchMap:{'/media/long.mp3':()=>({ok:true,status:200,arrayBuffer:async()=>makeSyntheticMp3(SONG_BYTES)})},
  chunkSecPerByte:SONG_SEC/SONG_BYTES
 });
 await s.runtime.select('/media/long.mp3',{id:'long',queueIndex:0});
 await flush();
 const segBefore=s.runtime.activeSegment();
 segBefore.duration=SONG_SEC;
 segBefore.end=segBefore.start+SONG_SEC;
 segBefore.index={duration:SONG_SEC,validBytes:SONG_BYTES,checkpoints:[{time:0,offset:0},{time:148,offset:Math.floor(SONG_BYTES*(148/SONG_SEC))}]};
 s.runtime.seek(150);
 await flush();
 assert.equal(s.audio.src,'blob:nbc-1');
 const pos=s.runtime.getPosition();
 assert.ok(pos>=148&&pos<=152,`expected ~150s, got ${pos}`);
 assert.ok(s.runtime.getDuration()>=170);
});
