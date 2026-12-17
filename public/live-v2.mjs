import { button, effectLabel, escape, groupIcon, field, getMode, getProject, icon, input, select, toggle } from './ui.mjs'
import { effectIcons, groupColorView, liveControls, nativeColors, scopedLayer } from './live.mjs'

// Ordine voluto da Andrea: Dimmer, Colore, Movimento.
const layers=[['dim','Dimmer','dim','dim'],['color','Colore','palette','colorFx'],['move','Movimento','move','move']]
const padLayers=[...layers.map(([id,label])=>[id,label]),['optics','Ottiche']]
const timingOptions=[[0,'Subito'],[1,'Prossimo beat'],[4,'Prossima misura (4 beat)']]
export const padShortcutLabel=key=>key==='Space'?'Spazio':key
const dimChannels=['dimmer','red','green','blue','white','amber','uv','shutter','colorWheel']
const colorChannels=['red','green','blue','white','amber','uv','colorWheel']
const capabilities={color:colorChannels,dim:dimChannels,move:['pan','tilt']}
// Extra pads follow each bank's original eight slots.
const padBanks=[
  [...Array.from({length:8},(_,i)=>i),...Array.from({length:8},(_,i)=>i+16)],
  [...Array.from({length:8},(_,i)=>i+8),...Array.from({length:8},(_,i)=>i+24)]
]

export function padEntryKeys(project,entry) {
  const preset=project.presets.find(preset=>preset.id===entry.preset)
  const available=entry.preset?(preset?[...new Set([...preset.keys,...Object.keys(entry.layer??{})])]:[]):layers.map(([key])=>key)
  return available.filter(key=>!entry.keys||entry.keys.includes(key))
}
export function padReady(project,pad) {
  return pad.entries.every(item=>padEntryKeys(project,item).length>0&&
    (item.group==='all'||project.groups.some(group=>group.id===item.group)))
}

function padEditor(s) {
  const project=getProject(s), edit=s.padEdit
  const presets=project.presets.map(preset=>[preset.id,preset.name])
  const groups=[['all','Tutte le luci'],...project.groups.map(group=>[group.id,group.name])]
  const entry=(i,presetLabel,groupLabel)=>{
    const item=edit.entries[i]
    const options=padLayers.map(([key,label])=>
      toggle('live-pad-layer.'+i+'.'+key,item.keys.includes(key),label)).join('')
    return '<div class="v2-pad-entry">'+field(presetLabel,select('live-pad.preset.'+i,item.preset,[
      ['',i?'Nessun secondo preset':'Controlli correnti'],...presets
    ],'aria-label="'+escape(presetLabel)+'"'))+
      field(groupLabel,select('live-pad.group.'+i,item.group,groups))+'</div>'+
      (project.presets.some(preset=>preset.id===item.preset&&preset.automatic)?
        '<p class="empty">Se cambi i parametri, il pad salva una copia del preset.</p>':'')+
      (options&&(i===0||item.preset)?'<fieldset class="v2-pad-layers"><legend>'+(i?'Includi nel secondo preset':'Includi nel pad')+'</legend>'+
        '<div>'+options+'</div></fieldset>':'')
  }
  return '<section class="panel v2-editor" aria-labelledby="v2-editor-title"><div class="v2-section-head">'+
    '<h2 id="v2-editor-title">Impostazioni del pad</h2>'+button('v2-jump','Vai ai controlli',{value:'v2-controls',className:'ghost'})+'</div>'+
    '<div class="v2-pad-entry">'+field('Nome',input('live-pad.name',edit.name,'text','maxlength="96"'))+
    field('Modalità',select('live-pad.mode',edit.mode,[['toggle','Attiva / Disattiva'],['flash','Flash · Tieni premuto']],
      'aria-label="Modalità del pad"'))+'</div>'+
    (edit.mode==='flash'?'<p class="empty">Si attiva subito mentre lo tieni premuto.</p>':
      field('Partenza',select('live-pad.timing',edit.timing,timingOptions)))+
    '<div class="v2-pad-shortcut"><span>Tasto rapido</span>'+
    button('v2-pad-learn',edit.learning?'Premi A–Z o 0–9':edit.shortcut?'Cambia tasto <kbd>'+escape(padShortcutLabel(edit.shortcut))+'</kbd>':'Assegna tasto',
      {className:edit.learning?'primary':'ghost'})+
    (edit.shortcut?button('v2-pad-clear-key','Rimuovi tasto',{className:'ghost'}):'')+'</div>'+
    entry(0,'Sorgente','Gruppo')+entry(1,'Secondo preset (opzionale)','Secondo gruppo')+
    '<div class="row wrap">'+
    (project.livePads?.some(pad=>pad.slot===edit.slot)?button('v2-pad-remove','Svuota pad',{className:'danger'}):'')+
    '<a class="small-link" href="#presets">Gestisci preset '+icon('right',14)+'</a></div></section>'
}

