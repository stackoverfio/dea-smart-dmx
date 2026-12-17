// Una sola sessione in memoria, senza conservare messaggi o campioni per frame.
const encoder=new TextEncoder()
export function newSample(now){
  return {start:now,last:now,frames:0,gap:0,stalls:0,bytes:0,messages:0,largest:0,
    commands:0,pending:0,peak:0,errors:0,commandMs:null,ping:null,queue:null,drops:null,
    renderMs:null,statusMs:null,parseMs:null}
}
export function frame(sample,now){
  const gap=now-sample.last
  sample.gap=Math.max(sample.gap,gap)
  if(gap>50)sample.stalls++
  sample.frames++
  sample.last=now
}
export function received(sample,text,parseMs){
  const bytes=encoder.encode(text).length
  sample.messages++
  sample.bytes+=bytes
  sample.largest=Math.max(sample.largest,bytes)
  sample.parseMs=Math.max(sample.parseMs??0,parseMs)
}
export function trackCommand(sample){
  sample.commands++
  sample.peak=Math.max(sample.peak,++sample.pending)
  return (elapsed,error)=>{
    sample.pending--
    if(error)sample.errors++
    else sample.commandMs=Math.max(sample.commandMs??0,elapsed)
  }
}
export let activeSample=null
export let lastSample=null
let animation=0
function tick(){
  frame(activeSample,performance.now())
  animation=requestAnimationFrame(tick)
}
export function monitorLive(enabled){
  if(enabled===Boolean(activeSample))return
  if(enabled){
    activeSample=newSample(performance.now())
    animation=requestAnimationFrame(tick)
  }else{
    cancelAnimationFrame(animation)
    lastSample={...activeSample,seconds:(performance.now()-activeSample.start)/1000}
    activeSample=null
  }
}
