import { monitorLive, activeSample, trackCommand } from './live-performance.mjs'
import { bindPatchDrag } from './patch-drag.mjs'
import { ask } from './dialog.mjs'
import { $, $$, icon, escape as e, button, field, getProject, getMode, readField, sortedUnique } from './ui.mjs'
import { scopedLayer, updateLive, comboPart, getGroupColorDraft } from './live.mjs'
import { effectColorSlots, paletteEffects, replacePalette } from './color-palette.mjs'
import { defaultScene, modifiedName } from './pad-banks.mjs'
import { liveV2View, updateLiveV2, padEntryKeys, padReady, padShortcutLabel } from './live-v2.mjs'
import { beamPreviewView, updateBeamPreview } from './beam-preview.mjs'
import { liveLoadable, showMenu, showsView } from './shows.mjs'
import { djLinkDefaults } from './djlink-settings.mjs'
import { updatePioneerSettings } from './pioneer-settings.mjs'
import { hostView, hostWidget, updateHostControls, updateHostView } from './host-view.mjs'
import { filterPatchCatalog } from './patch-batch.mjs'
import { calibrationView, moving,
  remember, normalize, changeZone, drawCalibration, corners, setHandle, zoneCenter, moveCalibrationCenter } from './calibration.mjs'
import { patchView, fixtureView, stageView, presetView, settingsView, simulatorView, updatePages } from './pages.mjs'
import { pickInstaller, renderUpdateStatus, uploadInstaller } from './update-settings.mjs'
import { renderDevices } from './devices-settings.mjs'
import { patchActions } from './patch-actions.mjs'
import { settingsActions } from './settings-actions.mjs'
import { calibrationActions } from './calibration-actions.mjs'
import { wizardActions } from './wizard-actions.mjs'
import { api, controllerConnection, report } from './controller-connection.mjs'
import { createLiveTest, devModeEnabled, setDevMode } from './live-test.mjs'

addEventListener('error',event=>report('error',(event.error?.stack??event.message)+' @ '+event.filename+':'+event.lineno))
addEventListener('unhandledrejection',event=>report('rejection',event.reason?.stack??event.reason))

// Navigazione in due modalità: Live (si usa dal vivo) e Prepara (si costruisce lo show), più Preferenze.
// Il titolo del gruppo compare prima della sua prima voce.
const navigation=[
  ['live2','Live','grid','Live'],['livesim','LiveSim','beam','Live'],
  ['shows','Show','shows','Prepara'],['patch','Patch','patch','Prepara'],['calibration','Calibrazione','target','Prepara'],
  ['stage','Stage','stage','Prepara'],['presets','Preset','presets','Prepara'],['fixtures','Fixture','fixture','Prepara'],
  ['settings','Impostazioni','settings','Preferenze'],['simulator','Monitor DMX','sim','Preferenze'],['pi','Raspberry Pi','activity','Preferenze']
]
const navMode=route=>navigation.find(item=>item[0]===route)?.[3]==='Live'?'play':'prepare'
// Smart Show nascosto per ora (decisione del 17/12): la vista resta nel codice ma non ha più una rotta.
const views={live2:liveV2View,livesim:beamPreviewView,shows:showsView,patch:patchView,fixtures:fixtureView,calibration:calibrationView,stage:stageView,
  presets:presetView,settings:settingsView,simulator:simulatorView,pi:hostView}