const fadeLabel=ms=>ms?(Math.round(ms/100)/10).toLocaleString('it-IT')+' s':'0 s'
function padsView(s) {
  const project=getProject(s), bank=s.padBank??0, editing=Boolean(s.padEditMode||s.padEdit)
  const pads=padBanks[bank].map(slot=>{
    const pad=project.livePads?.find(pad=>pad.slot===slot)
    const groupNames=[...new Set(pad?.entries.map(item=>item.group==='all'?'Tutte le luci':
      project.groups.find(group=>group.id===item.group)?.name??'Gruppo mancante'))]
    const ready=pad&&padReady(project,pad)
    const keys=new Set(pad?.entries.flatMap(item=>padEntryKeys(project,item)))
    const included=padLayers.filter(([key])=>keys.has(key)).map(([,label])=>label).join(', ')
    const hint=pad?(ready?included:'Da configurare'):'Configura'
    const groupIds=[...new Set(pad?.entries.map(item=>item.group)??[])]
    const groupMarks=ready?'<span class="v2-pad-groups" title="'+escape(groupNames.join(' · '))+'">'+groupIds.map(id=>icon(groupIcon(s,id),22)).join('')+'</span>':''
    const flash=pad?.mode==='flash'
    const timing=ready?(flash?'Flash':timingOptions.find(([value])=>value===pad.timing)?.[1]):''
    const fade=ready&&!flash?Math.max(0,...pad.entries.map(item=>project.presets.find(preset=>preset.id===item.preset)?.fade??0)):0
    const content='<span class="v2-pad-top">'+
      (pad?.shortcut?'<kbd class="v2-pad-key">'+escape(padShortcutLabel(pad.shortcut))+'</kbd>':'')+
      (ready&&!flash?'<span class="v2-pad-fade" title="Dissolvenza">'+icon('clock',11)+' '+fadeLabel(fade)+'</span>':'')+
      '<span class="v2-pad-state">'+escape(timing)+'</span></span>'+
      '<strong>'+escape(pad?.name??'Pad libero')+'</strong><span class="v2-pad-foot">'+groupMarks+'<small>'+escape(hint)+'</small></span>'
    return button(!editing&&ready?(flash?'v2-pad-flash':'v2-pad-fire'):'v2-pad-edit',content,{
      value:String(slot),className:'v2-pad'+(pad?' has-look':'')+(s.padEdit?.slot===slot?' is-editing':''),disabled:!editing&&ready&&!s.client,
      title:!editing&&ready?(flash?'Tieni premuto per attivare':'Tocca per attivare o disattivare'):''
    })
  }).join('')
  return '<section class="panel v2-pad-board" id="v2-pads" aria-labelledby="v2-pads-title"><div class="v2-section-head">'+
    '<h2 id="v2-pads-title">'+icon('grid',19)+' Look</h2><div class="v2-bank">'+
    [0,1].map(n=>'<button type="button" data-act="v2-bank" data-value="'+n+'" aria-pressed="'+(bank===n)+'">Banco '+(n+1)+'</button>').join('')+
    '</div>'+button('v2-pad-mode',editing?'Fine modifica':'Modifica pad',{className:editing?'primary':'ghost'})+'</div>'+
    '<div class="v2-pads">'+pads+'</div><div class="v2-launch" id="v2-launch" hidden>'+
    '<span id="v2-launch-text"></span>'+button('v2-pad-cancel','Annulla',{className:'ghost'})+'</div></section>'
}
function quickColors(s,project) {
  const colorFixtures=project.patch.filter(f=>getMode(s,f)?.channels.some(c=>colorChannels.includes(c.kind)))
  const groups=[{id:'all',name:'Tutte le luci',members:colorFixtures.map(f=>f.id)},...project.groups]
  const rows=groups.map(group=>{
    const fixtures=colorFixtures.filter(f=>group.members.includes(f.id))
    if(!fixtures.length)return ''
    const color=scopedLayer({...s,groups:[group.id]},'color')
    const swatches=color.palette.map((hex,i)=>'<button type="button" class="swatch" style="--swatch:'+escape(hex)+
      '" data-act="v2-quick-color" data-value="'+escape(group.id)+'/'+i+'" aria-label="Colore '+escape(hex)+
      '" title="'+escape(hex)+'" aria-pressed="'+(color.fx==='Solid'&&!color.emitter&&(color.solidIndex??0)===i)+'"></button>').join('')
    const native=nativeColors.filter(([kind])=>fixtures.some(f=>getMode(s,f).channels.some(c=>c.kind===kind))).map(([kind,label,hex])=>
      '<button type="button" class="native-led" data-act="v2-quick-color" data-value="'+escape(group.id)+'/'+kind+'" aria-pressed="'+(color.emitter===kind)+
      '" aria-label="'+label+'" title="'+label+'"><i style="--native-color:'+hex+'"></i></button>').join('')
    return '<section class="panel v2-quick-group" aria-labelledby="quick-'+escape(group.id)+'"><h3 id="quick-'+escape(group.id)+'">'+
      escape(group.name)+'</h3><div class="swatches">'+swatches+'</div>'+
      (native?'<div class="v2-native-colors">'+native+'</div>':'')+'</section>'
  }).join('')
  return (s.status?.groupColor?.enabled?'<div class="panel v2-quick-notice"><p>La combo A/B ha priorità sui colori dei gruppi che coinvolge.</p>'+
    button('group-color-stop','Ferma combo A/B',{className:'ghost'})+'</div>':'')+
    (rows?'<div class="v2-quick-colors">'+rows+'</div>':'<p class="empty">Aggiungi fari con canali colore nel Patch.</p>')
}

