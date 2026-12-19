import { effectWords,groupIcon,zoneLabel,icon,escape,slider,select,field,button,panel,chip,toggle,effects,distributions,beatIntervals,getProject,getMode } from './ui.mjs'
import { paletteEffects, effectColorSlots, spatialColorEffects } from './color-palette.mjs'
const words=effectWords
export const effectIcons={Static:'target',Circle:'circle','Figure Eight':'eight','Horizontal Sweep':'horizontal','Vertical Sweep':'vertical',
  Wave:'wave',Fan:'fan',Square:'square',Diamond:'diamond',Spiral:'spiral',Bounce:'bounce','Random Smooth':'shuffle',Cross:'cross',
  Lissajous:'lissajous',Solid:'solid','Two Color':'split',Accent:'chase',Rainbow:'rainbow','Color Chase':'chase','Color Bounce':'bounce',
  'Color Wave':'wave','Random Palette':'shuffle',Alternating:'alternate',Fade:'fade',Off:'off',Pulse:'pulse',Chase:'chase',
  Sparkle:'sparkle',Random:'shuffle','Beat Pulse':'clock',Strobe:'strobe'}
export function scopedLayer(s,key) {
  const saved=s.padEdit?.entries[s.padEdit.activeEntry]?.values?.[key]
  if(saved)return saved
  const g=s.groups[0]
  return s.status?.overrides[g]?.[key]?.value??s.status?.overrides.all?.[key]?.value??s.status?.base[key]??getProject(s).base[key]
}
const speed=(prefix,value)=>slider(prefix+'.speed',value.speed,'Velocità',.05,4,.05,v=>v.toFixed(2)+'×')
export const nativeColors=[['white','Bianco LED','#ffffff'],['amber','Ambra LED','#ffaf31'],['uv','UV','#995eff']]
function musicSync(key,value,v2) {
  const intervals=beatIntervals.some(([rate])=>rate===value.division)?beatIntervals:
    [[value.division,(1/value.division).toLocaleString('it-IT',{maximumFractionDigits:2})+' beat'],...beatIntervals]
  const sync='<button type="button" class="live-sync-toggle" data-act="music-sync" data-value="'+key+
    '" aria-pressed="'+value.sync+'">'+icon('clock',18)+'<span>Music Sync</span><strong>'+(value.sync?'ON':'OFF')+'</strong></button>'
  if(v2)return '<section class="v2-sync" aria-label="Battuta"><div class="v2-sync-head">'+sync+'</div>'+
    '<div class="v2-beats" role="group" aria-label="Intervallo in battute a velocità 1×">'+intervals.map(([rate,label])=>
    '<button type="button" data-act="beat-division" data-value="'+key+'/'+rate+'" aria-label="'+escape(label)+
    '" aria-pressed="'+(value.division===rate)+'">'+escape(String(label).replace(/ beat$/,''))+'</button>').join('')+'</div></section>'
  return '<div class="live-sync">'+sync+
    field('Battuta',select(key+'.division',value.division,intervals,
      'title="Intervallo a velocità 1×"'+(value.sync?'':' disabled')))+'</div>'
}
const fx=(prefix,v)=>'<div class="live-effects">'+effects[prefix].map(n=>
  '<button type="button" class="live-effect" data-act="fx" data-value="'+escape(prefix+'/'+n)+'" aria-pressed="'+(v.fx===n)+'">'+
    icon(effectIcons[n],21)+'<span>'+escape(words[n]??n)+'</span></button>').join('')+'</div>'
const liveDetails=(s,id,label,content)=>'<details data-live-detail="'+id+'"'+(s.liveDetails?.[id]?' open':'')+
  '><summary>'+label+'</summary>'+content+'</details>'
