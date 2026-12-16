import { $, $$, icon, escape as e, button, field, input, getProject, getMode, readField, sortedUnique } from './ui.mjs'
import { liveView, scopedLayer, updateLive, getGroupColorDraft } from './live.mjs'
import { effectColorSlots, paletteEffects, replacePalette } from './color-palette.mjs'
import { liveV2View, updateLiveV2, padEntryKeys, padReady, padShortcutLabel } from './live-v2.mjs'
import { beamPreviewView, updateBeamPreview } from './beam-preview.mjs'
import { liveLoadable, showMenu, showsView } from './shows.mjs'
import { blankWizardItem, wizardCalIds, wizardHeads } from './show-wizard.mjs'
import { djLinkDefaults } from './djlink-settings.mjs'
import { updatePioneerSettings } from './pioneer-settings.mjs'
import { hostView, hostWidget, updateHostControls, updateHostView } from './host-view.mjs'
import { filterPatchCatalog } from './patch-batch.mjs'
import { addressCheck, addressCheckView, bindDmxDrag, dmxDestination, dmxFixtures, patchUniverse } from './patch-dmx.mjs'
import { calibrationView, startCalibration, moving, calibrationGroups, calibrationFixtures, toggleCalibrationSelection,
  remember, normalize, changeZone, drawCalibration, corners, setHandle, zoneCenter, moveCalibrationCenter,
  calibrationPathPoint, calibrationLoopDuration } from './calibration.mjs'
import { transferGroupPoint, transferGroupZone } from './group-zone.mjs'
import { patchView, fixtureView, stageView, smartView, presetView, settingsView, simulatorView, updatePages } from './pages.mjs'
import { pickInstaller, renderUpdateStatus, uploadInstaller } from './update-settings.mjs'
import { renderDevices } from './devices-settings.mjs'
import { api, controllerConnection, report } from './controller-connection.mjs'

addEventListener('error',event=>report('error',(event.error?.stack??event.message)+' @ '+event.filename+':'+event.lineno))
addEventListener('unhandledrejection',event=>report('rejection',event.reason?.stack??event.reason))

const navigation=[
  ['live2','Live','grid'],['live','Manuale','live'],['livesim','LiveSim','beam'],['patch','Patch','patch'],
  ['calibration','Calibrazione','target'],['stage','Stage','stage'],['smart','Smart Show','smart'],
  ['presets','Preset','presets'],['fixtures','Fixture','fixture'],['settings','Impostazioni','settings'],['simulator','Monitor DMX','sim'],
  ['pi','Raspberry Pi','activity']
]
const views={live:liveView,live2:liveV2View,livesim:beamPreviewView,shows:showsView,patch:patchView,fixtures:fixtureView,calibration:calibrationView,stage:stageView,smart:smartView,
  presets:presetView,settings:settingsView,simulator:simulatorView,pi:hostView}
