import { createHash } from 'node:crypto'
const guid='258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
function frame(op,payload) {
  const size=payload.length
  const head=Buffer.alloc(size<126?2:size<=65535?4:10)
  head[0]=0x80|op
  head[1]=size<126?size:size<=65535?126:127
  if(head.length===4) head.writeUInt16BE(size,2)
  if(head.length===10) head.writeBigUInt64BE(BigInt(size),2)
  return Buffer.concat([head,payload])
}
export function upgrade(req,socket,head,onClose,onMessage) {
  if(!socket.listenerCount('error'))socket.on('error',()=>socket.destroy())
  const key=req.headers['sec-websocket-key']
  if(req.method!=='GET'||req.headers['sec-websocket-version']!=='13'||req.headers.upgrade?.toLowerCase()!=='websocket'||
      typeof key!=='string'||!(/^[a-zA-Z0-9+/]{22}==$/.test(key))){
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
    return null
  }
  const accept=createHash('sha1').update(key+guid).digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n')
  socket.setNoDelay(true)
  let buffer=Buffer.alloc(0)
  let lastPong=Date.now()
  let pingAt=0,pongMs=null
  let latest=null
  // Motivo della chiusura, per la diagnostica nel journal.
  let peak=0,drops=0
  let reason=''
  const why=text=>{if(!reason)reason=text}
  const send=(op,data,droppable=false)=>{
    if(socket.destroyed)return
    // Lo stato si rigenera ogni 90 ms: se il client non sta smaltendo i dati (Wi-Fi lento o connessione
    // morta) non se ne accodano altri, così una connessione vecchia non occupa la radio.
    peak=Math.max(peak,socket.writableLength)
    if(droppable&&socket.writableLength>=32_000){
      if(op===1)drops++
      return
    }
    if(socket.writableLength<512_000)socket.write(frame(op,data))
    else{why('coda piena');socket.destroy()}
  }
  const close=(code=1000)=>{
    why('server '+code)
    const data=Buffer.alloc(2)
    data.writeUInt16BE(code)
    if(!socket.destroyed) socket.end(frame(8,data))
  }
  const flushLatest=()=>{
    if(latest&&socket.writableLength<32_000){
      send(1,latest,true)
      latest=null
    }
  }
  const read=data=>{
    if(buffer.length+data.length>8192){close(1009);return}
    buffer=Buffer.concat([buffer,data])
    while(buffer.length>=2){
      const op=buffer[0]&15
      const length=buffer[1]&127
      if((buffer[0]&0xf0)!==0x80 || !(buffer[1]&128) || length>125 ||
          !([8,9,10].includes(op)||op===1&&onMessage)){
        close(1003)
        return
      }
      if(buffer.length<length+6)return
      const payload=Buffer.from(buffer.subarray(6,length+6))
      for(let i=0;i<length;i++) payload[i]^=buffer[2+i%4]
      buffer=buffer.subarray(length+6)
      if(op===8){why('client close '+(payload.length>=2?payload.readUInt16BE(0):''));close();return}
      if(op===9) send(10,payload)
      if(op===10){
        lastPong=Date.now()
        if(pingAt){pongMs=Math.round(performance.now()-pingAt);pingAt=0}
      }
      if(op===1 && !onMessage(payload.toString('utf8'))){close(1003);return}
    }
  }
  socket.on('data',read)
  socket.on('drain',flushLatest)
  socket.on('error',error=>{why('errore '+(error?.code??error?.message));socket.destroy()})
  socket.on('end',()=>why('fine dal client'))
  const ping=setInterval(()=>{
    if(Date.now()-lastPong>12000){why('nessun pong');socket.destroy()}
    else if(socket.writableLength<32_000){pingAt=performance.now();send(9,Buffer.alloc(0),true)}
  },5000)
  socket.once('close',()=>{clearInterval(ping);onClose(reason||'chiuso')})
  if(head.length) read(head)
  return {
    latency:()=>pongMs,
    queueStats:()=>({peak,drops}),
    send(data,droppable=false){flushLatest();send(1,Buffer.from(data),droppable)},
    sendLatest(data){latest=Buffer.from(data);flushLatest()},
    close
  }
}
