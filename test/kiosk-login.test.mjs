import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import http from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'

async function startServer(env){
  const child=spawn(process.execPath,['server/app.mjs'],{env:{...process.env,DMX_PORT:'0',DMX_HOST:'127.0.0.1',...env},stdio:['ignore','pipe','pipe']})
  let output=''
  child.stdout.on('data',v=>{output+=v})
  child.stderr.on('data',v=>{output+=v})
  for(let i=0;i<150;i++){
    const found=output.match(/http:\/\/127\.0\.0\.1:(\d+)/)
    if(found)return {child,root:'http://127.0.0.1:'+found[1]}
    if(child.exitCode!==null)throw new Error(output)
    await sleep(30)
  }
  throw new Error('Server non avviato: '+output)
}

test('Kiosk: accesso automatico solo con il token dello schermo locale', {timeout:12000}, async()=>{
  const data=await mkdtemp(join(tmpdir(),'smart-dmx-kiosk-'))
  const tokenFile=join(data,'kiosk-token')
  const token='k'.repeat(32)
  let child
  try{
    const started=await startServer({DMX_DATA:data,DMX_KIOSK_TOKEN:tokenFile})
    child=started.child
    const go=(path,headers={})=>fetch(started.root+path,{redirect:'manual',headers})
    const probe=await fetch(started.root+'/health.svg')
    assert.equal(probe.headers.get('content-type'),'image/svg+xml')
    assert.ok([200,503].includes(probe.status))
    // Senza file del token il kiosk non è attivo: rimanda al login normale, nessun cookie.
    let res=await go('/kiosk?t='+token)
    assert.equal(res.status,303)
    assert.equal(res.headers.get('set-cookie'),null)
    await writeFile(tokenFile,token+'\n')
    res=await go('/kiosk?t='+'x'.repeat(32))
    assert.equal(res.headers.get('set-cookie'),null)
    const foreign=await new Promise((ok,fail)=>http.get(started.root+'/kiosk?t='+token,{headers:{Host:'smartdmx.local'}},r=>{r.resume();ok(r)}).on('error',fail))
    assert.equal(foreign.headers['set-cookie'],undefined,'host diverso da 127.0.0.1/localhost rifiutato')
    res=await go('/kiosk?t='+token)
    assert.equal(res.status,303)
    assert.equal(res.headers.get('location'),'/')
    const cookie=res.headers.get('set-cookie').split(';')[0]
    assert.equal((await fetch(started.root+'/api/config',{headers:{Cookie:cookie}})).status,200)
    // Un secondo accesso sostituisce la sessione precedente dello schermo locale.
    const again=(await go('/kiosk?t='+token)).headers.get('set-cookie').split(';')[0]
    assert.notEqual(again,cookie)
    assert.equal((await fetch(started.root+'/api/config',{headers:{Cookie:cookie}})).status,401)
    const devices=await (await fetch(started.root+'/api/devices',{headers:{Cookie:again}})).json()
    assert.equal(devices.devices.filter(d=>d.name==='Schermo locale').length,1)
  }finally{
    child?.kill()
    if(child&&child.exitCode===null)await once(child,'exit')
    await rm(data,{recursive:true,force:true})
  }
})
