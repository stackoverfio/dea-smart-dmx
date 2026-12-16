import test from 'node:test'
import assert from 'node:assert/strict'
import { clockSource, clockStatus } from '../public/clock-settings.mjs'
import { deckOptions, detectedXdj, djLinkState, isXdjInterface } from '../public/djlink-settings.mjs'

test('la sorgente del clock è una sola, anche con config salvate prima', () => {
  assert.equal(clockSource({source:'manual'},{follow:true}),'pioneer')
  assert.equal(clockSource({source:'simulation'},{follow:false}),'simulation')
  assert.equal(clockSource({source:'manual'},undefined),'manual')
})

test('la riga di stato dice chi guida il clock', () => {
  const djLink={selected:'a',selectedByMidi:true,devices:[{key:'a',player:2}]}
  assert.equal(clockStatus({bpm:126,source:'djlink'},djLink,{follow:true},false),'Pioneer · Deck 2 · 126.0 BPM · scelto dai fader')
  assert.match(clockStatus({bpm:126,source:'held'},djLink,{follow:true},false),/Segnale Pioneer perso · Tengo 126\.0 BPM/)
  assert.equal(clockStatus({bpm:124,source:'manual'},null,{follow:true},false),'Pioneer in attesa di beat validi · Clock interno a 124.0 BPM')
  assert.equal(clockStatus({bpm:124,source:'tap'},null,{follow:false},true),'TAP · 124.0 BPM · Premi Salva impostazioni per applicare')
})

test('il deck automatico usa i fader e i deck manuali restano disponibili', () => {
  const html=deckOptions([{player:3}],0)
  assert.match(html,/value="0" selected>Automatico · fader MIDI/)
  assert.match(html,/value="3">Deck 3/)
})

test('la porta USB della XDJ-XZ si riconosce dal MAC anche se cambia nome', () => {
  assert.equal(isXdjInterface({mac:'C8:3D:FC:11:72:D1'}),true)
  assert.equal(isXdjInterface({mac:'dc:a6:32:00:00:01'}),false)
  const interfaces=[{name:'eth0',mac:'dc:a6:32:00:00:01',eligible:true},
    {name:'eth2',mac:'c8:3d:fc:11:72:d1',eligible:true}]
  assert.equal(detectedXdj(interfaces)?.name,'eth2')
  assert.equal(detectedXdj([{...interfaces[1],eligible:false}]),null)
})

test('la diagnosi dice cosa fare in italiano', () => {
  assert.deepEqual(djLinkState({state:'missing'},null,null),['XDJ‑XZ non trovata','Controlla il cavo USB e che la console sia accesa.'])
  assert.equal(djLinkState({state:'listening',carrier:false},null,null)[0],'Interfaccia presente ma senza collegamento')
  assert.equal(djLinkState({state:'listening',packetAgeMs:null},null,null)[0],'Collegato · Nessun pacchetto dalla console')
  assert.equal(djLinkState({state:'listening',packetAgeMs:20},{source:'djlink'},{player:1})[0],'Clock agganciato · Deck 1')
  assert.match(djLinkState({state:'listening',packetAgeMs:20},{source:'manual'},{player:1})[1],/Impostazioni → Clock/)
})
