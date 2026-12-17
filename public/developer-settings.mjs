// Impostazioni → Sviluppatore: modalità sviluppatore (per dispositivo), Test live e diagnostica del controller.
import { lastSample } from './live-performance.mjs'
import { escape, getProject, panel } from './ui.mjs'
import { api } from './controller-connection.mjs'
import { networkCards } from './host-view.mjs'
import { lastLiveTestReport, reportHtml } from './live-test.mjs'

let diagnostics=null, diagnosticsError='', lastFetch=0, fetching=false

const number=(value,digits=0)=>Number.isFinite(value)?value.toLocaleString('it-IT',{maximumFractionDigits:digits}):'—'
const ms=value=>Number.isFinite(value)?number(value,1)+' ms':'—'
const bytes=value=>Number.isFinite(value)?number(value/1048576,1)+' MiB':'—'
const duration=seconds=>{
  if(!Number.isFinite(seconds))return '—'
  const days=Math.floor(seconds/86400), hours=Math.floor(seconds%86400/3600), minutes=Math.floor(seconds%3600/60)
  return (days?days+' g ':'')+hours+' h '+minutes+' min'
}
const list=rows=>'<dl class="host-data">'+rows.map(([key,value])=>'<dt>'+escape(key)+'</dt><dd>'+escape(value)+'</dd>').join('')+'</dl>'

function performanceReport(){
  const m=lastSample
  const kb=n=>Number.isFinite(n)?number(n/1000,2)+' kB':'—'
  return panel('Prestazioni Live','activity','<div id="dev-performance">'+
    (!m||m.seconds<=0?'<p class="empty">Apri Live, usa i comandi per almeno 15 secondi e torna qui. La misura è passiva.</p>':
    list([
      ['Ultima sessione in primo piano',number(m.seconds,1)+' s'],
      ['FPS medi (requestAnimationFrame)',number(m.frames/m.seconds,1)],
      ['Pausa massima tra frame',ms(m.gap)],['Pause oltre 50 ms',number(m.stalls)],
      ['WebSocket in ingresso',kb(m.bytes/m.seconds)+'/s'],
      ['Messaggi al secondo',number(m.messages/m.seconds,1)],['Messaggio più grande',kb(m.largest)],
      ['Ping WebSocket massimo',ms(m.ping)],['Lettura JSON massima',ms(m.parseMs)],
      ['Aggiornamento stato JS massimo',ms(m.statusMs)],['Ricostruzione pagina JS massima',ms(m.renderMs)],
      ['Comandi HTTP / errori',m.commands+' / '+m.errors],['Comandi simultanei di picco',number(m.peak)],
      ['Risposta HTTP riuscita più lenta',ms(m.commandMs)],
      ['Coda server prima degli invii (picco)',kb(m.queue)],['Messaggi scartati dal server',number(m.drops)]
    ])+'<p class="empty">Traffico dei soli dati WebSocket ricevuti. Coda e scarti si riferiscono alla connessione all’ultimo ping. I tempi JS escludono la successiva visualizzazione sullo schermo.</p>')+
    '</div>')
}

export function developerSettings(s){
  const on=Boolean(s.devMode)
  return panel('Modalità sviluppatore','settings',
    '<button type="button" class="dev-switch" data-act="dev-mode" role="switch" aria-checked="'+on+'">'+
    '<span class="dev-switch-track"><i></i></span><span>'+(on?'Attiva su questo dispositivo':'Disattivata')+'</span></button>'+
    '<p class="empty">Vale solo per questo dispositivo. Attiva mostra il tasto Test live nella barra in alto.</p>')+
    (on?performanceReport():'')+
    panel('Test live','activity',
    '<p class="empty">Usa la Live come dal vivo: master, BPM e TAP, effetti, colori, gruppi, pad, Tutto On, raffica di comandi e blackout. '+
    'Misura latenza dei comandi e del WebSocket, frame persi e jitter dell’uscita. Il fumo non viene mai usato. '+
    'Alla fine, allo stop (FERMA o Esc) o se il dispositivo si scollega torna lo stato di prima.</p>'+
    (on?'<div class="row wrap"><button type="button" class="primary" data-act="live-test">Avvia test live</button></div>':'')+
    '<h3>Ultimo report su questo dispositivo</h3><div id="dev-report">'+reportHtml(lastLiveTestReport())+'</div>')+
    '<div id="dev-diagnostics"><p class="empty">Lettura della diagnostica…</p></div>'
}

