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

export function controllerConnection(state,{onConfig,onMessage,onDisconnect,onExpired}){
  const overlay=$('#connection-overlay')
  const title=$('#connection-title')
  let socket, retryTimer
  let lastMessage=0, reconnects=0, retrying=false, connectionLost=false

  function hideOverlay(){
    if(!(overlay instanceof HTMLDialogElement)||!overlay.open)return
    overlay.close()
    const wasLost=connectionLost
    connectionLost=false
    // Al rientro si dice che lo show è andato avanti sul controller.
    const toast=$('#toast')
    if(wasLost&&state.online&&toast){toast.hidden=false;toast.className='';toast.textContent='Riconnesso · lo show è proseguito sul controller'
      setTimeout(()=>{if(toast.textContent?.startsWith('Riconnesso'))toast.hidden=true},3800)}
  }
  function updateOverlay(){
    if(!state.config||state.online||document.hidden){hideOverlay();return}
    if(title)title.textContent=state.connected?'Connessione persa':'Connessione al controller'
    if(state.connected)connectionLost=true
    const detail=$('#connection-detail')
    if(detail)detail.textContent='Lo show continua sul controller; fumo e flash tenuti premuti si rilasciano da soli. '+
      'Controlla che il Raspberry Pi sia acceso e di essere sulla sua rete.'+(reconnects?' Tentativi: '+reconnects+'.':'')
    if(overlay instanceof HTMLDialogElement&&!overlay.open)overlay.showModal()
  }
  function closeSocket(why=''){
    const current=socket
    socket=null
    if(!current)return
    if(current.readyState<=WebSocket.OPEN)report('ws_close_local',why+' · stato '+current.readyState)
    current.onmessage=current.onclose=null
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
    const current=new WebSocket(protocol+'//'+location.host+'/ws')
    const opened=Date.now()
    let messages=0
    socket=current
    lastMessage=Date.now()
    updateOverlay()
    current.onmessage=event=>{
      if(current!==socket)return
      lastMessage=Date.now()
      messages++
      let type,value
      try{({type,value}=JSON.parse(event.data))}
      catch(error){report('ws_parse',(error?.message??error)+' · '+String(event.data?.length??'?')+' caratteri');return}
      if(type==='hello')reconnects=0
      onMessage(type,value)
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
      if(!socket&&!document.hidden){onConfig(config);start()}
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
    // Safari 26 (bug WebKit 308073): un WebSocket verso la LAN può restare in CONNECTING per sempre
    // finché la pagina non viene ricaricata. Dopo 8 s si ricarica, al massimo una volta ogni 30 s.
    if(socket.readyState===WebSocket.CONNECTING&&silence>8000&&reloadAllowed()){
      report('ws_stuck_reload','silenzio '+silence+' ms')
      location.reload()
      return
    }
    if(socket.readyState===WebSocket.OPEN&&silence>10000||socket.readyState===WebSocket.CONNECTING&&silence>15000){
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
      if(Date.now()-last<30000)return false
      sessionStorage.setItem('smart-dmx-ws-reload',String(Date.now()))
      return true
    }catch{return false}
  }
  function send(message){
    if(socket?.readyState===WebSocket.OPEN)socket.send(message)
  }

  overlay?.addEventListener('cancel',event=>event.preventDefault())
  $('#connection-retry')?.addEventListener('click',()=>{reconnects=0;void retry()})
  window.addEventListener('offline',()=>{if(socket)lost(socket)})
  window.addEventListener('pagehide',pause)
  window.addEventListener('pageshow',event=>{if(event.persisted)resume()})
  setInterval(checkSocket,1000)
  return {start,pause,visible,retry,send,updateOverlay,hideOverlay}
}