const brandName='DEA SMART DMX'
const brandMark='<img class="brand-mark" src="/icon.svg" width="40" height="40" alt="">'
const brandContent=brandMark+'<div class="brand-name"><strong>DEA</strong><span>SMART DMX</span></div>'
const app=$('#app')
const s={page:'live2',groups:['all'],online:false,connected:false,config:null,revision:0,client:null,desk:{view:'live2',revision:-1},liveShows:/** @type {string[]} */([])}
s.sidebarCollapsed=matchMedia('(max-width:690px)').matches
try {
  const saved=localStorage.getItem('smart-dmx-sidebar')
  if(saved==='open'||saved==='closed')s.sidebarCollapsed=saved==='closed'
}catch{}
// Durata della dissolvenza quando si cambia effetto in Live, salvata sul dispositivo.
s.transition=350
try {
  const saved=Number(localStorage.getItem('smart-dmx-transition'))
  if(localStorage.getItem('smart-dmx-transition')!==null&&Number.isInteger(saved)&&saved>=0&&saved<=3000)s.transition=saved
}catch{}
// Nuova Live: pad e controlli affiancati, scelta per dispositivo.
try {s.liveSplit=localStorage.getItem('smart-dmx-live-split')==='on'}catch{s.liveSplit=false}
// Modalità sviluppatore: per dispositivo, mostra il tasto Test live nella barra in alto.
s.devMode=devModeEnabled()
let toastTimer,hold,drag,renderTimer,lastFingerprint='', draftRevision, rangePointer, lastMaster=0
let holdRequest=Promise.resolve()
let flashSeq=0
let lastOutputWarning=''
const controlsFingerprint=t=>t?JSON.stringify([t.overrides,t.base,t.smart,t.levels,t.groupColor,t.net.mode,t.blackout]):''
let swatchPress=null,colorEditor=null
const blockedSwatches=new WeakSet()
const padPresses=new Map()
const padPressRequests=new Map()
const heldPadKeys=new Set()
const clone=structuredClone
const uid=()=>globalThis.crypto?.randomUUID?.()??Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
const p=()=>getProject(s)
const show=(text,bad=false)=>{
  const t=$('#toast');t.hidden=false;t.textContent=text;t.className=bad?'error':''
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true},3800)
}
const safe=fn=>Promise.resolve().then(fn).catch(err=>show(err.message,true))
/** Avviso con Annulla per 5 secondi dopo una cancellazione di contenuti. */
function showUndo(text,restore) {
  const t=$('#toast');t.hidden=false;t.className='undo';t.textContent=text
  const undo=document.createElement('button')
  undo.type='button';undo.textContent='Annulla'
  undo.addEventListener('click',()=>{t.hidden=true;clearTimeout(toastTimer);safe(restore)},{once:true})
  t.append(undo)
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true},5000)
}
/** Toglie un elemento da una lista dello show e permette di rimetterlo al suo posto. */
async function removeWithUndo(message,key,id) {
  const list=p()[key]??[], index=list.findIndex(item=>(item.id??item.slot)===id)
  if(index<0)return
  const item=clone(list[index])
  await mutate((_,project)=>{project[key]=project[key].filter(entry=>(entry.id??entry.slot)!==id)})
  showUndo(message,async()=>{
    await mutate((_,project)=>{
      project[key]??=[]
      if(!project[key].some(entry=>(entry.id??entry.slot)===id))project[key].splice(Math.min(index,project[key].length),0,item)
    })
    render();show('Ripristinato')
  })
}
// La vista Manuale non c'è più: la Live è l'unica vista di controllo.
const isLiveView=()=>s.page==='live2'
const deskLocked=()=>isLiveView()&&s.page!==s.desk.view
const monitorOnly=()=>deskLocked()||s.page==='livesim'
const deskName=(/** @type {string} */ _view)=>'Live'
const commandContext=()=>({client:s.client,view:isLiveView()?s.page:s.desk.view,deskRevision:s.desk.revision})
/** @type {ReturnType<typeof createLiveTest>|null} */
let liveTest=null
const command=(c,context=commandContext())=>{
  const started=performance.now()
  // Ogni fronte del flash parte subito. Anche reset e stop invalidano i fronti ancora in rete.
  if(context.client&&(c.type==='flash'||c.type==='blackout'||c.type==='resetLive'||c.type==='liveTest'&&c.action==='stop')){
    c={...c,flashSeq:++flashSeq}
  }
  const request=api('/api/command','POST',{command:c,...context},3000)
  if(activeSample){
    const finish=trackCommand(activeSample)
    request.then(()=>finish(performance.now()-started,false),()=>finish(performance.now()-started,true))
  }
  if(liveTest?.running())request.then(()=>liveTest?.observeCommand(c,performance.now()-started,null),
    error=>liveTest?.observeCommand(c,performance.now()-started,error))
  return request
}
function applyDesk(value,authoritative=false){
  if(!value||!authoritative&&value.revision<=s.desk.revision)return
  if(s.desk.revision!==value.revision||s.desk.view!==value.view){
    releaseHold(false);releasePadPresses(false)
  }
  s.desk=value
}
function applyConfig(data) {
  if(data.stream===1)s.stream=true
  if(s.config&&data.revision<s.revision)return
  s.hostControls=data.hostControls
  s.liveShows=data.liveShows??[]
  applyDesk(data.desk)
  if(s.config?.active!==data.config.active){
    calibrationPage.releaseCalibration()
    Object.assign(s,{groups:['all'],cal:null,calIds:null,calLead:null,groupColorDraft:null,stage:null,patchDraft:null,patchBatch:null,patchUniverse:1,dmxSelected:null,dmxAddress:null,groupDraft:null,settingsDraft:null,musicDraft:null,presetDraft:null})
    draftRevision=undefined
    s.padEdit=null;s.padEditMode=false;s.padBank=0
    s.stageSelected=s.stageLayout=s.stageLayoutName=s.djLinkDraft=null
  }
  if(s.patchBatch?.preview && s.patchBatch.preview.revision!==data.revision){
    s.patchBatch.preview=null
    s.patchBatch.error='Il patch è cambiato. Aggiorna l’anteprima degli indirizzi.'
  }
  s.config=data.config; s.revision=data.revision
  if(s.groupDraft?.automatic)s.groupDraft=p().groups.find(g=>g.id===s.groupDraft.id)??null
  if(data.auth)s.passwordConfigured=data.auth.passwordConfigured
  s.groups=s.groups.filter(id=>id==='all'||p().groups.some(g=>g.id===id))
  if(!s.groups.length)s.groups=['all']
  if(s.calIds||s.cal){
    const available=new Set(moving(s).map(f=>f.id))
    if(s.calIds)s.calIds=s.calIds.filter(id=>available.has(id))
    if(s.cal&&!available.has(s.cal.id)){calibrationPage.releaseCalibration();s.cal=s.calLead=null}
  }
}
async function mutate(fn) {
  if(draftRevision!==undefined && draftRevision!==s.revision)throw new Error('Dati aggiornati da un altro client. Riapri la pagina per ricaricare la bozza.')
  const config=clone(s.config)
  const revision=s.revision
  await fn(config,config.projects[config.active])
  applyConfig(await api('/api/config','PUT',{config,revision}))
  draftRevision=undefined
  render()
}
function renderLogin(message='') {
  monitorLive(false)
  connection.hideOverlay()
  app.innerHTML='<div class="login"><div class="login-panel"><div class="brand">'+brandContent+'</div><h1>Apri il controller</h1>'+
    '<p>Accedi con la tua password o con la chiave generata dal server.</p><form id="login-form"><label class="field"><span>Password o chiave del server</span>'+
    '<input type="password" name="key" autocomplete="current-password" required></label>'+
    '<button class="primary" type="submit">Accedi '+icon('right',17)+'</button></form><p id="login-error" role="status">'+e(message)+'</p></div></div>'
}
const connection=controllerConnection(s,{
  onConfig:applyConfig,
  onMessage:handleControllerMessage,
  onDisconnect:releaseDisconnectedControls,
  onExpired:()=>{s.config=null;renderLogin('Sessione terminata.')},
  onLatency:ms=>liveTest?.observeLatency(ms)
})
// Versione del server vista al primo collegamento: se dopo un aggiornamento cambia, la pagina aperta è vecchia e va ricaricata.
let serverVersion=null
function handleControllerMessage(type,value){
  try{controllerMessage(type,value);return true}
  catch(error){
    console.error(error)
    report('handler',type+': '+(error?.stack??error))
    show('Errore dell’interfaccia ('+type+'): '+(error?.message??error),true)
    return false
  }
}
function controllerMessage(type,value){
  if(type==='hello'){
    s.hostPower=null
    if(typeof value.version==='string'){
      if(serverVersion!==null&&serverVersion!==value.version){
        connection.pause()
        show('Controller aggiornato alla '+value.version+': ricarico l’app…')
        setTimeout(()=>location.reload(),300)
        return
      }
      serverVersion=value.version
    }
    s.localScreen=value.local===true
    s.desktop=value.desktop
    s.client=value.id; s.online=true; s.connected=true; s.status=value.status; s.host=value.host; s.updates=value.updates
    lastFingerprint=controlsFingerprint(s.status)
    s.pioneerMidi=value.pioneerMidi
    if(!needsRoute)connection.send(s.page==='simulator'?'dmx:1':'dmx:0')
    connection.updateOverlay()
    applyDesk(value.desk,true)
    applyConfig(value)
    if(needsRoute){needsRoute=false;route()}
    else {subscribeDetail();render()}
  }
  if(type==='desk'){
    applyDesk(value)
    if(isLiveView()||s.page==='livesim')render()
    else updateTelemetry()
  }
  if(type==='config'){
    // Chi ha salvato ha già applicato e disegnato questa revisione dalla risposta: niente secondo render completo.
    const known=Boolean(s.config)&&value.revision===s.revision
    applyConfig(value)
    if(known)updateTelemetry()
    else if(draftRevision===undefined)render();else updateTelemetry()
  }
  if(type==='auth')updateAuth(value)
  if(type==='hostControls'){s.hostControls=value;updateTelemetry()}
  if(type==='hostPower'&&(value?.action==='reboot'||value?.action==='poweroff')){s.hostPower={action:value.action,at:Date.now()};return}
  if(type==='pioneerMidi'){
    s.pioneerMidi=value
    if(s.page==='settings')updatePioneerSettings(s)
  }
  if(type==='dmxFrames'&&s.page==='simulator'){s.dmxFrames=value;updatePages(s)}
  if(type==='updates'){
    const previous=s.updates?.release?.tag
    s.updates=value
    const tab=$('[data-act=settings-section][data-value=updates]')
    if(tab)tab.innerHTML=icon('power',18)+' Aggiornamenti'+(value.release?' · '+e(value.release.tag):'')
    renderUpdateStatus(s)
    if(value.release&&previous!==value.release.tag)show('Aggiornamento disponibile · '+value.release.tag)
  }
  if(type==='host'){
    s.host=value
    updateHostView(s)
    if(s.page==='settings')updatePages(s)
  }
  if(type==='status'){
    const previous=s.status
    const previousMode=previous?.net.mode
    const wasBlackout=s.status?.blackout
    s.status=value
    if(previousMode&&previousMode!==value.net.mode){
      calibrationPage.releaseCalibration()
      if(value.net.mode==='live'&&s.cal?.tool==='limits'){
        s.cal.tool='zone'
        if(drag?.xy)drag=null
      }
    }
    if(!wasBlackout&&value.blackout&&s.cal?.identify){
      s.cal.identify=false
      if(s.calControl?.point)s.calControl.point.identify=false
    }
    if(['patch','settings','fixtures'].includes(s.page)&&previousMode&&value.net.mode!==previousMode)render()
    else updateTelemetry(previous)
    if(previous&&previousMode===value.net.mode&&wasBlackout===value.blackout&&
      previous.base===value.base&&previous.overrides===value.overrides&&previous.levels===value.levels&&
      previous.groupColor===value.groupColor&&previous.smart===value.smart)return
    const fingerprint=controlsFingerprint(value)
    if(lastFingerprint && fingerprint!==lastFingerprint){
      clearTimeout(renderTimer)
      renderTimer=setTimeout(()=>{
        if(!drag&&!hold&&!padPresses.size&&!swatchPress&&!colorEditor&&!s.padEdit&&rangePointer==null&&!$(':focus-visible:is(input,select,textarea)')&&!$('details[open]:not(#show-menu)')&&['live2','shows'].includes(s.page))render()
      },160)
    }
    lastFingerprint=fingerprint
  }
}
function releaseDisconnectedControls(){
  masterFlight=null
  colorEditor?.close()
  updateHostView(s)
  calibrationPage.releaseCalibration()
  releaseHold(false);releasePadPresses(false);updateTelemetry()
}
// La scheda Dispositivi si aggiorna da sola finché è aperta.
async function loadDevices(){
  if(s.page!=='settings'||s.settingsSection!=='devices'||!s.online)return
  try{s.devices=await api('/api/devices');renderDevices(s)}catch{}
}
setInterval(loadDevices,3000)
function subscribeDetail(){
  if(s.stream)connection.send(['settings','simulator','pi'].includes(s.page)?'detail:1':'detail:0')
}
function route() {
  cancelSwatchPress()
  colorEditor?.close()
  $('#show-menu')?.removeAttribute('open')
  const hash=location.hash.slice(1)
  // #live (la vecchia Manuale) e qualunque indirizzo sconosciuto aprono la Live.
  s.page=hash==='preview'?'livesim':Object.hasOwn(views,hash)?hash:'live2'
  s.navMore=false
  subscribeDetail()
  if(s.page!=='simulator')s.dmxFrames=null
  connection.send(s.page==='simulator'?'dmx:1':'dmx:0')
  document.title=isLiveView()?deskName(s.page)+' — '+brandName:s.page==='livesim'?'LiveSim — '+brandName:brandName
  draftRevision=undefined
  if(s.page!=='live2'){s.padEdit=null;s.padEditMode=false}
  if(s.page==='patch'){s.patchDraft=null;s.patchBatch=null;s.groupDraft=null}
  if(s.page==='fixtures'){s.fixtureDraft=null}
  if(s.page==='settings'){s.settingsDraft=null;s.musicDraft=null;s.djLinkDraft=null}
  if(s.page==='stage'){s.stage=s.stageSelected=s.stageLayout=s.stageLayoutName=null}
  if(s.page==='calibration'){s.cal=null;calibrationPage.stopPreview()}
  render()
}
function header() {
  const t=s.status
  const live=isLiveView()
  const inert=monitorOnly()?' inert':''
  const menuLabel=s.sidebarCollapsed?'Apri navigazione':'Chiudi navigazione'
  return '<header class="topbar'+(live?' live-topbar':'')+'"><div class="top-start">'+
    // Il logo apre e chiude la navigazione (sul telefono il logo sta nella barra in alto).
    '<button type="button" class="top-brand" data-act="sidebar-toggle" aria-controls="app-navigation" aria-expanded="'+!s.sidebarCollapsed+
    '" aria-label="'+menuLabel+'" title="'+menuLabel+'">'+brandMark+'</button>'+
    '<div class="connection output-pill" data-output="sim"><i id="connection-led" class="led"></i><div><span id="mode-label">SIMULAZIONE</span><small id="node-label">Collegamento…</small></div>'+
      '</div>'+
    hostWidget(s)+'</div>'+
    '<div class="top-controls"'+inert+'><div class="bpm"><label for="bpm">BPM</label><input id="bpm" data-field="bpm" aria-label="BPM manuale" type="number" min="30" max="300" step=".1" value="'+
    (t?.clock.bpm.toFixed(1)??'124.0')+'"><small id="bpm-source">MANUALE</small>'+
    '<div class="beat-meter" id="beat-meter" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div>'+
    button('tap','<span>TAP</span>',{className:'action tap'})+
    button('beat',icon('downbeat',16),{className:'icon-btn beatreset',title:'Reset fase della battuta'})+'</div>'+
    '<div class="top-master"'+inert+'><label for="master">MASTER <strong id="master-value">'+Math.round((t?.master??1)*100)+'%</strong></label>'+
    '<input id="master" data-field="master" type="range" min="0" max="1" step=".01" aria-label="Dimmer master" value="'+(t?.master??1)+'"></div>'+
    // Barra identica in tutte le view: fuori dalla Live Fumo e Tutto On restano visibili ma bloccati, con il motivo.
    '<div class="top-end"'+inert+'>'+
      (s.devMode?button('live-test',icon('activity',16)+' <span>'+(liveTest?.running()?'Ferma test':'Test live')+'</span>',
        {className:'ghost live-test-toggle'+(liveTest?.running()?' running':''),title:'Test automatico della Live con report di latenza e frame'}):'')+
      // Smart Show nascosto: il pulsante compare solo se è rimasto acceso, per poterlo spegnere.
      button('smart-toggle',icon('smart',16)+' <span id="smart-label">SMART OFF</span>',{className:'ghost smart-state'}).replace('<button ','<button '+(t?.smart.enabled?'':'hidden '))+
      button('hold',icon('smoke',18)+' <span id="top-smoke-label">Fumo</span>',{value:'smoke',className:'top-hold'+(live?'':' locked'),disabled:true,
        title:live?'Tenere premuto per il fumo':'Disponibile nelle viste Live'})+
      button('hold',icon('bolt',18)+' <span>Tutto On</span>',{value:'flash',className:'top-hold all-flash'+(live?'':' locked'),disabled:true,
        title:live?'Tutte le luci bianche al massimo finché tieni premuto':'Disponibile nelle viste Live'})+
    button('live-reset',icon('reset',18)+' <span>Reset</span>',{className:'top-reset',title:'Reset master · Canc'})+
    button('blackout',icon('power',18)+' <span>BLACKOUT</span>',{className:'blackout on',title:'Blackout acceso / spento · Esc'})+'</div></header>'
}
// Vista non attiva: si vede tutto (pad, In onda) in sola lettura, con un banner compatto per prendere il controllo.
function deskGate(){
  return '<section class="desk-banner v2-desk-gate" role="status">'+icon('lock',18)+
    '<p><strong>Controllo su '+deskName(s.desk.view)+'</strong><span>Questa vista è in sola lettura.</span></p>'+
    '<a class="small-link" href="#'+s.desk.view+'">Apri '+deskName(s.desk.view)+'</a>'+
    button('take-live-desk','Usa '+deskName(s.page),{className:'primary',disabled:!s.client})+'</section>'+
    '<div class="desk-readonly" inert>'+views[s.page](s)+'</div>'
}
function syncMonitor(){
  monitorLive(Boolean(s.config&&s.devMode&&isLiveView()&&!document.hidden))
}
function render() {
  syncMonitor()
  const started=activeSample?performance.now():0
  if(!s.config){renderLogin();return}
  const current=$('.workspace')?.scrollTop??0
  const menuOpen=$('#show-menu')?.hasAttribute('open')??false
  app.innerHTML='<div class="shell'+(s.sidebarCollapsed?' sidebar-collapsed':'')+(s.navMore?' nav-more-open':'')+'" data-mode="'+navMode(s.page)+'"><aside id="app-navigation" class="sidebar">'+
    '<button type="button" class="brand" data-act="sidebar-toggle" aria-controls="app-navigation" aria-expanded="'+!s.sidebarCollapsed+
    '" aria-label="'+(s.sidebarCollapsed?'Apri navigazione':'Chiudi navigazione')+'" title="Apri o chiudi la navigazione">'+brandContent+'</button><nav aria-label="Navigazione">'+
    navigation.map(([route,label,ico,group],index)=>{
      if(route==='pi'&&s.desktop)label='Hardware'
      const current=s.page===route
      // La console Tauri usa una sola WebView. Nei browser LiveSim resta affiancabile alla Live.
      const newTab=route==='livesim'&&!current&&s.desktop!=='local'
      const attrs=current?' class="current" aria-current="page"':newTab?' target="_blank" rel="noopener" title="Apri LiveSim in una nuova scheda"':''
      const heading=group&&group!==navigation[index-1]?.[3]?'<p class="nav-group">'+group+'</p>':''
      const kind=group==='Live'?'':' class="nav-prep"'
      return heading+'<a href="#'+route+'" aria-label="'+e(label)+'"'+(current?attrs.replace('class="current"','class="current'+(kind?' nav-prep':'')+'"'):attrs+kind)+'>'+icon(ico)+'<span>'+label+'</span>'+
        (newTab?'<i class="nav-new-tab">'+icon('external',12)+'</i>':'')+'</a>'
    }).join('')+'<button type="button" class="nav-more" data-act="nav-more" aria-expanded="'+Boolean(s.navMore)+'">'+icon('menu',18)+'<span>'+(s.navMore?'Chiudi':'Prepara')+'</span></button>'+
    '</nav><div class="sidebar-footer">'+
    // DMX in alto e separato: verde acceso, rosso spento. Sotto, show e comandi del Pi.
    '<button type="button" class="sidebar-artnet" data-act="artnet-toggle" role="switch"'+
    ' aria-label="Uscita DMX (Art-Net)" aria-checked="false" disabled>'+icon('network',24)+
    '<span class="sidebar-artnet-label">DMX</span><strong id="artnet-switch-state">Spento</strong></button>'+
    '<div class="sidebar-divider" role="presentation"></div>'+showMenu(s,menuOpen)+
    (s.desktop?(s.desktop==='local'?'<a class="ghost sidebar-terminal" href="/desktop/">'+icon('network',17)+'<span>Desktop Manager</span></a>':''):
    '<div class="sidebar-power" role="group" aria-label="Raspberry Pi">'+
    '<button type="button" class="ghost" data-act="pi-power" data-value="reboot" disabled title="Riavvia il Raspberry Pi" aria-label="Riavvia il Raspberry Pi">'+icon('reboot',17)+'<span>Riavvia</span></button>'+
    '<button type="button" class="ghost sidebar-poweroff" data-act="pi-power" data-value="poweroff" disabled title="Spegni il Raspberry Pi" aria-label="Spegni il Raspberry Pi">'+icon('power',17)+'<span>Spegni</span></button>'+
    '</div>'+(s.localScreen?'<button type="button" class="ghost sidebar-terminal" data-act="pi-terminal" title="Passa al terminale del Raspberry Pi" aria-label="Vai al terminale">'+
      icon('terminal',17)+'<span>Terminale</span></button>':''))+'</div></aside>'+
    '<div class="main">'+header()+'<div class="workspace">'+(deskLocked()?deskGate():views[s.page](s))+'</div></div></div>'
  $('.workspace').scrollTop=current
  updateHostView(s)
  if(s.page==='patch'&&s.patchBatch)filterPatchCatalog(s.patchBatch.query)
  updateTelemetry()
  if(activeSample)activeSample.renderMs=Math.max(activeSample.renderMs??0,performance.now()-started)
}
// Solo indicazione visiva. Il clock del motore e i lanci quantizzati restano sul Pi.
let beatAnchor,beatTime=0,beatTimer
function paintBeat(){
  clearTimeout(beatTimer)
  const meter=$('#beat-meter')
  if(!meter||!beatAnchor||!s.online||document.hidden)return
  const {beats,bpm}=beatAnchor
  if(!Number.isFinite(beats)||!(bpm>0)){meter.hidden=true;return}
  meter.hidden=false
  const position=beats+(performance.now()-beatTime)*bpm/60000
  const beat=Math.floor(position)%4
  ;[...meter.children].forEach((node,index)=>node.classList.toggle('on',index===beat))
  beatTimer=setTimeout(paintBeat,Math.max(4,Math.ceil((Math.floor(position)+1-position)*60000/bpm)))
}
// I delta mantengono i riferimenti dei campi invariati. Durante gli effetti
// aggiorniamo solo la Live, senza riscrivere barra, fader e menu a ogni frame.
const headerKeys=['clock','djLink','master','blackout','net','fault','wizardTest','liveReady','liveBlock',
  'recoveryPending','smart','smoke','smokeFixtures','cooldown','groupColor','liveTest']
