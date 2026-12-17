import { networkInterfaces } from 'node:os'
import { isIPv4 } from 'node:net'

const number=ip=>ip.split('.').reduce((n,x)=>n*256+Number(x),0)
const dotted=n=>[24,16,8,0].map(shift=>(n>>>shift)&255).join('.')

export function adapters(interfaces=networkInterfaces()){
  const rows=[]
  for(const [name,entries] of Object.entries(interfaces)){
    for(const entry of entries??[]){
      const {family,address,mac,netmask,internal}=entry
      if(internal||family!=='IPv4'||!isIPv4(netmask)||!isIPv4(address))continue
      const mask=number(netmask)
      const network=(number(address)&mask)>>>0
      const broadcast=dotted(network|~mask)
      const id=mac&&mac!=='00:00:00:00:00:00'?mac.toLowerCase()+'@'+address:''
      rows.push({id,name,mac,address,netmask,broadcast,network})
    }
  }
  return rows
}

export function selected(rows,id){
  const found=rows.filter(row=>row.id===id)
  const card=found[0]
  if(!id||found.length!==1||rows.filter(row=>row.address===card.address).length!==1)
    throw new Error('Scheda assente, indirizzo cambiato o identità ambigua. Seleziona di nuovo la scheda.')
  return card
}

export function artRoute(rows,id,target){
  const card=selected(rows,id)
  const mask=number(card.netmask)
  if(!mask||card.broadcast==='255.255.255.255'||((~mask)>>>0)<3)
    throw new Error('Maschera non adatta ad Art-Net')
  const contains=(row,ip)=>((number(ip)&number(row.netmask))>>>0)===row.network
  if(rows.some(row=>row!==card&&(contains(row,card.address)||contains(card,row.address))))
    throw new Error('Sottoreti sovrapposte. Separa le reti prima di usare Art-Net.')
  if(target!==undefined&&(!isIPv4(target)||!contains(card,target)||number(target)===card.network||
    target===card.broadcast||target===card.address||Number(target.split('.')[0])>=224||target.startsWith('127.')))
    throw new Error('Il nodo deve essere un indirizzo unicast nella sottorete selezionata.')
  return card
}

export function verifyRoute(route,rows,settings){
  if(!route)throw new Error('Desktop in sola simulazione. Autorizza la scheda dal Manager.')
  const card=artRoute(rows,route.id,settings.ip)
  if(card.netmask!==route.netmask||route.target!==settings.ip||settings.broadcast)
    throw new Error('Nodo o rete cambiati. Conferma di nuovo la destinazione unicast.')
  return card
}
