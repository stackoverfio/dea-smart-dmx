import test from 'node:test'
import assert from 'node:assert/strict'
import { cpuUsage, interfaceRole } from '../server/host-monitor.mjs'
import { djLinkInterfaceOptions } from '../public/djlink-settings.mjs'

test('La telemetria CPU misura la percentuale occupata tra due rilevazioni',()=>{
  assert.equal(cpuUsage({idle:100,total:200},{idle:170,total:300}),30)
  assert.equal(cpuUsage({idle:100,total:200},{idle:100,total:200}),null)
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