function updateTelemetry(previous=undefined) {
  if(previous&&s.page==='live2'&&s.status&&!s.artnetRequest&&
    headerKeys.every(key=>previous[key]===s.status[key])){
    updateLiveV2(s,previous)
    return
  }
  connection.updateOverlay()
  connection.showLatency()
  updateHostControls(s)
  renderUpdateStatus(s)
  renderDevices(s)
  if(!s.config||!$('#mode-label'))return
  const t=s.status
  const mode=t?.net.mode==='live'
  $$('[data-show-load]').forEach(button=>{button.disabled=!s.online||mode&&!liveLoadable(s,button.dataset.value??'')})
  const showMenuStatus=$('#show-menu-status')
  if(showMenuStatus)showMenuStatus.hidden=!mode
  const wizardFinish=$('[data-act=wizard-finish]')
  if(wizardFinish){
    $('#wizard-live-note').hidden=!mode
    if(!s.showWizard?.pending)wizardFinish.textContent=mode?'Crea show':'Crea e apri show'
  }
  if(!s.online||s.artnetRequest===t?.net.mode)s.artnetRequest=null
  const artnet=$('[data-act=artnet-toggle]')
  const armReason=monitorOnly()?'Apri la vista di controllo attiva':!s.online||!s.client?'Controller disconnesso':
    !t?'Attesa stato Art-Net':s.artnetRequest?'Cambio modalità in corso':t.wizardTest?'Ferma la prova del wizard':
    !mode&&!t.liveReady?t.liveBlock??'Serve un patch con profili convalidati':''
  if(artnet instanceof HTMLButtonElement){
    artnet.classList.toggle('is-on',mode)
    artnet.setAttribute('aria-checked',String(mode))
    artnet.disabled=Boolean(armReason)
    artnet.title=armReason||(mode?'Spegni l’uscita DMX (Art-Net)':'Accendi l’uscita DMX (Art-Net)')
    if(t?.recoveryPending)artnet.title='Ripristino Art-Net in attesa del nodo'
    $('#artnet-switch-state').textContent=mode?'Acceso':t?.recoveryPending?'In attesa':'Spento'
  }
  const showArtNet=$('[data-act=show-artnet]')
  if(showArtNet instanceof HTMLButtonElement){
    showArtNet.disabled=Boolean(armReason)
    showArtNet.textContent=mode?'Spegni Art-Net':'Accendi Art-Net'
    $('#show-artnet-status').textContent=armReason||(mode?(t.blackout?'Art-Net acceso · Blackout attivo':'Art-Net acceso'):'Pronto per Art-Net')
  }
  $('#mode-label').textContent=mode?'ART-NET LIVE':'SIMULAZIONE'
  if(t?.wizardTest)$('#mode-label').textContent='PROVA ART-NET'
  const wizardTestStatus=$('#wizard-test-status')
  if(wizardTestStatus&&s.showWizard?.testing){
    wizardTestStatus.textContent=t?.wizardTest&&t.net.ready?
      'Prova attiva · Bianco 50% · '+t.net.sent+' frame inviati':
      t?.net.lastError??'Attivazione del nodo Art-Net…'
  }
  const outputWarning=s.online&&t?(t.fault?.active?'Errore del motore · blackout di sicurezza, togli il blackout per riprendere':mode?t.net.warning??'':''):''
  const nodeLabel=$('#node-label')
  nodeLabel.textContent=!s.online?'Disconnesso':outputWarning||(mode?(t?.net.nodes.length??0)+' nodi rilevati':'Preview locale')
  nodeLabel.title=outputWarning
  $('.connection').title=nodeLabel.textContent
  nodeLabel.classList.toggle('warn',Boolean(outputWarning))
  if(outputWarning&&outputWarning!==lastOutputWarning)show(outputWarning,true)
  lastOutputWarning=outputWarning
  $('#connection-led').classList.toggle('lost',!s.online||Boolean(outputWarning))
  // Pill di uscita: il verde pieno compare solo quando la luce esce davvero.
  const output=!s.online||outputWarning?'warn':t?.wizardTest?'test':mode?'live':'sim'
  $('.output-pill').dataset.output=output
  document.body.dataset.output=output
  if(t?.clock.bpm)document.body.style.setProperty('--beat-ms',Math.round(60000/t.clock.bpm)+'ms')
  if(t){
    if(document.activeElement!==$('#bpm'))$('#bpm').value=t.clock.bpm.toFixed(1)
    const clockSource=({tap:'TAP',simulation:'SIMULATO',djlink:'DJ LINK',held:'LINK PERSO'})[t.clock.source]??'MANUALE'
    const deck=t.clock.source==='djlink'?t.djLink?.devices.find(device=>device.key===t.djLink.selected)?.player:null
    $('#bpm-source').textContent=deck?clockSource+' · '+deck+(t.djLink.selectedByMidi?' MIDI':''):clockSource
    $('#bpm-source').dataset.source=t.clock.source??'manual'
    if(beatAnchor!==t.clock){beatAnchor=t.clock;beatTime=performance.now()}
    paintBeat()
    // Safari non mette a fuoco lo slider al tocco: mentre il dito è sul fader il valore resta quello locale.
    const masterActive=document.activeElement===$('#master')||rangePointer!=null&&$('#master:active')!==null
    if(!masterActive)$('#master').value=t.master
    $('#master-value').textContent=Math.round(100*(masterActive?Number($('#master').value):t.master))+'%'
    const black=$('[data-act=blackout]')
    const blackout=t.blackout&&!t.wizardTest
    black.classList.toggle('on',blackout);black.setAttribute('aria-pressed',String(blackout))
    const smart=$('#smart-label')
    if(smart){smart.textContent=t.smart.enabled?'SMART ON':'SMART OFF';smart.parentElement.classList.toggle('on',t.smart.enabled);smart.parentElement.hidden=!t.smart.enabled}
  }
  updateBeamPreview(s)
  if(isLiveView())updateLive(s)
  if(s.page==='live2')updateLiveV2(s,previous)
  if(s.page==='calibration')drawCalibration(s)
  if(s.page==='shows'&&s.showWizard?.step===1)wizardPage.drawWizardCalibration()
  updatePages(s)
}
const draft=()=>{draftRevision??=s.revision}
const cfgUpdate=async(message,fn)=>{await mutate(fn);show(message)}
async function showAction(action,options={},message='Show salvato') {
  const response=await api('/api/shows','POST',{action,revision:s.revision,...options})
  applyConfig(response)
  if(action==='load')$('#show-menu')?.removeAttribute('open')
  if(action==='new'||action==='copy')s.showName=''
  render()
  show(message)
}
const download=(name,value)=>{
  const href=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}))
  Object.assign(document.createElement('a'),{href,download:name}).click()
  setTimeout(()=>URL.revokeObjectURL(href),1000)
}
const replaceItem=(list,item)=>{
  const idx=list.findIndex(v=>v.id===item.id)
  if(idx<0)list.push(clone(item))
  else list[idx]=clone(item)
}
const liveLayer=async(key,value,groups=s.groups,fade)=>{
  if(s.page==='live2'&&s.padEdit){
    const entry=s.padEdit.entries[s.padEdit.activeEntry]
    if(!entry.keys.includes(key))return
    entry.values[key]=clone(value)
    entry.edited[key]=clone(value)
    return
  }
  await command({type:'layer',key,value,groups,fade})
  if(s.status){
    s.status.overrides={...s.status.overrides}
    for(const g of groups)s.status.overrides[g]={...s.status.overrides[g],[key]:{value,manual:s.page==='live2'}}
    if(groups.includes('all'))s.status.base={...s.status.base,[key]:value}
  }
}
const smartLayer=async value=>{
  await command({type:'smart',value})
  if(s.status)s.status.smart=value
}
const targetSmoke=()=>{
  const available=s.status?.smokeFixtures??p().patch.filter(f=>getMode(s,f)?.channels.some(c=>c.kind==='smoke')).map(f=>f.id)
  return available.includes(s.smokeFixture)?s.smokeFixture:available[0]
}
const activeMode=()=>s.fixtureDraft?.modes.find(m=>m.id===s.modeDraft)??s.fixtureDraft?.modes[0]
const presetDraft=()=>s.presetDraft??={name:'',fade:700,keys:['move','color','dim','optics']}
const projectName=()=>$('#location-name').value.trim()
const assignment=f=>api('/api/auto-address','POST',{fixture:f})
// Aggiorna solo la verifica dell'indirizzo, senza ridisegnare il form mentre si scrive.
const snapStage=()=>s.stage.map(v=>({...v}))
function setComboTint(value){
  const side=value[0],color=value.slice(1)
  const trigger=$('[data-act=combo-custom][data-value="'+side+'"]')
  if(!(trigger instanceof HTMLButtonElement)||trigger.disabled)return
  trigger.style.setProperty('--tint',color)
  const drafts=s.groupColorDraft??={}
  drafts.color={...getGroupColorDraft(s,'color'),['color'+side]:color}
}
function editComboTint(side){
  if(colorEditor||!isLiveView()||deskLocked())return
  const tint=getGroupColorDraft(s,'color')['color'+side]
  const dialog=document.createElement('dialog')
  dialog.className='swatch-dialog combo-picker'
  dialog.setAttribute('aria-labelledby','combo-picker-title')
  dialog.innerHTML='<form method="dialog"><h2 id="combo-picker-title">Colore '+side+'</h2>'+
    '<div class="combo-sample"></div>'+['Rosso','Verde','Blu'].map((name,i)=>
      '<label class="slider"><span>'+name+'<output></output></span><input type="range" min="0" max="255" value="'+
      parseInt(tint.slice(1+i*2,3+i*2),16)+'"></label>').join('')+
    '<div class="row"><button value="cancel">Annulla</button><button class="primary" value="save">Applica</button></div></form>'
  function preview(){
    const color='#'+Array.from(dialog.querySelectorAll('input'),input=>{
      input.parentElement.querySelector('output').value=input.value
      return input.valueAsNumber.toString(16).padStart(2,'0')
    }).join('')
    const sample=dialog.querySelector('.combo-sample')
    if(sample instanceof HTMLElement)sample.style.backgroundColor=color
    return color
  }
  dialog.addEventListener('input',preview)
  dialog.addEventListener('close',()=>{
    if(dialog.returnValue==='save')setComboTint(side+preview())
    dialog.remove()
    if(colorEditor===dialog)colorEditor=null
  },{once:true})
  colorEditor=dialog
  document.body.append(dialog)
  preview()
  dialog.showModal()
}
function editSwatch(index){
  if(colorEditor||!isLiveView()||deskLocked())return
  const color=scopedLayer(s,'color').palette[index]
  if(!color)return
  const project=s.config.active, groups=s.groups.join('/')
  const entry=s.padEdit?.entries[s.padEdit.activeEntry]
  const dialog=document.createElement('dialog')
  dialog.className='swatch-dialog'
  dialog.setAttribute('aria-labelledby','swatch-editor-title')
  dialog.innerHTML='<form method="dialog"><h2 id="swatch-editor-title">Modifica colore '+(index+1)+'</h2>'+
    field('Colore','<input type="color" name="color" value="'+e(color)+'" autofocus>')+
    '<div class="row"><button value="cancel">Annulla</button><button class="primary" value="save">Salva colore</button></div></form>'
  dialog.addEventListener('submit',ev=>{
    if(!(ev.submitter instanceof HTMLButtonElement)||ev.submitter.value!=='save')return
    ev.preventDefault()
    safe(async()=>{
      if(s.config?.active!==project||s.groups.join('/')!==groups||s.padEdit?.entries[s.padEdit.activeEntry]!==entry)
        throw new Error('La selezione è cambiata. Riapri il colore.')
      const current=clone(scopedLayer(s,'color'))
      if(current.palette[index]!==color)throw new Error('La palette è cambiata. Riapri il colore.')
      current.palette[index]=new FormData(dialog.querySelector('form')).get('color')
      await liveLayer('color',current)
      dialog.close()
      render()
    })
  })
  dialog.addEventListener('close',()=>{dialog.remove();if(colorEditor===dialog)colorEditor=null},{once:true})
  colorEditor=dialog
  document.body.append(dialog)
  dialog.showModal()
}
function cancelSwatchPress(){
  if(!swatchPress)return
  clearTimeout(swatchPress.timer)
  swatchPress=null
}
const captureLayer=()=>Object.fromEntries(['move','color','dim','optics'].map(k=>[k,clone(scopedLayer(s,k))]))
function makePadEntry(entry){
  const project=p()
  const preset=project.presets.find(preset=>preset.id===entry.preset)
  const values=Object.fromEntries(['color','dim','move','optics'].map(key=>{
    const fallback=scopedLayer({...s,padEdit:null,groups:[entry.group]},key)
    return [key,clone(entry.layer?.[key]??(preset?.keys.includes(key)?preset.layer[key]:fallback))]
  }))
  return {preset:entry.preset,group:entry.group,keys:entry.keys?.slice()??padEntryKeys(project,entry),
    values,edited:clone(entry.layer??{})}
}
function selectPadEntry(index){
  const edit=s.padEdit, keys=edit.entries[index].keys
  edit.activeEntry=index
  if(!keys.includes(edit.control))edit.control=keys[0]??'color'
}
function closePadEditor(){
  if(s.padEdit)colorEditor?.close()
  s.padEdit=null
  draftRevision=undefined
}
const shortcutCollision=(key,slot)=>p().livePads?.find(pad=>pad.slot!==slot&&pad.shortcut===key)
function firePad(slot){
  return command({type:'livePad',slot,project:s.config.active})
}
async function savePad(){
  const edit=s.padEdit
  if(!edit||deskLocked())return
  let name=edit.name.trim()
  const conflict=edit.shortcut&&shortcutCollision(edit.shortcut,edit.slot)
  if(conflict)throw new Error('Il tasto '+padShortcutLabel(edit.shortcut)+' è già assegnato a «'+conflict.name+'»')
  const project=p()
  const created=[]
  const draftEntries=edit.entries.filter((entry,index)=>index===0||entry.preset)
  const entries=draftEntries.map(entry=>{
    const preset=project.presets.find(preset=>preset.id===entry.preset)
    if(entry.preset&&!preset)throw new Error('Scegli un preset disponibile per il pad')
    if(entry.group!=='all'&&!project.groups.some(group=>group.id===entry.group))throw new Error('Scegli un gruppo disponibile per il pad')
    const local=Object.fromEntries(entry.keys.filter(key=>preset&&
      (Object.hasOwn(entry.edited,key)||!preset.keys.includes(key))).map(key=>[key,clone(entry.values[key])]))
    if(defaultScene(preset)&&(entry.keys.length!==preset.keys.length||Object.entries(local).some(([key,value])=>
      !preset.keys.includes(key)||JSON.stringify(value)!==JSON.stringify(preset.layer[key])))){
      const copyName=modifiedName(preset.name,new Set([...project.presets,...created].map(item=>item.name)))
      if(!name||name===preset.name)name=copyName
      const copy={id:uid(),name:copyName,group:entry.group,keys:entry.keys,fade:preset.fade,
        layer:{...clone(preset.layer),...local}}
      created.push(copy)
      return {preset:copy.id,group:entry.group,keys:entry.keys}
    }
    return {preset:entry.preset,group:entry.group,keys:entry.keys,
      ...(!defaultScene(preset)&&Object.keys(local).length?{layer:local}:{})}
  })
  if(entries.some(entry=>!entry.keys.length))throw new Error('Scegli almeno un parametro per ogni sorgente del pad')
  const first=entries[0]
  if(!name)name=project.presets.find(item=>item.id===first.preset)?.name??''
  if(!name)throw new Error('Dai un nome al pad')
  if(!first.preset){
    const captured={id:uid(),name,keys:first.keys,fade:500,layer:clone(draftEntries[0].values)}
    created.push(captured)
    first.preset=captured.id
  }
  await mutate((_,project)=>{
    project.presets.push(...created)
    project.livePads=(project.livePads??[]).filter(pad=>pad.slot!==edit.slot)
    project.livePads.push({slot:edit.slot,name,mode:edit.mode,timing:edit.mode==='flash'?0:edit.timing,entries,
      ...(edit.shortcut?{shortcut:edit.shortcut}:{})})
  })
  closePadEditor()
  s.padEditMode=false
  render()
  show('Pad salvato')
}
const clearDraft=()=>{draftRevision=undefined}
const calibrationPage=calibrationActions({cfgUpdate,clearDraft,clone,command,commandContext,draft,p,render,s,show})
const settingsPage=settingsActions({cfgUpdate,clone,command,download,draft,loadDevices,p,projectName,render,renderLogin,s,show,uid})
const patchPage=patchActions({activeMode,app,applyConfig,assignment,cfgUpdate,removeWithUndo,clone,download,draft,p,preview:calibrationPage.preview,render,replaceItem,s,safe,show,uid})
const wizardPage=wizardActions({applyConfig,clone,render,s,show})
const actions={
  'take-live-desk':async()=>{
    const from=deskName(s.desk.view), to=deskName(s.page)
    if(!await ask(from+' passa in sola lettura su tutti i dispositivi collegati. Quello che è in onda resta acceso.',
      {title:'Prendere il controllo con '+to+'?',confirm:'Usa '+to}))return
    if(!deskLocked())return
    const desk=await api('/api/live-desk','PUT',{view:s.page,revision:s.desk.revision,client:s.client})
    applyDesk(desk)
    render()
  },
  'live-test':()=>liveTest?.running()?liveTest.stop():liveTest?.start(),
  'dev-mode':()=>{
    if(liveTest?.running())return
    s.devMode=!s.devMode
    setDevMode(s.devMode)
    render()
  },
  'v2-bank':value=>{s.padBank=Number(value);closePadEditor();render()},
  'v2-jump':id=>document.getElementById(id)?.scrollIntoView({block:'start'}),
  'live-split':()=>{
    s.liveSplit=!s.liveSplit
    try {localStorage.setItem('smart-dmx-live-split',s.liveSplit?'on':'off')}catch{}
    render()
  },
  'combo-tint':setComboTint,
  'combo-custom':editComboTint,
  'v2-tab':tab=>{s.liveTab=tab;render();$('[data-act=v2-tab][aria-pressed=true]')?.focus({preventScroll:true})},
  'v2-quick-color':async value=>{
    const [group,token]=value.split('/')
    if(s.padEdit||group!=='all'&&!p().groups.some(g=>g.id===group))return
    const groups=[group], color=scopedLayer({...s,groups},'color'), next={...color,fx:'Solid'}
    if(['white','amber','uv'].includes(token))next.emitter=token
    else {
      const index=Number(token)
      if(!color.palette[index])return
      next.solidIndex=index
      delete next.emitter
    }
    await liveLayer('color',next,groups,0)
    render()
  },
  'v2-layer':value=>{s.live2Layer=value;render()},
  'v2-pad-mode':()=>{s.padEditMode=!s.padEditMode;closePadEditor();render()},
  'v2-pad-edit':value=>{
    const slot=Number(value)
    const saved=p().livePads?.find(pad=>pad.slot===slot)
    const defaultEntry={preset:'',group:s.groups[0]}
    s.padEdit={slot,name:saved?.name??'',mode:saved?.mode??'toggle',timing:saved?.timing??0,
      shortcut:saved?.shortcut??'',learning:false,activeEntry:0,control:s.live2Layer??'color',
      entries:[makePadEntry(saved?.entries[0]??defaultEntry),makePadEntry(saved?.entries[1]??defaultEntry)]}
    selectPadEntry(0)
    draft()
    render()
    $('.v2-editor')?.scrollIntoView({block:'nearest'})
  },
  'v2-pad-close':()=>{closePadEditor();render()},
  'v2-pad-entry':index=>{selectPadEntry(Number(index));render()},
  'v2-pad-control':key=>{s.padEdit.control=key;render()},
  'v2-pad-include':key=>{
    const entry=s.padEdit.entries[s.padEdit.activeEntry]
    if(!entry.keys.includes(key))entry.keys.push(key)
    render()
  },
  'v2-pad-save':savePad,
  'v2-pad-learn':()=>{
    s.padEdit.learning=!s.padEdit.learning
    render()
    const control=$('[data-act=v2-pad-learn]')
    if(control instanceof HTMLElement)control.focus({preventScroll:true})
  },
  'v2-pad-clear-key':()=>{s.padEdit.shortcut='';s.padEdit.learning=false;render()},
  'v2-pad-remove':async()=>{
    if(!s.padEdit||deskLocked())return
    const slot=s.padEdit.slot
    closePadEditor()
    await removeWithUndo('Pad svuotato','livePads',slot)
    render()
  },
  'v2-pad-fire':slot=>firePad(Number(slot)),
  'v2-pad-cancel':()=>command({type:'cancelLivePad'}),
  'v2-release':key=>command({type:'releaseLayer',key,groups:s.groups}),
  'v2-release-manual':()=>command({type:'releaseManual'}).then(()=>show('Override manuali rimossi')),
  'nav-more':()=>{s.navMore=!s.navMore;render()},
  'sidebar-toggle':()=>{
    s.sidebarCollapsed=!s.sidebarCollapsed
    try {localStorage.setItem('smart-dmx-sidebar',s.sidebarCollapsed?'closed':'open')}catch{}
    $('.shell').classList.toggle('sidebar-collapsed',s.sidebarCollapsed)
    if(s.sidebarCollapsed)$('#show-menu')?.removeAttribute('open')
    const label=s.sidebarCollapsed?'Apri navigazione':'Chiudi navigazione'
    for(const toggle of document.querySelectorAll('[data-act=sidebar-toggle]')){
      toggle.setAttribute('aria-expanded',String(!s.sidebarCollapsed))
      toggle.setAttribute('aria-label',label)
      toggle.setAttribute('title',label)
    }
  },
  tap:()=>command({type:'tap'}),
  beat:()=>command({type:'beat',value:s.page==='settings'?s.phase??0:0}),
  blackout:()=>{
    releaseHold(false);releasePadPresses(false)
    return command({type:'blackout',action:'toggle'})
  },
  'smart-toggle':async()=>{const v={...(s.status?.smart??p().smart)};v.enabled=!v.enabled;await smartLayer(v);render()},
  group:id=>{
    if(id==='all')s.groups=['all']
    else {
      const current=s.groups.filter(x=>x!=='all')
      s.groups=current.includes(id)?current.filter(x=>x!==id):[...current,id]
      if(!s.groups.length)s.groups=['all']
    }
    render()
  },
  'live-reset':async()=>{
    masterFlight=null
    releaseHold(false)
    releasePadPresses(false)
    const {ok,...state}=await command({type:'resetLive'})
    if(s.calControl)calibrationPage.releaseCalibration()
    if(s.status)Object.assign(s.status,state)
    show('Reset master · Dimmer Off e posizione fissa')
    render()
  },
  fx:async value=>{
    const [key,fx]=value.split('/')
    const next={...scopedLayer(s,key),fx}
    if(key==='color')delete next.emitter
    if(fx==='Accent'){
      if(scopedLayer(s,key).fx!=='Accent')Object.assign(next,{sync:true,speed:1,division:1})
      if(next.palette.length<2)next.palette=[...next.palette,next.palette[0]==='#ffffff'?'#ff304d':'#ffffff']
    }
    await liveLayer(key,next,s.groups,s.transition);render()
  },
  'music-sync':async key=>{
    if(!['color','dim','move'].includes(key))return
    const layer=scopedLayer(s,key)
    await liveLayer(key,{...layer,sync:!layer.sync})
    render()
  },
  'beat-division':async value=>{
    const [key,rate]=value.split('/')
    const scroll=$('.v2-beats')?.scrollLeft??0
    await liveLayer(key,{...scopedLayer(s,key),division:Number(rate)})
    render()
    const row=$('.v2-beats')
    if(row){
      row.scrollLeft=scroll
      const selected=$('[data-act=beat-division][aria-pressed=true]',row)
      if(selected instanceof HTMLElement)selected.focus({preventScroll:true})
    }
  },
  'live-default-range':async()=>{
    await liveLayer('move',{...scopedLayer(s,'move'),x:1,y:1});render()
  },
  'native-color':async kind=>{
    const next={...scopedLayer(s,'color')}
    if(next.emitter===kind)delete next.emitter
    else next.emitter=kind
    await liveLayer('color',next);render()
  },
  swatch:async value=>{
    const color=scopedLayer(s,'color'), solidIndex=Number(value)
    if(!color.palette[solidIndex])return
    if(color.fx==='Rainbow'){show('Scegli Fisso per usare un colore della palette');return}
    const next={...color}
    if(paletteEffects.includes(color.fx)){
      const slots=effectColorSlots(color), selected=slots.includes(solidIndex)
      if(selected&&slots.length===1){show('Mantieni almeno un colore nell’effetto');return}
      if(!selected&&['Two Color','Accent'].includes(color.fx)&&slots.length===2){show('Togli un colore prima di aggiungerne un altro');return}
      next.effectColors={...color.effectColors,[color.fx]:selected?slots.filter(i=>i!==solidIndex):[...slots,solidIndex]}
    }else{
      next.fx='Solid'
      next.solidIndex=solidIndex
    }
    delete next.emitter
    await liveLayer('color',next)
    render()
  },
  'palette-plus':async()=>{const c=clone(scopedLayer(s,'color'));c.palette.push('#eeeeee');await liveLayer('color',c);render()},
  'palette-minus':async()=>{
    const c=scopedLayer(s,'color')
    if(c.palette.length<=1)return
    await liveLayer('color',replacePalette(c,c.palette.slice(0,-1)));render()
  },
  recall:async id=>{
    const preset=p().presets.find(item=>item.id===id)
    await command({type:'preset',id,groups:preset?.group?[preset.group]:s.groups})
    show('Preset richiamato')
  },
  ...patchPage.actions,
  ...calibrationPage.actions,
  'stage-save':()=>cfgUpdate('Posizioni salvate',(_,p)=>p.patch.forEach(f=>Object.assign(f,s.stage.find(v=>v.id===f.id)??{}))),
  'stage-select':id=>{s.stageSelected=id;render();$('[data-stage][aria-pressed=true]')?.focus()},
  'stage-identify':()=>calibrationPage.preview(s.stageSelected,s.status?.fixture.find(f=>f.id===s.stageSelected)?.position??[.5,.5],true,true),
  'layout-save':async()=>{
    const name=$('#layout-name').value.trim(), id=uid()
    await cfgUpdate('Layout salvato',(_,p)=>p.layouts.push({id,name,positions:snapStage()}))
    s.stageLayout=id
    s.stageLayoutName=''
    render()
  },
  'smart-save':()=>cfgUpdate('Smart Show salvato',(_,p)=>{p.smart=clone(s.status?.smart??p.smart)}),
  'preset-save':()=>cfgUpdate('Preset salvato',(_,p)=>{
    const d=presetDraft();replaceItem(p.presets,{...d,id:d.id??uid(),layer:captureLayer()})
  }).then(()=>{s.presetDraft=null;render()}),
  'preset-edit':id=>{s.presetDraft=clone(p().presets.find(v=>v.id===id));draft();render()},
  'preset-reset':()=>{s.presetDraft=null;render()},
  'preset-remove':id=>removeWithUndo('Preset rimosso','presets',id),
  'palette-save':()=>{const name=$('#palette-name').value.trim();return cfgUpdate('Palette salvata',(_,p)=>p.palettes.push({id:uid(),name,colors:clone(scopedLayer(s,'color').palette)}))},
  'palette-remove':id=>removeWithUndo('Palette rimossa','palettes',id),
  ...settingsPage.actions,
  'artnet-toggle':async()=>{
    const status=s.status
    if(!s.online||!s.client||!status||s.artnetRequest)return
    if(status.recoveryPending){
      if(await ask('Il Pi non riaccenderà Art-Net da solo dopo il riavvio.',{title:'Annullare il ripristino automatico?',confirm:'Annulla ripristino'}))await actions['pi-recovery-cancel']()
      return
    }
    const live=status.net.mode==='live'
    if(!live&&!status.liveReady)return
    const value=live?'simulation':'live'
    const prompt=live?'Le luci si spengono e il controller torna in simulazione.':
      'La trasmissione parte in blackout: le luci restano spente finché non togli il blackout.'
    if(!await ask(prompt,{title:live?'Spegnere Art-Net?':'Accendere Art-Net?',confirm:live?'Spegni Art-Net':'Accendi Art-Net',danger:live}))return
    if(!s.online||!s.client||s.artnetRequest)return
    s.artnetRequest=value
    updateTelemetry()
    try {await command({type:'mode',value,arm:!live})}
    catch(error){s.artnetRequest=null;updateTelemetry();throw error}
    show(live?'Art-Net spento · Simulazione':'Art-Net acceso in blackout')
  },
  'show-artnet':()=>actions['artnet-toggle'](),
  'raw-clear':id=>command({type:'raw',fixture:id,index:null}),
  'show-save':()=>showAction('save'),
  ...wizardPage.actions,
  'show-new':()=>showAction('new',{name:$('[data-field=show-name]').value},'Show vuoto creato'),
  'show-copy':()=>showAction('copy',{name:$('[data-field=show-name]').value},'Copia dello show salvata'),
  'show-load':async id=>{
    const live=s.status?.net.mode==='live'
    if(live&&!await ask('Art-Net è acceso: le luci sfumano nel nuovo show in 2 secondi.',{title:'Passare a «'+(s.config.projects[id]?.name??'')+'»?',confirm:'Cambia show'}))return undefined
    return showAction('load',{id},live?'Show caricato con dissolvenza':'Show caricato in blackout')
  }
}
async function change(el) {
  const key=el.dataset.field
  if(!key)return
  let value=readField(el)
  const [scope,name,part]=key.split('.')
  if(key==='wizard-head'){
    wizardPage.selectWizardHead(value)
    wizardPage.queueWizardTest(s.showWizard)
    render()
    $('[data-field="wizard-head"]')?.focus()
    return
  }
  if(key==='wizard-center-x'||key==='wizard-center-y'){
    const w=s.showWizard, cal=w.cal, z=cal.draft.zones[cal.zone]
    moveCalibrationCenter(cal,key==='wizard-center-x'?value:z.x,key==='wizard-center-y'?value:z.y)
    cal.pointer=null
    wizardPage.queueWizardTest(w)
    wizardPage.drawWizardCalibration()
    return
  }
  if(scope==='wizard'||scope==='wizard-pad'){
    const wizard=s.showWizard
    if(!wizard||wizard.pending)return
    if(scope==='wizard-pad'){
      const pads=new Set(wizard.pads)
      if(value)pads.add(name)
      else pads.delete(name)
      wizard.pads=[...pads]
    }else if(name==='name')wizard.name=value
    else {
      const item=wizard.items[Number(name)]
      if(item[part]!==value){wizard.calibrations={};wizard.cal=null;wizard.calIds=null}
      item[part]=value
      if(part==='profile'){
        const profile=s.config.fixtures.find(p=>p.id===value)
        item.mode=profile?.modes.length===1?profile.modes[0].id:''
        render()
        $('[data-field="'+key+'"]')?.focus()
      }
      wizardPage.queueWizardTest(wizard)
    }
    return
  }
  if(scope==='live-pad-layer'&&s.padEdit){
    const entry=s.padEdit.entries[Number(name)]
    const keys=new Set(entry.keys)
    if(value)keys.add(part)
    else keys.delete(part)
    entry.keys=[...keys]
    render()
    $(`[data-field="${key}"]`)?.focus()
    return
  }
  if(scope==='live-pad'&&s.padEdit){
    if(name==='mode'){
      s.padEdit.mode=value
      render()
      $('[data-field="live-pad.mode"]')?.focus()
    }else if(name==='preset'){
      const index=Number(part)
      const entry=s.padEdit.entries[index]
      const preferred=p().presets.find(preset=>preset.id===value)?.group
      const group=preferred==='all'||p().groups.some(g=>g.id===preferred)?preferred:entry.group
      const selected=p().presets.find(preset=>preset.id===value)
      const previous=p().presets.find(preset=>preset.id===entry.preset)
      if(!index&&(!s.padEdit.name.trim()||s.padEdit.name===previous?.name))
        s.padEdit.name=selected?.name??''
      s.padEdit.entries[index]=makePadEntry({preset:value,group})
      selectPadEntry(index===1&&!value?0:index)
      render()
      $(`[data-field="${key}"]`)?.focus()
    }
    else if(name==='group'){
      const index=Number(part)
      const entry=s.padEdit.entries[index]
      s.padEdit.entries[index]=makePadEntry({...entry,group:value,layer:entry.edited})
      selectPadEntry(index===1&&!entry.preset?0:index)
      render()
      $(`[data-field="${key}"]`)?.focus()
    }
    else if(name==='timing')s.padEdit.timing=Number(value)
    else if(name==='name'){
      s.padEdit.name=value
      const label=$('#v2-save-name')
      if(label)label.textContent=value.trim()||'Pad '+(s.padEdit.slot+1)
    }
    return
  }
  if(scope==='batch'){
    const b=s.patchBatch
    if(!b||name==='query')return
    if(name==='universe')b.universe=Number.isFinite(value)?value:null
    else if(b.items[Number(part)])b.items[Number(part)][name]=Number.isNaN(value)?null:value
    patchPage.invalidateBatch(b)
    return
  }
  if(key==='show-name'){s.showName=value;return}
  if(key==='dmx-address'){s.dmxAddress=value;return}
  if(key==='dmx-universe'){
    s.patchUniverse=Number(value)
    s.dmxSelected=null;s.dmxAddress=null;render();return
  }
  if(['mode-select','cal-zone','cal-shape','cal-fixture','stage-select','layout-select','sim-universe','raw-fixture','smoke-fixture','import-format','location-select','palette-select','smart-palette','phase-input'].includes(key)){
    switch(key){
      case 'mode-select':s.modeDraft=value;render();return
      case 'cal-zone':changeZone(s.cal,value);render();return
      case 'cal-shape':
        s.cal.shape=value
        if(s.cal.loopRunning)calibrationPage.testPath()
        else drawCalibration(s)
        return
      case 'cal-fixture':calibrationPage.ensureCleanCal(value);return
      case 'stage-select':s.stageSelected=value;render();return
      case 'layout-select':{
        const l=p().layouts.find(v=>v.id===value)
        s.stageLayout=value
        if(l){draft();s.stage=s.stage.map(v=>({...l.positions.find(y=>y.id===v.id)??v}));render()}
        return
      }
      case 'sim-universe':s.universe=Number(value);render();return
      case 'raw-fixture':s.rawFixture=value;render();return
      case 'smoke-fixture':s.smokeFixture=value;return
      case 'import-format':s.importFormat=value;return
      case 'phase-input':s.phase=value;return
      case 'location-select':await cfgUpdate('Location attivata',c=>{c.active=value});return
      default:{
        const colors=p().palettes.find(v=>v.id===value)?.colors
        if(!colors)return
        if(key==='palette-select'){
          const next=replacePalette(scopedLayer(s,'color'),colors)
          delete next.emitter
          await liveLayer('color',next)
        }
        else await smartLayer({...s.status.smart,palette:colors})
        render();return
      }
    }
  }
  if(key==='cal-identify'){
    const c=s.cal
    c.identify=value
    calibrationPage.calibrationPoint(c.pointer??s.status?.fixture.find(f=>f.id===c.id)?.position??zoneCenter(c.draft.zones[c.zone]),true)
    return
  }
  if(key==='cal-symmetric'){s.cal.symmetric=value;return}
  if(key==='cal-manual-center'){
    const c=s.cal, z=c.draft.zones[c.zone]
    remember(c);draft()
    const [x,y]=zoneCenter(z)
    z.manualCenter=value
    z.x=x;z.y=y
    normalize(c);render();return
  }
  if(key==='stage-angle'){
    s.stageLayout=''
    draft();s.stage.find(f=>f.id===s.stageSelected).angle=value;render();return
  }
  if(scope==='group-member'&&s.groupDraft){
    draft()
    const members=new Set(s.groupDraft.members)
    if(value)members.add(name)
    else members.delete(name)
    s.groupDraft.members=[...members]
    $('#group-member-count').textContent=members.size+' selezionati'
    return
  }
  if(scope==='group-color'){
    const part=comboPart(s), drafts=s.groupColorDraft??={}
    const v=drafts[part]={...getGroupColorDraft(s,part),[name]:['beats','dimBeats'].includes(name)?Number(value):value}
    if(part==='color'){
      $('[data-field="group-color.beats"]').disabled=v.mode==='split'
      for(const input of document.querySelectorAll('.combo-custom,.combo-palette button')){
        if(input instanceof HTMLButtonElement)input.disabled=v.mode==='rainbow'
      }
    }
    $('[data-act=group-color-run]').disabled=v.groupA===v.groupB
    return
  }
  if(key==='patch-copies'){s.copies=value;return}
  if(key==='master')return sendMaster(value)
  if(key==='bpm')return command({type:key,value})
  if(key==='groupLevel')return command({type:'groupLevel',groups:s.groups,value})
  if(key==='liveTransition'){
    s.transition=Math.round(Math.min(3,Math.max(0,Number(value)))*10)*100
    try {localStorage.setItem('smart-dmx-transition',String(s.transition))}catch{}
    return
  }
  if(scope==='raw')return command({type:'raw',fixture:s.rawFixture??p().patch[0]?.id,index:Number(name),value})
  if(['move','color','dim','optics','smart'].includes(scope)){
    if(['division','bars'].includes(name))value=Number(value)
    const v=clone(scope==='smart'?s.status?.smart??p().smart:scopedLayer(s,scope))
    if(scope==='color'&&['white','amber','uv'].includes(name))delete v.emitter
    if(part!==undefined)v[name][part]=value
    else v[name]=value
    if(scope==='smart')await smartLayer(v)
    else await liveLayer(scope,v)
    if(scope==='dim'&&['min','max'].includes(name)||scope==='color'&&['white','amber','uv'].includes(name))render()
    return
  }
  draft()
  switch(scope){
    case 'patch':
      s.patchDraft[name]=value
      if(name==='profile'){
        s.patchDraft.mode=s.config.fixtures.find(v=>v.id===value).modes[0].id;render()
      }else if(['address','universe','mode','name'].includes(name))patchPage.updatePatchAddressCheck()
      break
    case 'group':s.groupDraft[name]=value;break
    case 'fixture':s.fixtureDraft[name]=value;break
    case 'mode':activeMode()[name]=value;break
    case 'ch':activeMode().channels[Number(name)][part]=value;break
    case 'preset':presetDraft()[name]=value;break
    case 'settings':
      (s.settingsDraft??=clone(p().settings))[name]=value
      if(name==='smokeLimitsEnabled'){
        const times=$('#smoke-limit-values')
        if(times instanceof HTMLFieldSetElement)times.disabled=!value
      }
      break
    case 'music':(s.musicDraft??=clone(p().music))[name]=value;break
    case 'clock':{
      // Sorgente unica: Pioneer imposta djLink.follow, le altre la sorgente interna.
      const link=s.djLinkDraft??=clone(p().djLink??djLinkDefaults)
      if(name==='source'){
        link.follow=value==='pioneer'
        if(value!=='pioneer')(s.musicDraft??=clone(p().music)).source=value
        render()
      }else if(name==='deck'){
        link.player=Number(value)
        link.midiClock=link.player===0
      }
      break
    }
    case 'djlink':{
      const draft=s.djLinkDraft??=clone(p().djLink??djLinkDefaults)
      draft[name]=name==='player'?Number(value):value
      if(name==='interface'){
        delete draft.interfaceMac
        const adapter=s.host?.interfaces.find(info=>info.name===value&&info.eligible)
        if(adapter?.mac)draft.interfaceMac=adapter.mac
      }
      break
    }
    case 'cal':{
      const c=s.cal
      remember(c)
      c.draft[name]=value
      drawCalibration(s);break
    }
  }
}
function updateAuth(auth) {
  s.passwordConfigured=auth.passwordConfigured
  const label=$('#password-state')
  if(label)label.textContent=s.passwordConfigured?'Password attiva · chiave di recupero disponibile':'Accesso con chiave del server'
}
liveTest=createLiveTest({s,p,actions,command,render,show,beginHold,releaseHold,beginPadPress,finishPadPress,liveLayer,scopedLayer,padReady,
  ping:()=>connection.ping(),deskLocked})
