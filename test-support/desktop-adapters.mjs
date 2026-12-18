// Isolate the simulated LAN on a second loopback address. No physical NIC is used.
import os from 'node:os'
import { syncBuiltinESMExports } from 'node:module'
os.networkInterfaces=()=>({'Ethernet USB':[{address:'127.0.0.2',family:'IPv4',internal:false,
  netmask:'255.255.255.0',mac:'02:00:00:00:00:42'}]})
syncBuiltinESMExports()
const localFetch=globalThis.fetch
globalThis.fetch=(url,options)=>String(url).startsWith('https://api.github.com/')?
  Promise.resolve(Response.json([])):localFetch(url,options)
