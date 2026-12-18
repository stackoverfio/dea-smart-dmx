import {execFile, spawn} from 'node:child_process'
import {constants} from 'node:fs'
import {access} from 'node:fs/promises'
import {createInterface} from 'node:readline'
import {promisify} from 'node:util'

const exec=promisify(execFile)
const tool='/usr/local/bin/smart-dmx-midi-xz'
const controls=new Set([11,17,18,19,20,65,66,67,68])

export function pioneerInputs(output){
  const ports=[]
  for(const line of output.split('\n')){
    const match=line.match(/^\s*IO?\s+(hw:\d+,\d+(?:,\d+)?)\s+((?:Pioneer(?:\s*DJ)?\s+)?XDJ-XZ\b[^\r\n]*)\r?$/i)
    if(match&&match[2].trim().length<=96)ports.push({port:match[1],name:match[2].trim()})
  }
  return ports.filter(item=>ports.filter(other=>other.name===item.name).length===1)
}

export class PioneerMidi {
  constructor(publish,enabled){
    this.publish=publish
    this.enabled=enabled
    this.inputs=[]
    this.name=''
    this.values={}
    this.state=enabled?'idle':'unsupported'
    this.error=''
    this.wire=''
    this.reader=null
    this.openPort=''
    this.timer=null
    this.sampling=false
    this.closed=false
  }
  snapshot(){return {inputs:this.inputs,name:this.name,state:this.state,error:this.error,values:{...this.values}}}
  emit(){
    const status=this.snapshot(), wire=JSON.stringify(status)
    if(wire!==this.wire){this.wire=wire;this.publish(status)}
  }
  disconnect(){
    const reader=this.reader
    this.reader=null
    this.openPort=''
    this.values={}
    clearTimeout(this.timer)
    this.timer=null
    reader?.kill()
  }
  select(name){
    if(name===this.name)return
    this.disconnect()
    this.name=name
    this.error=''
    this.state=this.enabled?'idle':'unsupported'
    this.emit()
  }
  listen(port){
    this.openPort=port
    const reader=spawn(tool,['--port',port,'--json'],{stdio:['ignore','pipe','pipe']})
    this.reader=reader
    let error=''
    reader.stderr.setEncoding('utf8').on('data',data=>{error=(error+data).slice(-200)})
    const lines=createInterface({input:reader.stdout})
    lines.on('line',line=>{
      if(this.reader!==reader)return
      let event
      try{event=JSON.parse(line)}catch{return}
      const {controller,value}=event??{}
      if(!controls.has(controller)||!Number.isInteger(value)||value<0||value>127)return
      this.values[controller]=value
      if(!this.timer)this.timer=setTimeout(()=>{this.timer=null;this.emit()},75)
    })
    reader.once('spawn',()=>{
      if(this.reader!==reader)return
      this.state='listening';this.error='';this.emit()
    })
    const ended=message=>{
      lines.close()
      if(this.reader!==reader)return
      this.disconnect()
      this.state='error';this.error=message;this.emit()
    }
    reader.once('error',err=>ended(err.message))
    reader.once('close',()=>ended(error.trim()||'Porta MIDI scollegata'))
  }
  async sample(){
    if(!this.enabled||this.closed||this.sampling)return
    this.sampling=true
    try{
      await access(tool,constants.X_OK)
      const {stdout,stderr}=await exec('/usr/bin/amidi',['-l'],{timeout:1700,maxBuffer:16384,env:{...process.env,LC_ALL:'C'}})
      if(this.closed)return
      this.inputs=pioneerInputs(stdout)
      const target=this.inputs.find(item=>item.name===this.name)
      if(!target){
        this.disconnect()
        this.state=this.name?'missing':this.inputs.length?'idle':'empty'
        this.error=this.inputs.length?'':midiDiagnostic(stdout,stderr)
      }else if(target.port!==this.openPort){
        this.disconnect()
        this.listen(target.port)
      }
    }catch(error){
      if(this.closed)return
      this.disconnect()
      this.inputs=[]
      this.state=error.code==='ENOENT'?'unavailable':'error'
      this.error=this.state==='error'?midiDiagnostic('',error.stderr||error.message):''
    }finally{
      this.sampling=false
      if(!this.closed)this.emit()
    }
  }
  stop(){this.closed=true;this.disconnect()}
}

export function midiDiagnostic(stdout,stderr){
  if(/permission denied|access denied/i.test(stderr))return 'Permessi ALSA insufficienti. Verifica il gruppo audio del servizio.'
  if(/^\s*IO?\s+hw:/im.test(stdout))return 'Porte MIDI presenti, ma nessun ingresso XDJ-XZ identificabile in modo univoco.'
  if(stderr)return 'Impossibile leggere le porte MIDI ALSA. Controlla amidi -l.'
  return 'Nessun ingresso MIDI rilevato. Verifica il cavo dati USB-B e l’alimentazione della XDJ-XZ.'
}