// Durante il test un tocco o un tasto dell'operatore ferma il test: Esc ferma soltanto, Blackout ferma e oscura, Reset ferma e azzera.
function interruptLiveTest(ev){
  if(!liveTest?.running()||!ev.isTrusted)return
  const target=ev.target instanceof Element?ev.target:null
  if(target?.closest('#live-test-banner,#live-test-report,#app-confirm,[data-act=live-test]'))return
  if(ev.type==='keydown'&&['Shift','Control','Alt','Meta','Tab'].includes(ev.key))return
  ev.preventDefault()
  ev.stopImmediatePropagation()
  if(ev.type==='pointerdown')return
  const act=ev.type==='click'?target?.closest('[data-act]')?.getAttribute('data-act'):null
  const after=act==='blackout'?()=>command({type:'blackout',value:true}):act==='live-reset'?()=>actions['live-reset']():null
  safe(async()=>{
    await liveTest?.stop()
    if(after)await after()
    show('Test live fermato: stato precedente ripristinato')
  })
}
for(const type of ['pointerdown','click','keydown','input'])window.addEventListener(type,interruptLiveTest,{capture:true})
bindPatchDrag(app,(id,index)=>{if(actions['patch-move'])safe(()=>actions['patch-move'](id+'/'+index))})
app.addEventListener('submit',ev=>{
  const form=ev.target
  if(form.id==='login-form'){
    ev.preventDefault()
    const key=new FormData(form).get('key')
    api('/api/login','POST',{key}).then(()=>load()).catch(err=>{
      const error=$('#login-error')
      if(error)error.textContent=err.message
    })
  }
  if(form.id==='password-form'){
    ev.preventDefault()
    const fields=new FormData(form)
    const password=fields.get('password')
    if(password!==fields.get('confirm')){show('Le due password devono coincidere',true);return}
    const submit=form.querySelector('button')
    submit.disabled=true
    api('/api/auth/password','PUT',{current:fields.get('current'),password}).then(auth=>{
      updateAuth(auth)
      form.reset()
      show('Password salvata')
    }).catch(err=>show(err.message,true)).finally(()=>{submit.disabled=false})
  }
})
app.addEventListener('click',ev=>{
  const option=ev.target.closest('[data-multi-opt]')
  if(option){
    const field=option.closest('.chip-multi')?.querySelector('select')
    const entry=field?[...field.options].find(item=>item.value===option.dataset.multiOpt):null
    if(field&&entry){
      entry.selected=!entry.selected
      option.setAttribute('aria-pressed',String(entry.selected))
      field.dispatchEvent(new Event('change',{bubbles:true}))
    }
    return
  }
  if(!ev.target.closest('#show-menu')||ev.target.closest('#show-menu a'))$('#show-menu')?.removeAttribute('open')
  const node=ev.target.closest('[data-act]')
  if(node?.dataset.act==='swatch'&&(colorEditor||ev.detail>0&&blockedSwatches.has(node)))return
  // Già eseguito dal tocco del secondo dito: evita il doppio comando se il browser genera comunque il click.
  if(node?.dataset.tapAt&&performance.now()-Number(node.dataset.tapAt)<800){delete node.dataset.tapAt;return}
  if(node&&actions[node.dataset.act]&&!node.disabled)safe(()=>actions[node.dataset.act](node.dataset.value))
})
app.addEventListener('contextmenu',ev=>{
  if(ev.target.closest('.v2-pad,.top-hold')){ev.preventDefault();return}
  const swatch=ev.target.closest('.swatch[data-act=swatch]')
  if(!swatch)return
  ev.preventDefault()
  if(ev.button===2||swatchPress?.node===swatch){
    blockedSwatches.add(swatch)
    cancelSwatchPress()
    editSwatch(Number(swatch.dataset.value))
  }
})
app.addEventListener('toggle',ev=>{
  const details=ev.target
  if(!(details instanceof HTMLDetailsElement)||!details.isConnected)return
  if(details.classList.contains('cal-more')&&s.cal)s.cal.moreOpen=details.open
  if(details.id==='group-color-panel')s.groupColorOpen=details.open
  if(details.dataset.liveDetail)(s.liveDetails??={})[details.dataset.liveDetail]=details.open
},true)
app.addEventListener('change',ev=>safe(async()=>{
  const el=ev.target
  if(el.id==='fixture-icon'&&el.files[0]){
    const file=el.files[0]
    const sig=[137,80,78,71,13,10,26,10]
    const head=new Uint8Array(await file.slice(0,8).arrayBuffer())
    if(file.size>250*1024 || !sig.every((v,i)=>head[i]===v))throw new Error('Scegli un PNG da massimo 250 KB')
    const value=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result)
      reader.onerror=()=>reject(reader.error)
      reader.readAsDataURL(new File([file],file.name,{type:'image/png'}))
    })
    if(s.fixtureDraft){s.fixtureDraft.icon=value;draft();render()}
    return
  }
  if(el.id==='fixture-file'&&el.files[0]){
    const value=JSON.parse(await el.files[0].text())
    const {profile,warnings}=await api('/api/fixture-import','POST',{format:s.importFormat??'native',value})
    s.fixtureDraft=profile; s.modeDraft=profile.modes[0].id;draft();render()
    show(warnings.join(' ')||'Profilo caricato nella bozza');return
  }
  if(el.id==='session-days'){
    s.devices=await api('/api/devices/settings','PUT',{sessionDays:Number(el.value)});renderDevices(s);show('Durata delle sessioni salvata');return
  }
  if(el instanceof HTMLInputElement&&el.dataset.deviceName){
    s.devices=await api('/api/devices/'+el.dataset.deviceName,'PUT',{name:el.value});el.blur();renderDevices(s);show('Nome salvato');return
  }
  if(el.id==='update-channel'){
    if(el.value==='beta'&&!await ask('Il canale Beta propone versioni non ancora collaudate dal vivo.',{title:'Attivare il canale Beta?',confirm:'Attiva Beta'})){
      el.value=s.updates?.channel??'stable';return
    }
    try{s.updates=await api('/api/updates/channel','PUT',{channel:el.value})}
    catch(error){el.value=s.updates?.channel??'stable';throw error}
    renderUpdateStatus(s)
    show(s.updates.channel==='beta'?'Canale Beta attivo':'Canale Stabile attivo');return
  }
  if(el.id==='update-file'&&el.files?.length){
    const {installer,expected}=await pickInstaller(el.files)
    const limit=s.updates?.maxUpload??16*1024*1024
    if(installer.size>limit)throw new Error('Il file supera i '+Math.round(limit/1048576)+' MB')
    s.updateProgress={loaded:0,total:installer.size}
    renderUpdateStatus(s)
    try{
      s.updates=await uploadInstaller(installer,expected,(loaded,total)=>{s.updateProgress={loaded,total};renderUpdateStatus(s)})
      show('Pacchetto '+s.updates.upload.version+' verificato')
    }finally{s.updateProgress=null;renderUpdateStatus(s)}
    return
  }
  if(el.id==='backup-file'&&el.files[0]){
    if(!await ask('Configurazione e libreria attuali vengono sostituite dal backup selezionato.',{title:'Ripristinare il backup?',confirm:'Ripristina',danger:true}))return
    const config=JSON.parse(await el.files[0].text())
    applyConfig(await api('/api/config','PUT',{config,revision:s.revision}))
    route();show('Backup importato');return
  }
  await change(el)
}))
app.addEventListener('input',ev=>{
  const el=ev.target
  if(el.dataset.field==='wizard.name'&&s.showWizard)s.showWizard.name=el.value
  if(el.id==='layout-name')s.stageLayoutName=el.value
  if(el.dataset.field==='live-pad.name'&&s.padEdit){
    s.padEdit.name=el.value
    const label=$('#v2-save-name')
    if(label)label.textContent=el.value.trim()||'Pad '+(s.padEdit.slot+1)
  }
  if(el.dataset.field==='batch.query'&&s.patchBatch){
    s.patchBatch.query=el.value
    filterPatchCatalog(el.value)
    return
  }
  if(el.type!=='range')return
  const out=el.parentElement.querySelector('output')
  if(out){
    const old=out.value, v=el.valueAsNumber
    out.value=old.endsWith('%')?Math.round(v*100)+'%':old.endsWith('×')?v.toFixed(2)+'×':
      old.endsWith('°')?v+'°':old.endsWith('/s')?v.toFixed(2)+'/s':old.endsWith(' s')?v.toFixed(2)+' s':el.value
  }
  if(el.id==='master'){
    $('#master-value').textContent=Math.round(el.valueAsNumber*100)+'%'
    const now=performance.now()
    if(s.online && now-lastMaster>=70){
      lastMaster=now
      sendMaster(el.valueAsNumber)?.catch(()=>{})
    }
  }
})
// Un solo invio in corso e solo l'ultimo movimento in attesa, mai tra due connessioni.
let masterFlight=null
function sendMaster(value){
  if(!s.online||!s.client)return
  if(masterFlight?.client===s.client){
    masterFlight.next=value
    return masterFlight.done
  }
  const flight={client:s.client,next:value,done:null}
  masterFlight=flight
  flight.done=(async()=>{
    try{
      while(flight.next!=null&&masterFlight===flight&&s.online&&s.client===flight.client){
        const level=flight.next
        flight.next=null
        await command({type:'master',value:level})
        if(flight.next===level)break
      }
    }finally{if(masterFlight===flight)masterFlight=null}
  })()
  return flight.done
}
function sendHold(payload,context,owner){
  if(payload.type==='flash')return command(payload,context)
  if(payload.type==='renew'&&owner?.type==='flash')return command({...payload,flashSeq},context)
  const request=holdRequest.catch(()=>{}).then(()=>{
    if(!owner||hold===owner)return command(payload,context)
    return undefined
  })
  holdRequest=request
  return request
}
function beginHold(node,type=node?.dataset.value,key=null,pointer=null){
  if(hold||node?.disabled||!s.client)return
  const c={type,value:true,groups:node?.classList.contains('all-flash')?['all']:s.groups,fixture:targetSmoke()}
  const context=commandContext()
  const current={type,node,key,pointer,timer:null,context,renewing:false}
  hold=current;node?.classList.add('pressed')
  sendHold(c,context,current).then(()=>{
    if(hold!==current)return
    current.timer=setInterval(()=>{
      if(current.renewing)return
      current.renewing=true
      sendHold({type:'renew'},context,current).catch(()=>{
        if(hold===current)releaseHold(false)
      }).finally(()=>{current.renewing=false})
    },190)
  }).catch(err=>{
    if(hold!==current)return
    releaseHold(false)
    show(err.message,true)
  })
}
function releaseHold(send=true){
  if(!hold)return
  const {type,timer,node,context}=hold;hold=null;clearInterval(timer);node?.classList.remove('pressed')
  if(send&&s.client)sendHold({type,value:false},context).catch(()=>{})
}
function beginPadPress(slot,key,node=null){
  if(node?.disabled||!s.client||deskLocked()||padPresses.has(key))return
  const context=commandContext()
  const payload={type:'livePad',slot,project:s.config.active,pressId:uid()}
  if([...padPresses.values()].some(press=>press.payload.slot===payload.slot))return
  const press={key,payload,context,node,timer:null,renewing:false}
  padPresses.set(key,press)
  node?.classList.add('pressed')
  queuePadPress(press,'press').then(()=>{
    if(padPresses.get(key)!==press)return
    press.timer=setInterval(()=>{
      if(press.renewing)return
      press.renewing=true
      command({...payload,phase:'renew'},context).catch(()=>{
        if(padPresses.get(key)===press)finishPadPress(key)
      }).finally(()=>{press.renewing=false})
    },190)
  }).catch(err=>{
    if(padPresses.get(key)===press){finishPadPress(key,false);show(err.message,true)}
  })
}
function queuePadPress(press,phase){
  const {payload,context}=press
  const slot=payload.slot
  const prior=padPressRequests.get(slot)??Promise.resolve()
  const request=prior.catch(()=>{}).then(()=>{
    if(phase==='press'&&padPresses.get(press.key)!==press)return undefined
    return command({...payload,phase},context)
  })
  padPressRequests.set(slot,request)
  const cleanup=()=>{if(padPressRequests.get(slot)===request)padPressRequests.delete(slot)}
  request.then(cleanup,cleanup)
  return request
}
function finishPadPress(key,send=true){
  const press=padPresses.get(key)
  if(!press)return
  padPresses.delete(key)
  clearInterval(press.timer)
  press.node?.classList.remove('pressed')
  if(send)queuePadPress(press,'release').catch(()=>{})
}
function releasePadPresses(send=true){
  for(const key of padPresses.keys())finishPadPress(key,send)
}
function calibrationCoordinates(svg,ev){
  const matrix=svg.getScreenCTM()
  if(!matrix)return null
  const point=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(matrix.inverse())
  return [point.x/600,point.y/400]
}
// iOS non genera il click per un tocco fatto mentre un altro dito è appoggiato (per esempio mentre si tiene
// premuto Fumo): i tocchi del secondo dito vengono riconosciuti qui e trasformati nell'azione del pulsante.
let secondaryTap=null
app.addEventListener('pointerdown',ev=>{
  if(ev.pointerType==='touch'&&!ev.isPrimary){
    const act=ev.target.closest('[data-act]')
    secondaryTap=act&&!['hold','v2-pad-flash'].includes(act.dataset.act)&&actions[act.dataset.act]?
      {id:ev.pointerId,node:act,x:ev.clientX,y:ev.clientY,at:performance.now()}:null
  }
}, true)
app.addEventListener('pointerup',ev=>{
  const tap=secondaryTap
  if(!tap||tap.id!==ev.pointerId)return
  secondaryTap=null
  if(Math.hypot(ev.clientX-tap.x,ev.clientY-tap.y)>16||performance.now()-tap.at>700||tap.node.disabled||!tap.node.isConnected)return
  tap.node.dataset.tapAt=String(performance.now())
  safe(()=>actions[tap.node.dataset.act](tap.node.dataset.value))
})
app.addEventListener('pointercancel',ev=>{if(secondaryTap?.id===ev.pointerId)secondaryTap=null})
app.addEventListener('pointerdown',ev=>{
  const flashPad=ev.target.closest('[data-act=v2-pad-flash]')
  if(flashPad&&ev.button===0&&!flashPad.disabled){
    ev.preventDefault()
    flashPad.setPointerCapture(ev.pointerId)
    beginPadPress(Number(flashPad.dataset.value),ev.pointerId,flashPad)
    return
  }
  const swatch=ev.target.closest('.swatch[data-act=swatch]')
  if(swatch&&ev.isPrimary&&ev.button===0){
    cancelSwatchPress()
    blockedSwatches.delete(swatch)
    const timer=setTimeout(()=>{
      if(swatchPress?.node!==swatch||!swatch.isConnected)return
      blockedSwatches.add(swatch)
      editSwatch(Number(swatch.dataset.value))
    },520)
    swatchPress={node:swatch,id:ev.pointerId,x:ev.clientX,y:ev.clientY,timer}
    return
  }
  if(ev.target.type==='range')rangePointer=ev.pointerId
  const node=ev.target.closest('[data-act=hold]')
  if(node){node.setPointerCapture(ev.pointerId);beginHold(node,undefined,null,ev.pointerId);return}
  const svg=ev.target.closest('#xy')
  const stage=ev.target.closest('[data-stage]')
  if(svg){
    const wizard=s.page==='shows'&&s.showWizard?.step===1?s.showWizard:null
    const c=wizard?.cal??s.cal
    if(!c||drag||!wizard&&c.tool==='limits'&&s.status?.net.mode==='live')return
    const point=calibrationCoordinates(svg,ev)
    if(!point)return
    const handle=ev.target.closest('[data-handle]')?.dataset.handle
    const h=handle??(c.tool==='draw'?'draw':'point')
    if(!wizard&&h==='point')calibrationPage.stopCalibrationLoop()
    const zone=c.draft.zones[c.zone], region=c.tool==='limits'?c.draft.limits:zone
    const origin=zoneCenter(zone)
    const anchor=h==='center'?origin:handle?corners(region,h):point
    if(!wizard&&h!=='point'){remember(c);draft()}
    svg.setPointerCapture(ev.pointerId);drag={id:ev.pointerId,node:svg,xy:true,wizard,h,origin,
      offset:[point[0]-anchor[0],point[1]-anchor[1]]}
    pointer(ev)
  }
  if(stage&&ev.isPrimary&&ev.button===0&&!drag){
    const wizard=stage.dataset.act==='wizard-stage-select'?s.showWizard:null
    const rect=$('#stage-field').getBoundingClientRect()
    const fixture=(wizard?.preview.patch??s.stage).find(f=>f.id===stage.dataset.stage)
    if(!fixture)return
    if(wizard)wizard.selected=fixture.id
    else s.stageSelected=fixture.id
    stage.setPointerCapture(ev.pointerId)
    drag={id:ev.pointerId,node:stage,wizard,fixture,startX:ev.clientX,startY:ev.clientY,x:fixture.x,y:fixture.y,
      width:rect.width,height:rect.height}
  }
})
function pointer(ev,force=false){
  if(!drag||drag.id!==ev.pointerId)return
  if(drag.xy){
    const wizard=drag.wizard
    const point=calibrationCoordinates(drag.node,ev), c=wizard?.cal??s.cal
    if(!point||!c)return
    const loopTarget=c.pointer
    setHandle(c,drag.h,point[0]-drag.offset[0],point[1]-drag.offset[1],drag.origin)
    if(wizard){
      wizardPage.queueWizardTest(wizard,force?0:70)
      wizardPage.drawWizardCalibration()
      return
    }
    if(c.loopRunning)c.pointer=loopTarget
    else calibrationPage.calibrationPoint(c.pointer,force)
    drawCalibration(s)
  }else{
    const {fixture:f,startX,startY,x,y,width,height}=drag
    const dx=ev.clientX-startX, dy=ev.clientY-startY
    if(!drag.moved&&Math.hypot(dx,dy)<3)return
    if(!drag.moved){
      drag.moved=true
      if(!drag.wizard){draft();s.stageLayout=''}
    }
    f.x=Math.max(0,Math.min(1,x+dx/width))
    f.y=Math.max(0,Math.min(1,y+dy/height))
    drag.node.style.left=f.x*100+'%';drag.node.style.top=f.y*100+'%'
  }
}
app.addEventListener('pointermove',ev=>{
  const press=swatchPress
  if(press?.id===ev.pointerId&&Math.hypot(ev.clientX-press.x,ev.clientY-press.y)>12){
    blockedSwatches.add(press.node)
    cancelSwatchPress()
  }
  pointer(ev)
})
for(const event of ['pointerup','pointercancel','lostpointercapture'])app.addEventListener(event,ev=>{
  finishPadPress(ev.pointerId)
  // Solo il dito che tiene premuto il comando lo rilascia: un secondo tocco altrove non spegne fumo o strobo.
  if(hold&&!hold.key&&(hold.pointer===null||hold.pointer===ev.pointerId))releaseHold()
  if(drag?.id===ev.pointerId){
    if(drag.xy&&event==='pointerup')pointer(ev,true)
    const wasXY=drag.xy,wizard=drag.wizard
    drag=null
    if(wasXY&&wizard)wizardPage.drawWizardCalibration()
    else if(wasXY)drawCalibration(s)
    else render()
  }
})
app.addEventListener('keydown',ev=>{
  const stage=ev.target.closest('[data-act=wizard-stage-select]')
  const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.key]
  if(stage&&direction){
    ev.preventDefault()
    const fixture=s.showWizard.preview.patch.find(f=>f.id===stage.dataset.stage), step=ev.shiftKey ? .05 : .02
    fixture.x=Math.max(0,Math.min(1,fixture.x+direction[0]*step))
    fixture.y=Math.max(0,Math.min(1,fixture.y+direction[1]*step))
    actions['wizard-stage-select'](fixture.id)
    return
  }
  const swatch=ev.target.closest('.swatch[data-act=swatch]')
  if(swatch&&ev.shiftKey&&ev.key==='Enter'){
    ev.preventDefault()
    editSwatch(Number(swatch.dataset.value))
    return
  }
  if(ev.key==='Enter'&&ev.target.dataset.field==='dmx-address'){
    ev.preventDefault()
    if(s.dmxSelected)safe(()=>patchPage.movePatchedFixture(s.dmxSelected,ev.target.valueAsNumber))
    return
  }
  const button=ev.target.closest('[data-act=hold]')
  const flashPad=ev.target.closest('[data-act=v2-pad-flash]')
  if(flashPad&&ev.key==='Enter'){
    ev.preventDefault();if(!ev.repeat)beginPadPress(Number(flashPad.dataset.value),ev.code,flashPad);return
  }
  if(button&&ev.key==='Enter'){ev.preventDefault();if(!ev.repeat)beginHold(button,button.dataset.value,'Enter')}
})
const padKey=ev=>ev.key===' '||ev.key==='Spacebar'||ev.code==='Space'?'Space':ev.key.toUpperCase()
const padKeyId=ev=>'pad-key:'+((ev.code&&ev.code!=='Unidentified')?ev.code:padKey(ev))
window.addEventListener('keydown',ev=>{
  if(!s.online)return
  if(ev.key==='Escape'&&s.showWizard?.testing&&!ev.repeat){
    ev.preventDefault()
    safe(async()=>{await wizardPage.stopWizardTest();render()})
    return
  }
  if(monitorOnly()||!s.client||ev.defaultPrevented||ev.isComposing)return
  const target=ev.target
  if(target instanceof HTMLElement&&(target.isContentEditable||target.closest('input,textarea,select,[role=textbox],dialog')))return
  if(ev.ctrlKey||ev.altKey||ev.metaKey||ev.shiftKey)return
  const key=padKey(ev), id=padKeyId(ev)
  if(s.padEdit?.learning){
    if(ev.key==='Escape'){
      ev.preventDefault();s.padEdit.learning=false;render()
      return
    }
    if(key==='Space'){
      ev.preventDefault()
      if(!ev.repeat)show('Spazio è riservato al fumo')
      return
    }
    if(!/^[A-Z0-9]$/.test(key)||ev.repeat)return
    ev.preventDefault()
    ev.stopPropagation()
    heldPadKeys.add(id)
    const conflict=shortcutCollision(key,s.padEdit.slot)
    if(conflict){show('Il tasto '+padShortcutLabel(key)+' è già assegnato a «'+conflict.name+'»',true);return}
    s.padEdit.shortcut=key;s.padEdit.learning=false;render()
    return
  }
  if(key==='Space'){
    if(!targetSmoke())return
    ev.preventDefault()
    ev.stopPropagation()
    if(!ev.repeat&&!s.status?.blackout&&!s.status?.wizardTest){
      beginHold($('[data-act=hold][data-value=smoke]'),'smoke','Space')
    }
    return
  }
  if(ev.key==='Delete'||ev.key==='Escape'&&!document.fullscreenElement){
    ev.preventDefault()
    if(ev.repeat||heldPadKeys.has(id))return
    heldPadKeys.add(id)
    if(ev.key==='Delete')safe(actions['live-reset'])
    else safe(actions.blackout)
    return
  }
  if(s.page!=='live2'||s.padEdit||s.padEditMode)return
  const project=p()
  const pad=project.livePads?.find(pad=>pad.shortcut===key)
  if(!pad||!padReady(project,pad))return
  ev.preventDefault()
  ev.stopPropagation()
  if(ev.repeat||heldPadKeys.has(id))return
  heldPadKeys.add(id)
  if(pad.mode==='flash')beginPadPress(pad.slot,id)
  else safe(()=>firePad(pad.slot))
},true)
window.addEventListener('keyup',ev=>{
  if(padKey(ev)==='Space'&&hold?.key==='Space'){ev.preventDefault();releaseHold()}
  if(ev.key==='Enter'){
    if(hold?.key==='Enter')releaseHold()
    finishPadPress(ev.code)
  }
  const id=padKeyId(ev)
  if(heldPadKeys.delete(id))ev.preventDefault()
  finishPadPress(id)
})
for(const event of ['pointerup','pointercancel'])window.addEventListener(event,ev=>{
  if(ev instanceof PointerEvent)finishPadPress(ev.pointerId)
  if(ev instanceof PointerEvent&&hold&&!hold.key&&hold.pointer===ev.pointerId)releaseHold()
  if(ev instanceof PointerEvent && ev.pointerId===rangePointer)rangePointer=null
  if(ev instanceof PointerEvent && ev.pointerId===swatchPress?.id)cancelSwatchPress()
})
window.addEventListener('blur',()=>{rangePointer=null;heldPadKeys.clear();releaseHold();releasePadPresses();cancelSwatchPress()})
document.addEventListener('visibilitychange',()=>{
  syncMonitor()
  if(document.hidden){heldPadKeys.clear();releaseHold();releasePadPresses();calibrationPage.stopPreview();calibrationPage.releaseCalibration();cancelSwatchPress();wizardPage.stopWizardTest();connection.pause()}
  else connection.visible()
})
window.addEventListener('hashchange',()=>{heldPadKeys.clear();releaseHold();releasePadPresses();calibrationPage.stopPreview();calibrationPage.releaseCalibration();wizardPage.stopWizardTest();route()})
let loadRetry,loadAttempts=0,needsRoute=false
async function load(){
  clearTimeout(loadRetry)
  try{
    const data=await api('/api/config')
    applyConfig(data)
    needsRoute=true
    s.universe=sortedUnique(p().patch.map(v=>v.universe))[0]
    loadAttempts=0
    connection.start()
  }catch(err){
    if(err.status===401){renderLogin('');return}
    if(err.status){renderLogin(err.message);return}
    // Il controller non risponde (per esempio il Pi si sta ancora avviando): niente login, nuovi tentativi.
    renderUnreachable()
    loadRetry=setTimeout(load,Math.min(10000,1500*2**Math.min(loadAttempts++,3)))
  }
}
function renderUnreachable(){
  if(s.config)return
  app.innerHTML='<div class="login"><div class="login-panel"><div class="brand">'+brandContent+'</div><h1>Controller non raggiungibile</h1>'+
    '<p role="status">Nuovo tentativo in corso. Controlla che il Raspberry Pi sia acceso e sulla stessa rete.</p>'+
    '<button type="button" class="primary" id="retry-load">Riprova ora</button></div></div>'
  $('#retry-load')?.addEventListener('click',()=>{loadAttempts=0;load()})
}
window.addEventListener('online',()=>{if(!s.config){loadAttempts=0;load()}else void connection.retry()})
load()
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('/sw.js').catch(()=>{})