const spatialLabels={
  Sync:'Tutti insieme',Progressive:'Ordine nel patch',Mirrored:'Speculare','Odd Even':'Pari / Dispari',
  'Left to Right':'Sinistra → destra','Right to Left':'Destra → sinistra','Front to Back':'Fronte → fondo',
  'Back to Front':'Fondo → fronte','Center Out':'Centro → lati','Outside In':'Lati → centro',Radial:'Radiale',Random:'Casuale'
}
const spatialOrders=distributions.map(key=>[key,spatialLabels[key]])
const colorOrders=spatialOrders.filter(([key])=>!['Mirrored','Odd Even','Random'].includes(key))
const dimShape={Pulse:['Morbidezza',.01,1],'Beat Pulse':['Coda',.01,1],Chase:['Larghezza',.01,1],Strobe:['Durata lampo',.05,.9]}
function palette(c,s) {
  const usesPalette=paletteEffects.includes(c.fx), slots=usesPalette?effectColorSlots(c):[]
  return '<div class="swatches" role="group" aria-label="Palette">'+c.palette.map((color,i)=>
  '<button type="button" class="swatch" style="--swatch:'+escape(color)+'" data-act="swatch" data-value="'+i+
  '" aria-label="Colore '+(i+1)+' '+escape(color)+'" aria-pressed="'+(usesPalette?slots.includes(i):!c.emitter&&c.fx==='Solid'&&(c.solidIndex??0)===i)+
  '" title="'+(usesPalette?'Tocca per includere o togliere · Tieni premuto per modificare':'Tieni premuto per modificare')+'">'+
    (usesPalette&&slots.includes(i)?'<span aria-hidden="true">'+(slots.indexOf(i)+1)+'</span>':'')+'</button>').join('')+
  button('palette-plus',icon('plus',18),{className:'swatch-add',disabled:c.palette.length>=16,title:'Aggiungi colore'})+
  button('palette-minus','−',{className:'swatch-add',disabled:c.palette.length<2,title:'Rimuovi ultimo colore'})+'</div>'+
  (getProject(s).palettes.length?field('Palette salvata',select('palette-select','',[['','Scegli palette'],...getProject(s).palettes.map(v=>[v.id,v.name])])):'')
}
function effectColors(c) {
  if(!paletteEffects.includes(c.fx))return ''
  const slots=effectColorSlots(c)
  return '<div class="effect-colors" role="group" aria-label="Colori usati dall’effetto">'+slots.map((index,order)=>
    '<button type="button" class="effect-color" data-act="swatch" data-value="'+index+'" style="--swatch:'+escape(c.palette[index])+
    '" aria-label="Rimuovi colore '+(order+1)+' dall’effetto"'+(slots.length===1?' disabled':'')+
    '><span aria-hidden="true">'+(order+1)+'</span><span class="effect-color-remove" aria-hidden="true">×</span></button>').join('')+'</div>'
}
export const comboPart=s=>s.liveTab==='combo-dim'?'dim':'color'
export const comboOn=(v,part)=>Boolean(v?.enabled&&(part==='dim'?v.dimMode&&v.dimMode!=='keep':v.mode!=='keep'))
export function getGroupColorDraft(s,part=comboPart(s)) {
  const groups=getProject(s).groups
  const allowed=id=>groups.some(g=>g.id===id)
  const base=s.groupColorDraft?.[part]??s.status?.groupColor??{}
  const a=part==='dim'?base.dimGroupA??base.groupA:base.groupA
  const b=part==='dim'?base.dimGroupB??base.groupB:base.groupB
  const groupA=allowed(a)?a:groups.find(g=>g.id==='beam')?.id??groups[0]?.id
  const groupB=allowed(b)?b:groups.find(g=>g.id==='wash'&&g.id!==groupA)?.id??groups.find(g=>g.id!==groupA)?.id
  return part==='dim'?{groupA,groupB,dimMode:base.dimMode&&base.dimMode!=='keep'?base.dimMode:'pulse',
    dimBeats:base.dimBeats??1,depth:base.depth??1}:
    {groupA,groupB,mode:base.mode&&base.mode!=='keep'?base.mode:'alternate',beats:base.beats??1,
      colorA:base.colorA??'#56e8b3',colorB:base.colorB??'#8c68ff'}
}
const comboColors=[['split','Due colori fissi'],['alternate','Scambio a tempo'],['accent','Accento'],
  ['crossfade','Dissolvenza incrociata'],['wave','Onda colore'],['rainbow','Arcobaleno']]
const comboDimmers=[['pulse','Impulso'],['beat','Impulso a tempo'],
  ['alternate','Alternato A/B'],['crossfade','Dissolvenza A/B']]
const comboTimes=[1,2,4,8,16].map(n=>[n,n+' beat'])

function comboChannel(side,v,groups){
  const tint=v['color'+side]
  const auto=v.mode==='rainbow'
  const swatches=['#ff304d','#ff8a24','#ffe348','#37e696','#28bfff','#395aff','#ac67ff','#ffffff']
  const group=field('Gruppo '+side,select('group-color.group'+side,v['group'+side],groups))
  if(!tint)return group
  return '<div class="combo-channel">'+group+
    field('Colore '+side,'<button type="button" class="combo-custom" data-act="combo-custom" data-value="'+side+
      '" aria-label="Personalizza colore '+side+'" style="--tint:'+escape(tint)+'"'+(auto?' disabled':'')+'></button>')+
    '<div class="combo-palette">'+swatches.map(color=>
      '<button type="button" data-act="combo-tint" data-value="'+side+color+'" aria-label="Colore '+side+' '+color+
      '" style="--tint:'+color+'"'+(auto?' disabled':'')+'></button>').join('')+'</div></div>'
}

