import { ask } from './dialog.mjs'
// Pagina Calibrazione: fari coinvolti, anteprima sul faro, loop di prova, salvataggio di zone e limiti.
// Spostata da app.mjs senza cambi di comportamento: le dipendenze arrivano dal contesto dell'app.
import { $, getMode } from './ui.mjs'
import { getGroupColorDraft } from './live.mjs'
import { calibrationFixtures, calibrationGroups, calibrationLoopDuration, calibrationPathPoint, changeZone, corners, drawCalibration,
  moveCalibrationCenter, moving, normalize, remember, startCalibration, toggleCalibrationSelection, zoneCenter } from './calibration.mjs'
import { transferGroupZone } from './group-zone.mjs'

/** @param {any} ctx */
export function calibrationActions(ctx) {
  const {cfgUpdate,clearDraft,clone,command,commandContext,draft,p,render,s,show}=ctx
  // Stato dell'anteprima e del rilascio, usato solo dalla calibrazione.
  let previewTimer, lastPreview=0
  let calibrationRelease=Promise.resolve()
  async function ensureCleanCal(next){
    if(s.cal?.dirty&&!await ask('Le modifiche della calibrazione non salvate andranno perse.',{title:'Cambiare faro?',confirm:'Cambia senza salvare',danger:true}))return
    releaseCalibration()
    clearDraft()
    startCalibration(s,next);render()
  }
  async function toggleCalTargets(ids){
    if(!ids.length)return
    const next=toggleCalibrationSelection(calibrationFixtures(s).map(f=>f.id),ids)
    if(s.cal&&!next.includes(s.cal.id)){
      if(s.cal.dirty&&!await ask('Le modifiche della calibrazione non salvate andranno perse.',{title:'Togliere il faro guida?',confirm:'Togli senza salvare',danger:true}))return
      releaseCalibration()
      clearDraft()
      s.calIds=next
      startCalibration(s)
    }else s.calIds=next
    render()
  }
  function preview(f,pos,identify,force=false) {
    if(!s.client)return
    const now=performance.now()
    if(!force && now-lastPreview<65)return
    lastPreview=now
    return command({type:'preview',fixture:f,x:pos[0],y:pos[1],identify}).catch(err=>{if(force)show(err.message,true)})
  }
  function stopPreview(){
    // Spegnere l'anteprima è sempre sicuro: va inviato alla vista che ha il controllo, anche uscendo dall'altra.
    if(s.client)command({type:'preview',value:false},{...commandContext(),view:s.desk.view}).catch(()=>{})
  }
  function stopCalibrationLoop(){
    clearInterval(previewTimer);previewTimer=null
    if(s.cal)s.cal.loopRunning=false
  }
  function calibrationPoint(position,force=false) {
    const c=s.cal, now=performance.now()
    if(!c||!s.client||document.hidden||(!force&&now-lastPreview<65))return
    lastPreview=now
    if(!s.calControl){
      const current={id:c.id,client:s.client,ready:false,request:null,point:null,timer:null}
      s.calControl=current
      current.timer=setInterval(()=>sendCalibration(current),650)
    }
    s.calControl.point={x:position[0],y:position[1],identify:c.identify}
    sendCalibration(s.calControl)
  }
  function sendCalibration(current){
    if(s.calControl!==current||current.request)return
    const point=current.point
    current.point=null
    const action=!current.ready?'start':point?'move':'renew'
    current.request=calibrationRelease.then(async()=>{
      if(s.calControl!==current)return
      await command({type:'calibration',action,fixture:current.id,...point})
      current.ready=true
    }).catch(err=>{
      if(s.calControl===current){releaseCalibration();show(err.message,true)}
    }).finally(()=>{
      current.request=null
      if(s.calControl!==current)return
      drawCalibration(s)
      if(current.point)sendCalibration(current)
    })
  }
  function releaseCalibration(){
    stopCalibrationLoop()
    const current=s.calControl
    if(!current)return
    s.calControl=null
    clearInterval(current.timer)
    if(s.cal?.id===current.id)s.cal.pointer=null
    calibrationRelease=(current.request??calibrationRelease).then(async()=>{
      if(current.client===s.client)await command({type:'calibration',action:'release',fixture:current.id})
    }).catch(()=>{})
    drawCalibration(s)
  }
  function testPath(){
    const c=s.cal
    if(!c||!s.online||document.hidden)return
    stopCalibrationLoop()
    c.loopRunning=true
    let phase=0, previous=performance.now()
    const advance=()=>{
      if(s.cal!==c||!s.online||s.page!=='calibration'||document.hidden){
        stopCalibrationLoop()
        return
      }
      const now=performance.now(), zone=c.draft.zones[c.zone]
      const period=calibrationLoopDuration(zone,c.shape,c.draft.maxSpeed)
      phase=(phase+Math.min(now-previous,250)/period)%1
      previous=now
      c.pointer=calibrationPathPoint(zone,c.shape,phase)
      drawCalibration(s)
      calibrationPoint(c.pointer,true)
    }
    advance()
    if(c.loopRunning)previewTimer=setInterval(advance,85)
  }
  const actions={
    'cal-add-fixture':id=>toggleCalTargets([id]),
    'cal-add-all':()=>toggleCalTargets(moving(s).map(f=>f.id)),
    'cal-add-group':id=>toggleCalTargets(calibrationGroups(s).find(g=>g.id===id)?.heads.map(f=>f.id)??[]),
    'cal-tool':tool=>{
      if(tool==='limits'&&s.status?.net.mode==='live')return
      s.cal.tool=tool
      drawCalibration(s)
    },
    'group-color-run':async part=>{
      const value=getGroupColorDraft(s,part)
      await command({type:'groupColor',part,value:{...value,enabled:true}})
      ;(s.groupColorDraft??={})[part]=value
      show(part==='dim'?'Combo dimmer attiva':'Combo colore attiva')
    },
    'group-color-stop':async part=>{
      await command({type:'groupColor',part,value:null})
      show(part==='dim'?'Combo dimmer fermata':'Combo colore fermata')
    },
    'cal-full':async()=>{
      const xy=$('.xy-panel')
      if(document.fullscreenElement){await document.exitFullscreen();return}
      if(xy.requestFullscreen){await xy.requestFullscreen().catch(()=>xy.classList.toggle('full'))}
      else xy.classList.toggle('full')
    },
    'cal-save':async()=>{
      const c=s.cal, selected=new Set(calibrationFixtures(s).map(f=>f.id))
      if(c.saving)return
      normalize(c)
      const calibration=clone(c.draft), zone=c.zone
      c.saving=true
      drawCalibration(s)
      try {
        await cfgUpdate(selected.size>1?'Zona salvata per '+selected.size+' fari':'Calibrazione salvata',(_,project)=>{
          for(const f of project.patch){
            if(f.id===c.id)f.calibration=calibration
            else if(selected.has(f.id))f.calibration.zones[zone]=transferGroupZone(calibration,f.calibration,zone)
          }
        })
        if(JSON.stringify(c.draft)===JSON.stringify(calibration))c.dirty=false
        else if(s.cal===c)draft()
      } finally {
        c.saving=false
        drawCalibration(s)
      }
    },
    'cal-center':()=>{
      const c=s.cal, pos=c.pointer??s.status?.fixture.find(f=>f.id===c.id)?.position
      if(!pos)return
      remember(c);draft()
      moveCalibrationCenter(c,...pos)
      normalize(c);render()
    },
    'cal-toggle':()=>{
      if(s.calControl){releaseCalibration();return}
      const c=s.cal,z=c.draft.zones[c.zone]
      calibrationPoint(s.status?.fixture.find(f=>f.id===c.id)?.position??zoneCenter(z),true)
    },
    'cal-test':testPath,
    'cal-stop':()=>{
      stopCalibrationLoop()
      const position=s.status?.fixture.find(f=>f.id===s.cal?.id)?.position
      if(position&&s.calControl){s.cal.pointer=position;calibrationPoint(position,true)}
      drawCalibration(s)
    },
    'cal-corner':h=>{
      stopCalibrationLoop()
      const c=s.cal
      c.pointer=corners(c.draft.zones[c.zone],h)
      calibrationPoint(c.pointer,true)
    },
    'cal-undo':()=>{const c=s.cal;if(!c.undo.length)return;c.redo.push(clone(c.draft));c.draft=c.undo.pop();changeZone(c,c.zone);render()},
    'cal-redo':()=>{const c=s.cal;if(!c.redo.length)return;c.undo.push(clone(c.draft));c.draft=c.redo.pop();changeZone(c,c.zone);render()},
    'cal-copy':()=>{s.calClipboard=clone(s.cal.draft);show('Calibrazione copiata');render()},
    'cal-paste':()=>{
      const fixture=id=>p().patch.find(f=>f.id===id)
      const c=s.cal,mode=getMode(s,fixture(c.id))
      if(!mode.channels.some(v=>v.kind==='pan'||v.kind==='tilt'))throw new Error('Faro senza movimento')
      remember(c);draft()
      const l=c.draft.limits
      c.draft={...clone(s.calClipboard),limits:l};changeZone(c,c.zone);normalize(c);render()
    },
    'zone-add':()=>{const name=$('#new-zone').value.trim();return cfgUpdate('Zona creata',(_,p)=>{
      if(!name||p.zones.includes(name))throw new Error('Usa un nuovo nome di zona')
      p.zones.push(name)
    }).then(()=>{changeZone(s.cal,name);render()})},
  }
  return {actions,ensureCleanCal,toggleCalTargets,preview,stopPreview,stopCalibrationLoop,calibrationPoint,sendCalibration,releaseCalibration,testPath}
}
