import test from 'node:test'
import assert from 'node:assert/strict'
import { addressCheck, freeRanges } from '../public/patch-dmx.mjs'

const profile={id:'p',modes:[{id:'m',name:'9CH',footprint:9,channels:[]}]}
const fixture=(id,address,universe=1)=>({id,name:'Faro '+id,profile:'p',mode:'m',universe,address})
const state=patch=>({config:{active:'a',fixtures:[profile],projects:{a:{patch}}}})

test('I canali liberi si leggono come intervalli',()=>{
  assert.deepEqual(freeRanges([]),[[1,512]])
  assert.deepEqual(freeRanges([{address:10,size:9},{address:1,size:9}]),[[19,512]])
  assert.deepEqual(freeRanges([{address:5,size:4},{address:20,size:493}]),[[1,4],[9,19]])
})

test('La verifica indirizzo segnala sovrapposizioni, uscita dai 512 e primo libero',()=>{
  const s=state([fixture('a',1),fixture('b',10),fixture('c',1,2)])
  assert.equal(addressCheck(s,fixture('new',19)).ok,true)
  const overlap=addressCheck(s,fixture('new',5))
  assert.equal(overlap.ok,false)
  assert.deepEqual(overlap.conflicts.map(f=>f.id),['a','b'])
  assert.equal(overlap.firstFree,19)
  assert.equal(addressCheck(s,fixture('new',505)).outside,true)
  assert.equal(addressCheck(s,{...fixture('a',1)}).ok,true,'il faro non è in conflitto con se stesso')
  assert.equal(addressCheck(s,fixture('new',1,3)).ok,true,'universi separati')
})
