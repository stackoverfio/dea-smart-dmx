import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { makePassword, matchesPassword } from '../server/password.mjs'

test('Personal passwords are salted and verify independently from the recovery key',async()=>{
  const text='password lunga di prova'
  const first=await makePassword(text), second=await makePassword(text)
  assert.notEqual(first.salt,second.salt)
  assert.notEqual(first.hash,second.hash)
  assert.equal(await matchesPassword(text,first),true)
  assert.equal(await matchesPassword('password non corretta',first),false)
  await assert.rejects(makePassword('breve'),/12 a 128/)
})

test('Password login, recovery-key access, persistence and CLI reset with session revocation',{timeout:20000},async()=>{
  const data=await mkdtemp(join(tmpdir(),'dmx-password-'))
  let server,base
  async function startServer(){
    server=spawn(process.execPath,['server/app.mjs'],{env:{...process.env,DMX_DATA:data,DMX_HOST:'127.0.0.1',DMX_PORT:'0'},stdio:['ignore','pipe','pipe']})
    base=await new Promise((ok,fail)=>{
      server.stdout.once('data',bytes=>{
        try{ok(JSON.parse(String(bytes)).url)}
        catch(error){fail(error)}
      })
      server.once('error',fail)
      server.once('exit',code=>fail(new Error('Server terminato: '+code)))
    })
  }
  async function stopServer(){
    if(server?.exitCode===null&&server.signalCode===null){const exited=once(server,'exit');server.kill();await exited}
  }
  const login=key=>fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})})
  const getCookie=response=>response.headers.get('set-cookie').split(';')[0]
  const read=cookie=>fetch(base+'/api/config',{headers:{cookie}})
  const set=(cookie,current,password)=>fetch(base+'/api/auth/password',{method:'PUT',headers:{cookie,'Content-Type':'application/json'},
    body:JSON.stringify({current,password})})
  const first='Prima password di prova 1'
  const second='Seconda password di prova 2'
  try{
    await startServer()
    const key=(await readFile(join(data,'access-key'),'utf8')).trim()
    const keyCookie=getCookie(await login(key))
    assert.deepEqual((await (await read(keyCookie)).json()).auth,{passwordConfigured:false})
    assert.equal((await set(keyCookie,'errata',first)).status,401)
    assert.equal((await set(keyCookie,key,key)).status,400)
    assert.deepEqual(await (await set(keyCookie,key,first)).json(),{passwordConfigured:true})
    const firstCookie=getCookie(await login(first))
    const snapshot=await (await read(firstCookie)).json()
    assert.equal(snapshot.auth.passwordConfigured,true)
    assert.equal(JSON.stringify(snapshot).includes(first),false)
    await stopServer()
    await startServer()
    const persistentCookie=getCookie(await login(first))
    const secondSession=getCookie(await login(first))
    const recoveryCookie=getCookie(await login(key))
    assert.equal((await set(persistentCookie,first,second)).status,200)
    assert.equal((await read(persistentCookie)).status,200)
    assert.equal((await read(secondSession)).status,401)
    assert.equal((await login(first)).status,401)
    const secondCookie=getCookie(await login(second))
    const reset=await promisify(execFile)(process.execPath,['server/reset-password.mjs','--data',data])
    assert.match(reset.stdout,/Password azzerata/)
    assert.equal((await read(persistentCookie)).status,401)
    assert.equal((await read(secondCookie)).status,401)
    assert.equal((await login(second)).status,401)
    assert.equal((await (await read(recoveryCookie)).json()).auth.passwordConfigured,false)
    assert.equal((await login(key)).status,200)
  }finally{
    await stopServer()
    await rm(data,{recursive:true,force:true})
  }
})
