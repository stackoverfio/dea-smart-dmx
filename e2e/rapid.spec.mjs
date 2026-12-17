import { test, expect } from './controller.mjs'

// Il controller del test accetta soltanto connessioni locali e parte in simulazione.
test('Tutto On a 130 BPM con due Live e risposta OFF lenta',async({app,controller})=>{
  const seconds=Number(process.env.DMX_SOAK_SECONDS??0)
  const count=seconds?Math.ceil(seconds*130/60):4
  test.setTimeout(30000+seconds*1000)
  const second=await app.context().newPage()
  await second.goto(controller.url+'/#live2')
  await expect(second.locator('#latency b')).toHaveText(/^\d+$/)
  let client=''
  app.on('websocket',socket=>socket.on('framereceived',({payload})=>{
    const packet=JSON.parse(String(payload))
    if(packet.type==='hello')client=packet.value.id
  }))
  await app.reload()
  await expect.poll(()=>client).not.toBe('')
  const post=async command=>{
    const reply=await app.request.post(controller.url+'/api/command',{data:{client,view:'live2',command}})
    expect(reply.ok()).toBe(true)
    return reply.json()
  }
  const probe=action=>post({type:'liveTest',action})
  const first=await probe('start')
  expect(first.live).toBe(false)
  const sent=[]
  let delayed=false,finished=false,overlap=false
  await app.route('**/api/command',async route=>{
    const {command}=route.request().postDataJSON()
    if(command.type==='flash'){
      sent.push(command.value)
      if(command.value&&delayed&&!finished)overlap=true
      if(!command.value&&!delayed){
        delayed=true
        const response=await route.fetch()
        await new Promise(resolve=>setTimeout(resolve,550))
        finished=true
        await route.fulfill({response})
        return
      }
    }
    await route.continue()
  })
  let report
  try{
    await post({type:'blackout',value:false})
    const button=app.locator('.all-flash')
    await expect(button).toBeEnabled()
    await expect(second.locator('.all-flash')).toBeEnabled()
    await app.bringToFront()
    const box=await button.boundingBox()
    await app.mouse.move(box.x+box.width/2,box.y+box.height/2)
    const start=Date.now()
    for(let i=0;i<count;i++){
      await app.mouse.down()
      await app.waitForTimeout(80)
      await app.mouse.up()
      if(i%4===0)await probe('renew')
      await app.waitForTimeout(Math.max(100,start+(i+1)*60000/130-Date.now()))
    }
  }finally{
    report=(await probe('stop')).report
    await second.close()
  }
  console.log('Tutto On',report.flashes,'/',count,'· durata',report.duration,'ms · frame',report.frames.frames,'· jitter',report.frames.jitter)
  expect(report.restored).toBe(true)
  expect(overlap).toBe(true)
  expect(sent).toEqual(Array.from({length:count*2},(_,i)=>i%2===0))
  expect(report.flashes).toBe(count)
  expect(report.faults).toBe(0)
  expect(report.artnet.sent).toBe(0)
})

if(process.env.DMX_FULL_TEST==='1')test('Test Live completo in simulazione',async({app})=>{
  test.setTimeout(240000)
  await app.evaluate(()=>localStorage.setItem('smart-dmx-dev-mode','on'))
  await app.reload()
  await expect(app.locator('#latency b')).toHaveText(/^\d+$/)
  await app.locator('[data-act=v2-tab][data-value=colors]').click()
  await app.locator('[data-act=v2-quick-color]').first().click()
  await expect(app.locator('#v2-release-manual')).toBeEnabled()
  await app.screenshot({path:test.info().outputPath('live.png')})
  await app.locator('#v2-release-manual').click()
  await app.locator('[data-act=live-test]').click()
  await app.getByRole('button',{name:'Avvia test'}).click()
  const report=app.locator('#live-test-report')
  await expect(report).toBeVisible({timeout:220000})
  console.log(await report.innerText())
  await expect(report).toContainText('9 / 9')
  await expect(report).toContainText('Completato')
  await expect(report.locator('.live-test-failures')).toHaveCount(0)
})
