// Optional runtime probe. Import into a running browser game. No network calls.
export function summarizeFrames(samples) {
  const values=samples.filter(x=>Number.isFinite(x)&&x>0).sort((a,b)=>a-b);
  if(!values.length)return null;
  const sum=values.reduce((a,b)=>a+b,0),pct=q=>values[Math.min(values.length-1,Math.ceil(values.length*q)-1)];
  return {frames:values.length,elapsedMs:sum,averageFPS:values.length*1000/sum,medianFrameMs:pct(.5),p95FrameMs:pct(.95),p99FrameMs:pct(.99),slowFramesOver33ms:values.filter(x=>x>33.33).length,slowFramesOver50ms:values.filter(x=>x>50).length};
}
export async function measureGame({seconds=15,renderer=null,signal=null}={}) {
  if(typeof window==='undefined'||typeof requestAnimationFrame!=='function')throw new Error('Run in a browser window');
  if(!Number.isFinite(seconds)||seconds<1||seconds>120)throw new Error('seconds must be 1–120');
  if(document.visibilityState==='hidden')throw new Error('Keep the game tab visible during measurement');
  if(signal?.aborted)throw new Error('Measurement aborted');
  const startedAt=new Date().toISOString(),samples=[];
  const heap=()=>{const n=performance.memory?.usedJSHeapSize;return Number.isFinite(n)?n:null};
  const heapStart=heap();
  let heapPeak=heapStart, lastHeapRead=0, first=null,last=null, id=null, timer=null;
  const rendererSamples=[];
  return new Promise((resolve,reject)=>{
    function cleanup(){if(id!==null)cancelAnimationFrame(id);clearTimeout(timer);document.removeEventListener('visibilitychange',visibility);signal?.removeEventListener('abort',abort)}
    function fail(message){cleanup();reject(new Error(message))}
    function abort(){fail('Measurement aborted')}
    function visibility(){if(document.visibilityState==='hidden')fail('Tab hidden; repeat with visible game')}
    function captureRenderer(){const info=renderer?.info;if(!info)return null;return {calls:info.render?.calls??null,triangles:info.render?.triangles??null,geometries:info.memory?.geometries??null,textures:info.memory?.textures??null}}
    function saveRenderer(){const r=captureRenderer();if(r)rendererSamples.push(r)}
    function frame(now){
      if(first===null){first=now;last=now;id=requestAnimationFrame(frame);return}
      samples.push(now-last);last=now;
      if(now-lastHeapRead>=500){const h=heap();if(h!==null)heapPeak=Math.max(heapPeak??0,h);lastHeapRead=now;saveRenderer()}
      if(now-first>=seconds*1000){
        const timing=summarizeFrames(samples);cleanup();
        const last=captureRenderer();const nearLast=rendererSamples.at(-1)??last;
        resolve({schemaVersion:1,kind:'gamedoctor-runtime',startedAt,durationSeconds:(now-first)/1000,timing,heap:{startBytes:heapStart,endBytes:heap(),approxPeakBytes:heapPeak,scope:'JS heap only; null means unavailable'},renderer:nearLast,browser:{userAgent:navigator.userAgent,devicePixelRatio:window.devicePixelRatio,viewport:[innerWidth,innerHeight]},notes:['Frame cadence via requestAnimationFrame, not GPU execution time.','Renderer counters are sampled snapshots, not totals.','JS heap is not total process or GPU memory.']});
      }else{id=requestAnimationFrame(frame)}
    }
    document.addEventListener('visibilitychange',visibility);signal?.addEventListener('abort',abort,{once:true});
    timer=setTimeout(()=>fail('Measurement timed out; keep tab active'),(seconds+15)*1000);
    id=requestAnimationFrame(frame);
  });
}
export function downloadMeasurement(result,filename='gamedoctor-runtime.json'){
  const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
