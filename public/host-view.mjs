import { keyboardSettings } from './kiosk-keyboard.mjs'
import { escape, getProject, icon, panel } from './ui.mjs'

export const interfaceLabels={
  artnet:'Art-Net',hotspot:'Hotspot Wi-Fi',updates:'LAN aggiornamenti',wifi:'Wi-Fi',
  local:'Loopback',other:'Sistema',configured:'USB già configurata',available:'Disponibile per Pro DJ Link'
}

const localized=(value,digits=0)=>Number.isFinite(value)?value.toLocaleString('it-IT',{maximumFractionDigits:digits}):'—'
const percent=value=>Number.isFinite(value)?localized(value)+'%':'—'
const temp=value=>Number.isFinite(value)?localized(value,1)+' °C':'—'
const bytes=value=>{
  if(!Number.isFinite(value))return '—'
  const index=value>0?Math.min(3,Math.floor(Math.log(value)/Math.log(1024))):0
  return localized(value/1024**index,index?1:0)+' '+['B','KiB','MiB','GiB'][index]
}
const duration=seconds=>{
  const hours=Math.floor(seconds/3600), minutes=Math.floor((seconds%3600)/60)
  return (hours>=24?Math.floor(hours/24)+' g ':'')+(hours%24)+' h '+minutes+' min'
}
const dataList=entries=>'<dl class="host-data">'+entries.map(([key,value])=>
  '<dt>'+escape(key)+'</dt><dd>'+escape(value)+'</dd>').join('')+'</dl>'
const usage=(used,total)=>{
  const ratio=total>0&&Number.isFinite(used)?Math.max(0,Math.min(100,Math.round(used/total*100))):null
  return ratio===null?'':'<progress max="100" value="'+ratio+'" aria-label="Utilizzo '+ratio+'%">'+ratio+'%</progress>'
}

export function hostWidget(){
  // Una sola bubble: latenza con LED, poi CPU e temperatura una sotto l'altra.
  return '<a class="top-health" href="#pi" aria-label="Latenza e stato Raspberry Pi" title="Stato Raspberry Pi">'+
    '<span class="latency" id="latency" data-level="none" title="Latenza con il controller"><i></i><b>--</b><small>ms</small></span>'+
    '<span class="top-health-stack"><span class="top-health-cpu"><small>CPU</small><strong id="top-cpu">—</strong></span>'+
    '<span class="top-health-temp">'+icon('temperature',12)+'<strong id="top-temperature">—</strong></span></span></a>'
}

export function hostView(s){
  return '<div class="page-title"><div><h1>Hardware</h1><p>Risorse del controller e stato delle connessioni</p></div></div>'+
    (s.localScreen?panel('Schermo locale','settings',keyboardSettings()):'')+
    // Due blocchi distinti: cosa succede dopo un riavvio (impostazione) e i comandi di alimentazione (azioni pericolose).
    panel('Alimentazione e ripristino','power','<div class="host-power-grid">'+
      '<section class="host-block"><header><h3>Dopo un riavvio</h3><span class="host-badge" id="host-recovery-badge" data-state="off">Simulazione</span></header>'+
      '<p id="host-recovery-status" role="status"></p>'+
      '<div class="host-control-actions"><button type="button" data-act="pi-recovery" disabled>Attiva ripristino automatico</button>'+
      '<button type="button" class="ghost" data-act="pi-recovery-cancel" hidden>Annulla ripristino Art-Net</button></div></section>'+
      '<section class="host-block host-power"><header><h3>Alimentazione</h3></header>'+
      '<p id="host-power-note">Spegni sempre da qui prima di staccare la corrente: protegge la scheda di memoria. Art-Net si interrompe finché il Pi non riparte.</p>'+
      '<div class="host-control-actions"><button type="button" class="ghost" data-act="pi-power" data-value="reboot" disabled>'+icon('reset',16)+' Riavvia</button>'+
      '<button type="button" class="host-danger" data-act="pi-power" data-value="poweroff" disabled>'+icon('power',16)+' Spegni</button></div></section></div>')+
    '<div id="host-dashboard"><p class="empty">Attesa telemetria del controller…</p></div>'
}

