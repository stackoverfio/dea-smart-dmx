import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { SessionStore, deviceLabel, DEFAULT_SESSION_DAYS } from '../server/sessions.mjs'
import { openStorage } from '../server/storage.mjs'

const DAY=86400000

test('Le sessioni scadono dopo i giorni di inattività, mai mentre il dispositivo è collegato, e sopravvivono alla riapertura', async()=>{
  const dir=await mkdtemp(join(tmpdir(),'smart-dmx-sessions-'))
  try{
    const file=join(dir,'controller.sqlite')
    let storage=openStorage(file)
    let store=new SessionStore(storage)
    assert.equal(store.days,DEFAULT_SESSION_DAYS)
    const {token,session}=store.create({passwordHash:null,ip:'::ffff:192.168.50.20',agent:'Mozilla/5.0 (iPad; CPU OS 17_0) Safari/604.1'},0)
    assert.equal(session.ip,'192.168.50.20')
    assert.equal(session.agent,'iPad · Safari')
    assert.equal(store.expired(session,7*DAY-1,false),false)
    assert.equal(store.expired(session,7*DAY+1,false),true)
    assert.equal(store.expired(session,30*DAY,true),false,'Collegato non scade mai')
    store.touch(session,6*DAY)
    assert.equal(store.expired(session,12*DAY,false),false,'L’uso rinnova la scadenza')
    store.setDays(3)
    assert.throws(()=>store.setDays(5),/non valida/)
    store.flush()
    storage.close()
    storage=openStorage(file)
    store=new SessionStore(storage)
    assert.equal(store.days,3)
    assert.equal(store.find(token)?.lastSeen,6*DAY,'La sessione resta valida dopo un riavvio')
    assert.equal(store.find('altro'),null)
    store.remove(session.id)
    assert.equal(store.find(token),null)
    storage.close()
    assert.equal(new SessionStore(storage=openStorage(file)).find(token),null)
    storage.close()
  }finally{await rm(dir,{recursive:true,force:true})}
})

test('Etichette dei dispositivi leggibili', ()=>{
  assert.equal(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'),'iPad · Safari')
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0'),'Windows · Edge')
  assert.equal(deviceLabel(''),'Dispositivo')
})

async function waitFor(fn,timeout=4500) {
  const end=Date.now()+timeout
  while(Date.now()<end){
    const value=await fn()
    if(value)return value
    await sleep(30)
  }
  throw new Error('Timeout attendendo la condizione')
}

test('Scheda Dispositivi: elenco, nome, disconnessione e sessione valida dopo il riavvio', {timeout:15000}, async()=>{
  const data=await mkdtemp(join(tmpdir(),'smart-dmx-devices-'))
  let child
  const sockets=[]
  try{
    async function start(){
      child=spawn(process.execPath,['server/app.mjs'],{env:{...process.env,DMX_DATA:data,DMX_PORT:'0',DMX_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']})
      let output=''
      child.stdout.on('data',v=>{output+=v})
      child.stderr.on('data',v=>{output+=v})
      const found=await waitFor(()=>output.match(/http:\/\/127\.0\.0\.1:(\d+)/)||(child.exitCode!==null&&Promise.reject(new Error(output))))
      return 'http://127.0.0.1:'+found[1]
    }
    let root=await start()
    const key=(await readFile(join(data,'access-key'),'utf8')).trim()
    const login=async agent=>{
      const r=await fetch(root+'/api/login',{method:'POST',headers:{'Content-Type':'application/json','User-Agent':agent},body:JSON.stringify({key})})
      assert.equal(r.status,200)
      assert.match(r.headers.get('set-cookie'),/Max-Age=34560000/)
      return r.headers.get('set-cookie').split(';')[0]
    }
    const call=(cookie,path,method='GET',body)=>fetch(root+path,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body)})
    const ipad=await login('Mozilla/5.0 (iPad; CPU OS 17_0) Safari/604.1')
    const laptop=await login('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36')
    const ws=new WebSocket(root.replace('http','ws')+'/ws',{headers:{cookie:ipad,origin:root}})
    sockets.push(ws)
    await once(ws,'open')
    const list=await (await call(laptop,'/api/devices')).json()
    assert.equal(list.sessionDays,7)
    assert.equal(list.devices.length,2)
    const tablet=list.devices.find(d=>d.agent==='iPad · Safari')
    assert.equal(tablet.connections,1)
    assert.equal(list.devices.find(d=>d.current).agent,'Windows · Chrome')
    assert.equal((await call(laptop,'/api/devices/'+tablet.id,'PUT',{name:'iPad consolle'})).status,200)
    assert.equal((await call(laptop,'/api/devices/settings','PUT',{sessionDays:5})).status,400)
    assert.equal((await (await call(laptop,'/api/devices/settings','PUT',{sessionDays:3})).json()).sessionDays,3)

    const exited=once(child,'exit');child.kill();await exited
    root=await start()
    const after=await call(laptop,'/api/devices')
    assert.equal(after.status,200,'La sessione resta valida dopo il riavvio')
    const saved=await after.json()
    assert.equal(saved.sessionDays,3)
    assert.equal(saved.devices.find(d=>d.id===tablet.id).name,'iPad consolle')

    const again=new WebSocket(root.replace('http','ws')+'/ws',{headers:{cookie:ipad,origin:root}})
    sockets.push(again)
    await once(again,'open')
    const closed=once(again,'close')
    assert.equal((await call(laptop,'/api/devices/'+tablet.id,'DELETE')).status,200)
    await closed
    assert.equal((await call(ipad,'/api/config')).status,401,'Il dispositivo disconnesso deve rientrare con la password')

    const third=await login('Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36')
    assert.equal((await (await call(laptop,'/api/devices/disconnect-others','POST',{})).json()).devices.length,1)
    assert.equal((await call(third,'/api/config')).status,401)
    assert.equal((await call(laptop,'/api/config')).status,200)
  }finally{
    for(const ws of sockets)ws.close()
    if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited}
    await rm(data,{recursive:true,force:true})
  }
})
