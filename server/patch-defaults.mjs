import { isOptical, layer, lookup } from './model.mjs'

const groupNames={moving:'Teste mobili',fixed:'Fari fissi'}
const dimmerPresets=[
  {key:'on',label:'On',settings:{fx:'Solid',min:1,max:1,sync:false,distribution:'Sync'}},
  {key:'strobe',label:'Strobo',settings:{fx:'Strobe',sync:true,speed:4,division:1,fade:.3,distribution:'Sync',spread:0}},
  {key:'wave',label:'Gioco dimmer',settings:{fx:'Pulse',sync:true,fade:1,distribution:'Left to Right'}}
]

function availableId(items,base,preferred=base){
  const taken=new Set(items.map(item=>item.id))
  if(!taken.has(preferred))return preferred
  let id=base
  for(let n=2;taken.has(id);n++)id=base+'-'+n
  return id
}

export function updatePatchDefaults(config,previous=config) {
  for(const [projectId,project] of Object.entries(config.projects)){
    const saved=previous.projects[projectId]??project
    const previousGroups=saved.groups.filter(group=>group.automatic)
    const previousPresets=saved.presets.filter(preset=>preset.automatic)
    const groups=project.groups.filter(group=>!group.automatic&&!previousGroups.some(item=>item.id===group.id))
    const presets=project.presets.filter(preset=>!preset.automatic&&!previousPresets.some(item=>item.id===preset.id))
    const generated=[]
    const members={moving:[],fixed:[]}
    for(const fixture of project.patch){
      const channels=lookup(config.fixtures,fixture).channels
      if(!channels.some(isOptical))continue
      const type=channels.some(c=>c.kind==='pan'||c.kind==='tilt')?'moving':'fixed'
      members[type].push(fixture.id)
    }

    for(const [type,name] of Object.entries(groupNames)){
      if(!members[type].length)continue
      const base='auto-'+type
      const previousGroup=previousGroups.find(group=>group.automatic===type)
      const group=availableId(groups,base,previousGroup?.id)
      groups.push({id:group,name,members:members[type],automatic:type})
      for(const {key,label,settings} of dimmerPresets){
        const previous=previousPresets.find(preset=>preset.group===group&&preset.layer.dim.fx===settings.fx)
        const id=availableId([...presets,...generated],base+'-'+key,previous?.id)
        const value=layer()
        value.move.zone=project.zones[0]
        Object.assign(value.dim,settings)
        generated.push({id,name:name+' · '+label,group,automatic:true,keys:['dim'],fade:0,layer:value})
      }
    }
    project.groups=groups
    project.presets=[...generated,...presets]
  }
}
