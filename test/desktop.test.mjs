import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openStorage } from '../server/storage.mjs'

test('Desktop offline, accesso monouso, blocco seconda istanza, EOF e riavvio', {timeout:25000}, async t=>{
  const data=await mkdtemp(join(tmpdir(),'DEA test '))
  const runtime=process.env.DESKTOP_RUNTIME
  const children=new Set()
  t.after(async()=>{
    for(const child of children)child.stdin.end()
    await Promise.all([...children].map(child=>once(child,'exit')))
    await rm(data,{recursive:true,force:true})
  })
  function launch(){
    const node=runtime?resolve(runtime,process.platform==='win32'?'node.exe':'node'):process.execPath
    const child=spawn(node,['desktop/controller.mjs',data],{
      cwd:runtime||process.cwd(),env:{...process.env,PATH:'',DMX_HOST:'0.0.0.0',DMX_PORT:'1'}
    })
    children.add(child)
    child.on('exit',()=>children.delete(child))
    child.stderr.resume()
    return child
  }
  async function start(){
    const child=launch()
    const lines=createInterface({input:child.stdout})
    for await(const line of lines){
      const {desktop}=JSON.parse(line)
      if(!desktop)continue
      const {origin}=new URL(desktop)
      assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
      assert.equal((await fetch(origin+'/api/status')).status,401)
      const login=await fetch(desktop,{redirect:'manual'})
      const cookie=login.headers.get('set-cookie').split(';')[0]
      assert.equal((await fetch(desktop,{redirect:'manual'})).headers.get('set-cookie'),null)
      const headers={cookie,'Content-Type':'application/json'}
      const state=await (await fetch(origin+'/api/status',{headers})).json()
      assert.equal(state.net.mode,'simulation')
      assert.equal(state.blackout,true)
      const blocked=await fetch(origin+'/api/command',{method:'POST',headers,
        body:JSON.stringify({command:{type:'mode',value:'live',arm:true}})})
      assert.match((await blocked.json()).error,/sola simulazione/)
      return child
    }
    assert.fail('Controller non avviato')
  }
  async function stop(child){
    const ended=once(child,'exit')
    child.stdin.end()
    assert.equal((await ended)[0],0)
  }
  const first=await start()
  const key=await readFile(join(data,'access-key'),'utf8')
  assert.notEqual((await once(launch(),'exit'))[0],0)
  await stop(first)
  const db=openStorage(join(data,'controller.sqlite'))
  const {config,revision}=db.load()
  config.projects[config.active].name='Desktop test'
  db.save(config,revision)
  db.close()
  await stop(await start())
  assert.equal(await readFile(join(data,'access-key'),'utf8'),key)
  const check=openStorage(join(data,'controller.sqlite'))
  assert.equal(check.load().config.projects[config.active].name,'Desktop test')
  check.close()
})
