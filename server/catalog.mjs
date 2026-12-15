import { readFileSync } from 'node:fs'
import { validateProfile } from './model.mjs'

const catalog=new Map(['beamz-mhl74','beamz-bt410-par','amazon-moving-head','mac-mah-flat-par-7x12w','smoke-machine'].map(file=>{
  const profile=JSON.parse(readFileSync(new URL('./catalog/'+file+'.json',import.meta.url),'utf8'))
  validateProfile(profile)
  return [profile.id,profile]
}))
const retiredDemoIds=new Set(['beam-a','beam-b','spot','wash-a','wash-b'])

/**
 * @param {{fixtures: Array<{id: string, demo: boolean, manufacturer: string, model: string,
 *   category: string, modes: Array<{id: string, name: string}>}>, projects: Record<string, {
 *   patch: Array<{id: string, profile: string}>, groups: Array<{members: string[]}>,
 *   layouts: Array<{positions: Array<{id: string}>}>
 * }>}} config
 */
export function updateLegacyCatalog(config) {
  const smoke=config.fixtures.find(f=>f.id==='smoke'&&f.demo&&f.manufacturer==='Demo'&&f.model==='Smoke')
  if(smoke){
    smoke.manufacturer='Generico'
    smoke.model='Macchina del fumo'
    smoke.category='Fumo'
    for(const mode of smoke.modes)if(mode.id==='standard'&&mode.name==='Demo')mode.name='1CH'
  }
  const removed=new Set(config.fixtures.filter(f=>f.demo&&f.manufacturer==='Demo'&&retiredDemoIds.has(f.id)).map(f=>f.id))
  if(!removed.size)return Boolean(smoke)
  config.fixtures=config.fixtures.filter(f=>!removed.has(f.id))
  for(const project of Object.values(config.projects)){
    const retired=new Set(project.patch.filter(f=>removed.has(f.profile)).map(f=>f.id))
    project.patch=project.patch.filter(f=>!retired.has(f.id))
    for(const group of project.groups)group.members=group.members.filter(id=>!retired.has(id))
    for(const layout of project.layouts)layout.positions=layout.positions.filter(f=>!retired.has(f.id))
  }
  return true
}

/** @param {{fixtures: Array<{id: string}>}} config
 * @param {Iterable<string>} [ids] */
export function addBuiltInProfiles(config,ids=catalog.keys()) {
  const existing=new Set(config.fixtures.map(profile=>profile.id))
  let added=false
  for(const id of ids){
    const profile=catalog.get(id)
    if(!profile||existing.has(id)||config.fixtures.length>=300)continue
    config.fixtures.push(structuredClone(profile))
    existing.add(id)
    added=true
  }
  return added
}