function clientInfo(s){
  const latency=document.querySelector('#latency b')?.textContent
  const standalone=matchMedia('(display-mode: standalone)').matches||Boolean(/** @type {any} */(navigator).standalone)
  return list([
    ['Stato',s.online?'Collegato':'Scollegato'],['Latenza WebSocket',latency&&latency!=='--'?latency+' ms':'—'],
    ['Client',s.client?String(s.client).slice(0,8):'—'],['Controllo Live',s.desk?.view==='live2'?'Live':'Manuale'],
    ['Schermo',screen.width+'×'+screen.height+' · finestra '+innerWidth+'×'+innerHeight+' · densità '+devicePixelRatio],
    ['App installata',standalone?'Sì':'No'],['Service worker',navigator.serviceWorker?.controller?'Attivo':'Assente'],
    ['Browser',navigator.userAgent]
  ])
}

function engineInfo(s){
  const t=s.status, net=t?.net, settings=getProject(s).settings
  if(!t)return '<p class="empty">Nessuno stato dal motore.</p>'
  const nodes=net?.nodes??[]
  return list([
    ['Uscita',net?.mode==='live'?'Art-Net acceso':'Simulazione'],['Destinazione',settings.broadcast?'Broadcast':settings.ip],
    ['Refresh impostato / misurato',number(settings.rate)+' / '+number(t.hz,1)+' Hz'],['Tick in ritardo (dall’avvio)',number(t.late)],
    ['Pacchetti inviati',number(net?.sent)],['Errori UDP',number(net?.errors)+(net?.lastError?' · '+net.lastError:'')],
    ['Avviso',net?.warning||'—'],['Clock',number(t.clock?.bpm,1)+' BPM · '+(t.clock?.source??'—')],
    ['Blackout',t.blackout?'Sì':'No'],['Master',Math.round((t.master??1)*100)+'%'],
    ['Errore motore',t.fault?t.fault.message+' ('+t.fault.count+')':'Nessuno'],
    ['Test live',t.liveTest?(t.liveTest.client===s.client?'In corso da questo dispositivo':'In corso da un altro dispositivo'):'Fermo']
  ])+(nodes.length?'<div class="table-wrap"><table><thead><tr><th>Nodo</th><th>IPv4</th><th>Universi</th></tr></thead><tbody>'+
    nodes.map(node=>'<tr><td>'+escape(node.name??'—')+'</td><td>'+escape(node.ip??'—')+'</td><td>'+
      escape((node.ports??[]).join(', ')||'—')+'</td></tr>').join('')+'</tbody></table></div>':'<p class="empty">Nessun nodo Art-Net rilevato.</p>')
}