function onAirView(s) {
  const project=getProject(s)
  const groups=project.groups.length?project.groups:[{id:'all',name:'Tutte le luci'}]
  const editing=s.padEdit?.entries.filter((entry,index)=>!index||entry.preset)??[]
  return '<section class="panel v2-on-air" id="v2-air" aria-labelledby="v2-on-air-title"><div class="v2-section-head">'+
    '<h2 id="v2-on-air-title">'+icon('activity',19)+' In onda</h2><strong id="v2-output-state"></strong>'+
    '</div>'+
    // Una riga per gruppo: nome e fari, livello, pallino del colore reale, icone degli effetti dimmer e movimento.
    '<div class="v2-air-rows">'+groups.map(group=>{
      const ids=new Set(group.id==='all'?project.patch.map(f=>f.id):group.members??[])
      const fixtures=project.patch.filter(f=>ids.has(f.id))
      const moves=fixtures.some(f=>getMode(s,f)?.channels.some(c=>capabilities.move.includes(c.kind)))
      return '<article data-air-group="'+escape(group.id)+'"'+
      (editing.some(entry=>entry.keys.length&&(entry.group==='all'||entry.group===group.id))?' class="pad-involved"':'')+
      '><h3>'+icon(groupIcon(s,group.id),14)+escape(group.name)+'</h3><small class="air-count">'+fixtures.length+(fixtures.length===1?' faro':' fari')+'</small>'+
      '<span class="air-level" data-air-level></span>'+
      '<span class="air-fx"><i class="air-dot" data-air-swatch title="Colore"></i>'+
      '<span class="air-icon" data-air-layer="dim" title="Dimmer"></span>'+
      (moves?'<span class="air-icon" data-air-layer="move" title="Movimento"></span>':'')+'</span></article>'}).join('')+
    '</div></section>'
}

