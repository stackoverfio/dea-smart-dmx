import { calibration, emptyProject } from '../server/model.mjs'

const channel = (kind, index) => ({ kind, name:kind, index:index+1, min:kind==='smoke'?1:0, max:255, initial:0, ranges:kind==='shutter'?[{min:0,max:15,name:'Closed',role:'closed'},{min:16,max:255,name:'Open',role:'open'}]:[] })
/** @type {Array<[string, string, string, number, string[]]>} */
const demoProfiles = [
  ['beam-a','Beam A','Beam',4,['pan','panFine','tilt','tiltFine','dimmer','red','green','blue','gobo','prism']],
  ['beam-b','Beam B','Beam',2,['dimmer','red','green','blue','pan','tilt','shutter','gobo']],
  ['spot','Spot','Spot',2,['pan','tilt','panFine','tiltFine','dimmer','red','green','blue','zoom','focus','frost']],
  ['wash-a','Wash A','Wash',4,['dimmer','red','green','blue','white','uv','amber']],
  ['wash-b','Wash B','Wash',2,['red','green','blue','white','amber','uv']],
  ['smoke','Smoke','Smoke',1,['smoke']]
]
export function demo() {
  const fixtures = [], patch = []
  let address = 1
  for (const [id, model, category, count, channels] of demoProfiles) {
    fixtures.push({version:1,id,manufacturer:'Demo',model,category,demo:true,
      modes:[{id:'standard',name:'Demo',footprint:channels.length,channels:channels.map(channel)}]})
    for (let i=0;i<count;i++) {
      const index = patch.length
      const x = .1 + ((index%4)/3)*.8
      const y = .12 + Math.floor(index/4)*.24
      patch.push({id:id+'-'+(i+1),name:model+' '+(i+1),profile:id,mode:'standard',universe:0,address,
        x,y,angle:0,calibration:calibration()})
      address += channels.length
    }
  }
  const group = (id,name,condition) => ({id,name,members:patch.filter(condition).map(f=>f.id)})
  const groups = [
    group('beam','Beam',f=>f.profile.startsWith('beam')),
    group('spot','Spot',f=>f.profile==='spot'),
    group('wash','Wash',f=>f.profile.startsWith('wash')),
    group('moving','Teste mobili',(f,i)=>i<8),
    group('left','Sinistra',f=>f.x<.5),group('right','Destra',f=>f.x>.5)
  ]
  const project = {...emptyProject('Impianto demo'),patch,groups}
  project.base.move.fx='Circle'
  return {version:1,active:'demo',fixtures,projects:{demo:project}}
}
