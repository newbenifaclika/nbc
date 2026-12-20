(()=>{'use strict';
const MSE_CHUNK_BYTES=256*1024;
const MSE_AHEAD_TARGET_SEC=55;
const MSE_AHEAD_REFILL_SEC=40;
const MSE_BEHIND_KEEP_SEC=10;
const MSE_BEHIND_TRIGGER_SEC=20;
const MPEG_BR_V1_L1=[0,32,64,96,128,160,192,224,256,288,320,352,384,416,448,0];
const MPEG_BR_V1_L2=[0,32,48,56,64,80,96,112,128,160,192,224,256,320,384,0];
const MPEG_BR_V1_L3=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320,0];
const MPEG_BR_V2_L1=[0,32,48,56,64,80,96,112,128,144,160,176,192,224,256,0];
const MPEG_BR_V2_L23=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160,0];
const MPEG_SR={3:[44100,48000,32000,0],2:[22050,24000,16000,0],0:[11025,12000,8000,0]};
function parseMpegFrame(bytes,i){
 if(i+4>bytes.length)return null;
 if(bytes[i]!==0xFF||(bytes[i+1]&0xE0)!==0xE0)return null;
 const ver=(bytes[i+1]>>3)&3;
 const layer=(bytes[i+1]>>1)&3;
 const brIdx=(bytes[i+2]>>4)&15;
 const srIdx=(bytes[i+2]>>2)&3;
 const pad=(bytes[i+2]>>1)&1;
 if(ver===1||layer===0||brIdx===0||brIdx===15||srIdx===3)return null;
 const sr=MPEG_SR[ver]?.[srIdx]||0;
 if(!sr)return null;
 const brTable=ver===3?(layer===3?MPEG_BR_V1_L1:(layer===2?MPEG_BR_V1_L2:MPEG_BR_V1_L3)):(layer===3?MPEG_BR_V2_L1:MPEG_BR_V2_L23);
 const br=brTable[brIdx];
 if(!br)return null;
 let size,samples;
 if(layer===3){samples=384;size=Math.floor((12*br*1000/sr+pad)*4)}
 else if(layer===2){samples=1152;size=Math.floor(144*br*1000/sr+pad)}
 else{samples=ver===3?1152:576;size=Math.floor((ver===3?144:72)*br*1000/sr+pad)}
 if(size<24||i+size>bytes.length)return null;
 return {size,duration:samples/sr};
}
function indexMp3(bytes){
 const checkpoints=[];
 let pos=0,validBytes=0,time=0,nextMark=0;
 const len=bytes.length;
 while(pos+4<=len){
  const f=parseMpegFrame(bytes,pos);
  if(!f){
   if(validBytes===0&&pos>8192)break;
   pos++;continue;
  }
  if(time>=nextMark){checkpoints.push({time,offset:pos});nextMark=time+2}
  validBytes+=f.size;
  time+=f.duration;
  pos+=f.size;
 }
 if(validBytes<len*0.5)return {duration:0,validBytes:0,checkpoints:[]};
 return {duration:time,validBytes,checkpoints};
}
function sliceFrameAligned(bytes,offset,targetBytes,isMpeg){
 const len=bytes.length;
 if(offset>=len)return {chunk:bytes.subarray(len,len),nextOffset:len};
 if(!isMpeg||len-offset<=targetBytes){
  const nextOffset=Math.min(len,offset+targetBytes);
  return {chunk:bytes.subarray(offset,nextOffset),nextOffset};
 }
 let pos=offset;
 while(pos<len&&pos-offset<targetBytes){
  const f=parseMpegFrame(bytes,pos);
  if(!f){pos=Math.min(len,offset+targetBytes);break}
  if(pos>offset&&pos-offset+f.size>targetBytes+65536)break;
  pos+=f.size;
 }
 if(pos<=offset)pos=Math.min(len,offset+targetBytes);
 return {chunk:bytes.subarray(offset,pos),nextOffset:pos};
}
function byteOffsetForTime(index,seconds,totalBytes){
 if(!index||!index.duration||seconds<=0)return {offset:0,time:0};
 const clamped=Math.max(0,Math.min(index.duration,seconds));
 const cps=index.checkpoints;
 if(cps&&cps.length){
  let chosen=cps[0];
  for(let i=0;i<cps.length;i++){
   if(cps[i].time<=clamped)chosen=cps[i];
   else break;
  }
  return {offset:Math.max(0,Math.min(totalBytes-1,chosen.offset)),time:chosen.time};
 }
 return {offset:Math.max(0,Math.min(totalBytes-1,Math.floor(totalBytes*(clamped/index.duration)))),time:clamped};
}
function stripMp3Metadata(arrayBuffer){
 const bytes=arrayBuffer instanceof Uint8Array?arrayBuffer:new Uint8Array(arrayBuffer);
 const len=bytes.length;
 if(len<16)return bytes;
 let start=0,end=len;
 // Strip one or more leading ID3v2 tags (e.g. embedded cover art).
 while(start+10<=end&&bytes[start]===0x49&&bytes[start+1]===0x44&&bytes[start+2]===0x33){
  const flags=bytes[start+5];
  const size=((bytes[start+6]&0x7f)<<21)|((bytes[start+7]&0x7f)<<14)|((bytes[start+8]&0x7f)<<7)|(bytes[start+9]&0x7f);
  const nextStart=start+10+size+((flags&0x10)?10:0);
  if(nextStart<=start||nextStart>=end)break;
  start=nextStart;
 }
 // Advance to the first valid MPEG audio frame sync word (up to 4096 bytes).
 const scanLimit=Math.min(end-4,start+4096);
 for(let i=start;i<=scanLimit;i++){
  if(bytes[i]===0xFF&&(bytes[i+1]&0xE0)===0xE0&&(bytes[i+1]&0x18)!==0x08&&(bytes[i+1]&0x06)!==0&&(bytes[i+2]&0xF0)!==0xF0&&(bytes[i+2]&0x0C)!==0x0C){
   start=i;break;
  }
 }
 // Strip trailing 128-byte ID3v1 tag if present.
 if(end-start>128&&bytes[end-128]===0x54&&bytes[end-127]===0x41&&bytes[end-126]===0x47){
  end-=128;
 }
 return end>start+256?bytes.subarray(start,end):bytes;
}
function isQuotaError(error){
 return error?.name==='QuotaExceededError'||error?.code===22;
}
function isAbortError(error){
 return error?.name==='AbortError';
}
class BackgroundAudio {
 constructor({
  audio,
  onState=()=>{},
  onEnded=()=>{},
  onMetadata=()=>{},
  onProblem=()=>{},
  onUnavailable=null,
  continuousStream=false,
  onSegmentChange=()=>{},
  getUpcoming=()=>[],
  onUpcomingError=()=>{},
  mediaSourceCtor=typeof MediaSource==='function'?MediaSource:null,
  fetchImpl=typeof fetch==='function'?(u,o)=>fetch(u,o):null,
  urlApi=typeof URL!=='undefined'?URL:null,
  abortControllerCtor=typeof AbortController==='function'?AbortController:null,
  createAudio=()=>new Audio(),
  isOnline=()=>navigator.onLine,
  setTimer=(fn,ms)=>setTimeout(fn,ms),
  clearTimer=id=>clearTimeout(id)
 }){
  Object.assign(this,{
   audio,onState,onEnded,onMetadata,onProblem,onUnavailable,
   continuousStream,onSegmentChange,getUpcoming,onUpcomingError,
   mediaSourceCtor,fetchImpl,urlApi,abortControllerCtor,
   createAudio,isOnline,setTimer,clearTimer
  });
  this.wanted=false;this.starting=false;this.buffering=false;this.recoveryNeeded=false;this.blocked=false;
  this.epoch=0;this.failedEpoch=0;this.retries=0;this.timer=null;this.stallTimer=null;this._kickTimer=null;this._kickSubTimer=null;this._internalPause=false;this.stallPos=0;
  this.url='';this.seekTo=null;this.warmer=null;this.warmUrl='';
  this.repeat=false;
  this._mseActive=false;this._mseDisabled=false;this._mse=null;this._sb=null;this._mseBlobUrl='';
  this._mseReadyPromise=null;this._mseGen=0;this._opChain=Promise.resolve();
  this._segments=[];this._activeIndex=-1;this._targetMeta=null;
  this._selectAbort=null;this._prefetchAbort=null;this._fillingAhead=false;this._pendingUpcoming=null;this._pendingInitialSeek=0;
  this._pumping=false;this._pumpAgain=false;this._prefetching=false;this._prefetchedNext=null;
  this._lastEvictAt=0;this._lastFillRetryAt=0;
  audio.preload='auto';
  audio.addEventListener('playing',()=>{
   if(!this.wanted){audio.pause?.();return}
   const pos=Number(audio.currentTime)||0;
   this.starting=false;this.buffering=false;this.recoveryNeeded=false;this.blocked=false;this.retries=0;
   if(pos>this.stallPos+0.02)this._cancelKick();
   this.stallPos=pos;
   if(this.timer!==null){this._clearTimer(this.timer);this.timer=null}
   this._cancelStall();
   this._notify();
  });
  audio.addEventListener('pause',()=>{
   if(!audio.paused)return;
   // Replacing a source or reaching its end is not a user request to stop the playlist.
   const nearEnd=Number.isFinite(audio.duration)&&audio.duration>0&&audio.currentTime>0&&audio.currentTime>=audio.duration-0.75;
   if(this.wanted&&(this.starting||this._internalPause||audio.ended||nearEnd))return;
   this.wanted=false;this.starting=false;this.buffering=false;this._cancelRetry();this.clearPrefetch();this._abortInFlight();this._notify();
  });
  audio.addEventListener('waiting',()=>{
   if(this._mseActive&&this.wanted)this._pumpBuffer(this._mseGen);
   if(this.wanted&&!audio.paused){this.buffering=true;this._notify()}
   if(!this.starting&&this.wanted&&!audio.paused&&!audio.ended&&!this.blocked&&!this.recoveryNeeded&&this.stallTimer===null&&this.timer===null&&this.isOnline())this._armStallWatch();
  });
  audio.addEventListener('canplay',()=>{
   this.buffering=false;this.stallPos=Number(audio.currentTime)||0;this._cancelStall();this._notify();
   if(this.wanted&&audio.paused&&!this.starting&&!this.blocked&&!audio.ended&&!this.recoveryNeeded){
    try{const p=this.audio.play();if(p&&typeof p.catch==='function')p.catch(()=>{})}catch{}
   }
  });
  audio.addEventListener('timeupdate',()=>{
   if(this._mseActive&&this._activeIndex>=0&&this._segments.length){
    this._handleMseTimeUpdate();
   }
   if(audio.paused||audio.ended)return;
   const pos=Number(audio.currentTime)||0,ready=Number(audio.readyState);
   if(this._kickTimer!==null&&pos>=this.stallPos+0.05)this._cancelKick();
   if(this.stallTimer===null){this.stallPos=pos;return}
   if(pos>=this.stallPos+0.05||(Number.isFinite(ready)&&ready>=3)){
    this.stallPos=pos;
    if(this.buffering){this.buffering=false;this._notify()}
    this._cancelStall();
   }
  });
  audio.addEventListener('stalled',()=>{
   if(this._mseActive&&this.wanted)this._pumpBuffer(this._mseGen);
   if(!this.wanted||this.blocked||audio.ended||this.recoveryNeeded||this.stallTimer!==null||this.timer!==null||!this.isOnline())return;
   this._armStallWatch();
  });
  audio.addEventListener('loadedmetadata',()=>{
   if(this._mseActive){
    const seg=this.activeSegment();
    if(seg&&(Number(audio.currentTime)||0)<seg.start){
     const startAt=seg.start+Math.min(0.02,Math.max(0,seg.duration-0.1));
     try{audio.currentTime=startAt}catch{}
     this.stallPos=startAt;
    }
   }else if(this.seekTo!==null){try{audio.currentTime=Math.max(0,Math.min(this.seekTo,Number.isFinite(audio.duration)?audio.duration:this.seekTo))}catch{}this.seekTo=null}
   this.onMetadata();
  });
  audio.addEventListener('ended',()=>{
   if(!this.wanted)return;
   if(this._mseActive){
    const seg=this.activeSegment();
    if(this.repeat&&seg){
     const startAt=seg.start+0.01;
     try{audio.currentTime=startAt}catch{}
     this.stallPos=startAt;
     try{const p=audio.play();if(p&&typeof p.catch==='function')p.catch(()=>{})}catch{}
     this.onMetadata();
     return;
    }
    if(this._activeIndex+1<this._segments.length){
     this._activeIndex++;
     const nextSeg=this._segments[this._activeIndex];
     this.url=nextSeg.url;this._targetMeta={id:nextSeg.id,queueIndex:nextSeg.queueIndex};
     const startAt=nextSeg.start+0.01;
     try{audio.currentTime=startAt}catch{}
     this.stallPos=startAt;
     this.starting=false;this.buffering=false;
     this.onSegmentChange(nextSeg);
     try{const p=audio.play();if(p&&typeof p.catch==='function')p.catch(()=>{})}catch{}
     this._evictOldSegments(this._mseGen);
     this._fillAhead(this._mseGen);
     return;
    }
    this.starting=true;this.onEnded();return;
   }
   if(audio.loop)return;
   this.starting=true;this.onEnded();
  });
  audio.addEventListener('error',()=>{
   if(!audio.error)return;
   if(this._mseActive){
    if(!this.wanted)return;
    this._fallbackToDirect(this.url,this.getPosition());
    return;
   }
   const currentSrc=audio.getAttribute?.('src');
   if(this.url&&currentSrc&&currentSrc!==this.url)return;
   this._fail(audio.error,this.epoch);
  });
 }
 _isMp3Url(url){return typeof url==='string'&&/\.mp3(\?|$)/i.test(url)}
 _canUseMse(url){
  return Boolean(
   this.continuousStream&&
   !this._mseDisabled&&
   this.mediaSourceCtor&&
   typeof this.mediaSourceCtor.isTypeSupported==='function'&&
   this.mediaSourceCtor.isTypeSupported('audio/mpeg')&&
   this.fetchImpl&&
   this.urlApi&&
   typeof this.urlApi.createObjectURL==='function'&&
   this._isMp3Url(url)
  );
 }
 isContinuous(){return Boolean(this._mseActive)}
 activeSegment(){return this._mseActive&&this._activeIndex>=0?(this._segments[this._activeIndex]||null):null}
 setPendingMeta(meta){this._targetMeta=meta||null}
 getDuration(){
  if(this._mseActive)return this.activeSegment()?.duration||0;
  const d=Number(this.audio.duration);
  return Number.isFinite(d)&&d>0?d:0;
 }
 getPosition(){
  if(this._mseActive){
   const seg=this.activeSegment();
   if(!seg)return 0;
   return Math.max(0,Math.min(seg.duration,(Number(this.audio.currentTime)||0)-seg.start));
  }
  const d=this.getDuration(),pos=Math.max(0,Number(this.audio.currentTime)||0);
  return d?Math.min(pos,d):pos;
 }
 getTiming(){return {position:this.getPosition(),duration:this.getDuration()}}
 seek(seconds,{fastSeek=false}={}){
  const raw=Number(seconds);
  if(!Number.isFinite(raw))return;
  if(this._mseActive){
   const seg=this.activeSegment();
   if(!seg)return;
   const rel=Math.max(0,Math.min(Math.max(0,seg.duration-0.05),raw));
   const absTarget=seg.start+rel;
   const b=this._sb?.buffered;
   const bufStart=b?.length?b.start(0):0;
   const bufEnd=b?.length?b.end(b.length-1):seg.end;
   if(b?.length&&(absTarget<bufStart-0.05||absTarget>bufEnd-0.1)){
    this._selectMse(seg.url,{id:seg.id,queueIndex:seg.queueIndex},rel,seg.bytes||null,{autoPlay:this.wanted});
    return;
   }
   const range=this._bufferedRangeContaining(this._sb,absTarget+0.05)||this._bufferedRangeContaining(this._sb,seg.start+0.05);
   const safeFloor=Math.max(seg.start,range?range.start:seg.start)+Math.min(0.02,Math.max(0,seg.duration-0.1));
   const maxCeil=Math.max(safeFloor,Math.min(seg.end,b?.length?bufEnd:seg.end)-0.05);
   const abs=Math.max(safeFloor,Math.min(maxCeil,absTarget));
   if(fastSeek&&typeof this.audio.fastSeek==='function')this.audio.fastSeek(abs);
   else this.audio.currentTime=abs;
   this.stallPos=abs;
   if(this.wanted&&this.audio.paused&&!this.starting&&!this.blocked&&!this.recoveryNeeded){
    try{const p=this.audio.play();if(p&&typeof p.catch==='function')p.catch(()=>{})}catch{}
   }
   return;
  }
  const d=this.getDuration(),target=d?Math.max(0,Math.min(d,raw)):Math.max(0,raw);
  if(fastSeek&&typeof this.audio.fastSeek==='function')this.audio.fastSeek(target);
  else this.audio.currentTime=target;
 }
 setRepeat(on){
  this.repeat=!!on;
  this.audio.loop=this._mseActive?false:this.repeat;
 }
 reset(){
  this._teardownMse();
  this.pause();
  this.url='';
  this._targetMeta=null;
 }
 _abortInFlight(){
  if(this._selectAbort){try{this._selectAbort.abort()}catch{}this._selectAbort=null}
  if(this._prefetchAbort){try{this._prefetchAbort.abort()}catch{}this._prefetchAbort=null}
 }
 _teardownMse(){
  this._mseGen++;
  this._cancelKick();
  this._abortInFlight();
  const blobUrl=this._mseBlobUrl;
  this._mseActive=false;
  this._segments=[];
  this._activeIndex=-1;
  this._fillingAhead=false;
  this._pendingUpcoming=null;
  this._pumping=false;
  this._pumpAgain=false;
  this._prefetching=false;
  this._prefetchedNext=null;
  this._lastEvictAt=0;
  this._lastFillRetryAt=0;
  this._mseReadyPromise=null;
  this._opChain=Promise.resolve();
  this._sb=null;
  this._mse=null;
  this._mseBlobUrl='';
  if(blobUrl&&this.urlApi?.revokeObjectURL){
   try{this.urlApi.revokeObjectURL(blobUrl)}catch{}
  }
 }
 _bufferedEnd(sb){
  const b=sb?.buffered;
  return b&&b.length?b.end(b.length-1):0;
 }
 _bufferedRangeContaining(sb,at){
  const b=sb?.buffered;
  if(!b||!b.length)return null;
  for(let i=b.length-1;i>=0;i--){
   const s=b.start(i),e=b.end(i);
   if(at>=s-0.25&&at<=e+0.25)return {start:s,end:e};
  }
  return null;
 }
 _isRangeBuffered(start,end){
  const b=this.audio?.buffered||this._sb?.buffered;
  if(!b||!b.length)return true;
  const minEnd=Math.min(end-0.1,start+0.5);
  for(let i=0;i<b.length;i++){
   if(b.start(i)<=start+0.25&&b.end(i)>=minEnd)return true;
  }
  return false;
 }
 _waitUpdateEnd(sb){
  return new Promise((resolve,reject)=>{
   if(!sb||!sb.updating){resolve();return}
   const onDone=()=>{cleanup();resolve()};
   const onErr=e=>{cleanup();reject(e||new Error('SourceBuffer error'))};
   const onAbort=()=>{cleanup();const err=new Error('SourceBuffer aborted');err.name='AbortError';reject(err)};
   const cleanup=()=>{
    sb.removeEventListener?.('updateend',onDone);
    sb.removeEventListener?.('error',onErr);
    sb.removeEventListener?.('abort',onAbort);
   };
   sb.addEventListener('updateend',onDone,{once:true});
   sb.addEventListener('error',onErr,{once:true});
   sb.addEventListener('abort',onAbort,{once:true});
  });
 }
 _enqueueOp(gen,fn){
  const run=async()=>{
   if(gen!==this._mseGen||!this._mseActive||this._mse?.readyState!=='open'||!this._sb)return null;
   const sb=this._sb,ms=this._mse;
   if(sb.updating)await this._waitUpdateEnd(sb);
   if(gen!==this._mseGen||!this._mseActive||ms.readyState!=='open'||sb!==this._sb)return null;
   const result=await fn(sb,ms);
   if(sb.updating)await this._waitUpdateEnd(sb);
   return result;
  };
  const next=this._opChain.then(run,run);
  this._opChain=next.then(()=>{},()=>{});
  return next;
 }
 _openMseSession(gen){
  const ms=new this.mediaSourceCtor();
  const blobUrl=this.urlApi.createObjectURL(ms);
  this._mse=ms;
  this._mseBlobUrl=blobUrl;
  this._mseActive=true;
  this._segments=[];
  this._activeIndex=-1;
  this._sb=null;
  this._opChain=Promise.resolve();
  this.audio.loop=false;
  this.audio.src=blobUrl;
  this._mseReadyPromise=new Promise((resolve,reject)=>{
   const setup=()=>{
    if(gen!==this._mseGen||!this._mseActive||ms!==this._mse){resolve(false);return}
    try{
     const sb=ms.addSourceBuffer('audio/mpeg');
     sb.mode='sequence';
     this._sb=sb;
     resolve(true);
    }catch(err){reject(err)}
   };
   if(ms.readyState==='open'){setup();return}
   const onOpen=()=>{cleanup();setup()};
   const onErr=e=>{cleanup();reject(e||new Error('MediaSource error'))};
   const cleanup=()=>{
    ms.removeEventListener?.('sourceopen',onOpen);
    ms.removeEventListener?.('error',onErr);
   };
   ms.addEventListener('sourceopen',onOpen,{once:true});
   ms.addEventListener('error',onErr,{once:true});
  });
 }
 async _fetchMp3Bytes(url,signal){
  const res=await this.fetchImpl(url,signal?{signal}:undefined);
  if(!res?.ok){
   const err=new Error(`HTTP ${res?.status||0}`);
   err.status=res?.status||0;
   throw err;
  }
  const buf=await res.arrayBuffer();
  return stripMp3Metadata(buf);
 }
 _estimatedBufferedBytes(){
  const b=this._sb?.buffered;
  if(!b||!b.length||!this._segments.length)return 0;
  const bufStart=b.start(0);
  let total=0;
  for(const seg of this._segments){
   const dur=seg.duration||0,segBytes=seg.bytes||0;
   if(dur<=0||segBytes<=0||seg.end<=bufStart)continue;
   const overlap=seg.end-Math.max(seg.start,bufStart);
   if(overlap>0)total+=segBytes*Math.min(1,overlap/dur);
  }
  return total;
 }
 async _evictBeforeUnsafe(sb,cutEnd){
  const bufStart=sb?.buffered&&sb.buffered.length?sb.buffered.start(0):0;
  if(cutEnd<=bufStart+0.5)return 0;
  const bEnd=this._bufferedEnd(sb);
  if(bEnd<=0)return 0;
  const removeEnd=Math.min(cutEnd,bEnd);
  if(removeEnd<=bufStart+0.1)return 0;
  sb.remove(0,removeEnd);
  if(sb.updating)await this._waitUpdateEnd(sb);
  let removed=0;
  while(this._segments.length>0&&this._activeIndex>0&&this._segments[0].end<=removeEnd+0.15){
   const old=this._segments.shift();
   if(old)old.bytes=null;
   this._activeIndex=Math.max(0,this._activeIndex-1);
   removed++;
  }
  return removed;
 }
 _evictPlayedAudio(gen,keepBehindSec=MSE_BEHIND_KEEP_SEC){
  return this._enqueueOp(gen,async sb=>{
   if(gen!==this._mseGen||!this._mseActive)return 0;
   const cur=Number(this.audio.currentTime)||0;
   const bufStart=sb?.buffered&&sb.buffered.length?sb.buffered.start(0):0;
   const cutEnd=Math.max(0,cur-keepBehindSec);
   if(cutEnd<=bufStart+2)return 0;
   return this._evictBeforeUnsafe(sb,cutEnd);
  }).catch(()=>0);
 }
 async _appendSingleChunk(sb,chunk){
  try{
   sb.appendBuffer(chunk);
   if(sb.updating)await this._waitUpdateEnd(sb);
   return true;
  }catch(err){
   if(!isQuotaError(err))throw err;
   const cur=Number(this.audio.currentTime)||0;
   await this._evictBeforeUnsafe(sb,Math.max(0,cur-3));
   try{
    sb.appendBuffer(chunk);
    if(sb.updating)await this._waitUpdateEnd(sb);
    return true;
   }catch(retryErr){
    if(!isQuotaError(retryErr))throw retryErr;
    await this._evictBeforeUnsafe(sb,Math.max(0,cur-1));
    sb.appendBuffer(chunk);
    if(sb.updating)await this._waitUpdateEnd(sb);
    return true;
   }
  }
 }
 async _appendInitialChunks(sb,bytes,index,startByteOffset,initialTsOffset){
  const isMpeg=Boolean(index&&index.validBytes>0);
  if(initialTsOffset!==null){
   try{sb.timestampOffset=initialTsOffset}catch{}
  }
  const baseStart=initialTsOffset!==null?initialTsOffset:this._bufferedEnd(sb);
  let byteOffset=startByteOffset;
  const totalLen=bytes.byteLength;
  let first=true;
  while(byteOffset<totalLen){
   const {chunk,nextOffset}=sliceFrameAligned(bytes,byteOffset,MSE_CHUNK_BYTES,isMpeg);
   await this._appendSingleChunk(sb,chunk);
   byteOffset=nextOffset;
   if(first){first=false}
   if(this._bufferedEnd(sb)-baseStart>=MSE_AHEAD_TARGET_SEC)break;
  }
  const complete=byteOffset>=totalLen;
  let actualStart=Math.max(0,baseStart);
  let afterEnd;
  if(initialTsOffset===0&&sb.buffered&&sb.buffered.length>0){
   actualStart=sb.buffered.start(0);
   afterEnd=sb.buffered.end(sb.buffered.length-1);
  }else{
   const range=this._bufferedRangeContaining(sb,baseStart+0.05);
   afterEnd=range?range.end:this._bufferedEnd(sb);
   if(range)actualStart=Math.max(baseStart,range.start);
  }
  const actualEnd=Math.max(actualStart+0.1,afterEnd);
  return {actualStart,actualEnd,byteOffset,complete,bufferedDuration:Math.max(0.1,actualEnd-actualStart)};
 }
 _fallbackToDirect(url,position=0){
  const targetUrl=url||this.url;
  const wasWanted=this.wanted;
  this._teardownMse();
  this.audio.loop=this.repeat;
  if(targetUrl)this.url=targetUrl;
  if(!wasWanted||!this.url)return Promise.resolve(false);
  return this._start(true,position);
 }
 _findBufferedSegment(url,meta){
  if(!this._segments.length)return -1;
  const matches=seg=>meta?.id?(seg.id===meta.id&&seg.url===url):(seg.url===url);
  const preferred=[this._activeIndex+1,this._activeIndex-1];
  for(const idx of preferred){
   if(idx>=0&&idx<this._segments.length&&matches(this._segments[idx])&&this._isRangeBuffered(this._segments[idx].start,this._segments[idx].end))return idx;
  }
  if(Number.isInteger(meta?.queueIndex)){
   const byQueue=this._segments.findIndex(seg=>matches(seg)&&seg.queueIndex===meta.queueIndex&&this._isRangeBuffered(seg.start,seg.end));
   if(byQueue>=0)return byQueue;
  }
  return this._segments.findIndex(seg=>matches(seg)&&this._isRangeBuffered(seg.start,seg.end));
 }
 _handleMseTimeUpdate(){
  const cur=Number(this.audio.currentTime)||0;
  const activeSeg=this._segments[this._activeIndex];
  if(!activeSeg)return;
  if(this.repeat){
   if(activeSeg.complete&&cur>=activeSeg.end-0.2){
    this.seek(0);
    this.onMetadata();
   }else if(!activeSeg.complete&&this.wanted){
    const bufEnd=this._sb?this._bufferedEnd(this._sb):activeSeg.end;
    if(bufEnd-cur<MSE_AHEAD_REFILL_SEC)this._pumpBuffer(this._mseGen);
   }
   return;
  }
  if(this._activeIndex+1<this._segments.length){
   let nextIdx=this._activeIndex;
   while(nextIdx+1<this._segments.length&&(cur>=this._segments[nextIdx+1].start-0.05||cur>=this._segments[nextIdx].end-0.08)){
    nextIdx++;
   }
   if(nextIdx>this._activeIndex){
    for(let i=this._activeIndex;i<nextIdx;i++){
     if(this._segments[i]?.complete)this._segments[i].bytes=null;
    }
    this._activeIndex=nextIdx;
    const nextSeg=this._segments[nextIdx];
    this.url=nextSeg.url;
    this._targetMeta={id:nextSeg.id,queueIndex:nextSeg.queueIndex};
    this.starting=false;
    this.buffering=false;
    this.onSegmentChange(nextSeg);
    this._prefetchNextTrack(this._mseGen);
    this._pumpBuffer(this._mseGen);
   }
  }
  const b=this._sb?.buffered;
  const bufStart=b?.length?b.start(0):0;
  const bufEnd=b?.length?b.end(b.length-1):activeSeg.end;
  if(cur-bufStart>MSE_BEHIND_TRIGGER_SEC||(this.wanted&&bufEnd-cur<MSE_AHEAD_REFILL_SEC)){
   this._pumpBuffer(this._mseGen);
  }
 }
 _evictOldSegments(gen){
  this._evictPlayedAudio(gen,MSE_BEHIND_KEEP_SEC);
 }
 syncQueue(upcomingList){
  if(!this._mseActive||!this._segments.length||this._activeIndex<0)return;
  const upcoming=Array.isArray(upcomingList)?upcomingList.slice(0,2).filter(item=>item&&this._isMp3Url(item.url)):[];
  if(this.repeat)return;
  const future=this._segments.slice(this._activeIndex+1);
  let mismatch=0;
  while(mismatch<future.length&&mismatch<upcoming.length){
   const a=future[mismatch],b=upcoming[mismatch];
   if(a.id!==b.id||a.url!==b.url||a.queueIndex!==b.queueIndex)break;
   mismatch++;
  }
  const gen=this._mseGen;
  if(mismatch<future.length){
   if(this._prefetchAbort){try{this._prefetchAbort.abort()}catch{}this._prefetchAbort=null}
   for(let i=this._activeIndex+1+mismatch;i<this._segments.length;i++){
    if(this._segments[i])this._segments[i].bytes=null;
   }
   this._segments.length=this._activeIndex+1+mismatch;
   this._prefetchedNext=null;
   const lastKept=this._segments[this._segments.length-1];
   const cutStart=lastKept?lastKept.end:0;
   this._enqueueOp(gen,async sb=>{
    if(gen!==this._mseGen||!this._mseActive)return;
    const removeFrom=Math.max(cutStart,(Number(this.audio.currentTime)||0)+0.35);
    const bEnd=this._bufferedEnd(sb);
    if(bEnd>removeFrom+0.05){
     sb.remove(removeFrom,Infinity);
     if(sb.updating)await this._waitUpdateEnd(sb);
     try{sb.timestampOffset=this._bufferedEnd(sb)}catch{}
    }
   }).catch(()=>{});
  }else if(this._prefetchedNext){
   const expectedNext=upcoming[future.length];
   if(!expectedNext||expectedNext.id!==this._prefetchedNext.id||expectedNext.url!==this._prefetchedNext.url||expectedNext.queueIndex!==this._prefetchedNext.queueIndex){
    this._prefetchedNext=null;
   }
  }
  this._fillAhead(gen,upcoming);
 }
 async _prefetchNextTrack(gen,explicitUpcoming=null){
  if(gen!==this._mseGen||!this._mseActive||!this.wanted||this.repeat||!this.isOnline()||this._activeIndex<0)return;
  if(this._prefetching)return;
  const slot=this._segments.length-1-this._activeIndex;
  if(slot>=2)return;
  const upcoming=Array.isArray(explicitUpcoming)?explicitUpcoming:(this.getUpcoming?.(2)||[]);
  const item=upcoming[slot];
  if(!item||!this._isMp3Url(item.url))return;
  if(this._prefetchedNext&&this._prefetchedNext.id===item.id&&this._prefetchedNext.url===item.url&&this._prefetchedNext.queueIndex===item.queueIndex)return;
  this._prefetching=true;
  const ctrl=this.abortControllerCtor?new this.abortControllerCtor():null;
  this._prefetchAbort=ctrl;
  try{
   const bytes=await this._fetchMp3Bytes(item.url,ctrl?.signal);
   if(this._prefetchAbort===ctrl)this._prefetchAbort=null;
   if(gen!==this._mseGen||!this._mseActive||!this.wanted||this.repeat)return;
   const index=indexMp3(bytes);
   this._prefetchedNext={id:item.id,url:item.url,queueIndex:item.queueIndex??null,bytes,index};
   const b=this._sb?.buffered;
   const bufEnd=b?.length?b.end(b.length-1):0;
   const cur=Number(this.audio.currentTime)||0;
   if(bufEnd-cur<MSE_AHEAD_TARGET_SEC)this._pumpBuffer(gen);
  }catch(err){
   if(this._prefetchAbort===ctrl)this._prefetchAbort=null;
   if(!isAbortError(err)&&(err?.status===404||err?.status===410)){
    this.onUpcomingError?.(item,err);
   }
  }finally{
   this._prefetching=false;
  }
 }
 async _pumpBuffer(gen,explicitUpcoming=null){
  if(gen!==this._mseGen||!this._mseActive||!this.wanted||this._activeIndex<0)return;
  if(this._pumping){
   this._pumpAgain=true;
   return;
  }
  this._pumping=true;
  let list=Array.isArray(explicitUpcoming)?explicitUpcoming:null;
  const skippedIds=new Set();
  try{
   while(gen===this._mseGen&&this._mseActive&&this.wanted&&this._activeIndex>=0){
    const cur=Number(this.audio.currentTime)||0;
    const b0=this._sb?.buffered;
    const bufStart=b0?.length?b0.start(0):0;
    if(cur-bufStart>MSE_BEHIND_TRIGGER_SEC){
     await this._enqueueOp(gen,async sb=>{
      if(gen!==this._mseGen||!this._mseActive)return;
      const c=Number(this.audio.currentTime)||0;
      await this._evictBeforeUnsafe(sb,Math.max(0,c-MSE_BEHIND_KEEP_SEC));
     }).catch(()=>{});
     if(gen!==this._mseGen||!this._mseActive||!this.wanted)break;
    }
    const bufEnd=this._sb?this._bufferedEnd(this._sb):0;
    if(bufEnd-cur>=MSE_AHEAD_TARGET_SEC)break;
    const tail=this._segments[this._segments.length-1];
    if(!tail)break;
    if(!tail.complete&&tail.bytes&&tail.byteOffset<tail.bytes.byteLength){
     const isMpeg=Boolean(tail.index&&tail.index.validBytes>0);
     const {chunk,nextOffset}=sliceFrameAligned(tail.bytes,tail.byteOffset,MSE_CHUNK_BYTES,isMpeg);
     const prevOffset=tail.byteOffset;
     let newEnd;
     try{
      newEnd=await this._enqueueOp(gen,async sb=>{
       if(gen!==this._mseGen||!this._mseActive)return null;
       await this._appendSingleChunk(sb,chunk);
       return this._bufferedEnd(sb);
      });
     }catch{
      break;
     }
     if(newEnd===null||gen!==this._mseGen||!this._mseActive)break;
     tail.byteOffset=nextOffset;
     if(prevOffset===0&&this._segments.length>1){
      const r=this._bufferedRangeContaining(this._sb,tail.start+0.05);
      if(r&&r.start>tail.start)tail.start=r.start;
     }
     if(tail.byteOffset>=tail.bytes.byteLength){
      tail.complete=true;
      tail.end=Math.max(tail.start+0.1,newEnd);
      const prevDur=tail.duration;
      tail.duration=Math.max(0.1,tail.end-tail.start);
      if(tail!==this.activeSegment())tail.bytes=null;
      else if(Math.abs(tail.duration-prevDur)>0.5)this.onMetadata();
     }else if(newEnd>tail.end){
      tail.end=newEnd;
      tail.duration=Math.max(tail.duration,tail.end-tail.start);
     }
     if(this.wanted&&!this.audio.ended&&this.audio.paused&&!this.starting&&!this.blocked&&!this.recoveryNeeded){
      try{const p=this.audio.play();if(p&&typeof p.catch==='function')p.catch(()=>{})}catch{}
     }
     continue;
    }
    if(!tail.complete){tail.complete=true;if(tail!==this.activeSegment())tail.bytes=null}
    if(this.repeat)break;
    const slot=this._segments.length-1-this._activeIndex;
    if(slot>=2)break;
    const upcoming=list||(this.getUpcoming?.(2)||[]);
    const item=upcoming[slot];
    if(!item||!this._isMp3Url(item.url)||skippedIds.has(item.id))break;
    let bytes=null,index=null;
    if(this._prefetchedNext&&this._prefetchedNext.id===item.id&&this._prefetchedNext.url===item.url&&this._prefetchedNext.queueIndex===item.queueIndex){
     bytes=this._prefetchedNext.bytes;
     index=this._prefetchedNext.index;
     this._prefetchedNext=null;
    }else{
     if(!this.isOnline())break;
     const ctrl=this.abortControllerCtor?new this.abortControllerCtor():null;
     this._prefetchAbort=ctrl;
     try{
      bytes=await this._fetchMp3Bytes(item.url,ctrl?.signal);
      if(this._prefetchAbort===ctrl)this._prefetchAbort=null;
      if(gen!==this._mseGen||!this._mseActive||!this.wanted||this.repeat)break;
      index=indexMp3(bytes);
     }catch(err){
      if(this._prefetchAbort===ctrl)this._prefetchAbort=null;
      if(isAbortError(err)||gen!==this._mseGen||!this._mseActive)break;
      if(err?.status===404||err?.status===410){
       skippedIds.add(item.id);
       this.onUpcomingError?.(item,err);
       list=null;
       continue;
      }
      break;
     }
    }
    if(!bytes||gen!==this._mseGen||!this._mseActive||!this.wanted||this.repeat)break;
    const startAt=tail.end;
    const estDur=index&&index.duration>0?index.duration:10;
    this._segments.push({id:item.id,url:item.url,queueIndex:item.queueIndex??null,start:startAt,end:startAt+estDur,duration:estDur,bytes,byteOffset:0,index,complete:false});
    this._prefetchNextTrack(gen,list);
   }
  }finally{
   this._pumping=false;
   if(this._pumpAgain&&gen===this._mseGen&&this._mseActive&&this.wanted){
    this._pumpAgain=false;
    this._pumpBuffer(gen);
   }else{
    this._pumpAgain=false;
   }
  }
 }
 _fillAhead(gen,explicitUpcoming=null){
  this._prefetchNextTrack(gen,explicitUpcoming);
  return this._pumpBuffer(gen,explicitUpcoming);
 }
 _setTimer(fn,ms){const st=this.setTimer;return st(fn,ms)}
 _clearTimer(id){const ct=this.clearTimer;return ct(id)}
 _waitCanPlay(gen,maxMs=120){
  const audio=this.audio;
  if(!Number.isFinite(Number(audio.readyState))||audio.readyState>=2)return Promise.resolve();
  return new Promise(resolve=>{
   let done=false,tid=null;
   const finish=()=>{
    if(done)return;done=true;
    if(tid!==null){this._clearTimer(tid);tid=null}
    audio.removeEventListener?.('canplay',finish);
    audio.removeEventListener?.('loadeddata',finish);
    resolve();
   };
   audio.addEventListener?.('canplay',finish,{once:true});
   audio.addEventListener?.('loadeddata',finish,{once:true});
   tid=this._setTimer(finish,maxMs);
  });
 }
 _armFirstPlayRecovery(gen,epoch,seg,startPos,attempt=0){
  this._cancelKick();
  const delay=attempt===0?350:900;
  this._kickTimer=this._setTimer(()=>{
   this._kickTimer=null;
   if(gen!==this._mseGen||epoch!==this.epoch||!this.wanted||this.audio.ended)return;
   const cur=Number(this.audio.currentTime)||0;
   if(!this.audio.paused&&cur>startPos+0.02&&!this.starting&&!this.buffering)return;
   // Auto-perform the Pause -> short gap -> Resume double-tap that unsticks fresh MSE playback in Chrome.
   this._internalPause=true;
   try{this.audio.pause?.()}catch{}
   const gap=attempt===0?60:120;
   this._kickSubTimer=this._setTimer(()=>{
    this._kickSubTimer=null;
    this._internalPause=false;
    if(gen!==this._mseGen||epoch!==this.epoch||!this.wanted||this.audio.ended)return;
    const bStart=this._sb?.buffered?.length?this._sb.buffered.start(0):seg.start;
    if((Number(this.audio.currentTime)||0)<bStart+0.01){
     const safePos=Math.min(Math.max(seg.start,seg.end-0.1),bStart+0.05);
     try{this.audio.currentTime=safePos}catch{}
     this.stallPos=safePos;
    }
    this._fillAhead(gen);
    this._start(false);
    if(attempt===0){
     this._armFirstPlayRecovery(gen,this.epoch,seg,Number(this.audio.currentTime)||0,1);
    }
   },gap);
  },delay);
 }
 _selectMse(url,meta,initialSeek=0,reusedBytes=null,{autoPlay=true}={}){
  const epoch=++this.epoch;
  this._cancelRetry();
  this.clearPrefetch();
  this.wanted=Boolean(autoPlay);
  this.blocked=false;
  this.recoveryNeeded=false;
  // Fast path: requested track position is already buffered in the active MediaSource.
  if(!reusedBytes&&this._mseActive&&this._mse?.readyState==='open'&&this._segments.length){
   const hitIdx=this._findBufferedSegment(url,meta);
   if(hitIdx>=0){
    const seg=this._segments[hitIdx];
    const wantRel=Math.max(0,Math.min(initialSeek,Math.max(0,seg.duration-0.1)));
    const wantAbs=seg.start+wantRel;
    const b=this._sb?.buffered;
    const posBuffered=!b?.length||(wantAbs>=b.start(0)-0.05&&wantAbs<=b.end(b.length-1)-0.1);
    if(posBuffered){
     if(meta?.queueIndex!==undefined&&meta?.queueIndex!==null)seg.queueIndex=meta.queueIndex;
     this._activeIndex=hitIdx;
     this.starting=false;
     this.buffering=false;
     const targetTime=seg.start+Math.max(0.01,wantRel);
     try{this.audio.currentTime=targetTime}catch{}
     this.stallPos=targetTime;
     let pending;
     try{pending=(autoPlay&&this.audio.paused)?this.audio.play():Promise.resolve()}catch(err){this._fail(err,epoch);return Promise.resolve(false)}
     this._notify();
     this.onMetadata();
     this._evictOldSegments(this._mseGen);
     this._fillAhead(this._mseGen);
     return Promise.resolve(pending).then(()=>epoch===this.epoch&&(!autoPlay||this.wanted),error=>{this._fail(error,epoch);return false});
    }
   }
  }
  this.starting=true;
  this.buffering=true;
  // Case 1: open a fresh continuous MediaSource session and defer play() until the first append completes.
  if(!this._mseActive||this._mse?.readyState!=='open'){
   this._teardownMse();
   const ctrl=this.abortControllerCtor?new this.abortControllerCtor():null;
   this._selectAbort=ctrl;
   const gen=++this._mseGen;
   try{
    this._openMseSession(gen);
   }catch{
    this._selectAbort=null;
    return this._fallbackToDirect(url,initialSeek);
   }
   this._notify();
   return (async()=>{
    try{
     const [,bytes]=await Promise.all([this._mseReadyPromise,this._fetchMp3Bytes(url,ctrl?.signal)]);
     if(this._selectAbort===ctrl)this._selectAbort=null;
     if(gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
     const index=indexMp3(bytes);
     const seekPos=initialSeek>0?byteOffsetForTime(index,initialSeek,bytes.byteLength):{offset:0,time:0};
     const startByteOffset=seekPos.offset;
     const res=await this._enqueueOp(gen,sb=>this._appendInitialChunks(sb,bytes,index,startByteOffset,0));
     if(!res||gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
     const segStart=res.actualStart-(startByteOffset>0?seekPos.time:0);
     const estDur=res.complete?res.bufferedDuration:(index.duration>0?index.duration:res.bufferedDuration);
     const segEnd=res.complete?res.actualEnd:segStart+estDur;
     const seg={id:meta?.id||url,url,queueIndex:meta?.queueIndex??null,start:segStart,end:segEnd,duration:Math.max(0.1,segEnd-segStart),bytes,byteOffset:res.byteOffset,index,complete:res.complete};
     this._segments=[seg];
     this._activeIndex=0;
     await this._waitCanPlay(gen,120);
     if(gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
     const bufStart=this._sb?.buffered?.length?this._sb.buffered.start(0):res.actualStart;
     const safeStart=Math.max(bufStart,res.actualStart);
     let targetTime=Number(this.audio.currentTime)||0;
     if(initialSeek>0||safeStart>0.005){
      const seekOffset=startByteOffset>0?0.02:(initialSeek>0?Math.min(initialSeek,Math.max(0.02,res.bufferedDuration-0.1)):Math.min(0.02,Math.max(0,res.bufferedDuration-0.1)));
      targetTime=safeStart+seekOffset;
      try{this.audio.currentTime=targetTime}catch{}
     }
     this.stallPos=targetTime;
     this._fillAhead(gen);
     this._armFirstPlayRecovery(gen,epoch,seg,targetTime,0);
     let playPromise;
     try{
      playPromise=this.audio.play();
      await playPromise;
     }catch(playErr){
      if(this._internalPause||gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
      if(playErr?.name==='NotAllowedError'||isAbortError(playErr)){this._fail(playErr,epoch);return false}
      return this._fallbackToDirect(url,initialSeek);
     }
     if(gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
     this.starting=false;
     this.buffering=false;
     this._notify();
     this.onMetadata();
     return true;
    }catch(err){
     if(this._selectAbort===ctrl)this._selectAbort=null;
     if(isAbortError(err)||gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
     if((err?.status===404||err?.status===410)&&this.onUnavailable){
      this._teardownMse();
      if(this.failedEpoch===epoch)return false;
      this.failedEpoch=epoch;
      this.starting=true;this.buffering=false;this.recoveryNeeded=false;this._notify();
      this.onUnavailable(err);
      return false;
     }
     return this._fallbackToDirect(url,initialSeek);
    }
   })();
  }
  // Case 2: active open MSE session; jump to unbuffered track without swapping audio.src.
  this._abortInFlight();
  const ctrl=this.abortControllerCtor?new this.abortControllerCtor():null;
  this._selectAbort=ctrl;
  const gen=this._mseGen;
  this._notify();
  return (async()=>{
   try{
    const bytes=reusedBytes&&reusedBytes.byteLength?reusedBytes:await this._fetchMp3Bytes(url,ctrl?.signal);
    if(this._selectAbort===ctrl)this._selectAbort=null;
    if(gen!==this._mseGen||epoch!==this.epoch||(autoPlay&&!this.wanted))return false;
    const index=indexMp3(bytes);
    const seekPos=initialSeek>0?byteOffsetForTime(index,initialSeek,bytes.byteLength):{offset:0,time:0};
    const startByteOffset=seekPos.offset;
    const res=await this._enqueueOp(gen,async sb=>{
     const cur=Number(this.audio.currentTime)||0;
     const bufEnd=this._bufferedEnd(sb);
     const activeEnd=this.activeSegment()?.end||0;
     const cutAt=Math.max(cur+0.5,activeEnd);
     if(bufEnd>cutAt+0.1){
      sb.remove(cutAt,Infinity);
      if(sb.updating)await this._waitUpdateEnd(sb);
     }
     const appendAt=Math.max(this._bufferedEnd(sb),cur+1.0);
     return this._appendInitialChunks(sb,bytes,index,startByteOffset,appendAt);
    });
    if(!res||gen!==this._mseGen||epoch!==this.epoch||(autoPlay&&!this.wanted))return false;
    const segStart=res.actualStart-(startByteOffset>0?seekPos.time:0);
    const estDur=res.complete?res.bufferedDuration:(index.duration>0?index.duration:res.bufferedDuration);
    const segEnd=res.complete?res.actualEnd:segStart+estDur;
    const newSeg={id:meta?.id||url,url,queueIndex:meta?.queueIndex??null,start:segStart,end:segEnd,duration:Math.max(0.1,segEnd-segStart),bytes,byteOffset:res.byteOffset,index,complete:res.complete};
    this._segments=[newSeg];
    this._activeIndex=0;
    const desiredOff=startByteOffset>0?Math.max(0.02,initialSeek-seekPos.time):Math.max(0.01,initialSeek);
    const targetTime=res.actualStart+Math.min(desiredOff,Math.max(0.02,res.bufferedDuration-0.1));
    try{this.audio.currentTime=targetTime}catch{}
    this.stallPos=targetTime;
    if(autoPlay&&this.audio.paused){
     try{await this.audio.play()}catch(err){this._fail(err,epoch);return false}
    }
    this.starting=false;
    this.buffering=false;
    this._notify();
    this.onMetadata();
    // Evict pre-jump audio in the background to keep mobile memory lean.
    const oldEnd=Math.max(0,res.actualStart-0.5);
    if(oldEnd>0.2){
     this._enqueueOp(gen,async sb=>{
      if(gen!==this._mseGen||!this._mseActive)return;
      if((Number(this.audio.currentTime)||0)>oldEnd+0.1){
       sb.remove(0,oldEnd);
       if(sb.updating)await this._waitUpdateEnd(sb);
      }
     }).catch(()=>{});
    }
    if(autoPlay)this._fillAhead(gen);
    return epoch===this.epoch&&(!autoPlay||this.wanted);
   }catch(err){
    if(this._selectAbort===ctrl)this._selectAbort=null;
    if(isAbortError(err)||gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
    if((err?.status===404||err?.status===410)&&this.onUnavailable){
     if(this.failedEpoch===epoch)return false;
     this.failedEpoch=epoch;
     this.starting=true;this.buffering=false;this.recoveryNeeded=false;this._notify();
     this.onUnavailable(err);
     return false;
    }
    return this._fallbackToDirect(url,initialSeek);
   }
  })();
 }
 _notify(){this.onState({wanted:this.wanted,starting:this.starting,buffering:this.buffering,blocked:this.blocked,recoveryNeeded:this.recoveryNeeded})}
 _position(){return this.seekTo??(Number(this.audio.currentTime)||0)}
 _cancelStall(){if(this.stallTimer!==null){this._clearTimer(this.stallTimer);this.stallTimer=null}}
 _stallRecover(epoch){
  if(this._mseActive){
   const seg=this.activeSegment(),cur=Number(this.audio.currentTime)||0;
   const bufEnd=this._sb?this._bufferedEnd(this._sb):(seg?.end||0);
   if(seg&&cur>=bufEnd-2.0){
    this._evictPlayedAudio(this._mseGen,3);
    this._pumpBuffer(this._mseGen);
    try{const p=this.audio.play();if(p&&typeof p.catch==='function')p.catch(()=>{})}catch{}
    return;
   }
   this._fallbackToDirect(this.url,this.getPosition());
   return;
  }
  this._start(true,this._position());
 }
 _armStallWatch(){
  if(!this.wanted||this.blocked||this.audio.ended||this.recoveryNeeded||this.stallTimer!==null||this.timer!==null||!this.isOnline())return;
  const audio=this.audio,epoch=this.epoch;
  this.stallPos=Number(audio.currentTime)||0;
  const ready=Number(audio.readyState);
  if(!Number.isFinite(ready)||ready<3){this.buffering=true;this._notify()}
  this.stallTimer=this._setTimer(()=>{
   this.stallTimer=null;
   if(epoch!==this.epoch||!this.wanted||this.blocked||audio.ended)return;
   const currentReady=Number(audio.readyState),pos=Number(audio.currentTime)||0;
   if(audio.ended||pos>=this.stallPos+0.05||(Number.isFinite(currentReady)&&currentReady>=3&&!audio.paused)){
    if(this.buffering){this.buffering=false;this._notify()}
    return;
   }
   if(audio.paused&&!audio.error&&audio.networkState!==3){
    let pending;
    try{pending=this.audio.play()}catch(error){this._fail(error,epoch);return}
    this.stallTimer=this._setTimer(()=>{
     this.stallTimer=null;
     if(epoch!==this.epoch||!this.wanted||this.blocked||audio.ended)return;
     const r=Number(audio.readyState),cur=Number(audio.currentTime)||0;
     if(audio.ended||cur>=this.stallPos+0.05||(Number.isFinite(r)&&r>=3&&!audio.paused)){
      if(this.buffering){this.buffering=false;this._notify()}
      return;
     }
     if(audio.error){this._fail(audio.error,epoch);return}
     if(cur<this.stallPos+0.05&&(audio.paused||!Number.isFinite(r)||r<3))this._stallRecover(epoch);
    },2500);
    if(pending&&typeof pending.then==='function')pending.then(null,error=>{
     if(epoch!==this.epoch||!this.wanted)return;
     this._cancelStall();
     if(error?.name==='NotAllowedError'||error?.name==='AbortError')this._fail(error,epoch);
     else this._stallRecover(epoch);
    });
    return;
   }
   if(audio.error){this._fail(audio.error,epoch);return}
   if(pos<this.stallPos+0.05&&(audio.paused||!Number.isFinite(currentReady)||currentReady<3))this._stallRecover(epoch);
  },8000);
 }
 _cancelKick(){
  if(this._kickTimer!==null){this._clearTimer(this._kickTimer);this._kickTimer=null}
  if(this._kickSubTimer!==null){this._clearTimer(this._kickSubTimer);this._kickSubTimer=null}
  this._internalPause=false;
 }
 _cancelRetry(){if(this.timer!==null){this._clearTimer(this.timer);this.timer=null}this._cancelStall();this._cancelKick()}
 _start(replace,position=0){
  const epoch=++this.epoch;this._cancelRetry();this.wanted=true;this.starting=true;this.buffering=false;this.blocked=false;this.recoveryNeeded=false;this.stallPos=Number(this.audio.currentTime)||0;
  if(replace){
   this.clearPrefetch();
   this.seekTo=position>0?position:null;this.audio.src=this.url;this.stallPos=position>0?position:0;
  }
  // Call play in the same event/gesture stack. Do not await metadata, UI or a timer.
  let pending;try{pending=this.audio.play()}catch(error){this._fail(error,epoch);return Promise.resolve(false)}
  this._notify();
  return Promise.resolve(pending).then(()=>{if(epoch!==this.epoch||!this.wanted)return false;this.starting=false;this._notify();return true},error=>{this._fail(error,epoch);return false});
 }
 select(url,meta=null){
  this.url=url;this.retries=0;this._targetMeta=meta;
  if(!this._canUseMse(url)){
   if(this._mseActive){this._teardownMse();this.audio.loop=this.repeat}
   return this._start(true);
  }
  return this._selectMse(url,meta,0);
 }
 resume(){
  if(this._mseActive){
   if(!this.audio.error&&this._mse?.readyState==='open'&&this._segments.length){
    this._fillAhead(this._mseGen);
    return this._start(false);
   }
   return this._selectMse(this.url,this._targetMeta,this.getPosition());
  }
  const src=typeof this.audio.getAttribute==='function'?this.audio.getAttribute('src'):this.audio.src;
  this.url=(src&&!String(src).startsWith('blob:'))?src:(this.url||this.audio.currentSrc||'');
  this.retries=0;
  if(this._canUseMse(this.url)){
   return this._selectMse(this.url,this._targetMeta,this._position());
  }
  return this._start(!!this.audio.error||!src,this._position());
 }
 pause(){
  this._internalPause=false;this.wanted=false;this.starting=false;this.buffering=false;this.recoveryNeeded=false;this.blocked=false;++this.epoch;this._cancelRetry();this.clearPrefetch();this._abortInFlight();this.audio.pause?.();this._notify();
 }
 _fail(error,epoch){
  if(epoch!==this.epoch||!this.wanted)return;
  if(error?.name==='AbortError'){this.wanted=false;this.starting=false;this.buffering=false;this.recoveryNeeded=false;this._cancelRetry();this.clearPrefetch();this._abortInFlight();this._notify();return}
  this.starting=false;this.buffering=false;
  if(error?.name==='NotAllowedError'){
   this.blocked=true;this.wanted=false;this.recoveryNeeded=false;this._cancelRetry();this._notify();this.onProblem('Pulsa Play para continuar la reproducción.');return;
  }
  if(this.timer!==null)return;
  const unavailable=this.audio.error?.code===4||this.audio.error?.code===3||error?.name==='NotSupportedError';
  if(unavailable&&this.onUnavailable){
   if(this.failedEpoch===epoch)return;
   this.failedEpoch=epoch;
   this.starting=true;this.recoveryNeeded=false;this._notify();this.onUnavailable(error);return;
  }
  this.recoveryNeeded=true;
  if(!this.isOnline()){this._notify();this.onProblem('Sin conexión. La reproducción continuará cuando vuelva la red.');return}
  if(this.retries>=3||this.audio.error?.code===4||this.audio.error?.code===3){
   this._notify();this.onProblem('No se pudo cargar el audio. Puedes reintentar con Play o elegir otra canción.');return;
  }
  this.retries++;const position=this._position();
  this.timer=this._setTimer(()=>{this.timer=null;if(epoch!==this.epoch||!this.wanted)return;this._start(true,position)},800*this.retries);
  this._notify();
 }
 recover(){
  if(this._mseActive&&this.wanted&&this.isOnline()){
   this._fillAhead(this._mseGen);
   if(this.recoveryNeeded&&!this.starting){this.retries=0;this._start(false);return true}
   return true;
  }
  if(!this.wanted||!this.recoveryNeeded||!this.isOnline()||this.starting)return false;
  this.retries=0;this._start(true,this._position());return true;
 }
 prefetch(url,{saveData=false}={}){
  if(this._mseActive){this.clearPrefetch();return}
  if(!url||!this.wanted){this.clearPrefetch();return}
  if(url===this.warmUrl)return;
  try{if(!this.warmer){this.warmer=this.createAudio();this.warmer.muted=true}
  this.warmUrl=url;this.warmer.preload=saveData?'metadata':'auto';this.warmer.src=url;this.warmer.load()}catch{this.warmUrl=''}
 }
 clearPrefetch(){
  if(!this.warmer||!this.warmUrl)return;
  this.warmUrl='';this.warmer.removeAttribute?.('src');this.warmer.load?.();
 }
}
BackgroundAudio.stripMp3Metadata=stripMp3Metadata;
window.NBCBackgroundAudio=BackgroundAudio;
})();
