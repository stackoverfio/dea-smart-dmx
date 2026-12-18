import {test,expect} from '@playwright/test'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join,resolve } from 'node:path'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { existsSync } from 'node:fs'

test('Desktop Manager, QR offline, sessione remota e ritorno dalla Live',async({page,browser},info)=>{
  test.skip(process.platform!=='win32'||info.project.name!=='desktop'||!existsSync('desktop/node_modules/qrcode-generator'),'Test Desktop Windows con dipendenze del Manager')
  const temp=await mkdtemp(join(tmpdir(),'dea-manager-'))
  const runtime=process.env.DESKTOP_RUNTIME
  const node=runtime?resolve(runtime,'node.exe'):process.execPath
  const child=spawn(node,['--import','./test-support/desktop-adapters.mjs',resolve(runtime||'.','desktop/controller.mjs'),temp])
  const ended=once(child,'exit')
  child.stderr.resume()
  const peer=await browser.newPage()
  const blocker=createServer()
  try{
    blocker.listen(0,'127.0.0.2')
    await once(blocker,'listening')
    const address=blocker.address()
    if(!address||typeof address==='string')throw new Error('Porta test non disponibile')
    let url=''
    for await(const line of createInterface({input:child.stdout})){
      url=JSON.parse(line).desktop
      if(url)break
    }
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto(url)
    await expect(page.locator('#health')).toHaveText('Attivo')
    await expect(page.locator('#discovery')).toBeHidden()
    await page.locator('#output').selectOption({index:1})
    await page.locator('#advanced summary').click()
    await page.locator('#separateDiscovery').check()
    await expect(page.locator('#discovery')).toHaveValue(await page.locator('#output').inputValue())
    await page.locator('#discovery').selectOption({index:0})
    await page.locator('#save').click()
    await expect(page.locator('#save')).toBeDisabled()
    await expect(page.locator('#notice')).toContainText('salvato')
    await page.reload()
    await expect(page.locator('#discovery')).toBeVisible()
    await expect(page.locator('#discovery')).toHaveValue('')
    await page.locator('#separateDiscovery').uncheck()
    await expect(page.locator('#discovery')).toBeHidden()
    await page.locator('#control').selectOption({index:1})
    await page.locator('#port').fill(String(address.port))
    await page.locator('#save').click()
    await expect(page.locator('#notice')).toContainText('salvato')
    await expect(page.locator('#scan')).toBeEnabled()
    const enable=async()=>{
      await page.locator('#toggle').click()
      await page.locator('#proceed').click()
    }
    await enable()
    await expect(page.locator('#notice')).toContainText('occupata')
    blocker.close()
    await enable()
    await expect(page.locator('#qr')).toHaveAttribute('src',/^data:image\/gif;base64,/)
    await page.locator('#pair').click()
    await expect(page.locator('#code')).toHaveText(/^\d{8} /)
    const code=(await page.locator('#code').innerText()).slice(0,8)
    const origin='http://127.0.0.2:'+address.port
    await expect(page.locator('#url')).toHaveText(origin)
    await peer.goto(origin)
    await peer.getByLabel('Password o chiave del server').fill(code)
    await peer.getByRole('button',{name:'Accedi'}).click()
    await expect(peer.locator('#mode-label')).toHaveText('SIMULAZIONE')
    await expect(peer.getByRole('link',{name:'Hardware',exact:true})).toBeVisible()
    await expect(peer.getByRole('link',{name:'LiveSim',exact:true})).toHaveAttribute('target','_blank')
    expect((await peer.request.get(origin+'/desktop/state')).status()).toBe(403)
    expect(await peer.evaluate(async()=> (await fetch('/api/updates/check',{method:'POST'})).status)).toBe(403)
    await peer.getByRole('link',{name:'Impostazioni',exact:true}).click()
    await peer.locator('[data-act=settings-section][data-value=updates]').click()
    await expect(peer.locator('#update-status')).toContainText('console locale di Windows')
    await expect(peer.locator('#update-channel')).toHaveCount(0)
    expect((await peer.request.post(origin+'/api/login',{data:{key:code}})).status()).toBe(401)
    await expect(page.locator('#count')).toHaveText('1 online')
    await page.screenshot({path:info.outputPath('manager.png')})
    await page.locator('[data-revoke]').click()
    await page.locator('#proceed').click()
    await expect(page.locator('#count')).toHaveText('0 online')
    await page.locator('#toggle').click()
    await expect(page.locator('#lan')).toHaveText('Disattivato')
    await page.getByText('Apri console Live').click()
    await expect(page.locator('#mode-label')).toHaveText('SIMULAZIONE')
    const sim=page.getByRole('link',{name:'LiveSim',exact:true})
    await sim.click()
    await expect(page.locator('#beam-canvas')).toBeVisible()
    await expect(page.locator('#beam-blackout')).toBeVisible()
    await page.getByRole('link',{name:'Controllo live'}).click()
    await expect(page.locator('#v2-pads')).toBeVisible()
    expect(page.context().pages()).toHaveLength(1)
    await page.getByRole('link',{name:'Hardware',exact:true}).click()
    await expect(page.getByRole('heading',{name:'Hardware',exact:true})).toBeVisible()
    await expect(page.locator('#app')).not.toContainText('Raspberry Pi')
    await expect(page.locator('[data-act=pi-power]')).toHaveCount(0)
    await page.getByRole('link',{name:'Impostazioni',exact:true}).click()
    await page.locator('[data-act=settings-section][data-value=updates]').click()
    await expect(page.getByText('Aggiornamenti Windows',{exact:true})).toBeVisible()
    await expect(page.locator('#update-status')).toContainText('windows-v')
    await expect(page.locator('#update-file')).toHaveCount(0)
    await expect(page.getByText('Controlla ora',{exact:true})).toBeVisible()
    await page.getByText('Desktop Manager').click()
    await expect(page.locator('#health')).toHaveText('Attivo')
    expect(errors).toEqual([])
  }finally{
    if(blocker.listening)blocker.close()
    await peer.close()
    child.stdin.end()
    await ended
    await rm(temp,{recursive:true,force:true})
  }
})
