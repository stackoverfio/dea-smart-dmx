import test from 'node:test'
import assert from 'node:assert/strict'
import { BeatClock } from '../server/effects.mjs'
import { mixerClockDeck, mixerLevels } from '../server/pioneer-clock.mjs'

const decks=[{key:'one',player:1},{key:'two',player:2}]

test('Il mix conserva il deck vicino al centro e cambia con un vantaggio netto',()=>{
  assert.equal(mixerLevels({17:127}),null)
  const values={11:64,17:127,18:127,65:0,66:127}
  assert.equal(mixerClockDeck(decks,mixerLevels(values),'one').key,'one')
  assert.equal(mixerClockDeck(decks,mixerLevels({...values,11:94}),'one').key,'two')
  assert.equal(mixerClockDeck(decks,mixerLevels({...values,11:116,65:64}),'one').key,'one')
  assert.equal(mixerClockDeck(decks,mixerLevels({...values,17:0,18:0}),'one'),null)
})

test('La fase segue un beat DJ Link senza tornare indietro o saltare all’annuncio',()=>{
  const clock=new BeatClock(0,120,'djlink')
  const previous=clock.at(560)
  clock.followBeat(560,550)
  assert.equal(clock.at(560),previous)
  for(let t=570;t<=1060;t+=10)assert.ok(clock.at(t)>clock.at(t-10))
  assert.ok(Math.abs(clock.at(1060)-2.02)<1e-8)
  const priorTempoChange=clock.at(1090)
  clock.set(1090,126,'manual')
  assert.equal(clock.at(1090),priorTempoChange)
})