function padSettings(s) {
  const edit=s.padEdit, project=getProject(s), index=edit.activeEntry
  const entry=edit.entries[index], key=edit.control
  const groupName=id=>id==='all'?'Tutte le luci':project.groups.find(group=>group.id===id)?.name??'Gruppo mancante'
  const assignments=edit.entries.map((item,i)=>i&&!item.preset?'':'<button type="button" class="pad-group-chip" data-act="v2-pad-entry" data-value="'+i+
    '" aria-pressed="'+(i===index)+'">'+escape(groupName(item.group))+(edit.entries[1].preset?' · '+(i+1):'')+'</button>').join('')
  const controls=liveControls({...s,groups:[entry.group]},true)
  return '<section id="v2-controls" class="v2-pad-settings" aria-label="Controlli del pad">'+
    '<div class="panel v2-pad-targets"><div class="v2-section-head"><h2>Controlli del pad</h2></div>'+
    '<p class="empty">Evidenziati i parametri che il pad richiama. Le modifiche valgono dal prossimo richiamo.</p>'+
    '<div class="row wrap" role="group" aria-label="Gruppi del pad">'+assignments+'</div></div>'+
    '<div class="v2-tabs v2-pad-tabs" role="group" aria-label="Parametri del pad">'+padLayers.map(([id,label])=>
      '<button type="button" data-act="v2-pad-control" data-value="'+id+'" data-included="'+entry.keys.includes(id)+
      '" aria-pressed="'+(key===id)+'">'+(entry.keys.includes(id)?icon('check',14):'')+escape(label)+'</button>').join('')+'</div>'+
    (entry.keys.includes(key)?controls.cards[key]:
      '<div class="panel"><p class="empty">Questo parametro è escluso dal pad.</p>'+
      button('v2-pad-include','Includi '+padLayers.find(([id])=>id===key)[1],{value:key,className:'ghost'})+'</div>')+'</section>'
}
export function liveV2View(s) {
  const project=getProject(s), key=s.live2Layer??'color'
  const tab=s.liveTab??'controls'
  const controls=!s.padEdit&&tab==='controls'?liveControls(s,true):null
  const sections=[['v2-air','In onda'],['v2-pads','Look'],['v2-controls','Controlli']]
  // Live sempre affiancata: pad a sinistra, controlli a destra. Titolo solo per i lettori di schermo.
  return '<div class="live-v2 live-split"><h1 class="sr-only">Live · '+escape(project.name)+'</h1>'+
    '<nav class="v2-jump" aria-label="Sezioni Live">'+sections.map(([id,label])=>button('v2-jump',label,{value:id})).join('')+'</nav>'+
    onAirView(s)+padsView(s)+(s.padEdit?
    // Impostazioni generali sotto i pad, controlli e Salva nella colonna di destra.
    '<div class="v2-pad-general">'+padEditor(s)+'</div><div class="v2-pad-workspace">'+padSettings(s)+'</div>'+
    // Salva sempre visibile: barra fissa in fondo, a tutta larghezza, con il nome del pad.
    '<div class="v2-pad-savebar">'+button('v2-pad-save',icon('check',18)+' Salva · <span id="v2-save-name">'+
      escape(s.padEdit.name.trim()||'Pad '+(s.padEdit.slot+1))+'</span>',{className:'primary'})+
      button('v2-pad-close','Chiudi',{className:'ghost'})+'</div>':
    '<div id="v2-controls">'+
    '<button type="button" class="ghost" id="v2-release-manual" data-act="v2-release-manual" disabled '+
    'title="Rilascia i parametri manuali di tutti i gruppi. I pad attivi e in coda restano invariati">'+icon('reset',18)+' Reset override</button>'+
    '<div class="v2-tabs v2-workspace-tabs" role="group" aria-label="Viste dei controlli">'+
    [['controls','Controlli','settings'],['colors','Colori rapidi','palette'],['combos','Combo A/B','split']].map(([id,label,mark])=>
      '<button type="button" data-act="v2-tab" data-value="'+id+'" aria-pressed="'+(id===tab)+'">'+icon(mark,18)+' '+label+'</button>').join('')+
    '</div>'+(tab==='colors'?quickColors(s,project):tab==='combos'?groupColorView(s,true):controls.groups+
    '<section class="v2-manual" aria-label="Controlli manuali"><div class="v2-section-head v2-manual-head"><div class="v2-tabs">'+
    layers.map(([id,label,mark])=>'<button type="button" data-act="v2-layer" data-value="'+id+'" aria-pressed="'+(key===id)+'">'+
      icon(mark,18)+' '+label+'</button>').join('')+'</div><strong id="v2-mixed" hidden>Misto</strong>'+
    '</div>'+
    '<p class="v2-layer-notice" id="v2-layer-notice" hidden></p>'+
    controls.cards[key]+'<div class="v2-release-row">'+button('v2-release','Ripristina '+layers.find(([id])=>id===key)[1].toLowerCase(),{value:key,className:'ghost',disabled:!s.client,
      title:'Annulla le modifiche manuali a '+layers.find(([id])=>id===key)[1].toLowerCase()+' sui gruppi selezionati: tornano lo show salvato e i pad'})+'</div>'+
    '</section>'+controls.extras)+'</div>')+'</div>'
}

