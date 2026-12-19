import { activeSample, received } from './live-performance.mjs'
import { $ } from './ui.mjs'

// Una richiesta bloccata scade senza trattenere i comandi successivi.
export async function api(url,method='GET',payload=undefined,timeout=10000){
  let response
  try{
    response=await fetch(url,{method,headers:payload===undefined?{}:{'Content-Type':'application/json'},
      body:payload===undefined?undefined:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(timeout)})
  }catch(error){
    throw new Error(error?.name==='TimeoutError'?'Il controller non risponde':'Controller non raggiungibile')
  }
  const json=await response.json().catch(()=>({}))
  if(!response.ok)throw Object.assign(new Error(json.error??'Errore del server ('+response.status+')'),{status:response.status})
  return json
}

// Invia al Pi una riga di diagnostica (finisce nel journal di smart-dmx). Non blocca e non segnala errori.
let reports=0
export function report(kind,detail){
  if(++reports>60)return
  try{
    void fetch('/api/client-log',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,
      body:JSON.stringify({kind,detail:String(detail).slice(0,600)})}).catch(()=>{})
  }catch{}
}

export function controllerConnection(state,{onConfig,onMessage,onDisconnect,onExpired,onLatency}){
  const overlay=$('#connection-overlay')
  const title=$('#connection-title')
  let socket, retryTimer, reloadTimer, freshSince=0, lastState=0, stalled=0
  let lastMessage=0, reconnects=0, retrying=false, connectionLost=false
  // Latenza: un ping ogni 2 s se il server lo supporta; media mobile del tempo di andata e ritorno.
  let pingSupported=false, pingSeq=0, latency=/** @type {number|null} */(null), lastPong=0
  const pingSent=new Map()
  function showLatency(){
    const node=$('#latency')
    if(!node)return
    const stale=!state.online||!pingSupported||Date.now()-lastPong>6000
    const ms=stale?null:latency
    node.dataset.level=ms===null?'none':ms<60?'good':ms<150?'slow':'bad'
    const text=node.querySelector('b')
    if(text)text.textContent=ms===null?'--':String(Math.round(ms))
    node.title=ms===null?'Latenza non disponibile':'Latenza con il controller: '+Math.round(ms)+' ms'
  }
  function ping(){
    if(socket?.readyState!==WebSocket.OPEN||!pingSupported||document.hidden)return false
    const id=String(++pingSeq%100000)
    pingSent.set(id,performance.now())
    if(pingSent.size>10)pingSent.delete(pingSent.keys().next().value)
    socket.send('ping:'+id)
    return true
  }
  setInterval(()=>{ping();showLatency()},2000)

  function hideOverlay(){
    if(!(overlay instanceof HTMLDialogElement)||!overlay.open)return
    overlay.close()
    const wasLost=connectionLost||overlay.dataset.kind==='reboot'||overlay.dataset.kind==='poweroff'
    connectionLost=false
    // Al rientro si dice che lo show è andato avanti sul controller.
    const toast=$('#toast')
    if(wasLost&&state.online&&toast){toast.hidden=false;toast.className='';toast.textContent=overlay.dataset.kind==='reboot'||overlay.dataset.kind==='poweroff'?'Raspberry Pi di nuovo online':'Riconnesso · lo show è proseguito sul controller'
      const text=toast.textContent
      setTimeout(()=>{if(toast.textContent===text)toast.hidden=true},3800)}
  }
  let lostAt=0
  const clock=ms=>{const t=Math.max(0,Math.round(ms/1000));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')}
  function updateOverlay(){
    if(!state.config||state.online||document.hidden){hideOverlay();lostAt=0;return}
    lostAt||=Date.now()
    const power=state.hostPower&&Date.now()-state.hostPower.at<10*60*1000?state.hostPower.action:null
    const detail=$('#connection-detail'), meta=$('#connection-meta')
    if(overlay instanceof HTMLElement)overlay.dataset.kind=power??(state.connected?'lost':'connecting')
    const since=clock(Date.now()-(power?state.hostPower.at:lostAt))
    const recovery=state.hostControls?.recoveryEnabled
    if(power==='reboot'){
      if(title)title.textContent='Riavvio del Raspberry Pi'
      if(detail)detail.textContent='Di solito torna in uno o due minuti e l’app si ricollega da sola. '+
        (recovery?'Con il ripristino automatico attivo Art-Net può ripartire da solo.':'Il controller riparte in simulazione: riaccendi Art-Net quando sei pronto.')
      if(meta)meta.textContent='Riavvio in corso · '+since+(reconnects?' · tentativo '+reconnects:'')
    }else if(power==='poweroff'){
      if(title)title.textContent='Raspberry Pi spento'
      if(detail)detail.textContent='Attendi una decina di secondi che il LED verde del Pi smetta di lampeggiare, poi puoi togliere l’alimentazione. '+
        'Quando lo riaccendi l’app si ricollega da sola.'
      if(meta)meta.textContent='Spento da '+since
    }else if(state.localScreen){
      // Sullo schermo del Pi non c'è rete da controllare: se manca il collegamento è il controller che si sta riavviando.
      const updating=state.updates?.job?.state==='pending'
      if(title)title.textContent=updating?'Aggiornamento in corso':'Controller in avvio'
      if(detail)detail.textContent=updating?'Il Raspberry Pi installa la nuova versione: l’interfaccia si riapre da sola quando è pronta.':
        'Il programma Smart DMX su questo Raspberry Pi si sta riavviando. L’interfaccia si ricollega da sola appena il motore è pronto. '+
        'Se resta qui per più di un paio di minuti, riavvia il Pi.'
      if(meta)meta.textContent='In attesa del motore da '+since+(reconnects?' · tentativo '+reconnects:'')
    }else{
      if(title)title.textContent=state.connected?'Connessione persa':'Connessione al controller'
      if(state.connected)connectionLost=true
      if(detail)detail.textContent='Lo show continua sul controller; fumo e flash tenuti premuti si rilasciano da soli. '+
        'Controlla che il Raspberry Pi sia acceso e di essere sulla sua rete.'
      if(meta)meta.textContent=(state.connected?'Senza collegamento da ':'In attesa da ')+since+(reconnects?' · tentativo '+reconnects:'')+(retrying?' · collegamento…':'')
    }
    if(overlay instanceof HTMLDialogElement&&!overlay.open)overlay.showModal()
  }
  // Il tempo trascorso si aggiorna anche senza messaggi dal controller.
  setInterval(()=>{if(overlay instanceof HTMLDialogElement&&overlay.open)updateOverlay()},1000)
  function closeSocket(why=''){
    clearTimeout(reloadTimer)
    reloadTimer=undefined
    const current=socket
    socket=null
    if(!current)return
    if(current.readyState<=WebSocket.OPEN)report('ws_close_local',why+' · stato '+current.readyState)
    current.onopen=current.onmessage=current.onclose=null
    if(current.readyState<=WebSocket.OPEN)current.close()
  }
  function pause(){
    clearTimeout(retryTimer)
    closeSocket('pausa')
    state.client=null
    state.online=false
    updateOverlay()
  }
  function lost(current){
    if(current!==socket)return
    if(document.hidden){pause();return}
    closeSocket('persa')
    state.client=null
    state.online=false
    onDisconnect()
    scheduleRetry()
  }
  function start(){
    clearTimeout(retryTimer)
    closeSocket('nuovo avvio')
    const protocol=location.protocol==='https:'?'wss:':'ws:'
    const current=new WebSocket(protocol+'//'+location.host+'/ws'+(state.stream?'?live='+state.revision:''))
    let seq=0, base=null, streaming=false
    pingSupported=false
    freshSince=lastState=0
    const opened=Date.now()
    let messages=0
    socket=current
    lastMessage=Date.now()
    updateOverlay()
    current.onopen=()=>{
      if(current!==socket)return
      clearTimeout(reloadTimer)
      reloadTimer=undefined
      lastMessage=Date.now()
      report('ws_open_ms',String(lastMessage-opened))
    }
    current.onmessage=event=>{
      if(current!==socket)return
      lastMessage=Date.now()
      messages++
      const sample=activeSample, start=sample?performance.now():0
      let type,value,queue,revision,changes,frames
      try{({type,value,queue,changes,frames,seq:revision}=JSON.parse(event.data))}
      catch(error){lost(current);report('ws_parse',(error?.message??error)+' · '+String(event.data?.length??'?')+' caratteri');return}
      if(sample)received(sample,event.data,performance.now()-start)
      if(type==='pong'){
        const sent=pingSent.get(String(value))
        if(sent!==undefined){
          pingSent.delete(String(value))
          const rtt=performance.now()-sent
          if(rtt<4000)freshSince=performance.now()
          latency=latency===null?rtt:latency*.7+rtt*.3
          lastPong=Date.now()
          showLatency()
          if(sample&&sent>=sample.start){
            sample.ping=Math.max(sample.ping??0,rtt)
            if(queue){sample.queue=queue.peak;sample.drops=queue.drops}
          }
          onLatency?.(rtt)
        }
        return
      }
      if(type==='hello'){stalled=0;reconnects=0;pingSupported=Boolean(value?.ping);latency=null;pingSent.clear()}
      const delta=type==='delta'
      if(type==='hello'&&value.stream===1){
        streaming=true
        freshSince=performance.now()
        base=value.status
        value={...value,config:value.config??state.config,status:base&&{...base}}
      }
      if(delta){
        if(!streaming||revision!==seq+1){lost(current);return}
        seq=revision
        if(changes){
          const rows=base.fixture.slice()
          for(const [i,fields] of changes)rows[i]={...rows[i],...fields}
          value.fixture=rows
        }
        if(frames&&state.page==='simulator')state.dmxFrames=frames
        base={...base,...value}
        value={...base}
        type='status'
      }
      const before=sample?performance.now():0
      if(onMessage(type,value)===false){lost(current);return}
      if(streaming&&(type==='hello'||delta)&&current===socket){
        lastState=performance.now()
        send('ack:'+seq)
        if(type==='hello')ping()
      }
      if(sample&&type==='status')sample.statusMs=Math.max(sample.statusMs??0,performance.now()-before)
    }
    current.onclose=event=>{
      report('ws_close','code '+event.code+' '+(event.reason||'')+' clean '+event.wasClean+
        ' dopo '+(Date.now()-opened)+' ms, messaggi '+messages+', attuale '+(current===socket))
      lost(current)
    }
  }
  function scheduleRetry(){
    clearTimeout(retryTimer)
    if(document.hidden)return
    retryTimer=setTimeout(retry,Math.min(5000,1000*2**Math.min(reconnects++,3)))
  }
  async function retry(){
    if(!state.config||state.online||document.hidden||socket||retrying)return
    clearTimeout(retryTimer)
    retrying=true
    updateOverlay()
    try{
      const config=await api('/api/config','GET',undefined,3000)
      if(!socket&&!document.hidden){
        state.stream=config.stream===1
        onConfig(config)
        start()
      }
    }catch(error){
      if(error.status===401){onExpired();return}
      report('retry',error?.stack??error?.message??error)
      scheduleRetry()
    }finally{retrying=false}
  }
  function resume(){
    if(socket||!state.config||document.hidden)return
    reconnects=0
    void retry()
  }
  // Su iPad il socket può smettere di ricevere senza emettere close. Le soglie evitano riconnessioni a catena su Wi-Fi lento.
  function checkSocket(){
    if(!socket||!state.config||document.hidden)return
    const silence=Date.now()-lastMessage
    // Anche una coda di vecchi stati può sembrare attività. Serve un round trip recente.
    if(lastState&&performance.now()-Math.min(lastState,freshSince)>8000){
      report('ws_stale','Stato o ping non aggiornato')
      lost(socket)
      return
    }
    // Safari può consegnare open in ritardo. Prima riprova il solo socket, poi
    // lascia passare gli eventi in coda e ricontrolla la stessa connessione.
    if(socket.readyState===WebSocket.CONNECTING&&silence>15000){
      if(reloadTimer!==undefined)return
      const pending=socket
      reloadTimer=setTimeout(()=>{
        reloadTimer=undefined
        if(document.hidden||pending!==socket||pending.readyState!==WebSocket.CONNECTING)return
        if(++stalled>=2&&navigator.onLine&&reloadAllowed()){
          report('ws_stuck_reload','silenzio '+(Date.now()-lastMessage)+' ms')
          location.reload()
        }else lost(pending)
      },1200)
      return
    }
    if(socket.readyState===WebSocket.OPEN&&silence>10000){
      report('ws_silence','stato '+socket.readyState+', silenzio '+silence+' ms')
      lost(socket)
    }
  }
  function visible(){
    if(!socket){resume();return}
    lastMessage=Math.min(lastMessage,Date.now()-9000)
    checkSocket()
  }
  function reloadAllowed(){
    try{
      const last=Number(sessionStorage.getItem('smart-dmx-ws-reload'))||0
      if(Date.now()-last<120000)return false
      sessionStorage.setItem('smart-dmx-ws-reload',String(Date.now()))
      return true
    }catch{return false}
  }
  function send(message){
    if(socket?.readyState===WebSocket.OPEN)socket.send(message)
  }

  overlay?.addEventListener('cancel',event=>event.preventDefault())
  $('#connection-retry')?.addEventListener('click',()=>{
    if(state.online||socket?.readyState===WebSocket.OPEN)return
    if(socket)closeSocket('riprova')
    resume()
  })
  window.addEventListener('online',resume)
  window.addEventListener('offline',()=>{if(socket)lost(socket)})
  window.addEventListener('pagehide',pause)
  window.addEventListener('pageshow',event=>{if(event.persisted)resume()})
  setInterval(checkSocket,1000)
  return {start,pause,visible,retry,send,ping,updateOverlay,hideOverlay,showLatency}
}
