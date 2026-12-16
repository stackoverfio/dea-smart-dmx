import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { demo } from '../test-support/demo.mjs'
import { openStorage } from '../server/storage.mjs'

async function waitFor(fn,timeout=4500) {
  const end=Date.now()+timeout
  while(Date.now()<end){
    const value=await fn()
    if(value)return value
    await sleep(30)
  }
  throw new Error('Timeout attendendo la condizione')
}
test('HTTP e WS: accesso, due client, riconnessione, fumo interrotto e persistenza', {timeout:14000}, async()=>{
  const data=await mkdtemp(join(tmpdir(),'smart-dmx-e2e-'))
  const sockets=[]
  let child
  try{
    const storage=openStorage(join(data,'controller.sqlite'))
    const seed=storage.load()
    seed.config.projects[seed.config.active].patch=demo().projects.demo.patch.filter(f=>f.profile==='smoke')
    seed.config.projects[seed.config.active].settings.smokeCooldown=1000
    storage.save(seed.config,seed.revision)
    storage.close()
    async function start(){
      child=spawn(process.execPath,['server/app.mjs'],{env:{...process.env,DMX_DATA:data,DMX_PORT:'0',DMX_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']})
      let output=''
      child.stdout.on('data',v=>{output+=v})
      child.stderr.on('data',v=>{output+=v})
      const found=await waitFor(()=>output.match(/http:\/\/127\.0\.0\.1:(\d+)/)|| (child.exitCode!==null && Promise.reject(new Error(output))))
      return 'http://127.0.0.1:'+found[1]
    }
    const root=await start()
    const serve=(origin,path,opts)=>fetch(origin+path,opts)
    assert.equal((await serve(root,'/api/config')).status,401)
    assert.equal((await serve(root,'/api/host/power',{method:'POST'})).status,401)
    const key=(await readFile(join(data,'access-key'),'utf8')).trim()
    const login=await serve(root,'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})})
    assert.equal(login.status,200)
    const cookie=login.headers.get('set-cookie').split(';')[0]
    const call=(path,method,body,origin=root)=>serve(origin,path,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body)})
    assert.equal((await call('/api/host/power','POST',{action:'reboot',confirm:true})).status,400)
    assert.equal((await call('/api/host/recovery','PUT',{enabled:true,confirm:true})).status,400)
    assert.equal((await serve(root,'/api/updates/package',{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:'x'})).status,401)
    assert.equal((await call('/api/updates/package','PUT','x')).status,400)
    const upload=await serve(root,'/api/updates/package',{method:'PUT',headers:{Cookie:cookie,'Content-Type':'application/octet-stream'},body:'x'})
    assert.match((await upload.json()).error,/Raspberry Pi installato/)
    assert.equal((await call('/api/updates/channel','PUT',{channel:'nightly'})).status,400)
    const channel=await call('/api/updates/channel','PUT',{channel:'beta'})
    assert.equal(channel.status,200)
    assert.equal((await channel.json()).channel,'beta')
    async function web(){
      const ws=new WebSocket(root.replace('http','ws')+'/ws',{headers:{cookie,origin:root}})
      sockets.push(ws)
      const events=[]
      ws.addEventListener('message',e=>events.push(JSON.parse(e.data)))
      const hello=await waitFor(()=>events.find(e=>e.type==='hello')?.value)
      assert.equal(hello.version,JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version)
      return {ws,events,id:hello.id}
    }
    const a=await web(),b=await web()
    a.ws.send('dmx:1')
    const raw=await waitFor(()=>a.events.find(event=>event.type==='dmxFrames'&&Object.keys(event.value).length))
    assert.equal(Object.values(raw.value)[0].length,512)
    assert.ok(b.events.every(event=>event.type!=='dmxFrames'&&
      (event.type!=='status'||!Object.hasOwn(event.value,'frames'))))
    a.ws.send('dmx:0')
    assert.ok((await (await call('/api/status','GET')).json()).frames)
    assert.equal((await (await call('/api/status?frames=0','GET')).json()).frames,undefined)
    const cmd=(type,props={},client=a.id)=>call('/api/command','POST',{command:{type,...props},client})
    assert.equal((await cmd('blackout',{value:false})).status,200)
    assert.equal((await cmd('smoke',{value:true,fixture:'smoke-1'})).status,200)
    await waitFor(()=>b.events.find(m=>m.type==='status'&&m.value.smoke==='smoke-1'))
    a.ws.close()
    await waitFor(()=>b.events.some((m,i)=>m.type==='status'&&!m.value.smoke&&b.events.slice(0,i).some(m=>m.value.smoke==='smoke-1')))
    const reopened=await web()
    assert.notEqual(a.id,reopened.id)
    assert.equal((await cmd('master',{value:.42},reopened.id)).status,200)
    await waitFor(()=>b.events.find(m=>m.type==='status'&&m.value.master===.42))
    const desk=(view,revision,client=b.id)=>call('/api/live-desk','PUT',{view,revision,client})
    const fromDesk=(view,deskRevision,type,value,client=b.id)=>call('/api/command','POST',{
      view,deskRevision,client,command:{type,value}
    })
    await waitFor(async()=>!(await (await call('/api/status','GET')).json()).cooldown)
    assert.equal((await cmd('smoke',{value:true,fixture:'smoke-1'},reopened.id)).status,200)
    assert.deepEqual(await (await desk('live2',0)).json(),{view:'live2',revision:1})
    await waitFor(()=>reopened.events.some(m=>m.type==='desk'&&m.value.view==='live2'))
    assert.equal((await desk('live',0,reopened.id)).status,409)
    assert.equal((await cmd('master',{value:1},reopened.id)).status,409)
    assert.equal((await fromDesk('live',0,'master',1,reopened.id)).status,409)
    assert.equal((await fromDesk('live2',1,'master',.64)).status,200)
    await waitFor(async()=>{
      const current=await (await call('/api/status','GET')).json()
      return !current.smoke && current.master===.64 && !current.blackout
    })
    assert.deepEqual(await (await desk('live',1,reopened.id)).json(),{view:'live',revision:2})
    assert.equal((await fromDesk('live2',1,'master',1)).status,409)
    assert.equal((await fromDesk('live',0,'master',1,reopened.id)).status,409)
    assert.equal((await fromDesk('live',2,'master',.42,reopened.id)).status,200)
    const snapshot=await (await call('/api/config','GET')).json()
    const projectId=snapshot.config.active
    snapshot.config.projects[projectId].name='E2E'
    assert.equal((await call('/api/config','PUT',snapshot)).status,200)
    assert.equal((await call('/api/config','PUT',snapshot)).status,400)
    await waitFor(()=>b.events.find(m=>m.type==='config'&&m.value.config.projects[projectId].name==='E2E'))
    for(const ws of sockets)ws.close()
    const exited=once(child,'exit');child.kill();await exited
    const restart=await start()
    const next=await serve(restart,'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})})
    const nextCookie=next.headers.get('set-cookie').split(';')[0]
    const saved=await (await serve(restart,'/api/config',{headers:{Cookie:nextCookie}})).json()
    assert.equal(saved.config.projects[projectId].name,'E2E')
    assert.deepEqual(saved.desk,{view:'live',revision:0})
    await waitFor(async()=>{
      const t=await (await serve(restart,'/api/status',{headers:{Cookie:nextCookie}})).json()
      return t?.blackout&&t.net.mode==='simulation'&&!t.smoke
    })
  }finally{
    for(const ws of sockets)ws.close()
    if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited}
    await rm(data,{recursive:true,force:true})
  }
})
