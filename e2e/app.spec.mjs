import { test, expect } from './controller.mjs'

const pages=['live2','live','livesim','shows','patch','calibration','stage','smart','presets','fixtures','settings','simulator','pi']

test('Tutte le pagine si aprono senza errori',async({app})=>{
  for(const page of pages){
    await app.goto(app.url().split('#')[0]+'#'+page)
    await expect(app.locator('#app')).not.toBeEmpty()
    await expect(app.locator('#mode-label'),page).toHaveText('SIMULAZIONE')
  }
})

test('Il BPM impostato arriva al controller e resta dopo il ricaricamento',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#live')
  const bpm=app.locator('#bpm')
  await bpm.fill('131')
  await bpm.press('Enter')
  await bpm.blur()
  await expect(bpm).toHaveValue('131.0')
  await app.reload()
  await expect(app.locator('#bpm')).toHaveValue('131.0')
})

test('Nella Live un colore toccato a mano si rilascia con Reset override',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#live2')
  // Senza la vecchia vista Manuale la Live ha subito il controllo: nessun banner da sbloccare.
  await expect(app.locator('.v2-pad').first()).toBeVisible()
  await expect(app.locator('.desk-banner')).toHaveCount(0)
  await expect(app.locator('nav a[href="#live"]')).toHaveCount(0)
  const release=app.locator('#v2-release-manual')
  await expect(release).toBeDisabled()
  await app.locator('[data-act=v2-tab][data-value=colors]').click()
  await app.locator('[data-act=v2-quick-color]').first().click()
  await expect(release).toBeEnabled()
  await expect(release).toHaveAccessibleName('Reset override')
  expect(await release.evaluate(node=>{
    const tabs=node.nextElementSibling.getBoundingClientRect(), box=node.getBoundingClientRect()
    return box.bottom<=tabs.top&&Math.abs(box.width-tabs.width)<2
  })).toBe(true)
  await release.click()
  await expect(release).toBeDisabled()
})

test('La Live è sempre affiancata con pad quadrati e senza Smart Show',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#live2')
  await expect(app.locator('.live-v2.live-split')).toBeVisible()
  await expect(app.locator('[data-act=live-split]')).toHaveCount(0)
  const box=await app.locator('.v2-pad').first().boundingBox()
  if(!box)throw new Error('pad non visibile')
  expect(Math.abs(box.width-box.height)).toBeLessThan(2)
  await expect(app.locator('nav a[href="#smart"]')).toHaveCount(0)
  await expect(app.locator('[data-act=smart-toggle]')).toBeHidden()
})

test('Il patch mostra i fari del rig',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#patch')
  await expect(app.getByText('Spot 1').first()).toBeVisible()
})

test('Patch: una riga si riordina trascinando la maniglia',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#patch')
  const rows=app.locator('tr[data-patch-row]')
  const first=(await rows.nth(0).locator('td').nth(1).textContent())?.trim()
  // Si legge l'ordine inviato al controller senza salvarlo, così il rig resta uguale per i test successivi.
  /** @type {Promise<string[]>} */
  const sent=new Promise(resolve=>{app.route('**/api/config',route=>{
    const body=route.request().postDataJSON()
    resolve(body.config.projects[body.config.active].patch.map(f=>f.name))
    route.abort()
  })})
  const handle=rows.nth(0).locator('[data-patch-drag]')
  const target=await rows.nth(2).boundingBox()
  const box=await handle.boundingBox()
  if(!box||!target)throw new Error('righe non visibili')
  await app.mouse.move(box.x+box.width/2,box.y+box.height/2)
  await app.mouse.down()
  await app.mouse.move(box.x+box.width/2,target.y+target.height*.75,{steps:8})
  await app.mouse.up()
  expect((await sent)[2]).toBe(first)
  await app.unroute('**/api/config')
})

test('Patch: modifica, verifica indirizzo, griglia DMX e aggiunta fari',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#patch')
  await app.locator('[data-act=patch-edit]').first().click()
  const address=app.locator('[data-field="patch.address"]')
  await address.fill('15')
  await address.press('Tab')
  await expect(app.locator('#patch-address-check')).toContainText('Sovrapposto')
  await expect(app.locator('[data-act=patch-save]')).toBeDisabled()
  await app.locator('[data-act=patch-auto]').click()
  await expect(app.locator('[data-act=patch-save]')).toBeEnabled()
  await app.locator('[data-act=patch-display][data-value=dmx]').click()
  await expect(app.locator('.patch-free')).toContainText('Canali liberi')
  await app.locator('[data-act=batch-open]').click()
  await expect(app.locator('#batch-patch')).toBeVisible()
})

test('Wizard Crea show: patch guidato e calibrazione per gruppo',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#shows')
  await app.locator('[data-act=wizard-open]').click()
  await app.locator('[data-field="wizard.name"]').fill('Prova wizard')
  await app.locator('[data-field="wizard.0.profile"]').selectOption('amazon-moving-head-9ch')
  await app.locator('[data-field="wizard.0.count"]').fill('3')
  await app.locator('[data-act=wizard-next]').click()
  await expect(app.locator('[data-act=wizard-cal-head]')).toHaveCount(3)
  await app.locator('[data-act=wizard-cal-head]').nth(1).click()
  await expect(app.locator('.cal-targets h2')).toContainText('2 / 3')
  await app.locator('[data-act=wizard-next]').click()
  await expect(app.locator('[aria-current=step] span')).toHaveText('Stage')
})