export function updateHostControls(s){
  const controls=s.hostControls
  const pending=s.status?.recoveryPending===true
  const locked=!s.online||controls?.powerPending||s.piRequest
  // Vale anche per i tasti della sidebar, presenti in tutte le pagine.
  for(const button of document.querySelectorAll('button[data-act=pi-power]')){
    if(button instanceof HTMLButtonElement)button.disabled=Boolean(locked||!controls?.power||
      s.status?.wizardTest||s.updates?.job?.state==='pending')
  }
  const status=document.querySelector('#host-recovery-status')
  if(!status)return
  const recovery=document.querySelector('button[data-act=pi-recovery]')
  const enabled=controls?.recoveryEnabled===true
  if(recovery instanceof HTMLButtonElement){
    recovery.disabled=Boolean(locked||!controls?.recoveryAvailable)
    recovery.textContent=enabled?'Disattiva ripristino automatico':'Attiva ripristino automatico'
    recovery.className=enabled?'ghost':''
  }
  const badge=document.querySelector('#host-recovery-badge')
  if(badge instanceof HTMLElement){
    badge.dataset.state=pending?'pending':enabled?'on':'off'
    badge.textContent=pending?'Ripristino in corso':enabled?'Ripristino automatico':'Riparte in simulazione'
  }
  const note=document.querySelector('#host-power-note')
  if(note){
    const why=!s.online?'Controller disconnesso: i comandi tornano disponibili quando si ricollega.':
      controls?.powerPending||s.piRequest?'Comando inviato: attendi che il Pi si spenga o riparta.':
      !controls?.power?'Comandi disponibili solo sul Raspberry Pi installato.':
      s.status?.wizardTest?'Chiudi prima la prova del wizard.':
      s.updates?.job?.state==='pending'?'Aggiornamento in corso: attendi che finisca.':
      'Spegni sempre da qui prima di staccare la corrente: protegge la scheda di memoria. Art-Net si interrompe finché il Pi non riparte.'
    if(note.textContent!==why)note.textContent=why
  }
  const cancel=document.querySelector('button[data-act=pi-recovery-cancel]')
  if(cancel instanceof HTMLButtonElement){
    cancel.hidden=!pending
    cancel.disabled=Boolean(locked)
  }
  const label=controls?.powerPending?'Comando ricevuto. Il controller si sta spegnendo o riavviando.':
    !s.online?'Controller disconnesso.':
    !controls?.recoveryAvailable?'Disponibile solo sul Raspberry Pi installato. Dopo un riavvio il controller parte in simulazione.':
    pending?'Ripristino in corso. Art-Net attende che il nodo confermi gli universi del patch.':
    enabled?(s.status?.recoveryNotice||(getProject(s).settings.broadcast?'Ripristino attivo. Con questo show in broadcast, Art-Net va riattivato a mano.':
      'Ripristino attivo. Dopo un riavvio Art-Net può riaccendersi automaticamente in unicast.')):
    'Ripristino disattivato. Dopo un riavvio il controller parte in simulazione.'
  if(status.textContent!==label)status.textContent=label
}

export function networkCards(host){
  return host.interfaces.map(info=>{
    const state=info.carrier===true?'Link attivo':info.carrier===false?'Link assente':info.state??'—'
    const ipv4=info.addresses.filter(a=>a.family==='IPv4').map(a=>a.cidr??a.address)
    const ipv6=info.addresses.filter(a=>a.family==='IPv6').map(a=>a.cidr??a.address)
    return '<article class="host-interface"><header><strong>'+escape(info.name)+'</strong><span>'+
      escape(interfaceLabels[info.role]??info.role)+'</span></header>'+
      dataList([
        ['Stato',state],['Velocità',info.speed?localized(info.speed)+' Mbit/s':'—'],['IPv4',ipv4.join(', ')||'—'],
        ['IPv6',ipv6.join(', ')||'—'],['MAC',info.mac??'—'],['Ricevuti / inviati',bytes(info.rx)+' / '+bytes(info.tx)]
      ])+'</article>'
  }).join('')
}

export function updateHostView(s){
  const host=s.host
  const cpu=document.querySelector('#top-cpu'), temperature=document.querySelector('#top-temperature')
  if(cpu)cpu.textContent=percent(s.online?host?.cpu:null)
  if(temperature)temperature.textContent=temp(s.online?host?.temperature:null)
  const dashboard=document.querySelector('#host-dashboard')
  if(!dashboard||!host)return
  const memoryUsed=host.memory.total-host.memory.available
  const disk=host.disk, net=s.status?.net
  const active=getProject(s)
  dashboard.innerHTML=(!s.online?'<p class="empty">Controller disconnesso. Ultimi dati ricevuti.</p>':'')+
    '<div class="host-metrics">'+
    panel('CPU','activity','<strong class="host-value">'+percent(host.cpu)+'</strong>'+usage(host.cpu,100)+
      dataList([['Core logici',localized(host.cores)],['Carico 1 / 5 / 15 min',host.load?.map(v=>localized(v,2)).join(' / ')??'—']]))+
    panel('Temperatura','temperature','<strong class="host-value">'+temp(host.temperature)+'</strong>')+
    panel('RAM','grid','<strong class="host-value">'+bytes(memoryUsed)+'</strong>'+usage(memoryUsed,host.memory.total)+
      dataList([['Disponibile',bytes(host.memory.available)],['Totale',bytes(host.memory.total)]]))+
    panel('Disco dati','presets','<strong class="host-value">'+bytes(disk?.available)+'</strong>'+
      usage(disk?.used,disk?.total)+dataList([['Usato',bytes(disk?.used)],['Capacità',bytes(disk?.total)]]))+'</div>'+
    '<div class="host-overview">'+panel('Sistema','sim',dataList([
      ['Nome host',host.hostname],['Modello',host.model||'—'],['Sistema',host.platform+' · '+host.arch],
      ['Kernel',host.kernel],['Tempo acceso',duration(host.uptime)]]))+
    panel('Art-Net','link',dataList([
      ['Destinazione',active.settings.ip],['Modalità',net?.mode==='live'?'Live':'Simulazione'],['Frame inviati',localized(net?.sent)],
      ['Errori UDP',localized(net?.errors)],['Nodi rilevati',localized(net?.nodes?.length)]
    ]))+'</div>'+
    panel('Interfacce di rete','link',host.interfaces.length?'<div class="host-network">'+networkCards(host)+'</div>':
      '<p class="empty">Nessuna interfaccia disponibile.</p>')
}
