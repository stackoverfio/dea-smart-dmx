import { renderFixture } from './fixture.mjs'
import { clamp, isOptical, lookup, number, requireThat } from './model.mjs'
import { slew } from './movement.mjs'

export class WizardTest {
  positions=new Map()
  project=null
  fixtures=[]
  lease=0
  last=0
  constructor(client){
    this.client=client
  }
  update(project,profiles,point,now) {
    const fixtures=project.patch.map(f=>({...f,channels:lookup(profiles,f).channels}))
    requireThat(fixtures.every(f=>!profiles.find(p=>p.id===f.profile).demo||f.channels.every(c=>!isOptical(c))),
      'La prova Art-Net richiede profili luce reali')
    if(point!==null&&point!==undefined){
      const valid=/** @param {any} p */p=>fixtures.some(f=>f.id===p?.id&&f.channels.some(c=>c.kind==='pan'||c.kind==='tilt'))&&
        number(p.x,0,1)&&number(p.y,0,1)
      requireThat(valid(point)&&(point.group===undefined||Array.isArray(point.group)&&point.group.length<=512&&point.group.every(valid)),
        'Posizione di prova non valida')
    }
    this.project=project
    this.fixtures=fixtures
    this.point=point
    this.lease=now+3000
    for(const id of this.positions.keys())if(!fixtures.some(f=>f.id===id))this.positions.delete(id)
  }
  render(now,blackout=false) {
    const dt=clamp((now-this.last)/1000,0,.075)
    this.last=now
    const frames=new Map(), positions={}
    for(const f of this.fixtures){
      if(!frames.has(f.universe))frames.set(f.universe,new Uint8Array(512))
      const {limits:l,zones,maxSpeed,smoothing}=f.calibration
      const z=zones.Dancefloor
      const center=z?[z.x,z.y]:[(l.xmin+l.xmax)/2,(l.ymin+l.ymax)/2]
      const current=this.positions.get(f.id)
      const start=current?.address===f.address&&current.universe===f.universe&&current.mode===f.mode&&current.profile===f.profile?
        current.position:center
      const point=this.point?.id===f.id?this.point:this.point?.group?.find(/** @param {any} p */p=>p.id===f.id)
      const target=point?[point.x,point.y]:center
      const position=slew(start,target,l,dt,Math.min(.24,maxSpeed),smoothing)
      positions[f.id]=position
      this.positions.set(f.id,{address:f.address,universe:f.universe,mode:f.mode,profile:f.profile,position})
      const hasWhite=f.channels.some(c=>c.kind==='white'), dark=blackout||!f.channels.some(isOptical)
      renderFixture(frames.get(f.universe),f,f.channels,{
        position,rgb:[1,1,1],components:hasWhite?[0,0,0,1,0,0]:[1,1,1,0,0,0],
        intensity:dark?0:.5,master:1,smoke:false,strobe:0,optics:{},blackout:dark
      })
    }
    return {frames,positions}
  }
}
