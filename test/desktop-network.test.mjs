import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import dgram from 'node:dgram'
import { mkdtemp,writeFile,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DesktopManager } from '../desktop/manager.mjs'
import { adapters,artRoute,selected,verifyRoute } from '../server/desktop-network.mjs'
import { ArtNet } from '../server/artnet.mjs'

const card=(address,mac='02:00:00:00:01:02')=>({family:'IPv4',address,mac,netmask:'255.255.255.0'})
const nic=card('10.20.30.1')
const rows=adapters({USB:[nic],WiFi:[card('192.168.10.1','02:00:00:00:02:04')]})
const route={...rows[0],target:'10.20.30.2'}

test('La ricerca segue l’uscita, tranne quando la scelta separata è salvata',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'dea-profile-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const manager=new DesktopManager(dir,()=>rows)
  manager.inspect=()=>{}
  const commands=[]
  manager.dispatch=async command=>commands.push(command)
  const save=changes=>manager.change({...manager.profile,...changes,action:'save'})
  await save({output:rows[0].id})
  assert.equal(manager.profile.discovery,rows[0].id)
  await save({output:rows[1].id})
  await manager.change({action:'scan',id:rows[1].id,netmask:rows[1].netmask})
  assert.equal(commands.at(-1).id,rows[1].id)
  await writeFile(manager.file,JSON.stringify({output:rows[0].id,discovery:rows[1].id}))
  await manager.load()
  assert.equal(manager.profile.separateDiscovery,true)
  await save({output:''})
  await manager.load()
  assert.equal(manager.profile.discovery,rows[1].id)
  await save({output:rows[0].id,separateDiscovery:false})
  await manager.load()
  assert.equal(manager.profile.discovery,rows[0].id)
  await assert.rejects(manager.change({action:'scan',id:rows[1].id,netmask:rows[1].netmask}))
})

test('Scheda riconosciuta per MAC e IP, nessun ripiego o destinazione ambigua',()=>{
  const renamed=adapters({USB2:[nic]})
  assert.equal(verifyRoute(route,renamed,{ip:route.target}).name,'USB2')
  for(const other of [[],[rows[1]],adapters({USB:[card(nic.address,'02:01:01:01:01:01')]}),
    adapters({USB:[card('10.20.30.99')]}),adapters({USB:[{...nic,netmask:'255.255.0.0'}]}),
    adapters({USB:[nic],WiFi:[card('10.20.30.3')]})]){
    assert.throws(()=>verifyRoute(route,other,{ip:route.target}))
  }
  assert.throws(()=>selected(rows,''))
  for(const target of ['10.20.30.255','10.20.30.0','10.20.30.1','192.168.10.2','127.0.0.1','x'])
    assert.throws(()=>artRoute(rows,route.id,target))
  assert.throws(()=>verifyRoute(route,rows,{ip:'10.20.30.3'}))
  assert.throws(()=>verifyRoute(route,rows,{ip:route.target,broadcast:true}))
})

test('ArtPoll e ArtDmx limitati alle rispettive schede con UDP simulato',t=>{
  const sent=[],bind=[]
  let bound
  t.mock.method(dgram,'createSocket',()=>{
    const socket=new EventEmitter()
    socket.bind=(_port,host,ready)=>{bind.push(host);bound=ready}
    socket.setBroadcast=socket.close=()=>{}
    socket.send=(data,_port,ip,done)=>{sent.push([data.readUInt16LE(8),ip]);done(null)}
    return socket
  })
  const net=new ArtNet()
  net.binding=rows[1]
  net.discover('2.255.255.255',0)
  bound()
  net.send(Buffer.alloc(10),rows[1].broadcast,true)
  net.tick(3500)
  net.stop()
  net.binding=route
  net.start()
  bound()
  const frames=new Map([[0,new Uint8Array(512)]])
  net.frames(frames,{ip:route.target,manualUnicast:true,discovery:'2.255.255.255'},4000)
  net.frames(frames,{ip:'10.20.30.8',manualUnicast:true},4100)
  net.stop()
  assert.deepEqual(bind,['192.168.10.1','10.20.30.1'])
  assert.deepEqual(sent,[[0x2000,rows[1].broadcast],[0x2000,route.target],[0x5000,route.target]])
})

test('Scollegamento rete di controllo chiude anche i WebSocket e annulla i codici',async()=>{
  let inventory=rows
  const manager=new DesktopManager('.',()=>inventory)
  let closed=false,destroyed=false
  manager.lan={card:rows[1],listener:{close(){closed=true}},sockets:[{destroy(){destroyed=true}}]}
  await manager.change({action:'pair'})
  const {code}=manager.status().pairing
  assert.ok(manager.consume(code))
  assert.ok(!manager.consume(code))
  await manager.change({action:'pair'})
  inventory=[rows[0]]
  manager.check()
  assert.ok(closed&&destroyed)
  assert.equal(manager.status().url,'')
  assert.equal(manager.status().pairing,null)
  inventory=rows
  assert.equal(manager.status().url,'')
})