test('Calibrazione: scelta di tutti i fari, strumenti e salvataggio della zona',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#calibration')
  await app.locator('[data-act=cal-add-all]').click()
  await expect(app.locator('[data-act=cal-add-all]')).toHaveAttribute('aria-pressed','true')
  await app.locator('[data-act=cal-tool][data-value=draw]').click()
  await app.locator('[data-act=cal-test]').click()
  await app.locator('[data-act=cal-stop]').click()
  await app.locator('[data-act=cal-save]').click()
  await expect(app.locator('#toast')).toContainText('Zona salvata')
})

test('Impostazioni: tutte le sezioni si aprono e il salvataggio funziona',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#settings')
  for(const section of ['network','pioneer','music','show','security','devices','updates']){
    await app.locator('[data-act=settings-section][data-value='+section+']').click()
    await expect(app.locator('[data-act=settings-section][data-value='+section+']')).toHaveAttribute('aria-pressed','true')
  }
  await app.locator('[data-act=settings-section][data-value=network]').click()
  await app.locator('[data-act=settings-save]').first().click()
  await expect(app.locator('#toast')).toContainText('Impostazioni salvate')
})

test('La latenza con il controller compare con il LED di stato',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#live2')
  await expect(app.locator('#latency')).toHaveAttribute('data-level',/good|slow|bad/,{timeout:8000})
  await expect(app.locator('#latency b')).toHaveText(/^\d+$/)
})

test('Modifica pad: un solo Salva con il nome del pad crea il pad',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#live2')
  await expect(app.locator('.v2-pad').first()).toBeVisible()
  await app.locator('.v2-section-head button:has-text("Modifica pad")').first().click()
  await app.locator('.v2-pad').first().click()
  await expect(app.locator('[data-act=v2-pad-save]')).toHaveCount(1)
  await app.locator('[data-field="live-pad.name"]').fill('Prova salva')
  await expect(app.locator('#v2-save-name')).toHaveText('Prova salva')
  await app.locator('[data-act=v2-pad-save]').click()
  await expect(app.locator('.v2-editor')).toHaveCount(0)
  await expect(app.locator('.v2-pad.has-look strong').first()).toHaveText('Prova salva')
})

test('Prestazioni Live conserva il campione quando si torna in Impostazioni',async({app})=>{
  const go=hash=>app.goto(app.url().split('#')[0]+'#'+hash)
  await go('settings')
  const developer=app.locator('[data-act=settings-section][data-value=developer]')
  await developer.click()
  await expect(app.locator('#dev-performance')).toHaveCount(0)
  await app.locator('[data-act=dev-mode]').click()
  await go('live2')
  await expect(app.locator('.v2-pad').first()).toBeVisible()
  const blackout=app.locator('[data-act=blackout]')
  await expect(blackout).toBeInViewport({ratio:1})
  await app.waitForTimeout(2500)
  await go('settings')
  await developer.click()
  const report=app.locator('#dev-performance')
  await expect(report).toContainText('FPS medi')
  await expect(report).toContainText(/WebSocket in ingresso[0-9,]+ kB\/s/)
  await expect(report).toContainText(/Messaggi scartati dal server0/)
})

test('Live incrementale si riallinea dopo una perdita di rete',async({app})=>{
  const root=app.url().split('#')[0]
  await app.goto(root+'#live2')
  await expect(app.locator('#latency b')).toHaveText(/^\d+$/)
  const slider=app.locator('#master')
  await slider.evaluate(el=>{
    const input=/** @type {HTMLInputElement} */(el)
    input.value='0.42'
    input.dispatchEvent(new Event('change',{bubbles:true}))
  })
  await expect.poll(async()=> (await (await app.request.get(root+'api/status?frames=0')).json()).master).toBe(.42)
  await app.evaluate(()=>window.dispatchEvent(new Event('offline')))
  await expect(app.locator('#connection-overlay')).toBeVisible()
  const changed=await app.request.post(root+'api/command',{data:{command:{type:'master',value:.63},view:'live2'}})
  expect(changed.ok()).toBe(true)
  await expect(app.locator('#connection-overlay')).toBeHidden({timeout:10000})
  await expect(slider).toHaveValue('0.63')
  await expect(app.locator('#latency b')).toHaveText(/^\d+$/)
})

test('Master lento conserva solo l’ultimo valore in attesa',async({app})=>{
  const sent=[]
  let resume=()=>{}
  const gate=new Promise(resolve=>{resume=()=>resolve(null)})
  await app.route('**/api/command',async route=>{
    const {command}=route.request().postDataJSON()
    if(command.type==='master'){
      sent.push(command.value)
      if(sent.length===1)await gate
    }
    await route.continue()
  })
  const setMaster=level=>app.locator('#master').evaluate((el,val)=>{
    const input=/** @type {HTMLInputElement} */(el)
    input.value=val
    input.dispatchEvent(new Event('change',{bubbles:true}))
  },level)
  try{
    await setMaster('0.11')
    await expect.poll(()=>sent).toEqual([.11])
    for(const level of ['0.22','0.33','0.44'])await setMaster(level)
    expect(sent).toEqual([.11])
  }finally{resume()}
  await expect.poll(()=>sent).toEqual([.11,.44])
  await expect.poll(async()=> (await (await app.request.get(new URL('/api/status?frames=0',app.url()).href)).json()).master).toBe(.44)
})
