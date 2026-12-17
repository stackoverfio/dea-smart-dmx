import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createLiveTest, liveTestReport, frameStats } from '../server/live-test.mjs'
import { grade, summarize } from '../public/live-test.mjs'

async function waitFor(fn,timeout=6000){
  const end=Date.now()+timeout
  while(Date.now()<end){
    const value=await fn()
    if(value)return value
    await sleep(40)
  }
  throw new Error('Timeout attendendo la condizione')
}

test('Art-Net nel report include solo errori sorti durante la prova',()=>{
  const net={sent:42,errors:1,lastError:'ENETUNREACH'}
  const context={now:1,interval:23,net,late:0,faults:0,live:true}
  const run=createLiveTest({...context,client:'client',state:{},rate:44})
  assert.equal(liveTestReport(run,context).artnet.lastError,null)
  net.errors++
  assert.equal(liveTestReport(run,context).artnet.lastError,'ENETUNREACH')
})

test('Statistiche dei frame: jitter, ritardi e frame persi rispetto al periodo atteso',()=>{
  const regular=frameStats(new Float32Array([25,25,25,25]),4,25)
  assert.equal(regular.frames,4)
  assert.equal(regular.jitter,0)
  assert.equal(regular.missed,0)
  assert.equal(regular.rate,40)
  const gaps=frameStats(new Float32Array([25,25,75,25,0]),4,25)
  assert.equal(gaps.late,1)
  assert.equal(gaps.missed,2)
  assert.equal(gaps.maxGap,75)
  assert.equal(frameStats(new Float32Array(10),0,25).frames,0)
})

test('Report del client: riepilogo e valutazione',()=>{
  assert.deepEqual(summarize([30,10,20]),{count:3,min:10,average:20,p95:30,max:30})
  assert.equal(summarize([]).average,null)
  const base={commands:summarize([10,12]),websocket:summarize([8]),failures:[],
    engine:{frames:{frames:100,missed:0,jitter:.8},artnet:{errors:0}}}
  assert.equal(grade(base).level,'good')
  assert.equal(grade({...base,engine:{frames:{frames:100,missed:9,jitter:.8},artnet:{errors:0}}}).level,'bad')
})

test('Test live: istantanea e ripristino a stop, disconnessione e lease scaduto; un solo dispositivo alla volta',{timeout:30000},async()=>{
  const data=await mkdtemp(join(tmpdir(),'smart-dmx-live-test-'))
  const sockets=[]
  let child
  try{
    child=spawn(process.execPath,['server/app.mjs'],{env:{...process.env,DMX_DATA:data,DMX_PORT:'0',DMX_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']})
    let output=''
    child.stdout.on('data',v=>{output+=v})
    child.stderr.on('data',v=>{output+=v})
    const found=await waitFor(()=>output.match(/http:\/\/127\.0\.0\.1:(\d+)/)||(child.exitCode!==null&&Promise.reject(new Error(output))))
    const root='http://127.0.0.1:'+found[1]
    const key=(await readFile(join(data,'access-key'),'utf8')).trim()
    const login=await fetch(root+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})})
    const cookie=login.headers.get('set-cookie').split(';')[0]
    const call=(path,method,body)=>fetch(root+path,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body)})
    async function web(){
      const ws=new WebSocket(root.replace('http','ws')+'/ws',{headers:{cookie,origin:root}})
      sockets.push(ws)
      const events=[]
      ws.addEventListener('message',e=>events.push(JSON.parse(e.data)))
      const hello=await waitFor(()=>events.find(e=>e.type==='hello')?.value)
      return {ws,id:hello.id}
    }
    const cmd=(client,type,props={})=>call('/api/command','POST',{command:{type,...props},client:client.id})
    const status=async()=>(await (await call('/api/status?frames=0','GET')).json())
    const a=await web(), b=await web()
    assert.equal((await cmd(a,'master',{value:.7})).status,200)
    assert.equal((await cmd(a,'blackout',{value:false})).status,200)

    // Stop dal dispositivo: report con i frame e stato di prima.
    const started=await cmd(a,'liveTest',{action:'start'})
    assert.equal(started.status,200)
    assert.equal((await started.json()).live,false)
    const flash=(value,flashSeq)=>cmd(a,'flash',{value,flashSeq}).then(r=>r.json())
    await flash(true,1)
    await sleep(100)
    await flash(false,2)
    await flash(true,3)
    assert.equal((await flash(false,2)).ignored,true)
    await sleep(100)
    await flash(false,4)
    assert.equal((await flash(true,3)).ignored,true)
    assert.equal((await (await cmd(a,'renew',{flashSeq:3})).json()).ignored,true)
    const busy=await cmd(b,'liveTest',{action:'start'})
    assert.equal(busy.status,400)
    assert.match((await busy.json()).error,/altro dispositivo/)
    assert.equal((await cmd(a,'master',{value:.2})).status,200)
    assert.equal((await cmd(a,'blackout',{value:true})).status,200)
    await waitFor(async()=>(await status()).liveTest?.client===a.id)
    await sleep(400)
    assert.equal((await cmd(a,'liveTest',{action:'renew'})).status,200)
    const stopped=await (await cmd(a,'liveTest',{action:'stop'})).json()
    assert.equal(stopped.report.restored,true)
    assert.equal(stopped.report.flashes,2)
    assert.equal(stopped.report.reason,'completed')
    assert.ok(stopped.report.frames.frames>5)
    assert.ok(stopped.report.commands>=2)
    await waitFor(async()=>{const s=await status();return s.master===.7&&s.blackout===false&&!s.liveTest})
    assert.equal((await cmd(a,'liveTest',{action:'renew'})).status,400)

    // Il dispositivo si scollega: il controller ripristina da solo.
    assert.equal((await cmd(b,'liveTest',{action:'start'})).status,200)
    assert.equal((await cmd(b,'master',{value:.1})).status,200)
    await waitFor(async()=>{const s=await status();return s.master===.1&&s.liveTest?.client===b.id})
    b.ws.close()
    await waitFor(async()=>{const s=await status();return s.master===.7&&!s.liveTest})

    // Lease non rinnovato: ripristino entro pochi secondi.
    assert.equal((await cmd(a,'liveTest',{action:'start'})).status,200)
    assert.equal((await cmd(a,'master',{value:.3})).status,200)
    await waitFor(async()=>{const s=await status();return s.master===.3&&s.liveTest?.client===a.id})
    await waitFor(async()=>{const s=await status();return s.master===.7&&!s.liveTest},8000)

    const diagnostics=await (await call('/api/dev/diagnostics','GET')).json()
    assert.equal(diagnostics.version,JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version)
    const reasons=diagnostics.logs.filter(entry=>entry.event==='live_test').map(entry=>entry.reason)
    assert.deepEqual(reasons,['completed','disconnect','lease'])
    assert.ok(Number.isFinite(diagnostics.eventLoop.p99))
  }finally{
    for(const ws of sockets)ws.close()
    child?.kill()
    await sleep(200)
    await rm(data,{recursive:true,force:true}).catch(()=>{})
  }
})
