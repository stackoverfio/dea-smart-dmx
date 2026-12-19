import { test as base, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { demo } from '../test-support/demo.mjs'
import { openStorage } from '../server/storage.mjs'

/** Avvia un controller in simulazione con il rig demo, su porta libera e dati temporanei. */
async function startController() {
  const data=await mkdtemp(join(tmpdir(),'smart-dmx-ui-'))
  const storage=openStorage(join(data,'controller.sqlite'))
  const seed=storage.load(), rig=demo()
  // Distingui il rig di test dai profili Demo ritirati, rimossi al primo salvataggio.
  for(const f of rig.fixtures)if(f.demo&&f.id!=='smoke')f.manufacturer='Demo E2E'
  // Profili reali di serie (per il wizard) più quelli demo del rig.
  seed.config.fixtures=[...seed.config.fixtures.filter(f=>!rig.fixtures.some(d=>d.id===f.id)),...rig.fixtures]
  seed.config.projects[seed.config.active].patch=rig.projects.demo.patch
  seed.config.projects[seed.config.active].groups=rig.projects.demo.groups
  storage.save(seed.config,seed.revision)
  storage.close()
  const kiosk=join(data,'kiosk-token')
  await writeFile(kiosk,'k'.repeat(32))
  const child=spawn(process.execPath,['server/app.mjs'],
    {env:{...process.env,DMX_DATA:data,DMX_KIOSK_TOKEN:kiosk,DMX_PORT:'0',DMX_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']})
  let output=''
  child.stdout.on('data',v=>{output+=v})
  child.stderr.on('data',v=>{output+=v})
  const end=Date.now()+8000
  let found=null
  while(!found){
    if(child.exitCode!==null||Date.now()>end)throw new Error('Controller non avviato:\n'+output)
    found=output.match(/http:\/\/127\.0\.0\.1:(\d+)/)
    await sleep(30)
  }
  const key=(await readFile(join(data,'access-key'),'utf8')).trim()
  return {url:'http://127.0.0.1:'+found[1],key,log:()=>output,async stop(){
    child.kill()
    await new Promise(done=>child.exitCode!==null?done(null):child.once('exit',done))
    await rm(data,{recursive:true,force:true})
  }}
}

/** @typedef {{url:string,key:string,log:()=>string,stop:()=>Promise<void>}} Controller */
/** @typedef {import('@playwright/test').Fixtures<{app:import('@playwright/test').Page,errors:string[]},{controller:Controller},import('@playwright/test').PlaywrightTestArgs&import('@playwright/test').PlaywrightTestOptions,import('@playwright/test').PlaywrightWorkerArgs&import('@playwright/test').PlaywrightWorkerOptions>} UiFixtures */
/** @typedef {import('@playwright/test').PlaywrightTestArgs&import('@playwright/test').PlaywrightTestOptions&{app:import('@playwright/test').Page,errors:string[]}} TestArgs */
/** @typedef {import('@playwright/test').PlaywrightWorkerArgs&import('@playwright/test').PlaywrightWorkerOptions&{controller:Controller}} WorkerArgs */
/** @type {import('@playwright/test').TestType<TestArgs,WorkerArgs>} */
export const test=/** @type {any} */(base.extend(/** @type {UiFixtures} */({
  controller:[async({},use)=>{
    const controller=await startController()
    await use(controller)
    await controller.stop()
  },{scope:'worker'}],
  errors:async({page},use)=>{
    /** @type {string[]} */
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    page.on('console',message=>{if(message.type()==='error'&&!message.text().startsWith('Failed to load resource'))errors.push(message.text())})
    page.on('response',response=>{if(response.status()>=400)errors.push(response.status()+' '+response.request().method()+' '+new URL(response.url()).pathname+' '+(response.request().postData()??'').slice(0,160)+' @'+page.url().split('#')[1])})
    await use(errors)
  },
  app:async({page,controller,errors},use)=>{
    await page.goto(controller.url+'/')
    await page.getByLabel('Password o chiave del server').fill(controller.key)
    await page.getByRole('button',{name:'Accedi'}).click()
    await expect(page.locator('#mode-label')).toHaveText('SIMULAZIONE')
    errors.length=0 // i 401 prima dell'accesso sono attesi
    await use(page)
    expect(errors,'errori nella console del browser').toEqual([])
  }
})))
export { expect }
