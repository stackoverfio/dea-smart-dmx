import test from 'node:test'
import assert from 'node:assert/strict'
import { pioneerInputs,midiDiagnostic } from '../server/pioneer-midi.mjs'

test('MIDI ALSA riconosce Pioneer DJ e spiega le porte assenti o ambigue',()=>{
  const row='IO  hw:2,0  Pioneer DJ XDJ-XZ MIDI 1\r\n'
  assert.deepEqual(pioneerInputs(row),[{port:'hw:2,0',name:'Pioneer DJ XDJ-XZ MIDI 1'}])
  assert.deepEqual(pioneerInputs(row+row),[])
  assert.deepEqual(pioneerInputs(row.replace('XDJ-XZ','XDJ-XZ2')),[])
  assert.match(midiDiagnostic('','Permission denied'),/Permessi/)
  assert.match(midiDiagnostic(row+row,''),/univoco/)
  assert.match(midiDiagnostic('Dir Device Name',''),/USB-B/)
})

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
