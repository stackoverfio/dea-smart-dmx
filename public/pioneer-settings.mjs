import {button, escape, field, getProject, panel} from './ui.mjs'
import {djLinkDefaults, djLinkSettings} from './djlink-settings.mjs'

const sections=[['passive','Pro DJ Link'],['midi','USB MIDI']]
const formats={11:'Crossfader',17:'CH 1',18:'CH 2',19:'CH 3',20:'CH 4'}
const assignments={0:'A',64:'THRU',127:'B'}
const statusNames={idle:'Scegli un ingresso XDJ‑XZ',missing:'Ingresso selezionato scollegato',
  listening:'In ascolto',unsupported:'Richiede un controller Linux',unavailable:'Lettore MIDI assente. Verifica che alsa-utils sia installato',
  empty:'USB MIDI',
  error:'Ingresso MIDI non disponibile'}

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
    '<p class="empty">Con il deck <strong>Automatico</strong> in Impostazioni → Clock, i fader scelgono il deck da seguire. '+
    'Muovi CH 1 e CH 2 una volta per acquisire le posizioni iniziali.</p>'+
    '<p id="pioneer-midi-clock" class="empty"></p>'+
    '<p class="empty" id="pioneer-midi-status" role="status"></p><div id="pioneer-midi-detail"></div>')
}

export function pioneerSettings(s){
  const section=s.pioneerSection==='midi'?'midi':'passive'
  const content=section==='midi'?midiPanel(s):djLinkSettings(s)
  return '<section class="pioneer-settings"><div class="pioneer-header">'+
    '<img src="/pioneer-dj.svg" width="1152" height="154" alt="Pioneer DJ">'+
    '<span>XDJ‑XZ</span></div>'+
    '<div class="settings-tabs pioneer-tabs" role="group" aria-label="Ingressi Pioneer">'+sections.map(([key,label])=>
    '<button type="button" data-act="pioneer-section" data-value="'+key+'" aria-pressed="'+(key===section)+'">'+label+'</button>').join('')+
    '</div><div class="row wrap">'+button('djlink-save','Salva Pioneer',{className:'primary'})+
    button('djlink-report','Esporta diagnosi',{className:'ghost'})+'</div>'+content+'</section>'
}

export function updatePioneerSettings(s){
  const detail=document.querySelector('#pioneer-midi-detail')
  const select=document.querySelector('#pioneer-midi-input')
  if(!detail||!(select instanceof HTMLSelectElement))return
  const midi=s.pioneerMidi, values=midi?.values??{}
  const config=s.djLinkDraft??getProject(s).djLink??djLinkDefaults
  const saved=getProject(s).djLink
  const options=midiOptions(midi?.inputs??[],config.midiInput??'')
  if(select.dataset.options!==options){select.dataset.options=options;select.innerHTML=options}
  const status=document.querySelector('#pioneer-midi-status')
  const text=(statusNames[midi?.state]??'Attesa del controller')+
    (midi?.state==='listening'?' · '+midi.name:'')+(midi?.error?' · '+midi.error:'')
  if(status&&status.textContent!==text)status.textContent=text
  const clock=document.querySelector('#pioneer-midi-clock')
  if(clock){
    const dj=s.status?.djLink
    const deck=dj?.devices.find(device=>device.key===dj.selected)?.player
    const source=dj?.selectedByMidi&&deck?'Clock Pioneer · Deck '+deck+' scelto dai fader':
      !saved?.follow?'Il clock non segue Pioneer: scegli Pioneer in Impostazioni → Clock.':
      saved.player?'Deck '+saved.player+' scelto a mano in Impostazioni → Clock: i fader non cambiano il deck.':
      'In attesa dei fader e di beat validi · Intanto vale la selezione Pro DJ Link.'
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
