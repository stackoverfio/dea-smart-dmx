import { padBanks } from '../public/pad-banks.mjs'
import { emptyProject, layer, number, requireThat, uid, validateProject } from './model.mjs'
import { fixturesFromPlan, planPatch } from './patch.mjs'
import { updatePatchDefaults } from './patch-defaults.mjs'

const validActions=['new','save','copy','load']
export const capturesLive = action => action==='save'||action==='copy'
function newShowName(config,value) {
  const name=typeof value==='string'?value.trim():''
  requireThat(name.length>0&&name.length<=96,'Inserisci un nome per lo show')
  requireThat(!Object.values(config.projects).some(p=>p.name.toLowerCase()===name.toLowerCase()),'Esiste già uno show con questo nome')
  requireThat(Object.keys(config.projects).length<32,'Massimo 32 show')
  return name
}

// Le porte appartengono alla postazione. Nuovi show con deck automatico e riserva manuale.
function newProject(name,current){
  const project=emptyProject(name)
  const link=current.djLink
  if(link?.interface||link?.interfaceMac){
    project.djLink.interface=link.interface
    if(link.interfaceMac)Object.assign(project.djLink,{interfaceMac:link.interfaceMac})
  }
  if(link?.midiInput)project.djLink.midiInput=link.midiInput
  if(current.music.source==='manual')project.music.bpm=current.music.bpm
  return project
}

export function guidedPatch(config,items,calibrations={},allowEmpty=false) {
  const project=newProject('Patch guidato',config.projects[config.active])
  project.settings=structuredClone(config.projects[config.active].settings)
  requireThat(Array.isArray(items)&&(allowEmpty||items.length>0)&&items.length<=256,'Aggiungi almeno una fixture')
  requireThat(calibrations&&typeof calibrations==='object'&&!Array.isArray(calibrations),'Calibrazioni del wizard non valide')
  for(const item of items){
    const plan=planPatch(project,config.fixtures,item?.universe,[item])
    project.patch.push(...fixturesFromPlan(project,plan))
  }
  const columns=Math.min(12,Math.ceil(Math.sqrt(project.patch.length*1.6)))
  const rows=Math.ceil(project.patch.length/columns)
  project.patch.forEach((f,i)=>{
    f.id='fixture-'+(i+1)
    f.x=(i%columns+.5)/columns
    f.y=(Math.floor(i/columns)+.5)/rows
    if(Object.hasOwn(calibrations,f.id))f.calibration=calibrations[f.id]
  })
  validateProject(project,config.fixtures)
  return project
}

// Solo per gli show nuovi del wizard: preset di movimento per le teste mobili, salvati come preset normali
// (non automatici) così restano anche quando il patch cambia. Gli show esistenti non vengono toccati.
const movementPresets=[['center','Centro','Static'],['circle','Cerchio','Circle'],['sweep-x','Sweep X','Horizontal Sweep'],['sweep-y','Sweep Y','Vertical Sweep']]
function addMovementPresets(project){
  const group=project.groups.find(g=>g.automatic==='moving')
  if(!group)return
  for(const [key,label,fx] of movementPresets){
    const value=layer()
    value.move.zone=project.zones[0]
    Object.assign(value.move,{fx,offsetX:0,offsetY:0})
    project.presets.push({id:group.id+'-move-'+key,name:group.name+' · '+label,group:group.id,keys:['move'],fade:0,layer:value})
  }
}

export function makeGuidedShow(config,input,now=new Date()) {
  const name=newShowName(config,input.name)
  const project=guidedPatch(config,input.items,input.calibrations)
  project.name=name
  const id=uid()
  const next={...config,active:id,projects:{[id]:project}}
  updatePatchDefaults(next)
  addMovementPresets(project)
  if(input.preview===true){
    return {patch:project.patch,groups:project.groups,
      presets:project.presets.map(({id,name,group,layer})=>({id,name,group,fx:layer.dim.fx}))}
  }
  const positions=input.positions??[]
  requireThat(Array.isArray(positions)&&positions.length<=project.patch.length&&
    new Set(positions.map(v=>v?.id)).size===positions.length,'Disposizione Stage non valida')
  for(const position of positions){
    const fixture=project.patch.find(f=>f.id===position?.id)
    requireThat(fixture&&number(position.x,0,1)&&number(position.y,0,1),'Disposizione Stage non valida')
    fixture.x=position.x
    fixture.y=position.y
  }
  const pads=input.pads??[]
  requireThat(Array.isArray(pads)&&pads.length<=project.presets.length&&new Set(pads).size===pads.length,'Preset dei pad non validi')
  const slots=padBanks.flat()
  requireThat(pads.length<=slots.length,'Troppi pad per i banchi Live')
  project.livePads=pads.map((id,index)=>{
    const preset=project.presets.find(pr=>pr.id===id)
    requireThat(preset,'Preset del pad non disponibile')
    return {slot:slots[index],name:preset.name,timing:0,mode:'toggle',entries:[{preset:id,group:preset.group,keys:preset.keys}]}
  })
  project.savedAt=now.toISOString()
  return {...next,projects:{...structuredClone(config.projects),[id]:project}}
}

export function applyShowAction(config,action,input,liveSnapshot,now=new Date()) {
  requireThat(validActions.includes(action),'Azione show sconosciuta')
  const next=structuredClone(config)
  if(action==='load'){
    requireThat(Object.hasOwn(next.projects,input.id),'Show inesistente')
    next.active=input.id
    return next
  }

  const current=next.projects[next.active]
  const savedAt=now.toISOString()
  const name=action==='save'?current.name:newShowName(next,input.name)
  if(capturesLive(action)){
    requireThat(liveSnapshot?.projectId===next.active,'Lo show attivo è cambiato. Riprova.')
  }

  switch(action){
    case 'new':
      next.projects[uid()]=newProject(name,current)
      break
    case 'copy':
      next.projects[uid()]={...structuredClone(current),name,savedAt,showState:liveSnapshot.showState}
      break
    case 'save':
      next.projects[next.active]={...current,savedAt,showState:liveSnapshot.showState}
      break
  }
  return next
}
