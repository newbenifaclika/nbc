(()=>{'use strict';
const MSE_CHUNK_BYTES=512*1024;
const MSE_SOFT_BUDGET_BYTES=6.5*1024*1024;
const MSE_PRE_EVICT_BYTES=8*1024*1024;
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
  fetchImpl=typeof fetch==='function'?fetch.bind(globalThis):null,
  urlApi=typeof URL!=='undefined'?URL:null,
  abortControllerCtor=typeof AbortController==='function'?AbortController:null,
  createAudio=()=>new Audio(),
  isOnline=()=>navigator.onLine,
  setTimer=setTimeout,
  clearTimer=clearTimeout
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
  this._lastEvictAt=0;this._lastFillRetryAt=0;
  audio.preload='auto';
  audio.addEventListener('playing',()=>{
   if(!this.wanted){audio.pause?.();return}
   const pos=Number(audio.currentTime)||0;
   this.starting=false;this.buffering=false;this.recoveryNeeded=false;this.blocked=false;this.retries=0;
   if(pos>this.stallPos+0.02)this._cancelKick();
   this.stallPos=pos;
   if(this.timer!==null){this.clearTimer(this.timer);this.timer=null}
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
   const bufStart=this._sb?.buffered?.length?this._sb.buffered.start(0):0;
   if(bufStart>0&&seg.start+rel<bufStart-0.05){
    this._selectMse(seg.url,{id:seg.id,queueIndex:seg.queueIndex},rel);
    return;
   }
   const range=this._bufferedRangeContaining(this._sb,seg.start+0.05);
   const safeFloor=Math.max(seg.start,range?range.start:seg.start)+Math.min(0.02,Math.max(0,seg.duration-0.1));
   const maxCeil=Math.max(safeFloor,seg.end-0.05);
   const abs=Math.max(safeFloor,Math.min(maxCeil,seg.start+rel));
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
   this._segments.shift();
   this._activeIndex=Math.max(0,this._activeIndex-1);
   removed++;
  }
  return removed;
 }
 _evictPlayedAudio(gen,keepBehindSec=15){
  return this._enqueueOp(gen,async sb=>{
   if(gen!==this._mseGen||!this._mseActive)return 0;
   const cur=Number(this.audio.currentTime)||0;
   const bufStart=sb?.buffered&&sb.buffered.length?sb.buffered.start(0):0;
   const cutEnd=Math.max(0,cur-keepBehindSec);
   if(cutEnd<=bufStart+5)return 0;
   return this._evictBeforeUnsafe(sb,cutEnd);
  }).catch(()=>0);
 }
 _appendBytes(gen,bytes,{timestampOffset=null}={}){
  return this._enqueueOp(gen,async sb=>{
   if(this._estimatedBufferedBytes()+bytes.byteLength>MSE_PRE_EVICT_BYTES){
    const preCut=Math.max(0,(Number(this.audio.currentTime)||0)-10);
    await this._evictBeforeUnsafe(sb,preCut);
   }
   const startAt=timestampOffset!==null?timestampOffset:this._bufferedEnd(sb);
   if(timestampOffset!==null){
    try{sb.timestampOffset=timestampOffset}catch{}
   }
   const totalLen=bytes.byteLength;
   let offset=0;
   while(offset<totalLen){
    const endOff=Math.min(totalLen,offset+MSE_CHUNK_BYTES);
    const chunk=totalLen>MSE_CHUNK_BYTES?bytes.subarray(offset,endOff):bytes;
    try{
     sb.appendBuffer(chunk);
     if(sb.updating)await this._waitUpdateEnd(sb);
    }catch(err){
     if(!isQuotaError(err))throw err;
     const cutEnd=Math.max(0,(Number(this.audio.currentTime)||0)-3);
     await this._evictBeforeUnsafe(sb,cutEnd);
     try{
      sb.appendBuffer(chunk);
      if(sb.updating)await this._waitUpdateEnd(sb);
     }catch(retryErr){
      if(isQuotaError(retryErr)&&offset>0){
       const tailEnd=this._bufferedEnd(sb);
       if(tailEnd>startAt+0.05){
        try{
         sb.remove(startAt,Infinity);
         if(sb.updating)await this._waitUpdateEnd(sb);
         sb.timestampOffset=this._bufferedEnd(sb);
        }catch{}
       }
      }
      throw retryErr;
     }
    }
    offset=endOff;
   }
   let actualStart=Math.max(0,startAt);
   let afterEnd;
   if(timestampOffset===0&&sb.buffered&&sb.buffered.length>0){
    actualStart=sb.buffered.start(0);
    afterEnd=sb.buffered.end(sb.buffered.length-1);
   }else{
    const range=this._bufferedRangeContaining(sb,startAt+0.05);
    afterEnd=range?range.end:this._bufferedEnd(sb);
   }
   const actualEnd=Math.max(actualStart+0.1,afterEnd);
   return {start:actualStart,end:actualEnd,duration:Math.max(0.1,actualEnd-actualStart),bytes:totalLen};
  });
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
   if(cur>=activeSeg.end-0.2){
    const startAt=activeSeg.start+0.01;
    try{this.audio.currentTime=startAt}catch{}
    this.stallPos=startAt;
    this.onMetadata();
   }
   return;
  }
  if(this._activeIndex+1<this._segments.length){
   let nextIdx=this._activeIndex;
   while(nextIdx+1<this._segments.length&&(cur>=this._segments[nextIdx+1].start-0.05||cur>=this._segments[nextIdx].end-0.08)){
    nextIdx++;
   }
   if(nextIdx>this._activeIndex){
    this._activeIndex=nextIdx;
    const nextSeg=this._segments[nextIdx];
    this.url=nextSeg.url;
    this._targetMeta={id:nextSeg.id,queueIndex:nextSeg.queueIndex};
    this.starting=false;
    this.buffering=false;
    this._evictPlayedAudio(this._mseGen,15);
    this.onSegmentChange(nextSeg);
    this._fillAhead(this._mseGen);
   }
  }
  const now=Date.now();
  const bufStart=this._sb?.buffered?.length?this._sb.buffered.start(0):0;
  if(cur-bufStart>30&&now-this._lastEvictAt>=10000){
   this._lastEvictAt=now;
   this._evictPlayedAudio(this._mseGen,15);
  }
  if(this.wanted&&!this.repeat&&!this._fillingAhead&&this.isOnline()){
   const aheadCount=this._segments.length-1-this._activeIndex;
   const bufEnd=this._sb?this._bufferedEnd(this._sb):activeSeg.end;
   const aheadSec=bufEnd-cur;
   if((aheadCount<1&&(aheadSec<25||now-this._lastFillRetryAt>=4000))||(aheadCount<2&&aheadSec<90&&this._estimatedBufferedBytes()<MSE_SOFT_BUDGET_BYTES&&now-this._lastFillRetryAt>=10000)){
    this._lastFillRetryAt=now;
    this._fillAhead(this._mseGen);
   }
  }
 }
 _evictOldSegments(gen){
  this._evictPlayedAudio(gen,15);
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
   this._segments.length=this._activeIndex+1+mismatch;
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
  }
  this._fillAhead(gen,upcoming);
 }
 async _fillAhead(gen,explicitUpcoming=null){
  if(gen!==this._mseGen||!this._mseActive||!this.wanted||this.repeat||!this.isOnline()||this._activeIndex<0)return;
  if(this._fillingAhead){
   this._pendingUpcoming=explicitUpcoming||true;
   return;
  }
  this._fillingAhead=true;
  let list=Array.isArray(explicitUpcoming)?explicitUpcoming:null;
  const skippedIds=new Set();
  try{
   while(gen===this._mseGen&&this._mseActive&&this.wanted&&!this.repeat&&this.isOnline()&&(this._segments.length-1-this._activeIndex)<2){
    const slot=this._segments.length-1-this._activeIndex;
    if(slot>=1&&this._estimatedBufferedBytes()>=MSE_SOFT_BUDGET_BYTES)break;
    const upcoming=list||(this.getUpcoming?.(2)||[]);
    const item=upcoming[slot];
    if(!item||!this._isMp3Url(item.url)||skippedIds.has(item.id))break;
    const ctrl=this.abortControllerCtor?new this.abortControllerCtor():null;
    this._prefetchAbort=ctrl;
    let bytes;
    try{
     bytes=await this._fetchMp3Bytes(item.url,ctrl?.signal);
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
    if(this._prefetchAbort===ctrl)this._prefetchAbort=null;
    if(gen!==this._mseGen||!this._mseActive||!this.wanted||this.repeat)break;
    const lastSeg=this._segments[this._segments.length-1];
    const sbBufEnd=this._sb?this._bufferedEnd(this._sb):0;
    const needOffset=lastSeg&&Math.abs(sbBufEnd-lastSeg.end)>0.25?lastSeg.end:null;
    let res;
    try{
     res=await this._appendBytes(gen,bytes,{timestampOffset:needOffset});
    }catch{
     break;
    }
    if(!res||gen!==this._mseGen||!this._mseActive)break;
    this._segments.push({id:item.id,url:item.url,queueIndex:item.queueIndex??null,start:res.start,end:res.end,duration:res.duration,bytes:res.bytes||bytes.byteLength});
    if(this.wanted&&!this.audio.ended&&this.audio.paused&&!this.starting&&!this.blocked&&!this.recoveryNeeded){
     try{const p=this.audio.play();if(p&&typeof p.catch==='function')p.catch(()=>{})}catch{}
    }
   }
  }finally{
   this._fillingAhead=false;
   if(this._pendingUpcoming&&gen===this._mseGen&&this._mseActive&&this.wanted&&!this.repeat){
    const nextArg=Array.isArray(this._pendingUpcoming)?this._pendingUpcoming:null;
    this._pendingUpcoming=null;
    this._fillAhead(gen,nextArg);
   }else{
    this._pendingUpcoming=null;
   }
  }
 }
 _waitCanPlay(gen,maxMs=120){
  const audio=this.audio;
  if(!Number.isFinite(Number(audio.readyState))||audio.readyState>=2)return Promise.resolve();
  return new Promise(resolve=>{
   let done=false,tid=null;
   const finish=()=>{
    if(done)return;done=true;
    if(tid!==null){this.clearTimer(tid);tid=null}
    audio.removeEventListener?.('canplay',finish);
    audio.removeEventListener?.('loadeddata',finish);
    resolve();
   };
   audio.addEventListener?.('canplay',finish,{once:true});
   audio.addEventListener?.('loadeddata',finish,{once:true});
   tid=this.setTimer(finish,maxMs);
  });
 }
 _armFirstPlayRecovery(gen,epoch,seg,startPos,attempt=0){
  this._cancelKick();
  const delay=attempt===0?350:900;
  this._kickTimer=this.setTimer(()=>{
   this._kickTimer=null;
   if(gen!==this._mseGen||epoch!==this.epoch||!this.wanted||this.audio.ended)return;
   const cur=Number(this.audio.currentTime)||0;
   if(!this.audio.paused&&cur>startPos+0.02&&!this.starting&&!this.buffering)return;
   // Auto-perform the Pause -> short gap -> Resume double-tap that unsticks fresh MSE playback in Chrome.
   this._internalPause=true;
   try{this.audio.pause?.()}catch{}
   const gap=attempt===0?60:120;
   this._kickSubTimer=this.setTimer(()=>{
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
 _selectMse(url,meta,initialSeek=0){
  const epoch=++this.epoch;
  this._cancelRetry();
  this.clearPrefetch();
  this.wanted=true;
  this.blocked=false;
  this.recoveryNeeded=false;
  // Fast path: requested track is already buffered in the active MediaSource.
  if(this._mseActive&&this._mse?.readyState==='open'&&this._segments.length){
   const hitIdx=this._findBufferedSegment(url,meta);
   if(hitIdx>=0){
    const seg=this._segments[hitIdx];
    if(meta?.queueIndex!==undefined&&meta?.queueIndex!==null)seg.queueIndex=meta.queueIndex;
    this._activeIndex=hitIdx;
    this.starting=false;
    this.buffering=false;
    const targetTime=seg.start+Math.max(0.01,Math.min(initialSeek,Math.max(0.01,seg.duration-0.1)));
    try{this.audio.currentTime=targetTime}catch{}
    this.stallPos=targetTime;
    let pending;
    try{pending=this.audio.paused?this.audio.play():Promise.resolve()}catch(err){this._fail(err,epoch);return Promise.resolve(false)}
    this._notify();
    this.onMetadata();
    this._evictOldSegments(this._mseGen);
    this._fillAhead(this._mseGen);
    return Promise.resolve(pending).then(()=>epoch===this.epoch&&this.wanted,error=>{this._fail(error,epoch);return false});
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
     const res=await this._appendBytes(gen,bytes,{timestampOffset:0});
     if(!res||gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
     const seg={id:meta?.id||url,url,queueIndex:meta?.queueIndex??null,start:res.start,end:res.end,duration:res.duration,bytes:res.bytes||bytes.byteLength};
     this._segments=[seg];
     this._activeIndex=0;
     await this._waitCanPlay(gen,120);
     if(gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
     const bufStart=this._sb?.buffered?.length?this._sb.buffered.start(0):seg.start;
     const safeStart=Math.max(bufStart,seg.start);
     let targetTime=Number(this.audio.currentTime)||0;
     if(initialSeek>0||safeStart>0.005){
      const seekOffset=initialSeek>0
       ?Math.min(initialSeek,Math.max(0.02,seg.duration-0.1))
       :Math.min(0.02,Math.max(0,seg.duration-0.1));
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
      if(gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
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
    const bytes=await this._fetchMp3Bytes(url,ctrl?.signal);
    if(this._selectAbort===ctrl)this._selectAbort=null;
    if(gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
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
     try{sb.timestampOffset=appendAt}catch{}
     try{
      sb.appendBuffer(bytes);
      if(sb.updating)await this._waitUpdateEnd(sb);
     }catch(err){
      if(!isQuotaError(err))throw err;
      await this._evictBeforeUnsafe(sb,Math.max(0,cur-0.5));
      const retryAt=Math.max(this._bufferedEnd(sb),cur+1.0);
      try{sb.timestampOffset=retryAt}catch{}
      sb.appendBuffer(bytes);
      if(sb.updating)await this._waitUpdateEnd(sb);
      const r=this._bufferedRangeContaining(sb,retryAt+0.05);
      const ae=r?r.end:this._bufferedEnd(sb);
      const actualStart=r?Math.max(retryAt,r.start):retryAt;
      return {start:actualStart,end:Math.max(actualStart+0.1,ae),duration:Math.max(0.1,ae-actualStart)};
     }
     const range=this._bufferedRangeContaining(sb,appendAt+0.05);
     const afterEnd=range?range.end:this._bufferedEnd(sb);
     const actualStart=range?Math.max(appendAt,range.start):appendAt;
     return {start:actualStart,end:Math.max(actualStart+0.1,afterEnd),duration:Math.max(0.1,afterEnd-actualStart)};
    });
    if(!res||gen!==this._mseGen||epoch!==this.epoch||!this.wanted)return false;
    const newSeg={id:meta?.id||url,url,queueIndex:meta?.queueIndex??null,start:res.start,end:res.end,duration:res.duration,bytes:bytes.byteLength};
    this._segments=[newSeg];
    this._activeIndex=0;
    const targetTime=newSeg.start+Math.max(0.01,Math.min(initialSeek,Math.max(0.01,newSeg.duration-0.1)));
    try{this.audio.currentTime=targetTime}catch{}
    this.stallPos=targetTime;
    if(this.audio.paused){
     try{await this.audio.play()}catch(err){this._fail(err,epoch);return false}
    }
    this.starting=false;
    this.buffering=false;
    this._notify();
    this.onMetadata();
    // Evict pre-jump audio in the background to keep mobile memory lean.
    const oldEnd=Math.max(0,newSeg.start-0.5);
    if(oldEnd>0.2){
     this._enqueueOp(gen,async sb=>{
      if(gen!==this._mseGen||!this._mseActive)return;
      if((Number(this.audio.currentTime)||0)>oldEnd+0.1){
       sb.remove(0,oldEnd);
       if(sb.updating)await this._waitUpdateEnd(sb);
      }
     }).catch(()=>{});
    }
    this._fillAhead(gen);
    return epoch===this.epoch&&this.wanted;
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
 _cancelStall(){if(this.stallTimer!==null){this.clearTimer(this.stallTimer);this.stallTimer=null}}
 _stallRecover(epoch){
  if(this._mseActive){
   const seg=this.activeSegment(),cur=Number(this.audio.currentTime)||0;
   if(seg&&cur>=seg.end-2.0){
    this._evictPlayedAudio(this._mseGen,5);
    this._fillAhead(this._mseGen);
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
  this.stallTimer=this.setTimer(()=>{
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
    this.stallTimer=this.setTimer(()=>{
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
  if(this._kickTimer!==null){this.clearTimer(this._kickTimer);this._kickTimer=null}
  if(this._kickSubTimer!==null){this.clearTimer(this._kickSubTimer);this._kickSubTimer=null}
  this._internalPause=false;
 }
 _cancelRetry(){if(this.timer!==null){this.clearTimer(this.timer);this.timer=null}this._cancelStall();this._cancelKick()}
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
  this.timer=this.setTimer(()=>{this.timer=null;if(epoch!==this.epoch||!this.wanted)return;this._start(true,position)},800*this.retries);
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
