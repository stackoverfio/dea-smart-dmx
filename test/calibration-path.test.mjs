import assert from 'node:assert/strict'
import test from 'node:test'
import { calibrationLoopDuration, calibrationPathPoint, setHandle, toggleCalibrationSelection } from '../public/calibration.mjs'

const zone={xmin:.125,xmax:.875,ymin:.25,ymax:.75,x:.25,y:.375}
const point=(shape,phase)=>calibrationPathPoint(zone,shape,phase).map(v=>Math.round(v*100000)/100000)

test('Calibration circle reaches the four zone edges and loops even with an offset saved centre',()=>{
  assert.deepEqual([0,.25,.5,.75,1,1.25].map(phase=>point('circle',phase)),[
    [.875,.5],[.5,.75],[.125,.5],[.5,.25],[.875,.5],[.5,.75]
  ])
})

test('Calibration square reaches all four corners and slows down for wider zones or lower speed limits',()=>{
  assert.deepEqual([0,.3,.5,.8,1,1.3].map(phase=>point('square',phase)),[
    [.125,.25],[.875,.25],[.875,.75],[.125,.75],[.125,.25],[.875,.25]
  ])
  for(const phase of [.2,.4,.7,.9]){
    const [x,y]=point('square',phase)
    assert.ok(x===zone.xmin||x===zone.xmax||y===zone.ymin||y===zone.ymax)
  }
  assert.ok(calibrationLoopDuration(zone,'square',.12)>calibrationLoopDuration(zone,'square',.24))
  assert.ok(calibrationLoopDuration(zone,'square',.24)>calibrationLoopDuration({...zone,xmax:.5,ymax:.5},'square',.24))
})

test('Touch limits contain every creative zone and creative handles leave the limits in place',()=>{
  const c={tool:'limits',zone:'main',draft:{limits:{xmin:0,xmax:1,ymin:0,ymax:1},zones:{
    main:{...zone},second:{...zone,x:.7,y:.7}
  }}}
  setHandle(c,'nw',.4,.35)
  assert.deepEqual(c.draft.limits,{xmin:.4,xmax:1,ymin:.35,ymax:1})
  assert.deepEqual(c.draft.zones.main,{...zone,xmin:.4,ymin:.35,x:(.4+.875)/2,y:(.35+.75)/2})
  assert.equal(c.draft.zones.second.xmin,.4)
  c.tool='zone'
  setHandle(c,'se',1.2,.65)
  assert.deepEqual(c.draft.limits,{xmin:.4,xmax:1,ymin:.35,ymax:1})
  assert.equal(c.draft.zones.main.xmax,1)
  assert.equal(c.draft.zones.main.ymax,.65)
  assert.equal(c.draft.zones.main.x,(.4+1)/2)
  assert.equal(c.draft.zones.main.y,(.35+.65)/2)
  assert.equal(c.draft.zones.second.xmax,zone.xmax)
})

test('Linked center follows a resize and drags the area without changing its size',()=>{
  const c={tool:'zone',zone:'main',draft:{limits:{xmin:0,xmax:1,ymin:0,ymax:1},zones:{main:{...zone}}}}
  setHandle(c,'w',.625,.5)
  const z=c.draft.zones.main
  assert.equal(z.x,.75)
  assert.equal(z.y,.5)
  setHandle(c,'center',1,0)
  assert.deepEqual(z,{xmin:.75,xmax:1,ymin:0,ymax:.5,x:.875,y:.25})
  z.manualCenter=true
  setHandle(c,'center',.8,.4)
  assert.deepEqual(z,{xmin:.75,xmax:1,ymin:0,ymax:.5,x:.8,y:.4,manualCenter:true})
  setHandle(c,'e',.9,.4)
  assert.equal(z.x,.8)
  assert.equal(z.xmax,.9)
})

test('A symmetrical drag keeps the same origin when it reaches an absolute limit',()=>{
  const c={tool:'zone',zone:'main',symmetric:true,draft:{limits:{xmin:.375,xmax:1,ymin:0,ymax:1},zones:{
    main:{xmin:.375,xmax:.625,ymin:.25,ymax:.75,x:.5,y:.5}
  }}}
  setHandle(c,'e',.95,.5,[.5,.5])
  assert.equal(c.draft.zones.main.xmax,.625)
  setHandle(c,'e',.5625,.5,[.5,.5])
  assert.equal(c.draft.zones.main.xmin,.4375)
  assert.equal(c.draft.zones.main.x,.5)
})

test('A group tap completes a partial selection and then removes only that group',()=>{
  const group=['head-1','head-2']
  const selected=toggleCalibrationSelection(['head-3','head-1'],group)
  assert.deepEqual(selected,['head-3','head-1','head-2'])
  assert.deepEqual(toggleCalibrationSelection(selected,group),['head-3'])
  assert.deepEqual(toggleCalibrationSelection(['head-3'],['head-3']),[])
})
