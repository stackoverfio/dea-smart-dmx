import {button, escape, field, getProject, panel, toggle} from './ui.mjs'
import {djLinkDefaults, djLinkSettings} from './djlink-settings.mjs'

const sections=[['passive','Pro DJ Link passivo'],['active','Pro DJ Link attivo'],['midi','USB MIDI']]
const formats={11:'Crossfader',17:'CH 1',18:'CH 2',19:'CH 3',20:'CH 4'}
const assignments={0:'A',64:'THRU',127:'B'}
const statusNames={idle:'Scegli un ingresso XDJ‑XZ',missing:'Ingresso selezionato scollegato',
  listening:'In ascolto',unsupported:'Disponibile sul Raspberry Pi',unavailable:'Serve alsa-utils sul Raspberry Pi',
  error:'Ingresso MIDI non disponibile'}

export function pioneerCommand(s){
  const link=s.djLinkDraft??getProject(s).djLink
  const iface=link?.interfaceMac?
    (s.host?.interfaces??[]).find(info=>info.mac?.toLowerCase()===link.interfaceMac.toLowerCase())?.name??'':
    link?.interface??''
  const peer=(s.status?.djLink?.devices??[]).find(device=>device.name==='XDJ-XZ')?.ip
  const network=/^169\.254\.(\d{1,3})\.(\d{1,3})$/.exec(peer??'')
  const address=network&&Number(network[1])>=1&&Number(network[1])<=254&&Number(network[2])<=255?peer:'IP_XDJ_XZ'
  const adapter=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}$/.test(iface)?iface:'INTERFACCIA_USB'
  return 'sudo smart-dmx-annuncia-djlink '+adapter+' --console '+address+' --player 7 --seconds 60'
}

function midiOptions(inputs,selected){
  const options=[['','Ricezione disattivata'],...inputs.map(input=>[input.name,input.name])]
  if(selected&&!options.some(([value])=>value===selected))options.push([selected,selected+' · Scollegato'])
  return options.map(([value,label])=>'<option value="'+escape(value)+'"'+(selected===value?' selected':'')+'>'+
    escape(label)+'</option>').join('')
}

function midiPanel(s){
  const config=s.djLinkDraft??getProject(s).djLink??djLinkDefaults
  return panel('Ingresso USB MIDI','link',
    '<p class="empty">Collega la USB‑B posteriore della XDJ‑XZ e imposta <strong>Mixer MIDI Message → SEND</strong>.</p>'+
    field('Ingresso MIDI','<select id="pioneer-midi-input" data-field="djlink.midiInput" aria-label="Ingresso MIDI">'+
    midiOptions(s.pioneerMidi?.inputs??[],config.midiInput??'')+'</select>')+
    toggle('djlink.midiClock',config.midiClock===true,'Scegli il deck dai fader MIDI')+
    '<p class="empty">Muovi CH 1 e CH 2 una volta per acquisire le posizioni iniziali.</p>'+
    '<p id="pioneer-midi-clock" class="empty"></p>'+
    '<p class="empty" id="pioneer-midi-status" role="status"></p><div id="pioneer-midi-detail"></div>')
}

export function pioneerSettings(s){
  const section=s.pioneerSection??'passive'
  const content=section==='active'?panel('Pro DJ Link attivo','link',
    '<p class="empty">Prova da SSH a set fermo. L’annuncio dura 60 secondi e puoi interromperlo con Ctrl+C.</p>'+
    '<div class="pioneer-command"><code id="pioneer-command">'+escape(pioneerCommand(s))+'</code>'+
    button('pioneer-copy','Copia comando',{className:'ghost'})+'</div>'+
    '<p id="pioneer-active-status" class="empty" role="status"></p>'):
    section==='midi'?midiPanel(s):djLinkSettings(s)
  return '<section class="pioneer-settings"><div class="pioneer-header">'+
    '<img src="/pioneer-dj.svg" width="1152" height="154" alt="Pioneer DJ">'+
    '<span>XDJ‑XZ</span></div>'+
    '<div class="settings-tabs pioneer-tabs" role="group" aria-label="Ingressi Pioneer">'+sections.map(([key,label])=>
    '<button type="button" data-act="pioneer-section" data-value="'+key+'" aria-pressed="'+(key===section)+'">'+label+'</button>').join('')+
    '</div><div class="row wrap">'+(section==='active'?'':button('djlink-save','Salva Pioneer',{className:'primary'}))+
    button('djlink-report','Esporta diagnosi',{className:'ghost'})+'</div>'+content+'</section>'
}

export function updatePioneerSettings(s){
  const active=document.querySelector('#pioneer-active-status')
  if(active){
    const announcement=s.host?.pioneerActive
    const received=s.status?.djLink?.ports?.[50002]
    const text=(announcement?'Annuncio attivo · ID '+announcement.player:'Annuncio inattivo')+
      (received==null?'':' · Stati UDP 50002 ricevuti: '+received)
    if(active.textContent!==text)active.textContent=text
    const command=document.querySelector('#pioneer-command')
    const example=pioneerCommand(s)
    if(command&&command.textContent!==example)command.textContent=example
  }
  const detail=document.querySelector('#pioneer-midi-detail')
  const select=document.querySelector('#pioneer-midi-input')
  if(!detail||!(select instanceof HTMLSelectElement))return
  const midi=s.pioneerMidi, values=midi?.values??{}
  const config=s.djLinkDraft??getProject(s).djLink??djLinkDefaults
  const saved=getProject(s).djLink
  const options=midiOptions(midi?.inputs??[],config.midiInput??'')
  if(select.dataset.options!==options){select.dataset.options=options;select.innerHTML=options}
  const status=document.querySelector('#pioneer-midi-status')
  const text=(statusNames[midi?.state]??'Attesa del Raspberry Pi')+
    (midi?.state==='listening'?' · '+midi.name:'')+(midi?.error?' · '+midi.error:'')
  if(status&&status.textContent!==text)status.textContent=text
  const clock=document.querySelector('#pioneer-midi-clock')
  if(clock){
    const dj=s.status?.djLink
    const deck=dj?.devices.find(device=>device.key===dj.selected)?.player
    const source=dj?.selectedByMidi&&deck?'Clock Pro DJ Link · Deck '+deck+' scelto dai fader':
      saved?.midiClock?(saved.follow&&!saved.player?'Clock in attesa di MIDI e beat validi · Fallback Pro DJ Link':
        'Per seguire i fader, abilita Music Sync e seleziona Automatico.'):''
    if(clock.textContent!==source)clock.textContent=source
  }
  const html='<div class="pioneer-levels">'+Object.entries(formats).map(([key,label])=>{
      const value=values[key], channel=Number(key)-16, assignment=assignments[values[64+channel]]
      return '<div class="pioneer-level"><div><strong>'+label+'</strong><span>'+
        (value==null?'—':Math.round(value/127*100)+'%')+'</span></div>'+
        '<meter aria-label="'+label+'" min="0" max="127" value="'+(value??0)+'"></meter>'+
        (channel>0?'<small>'+escape(assignment??'—')+'</small>':'')+'</div>'
    }).join('')+'</div>'
  if(detail instanceof HTMLElement&&detail.dataset.content!==html){
    detail.dataset.content=html
    detail.innerHTML=html
  }
}
