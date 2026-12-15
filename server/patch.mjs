import { calibration, firstFreeAddress, integer, requireThat, uid, universeSlots, zone } from './model.mjs'

export function planPatch(project,profiles,universe,items) {
  requireThat(integer(universe,0,32767),'Universo DMX non valido')
  requireThat(Array.isArray(items) && items.length>0 && items.length<=256,'Aggiungi almeno un modello alla coda del Patch')
  const slots=universeSlots(project,profiles,universe,undefined)
  const names=new Set(project.patch.map(f=>f.name.toLowerCase()))
  const counters=new Map()
  const plan=[]
  for(const item of items){
    const model=profiles.find(p=>p.id===item?.profile)
    requireThat(model,'Profilo fixture assente dalla libreria')
    const mode=model.modes.find(m=>m.id===item.mode)
    requireThat(mode,'Scegli una modalità DMX per '+model.model)
    requireThat(integer(item.count,1,256),'Quantità non valida per '+model.model)
    requireThat(project.patch.length+plan.length+item.count<=256,'Limite di 256 apparecchi per show')
    const modelName=model.model.slice(0,89)
    const key=modelName.toLowerCase()
    let n=counters.get(key)??1
    for(let i=0;i<item.count;i++){
      const address=firstFreeAddress(slots,mode.footprint)
      requireThat(address!==null,'Universo '+universe+': manca un blocco di '+mode.footprint+' canali contigui per '+model.model+'. Nessun faro aggiunto.')
      while(names.has((modelName+' '+n).toLowerCase()))n++
      const name=modelName+' '+n++
      names.add(name.toLowerCase())
      slots.fill(1,address-1,address-1+mode.footprint)
      plan.push({name,profile:model.id,mode:mode.id,modeName:mode.name,universe,address,footprint:mode.footprint})
    }
    counters.set(key,n)
  }
  return plan
}
export function fixturesFromPlan(project,plan) {
  return plan.map(({name,profile,mode,universe,address},offset)=>{
    const i=project.patch.length+offset
    const cal=calibration()
    cal.zones=Object.fromEntries(project.zones.map(k=>[k,Object.hasOwn(cal.zones,k)?cal.zones[k]:zone()]))
    return {id:uid(),name,profile,mode,universe,address,calibration:cal,angle:0,
      x:.11+.111*(i%8),y:.11+.111*(Math.floor(i/8)%8)}
  })
}
