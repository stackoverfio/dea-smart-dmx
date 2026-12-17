import test from 'node:test'
import assert from 'node:assert/strict'
import { controllerConnection } from '../public/controller-connection.mjs'

test('Safari lento: open a 13 s o durante la tolleranza conserva la connessione e riceve hello',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:200000})
  let current,reloads=0
  class Socket {
    static CONNECTING=0
    static OPEN=1
    readyState=0
    constructor(){current=this}
    close(){this.readyState=3}
    send(){}
  }
  const dom={
    WebSocket:Socket,document:{querySelector:()=>null,hidden:false},
    window:new EventTarget(),location:{protocol:'http:',host:'localhost',reload:()=>reloads++},
    HTMLDialogElement:class {},HTMLElement:class {},sessionStorage:{getItem:()=>null,setItem(){}},
    navigator:{onLine:true},fetch:async()=>({ok:true,json:async()=>({})})
  }
  for(const [key,value] of Object.entries(dom)){
    const before=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>{if(before)Object.defineProperty(globalThis,key,before);else delete globalThis[key]})
  }
  const state={config:{},online:false}
  const link=controllerConnection(state,{onConfig(){},onDisconnect(){},onExpired(){},onLatency(){},
    onMessage(type){if(type==='hello')state.online=true}})
  for(const delay of [13000,16000]){
    link.start()
    t.mock.timers.tick(delay)
    assert.equal(current.readyState,0)
    current.readyState=1
    current.onopen()
    t.mock.timers.tick(1500)
    current.onmessage({data:JSON.stringify({type:'hello',value:{ping:false}})})
    assert.equal(state.online,true)
    assert.equal(reloads,0)
    link.pause()
  }
  link.start()
  const pending=current
  t.mock.timers.tick(16000)
  t.mock.timers.tick(1300)
  assert.equal(pending.readyState,3)
  assert.equal(reloads,0)
  window.dispatchEvent(new Event('online'))
  await new Promise(resolve=>setImmediate(resolve))
  assert.notEqual(current,pending)
  t.mock.timers.tick(16000)
  t.mock.timers.tick(1300)
  assert.equal(reloads,1)
  link.pause()
})
