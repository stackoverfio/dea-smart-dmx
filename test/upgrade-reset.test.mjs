import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { connect } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'

async function waitFor(fn,timeout=4500) {
  const end=Date.now()+timeout
  while(Date.now()<end){
    const value=await fn()
    if(value)return value
    await sleep(30)
  }
  throw new Error('Timeout attendendo la condizione')
}

async function rejectedUpgrade(port,headers) {
  const socket=connect(port,'127.0.0.1')
  await once(socket,'connect')
  socket.write('GET /ws HTTP/1.1\r\nHost: 127.0.0.1:'+port+'\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'+
    headers+'\r\n')
  await once(socket,'data')
  socket.resetAndDestroy()
}

test('Un upgrade WebSocket rifiutato e poi resettato dal client non fa uscire il server', {timeout:12000}, async()=>{
  const data=await mkdtemp(join(tmpdir(),'smart-dmx-upgrade-'))
  let child
  try{
    child=spawn(process.execPath,['server/app.mjs'],{env:{...process.env,DMX_DATA:data,DMX_PORT:'0',DMX_HOST:'127.0.0.1'},
      stdio:['ignore','pipe','pipe']})
    let output=''
    child.stdout.on('data',v=>{output+=v})
    child.stderr.on('data',v=>{output+=v})
    const port=Number((await waitFor(()=>output.match(/http:\/\/127\.0\.0\.1:(\d+)/)||
      (child.exitCode!==null&&Promise.reject(new Error(output)))))[1])
    for(let i=0;i<5;i++){
      await rejectedUpgrade(port,'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n')
    }
    await sleep(300)
    assert.equal(child.exitCode,null,output)
    assert.equal((await fetch('http://127.0.0.1:'+port+'/api/config')).status,401)
  }finally{
    if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited}
    await rm(data,{recursive:true,force:true})
  }
})
