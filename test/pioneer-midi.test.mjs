import test from 'node:test'
import assert from 'node:assert/strict'
import { pioneerInputs } from '../server/pioneer-midi.mjs'

test('La lista MIDI accetta soltanto ingressi XDJ-XZ distinguibili dal nome',()=>{
  const lines=[
    'Dir Device    Name',
    'IO  hw:3,0,0  XDJ-XZ (2) MIDI 1',
    'I   hw:4,0,0  XDJ-XZ (1) MIDI 1',
    ' O  hw:5,0,0  XDJ-XZ uscita',
    'IO  hw:6,0,0  Controller diversa',
    'IO  hw:7,0,0  XDJ-XZ doppia',
    'IO  hw:8,0,0  XDJ-XZ doppia'
  ]
  assert.deepEqual(pioneerInputs(lines.join('\n')),[
    {name:'XDJ-XZ (2) MIDI 1',port:'hw:3,0,0'},{name:'XDJ-XZ (1) MIDI 1',port:'hw:4,0,0'}
  ])
})
