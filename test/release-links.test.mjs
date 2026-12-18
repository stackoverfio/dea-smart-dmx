import {test} from 'node:test'
import assert from 'node:assert/strict'
import {render,update} from '../tools/release-links.mjs'

const asset=(tag_name,...names)=>({tag_name,assets:names.map(name=>({name,size:100,state:'uploaded'}))})
const pi='Smart-DMX-Raspberry.zip', exe='DEA-Smart-DMX-Windows-x64.exe'
const deb=rev=>asset('debian-v1.2.3-beta.1-r'+rev,'DEA-Debian-mini-PC-beta1-r'+rev+'.zip')

test('La tabella separa piattaforme, stabile e beta e confronta le revisioni numeriche',()=>{
  const table=render([deb(10),deb(9),asset('v1.0.0',pi),asset('windows-v2.0.0-beta.2',exe),
    asset('v1.0.1-beta.11',pi),asset('v1.0.1-beta.2',pi),asset('windows-v2.0.0',exe)])
  assert.match(table,/rev\. 10/)
  assert.match(table,/v1\.0\.1-beta\.11/)
  assert.match(table,/1\.0\.0 stabile/)
  assert.match(table,/windows-v2\.0\.0\//)
  assert.doesNotMatch(table,/rev\. 9|beta\.2/)
  assert.match(table,/macOS \| Coming soon/)
})

test('Ignora le bozze e i file mancanti, incompleti o estranei',()=>{
  const pending=asset('windows-v3.0.0',exe)
  pending.assets[0].state='starter'
  const table=render([{...asset('windows-v4.0.0',exe),draft:true},pending,asset('windows-v2.0.0',pi),
    asset('windows-v1.0.0',exe),asset('windows-v8.0.0](url)',exe),asset('debian-v1.0.0-r1','dea-smart-dmx_1.0.0-1_amd64.deb')])
  assert.match(table,/windows-v1\.0\.0/)
  assert.doesNotMatch(table,/windows-v[2348]/)
  assert.match(table,/Pacchetto .deb/)
  assert.throws(()=>render([]))
})

test('macOS sostituisce Coming soon con i download disponibili',()=>{
  const table=render([asset('macos-v1.0.0-beta.1','DEA-Smart-DMX-Mac-AppleSilicon.dmg','DEA-Smart-DMX-Mac-Intel.dmg')])
  assert.match(table,/macOS .*Apple Silicon.*Intel/)
})

test('Scrittura idempotente limitata alla tabella con delimitatori univoci',()=>{
  const start='<!-- releases:start -->',end='<!-- releases:end -->'
  const before='Testo\r\n'+start+'\r\nvecchio\r\n'+end+'\r\nFine'
  const after=update(before,'A\nB')
  assert.equal(after,before.replace('vecchio','A\r\nB'))
  assert.equal(update(after,'A\nB'),after)
  for(const text of ['',end+start,start+before,before+end])assert.throws(()=>update(text,'x'))
})