export function groupColorView(s,standalone=false) {
  const groups=getProject(s).groups.map(g=>[g.id,g.name])
  const part=comboPart(s),dim=part==='dim',active=comboOn(s.status?.groupColor,part),v=getGroupColorDraft(s)
  const settings=dim?
    field('Effetto dimmer',select('group-color.dimMode',v.dimMode,comboDimmers))+
    field('Intervallo',select('group-color.dimBeats',v.dimBeats,comboTimes))+
    '<div class="combo-depth">'+slider('group-color.depth',v.depth,'Profondità dimmer')+'</div>':
    field('Effetto colore',select('group-color.mode',v.mode,comboColors))+
    field('Intervallo',select('group-color.beats',v.beats,comboTimes,v.mode==='split'?'disabled':''))
  const controls=groups.length<2?'<p class="empty">Crea almeno due gruppi nel Patch.</p>':
    '<div class="combo-channels">'+comboChannel('A',v,groups)+comboChannel('B',v,groups)+'</div>'+
    '<div class="combo-effects">'+settings+'</div>'+
    '<p class="combo-hint">'+(dim?'Il dimmer attenua i livelli Live. I fari condivisi seguono A.':
      'Con Accento, un solo faro passa al colore B a ogni intervallo. Gli altri restano sul colore A.')+'</p>'+
    '<div class="combo-actions">'+button('group-color-stop','Ferma',{value:part,className:'ghost',disabled:!active})+
    button('group-color-run',active?'Aggiorna combo':'Avvia combo',{value:part,className:'primary',disabled:v.groupA===v.groupB})+'</div>'
  const heading='<span>'+icon(dim?'pulse':'palette',18)+(dim?' Combo dimmer':' Combo colore')+'</span><strong id="group-color-state"'+(active?' class="enabled"':'')+'>'+
    (active?'ATTIVA':'SPENTA')+'</strong>'
  return standalone?'<section id="group-color-panel" class="panel group-color-panel"><div class="combo-heading">'+heading+
    '</div>'+controls+'</section>':
    '<details id="group-color-panel" class="panel group-color-panel"'+(s.groupColorOpen?' open':'')+'><summary>'+
    heading+'</summary>'+controls+'</details>'
}
export function liveControls(s,v2=false) {
  const p=getProject(s), t=s.status
  const movement=scopedLayer(s,'move'), color=scopedLayer(s,'color'), dim=scopedLayer(s,'dim'), optics=scopedLayer(s,'optics')
  const target=p.patch.filter(f=>s.groups.includes('all')||p.groups.some(g=>s.groups.includes(g.id)&&g.members.includes(f.id)))
  const channels=target.flatMap(f=>getMode(s,f)?.channels??[])
  const has=(...k)=>channels.some(c=>k.includes(c.kind))
  const smoke=p.patch.filter(f=>getMode(s,f)?.channels.some(c=>c.kind==='smoke'))
  const groups='<section class="live-targets" aria-label="Gruppi da controllare"><div class="live-target-meta"><strong>Gruppi</strong><span>'+
    target.length+(target.length===1?' faro selezionato':' fari selezionati')+
    (s.groups.length>1&&!s.groups.includes('all')?' · effetti distribuiti insieme, riga per riga':'')+'</span></div>'+
    '<div class="group-bar"><div class="group-buttons">'+[['all','Tutte le luci'],...p.groups.map(g=>[g.id,g.name])].map(([id,n])=>
      '<button class="live-group" type="button" data-act="group" data-value="'+escape(id)+'" aria-pressed="'+s.groups.includes(id)+'">'+
      icon(groupIcon(s,id),17)+'<span>'+escape(n)+'</span></button>').join('')+'</div>'+
    '<div class="group-dimmer">'+slider('groupLevel',t?.levels[s.groups[0]]??1,'Dimmer gruppo',0,1,.01)+
    slider('liveTransition',(s.transition??350)/1000,'Transizione effetti',0,3,.1,v=>Number(v).toFixed(1)+' s')+'</div></div></section>'
  const faderLane=(key,value)=>'<div class="live-fader-lane">'+fx(key,value)+'<div class="live-faders">'+speed(key,value)+'</div></div>'
  const withSettings=(key,title,body,settings,extra='')=>v2?
    '<div class="v2-layer-body"><div>'+body+'</div><section class="v2-layer-settings"><div class="v2-section-head"><h3>'+
    title+'</h3>'+extra+'</div>'+settings+'</section></div>':body+liveDetails(s,key,title,settings)
  const moveSettings='<div class="two">'+slider('move.x',movement.x,'Ampiezza X')+slider('move.y',movement.y,'Ampiezza Y')+'</div>'+
    '<div class="two">'+field('Zona',select('move.zone',movement.zone,p.zones.map(z=>[z,zoneLabel(z)])))+field('Distribuzione',select('move.distribution',movement.distribution,distributions))+'</div>'+
    '<div class="two">'+slider('move.phase',movement.phase,'Fase',-1,1,.01)+slider('move.spread',movement.spread,'Distribuzione fase')+
    slider('move.rotation',movement.rotation,'Rotazione',-180,180,1,v=>v+'°')+slider('move.smooth',movement.smooth,'Smussatura')+
    slider('move.offsetX',movement.offsetX,'Offset X',-1,1)+slider('move.offsetY',movement.offsetY,'Offset Y',-1,1)+'</div>'+
    '<div class="row wrap">'+toggle('move.mirror',movement.mirror,'Specchio')+toggle('move.reverse',movement.reverse,'Inverti')+'</div>'
  const moveEffects=faderLane('move',movement)
  const moveField=musicSync('move',movement,v2)+withSettings('move','Impostazioni movimento',moveEffects,moveSettings,
    button('live-default-range','X e Y al 100%',{value:'move',className:'ghost'}))
  const native=nativeColors.filter(([kind])=>has(kind)).map(([kind,label,swatch])=>
    '<button type="button" class="native-led" data-act="native-color" data-value="'+kind+'" aria-pressed="'+(color.emitter===kind)+
    '" aria-label="'+label+'" title="'+label+'"><i style="--native-color:'+swatch+'"></i></button>').join('')
  const dedicated=v2&&native?'<div class="v2-native-colors" role="group" aria-label="Colori LED dedicati">'+native+'</div>':''
  const colorsInEffect=paletteEffects.includes(color.fx)
  const palettePanel='<h4>Palette</h4>'+palette(color,s)+dedicated+
    (colorsInEffect?'<h4>Colori dell’effetto</h4><small class="color-palette-hint">'+(color.fx==='Accent'?'1 · Sfondo, 2 · Faro in evidenza. Scegli due colori diversi.':'Tocca la palette per scegliere i colori.')+'</small>'+effectColors(color):'')
  const colorSettings=
    (spatialColorEffects.includes(color.fx)?field('Ordine dei fari',select('color.distribution',color.distribution??'Progressive',colorOrders)):'')
  const colorEffects=faderLane('color',color)
  const colorField=musicSync('color',color,v2)+(v2?
    withSettings('color','Impostazioni colore',colorEffects,palettePanel+colorSettings):
    colorEffects+palettePanel+(colorSettings?liveDetails(s,'color','Impostazioni colore',colorSettings):''))
  const dimEffects=fx('dim',dim)+'<div class="live-faders dim-faders">'+slider('dim.min',dim.min,'Minimo',0,dim.max)+
    slider('dim.max',dim.max,'Massimo',dim.min,1)+speed('dim',dim)+'</div>'
  const dimSettings=field('Ordine dei fari',select('dim.distribution',dim.distribution,spatialOrders))+
    '<div class="two">'+slider('dim.spread',dim.spread,'Distribuzione fase')+(dimShape[dim.fx]?
      slider('dim.fade',dim.fade,dimShape[dim.fx][0],dimShape[dim.fx][1],dimShape[dim.fx][2]):'')+'</div>'+
    '<div class="row">'+toggle('dim.reverse',dim.reverse,'Inverti')+'</div>'
  const dimField=musicSync('dim',dim,v2)+withSettings('dim','Distribuzione e forma',dimEffects,dimSettings)
  const optical=['gobo','goboRotation','prism','prismRotation','zoom','focus','frost'].filter(k=>has(k))
  const opticalControls='<div class="two">'+(optical.length?optical:Object.keys(optics)).map(k=>slider('optics.'+k,optics[k]??0,k)).join('')+'</div>'
  // Flash e strobo restano nei pad e in Tutto On; Smart Show è nascosto per ora.
  const tools=(smoke.length>1?field('Macchina del fumo',select('smoke-fixture',s.smokeFixture||smoke[0].id,smoke.map(f=>[f.id,f.name]))):'')+
    (optical.length?opticalControls:'')
  return {groups, cards:{
    dim:panel('Dimmer','dim',s.padEdit||has('dimmer','red','green','blue','white','amber','uv','shutter','colorWheel')?dimField:'<p class="empty">Nessun dimmer nei gruppi selezionati.</p>','','dim-panel'),
    color:panel('Colore','palette',colorField,'','color-panel'),
    move:panel('Movimento','move',s.padEdit||has('pan','tilt')?moveField:'<p class="empty">Nessun movimento nei gruppi selezionati.</p>','','move-panel'),
    ...(s.padEdit?{optics:panel('Ottiche','fixture',opticalControls,'','optics-panel')}:{})
  },extras:'<div class="live-extras">'+(!v2&&s.groups.includes('all')?groupColorView(s):'')+
    (tools?'<section class="panel">'+liveDetails(s,'tools','Altri comandi live',tools)+'</section>':'')+'</div>'}
}
export function liveView(s) {
  const p=getProject(s)
  const {groups,cards,extras}=liveControls(s)
  return '<div class="page-title"><div><h1>Manuale</h1><p>'+escape(p.name)+' <span class="sep">/</span> '+p.patch.length+' fari</p></div>'+
    '<div class="title-actions"><a class="small-link" href="#livesim" target="_blank" rel="noopener" title="Nuova scheda">'+icon('beam',17)+' LiveSim '+icon('external',13)+'</a></div></div>'+
    groups+'<div class="live-grid">'+
    Object.values(cards).join('')+
    panel('Preset','presets','<div class="effects">'+(p.presets.length?p.presets.map(v=>chip('recall',v.name,v.id)).join(''):'<p class="empty">Nessun preset salvato.</p>')+'</div>',
      '<a class="small-link" href="#presets">Gestisci</a>','preset-panel')+
    '</div>'+extras
}
export function updateLive(s) {
  const t=s.status
  if(!t)return
  const groupOn=comboOn(t.groupColor,comboPart(s))
  for(const part of ['color','dim']){
    const tab=document.querySelector('[data-act=v2-tab][data-value=combo-'+part+']')
    if(tab)tab.classList.toggle('combo-on',comboOn(t.groupColor,part))
  }
  const state=document.querySelector('#group-color-state')
  if(state){state.textContent=groupOn?'ATTIVA':'SPENTA';state.classList.toggle('enabled',groupOn)}
  const run=document.querySelector('[data-act=group-color-run]')
  const label=groupOn?'Aggiorna combo':'Avvia combo'
  if(run&&run.textContent!==label)run.textContent=label
  const stop=document.querySelector('[data-act=group-color-stop]')
  if(stop instanceof HTMLButtonElement)stop.disabled=!comboOn(t.groupColor,stop.dataset.value)
  const cooldown=Math.ceil(t.cooldown/1000)
  const smokeLabel=document.querySelector('#top-smoke-label')
  // Il testo resta sempre "Fumo": attivo = verde, raffreddamento = attenuato con i secondi nel suggerimento.
  const smokeTop=smokeLabel?.closest('button')
  if(smokeTop){
    smokeTop.classList.toggle('cooling',!t.smoke&&cooldown>0)
    smokeTop.title=t.smoke?'Fumo attivo':cooldown>0?'Fumo in raffreddamento · '+cooldown+' s':'Tenere premuto per il fumo'
  }
  for(const el of document.querySelectorAll('[data-act=hold][data-value=flash]')){
    if(el instanceof HTMLButtonElement)el.disabled=t.blackout||!s.client
  }
  const patched=getProject(s).patch.some(f=>getMode(s,f)?.channels.some(c=>c.kind==='smoke'))
  const available=t.smokeFixtures?.length??Number(patched)
  for(const smokeButton of document.querySelectorAll('[data-act=hold][data-value=smoke]')){
    if(!(smokeButton instanceof HTMLButtonElement))continue
    smokeButton.disabled=t.blackout||!s.client||cooldown>0||!available
    smokeButton.classList.toggle('emitting',Boolean(t.smoke))
    smokeButton.title=!available?(patched?'Profilo macchina del fumo da verificare':'Nessuna macchina del fumo in patch'):
      cooldown>0?'Fumo in raffreddamento':t.blackout?'Blackout attivo':'Tieni premuto il pulsante o la barra spaziatrice'
    smokeButton.setAttribute('aria-keyshortcuts','Space')
  }
}