function updatePads(status,project) {
  const queued=status.queuedPad
  const activeBySlot=new Map((status.activePads??(status.livePad?[status.livePad]:[])).map(pad=>[pad.slot,pad]))
  const pending=document.getElementById('v2-launch')
  pending.hidden=!queued
  if(queued){
    const name=project.livePads?.find(pad=>pad.slot===queued.slot)?.name??'Look'
    pending.querySelector('#v2-launch-text').textContent=name+' · '+queued.beats+' beat'
  }
  for(const node of document.querySelectorAll('.v2-pad.has-look')){
    const slot=Number(node.getAttribute('data-value')), waiting=queued?.slot===slot, active=activeBySlot.get(slot)
    const pad=project.livePads?.find(pad=>pad.slot===slot)
    const flash=pad?.mode==='flash', playback=node.getAttribute('data-act')!=='v2-pad-edit'
    node.setAttribute('data-state',waiting?'queued':active?'active':'idle')
    if(playback)node.setAttribute('aria-pressed',String(Boolean(active)||waiting))
    node.querySelector('.v2-pad-state').textContent=waiting?'In attesa':active?
      (status.blackout?'Pronto':flash?'Flash attivo':active.fading?'Dissolvenza':'Attivo'):
      flash?'Flash':playback?String(timingOptions.find(([id])=>id===pad?.timing)?.[1]??''):''
  }
}

