import { button, escape, field, getProject, panel } from './ui.mjs'
import { interfaceLabels } from './host-view.mjs'

export const djLinkDefaults={interface:'',follow:false,player:0,midiInput:'',midiClock:false}

// Prefisso MAC Pioneer DJ: la XDJ-XZ via USB crea un'interfaccia Ethernet con questo prefisso,
// anche quando Linux le assegna un nome diverso (eth1, eth2…).
export const isXdjInterface=info=>/^c8:3d:fc:/i.test(info?.mac??'')

export function detectedXdj(interfaces){
  return interfaces.find(info=>info.eligible&&isXdjInterface(info))??null
}

export function djLinkInterfaceOptions(interfaces,selected,mac){
  if(mac)selected=interfaces.find(info=>info.mac?.toLowerCase()===mac.toLowerCase())?.name??mac
  const option=(value,label,disabled=false)=>'<option value="'+escape(value)+'"'+(selected===value?' selected':'')+
    (disabled?' disabled':'')+'>'+escape(label)+'</option>'
  return option('','Ricezione disattivata')+option('auto-xdj','Automatica · XDJ-XZ USB')+interfaces.map(info=>{
    const address=info.addresses.find(a=>a.family==='IPv4')?.cidr
    const label=[info.name,isXdjInterface(info)?'XDJ‑XZ':'',interfaceLabels[info.role],address,info.speed?info.speed+' Mbit/s':'',info.carrier===false?'Link assente':'']
    return option(info.name,label.filter(Boolean).join(' · '),!info.eligible)
  }).join('')+(selected&&selected!=='auto-xdj'&&!interfaces.some(info=>info.name===selected)?
    option(selected,selected+' · Interfaccia assente',true):'')
}

export function deckOptions(devices,selected){
  const players=new Map([[1,'Deck 1'],[2,'Deck 2']])
  for(const device of devices)if(device.player>2&&device.player<=6)players.set(device.player,'Deck '+device.player)
  if(selected&&!players.has(selected))players.set(selected,'Dispositivo '+selected)
  return [[0,'Automatico · fader MIDI'],...[...players].sort(([a],[b])=>a-b)].map(([id,label])=>
    '<option value="'+id+'"'+(id===selected?' selected':'')+'>'+escape(label)+'</option>').join('')
}

function detectedHint(s,link){
  if(link.interface||link.interfaceMac)return ''
  const xdj=detectedXdj(s.host?.interfaces??[])
  return xdj?'<p class="empty" id="djlink-detected"><strong>XDJ‑XZ rilevata su '+escape(xdj.name)+'</strong> '+
    button('djlink-use-detected','Usa questa',{value:xdj.name,className:'ghost'})+'</p>':''
}

export function djLinkSettings(s){
  const link=s.djLinkDraft??getProject(s).djLink??djLinkDefaults
  return panel('Pro DJ Link · sola ricezione','link',
    '<p class="empty">Collega la XDJ‑XZ via USB: lo stesso cavo porta Pro DJ Link e MIDI. '+
    'La sorgente del clock e il deck da seguire si scelgono in <strong>Impostazioni → Clock</strong>.</p>'+
    detectedHint(s,link)+
    field('Interfaccia di ascolto','<select id="djlink-interfaces" data-field="djlink.interface" aria-label="Interfaccia di ascolto">'+
      djLinkInterfaceOptions(s.host?.interfaces??[],link.interface,link.interfaceMac)+'</select>')+
    '<div id="djlink-detail"></div>')
}

const seconds=age=>age==null?'—':(age/1000).toFixed(1)+' s fa'
const yesNo=value=>value==null?'—':value?'Sì':'No'
const bpm=value=>value?.toFixed(2)??'—'
const pitchFormat=new Intl.NumberFormat('it-IT',{
  style:'percent',signDisplay:'exceptZero',minimumFractionDigits:2,maximumFractionDigits:2
})
const pitch=value=>value==null?'—':pitchFormat.format(value-1)
const intervalLabels=['Prossimo beat','Fra 2 beat','Prossima misura','Fra 4 beat','Fra 2 misure','Fra 8 beat']
function deviceFields(fields,className=''){
  return '<dl class="djlink-fields '+className+'">'+fields.map(([label,value])=>
    '<div><dt>'+escape(label)+'</dt><dd>'+escape(value??'—')+'</dd></div>').join('')+'</dl>'
}

