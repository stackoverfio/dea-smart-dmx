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

test('Il patch mostra i fari del rig',async({app})=>{
  await app.goto(app.url().split('#')[0]+'#patch')
  await expect(app.getByText('Spot 1').first()).toBeVisible()
})
