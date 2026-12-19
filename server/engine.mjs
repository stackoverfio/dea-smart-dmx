import { clamp, isGenericSmoke, isOptical, lookup, requireThat, number, integer, validateLayer, validateSmart, validateShowState, upgradeLegacy, SMOKE_UNLIMITED_MAX } from './model.mjs'
import { BeatClock, colorAt, colorHex, dimmerAt, procedural, blend, strobeRate } from './effects.mjs'
import { effectPosition, isSpatialOrder, rankFixtures, slew, ease } from './movement.mjs'
import { renderFixture } from './fixture.mjs'
import { canColor, mergeCombo, groupColorPair, groupDimPair, validateGroupColor } from './group-color.mjs'

const opticsKeys=['move','color','dim','optics']
const dedicatedColors={
  white:{name:'Bianco LED',rgb:[1,1,1],components:[0,0,0,1,0,0]},
  amber:{name:'Ambra LED',rgb:[1,.62,.12],components:[0,0,0,0,1,0]},
  uv:{name:'UV',rgb:[.55,.18,1],components:[0,0,0,0,0,1]}
}
const interpolate = (a,b,t) => b.map((v,i)=>a[i]+(v-a[i])*t)
export const SHOW_FADE_MS=2000
export class Engine {
  constructor(config, now) {
    this.projectId=config.active
    this.blackout=true
    this.master=1
    this.live=false
    this.clock=new BeatClock(now,config.projects[config.active].music.bpm,config.projects[config.active].music.source)
    this.last=now
    this.musicSimulationAt=now
    this.musicSimulationStep=0
    this.overrides=new Map()
    this.levels=new Map()
    this.positions=new Map()
    this.previous=new Map()
    this.phases=new Map()
    this.raw=new Map()
    this.cooldown=0
    this.revision=0
    this.pendingPad=null
    this.activePads=new Map()
    this.configure(config,now)
  }
  configure(config,now,restore=false) {
    const changed=this.projectId!==config.active
    const old=this.project, previousProfiles=this.config?.fixtures
    this.projectId=config.active
    this.project=config.projects[config.active]
    this.config=config
    if(this.pendingPad){
      const {pad,entries}=this.pendingPad
      const next=this.project.livePads?.find(item=>item.slot===pad.slot)
      if(changed||restore||JSON.stringify(pad)!==JSON.stringify(next)||entries.some(({group,preset})=>
        (group!=='all'&&!this.project.groups.some(item=>item.id===group))||
        JSON.stringify(preset)!==JSON.stringify(this.project.presets.find(item=>item.id===preset.id))))this.pendingPad=null
    }
    if(old)for(const [slot,active] of this.activePads){
      const pad=this.project.livePads?.find(pad=>pad.slot===slot)
      if(!pad||(pad.mode??'toggle')!==(active.pad.mode??'toggle')||
        active.pad.entries.some(entry=>!this.project.presets.some(preset=>preset.id===entry.preset)||
          entry.group!=='all'&&!this.project.groups.some(group=>group.id===entry.group)))this.activePads.delete(slot)
    }
    if(!old || changed || restore){
      const saved=this.project.showState
      this.base=structuredClone(saved?.base??this.project.base)
      this.smart=structuredClone(saved?.smart??this.project.smart)
      this.master=saved?.master??1
      const clock=saved?.clock??this.project.music
      this.clock=new BeatClock(now,clock.bpm,clock.source)
      this.djLinkFallback=null
      this.lastDjLinkBeat=null
      this.musicSimulationAt=now; this.musicSimulationStep=0
      this.epoch=undefined
      const validGroups=new Set(['all',...this.project.groups.map(g=>g.id)])
      this.overrides=new Map(structuredClone(saved?.overrides??[]).filter(([id])=>validGroups.has(id)))
      this.levels=new Map((saved?.levels??[]).filter(([id])=>validGroups.has(id)))
      this.revision=0
      for(const entries of this.overrides.values()){
        for(const entry of Object.values(entries))this.revision=Math.max(this.revision,entry.order)
      }
      this.raw.clear(); this.phases.clear()
      // Con Art-Net acceso il cambio show non va in blackout: si sfuma dall'ultimo frame inviato.
      const onAir=Boolean(old)&&this.live
      if(!onAir){this.positions.clear();this.previous.clear();this.blackout=true}
      this.flash=this.strobe=this.preview=this.smoke=this.calibration=null
      this.groupColor=structuredClone(saved?.groupColor??null)
      this.colorStart=this.dimStart=0
      this.colorGroups=null
      this.activePads.clear()
    } else {
      if(JSON.stringify(old.music)!==JSON.stringify(this.project.music)) {
        this.clock.set(now,this.project.music.bpm,this.project.music.source)
        this.musicSimulationAt=now; this.musicSimulationStep=0
      }
      if(JSON.stringify(old.base)!==JSON.stringify(this.project.base)) this.base=structuredClone(this.project.base)
      if(JSON.stringify(old.smart)!==JSON.stringify(this.project.smart)) this.smart=structuredClone(this.project.smart)
    }
    const ids=new Set(this.project.patch.map(f=>f.id))
    if(this.calibration&&!ids.has(this.calibration.id))this.calibration=null
    for(const map of [this.positions,this.raw,this.previous]) for(const id of map.keys()) if(!ids.has(id)) map.delete(id)
    const profiles=new Map(config.fixtures.map(profile=>[profile.id,profile]))
    this.patch=this.project.patch.map(f=>{
      const profile=profiles.get(f.profile), channels=lookup(config.fixtures,f).channels
      const genericSmoke=profile.demo&&isGenericSmoke(profile,channels)
      return {...f,channels,demo:profile.demo,genericSmoke}
    })
    this.frames=new Map([...new Set(this.patch.map(f=>f.universe))].map(u=>[u,new Uint8Array(512)]))
    const lights=this.patch.filter(f=>f.channels.some(isOptical))
    this.ranks=rankFixtures(lights)
    this.groupRanks=new Map(this.project.groups.map(g=>[g.id,rankFixtures(lights.filter(f=>g.members.includes(f.id)))]))
    this.lights=lights
    this.spanRanks=new Map()
    for(const g of this.overrides.keys()) if(g!=='all' && !this.groupRanks.has(g)) this.overrides.delete(g)
    for(const key of this.phases.keys()) if(!ids.has(key.split('/')[0])) this.phases.delete(key)
    if(this.groupColor){
      try{this.colorGroups=validateGroupColor(this.groupColor,this.project.groups,this.patch)}
      catch{this.groupColor=null;this.colorGroups=null}
    }
    if(!this.smokeLimitsEnabled)this.cooldown=0
    this.expireSmoke(now)
    if(!old||changed||restore||
      JSON.stringify([old.patch,old.groups,old.base,old.smart,old.music,old.settings,previousProfiles])!==
      JSON.stringify([this.project.patch,this.project.groups,this.project.base,this.project.smart,this.project.music,this.project.settings,config.fixtures])){
      // Cambio o ricarica di uno show: dissolvenza lunga, anche con Art-Net acceso.
      this.transition(now,old&&(changed||restore)?SHOW_FADE_MS:450)
    }
  }
  transition(now,duration,onlyColor=false,padScopes=null) {
    this.transitions=(this.transitions??0)+1
    this.fade={now,duration,onlyColor,padScopes,from:new Map(this.previous)} }
  // Finché il ricevitore non ha di nuovo un tempo valido, resta disponibile il clock interno.
  useDjLinkTempo(now,bpm,midiBeat=null){
    if(!midiBeat||bpm===null)this.lastDjLinkBeat=null
    if(bpm===null){
      if(this.clock.source==='djlink'){
        const fallback=this.djLinkFallback??this.project.music
        this.clock.set(now,fallback.bpm,fallback.source)
        this.musicSimulationAt=now; this.musicSimulationStep=0
      }
      this.djLinkFallback=null
      return
    }
    if(this.clock.source!=='djlink'){
      this.djLinkFallback={bpm:this.clock.bpm,source:this.clock.source}
      this.clock.set(now,bpm,'djlink')
    }else if(Math.abs(this.clock.bpm-bpm)>=.01)this.clock.set(now,bpm,'djlink')
    if(midiBeat&&(midiBeat.key!==this.lastDjLinkBeat?.key||midiBeat.at!==this.lastDjLinkBeat?.at)){
      this.lastDjLinkBeat=midiBeat
      this.clock.followBeat(now,midiBeat.at)
    }
  }
  get smokeLimitsEnabled() { return this.project.settings.smokeLimitsEnabled!==false }
  endSmoke(now) {
    if(this.smoke){
      this.cooldown=this.smokeLimitsEnabled?now+this.project.settings.smokeCooldown:0
      this.smoke=null
    }
  }
  expireSmoke(now) {
    const smoke=this.smoke
    const settings=this.project.settings
    const max=this.smokeLimitsEnabled?settings.smokeMax:settings.smokeUnlimitedMax??SMOKE_UNLIMITED_MAX
    if(smoke && (now>=smoke.lease || now-smoke.started>=max)){
      this.endSmoke(now)
    }
  }
  release(client,now) {
    if(this.smoke?.client===client) this.endSmoke(now)
    for(const key of ['flash','strobe','preview','calibration']) if(this[key]?.client===client) this[key]=null
    if(this.pendingPad?.client===client)this.pendingPad=null
    for(const [slot,pad] of this.activePads)if(pad.press && pad.press.client===client)this.releasePadFlash(slot)
  }
  changeDesk(now,view='live') {
    this.endSmoke(now)
    this.flash=this.strobe=this.preview=this.calibration=null
    this.pendingPad=null
    this.clearPadFlashes()
    this.liveV2=view==='live2'
  }
  clearPadFlashes(){
    for(const [slot,pad] of this.activePads)if(pad.press)this.releasePadFlash(slot)
  }
  releasePadFlash(slot){
    this.activePads.delete(slot)
    this.fade=null
  }
  runPad(pad,entries,now,press=null) {
    let duration=0
    const scopes=new Map(), layers=new Map()
    for(const {preset,group,keys,layer} of entries){
      for(const key of keys){
        if(!layers.has(group))layers.set(group,{})
        layers.get(group)[key]={value:layer?.[key]??preset.layer[key],order:++this.revision}
        if(!scopes.has(key))scopes.set(key,new Set())
        scopes.get(key).add(group)
      }
      duration=Math.max(duration,preset.fade)
    }
    if(press)duration=0
    this.transition(now,duration,false,scopes)
    this.activePads.set(pad.slot,{pad,until:now+duration,press,layers,scopes,duration})
  }
  // Effetto dato a più gruppi insieme: i fari dei gruppi vengono ordinati come un unico insieme sul palco.
  rankSpan(span){
    const groups=span.filter(id=>this.groupRanks.has(id))
    if(groups.length<2)return null
    const key=groups.join('|')
    if(!this.spanRanks.has(key)){
      const members=new Set(this.project.groups.filter(g=>groups.includes(g.id)).flatMap(g=>g.members))
      this.spanRanks.set(key,rankFixtures(this.lights.filter(f=>members.has(f.id))))
    }
    return this.spanRanks.get(key)
  }
  padLayers(includeFlash=true){
    if(!this.activePads.size)return this.overrides
    const merged=new Map(this.overrides)
    for(const pad of this.activePads.values()){
      if(!includeFlash&&pad.press)continue
      for(const [group,entries] of pad.layers){
        const layers={...merged.get(group)}
        for(const [key,entry] of Object.entries(entries)){
          if(!layers[key]||!this.manualWins(layers[key])&&layers[key].order<entry.order)layers[key]=entry
        }
        merged.set(group,layers)
      }
    }
    return merged
  }
  // Nella Live (vista pad) un parametro toccato a mano vince sui pad, anche premuti dopo, finché si rilascia.
  // Nella vista Manuale resta la regola classica: vince l'ultimo comando.
  manualWins(entry){
    return this.liveV2&&entry?.manual===true
  }
  wins(option,winner){
    if(!winner)return true
    const a=this.manualWins(option), b=this.manualWins(winner)
    return a!==b?a:option.order>winner.order
  }
  liveReady() {
    return this.liveBlock()===null
  }
  liveBlock() {
    const demo=this.patch.find(f=>f.demo&&!f.genericSmoke)
    if(demo)return 'Profilo da verificare: '+demo.name
    if(!this.patch.some(f=>!f.demo))return 'Aggiungi almeno un apparecchio con profilo convalidato nel Patch'
    return null
  }
  captureShow(includePads=true) {
    const clock=this.clock.source==='djlink'?(this.djLinkFallback??this.project.music):this.clock
    return {projectId:this.projectId,showState:structuredClone({
      version:1,base:this.base,smart:this.smart,master:this.master,
      clock:{bpm:clock.bpm,source:clock.source==='simulation'?'simulation':'manual'},
      overrides:[...(includePads?this.padLayers(false):this.overrides)].map(([group,layers])=>[group,Object.fromEntries(
        Object.entries(layers).map(([key,{value,order,span}])=>[key,{value,order,...(span&&{span})}])
      )]),levels:[...this.levels],groupColor:this.groupColor
    })}
  }
  captureRecovery() {
    return {...this.captureShow(false),live:this.live,blackout:this.blackout,view:this.liveV2?'live2':'live',
      pads:[...this.activePads].filter(([,state])=>!state.press&&state.pad.mode!=='flash')
        .map(([slot,state])=>({slot,duration:state.duration,layers:[...state.layers]}))}
  }
  restoreRecovery(saved,now) {
    upgradeLegacy(saved)
    requireThat(saved.projectId===this.projectId&&typeof saved.live==='boolean'&&typeof saved.blackout==='boolean'&&
      ['live','live2'].includes(saved.view)&&Array.isArray(saved.pads),'Ripristino show non valido')
    validateShowState(saved.showState,this.project.zones)
    const pads=new Map()
    let order=0
    for(const {slot,duration,layers} of saved.pads){
      const pad=this.project.livePads?.find(item=>item.slot===slot&&item.mode!=='flash')
      requireThat(pad&&!pads.has(slot)&&number(duration,0,15000),'Pad salvato non valido')
      validateShowState({...saved.showState,overrides:layers},this.project.zones)
      const scopes=new Map()
      for(const [group,entries] of layers){
        requireThat(group==='all'||this.project.groups.some(item=>item.id===group),'Gruppo del pad salvato non valido')
        for(const [key,entry] of Object.entries(entries)){
          if(!scopes.has(key))scopes.set(key,new Set())
          scopes.get(key).add(group)
          order=Math.max(order,entry.order)
        }
      }
      pads.set(slot,{pad,duration,layers:new Map(layers),scopes,until:now,press:null})
    }
    const config=this.config
    this.configure({...config,projects:{...config.projects,[this.projectId]:{...this.project,showState:saved.showState}}},now,true)
    this.config=config
    this.project=config.projects[this.projectId]
    this.liveV2=saved.view==='live2'
    this.activePads=pads
    this.revision=Math.max(this.revision,order)
    this.blackout=!saved.live?saved.blackout:true
  }
  command(c,now,client) {
    const p=this.project
    const target=this.patch.find(f=>f.id===c.fixture)
    const scopes=c.groups ?? ['all']
    const checkGroups=()=>requireThat(Array.isArray(scopes) && scopes.length>0 &&
      scopes.every(v=>v==='all'||p.groups.some(g=>g.id===v)), 'Gruppo sconosciuto')
    const duration=integer(c.fade,0,15000)?c.fade:350
    switch(c.type) {
      case 'captureShow': return this.captureShow()
      case 'blackout':
        requireThat(c.action==='toggle'||typeof c.value==='boolean','Blackout non valido')
        this.blackout=c.action==='toggle'?!this.blackout:c.value
        if(this.blackout){
          this.pendingPad=null
          this.clearPadFlashes()
          this.endSmoke(now); this.flash=this.strobe=this.preview=null
          if(this.calibration)this.calibration.identify=false
        }
        break
      case 'master':
        requireThat(number(c.value,0,1),'Master non valido')
        this.master=c.value; break
      case 'groupLevel':
        checkGroups()
        requireThat(number(c.value,0,1),'Livello non valido')
        scopes.forEach(g=>this.levels.set(g,c.value)); break
      case 'groupColor': {
        const value=mergeCombo(this.groupColor,c.part,c.value)
        if(!value){
          if(this.groupColor)this.groupColor={...this.groupColor,enabled:false}
          this.colorGroups=null
        }else{
          this.colorGroups=validateGroupColor(value,p.groups,this.patch)
          this.groupColor=value
          const beat=Math.floor(this.clock.at(now))
          if(c.part!=='dim')this.colorStart=beat
          if(c.part!=='color')this.dimStart=beat
        }
        if(c.part!=='dim')this.transition(now,duration,true)
        break
      }
      case 'layer': {
        checkGroups()
        requireThat(opticsKeys.includes(c.key),'Layer sconosciuto')
        const proposed={...this.base,[c.key]:c.value}
        validateLayer(proposed,p.zones)
        this.transition(now,duration)
        if(scopes.includes('all')) {
          this.base=proposed
          for(const [g,o] of this.overrides) if(g!=='all') delete o[c.key]
        }
        const order=++this.revision
        const span=scopes.length>1&&!scopes.includes('all')?scopes.toSorted():undefined
        const manual=this.liveV2?{manual:true}:{}
        for(const g of scopes) this.overrides.set(g,{...this.overrides.get(g),[c.key]:{value:c.value,order,...(span&&{span}),...manual}})
        break
      }
      case 'clearOverrides':
        checkGroups()
        this.transition(now,duration)
        scopes.forEach(g=>this.overrides.delete(g)); break
      case 'releaseLayer':
        checkGroups()
        requireThat(opticsKeys.includes(c.key),'Layer sconosciuto')
        this.transition(now,duration)
        if(scopes.includes('all'))this.base[c.key]=structuredClone((p.showState?.base??p.base)[c.key])
        for(const group of scopes){
          const entry=this.overrides.get(group)
          if(entry)delete entry[c.key]
        }
        break
      case 'releaseManual': {
        const restore=(p.showState?.base??p.base)
        this.transition(now,duration)
        for(const [group,entries] of this.overrides){
          for(const [key,entry] of Object.entries(entries)){
            if(entry.manual!==true)continue
            delete entries[key]
            if(group==='all')this.base[key]=structuredClone(restore[key])
          }
        }
        break
      }
      case 'resetLive': {
        this.base=structuredClone(p.showState?.base??p.base)
        this.overrides.clear()
        this.levels.clear()
        this.raw.clear()
        this.endSmoke(now)
        this.flash=this.strobe=this.preview=this.calibration=null
        this.pendingPad=this.fade=null
        this.activePads.clear()
        const dim={...this.base.dim,fx:'Off'}
        const move={...this.base.move,fx:'Static',offsetX:0,offsetY:0}
        this.overrides.set('all',{dim:{value:dim,order:++this.revision},move:{value:move,order:++this.revision}})
        return {ok:true,base:this.base,overrides:Object.fromEntries(this.overrides),levels:{},queuedPad:null,livePad:null,activePads:[]}
      }
      case 'preset': {
        const preset=p.presets.find(pr=>pr.id===c.id)
        requireThat(preset,'Preset sconosciuto')
        const groups=c.groups??(preset.group?[preset.group]:scopes)
        for(const key of preset.keys) this.command({type:'layer',key,value:preset.layer[key],groups,fade:preset.fade},now,client)
        break
      }
      case 'livePad': {
        requireThat(client && c.project===this.projectId,'Lo show attivo è cambiato')
        const pad=p.livePads?.find(pad=>pad.slot===c.slot)
        requireThat(pad,'Configura il pad prima di richiamarlo')
        const flash=pad.mode==='flash', active=this.activePads.get(pad.slot)
        if(flash){
          requireThat(typeof c.pressId==='string' && c.pressId.length>0&&c.pressId.length<=64 &&
            ['press','renew','release'].includes(c.phase),'Pressione Flash non valida')
          if(c.phase!=='press'){
            if(active?.press?.client===client&&active.press.id===c.pressId){
              if(c.phase==='release'||now>=active.press.lease)this.releasePadFlash(pad.slot)
              else active.press.lease=now+700
            }
            break
          }
          requireThat(!this.blackout,'Rilascia il blackout per usare Flash')
          if(active?.press && now<active.press.lease){
            requireThat(active.press.client===client,'Pad Flash già premuto')
            if(active.press.id===c.pressId)break
          }
        }else{
          requireThat(c.phase===undefined,'Modalità del pad non valida')
          if(active){
            this.activePads.delete(pad.slot)
            this.transition(now,active.duration,false,active.scopes)
            break
          }
          if(this.pendingPad?.pad.slot===pad.slot){this.pendingPad=null;break}
        }
        const entries=pad.entries.map(entry=>{
          const preset=p.presets.find(pr=>pr.id===entry.preset)
          const available=[...new Set([...(preset?.keys??[]),...Object.keys(entry.layer??{})])]
          const keys=available.filter(key=>!entry.keys||entry.keys.includes(key))
          return {group:entry.group,preset,keys,layer:entry.layer}
        })
        requireThat(entries.every(({preset,group})=>preset && (group==='all'||p.groups.some(g=>g.id===group))),
          'Il preset o il gruppo del pad non è più disponibile')
        requireThat(entries.every(entry=>entry.keys.length>0),'Scegli almeno un parametro disponibile per ogni preset del pad')
        if(flash)this.runPad(pad,entries,now,{client,id:c.pressId,lease:now+700})
        else if(pad.timing){
          const at=(Math.floor(this.clock.at(now)/pad.timing)+1)*pad.timing
          this.pendingPad={pad,entries,at,client}
        }else this.runPad(pad,entries,now)
        break
      }
      case 'cancelLivePad': this.pendingPad=null; break
      case 'smart':
        validateSmart(c.value,p.zones)
        this.smart=structuredClone(c.value); this.transition(now,650); break
      case 'bpm':
        requireThat(number(c.value,30,300),'BPM non valido')
        this.clock.set(now,c.value,'manual'); break
      case 'source':
        requireThat(['manual','simulation'].includes(c.value),'Sorgente sconosciuta')
        this.clock.set(now,this.clock.bpm,c.value); this.musicSimulationAt=now; this.musicSimulationStep=0; break
      case 'tap': this.clock.tap(now); break
      case 'beat':
        requireThat(number(c.value,0,.99),'Fase non valida')
        this.clock.reset(now,c.value)
        this.pendingPad=null
        if(this.groupColor?.enabled)this.colorStart=this.dimStart=Math.floor(this.clock.at(now))
        this.phases.clear(); this.transition(now,300); break
      case 'mode':
        requireThat(['live','simulation'].includes(c.value),'Modalità sconosciuta')
        requireThat(c.value==='simulation'||c.arm===true,'Serve la conferma per accendere Art-Net')
        if(c.value==='live')requireThat(this.liveReady(),this.liveBlock())
        this.blackout=true
        this.pendingPad=null
        this.clearPadFlashes()
        this.endSmoke(now)
        this.raw.clear()
        this.flash=this.strobe=this.preview=this.calibration=null
        this.live=c.value==='live'
        break
      case 'smoke':
        this.expireSmoke(now)
        if(c.value===false) { if(this.smoke?.client===client) this.endSmoke(now); break }
        requireThat(!this.live||!target?.demo,'Verifica il profilo della macchina del fumo prima di usarla in Art-Net')
        requireThat(c.value===true && client && !this.blackout && !this.smoke && (!this.smokeLimitsEnabled || now>=this.cooldown) &&
          target?.channels.some(c=>c.kind==='smoke') && this.calibration?.id!==target.id,'Fumo indisponibile, blackout o raffreddamento attivo')
        this.smoke={client,id:target.id,started:now,lease:now+650}
        break
      case 'renew':
        this.expireSmoke(now)
        if(this.smoke?.client===client) this.smoke.lease=now+650
        if(this.strobe?.client===client) this.strobe.lease=now+650
        if(this.flash?.client===client) this.flash.lease=now+650
        break
      case 'flash':
      case 'strobe':
        if(c.value===false) { if(this[c.type]?.client===client) this[c.type]=null; break }
        checkGroups()
        requireThat(!this.blackout && client,'Funzione non disponibile')
        // Il flash resta acceso finché il tasto è premuto (lease rinnovato); lo strobe ha anche un tetto di 2 s.
        this[c.type]={client,scopes,deadline:c.type==='flash'?Infinity:now+2000,lease:now+650}
        break
      case 'preview':
        if(c.value===false){ if(this.preview?.client===client) this.preview=null; break }
        requireThat(client && target && number(c.x,0,1) && number(c.y,0,1),'Coordinate di test non valide')
        this.preview={client,id:target.id,position:[c.x,c.y],identify:c.identify===true,deadline:now+1400}; break
      case 'calibration': {
        if(this.calibration && now>=this.calibration.lease)this.calibration=null
        const owns=this.calibration && this.calibration.client===client && this.calibration.id===c.fixture
        if(c.action==='release'){if(owns)this.calibration=null;break}
        requireThat(client && target?.channels.some(ch=>ch.kind==='pan'||ch.kind==='tilt'),'Faro di calibrazione non valido')
        if(c.action==='renew'){
          requireThat(owns,'Controllo di calibrazione scaduto')
          this.calibration.lease=now+2600
          break
        }
        requireThat(c.action==='start'||c.action==='move','Comando di calibrazione non valido')
        requireThat(c.action==='start'?(!this.calibration||this.calibration.client===client):owns,
          this.calibration?'Calibrazione già in uso da un altro client':'Controllo di calibrazione scaduto')
        requireThat(number(c.x,0,1)&&number(c.y,0,1),'Coordinate di calibrazione non valide')
        if(this.smoke?.id===target.id)this.endSmoke(now)
        this.calibration={client,id:target.id,position:[c.x,c.y],identify:c.identify===true&&!this.blackout,lease:now+2600}
        break
      }
      case 'raw': {
        requireThat(!this.live && target,'Test manuale canali disponibile in simulazione')
        if(c.index===null){this.raw.delete(target.id); break}
        const channel=target.channels.find(ch=>ch.index===c.index)
        requireThat(channel && integer(c.value,0,255),'Canale o valore non valido')
        this.raw.set(target.id,{...this.raw.get(target.id),[c.index]:c.value})
        break
      }
      default: throw new Error('Comando sconosciuto')
    }
    return {ok:true}
  }
  oscillator(f,key,v,beats,dt) {
    const id=f.id+'/'+key
    const old=this.phases.get(id)
    const rate=v.speed*v.division*(v.reverse?-1:1)
    const phase=old ? old.phase+rate*(v.sync?beats-old.beats:dt) : beats*(v.sync?rate:0)
    this.phases.set(id,{phase,beats})
    return phase
  }
  render(now) {
    const dt=clamp((now-this.last)/1000,0,.075)
    this.last=now
    this.expireSmoke(now)
    for(const key of ['strobe','flash','preview','calibration']) {
      const current=this[key]
      if(current && now>=Math.min(current.deadline??Infinity,current.lease??Infinity)) this[key]=null
    }
    if(this.clock.source==='simulation'){
      const step=Math.floor((now-this.musicSimulationAt)/6000)
      if(step!==this.musicSimulationStep){
        this.musicSimulationStep=step
        const tempos=[124,128,121,126]
        this.clock.set(now,tempos[step%tempos.length],'simulation')
      }
    }
    const clock=this.clock.state(now)
    const frameHz=this.project.settings.rate
    const pending=this.pendingPad
    if(pending && clock.beats>=pending.at){
      this.pendingPad=null
      this.runPad(pending.pad,pending.entries,now)
    }
    for(const [slot,pad] of this.activePads)if(pad.press&&now>=pad.press.lease)this.releasePadFlash(slot)
    const overrides=this.padLayers()
    const elapsed=clock.beats-this.colorStart
    const groupPair=this.groupColor?.enabled?groupColorPair(this.groupColor,elapsed):null
    const dimPair=groupPair?groupDimPair(this.groupColor,clock.beats-this.dimStart):null
    const accent=groupPair&&this.groupColor.mode==='accent'
      ?this.colorGroups.order[Math.floor(Math.max(0,elapsed)/this.groupColor.beats)%this.colorGroups.order.length]:null
    const epoch=Math.floor(clock.beats/(this.smart.bars*4))
    if(this.smart.enabled && this.epoch!==undefined && this.epoch!==epoch) this.transition(now,750)
    this.epoch=epoch
    const auto=this.smart.enabled ? procedural(this.smart,clock.beats,this.base):this.base
    // Un solo accento per selezione, in ordine di patch, escludendo fumo e fari senza colore.
    let accents
    if((auto.color??this.base.color).fx==='Accent'||[...overrides.values()].some(o=>o.color?.value.fx==='Accent')){
      accents=new Set()
      const pools=new Map()
      for(const light of this.lights){
        if(!canColor(light)||groupPair&&this.colorGroups.color.has(light.id))continue
        let winner=overrides.get('all')?.color
        for(const g of this.project.groups){
          const option=overrides.get(g.id)?.color
          if(option&&g.members.includes(light.id)&&this.wins(option,winner))winner=option
        }
        const color=winner?.value??auto.color??this.base.color
        if(color.fx!=='Accent'||color.emitter)continue
        const key=winner?.span?.join('/')??color
        if(!pools.has(key))pools.set(key,{color,ids:[]})
        pools.get(key).ids.push(light.id)
      }
      for(const {color,ids} of pools.values()){
        const tick=Math.floor((color.sync?clock.beats:now/1000)*color.speed*color.division)
        const i=((color.reverse?-tick:tick)%ids.length+ids.length)%ids.length
        accents.add(ids[i])
      }
    }
    for(const data of this.frames.values()) data.fill(0)
    const status=[]
    const signatureCache=new Map(), signatures=new Map()
    const signature=value=>{
      if(!signatureCache.has(value)){
        const key=JSON.stringify(value)
        if(!signatures.has(key))signatures.set(key,signatures.size)
        signatureCache.set(value,signatures.get(key))
      }
      return signatureCache.get(value)
    }
    const fade=this.fade
    const fraction=fade?.duration ? ease(clamp((now-fade.now)/fade.duration)) : 1
    for(const [index,f] of this.patch.entries()){
      const groups=this.project.groups.filter(g=>g.members.includes(f.id)).map(g=>g.id)
      const selected=(entry)=>entry?.scopes.some(g=>g==='all'||groups.includes(g))
      const ranks=this.ranks.get(f.id)??{Progressive:0,count:1}
      const resolve=(key)=>{
        let winner=overrides.get('all')?.[key], rank=ranks
        for(const g of groups){
          const option=overrides.get(g)?.[key]
          if(option && this.wins(option,winner)){
            winner=option
            rank=(option.span&&this.rankSpan(option.span)?.get(f.id))??this.groupRanks.get(g)?.get(f.id)??ranks
          }
        }
        return [winner?.value??auto[key]??this.base[key],rank]
      }
      const [m,mr]=resolve('move'), [d,dr]=resolve('dim'), [c,cr]=resolve('color'), [optics]=resolve('optics')
      const mrk=mr[m.distribution]??0
      const mp=this.oscillator(f,'move',m,clock.beats,dt)+m.phase+mrk*m.spread
      const dimSpatial=isSpatialOrder(d.distribution), colorSpatial=isSpatialOrder(c.distribution)
      const dimRank=dr[d.distribution]??0
      const colorRank=cr[c.distribution??'Progressive']??0
      const colorIndex=c.distribution==='Sync'?0:colorSpatial?cr.slots?.[c.distribution]??Math.round(colorRank*cr.count):index
      const dimOffset=(dimSpatial?-dimRank:dimRank)*d.spread
      let dp, minDuty=0, step=0
      if(d.fx==='Strobe'){
        const rate=strobeRate(d,clock.bpm,frameHz), perSecond=d.sync?rate*clock.bpm/60:rate
        dp=(d.sync?clock.beats:now/1000)*rate+dimOffset
        // Almeno due frame accesi: un solo frame da 25 ms si perde facilmente tra nodo e dimmer dei fari.
        minDuty=Math.min(.5,2*perSecond/frameHz)
        step=perSecond*dt
      } else if(d.distribution==='Sync'&&(d.fx==='Pulse'||d.fx==='Beat Pulse')){
        // Tutti insieme ignora la fase ereditata dal gioco precedente di ciascun faro.
        dp=(d.sync?clock.beats:now/1000)*d.speed*d.division*(d.reverse?-1:1)
        // Quando si torna a un ordine spaziale si riparte dalla fase comune.
        this.phases.set(f.id+'/dim',{phase:dp,beats:clock.beats})
      } else dp=this.oscillator(f,'dim',d,clock.beats,dt)+dimOffset
      const cp=this.oscillator(f,'color',c,clock.beats,dt)
      const calibration=this.calibration?.id===f.id?this.calibration:null
      const isTest=!calibration&&this.preview?.id===f.id
      const cal=f.calibration
      let position=isTest ? this.preview.position : effectPosition(m,mp,mrk,index,cal)
      const groupSlot=groupPair?this.colorGroups.color.get(f.id):undefined
      const groupRgb=groupSlot===undefined?null:groupPair[accent===null?groupSlot:Number(accent===f.id)]
      const dedicated=!groupRgb&&c.emitter&&f.channels.some(channel=>channel.kind===c.emitter)?
        dedicatedColors[c.emitter]:null
      let rgb=groupRgb??dedicated?.rgb??colorAt(c,cp,colorSpatial?-colorRank:colorRank,c.fx==='Accent'?Number(accents?.has(f.id)??false):colorIndex)
      let components=dedicated?.components??[...rgb,...(groupRgb?[0,0,0]:[c.white,c.amber,c.uv])]
      let intensity=dimmerAt(d,dp,dimSpatial?dr.slots?.[d.distribution]??Math.round(dimRank*dr.count):index,minDuty,step)
      const old=fade?.from.get(f.id)
      if(old && fraction<1){
        const affects=key=>{
          if(!fade.padScopes)return true
          const targets=fade.padScopes.get(key)
          return targets && (targets.has('all')||groups.some(group=>targets.has(group)))
        }
        if(!fade.onlyColor){
          if(!isTest&&affects('move'))position=interpolate(old.position,position,fraction)
          if(d.fx!=='Off'&&d.fx!=='Strobe'&&affects('dim'))intensity=old.intensity+(intensity-old.intensity)*fraction
        }
        if(affects('color')&&!(groupRgb&&fade.padScopes)){
          rgb=blend(old.rgb,rgb,fraction)
          components=blend(old.components,components,fraction)
        }
      }
      this.previous.set(f.id,{position,rgb,components,intensity})
      // Attenua il risultato Live senza alterare la memoria delle dissolvenze.
      const dimSlot=dimPair?this.colorGroups.dim.get(f.id):undefined
      if(dimSlot!==undefined)intensity*=dimPair[dimSlot]
      const start=this.positions.get(f.id)??[(cal.limits.xmin+cal.limits.xmax)/2,(cal.limits.ymin+cal.limits.ymax)/2]
      position=slew(start,calibration?.position??position,cal.limits,dt,isTest||calibration?Math.min(.24,cal.maxSpeed):cal.maxSpeed,cal.smoothing)
      this.positions.set(f.id,position)
      if(calibration){
        const rgb=[1,1,1]
        const hasWhite=f.channels.some(ch=>ch.kind==='white')
        const components=hasWhite?[0,0,0,1,0,0]:[...rgb,0,0,0]
        const intensity=calibration.identify&&!this.blackout ? .5*this.master : 0
        renderFixture(this.frames.get(f.universe),f,f.channels,
          {position,rgb,components,intensity,master:this.master,smoke:false,strobe:0,optics:{},blackout:intensity===0,raw:undefined})
        status.push({id:f.id,position,color:colorHex(rgb),intensity,smoke:false,move:'Calibrazione',zone:m.zone,dim:'Calibrazione',colorFx:'Calibrazione'})
        continue
      }
      if(isTest && this.preview.identify){intensity=.14; rgb=[.55,.65,1];components=[...rgb,0,0,0]}
      if(selected(this.flash)){
        // Tutto On: dimmer pieno e luce bianca, senza toccare fumo o ottiche.
        intensity=1
        rgb=[1,1,1]
        components=[1,1,1,f.channels.some(ch=>ch.kind==='white')?1:0,0,0]
      }
      const groupLevel=Math.min(1,this.levels.get('all')??1,...groups.map(g=>this.levels.get(g)??1))
      const master=this.master*groupLevel
      const dark=this.blackout || master===0 || !f.channels.some(isOptical) || (intensity===0 && !this.raw.has(f.id))
      intensity=dark?0:intensity*master
      const smoke=!this.blackout && this.smoke?.id===f.id
      const strobe=!dark && selected(this.strobe)?this.project.settings.strobeMax:0
      renderFixture(this.frames.get(f.universe),f,f.channels,
        {position,rgb,components,intensity,master,smoke,strobe,optics,blackout:dark,raw:this.raw.get(f.id)})
      const fixture={id:f.id,position,color:colorHex(rgb),intensity,smoke,move:m.fx,zone:m.zone,dim:d.fx,
        colorFx:groupRgb?'Gruppi A/B':dedicated?.name??c.fx}
      if(this.liveV2)fixture.layerState={move:signature(m),dim:signature(d),color:groupRgb?'ab-'+groupSlot:signature(c)}
      status.push(fixture)
    }
    if(fraction>=1) this.fade=null
    const activePads=[...this.activePads].map(([slot,pad])=>({slot,fading:now<pad.until}))
    const livePad=activePads.at(-1)??null
    const queuedPad=this.pendingPad?{slot:this.pendingPad.pad.slot,beats:Math.max(1,Math.ceil(this.pendingPad.at-clock.beats))}:null
    const liveBlock=this.liveBlock()
    const smokeFixtures=this.patch.filter(f=>f.channels.some(c=>c.kind==='smoke')&&(!this.live||!f.demo)).map(f=>f.id)
    return {fixture:status, clock, blackout:this.blackout, master:this.master, base:this.base, smart:this.smart, groupColor:this.groupColor,
      livePad,queuedPad,activePads,
      overrides:Object.fromEntries(overrides), levels:Object.fromEntries(this.levels), raw:Object.fromEntries(this.raw),
      smoke:this.smoke?.id??null,cooldown:this.smokeLimitsEnabled?Math.max(0,this.cooldown-now):0,
      liveReady:liveBlock===null,liveBlock,smokeFixtures}
  }
}