function deviceCard(device,selected){
  const role=device.player<=6?'Deck '+device.player:device.player===33?'Mixer · 33':'Dispositivo '+device.player
  const beat=device.beat==null?'—':device.beat+'/4'
  const statusLabel=device.bpm==null?'In attesa di BPM':device.bpmFresh?'BPM recente':'Ultimo BPM ricevuto'
  const source=device.bpmSource==='status'?'Stato deck':device.bpmSource==='beat'?'Beat':null
  const onAirSource=device.onAirSource==='mixer'?' · Mixer':device.onAirSource==='status'?' · Deck':''
  const statusAge=device.statusAgeMs==null?'—':seconds(device.statusAgeMs)+(device.statusFresh?'':' · Scaduto')
  const counts=device.ports
  return '<article class="djlink-device'+(selected?' selected':'')+'">'+
    '<div class="djlink-device-head"><div><strong>'+escape(role)+'</strong><small>'+
    escape([device.name,device.ip].filter(Boolean).join(' · '))+'</small></div>'+
    '<small>'+escape(selected?'Selezionato':statusLabel)+'</small></div>'+
    deviceFields([['BPM effettivi',bpm(device.bpm)],['BPM del brano',bpm(device.trackBpm)],
      ['Pitch',pitch(device.pitch)],['Battuta',beat]],'djlink-tempo')+
    deviceFields([['Fonte BPM',source?source+(device.bpmFresh?'':' · Scaduto'):null],['Ultimo pacchetto',seconds(device.ageMs)],
      ['Ultimo beat',seconds(device.beatAgeMs)],['Ultimo stato',statusAge],
      ['On Air',yesNo(device.onAir)+onAirSource],['Tempo Master',yesNo(device.master)],
      ['Play',yesNo(device.playing)],['Sync',yesNo(device.sync)],
      ['Passaggio Master',device.handoff?'Deck '+device.handoff:null],
      ['Beat nel brano',device.trackBeat],['Beat al prossimo cue',device.nextCue],
      ['Annunci / Beat / Stati',counts?[counts[50000],counts[50001],counts[50002]].join(' / '):null]])+
    (device.active&&device.intervals?.some(value=>value!==null)?
      '<small class="djlink-interval-label">Intervalli dall’ultimo beat</small>'+
      deviceFields(intervalLabels.map((label,i)=>[label,device.intervals[i]==null?null:device.intervals[i]+' ms'])):'')+
    '</article>'
}
// Stato e cosa fare, in parole semplici.
const names={idle:['Nessuna interfaccia scelta','Collega la XDJ‑XZ via USB, scegli l’interfaccia e premi Salva Pioneer.'],
  unsupported:['Ricezione disponibile solo sul Raspberry Pi',''],
  blocked:['Interfaccia non utilizzabile','È già usata per la rete DMX o per l’hotspot: scegli la porta USB della XDJ‑XZ.'],
  missing:['XDJ‑XZ non trovata','Controlla il cavo USB e che la console sia accesa.'],
  connecting:['Apertura del ricevitore…',''],
  error:['Ricevitore non disponibile','Riprova tra qualche secondo. Se resta così, esporta la diagnosi.'],
  listening:['In ascolto','']}

export function djLinkState(dj,clock,selected){
  const [state,hint]=names[dj.state]??['','']
  if(dj.state!=='listening')return [state,hint]
  if(dj.carrier===false)return ['Interfaccia presente ma senza collegamento','Controlla il cavo USB e che la console sia accesa.']
  if(selected){
    if(clock?.source==='djlink')return ['Clock agganciato · Deck '+selected.player,'']
    return ['BPM ricevuti · Clock non collegato','Per usarli scegli Pioneer in Impostazioni → Clock.']
  }
  if(clock?.source==='held')return ['Segnale perso · Il clock tiene l’ultimo BPM','Avvia un brano sul deck o premi TAP.']
  if(dj.packetAgeMs===null)return ['Collegato · Nessun pacchetto dalla console','Verifica che la XDJ‑XZ sia accesa e collegata via USB.']
  return ['Console vista · In attesa dei beat','Avvia un brano analizzato con rekordbox sul deck da seguire.']
}

function updateSelect(node,options){
  if(node.dataset.options===options)return
  node.dataset.options=options
  node.innerHTML=options
}

export function updateDjLinkSettings(s){
  const status=s.status
  const detail=document.querySelector('#djlink-detail'), list=document.querySelector('#djlink-interfaces')
  if(list instanceof HTMLSelectElement){
    const link=s.djLinkDraft??getProject(s).djLink??djLinkDefaults
    updateSelect(list,djLinkInterfaceOptions(s.host?.interfaces??[],link.interface,link.interfaceMac))
  }
  if(!detail||!status?.djLink)return
  const dj=status.djLink
  const selected=dj.devices.find(d=>d.key===dj.selected)
  const [state,hint]=djLinkState(dj,status.clock,selected)
  detail.innerHTML='<p class="empty"><strong>'+escape(state)+'</strong>'+(dj.error?' · '+escape(dj.error):'')+
    (hint?'<br>'+escape(hint):'')+'</p>'+
    (dj.mixerOnAir?'<p class="empty">On Air dal mixer · '+escape(dj.mixerOnAir.join(', ')||'Nessun canale')+'</p>':'')+
    '<dl class="djlink-counters"><dt>UDP 50000</dt><dd>'+dj.ports[50000]+'</dd><dt>UDP 50001</dt><dd>'+dj.ports[50001]+
    '</dd><dt>UDP 50002</dt><dd>'+dj.ports[50002]+'</dd><dt>Ultimo pacchetto</dt><dd>'+seconds(dj.packetAgeMs)+
    '</dd><dt>Senza firma Link</dt><dd>'+dj.invalid+'</dd></dl>'+
    (dj.devices.length?'<div class="djlink-devices">'+dj.devices.map(device=>
      deviceCard(device,device.key===dj.selected)).join('')+'</div>':'')+
    (dj.types.length?'<small>Tipi ricevuti · '+dj.types.map(([type,count])=>escape(type)+' × '+count).join(' · ')+'</small>':'')
}
