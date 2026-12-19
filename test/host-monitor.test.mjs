import test from 'node:test'
import assert from 'node:assert/strict'
import { cpuUsage, djLinkAdapter, interfaceRole } from '../server/host-monitor.mjs'
import { djLinkInterfaceOptions } from '../public/djlink-settings.mjs'

test('La telemetria CPU misura la percentuale occupata tra due rilevazioni',()=>{
  assert.equal(cpuUsage({idle:100,total:200},{idle:170,total:300}),30)
  assert.equal(cpuUsage({idle:100,total:200},{idle:100,total:200}),null)
})

test('La porta Pioneer segue il MAC e non il nome riutilizzato da un altro adattatore',()=>{
  const mac='c8:3d:fc:11:72:d1'
  const oldName={name:'eth1',mac:'d0:37:45:26:94:54',eligible:true,addresses:[]}
  const renamed={name:'eth2',mac,eligible:true,addresses:[]}
  const link={interface:'eth1',interfaceMac:mac.toUpperCase()}
  assert.equal(djLinkAdapter(link,[oldName,renamed]),renamed)
  assert.equal(djLinkAdapter(link,[oldName]),undefined)
  assert.match(djLinkInterfaceOptions([oldName,renamed],link.interface,link.interfaceMac),/value="eth2" selected/)
})

test('Pro DJ Link disabilita hotspot, Art-Net e adattatori USB già configurati',()=>{
  const roles={artNet:'enx-luci',hotspot:'wlan1',artNetRoutes:['eth1']}
  const make=(name,attrs={})=>({name,kind:'ethernet',usb:true,wifi:false,master:false,addresses:[],...attrs})
  const inventory=[
    make('enx-luci'),make('wlan1',{wifi:true,usb:false}),make('eth1',{usb:false}),make('sdmx-update',{usb:false}),
    make('enx-dj'),make('enx-lan',{addresses:[{family:'IPv4',cidr:'192.168.10.2/24'}]})
  ].map(info=>({...info,...interfaceRole(info,roles)}))
  assert.deepEqual(inventory.map(({role,eligible})=>[role,eligible]),[
    ['artnet',false],['hotspot',false],['artnet',false],['updates',false],['available',true],['configured',false]
  ])
  const options=djLinkInterfaceOptions(inventory,'enx-dj')
  assert.match(options,/<option value="enx-luci" disabled>[^<]+Art-Net/)
  assert.match(options,/<option value="wlan1" disabled>[^<]+Hotspot Wi-Fi/)
  assert.match(options,/<option value="enx-dj" selected>[^<]+Disponibile/)
  assert.match(options,/<option value="enx-lan" disabled>[^<]+192\.168\.10\.2\/24/)
})

test('La selezione automatica si limita a una sola porta USB Pioneer idonea',()=>{
  const link={interface:'auto-xdj'}
  const xdj={usb:true,kind:'ethernet',eligible:true,mac:'c8:3d:fc:00:00:01',name:'eth1'}
  assert.equal(djLinkAdapter(link,[xdj]),xdj)
  assert.equal(djLinkAdapter(link,[{...xdj,eligible:false}]),undefined)
  assert.equal(djLinkAdapter(link,[xdj,{...xdj,name:'eth2'}]),undefined)
  assert.equal(djLinkAdapter(link,[{...xdj,mac:'aa:bb:cc:00:00:01'}]),undefined)
})