function serverInfo(s){
  const d=diagnostics, host=s.host
  return list([
    ['Versione',d?.version??'—'],['Node.js',d?.node??'—'],['Processo attivo da',duration(d?.uptime)],['Sistema acceso da',duration(host?.uptime)],
    ['RAM del processo',bytes(d?.memory?.rss)+' · heap '+bytes(d?.memory?.heapUsed)],
    ['Ritardo event loop','medio '+ms(d?.eventLoop?.mean)+' · p99 '+ms(d?.eventLoop?.p99)+' · max '+ms(d?.eventLoop?.max)],
    ['Dispositivi collegati / sessioni',number(d?.clients)+' / '+number(d?.sessions)],
    ['Wi-Fi hotspot',d?.link?.mhz?d.link.mhz+' MHz · canale '+d.link.channel:'—'],
    ['Segnale (una stazione)',Number.isFinite(d?.link?.signal)?d.link.signal+' dBm':'—'],
    ['Wi-Fi · ritrasmissioni / errori',number(d?.link?.retries)+' / '+number(d?.link?.failed)],
    ['RTT TCP WebSocket',ms(d?.link?.rtt)],
    ['Coda TCP in byte / ritrasmissioni',number(d?.link?.queued)+' / '+number(d?.link?.retrans)],
    ['CPU',number(host?.cpu)+'% · '+number(host?.cores)+' core · carico '+(host?.load?.map(v=>number(v,2)).join(' / ')??'—')],
    ['Temperatura',Number.isFinite(host?.temperature)?number(host.temperature,1)+' °C':'—'],
    ['RAM di sistema',host?bytes(host.memory.total-host.memory.available)+' usati su '+bytes(host.memory.total):'—'],
    ['Disco dati',host?.disk?bytes(host.disk.available)+' liberi su '+bytes(host.disk.total):'—'],
    ['Sistema',host?[host.hostname,host.model,host.platform+' '+host.arch,host.kernel].filter(Boolean).join(' · '):'—']
  ])+(diagnosticsError?'<p class="empty">'+escape(diagnosticsError)+'</p>':'')
}

function logLine(entry){
  const {time,event,...rest}=entry
  const details=JSON.stringify(rest)
  return '<li><time>'+escape(time?new Date(time).toLocaleTimeString('it-IT'):'—')+'</time><strong>'+escape(event??'—')+'</strong>'+
    (details!=='{}'?'<code>'+escape(details.length>400?details.slice(0,400)+'…':details)+'</code>':'')+'</li>'
}

function render(s){
  const root=document.querySelector('#dev-diagnostics')
  if(!root)return
  if(!root.querySelector('#dev-server')){
    root.innerHTML=panel('Controller','sim','<div id="dev-server"></div>')+panel('Motore e Art-Net','link','<div id="dev-engine"></div>')+
      panel('Questo dispositivo','tablet','<div id="dev-client"></div>')+panel('Interfacce di rete','link','<div id="dev-network"></div>')+
      panel('Log recenti','presets','<div id="dev-logs"></div>')
  }
  const logs=diagnostics?.logs??[]
  // Ogni riquadro si riscrive solo se cambia: lo scorrimento dei log resta dov'è.
  const parts={
    'dev-server':serverInfo(s),'dev-engine':engineInfo(s),'dev-client':clientInfo(s),
    'dev-network':s.host?.interfaces?.length?'<div class="host-network">'+networkCards(s.host)+'</div>':'<p class="empty">Nessuna interfaccia disponibile.</p>',
    'dev-logs':logs.length?'<ol class="dev-logs">'+logs.slice().reverse().map(logLine).join('')+'</ol>':'<p class="empty">Nessun evento dall’avvio.</p>'
  }
  for(const [id,html] of Object.entries(parts)){
    const node=document.getElementById(id)
    if(node&&node.dataset.html!==html){node.dataset.html=html;node.innerHTML=html}
  }
}

/** Aggiorna la scheda aperta; la diagnostica del server si rilegge al massimo ogni 3 secondi. */
export function updateDeveloperSettings(s){
  if(!document.querySelector('#dev-diagnostics'))return
  render(s)
  if(fetching||Date.now()-lastFetch<3000||!s.online)return
  fetching=true
  lastFetch=Date.now()
  api('/api/dev/diagnostics?client='+encodeURIComponent(s.client??''),'GET',undefined,4000).then(value=>{diagnostics=value;diagnosticsError=''},
    error=>{diagnosticsError='Diagnostica non disponibile: '+(error?.message??error)}).finally(()=>{fetching=false;render(s)})
}
