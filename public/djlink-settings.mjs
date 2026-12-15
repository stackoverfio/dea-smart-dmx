import { button, escape, field, getProject, panel, toggle } from './ui.mjs'
import { interfaceLabels } from './host-view.mjs'

export const djLinkDefaults={interface:'',follow:false,player:0}

export function djLinkInterfaceOptions(interfaces,selected){
  const option=(value,label,disabled=false)=>'<option value="'+escape(value)+'"'+(selected===value?' selected':'')+
    (disabled?' disabled':'')+'>'+escape(label)+'</option>'
  return option('','Ricezione disattivata')+interfaces.map(info=>{
    const address=info.addresses.find(a=>a.family==='IPv4')?.cidr
    const label=[info.name,interfaceLabels[info.role],address,info.speed?info.speed+' Mbit/s':'',info.carrier===false?'Link assente':'']
    return option(info.name,label.filter(Boolean).join(' · '),!info.eligible)
  }).join('')+(selected&&!interfaces.some(info=>info.name===selected)?
    option(selected,selected+' · Interfaccia assente',true):'')
}

function playerOptions(devices,selected){
  const players=new Map(Array.from({length:6},(_,i)=>[i+1,'Deck '+(i+1)]))
  for(const device of devices)players.set(device.player,(device.name||'Dispositivo')+' · '+device.player)
  if(selected&&!players.has(selected))players.set(selected,'Dispositivo '+selected)
  return [[0,'Automatico'],...[...players].sort(([a],[b])=>a-b)].map(([id,label])=>
    '<option value="'+id+'"'+(id===selected?' selected':'')+'>'+escape(label)+'</option>').join('')
}

export function djLinkSettings(s){
  const link=s.djLinkDraft??getProject(s).djLink??djLinkDefaults
  const devices=s.status?.djLink?.devices??[]
  return panel('Pro DJ Link · XDJ-XZ','link',
    field('Interfaccia di ascolto','<select id="djlink-interfaces" data-field="djlink.interface" aria-label="Interfaccia di ascolto">'+
      djLinkInterfaceOptions(s.host?.interfaces??[],link.interface)+'</select>')+
    '<p class="empty">Collega e prepara un adattatore Ethernet USB dedicato. Le porte riservate sono disattivate.</p>'+
    field('Dispositivo','<select id="djlink-player" data-field="djlink.player" aria-label="Dispositivo Pro DJ Link">'+
      playerOptions(devices,link.player)+'</select>')+
    toggle('djlink.follow',link.follow,'Usa i BPM ricevuti per Music Sync')+
    '<div class="row wrap">'+button('djlink-save','Salva ricevitore',{className:'primary'})+
    button('djlink-report','Esporta diagnosi',{className:'ghost'})+'</div>'+
    '<div id="djlink-detail"></div>')
}

const seconds=age=>age===null?'—':(age/1000).toFixed(1)+' s fa'
const names={idle:'Scegli un’interfaccia USB e salva per iniziare',unsupported:'Ricezione disponibile sul Raspberry Pi',
  blocked:'Interfaccia riservata o già configurata per la rete',
  connecting:'Apertura ricevitore…',error:'Ricevitore non disponibile',listening:'In ascolto'}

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
    const interfaces=s.host?.interfaces??[]
    const player=document.querySelector('#djlink-player')
    updateSelect(list,djLinkInterfaceOptions(interfaces,link.interface))
    if(player)updateSelect(player,playerOptions(status?.djLink?.devices??[],link.player))
  }
  if(!detail||!status?.djLink)return
  const dj=status.djLink
  const selected=dj.devices.find(d=>d.key===dj.selected)
  let state=names[dj.state]??''
  if(dj.state==='listening'){
    if(dj.carrier===false)state='Adattatore pronto · Cavo scollegato o link assente'
    else if(selected)state=status.clock.source==='djlink'?'Clock sincronizzato':'BPM disponibili · Sola diagnosi'
    else if(dj.packetAgeMs===null)state='Link Ethernet attivo · In attesa di pacchetti'
    else state='Traffico ricevuto · In attesa di beat validi del dispositivo scelto'
  }
  detail.innerHTML='<p class="empty"><strong>'+escape(state)+'</strong>'+(dj.error?' · '+escape(dj.error):'')+'</p>'+
    '<dl class="djlink-counters"><dt>UDP 50000</dt><dd>'+dj.ports[50000]+'</dd><dt>UDP 50001</dt><dd>'+dj.ports[50001]+
    '</dd><dt>UDP 50002</dt><dd>'+dj.ports[50002]+'</dd><dt>Ultimo pacchetto</dt><dd>'+seconds(dj.packetAgeMs)+
    '</dd><dt>Senza firma Link</dt><dd>'+dj.invalid+'</dd></dl>'+
    (dj.devices.length?'<div class="djlink-devices">'+dj.devices.map(device=>
      '<article><strong>'+escape(device.name||'Dispositivo')+' · '+device.player+(device.key===dj.selected?' · Selezionato':'')+
      '</strong><small>'+escape(device.ip)+(device.master?' · Tempo master segnalato':'')+'</small><small>'+
      (device.bpm===null?'Nessun BPM':device.bpm.toFixed(2)+' BPM effettivi · '+device.trackBpm.toFixed(2)+' BPM brano')+
      (device.beat===null?'':' · Battuta '+device.beat+'/4')+' · Ultimo beat '+seconds(device.beatAgeMs)+'</small></article>').join('')+'</div>':'')+
    (dj.types.length?'<small>Tipi ricevuti · '+dj.types.map(([type,count])=>escape(type)+' × '+count).join(' · ')+'</small>':'')
}