export function updateLiveV2(s,previous=undefined) {
  const status=s.status, project=getProject(s)
  if(!status||!document.querySelector('.live-v2'))return
  if(!previous||previous.activePads!==status.activePads||previous.livePad!==status.livePad||
    previous.queuedPad!==status.queuedPad||previous.blackout!==status.blackout)updatePads(status,project)
  if(!previous||previous.blackout!==status.blackout||previous.net.mode!==status.net.mode)
    document.querySelector('#v2-output-state').textContent=status.blackout?'Blackout':status.net.mode==='live'?'Art-Net':'Simulazione'
  if(!previous||previous.overrides!==status.overrides){
    const manual=Object.values(status.overrides??{}).some(entries=>Object.values(entries??{}).some(entry=>entry?.manual===true))
    document.getElementById('v2-release-manual')?.toggleAttribute('disabled',!manual||!s.client||!s.online)
  }
  if(previous&&previous.fixture===status.fixture&&previous.blackout===status.blackout&&
    previous.overrides===status.overrides&&previous.base===status.base&&previous.groupColor===status.groupColor)return
  const statusById=new Map(status.fixture.map(fixture=>[fixture.id,fixture]))
  const lightFixtures=(ids,key)=>project.patch.filter(fixture=>ids.has(fixture.id)&&
    getMode(s,fixture)?.channels.some(channel=>capabilities[key].includes(channel.kind)))
    .map(fixture=>statusById.get(fixture.id)).filter(Boolean)
  const mixedSettings=(fixtures,key)=>new Set(fixtures.map(fixture=>fixture.layerState?.[key])).size>1
  const groupIds=id=>id==='all'?project.patch.map(fixture=>fixture.id):
    project.groups.find(group=>group.id===id)?.members??[]
  for(const row of document.querySelectorAll('[data-air-group]')){
    const ids=new Set(groupIds(row.getAttribute('data-air-group')))
    const peak=Math.max(0,...status.fixture.filter(fixture=>ids.has(fixture.id)).map(fixture=>fixture.intensity))
    const level=row.querySelector('[data-air-level]'), text=ids.size?Math.round(100*peak)+'%':''
    if(level.textContent!==text)level.textContent=text
    for(const [key,label,,property] of layers){
      const fixtures=lightFixtures(ids,key)
      const values=new Set(fixtures.map(fixture=>fixture[property]))
      const mixed=values.size>1||mixedSettings(fixtures,key)&&key!=='color'
      const value=[...values][0]
      if(key==='color'){
        const swatch=row.querySelector('[data-air-swatch]')
        const colors=[...new Set(fixtures.map(fixture=>fixture.color).filter(color=>/^#[0-9a-f]{6}$/i.test(color)))].slice(0,3)
        if(swatch instanceof HTMLElement){
          const background=status.blackout||!colors.length?'':colors.length>1?'conic-gradient('+colors.join(',')+','+colors[0]+')':colors[0]
          if(swatch.dataset.paint!==background){
            swatch.dataset.paint=background
            swatch.style.background=background
          }
          swatch.classList.toggle('empty',status.blackout||!colors.length)
          swatch.title='Colore: '+(mixed?'misto':value?effectLabel(String(value)):'—')
        }
        continue
      }
      const node=row.querySelector('[data-air-layer='+key+']')
      if(!node)continue
      const mark=mixed?'shuffle':value?effectIcons[value]??'activity':''
      if(node.getAttribute('data-icon')!==mark){node.setAttribute('data-icon',mark);node.innerHTML=mark?icon(mark,16):'—'}
      node.setAttribute('title',label+': '+(mixed?'misto':value?effectLabel(String(value)):'—'))
      node.classList.toggle('mixed',mixed)
    }
  }
  if(s.padEdit||(s.liveTab??'controls')!=='controls')return
  const key=s.live2Layer??'color'
  const selectedIds=new Set(s.groups.flatMap(groupIds))
  const selectedFixtures=lightFixtures(selectedIds,key)
  const property=layers.find(([id])=>id===key)[3]
  const selected=new Set(selectedFixtures.map(fixture=>fixture[property]))
  const differentSettings=new Set(s.groups.map(group=>JSON.stringify(scopedLayer({...s,groups:[group]},key))))
  document.getElementById('v2-mixed').hidden=selected.size<=1&&differentSettings.size<=1&&!mixedSettings(selectedFixtures,key)
  const notice=document.getElementById('v2-layer-notice')
  notice.hidden=key!=='color'||!selected.has('Gruppi A/B')
  if(!notice.hidden)notice.textContent='Il gioco A/B governa il colore di parte o di tutta la selezione.'
}
