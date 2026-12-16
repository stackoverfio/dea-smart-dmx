import test from 'node:test'
import assert from 'node:assert/strict'
import { demo } from '../test-support/demo.mjs'
import { patchView, settingsView, fixtureView } from '../public/pages.mjs'

const state=(mode,extra={})=>{
  const config=demo()
  return {config,revision:1,status:{net:{mode}},groups:['all'],desk:{view:'live'},...extra}
}

test('Con Art-Net acceso i campi del patch sono bloccati con motivo e pulsante, il nome resta modificabile',()=>{
  const draft=s=>structuredClone(s.config.projects.demo.patch[0])
  const live=state('live'); live.patchDraft=draft(live)
  const html=patchView(live)
  assert.match(html,/<fieldset class="live-lock" disabled>.*data-field="patch.address"/s)
  assert.match(html,/Art-Net acceso: il patch .* si modifica ad Art-Net spento/)
  assert.match(html,/data-act="artnet-toggle"/)
  assert.doesNotMatch(html,/<fieldset[^>]*disabled>[^]*data-field="patch.name"[^]*<\/fieldset>/)
  assert.doesNotMatch(html,/data-act="patch-copy"/)
  const sim=state('simulation'); sim.patchDraft=draft(sim)
  assert.doesNotMatch(patchView(sim),/live-lock/)
})

test('Con Art-Net acceso destinazione e profili usati sono bloccati, la discovery no',()=>{
  const html=settingsView(state('live'))
  assert.match(html,/<fieldset class="live-lock" disabled>.*data-field="settings.ip".*<\/fieldset>/s)
  assert.match(html.slice(html.indexOf('</fieldset>')),/data-field="settings.discovery"/)
  const live=state('live'); live.fixtureDraft=structuredClone(live.config.fixtures[0])
  assert.match(fixtureView(live),/data-act="fixture-save"[^>]*disabled/)
  const unused=state('live'); unused.fixtureDraft={...structuredClone(unused.config.fixtures[0]),id:'nuovo'}
  assert.doesNotMatch(fixtureView(unused),/live-lock-note/)
})
