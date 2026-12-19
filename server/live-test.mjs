// Statistiche del Test live (modalità sviluppatore): intervalli tra i frame del motore e contatori di Art-Net.
export const LIVE_TEST_LEASE_MS=4000
export const LIVE_TEST_SAMPLES=30000

const round=(value,digits=2)=>Number.isFinite(value)?Math.round(value*10**digits)/10**digits:null

function percentile(sorted,ratio){
  if(!sorted.length)return null
  return sorted[Math.min(sorted.length-1,Math.max(0,Math.ceil(sorted.length*ratio)-1))]
}

/** Intervalli tra tick consecutivi in ms rispetto al periodo atteso del refresh DMX. */
export function frameStats(gaps,count,interval){
  const values=Array.from(gaps.subarray?gaps.subarray(0,count):gaps.slice(0,count))
  const frames=values.length
  if(!frames)return {frames:0,target:round(interval),average:null,jitter:null,p95:null,p99:null,maxGap:null,late:0,missed:0,rate:null}
  const average=values.reduce((a,b)=>a+b,0)/frames
  const deviation=Math.sqrt(values.reduce((sum,gap)=>sum+(gap-interval)**2,0)/frames)
  let late=0, missed=0
  for(const gap of values){
    if(gap>interval*1.5)late++
    missed+=Math.max(0,Math.round(gap/interval)-1)
  }
  const sorted=values.sort((a,b)=>a-b)
  return {frames,target:round(interval),average:round(average),jitter:round(deviation),p95:round(percentile(sorted,.95)),
    p99:round(percentile(sorted,.99)),maxGap:round(sorted[frames-1]),late,missed,rate:round(1000/average,1)}
}

export function createLiveTest({client,now,state,net,late,faults,live,rate}){
  return {client,startedAt:now,lease:now+LIVE_TEST_LEASE_MS,state,gaps:new Float32Array(LIVE_TEST_SAMPLES),count:0,previous:null,
    late,sent:net.sent,errors:net.errors,faults,live,rate,commands:0,flashes:0,previousFlash:null}
}

export function sampleLiveTest(test,now,flash=/** @type {any} */(null)){
  // Conta solo le pressioni viste da almeno un frame del motore del client in prova.
  if(flash&&flash.client===test.client&&flash!==test.previousFlash)test.flashes++
  test.previousFlash=flash
  if(test.previous!==null&&test.count<test.gaps.length)test.gaps[test.count++]=now-test.previous
  test.previous=now
}

export function liveTestReport(test,{now,interval,net,late,faults,live}){
  return {duration:Math.round(now-test.startedAt),output:live?'live':'simulation',outputChanged:live!==test.live,rate:test.rate,
    commands:test.commands,flashes:test.flashes,frames:frameStats(test.gaps,test.count,interval),engineLate:late-test.late,
    artnet:{sent:net.sent-test.sent,errors:net.errors-test.errors,lastError:net.errors>test.errors?net.lastError??null:null,nodes:net.nodes?.length??0},
    faults:faults-test.faults}
}