const brandName='DEA SMART DMX'
const brandMark='<img class="brand-mark" src="/icon.svg" width="40" height="40" alt="">'
const brandContent=brandMark+'<div class="brand-name"><strong>DEA</strong><span>SMART DMX</span></div>'
const app=$('#app')
const s={page:'live',groups:['all'],online:false,connected:false,config:null,revision:0,client:null,desk:{view:'live',revision:-1},liveShows:/** @type {string[]} */([])}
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
let toastTimer,hold,drag,previewTimer,lastPreview=0,renderTimer,lastFingerprint='', draftRevision, rangePointer, lastMaster=0
let calibrationRelease=Promise.resolve()
let holdRequest=Promise.resolve()
let lastOutputWarning=''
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
const isLiveView=()=>s.page==='live'||s.page==='live2'
const deskLocked=()=>isLiveView()&&s.page!==s.desk.view
const monitorOnly=()=>deskLocked()||s.page==='livesim'
const deskName=view=>view==='live2'?'Live':'Manuale'
const commandContext=()=>({client:s.client,view:isLiveView()?s.page:s.desk.view,deskRevision:s.desk.revision})
const command=(c,context=commandContext())=>api('/api/command','POST',{command:c,...context},3000)
function applyDesk(value,authoritative=false){
  if(!value||!authoritative&&value.revision<=s.desk.revision)return
  if(s.desk.revision!==value.revision||s.desk.view!==value.view){
    releaseHold(false);releasePadPresses(false)
  }
  s.desk=value
}
function applyConfig(data) {
  if(s.config&&data.revision<s.revision)return
  s.hostControls=data.hostControls
  s.liveShows=data.liveShows??[]
  applyDesk(data.desk)
  if(s.config?.active!==data.config.active){
    releaseCalibration()
    Object.assign(s,{groups:['all'],cal:null,calIds:null,calLead:null,groupColorDraft:null,stage:null,patchDraft:null,patchBatch:null,patchUniverse:0,dmxSelected:null,dmxAddress:null,groupDraft:null,settingsDraft:null,musicDraft:null,presetDraft:null})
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
    if(s.cal&&!available.has(s.cal.id)){releaseCalibration();s.cal=s.calLead=null}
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
  onExpired:()=>{s.config=null;renderLogin('Sessione terminata.')}
})
// Versione del server vista al primo collegamento: se dopo un aggiornamento cambia, la pagina aperta è vecchia e va ricaricata.
let serverVersion=null
function handleControllerMessage(type,value){
  try{controllerMessage(type,value)}
  catch(error){
    console.error(error)
    report('handler',type+': '+(error?.stack??error))
    show('Errore dell’interfaccia ('+type+'): '+(error?.message??error),true)
  }
}
function controllerMessage(type,value){
  if(type==='hello'){
    if(typeof value.version==='string'){
      if(serverVersion!==null&&serverVersion!==value.version){
        connection.pause()
        show('Controller aggiornato alla '+value.version+': ricarico l’app…')
        setTimeout(()=>location.reload(),300)
        return
      }
      serverVersion=value.version
    }
    s.client=value.id; s.online=true; s.connected=true; s.status=value.status; s.host=value.host; s.updates=value.updates
    s.pioneerMidi=value.pioneerMidi
    connection.send(s.page==='simulator'?'dmx:1':'dmx:0')
    connection.updateOverlay()
    applyDesk(value.desk,true)
    applyConfig(value); render()
  }
  if(type==='desk'){
    applyDesk(value)
    if(isLiveView()||s.page==='livesim')render()
    else updateTelemetry()
  }
  if(type==='config'){applyConfig(value); if(draftRevision===undefined)render();else updateTelemetry()}
  if(type==='auth')updateAuth(value)
  if(type==='hostControls'){s.hostControls=value;updateTelemetry()}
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
    const previousMode=s.status?.net.mode
    const wasBlackout=s.status?.blackout
    s.status=value
    if(previousMode&&previousMode!==value.net.mode){
      releaseCalibration()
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
    else updateTelemetry()
    const fingerprint=JSON.stringify([value.overrides,value.base,value.smart,value.levels,value.groupColor,value.net.mode,value.blackout])
    if(lastFingerprint && fingerprint!==lastFingerprint){
      clearTimeout(renderTimer)
      renderTimer=setTimeout(()=>{
        if(!drag&&!hold&&!padPresses.size&&!swatchPress&&!colorEditor&&!s.padEdit&&rangePointer==null&&!$(':focus-visible:is(input,select,textarea)')&&!$('details[open]:not(#show-menu)')&&['live','live2','smart','shows'].includes(s.page))render()
      },160)
    }
    lastFingerprint=fingerprint
  }
}
function releaseDisconnectedControls(){
  colorEditor?.close()
  updateHostView(s)
  releaseCalibration()
  releaseHold(false);releasePadPresses(false);updateTelemetry()
}
// La scheda Dispositivi si aggiorna da sola finché è aperta.
async function loadDevices(){
  if(s.page!=='settings'||s.settingsSection!=='devices'||!s.online)return
  try{s.devices=await api('/api/devices');renderDevices(s)}catch{}
}
setInterval(loadDevices,3000)
function route() {
  cancelSwatchPress()
  colorEditor?.close()
  $('#show-menu')?.removeAttribute('open')
  const hash=location.hash.slice(1)
  s.page=hash==='preview'?'livesim':Object.hasOwn(views,hash)?hash:'live'
  if(s.page!=='simulator')s.dmxFrames=null
  connection.send(s.page==='simulator'?'dmx:1':'dmx:0')
  document.title=isLiveView()?deskName(s.page)+' — '+brandName:s.page==='livesim'?'LiveSim — '+brandName:brandName
  draftRevision=undefined
  if(s.page!=='live2'){s.padEdit=null;s.padEditMode=false}
  if(s.page==='patch'){s.patchDraft=null;s.patchBatch=null;s.groupDraft=null}
  if(s.page==='fixtures'){s.fixtureDraft=null}
  if(s.page==='settings'){s.settingsDraft=null;s.musicDraft=null;s.djLinkDraft=null}
  if(s.page==='stage'){s.stage=s.stageSelected=s.stageLayout=s.stageLayoutName=null}
  if(s.page==='calibration'){s.cal=null;stopPreview()}
  render()
}
function header() {
  const t=s.status
  const live=isLiveView()
  const inert=monitorOnly()?' inert':''
  const menuLabel=s.sidebarCollapsed?'Apri navigazione':'Chiudi navigazione'
  return '<header class="topbar'+(live?' live-topbar':'')+'"><div class="top-start">'+
    '<button type="button" class="sidebar-toggle" data-act="sidebar-toggle" aria-controls="app-navigation" aria-expanded="'+!s.sidebarCollapsed+
    '" aria-label="'+menuLabel+'" title="'+menuLabel+'">'+icon('sidebar',20)+'</button>'+
    '<a class="top-brand" href="#live2" aria-label="'+brandName+'">'+brandMark+'</a>'+
    '<div class="connection"><i id="connection-led" class="led"></i><div><span id="mode-label">SIMULAZIONE</span><small id="node-label">Collegamento…</small></div></div>'+
    hostWidget()+'</div>'+
    '<div class="top-controls"'+inert+'><div class="bpm"><label for="bpm">BPM</label><input id="bpm" data-field="bpm" aria-label="BPM manuale" type="number" min="30" max="300" step=".1" value="'+
    (t?.clock.bpm.toFixed(1)??'124.0')+'"><small id="bpm-source">MANUALE</small></div>'+
    button('tap',icon('clock',16)+' <span>TAP</span>',{className:'action tap'})+
    button('beat',icon('reset',16),{className:'icon-btn beatreset',title:'Reset fase della battuta'})+'</div>'+
    '<div class="top-master"'+inert+'><label for="master">MASTER <strong id="master-value">'+Math.round((t?.master??1)*100)+'%</strong></label>'+
    '<input id="master" data-field="master" type="range" min="0" max="1" step=".01" aria-label="Dimmer master" value="'+(t?.master??1)+'"></div>'+
    '<div class="top-end"'+inert+'>'+(live?
      button('hold',icon('smoke',18)+' <span id="top-smoke-label">Fumo</span>',{value:'smoke',className:'top-hold',disabled:true,title:'Tenere premuto per il fumo'})+
      button('hold',icon('bolt',18)+' <span>Tutto On</span>',{value:'flash',className:'top-hold all-flash',disabled:true,title:'Tutte le luci bianche al massimo finché tieni premuto'}):
      button('smart-toggle',icon('smart',16)+' <span id="smart-label">SMART OFF</span>',{className:'ghost smart-state'}))+
    button('live-reset',icon('reset',18)+' <span>Reset</span>',{title:'Reset master · Canc'})+
    button('blackout',icon('power',18)+' <span>BLACKOUT</span>',{className:'blackout on',title:'Blackout acceso / spento · Esc'})+'</div></header>'
}
function deskGate(){
  return '<div class="page-title"><div><h1>'+deskName(s.page)+'</h1><p>'+e(p().name)+'</p></div></div>'+
    '<section class="panel v2-desk-gate"><h2>Controllo attivo su '+deskName(s.desk.view)+'</h2>'+
    '<p>Quando attivi questa vista, l’altra passa in sola lettura anche sui dispositivi collegati.</p>'+
    '<div class="row wrap">'+button('take-live-desk','Usa '+deskName(s.page),{className:'primary',disabled:!s.client})+
    '<a class="small-link" href="#'+s.desk.view+'">Apri '+deskName(s.desk.view)+'</a></div></section>'
}
function render() {
  if(!s.config){renderLogin();return}
  const current=$('.workspace')?.scrollTop??0
  const menuOpen=$('#show-menu')?.hasAttribute('open')??false
  app.innerHTML='<div class="shell'+(s.sidebarCollapsed?' sidebar-collapsed':'')+'"><aside id="app-navigation" class="sidebar">'+
    '<a class="brand" href="#live2" aria-label="'+brandName+'">'+brandContent+'</a><nav aria-label="Navigazione">'+
    navigation.map(([route,label,ico])=>{
      const current=s.page===route
      const newTab=route==='livesim'&&!current
      const attrs=current?' class="current" aria-current="page"':newTab?' target="_blank" rel="noopener" title="Apri LiveSim in una nuova scheda"':''
      return '<a href="#'+route+'" aria-label="'+e(label)+'"'+attrs+'>'+icon(ico)+'<span>'+label+'</span>'+
        (newTab?'<i class="nav-new-tab">'+icon('external',12)+'</i>':'')+'</a>'
    }).join('')+'</nav><div class="sidebar-footer">'+showMenu(s,menuOpen)+
    '<button type="button" class="sidebar-artnet" data-act="artnet-toggle" role="switch"'+
    ' aria-label="Uscita Art-Net" aria-checked="false" disabled>'+icon('power',19)+
    '<span class="sidebar-artnet-label">Art-Net</span><strong id="artnet-switch-state">Spento</strong></button></div></aside>'+
    '<div class="main">'+header()+'<div class="workspace">'+(deskLocked()?deskGate():views[s.page](s))+'</div></div></div>'
  $('.workspace').scrollTop=current
  updateHostView(s)
  if(s.page==='patch'&&s.patchBatch)filterPatchCatalog(s.patchBatch.query)
  updateTelemetry()
}
function updateTelemetry() {
  connection.updateOverlay()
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
    artnet.title=armReason||(mode?'Spegni Art-Net':'Accendi Art-Net')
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
  nodeLabel.classList.toggle('warn',Boolean(outputWarning))
  if(outputWarning&&outputWarning!==lastOutputWarning)show(outputWarning,true)
  lastOutputWarning=outputWarning
  $('#connection-led').classList.toggle('lost',!s.online||Boolean(outputWarning))
  if(t){
    if(document.activeElement!==$('#bpm'))$('#bpm').value=t.clock.bpm.toFixed(1)
    const clockSource=({tap:'TAP',simulation:'SIMULATO',djlink:'DJ LINK',held:'LINK PERSO'})[t.clock.source]??'MANUALE'
    const deck=t.clock.source==='djlink'?t.djLink?.devices.find(device=>device.key===t.djLink.selected)?.player:null
    $('#bpm-source').textContent=deck?clockSource+' · '+deck+(t.djLink.selectedByMidi?' MIDI':''):clockSource
    // Safari non mette a fuoco lo slider al tocco: mentre il dito è sul fader il valore resta quello locale.
    const masterActive=document.activeElement===$('#master')||rangePointer!=null&&$('#master:active')!==null
    if(!masterActive)$('#master').value=t.master
    $('#master-value').textContent=Math.round(100*(masterActive?Number($('#master').value):t.master))+'%'
    const black=$('[data-act=blackout]')
    const blackout=t.blackout&&!t.wizardTest
    black.classList.toggle('on',blackout);black.setAttribute('aria-pressed',String(blackout))
    const smart=$('#smart-label')
    if(smart){smart.textContent=t.smart.enabled?'SMART ON':'SMART OFF';smart.parentElement.classList.toggle('on',t.smart.enabled)}
  }
  updateBeamPreview(s)
  if(isLiveView())updateLive(s)
  if(s.page==='live2')updateLiveV2(s)
  if(s.page==='calibration')drawCalibration(s)
  if(s.page==='shows'&&s.showWizard?.step===1)drawWizardCalibration()
  updatePages(s)
}
const draft=()=>{draftRevision??=s.revision}
const cfgUpdate=async(message,fn)=>{await mutate(fn);show(message)}
const open=(name)=>{location.hash=name}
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
function selectWizardHead(id){
  const wizard=s.showWizard
  const head=wizardHeads(s).find(f=>f.id===id)??wizardHeads(s)[0]
  wizard.cal=head?{id:head.id,zone:'Dancefloor',tool:'zone',pointer:null,
    draft:wizard.calibrations[head.id]??=clone(head.calibration)}:null
}
// La zona del faro guida si riporta sulle altre teste scelte, adattata ai loro limiti.
function syncWizardGroup(wizard){
  const cal=wizard.cal
  if(!cal)return
  for(const head of wizardHeads(s)){
    if(head.id===cal.id||!wizardCalIds(s).includes(head.id))continue
    const target=wizard.calibrations[head.id]??=clone(head.calibration)
    target.zones[cal.zone]=transferGroupZone(cal.draft,target,cal.zone)
  }
}
function toggleWizardTargets(ids){
  const wizard=s.showWizard
  if(!ids.length||!wizard?.cal)return
  const next=toggleCalibrationSelection(wizardCalIds(s),ids)
  if(!next.length)return
  wizard.calIds=next
  if(!next.includes(wizard.cal.id))selectWizardHead(next[0])
  queueWizardTest(wizard)
  render()
}
function drawWizardCalibration(){
  const cal=s.showWizard?.cal
  if(!cal)return
  for(const tool of $$('[data-act=wizard-cal-tool]'))tool.setAttribute('aria-pressed',String(tool.dataset.value===cal.tool))
  const storeCenter=$('[data-act=wizard-cal-store-center]')
  if(storeCenter)storeCenter.disabled=!cal.pointer
  for(const [axis,value] of ['x','y'].map(axis=>[axis,cal.draft.zones[cal.zone][axis]])){
    const input=$('[data-field=wizard-center-'+axis+']')
    if(input instanceof HTMLInputElement&&input!==document.activeElement){
      input.value=String(value)
      input.parentElement.querySelector('output').value=Math.round(value*100)+'%'
    }
  }
  const position=s.status?.wizardTest?.positions[cal.id]
  drawCalibration({cal,online:s.online,status:{net:{mode:'simulation'},fixture:position?[{id:cal.id,position}]:[]}})
}
function wizardTestCommand(action,wizard){
  const context={client:wizard.testClient,revision:s.revision}
  if(action==='stop')return api('/api/shows/test','POST',{...context,action})
  const cal=wizard.step===1?wizard.cal:null
  syncWizardGroup(wizard)
  const group=cal?.pointer?wizardHeads(s).filter(f=>f.id!==cal.id&&wizardCalIds(s).includes(f.id)).map(f=>{
    const [x,y]=transferGroupPoint(cal.draft.limits,(wizard.calibrations[f.id]??f.calibration).limits,cal.pointer)
    return {id:f.id,x,y}
  }):[]
  const setup={
    items:wizard.items.filter(item=>item.profile&&item.mode&&Number.isInteger(item.count)&&item.count>0&&Number.isInteger(item.universe)),
    calibrations:wizard.calibrations,
    point:cal?.pointer?{id:cal.id,x:cal.pointer[0],y:cal.pointer[1],group}:null
  }
  const signature=JSON.stringify(setup)
  if(action==='update'&&wizard.testSignature===signature)return api('/api/shows/test','POST',{...context,action:'renew'})
  return api('/api/shows/test','POST',{...context,action,...setup}).then(result=>{
    wizard.testSignature=signature
    return result
  })
}
function queueWizardTest(wizard,delay=90){
  clearTimeout(wizard.testTimer)
  if(wizard.testing&&!wizard.testRequest)wizard.testTimer=setTimeout(()=>runWizardTest(wizard,'update'),delay)
}
async function runWizardTest(wizard,action){
  if(!wizard.testing)return
  const request=wizardTestCommand(action,wizard)
  wizard.testRequest=request
  try{await request}
  catch(error){
    if(wizard.testing){
      await stopWizardTest(wizard)
      render()
      show(error.message,true)
    }
  }finally{
    wizard.testRequest=null
    queueWizardTest(wizard,750)
  }
}
async function stopWizardTest(wizard=s.showWizard){
  if(!wizard?.testing)return
  wizard.testing=false
  clearTimeout(wizard.testTimer)
  await wizard.testRequest?.catch(()=>{})
  await wizardTestCommand('stop',wizard).catch(()=>{})
}
async function submitWizard(finish) {
  const wizard=s.showWizard
  if(!wizard||wizard.pending)return
  syncWizardGroup(wizard)
  if(!finish&&wizard.step>0){
    wizard.step++
    queueWizardTest(wizard)
    render()
    return
  }
  const {name,items}=wizard
  const signature=JSON.stringify([name.trim(),items])
  if(!finish&&wizard.preview&&wizard.signature===signature&&wizard.revision===s.revision){
    wizard.step=1
    render()
    return
  }
  const revision=finish?wizard.revision:s.revision
  wizard.pending=true
  render()
  try{
    if(finish)await stopWizardTest(wizard)
    const result=await api('/api/shows','POST',{action:'guided',revision,name,items,
      ...(finish?{positions:wizard.preview.patch.map(({id,x,y})=>({id,x,y})),
        calibrations:wizard.calibrations,pads:wizard.preview.presets.filter(v=>wizard.pads.includes(v.id)).map(v=>v.id)}:{preview:true})})
    if(finish){
      applyConfig(result)
      s.showWizard=null
      s.showName=''
      s.guidedShow=result.showId
      show(result.showId===result.config.active?'Show creato in blackout':'Show creato nella libreria')
    }else{
      wizard.preview=result
      wizard.signature=signature
      wizard.revision=revision
      wizard.pads=result.presets.filter(p=>p.fx==='Solid'||p.fx==='Pulse').map(p=>p.id)
      wizard.selected=null
      wizard.step=1
      selectWizardHead(wizard.cal?.id)
      queueWizardTest(wizard)
    }
  }finally{
    wizard.pending=false
    render()
  }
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
    for(const g of groups)s.status.overrides[g]={...s.status.overrides[g],[key]:{value}}
    if(groups.includes('all'))s.status.base[key]=value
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
function updatePatchAddressCheck(){
  const node=$('#patch-address-check'), draft=s.patchDraft
  if(!node||!draft||!getMode(s,draft))return
  node.outerHTML=addressCheckView(s,draft)
  const save=$('[data-act=patch-save]')
  if(save instanceof HTMLButtonElement)save.disabled=!addressCheck(s,draft).ok
}
function requirePatchEditable() {
  if(s.status?.net.mode==='live')throw new Error('Spegni Art-Net prima di modificare il patch.')
}
async function movePatchedFixture(id,address,revision=s.revision) {
  requirePatchEditable()
  if(revision!==s.revision)throw new Error('Il Patch è cambiato. Seleziona di nuovo il faro.')
  const fixtures=dmxFixtures(s,patchUniverse(s).universe)
  const f=fixtures.find(f=>f.id===id)
  if(!f)throw new Error('Faro assente dall’universo selezionato.')
  const result=dmxDestination(fixtures,f,address)
  if(!result.ok)throw new Error(result.reason)
  s.dmxSelected=id
  s.dmxAddress=null
  if(address===f.address){render();return}
  await cfgUpdate(f.name+' spostato su '+address+'–'+result.end,(_,p)=>{
    p.patch.find(f=>f.id===id).address=address
  })
  if(s.patchDraft?.id===id){
    s.patchDraft.address=address
    render()
  }
}
async function removePatchedFixture(id) {
  requirePatchEditable()
  const fixture=p().patch.find(f=>f.id===id)
  if(!fixture||!confirm('Rimuovere '+fixture.name+' dal Patch?'))return
  await cfgUpdate(fixture.name+' rimosso',(_,p)=>{
    p.patch=p.patch.filter(f=>f.id!==id)
    p.groups.forEach(g=>{g.members=g.members.filter(x=>x!==id)})
    p.layouts.forEach(l=>{l.positions=l.positions.filter(x=>x.id!==id)})
  })
  if(s.patchDraft?.id===id)s.patchDraft=null
  if(s.dmxSelected===id){s.dmxSelected=null;s.dmxAddress=null}
  render()
}
bindDmxDrag(app,{getState:()=>s,show,move:(id,address,revision)=>safe(()=>movePatchedFixture(id,address,revision))})
function invalidateBatch(b) {
  b.preview=null;b.error='';b.generation++
  const preview=$('[data-act=batch-preview]'), commit=$('[data-act=batch-commit]')
  if(preview instanceof HTMLButtonElement)preview.disabled=b.pending||s.status?.net.mode==='live'||!b.items.length||
    b.items.some(i=>!i.mode||!Number.isInteger(i.count)||i.count<1||i.count>256)
  if(commit instanceof HTMLButtonElement){commit.disabled=true;commit.textContent='Conferma aggiunta'}
  $('.batch-plan')?.remove()
  $('.batch-error')?.remove()
}
async function submitBatch(commit) {
  const b=s.patchBatch
  if(!b||b.pending)return
  if(commit&&!b.preview)return
  const generation=b.generation
  const revision=commit?b.preview.revision:s.revision
  b.pending=true;render()
  try{
    const reply=await api('/api/patch-batch','POST',{commit,revision,universe:b.universe,items:b.items})
    if(commit){
      applyConfig(reply)
      if(s.patchBatch===b)s.patchBatch=null
      show(reply.placements.length===1?'Faro aggiunto':reply.placements.length+' fari aggiunti')
    }else if(s.patchBatch===b&&b.generation===generation){
      if(reply.revision!==s.revision)b.error='Il patch è cambiato. Aggiorna l’anteprima degli indirizzi.'
      else {b.preview=reply;b.error=''}
    }
  }catch(err){
    if(s.patchBatch===b){
      b.preview=null
      if(b.generation===generation)b.error=err.message
    }else show(err.message,true)
  }finally{
    b.pending=false
    render()
  }
}
const snapStage=()=>s.stage.map(v=>({...v}))
function ensureCleanCal(next){
  if(s.cal?.dirty&&!confirm('Cambiare apparecchio senza salvare le modifiche della calibrazione?'))return
  releaseCalibration()
  draftRevision=undefined
  startCalibration(s,next);render()
}
function toggleCalTargets(ids){
  if(!ids.length)return
  const next=toggleCalibrationSelection(calibrationFixtures(s).map(f=>f.id),ids)
  if(s.cal&&!next.includes(s.cal.id)){
    if(s.cal.dirty&&!confirm('Togliere il faro guida senza salvare le modifiche della calibrazione?'))return
    releaseCalibration()
    draftRevision=undefined
    s.calIds=next
    startCalibration(s)
  }else s.calIds=next
  render()
}
function preview(f,pos,identify,force=false) {
  if(!s.client)return
  const now=performance.now()
  if(!force && now-lastPreview<65)return
  lastPreview=now
  return command({type:'preview',fixture:f,x:pos[0],y:pos[1],identify}).catch(err=>{if(force)show(err.message,true)})
}
function stopPreview(){
  // Spegnere l'anteprima è sempre sicuro: va inviato alla vista che ha il controllo, anche uscendo dall'altra.
  if(s.client)command({type:'preview',value:false},{...commandContext(),view:s.desk.view}).catch(()=>{})
}
function stopCalibrationLoop(){
  clearInterval(previewTimer);previewTimer=null
  if(s.cal)s.cal.loopRunning=false
}
function calibrationPoint(position,force=false) {
  const c=s.cal, now=performance.now()
  if(!c||!s.client||document.hidden||(!force&&now-lastPreview<65))return
  lastPreview=now
  if(!s.calControl){
    const current={id:c.id,client:s.client,ready:false,request:null,point:null,timer:null}
    s.calControl=current
    current.timer=setInterval(()=>sendCalibration(current),650)
  }
  s.calControl.point={x:position[0],y:position[1],identify:c.identify}
  sendCalibration(s.calControl)
}
function sendCalibration(current){
  if(s.calControl!==current||current.request)return
  const point=current.point
  current.point=null
  const action=!current.ready?'start':point?'move':'renew'
  current.request=calibrationRelease.then(async()=>{
    if(s.calControl!==current)return
    await command({type:'calibration',action,fixture:current.id,...point})
    current.ready=true
  }).catch(err=>{
    if(s.calControl===current){releaseCalibration();show(err.message,true)}
  }).finally(()=>{
    current.request=null
    if(s.calControl!==current)return
    drawCalibration(s)
    if(current.point)sendCalibration(current)
  })
}
function releaseCalibration(){
  stopCalibrationLoop()
  const current=s.calControl
  if(!current)return
  s.calControl=null
  clearInterval(current.timer)
  if(s.cal?.id===current.id)s.cal.pointer=null
  calibrationRelease=(current.request??calibrationRelease).then(async()=>{
    if(current.client===s.client)await command({type:'calibration',action:'release',fixture:current.id})
  }).catch(()=>{})
  drawCalibration(s)
}
function testPath(){
  const c=s.cal
  if(!c||!s.online||document.hidden)return
  stopCalibrationLoop()
  c.loopRunning=true
  let phase=0, previous=performance.now()
  const advance=()=>{
    if(s.cal!==c||!s.online||s.page!=='calibration'||document.hidden){
      stopCalibrationLoop()
      return
    }
    const now=performance.now(), zone=c.draft.zones[c.zone]
    const period=calibrationLoopDuration(zone,c.shape,c.draft.maxSpeed)
    phase=(phase+Math.min(now-previous,250)/period)%1
    previous=now
    c.pointer=calibrationPathPoint(zone,c.shape,phase)
    drawCalibration(s)
    calibrationPoint(c.pointer,true)
  }
  advance()
  if(c.loopRunning)previewTimer=setInterval(advance,85)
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
  const name=edit.name.trim()
  if(!name)throw new Error('Dai un nome al pad')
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
    if(preset?.automatic&&Object.entries(local).some(([key,value])=>
      !preset.keys.includes(key)||JSON.stringify(value)!==JSON.stringify(preset.layer[key]))){
      const marker=' (modificato)', usedNames=new Set([...project.presets,...created].map(preset=>preset.name))
      let copyName=preset.name+marker
      for(let n=2;usedNames.has(copyName);n++)copyName=preset.name+' '+n+marker
      const copy={id:uid(),name:copyName,group:entry.group,keys:entry.keys,fade:preset.fade,
        layer:{...clone(preset.layer),...local}}
      created.push(copy)
      return {preset:copy.id,group:entry.group,keys:entry.keys}
    }
    return {preset:entry.preset,group:entry.group,keys:entry.keys,
      ...(!preset?.automatic&&Object.keys(local).length?{layer:local}:{})}
  })
  if(entries.some(entry=>!entry.keys.length))throw new Error('Scegli almeno un parametro per ogni sorgente del pad')
  const first=entries[0]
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
const actions={
  'take-live-desk':async()=>{
    const desk=await api('/api/live-desk','PUT',{view:s.page,revision:s.desk.revision,client:s.client})
    applyDesk(desk)
    render()
  },
  'v2-bank':value=>{s.padBank=Number(value);closePadEditor();render()},
  'v2-jump':id=>document.getElementById(id)?.scrollIntoView({block:'start'}),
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
    await mutate((_,project)=>{project.livePads=project.livePads.filter(pad=>pad.slot!==s.padEdit.slot)})
    closePadEditor();render();show('Pad svuotato')
  },
  'v2-pad-fire':slot=>firePad(Number(slot)),
  'v2-pad-cancel':()=>command({type:'cancelLivePad'}),
  'v2-release':key=>command({type:'releaseLayer',key,groups:s.groups}),
  'sidebar-toggle':()=>{
    s.sidebarCollapsed=!s.sidebarCollapsed
    try {localStorage.setItem('smart-dmx-sidebar',s.sidebarCollapsed?'closed':'open')}catch{}
    $('.shell').classList.toggle('sidebar-collapsed',s.sidebarCollapsed)
    if(s.sidebarCollapsed)$('#show-menu')?.removeAttribute('open')
    const toggle=$('[data-act=sidebar-toggle]'), label=s.sidebarCollapsed?'Apri navigazione':'Chiudi navigazione'
    toggle.setAttribute('aria-expanded',String(!s.sidebarCollapsed))
    toggle.setAttribute('aria-label',label)
    toggle.setAttribute('title',label)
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
    releaseHold(false)
    releasePadPresses(false)
    const {ok,...state}=await command({type:'resetLive'})
    if(s.calControl)releaseCalibration()
    if(s.status)Object.assign(s.status,state)
    show('Reset master · Dimmer Off e posizione fissa')
    render()
  },
  fx:async value=>{
    const [key,fx]=value.split('/')
    const next={...scopedLayer(s,key),fx}
    if(key==='color')delete next.emitter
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
      if(!selected&&color.fx==='Two Color'&&slots.length===2){show('Togli un colore prima di aggiungerne un altro');return}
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
  'batch-open':()=>{
    s.patchBatch??={items:[],universe:s.patchDraft?.universe??0,query:'',preview:null,error:'',pending:false,generation:0}
    render()
    $('#batch-patch')?.scrollIntoView({block:'start'})
  },
  'batch-close':()=>{s.patchBatch=null;render()},
  'batch-add':id=>{
    const b=s.patchBatch, profile=s.config.fixtures.find(p=>p.id===id)
    if(!b||!profile||b.pending)return
    b.items.push({profile:id,mode:profile.modes.length===1?profile.modes[0].id:'',count:1})
    invalidateBatch(b);render()
  },
  'batch-remove':index=>{
    const b=s.patchBatch
    if(!b||b.pending)return
    b.items.splice(Number(index),1);invalidateBatch(b);render()
  },
  'batch-preview':()=>submitBatch(false),
  'batch-commit':()=>submitBatch(true),
  'patch-display':value=>{s.patchDisplay=value;render()},
  'dmx-select':id=>{s.dmxSelected=id;s.dmxAddress=null;render()},
  'dmx-move':id=>movePatchedFixture(id,$('[data-field=dmx-address]')?.valueAsNumber),
  'patch-edit':id=>{
    s.patchDraft=clone(p().patch.find(f=>f.id===id));draft();render()
    if(s.patchDisplay==='dmx')$('#patch-editor')?.scrollIntoView({block:'start'})
  },
  'patch-sort':key=>cfgUpdate('Ordine aggiornato',(_,p)=>{
    const [id,dir]=key.split('/'),i=p.patch.findIndex(f=>f.id===id),j=i+(dir==='up'?-1:1)
    ;[p.patch[i],p.patch[j]]=[p.patch[j],p.patch[i]]
  }),
  'patch-auto':async()=>{s.patchDraft.address=(await assignment(s.patchDraft)).address;render()},
  'patch-save':()=>cfgUpdate('Apparecchio salvato',(_,p)=>replaceItem(p.patch,s.patchDraft)),
  'patch-remove':id=>removePatchedFixture(id),
  'patch-copy':()=>cfgUpdate('Copie aggiunte',(c,p)=>{
    const src=s.patchDraft, width=getMode(s,src).footprint
    const count=Math.min(32,Math.max(1,s.copies||1))
    for(let i=0;i<count;i++){
      const occupied=Array.from({length:512},()=>false)
      for(const f of p.patch.filter(f=>f.universe===src.universe)){
        occupied.fill(true,f.address-1,f.address-1+getMode({config:c},f).footprint)
      }
      const idx=occupied.findIndex((v,i)=>!v&&i+width<=512&&!occupied.slice(i,i+width).includes(true))
      if(idx<0)throw new Error('Spazio insufficiente per le copie')
      p.patch.push({...clone(src),id:uid(),name:src.name.slice(0,84)+' copia '+(i+1),address:idx+1})
    }
  }),
  'patch-identify':()=>preview(s.patchDraft.id,s.status?.fixture.find(f=>f.id===s.patchDraft.id)?.position??[.5,.5],true,true),
  'patch-cal':()=>{
    const id=s.patchDraft.id
    s.calLead=moving(s).some(f=>f.id===id)?id:null
    s.calIds=s.calLead?[s.calLead]:null
    open('calibration')
  },
  'patch-test':()=>{s.rawFixture=s.patchDraft.id;open('simulator')},
  'group-new':()=>{s.groupDraft={id:uid(),name:'',members:[]};draft();render()},
  'group-edit':id=>{
    s.groupDraft=clone(p().groups.find(g=>g.id===id))
    if(!s.groupDraft?.automatic)draft()
    render()
  },
  'group-save':()=>cfgUpdate('Gruppo salvato',(_,p)=>replaceItem(p.groups,s.groupDraft)),
  'group-remove':()=>cfgUpdate('Gruppo rimosso',(_,p)=>{p.groups=p.groups.filter(g=>g.id!==s.groupDraft.id)})
    .then(()=>{s.groupDraft=null;render()}),
  'fixture-new':()=>{
    s.fixtureDraft={version:1,id:uid(),manufacturer:'',model:'',category:'Wash',demo:true,modes:[
      {id:'standard',name:'Standard',footprint:1,channels:[{index:1,name:'Dimmer',kind:'dimmer',min:0,max:255,initial:0,ranges:[]}]}]}
    s.modeDraft='standard';draft();render()
  },
  'fixture-edit':id=>{s.fixtureDraft=clone(s.config.fixtures.find(v=>v.id===id));s.modeDraft=s.fixtureDraft.modes[0].id;draft();render()},
  'fixture-duplicate':()=>{s.fixtureDraft={...clone(s.fixtureDraft),id:uid(),model:s.fixtureDraft.model.slice(0,89)+' copia'};draft();render()},
  'fixture-export':()=>download('fixture.json',s.fixtureDraft),
  'fixture-icon-remove':()=>{delete s.fixtureDraft.icon;draft();render()},
  'fixture-remove':()=>confirm('Rimuovere il profilo dalla libreria?')&&cfgUpdate('Profilo rimosso',c=>{
    c.fixtures=c.fixtures.filter(f=>f.id!==s.fixtureDraft.id)
  }).then(()=>{s.fixtureDraft=null;render()}),
  'fixture-save':()=>cfgUpdate('Profilo salvato',c=>replaceItem(c.fixtures,s.fixtureDraft)),
  'fixture-apply-json':async()=>{
    const value=JSON.parse($('#fixture-json').value)
    const {profile}=await api('/api/fixture-import','POST',{format:'native',value})
    s.fixtureDraft=profile;s.modeDraft=profile.modes[0].id;draft();render()
  },
  'fixture-refresh-json':()=>{$('#fixture-json').value=JSON.stringify(s.fixtureDraft,null,2)},
  'mode-add':()=>{const m=clone(activeMode());m.id=uid();m.name='Nuova modalità';s.fixtureDraft.modes.push(m);s.modeDraft=m.id;draft();render()},
  'mode-remove':()=>{s.fixtureDraft.modes=s.fixtureDraft.modes.filter(m=>m.id!==activeMode().id);s.modeDraft=s.fixtureDraft.modes[0].id;draft();render()},
  'ch-add':()=>{
    const m=activeMode(), i=Array.from({length:512},(_,i)=>i+1).find(i=>!m.channels.some(c=>c.index===i))
    if(!i)throw new Error('Nessuno slot disponibile')
    m.footprint=Math.max(m.footprint,i)
    m.channels.push({index:i,name:'Canale '+i,kind:'special',min:0,max:255,initial:0,ranges:[]});draft();render()
  },
  'ch-remove':i=>{activeMode().channels.splice(Number(i),1);draft();render()},
  'cal-add-fixture':id=>toggleCalTargets([id]),
  'cal-add-all':()=>toggleCalTargets(moving(s).map(f=>f.id)),
  'cal-add-group':id=>toggleCalTargets(calibrationGroups(s).find(g=>g.id===id)?.heads.map(f=>f.id)??[]),
  'cal-tool':tool=>{
    if(tool==='limits'&&s.status?.net.mode==='live')return
    s.cal.tool=tool
    drawCalibration(s)
  },
  'group-color-run':async()=>{
    const value={...getGroupColorDraft(s),enabled:true}
    await command({type:'groupColor',value})
    s.groupColorDraft=value
    show('Gioco colore A/B attivo')
  },
  'group-color-stop':async()=>{
    await command({type:'groupColor',value:null})
    show('Gioco colore A/B fermato')
  },
  'cal-full':async()=>{
    const xy=$('.xy-panel')
    if(document.fullscreenElement){await document.exitFullscreen();return}
    if(xy.requestFullscreen){await xy.requestFullscreen().catch(()=>xy.classList.toggle('full'))}
    else xy.classList.toggle('full')
  },
  'cal-save':async()=>{
    const c=s.cal, selected=new Set(calibrationFixtures(s).map(f=>f.id))
    if(c.saving)return
    normalize(c)
    const calibration=clone(c.draft), zone=c.zone
    c.saving=true
    drawCalibration(s)
    try {
      await cfgUpdate(selected.size>1?'Zona salvata per '+selected.size+' fari':'Calibrazione salvata',(_,project)=>{
        for(const f of project.patch){
          if(f.id===c.id)f.calibration=calibration
          else if(selected.has(f.id))f.calibration.zones[zone]=transferGroupZone(calibration,f.calibration,zone)
        }
      })
      if(JSON.stringify(c.draft)===JSON.stringify(calibration))c.dirty=false
      else if(s.cal===c)draft()
    } finally {
      c.saving=false
      drawCalibration(s)
    }
  },
  'cal-center':()=>{
    const c=s.cal, pos=c.pointer??s.status?.fixture.find(f=>f.id===c.id)?.position
    if(!pos)return
    remember(c);draft()
    moveCalibrationCenter(c,...pos)
    normalize(c);render()
  },
  'cal-toggle':()=>{
    if(s.calControl){releaseCalibration();return}
    const c=s.cal,z=c.draft.zones[c.zone]
    calibrationPoint(s.status?.fixture.find(f=>f.id===c.id)?.position??zoneCenter(z),true)
  },
  'cal-test':testPath,
  'cal-stop':()=>{
    stopCalibrationLoop()
    const position=s.status?.fixture.find(f=>f.id===s.cal?.id)?.position
    if(position&&s.calControl){s.cal.pointer=position;calibrationPoint(position,true)}
    drawCalibration(s)
  },
  'cal-corner':h=>{
    stopCalibrationLoop()
    const c=s.cal
    c.pointer=corners(c.draft.zones[c.zone],h)
    calibrationPoint(c.pointer,true)
  },
  'cal-undo':()=>{const c=s.cal;if(!c.undo.length)return;c.redo.push(clone(c.draft));c.draft=c.undo.pop();changeZone(c,c.zone);render()},
  'cal-redo':()=>{const c=s.cal;if(!c.redo.length)return;c.undo.push(clone(c.draft));c.draft=c.redo.pop();changeZone(c,c.zone);render()},
  'cal-copy':()=>{s.calClipboard=clone(s.cal.draft);show('Calibrazione copiata');render()},
  'cal-paste':()=>{
    const fixture=id=>p().patch.find(f=>f.id===id)
    const c=s.cal,mode=getMode(s,fixture(c.id))
    if(!mode.channels.some(v=>v.kind==='pan'||v.kind==='tilt'))throw new Error('Apparecchio senza capacità di movimento')
    remember(c);draft()
    const l=c.draft.limits
    c.draft={...clone(s.calClipboard),limits:l};changeZone(c,c.zone);normalize(c);render()
  },
  'zone-add':()=>{const name=$('#new-zone').value.trim();return cfgUpdate('Zona creata',(_,p)=>{
    if(!name||p.zones.includes(name))throw new Error('Usa un nuovo nome di zona')
    p.zones.push(name)
  }).then(()=>{changeZone(s.cal,name);render()})},
  'stage-save':()=>cfgUpdate('Posizioni salvate',(_,p)=>p.patch.forEach(f=>Object.assign(f,s.stage.find(v=>v.id===f.id)??{}))),
  'stage-select':id=>{s.stageSelected=id;render();$('[data-stage][aria-pressed=true]')?.focus()},
  'stage-identify':()=>preview(s.stageSelected,s.status?.fixture.find(f=>f.id===s.stageSelected)?.position??[.5,.5],true,true),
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
  'preset-remove':id=>cfgUpdate('Preset rimosso',(_,p)=>{p.presets=p.presets.filter(v=>v.id!==id)}),
  'palette-save':()=>{const name=$('#palette-name').value.trim();return cfgUpdate('Palette salvata',(_,p)=>p.palettes.push({id:uid(),name,colors:clone(scopedLayer(s,'color').palette)}))},
  'palette-remove':id=>cfgUpdate('Palette rimossa',(_,p)=>{p.palettes=p.palettes.filter(v=>v.id!==id)}),
  'settings-save':()=>cfgUpdate('Impostazioni salvate',(_,p)=>{
    if(s.settingsDraft)p.settings=clone(s.settingsDraft)
    if(s.musicDraft)p.music=clone(s.musicDraft)
    if(s.djLinkDraft)p.djLink=clone(s.djLinkDraft)
  }),
  'settings-section':section=>{
    s.settingsSection=section
    render()
    $('[data-act=settings-section][aria-pressed=true]')?.focus({preventScroll:true})
    if(section==='devices')void loadDevices()
  },
  'pioneer-section':section=>{
    s.pioneerSection=section
    render()
    $('[data-act=pioneer-section][aria-pressed=true]')?.focus({preventScroll:true})
  },
  'djlink-use-detected':name=>{
    const adapter=s.host?.interfaces.find(info=>info.name===name&&info.eligible)
    if(!adapter)return
    const draft=s.djLinkDraft??=clone(p().djLink??djLinkDefaults)
    draft.interface=adapter.name
    delete draft.interfaceMac
    if(adapter.mac)draft.interfaceMac=adapter.mac
    render()
  },
  'install-update':async()=>{
    const tag=s.updates?.release?.tag
    const beta=s.updates?.release?.prerelease?' È una beta, non ancora collaudata dal vivo.':''
    if(!tag||!confirm('Installa la release '+tag+'?'+beta+' L’app si riavvierà.'))return
    s.updates=await api('/api/updates','POST',{tag})
    renderUpdateStatus(s)
  },
  'install-upload':async()=>{
    const upload=s.updates?.upload
    if(!upload||!confirm('Installa la versione '+upload.version+' dal file caricato? L’app si riavvierà; in caso di errore torna alla versione precedente.'))return
    s.updates=await api('/api/updates','POST',{sha256:upload.sha256})
    renderUpdateStatus(s)
  },
  'discard-upload':async()=>{
    s.updates=await api('/api/updates/package','DELETE')
    renderUpdateStatus(s)
  },
  'pi-power':async action=>{
    const reboot=action==='reboot'
    const recovery=s.hostControls?.recoveryEnabled?' Con il ripristino attivo le luci possono riaccendersi al prossimo avvio.':''
    if(!confirm((reboot?'Riavviare il Raspberry Pi?':'Spegnere il Raspberry Pi?')+' Art-Net si interromperà.'+recovery))return
    s.piRequest=true
    updateHostControls(s)
    try{
      await api('/api/host/power','POST',{action,confirm:true})
      show(reboot?'Riavvio richiesto':'Spegnimento richiesto')
    }finally{s.piRequest=false;updateHostControls(s)}
  },
  'pi-recovery':async()=>{
    const enabled=!s.hostControls?.recoveryEnabled
    if(enabled&&!confirm('Attivare il ripristino automatico? Dopo un riavvio il Pi potrà riaccendere Art-Net e le luci senza una nuova conferma.'))return
    s.hostControls=await api('/api/host/recovery','PUT',{enabled,confirm:enabled})
    updateHostControls(s)
  },
  'pi-recovery-cancel':async()=>{
    await api('/api/host/recovery/cancel','POST')
    show('Ripristino Art-Net annullato')
  },
  'djlink-save':()=>cfgUpdate('Impostazioni Pioneer salvate',(_,p)=>{
    p.djLink=clone(s.djLinkDraft??p.djLink??djLinkDefaults)
    if(!p.djLink.interfaceMac){
      const adapter=s.host?.interfaces.find(info=>info.name===p.djLink.interface&&info.eligible)
      if(adapter?.mac)p.djLink.interfaceMac=adapter.mac
    }
  }),
  'djlink-report':()=>download('diagnosi-pro-dj-link.json',{
    date:new Date().toISOString(),settings:p().djLink??djLinkDefaults,clock:s.status?.clock,
    receiver:s.status?.djLink,midi:s.pioneerMidi
  }),
  'artnet-discover':async()=>{
    const broadcast=$('[data-field="settings.discovery"]').value.trim()
    s.discoveryPending=true
    updatePages(s)
    try {await command({type:'discoverArtNet',broadcast})}
    finally {s.discoveryPending=false;updatePages(s)}
  },
  'artnet-node':ip=>{
    if(s.status?.net.mode==='live')throw new Error('Spegni Art-Net prima di cambiare la destinazione Art-Net.')
    const node=s.status?.net.discovery?.nodes.find(n=>n.ip===ip)
    if(!node)throw new Error('Nodo non disponibile. Ripeti la ricerca Art-Net.')
    draft()
    Object.assign(s.settingsDraft??=clone(p().settings),{ip:node.ip,discovery:node.broadcast,broadcast:false,manualUnicast:false})
    for(const key of ['ip','discovery'])$('[data-field="settings.'+key+'"]').value=s.settingsDraft[key]
    for(const key of ['broadcast','manualUnicast'])$('[data-field="settings.'+key+'"]').checked=false
    show('Destinazione selezionata. Premi Salva impostazioni.')
  },
  'artnet-toggle':async()=>{
    const status=s.status
    if(!s.online||!s.client||!status||s.artnetRequest)return
    if(status.recoveryPending){
      if(confirm('Annullare il ripristino automatico di Art-Net?'))await actions['pi-recovery-cancel']()
      return
    }
    const live=status.net.mode==='live'
    if(!live&&!status.liveReady)return
    const value=live?'simulation':'live'
    const prompt=live?'Sei sicuro di voler spegnere Art-Net? Il controller torna in simulazione.':
      'Sei sicuro di voler accendere Art-Net? La trasmissione parte in blackout.'
    if(!confirm(prompt))return
    s.artnetRequest=value
    updateTelemetry()
    try {await command({type:'mode',value,arm:!live})}
    catch(error){s.artnetRequest=null;updateTelemetry();throw error}
    show(live?'Art-Net spento · Simulazione':'Art-Net acceso in blackout')
  },
  'show-artnet':()=>actions['artnet-toggle'](),
  'location-rename':()=>{const name=projectName();return cfgUpdate('Location rinominata',(_,p)=>{p.name=name})},
  'location-clone':()=>{const name=projectName();return cfgUpdate('Location duplicata',(c,p)=>{
    const id=uid();c.projects[id]={...clone(p),name:(name===p.name?name.slice(0,88)+' copia':name)};c.active=id
  })},
  backup:()=>download('smart-dmx-backup.json',s.config),
  logout:async()=>{await api('/api/logout','POST',{});s.config=null;s.status=null;renderLogin()},
  'device-disconnect':async id=>{
    if(!confirm('Disconnettere questo dispositivo? Per rientrare servirà di nuovo la password.'))return
    s.devices=await api('/api/devices/'+id,'DELETE');renderDevices(s);show('Dispositivo disconnesso')
  },
  'devices-disconnect-others':async()=>{
    if(!confirm('Disconnettere tutti gli altri dispositivi?'))return
    s.devices=await api('/api/devices/disconnect-others','POST',{});renderDevices(s);show('Altri dispositivi disconnessi')
  },
  'raw-clear':id=>command({type:'raw',fixture:id,index:null}),
  'show-save':()=>showAction('save'),
  'wizard-open':()=>{
    s.showWizard={step:0,name:$('[data-field=show-name]')?.value??'',items:[blankWizardItem()],pads:[],pending:false,calibrations:{}}
    render()
    $('[data-field="wizard.name"]')?.focus()
  },
  'wizard-cancel':async()=>{await stopWizardTest();s.showWizard=null;render()},
  'wizard-add':()=>{if(s.showWizard.items.length<256)s.showWizard.items.push(blankWizardItem());render()},
  'wizard-remove':i=>{
    const w=s.showWizard
    w.items.splice(Number(i),1);w.calibrations={};w.cal=null
    queueWizardTest(w)
    render()
  },
  'wizard-back':()=>{s.showWizard.step--;queueWizardTest(s.showWizard);render()},
  'wizard-test':async()=>{
    const wizard=s.showWizard
    if(wizard.testing){await stopWizardTest(wizard);render();return}
    if(!confirm('Avvia la prova Art-Net sul nodo di questo show? I fari del patch guidato si accenderanno in bianco al 50%.'))return
    wizard.testing=true
    wizard.testClient=s.client
    render()
    await runWizardTest(wizard,'start')
  },
  'wizard-cal-head':id=>toggleWizardTargets([id]),
  'wizard-cal-all':()=>toggleWizardTargets(wizardHeads(s).map(f=>f.id)),
  'wizard-cal-group':id=>{
    const members=s.showWizard?.preview?.groups.find(g=>g.id===id)?.members??[]
    toggleWizardTargets(wizardHeads(s).filter(f=>members.includes(f.id)).map(f=>f.id))
  },
  'wizard-cal-tool':tool=>{s.showWizard.cal.tool=tool;drawWizardCalibration()},
  'wizard-cal-center':()=>{
    s.showWizard.cal.pointer=null
    queueWizardTest(s.showWizard)
    drawWizardCalibration()
  },
  'wizard-cal-store-center':()=>{
    const wizard=s.showWizard, cal=wizard.cal
    if(!cal.pointer)return
    moveCalibrationCenter(cal,...cal.pointer)
    cal.pointer=null
    queueWizardTest(wizard)
    drawWizardCalibration()
  },
  'wizard-next':()=>submitWizard(false),
  'wizard-finish':()=>submitWizard(true),
  'wizard-stage-select':id=>{s.showWizard.selected=id;render();$('[data-stage][aria-pressed=true]')?.focus({preventScroll:true})},
  'show-new':()=>showAction('new',{name:$('[data-field=show-name]').value},'Show vuoto creato'),
  'show-copy':()=>showAction('copy',{name:$('[data-field=show-name]').value},'Copia dello show salvata'),
  'show-load':id=>{
    const live=s.status?.net.mode==='live'
    if(live&&!confirm('Passare allo show «'+(s.config.projects[id]?.name??'')+'» con Art-Net acceso? Le luci sfumano in 2 secondi.'))return
    return showAction('load',{id},live?'Show caricato con dissolvenza':'Show caricato in blackout')
  }
}
async function change(el) {
  const key=el.dataset.field
  if(!key)return
  let value=readField(el)
  const [scope,name,part]=key.split('.')
  if(key==='wizard-head'){
    selectWizardHead(value)
    queueWizardTest(s.showWizard)
    render()
    $('[data-field="wizard-head"]')?.focus()
    return
  }
  if(key==='wizard-center-x'||key==='wizard-center-y'){
    const w=s.showWizard, cal=w.cal, z=cal.draft.zones[cal.zone]
    moveCalibrationCenter(cal,key==='wizard-center-x'?value:z.x,key==='wizard-center-y'?value:z.y)
    cal.pointer=null
    queueWizardTest(w)
    drawWizardCalibration()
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
      queueWizardTest(wizard)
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
    else if(name==='name')s.padEdit.name=value
    return
  }
  if(scope==='batch'){
    const b=s.patchBatch
    if(!b||name==='query')return
    if(name==='universe')b.universe=Number.isFinite(value)?value:null
    else if(b.items[Number(part)])b.items[Number(part)][name]=Number.isNaN(value)?null:value
    invalidateBatch(b)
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
        if(s.cal.loopRunning)testPath()
        else drawCalibration(s)
        return
      case 'cal-fixture':ensureCleanCal(value);return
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
    calibrationPoint(c.pointer??s.status?.fixture.find(f=>f.id===c.id)?.position??zoneCenter(c.draft.zones[c.zone]),true)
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
    s.groupColorDraft={...getGroupColorDraft(s),[name]:name==='beats'?Number(value):value}
    const interval=$('[data-field="group-color.beats"]')
    if(interval instanceof HTMLSelectElement)interval.disabled=s.groupColorDraft.mode==='split'
    return
  }
  if(key==='patch-copies'){s.copies=value;return}
  if(key==='master'||key==='bpm')return command({type:key,value})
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
      }else if(['address','universe','mode','name'].includes(name))updatePatchAddressCheck()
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
    if(el.value==='beta'&&!confirm('Il canale Beta propone versioni non ancora collaudate dal vivo. Attivarlo?')){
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
    if(!confirm('Sostituire configurazione e libreria con il backup selezionato?'))return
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
      command({type:'master',value:el.valueAsNumber}).catch(()=>{})
    }
  }
})
function sendHold(payload,context,owner){
  const request=holdRequest.catch(()=>{}).then(()=>{
    if(!owner||hold===owner)return command(payload,context)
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
  const press={key,payload,context,node,timer:null}
  padPresses.set(key,press)
  node?.classList.add('pressed')
  queuePadPress(press,'press').then(()=>{
    if(padPresses.get(key)!==press)return
    press.timer=setInterval(()=>{
      command({...payload,phase:'renew'},context).catch(()=>finishPadPress(key))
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
    if(phase==='press'&&padPresses.get(press.key)!==press)return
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
    if(!wizard&&h==='point')stopCalibrationLoop()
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
      queueWizardTest(wizard,force?0:70)
      drawWizardCalibration()
      return
    }
    if(c.loopRunning)c.pointer=loopTarget
    else calibrationPoint(c.pointer,force)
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
    if(wasXY&&wizard)drawWizardCalibration()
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
    if(s.dmxSelected)safe(()=>movePatchedFixture(s.dmxSelected,ev.target.valueAsNumber))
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
    safe(async()=>{await stopWizardTest();render()})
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
  if(document.hidden){heldPadKeys.clear();releaseHold();releasePadPresses();stopPreview();releaseCalibration();cancelSwatchPress();stopWizardTest();connection.pause()}
  else connection.visible()
})
window.addEventListener('hashchange',()=>{heldPadKeys.clear();releaseHold();releasePadPresses();stopPreview();releaseCalibration();stopWizardTest();route()})
let loadRetry,loadAttempts=0
async function load(){
  clearTimeout(loadRetry)
  try{
    const [data,status]=await Promise.all([api('/api/config'),api('/api/status?frames=0')])
    applyConfig(data)
    s.status=status
    s.universe=sortedUnique(p().patch.map(v=>v.universe))[0]
    loadAttempts=0
    route();connection.start()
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
