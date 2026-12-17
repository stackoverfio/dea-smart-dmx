import { ask } from './dialog.mjs'
// Azioni delle pagine Patch e Fixture (patch, griglia DMX, aggiunta multipla, gruppi, profili).
// Spostate da app.mjs senza cambi di comportamento: le dipendenze arrivano dal contesto dell'app.
import { $, getMode } from './ui.mjs'
import { addressCheck, addressCheckView, bindDmxDrag, dmxDestination, dmxFixtures, patchUniverse } from './patch-dmx.mjs'
import { api } from './controller-connection.mjs'
import { moving } from './calibration.mjs'

/** @param {any} ctx */
export function patchActions(ctx) {
  const {activeMode,app,applyConfig,assignment,cfgUpdate,clone,download,draft,p,preview,render,replaceItem,s,safe,show,uid}=ctx

  function updatePatchAddressCheck(){
    const node=$('#patch-address-check'), draft=s.patchDraft
    if(!node||!draft||!getMode(s,draft))return
    node.outerHTML=addressCheckView(s,draft)
    const save=$('[data-act=patch-save]')
    if(save instanceof HTMLButtonElement)save.disabled=!addressCheck(s,draft).ok
  }
  function requirePatchEditable() {
    if(s.status?.net.mode==='live')throw new Error('Spegni Art-Net prima di modificare il patch.')
  }
  async function movePatchedFixture(id,address,revision=s.revision) {
    requirePatchEditable()
    if(revision!==s.revision)throw new Error('Il Patch è cambiato. Seleziona di nuovo il faro.')
    const fixtures=dmxFixtures(s,patchUniverse(s).universe)
    const f=fixtures.find(f=>f.id===id)
    if(!f)throw new Error('Faro assente dall’universo selezionato.')
    const result=dmxDestination(fixtures,f,address)
    if(!result.ok)throw new Error(result.reason)
    s.dmxSelected=id
    s.dmxAddress=null
    if(address===f.address){render();return}
    await cfgUpdate(f.name+' spostato su '+address+'–'+result.end,(_,p)=>{
      p.patch.find(f=>f.id===id).address=address
    })
    if(s.patchDraft?.id===id){
      s.patchDraft.address=address
      render()
    }
  }
  async function removePatchedFixture(id) {
    requirePatchEditable()
    const fixture=p().patch.find(f=>f.id===id)
    if(!fixture||!await ask('Il faro esce dal patch e dai gruppi.',{title:'Rimuovere «'+fixture.name+'»?',confirm:'Rimuovi',danger:true}))return
    await cfgUpdate(fixture.name+' rimosso',(_,p)=>{
      p.patch=p.patch.filter(f=>f.id!==id)
      p.groups.forEach(g=>{g.members=g.members.filter(x=>x!==id)})
      p.layouts.forEach(l=>{l.positions=l.positions.filter(x=>x.id!==id)})
    })
    if(s.patchDraft?.id===id)s.patchDraft=null
    if(s.dmxSelected===id){s.dmxSelected=null;s.dmxAddress=null}
    render()
  }
  bindDmxDrag(app,{getState:()=>s,show,move:(id,address,revision)=>safe(()=>movePatchedFixture(id,address,revision))})
  function invalidateBatch(b) {
    b.preview=null;b.error='';b.generation++
    const preview=$('[data-act=batch-preview]'), commit=$('[data-act=batch-commit]')
    if(preview instanceof HTMLButtonElement)preview.disabled=b.pending||s.status?.net.mode==='live'||!b.items.length||
      b.items.some(i=>!i.mode||!Number.isInteger(i.count)||i.count<1||i.count>256)
    if(commit instanceof HTMLButtonElement){commit.disabled=true;commit.textContent='Conferma aggiunta'}
    $('.batch-plan')?.remove()
    $('.batch-error')?.remove()
  }
  async function submitBatch(commit) {
    const b=s.patchBatch
    if(!b||b.pending)return
    if(commit&&!b.preview)return
    const generation=b.generation
    const revision=commit?b.preview.revision:s.revision
    b.pending=true;render()
    try{
      const reply=await api('/api/patch-batch','POST',{commit,revision,universe:b.universe,items:b.items})
      if(commit){
        applyConfig(reply)
        if(s.patchBatch===b)s.patchBatch=null
        show(reply.placements.length===1?'Faro aggiunto':reply.placements.length+' fari aggiunti')
      }else if(s.patchBatch===b&&b.generation===generation){
        if(reply.revision!==s.revision)b.error='Il patch è cambiato. Aggiorna l’anteprima degli indirizzi.'
        else {b.preview=reply;b.error=''}
      }
    }catch(err){
      if(s.patchBatch===b){
        b.preview=null
        if(b.generation===generation)b.error=err.message
      }else show(err.message,true)
    }finally{
      b.pending=false
      render()
    }
  }
  const actions={
    'batch-open':()=>{
      s.patchBatch??={items:[],universe:s.patchDraft?.universe??1,query:'',preview:null,error:'',pending:false,generation:0}
      render()
      $('#batch-patch')?.scrollIntoView({block:'start'})
    },
    'batch-close':()=>{s.patchBatch=null;render()},
    'batch-add':id=>{
      const b=s.patchBatch, profile=s.config.fixtures.find(p=>p.id===id)
      if(!b||!profile||b.pending)return
      b.items.push({profile:id,mode:profile.modes.length===1?profile.modes[0].id:'',count:1})
      invalidateBatch(b);render()
    },
    'batch-remove':index=>{
      const b=s.patchBatch
      if(!b||b.pending)return
      b.items.splice(Number(index),1);invalidateBatch(b);render()
    },
    'batch-preview':()=>submitBatch(false),
    'batch-commit':()=>submitBatch(true),
    'patch-display':value=>{s.patchDisplay=value;render()},
    'dmx-select':id=>{s.dmxSelected=id;s.dmxAddress=null;render()},
    'dmx-move':id=>movePatchedFixture(id,$('[data-field=dmx-address]')?.valueAsNumber),
    'patch-edit':id=>{
      s.patchDraft=clone(p().patch.find(f=>f.id===id));draft();render()
      if(s.patchDisplay==='dmx')$('#patch-editor')?.scrollIntoView({block:'start'})
    },
    'patch-sort':key=>cfgUpdate('Ordine aggiornato',(_,p)=>{
      const [id,dir]=key.split('/'),i=p.patch.findIndex(f=>f.id===id),j=i+(dir==='up'?-1:1)
      ;[p.patch[i],p.patch[j]]=[p.patch[j],p.patch[i]]
    }),
    'patch-move':key=>cfgUpdate('Ordine aggiornato',(_,p)=>{
      const [id,to]=key.split('/'),i=p.patch.findIndex(f=>f.id===id),index=Number(to)
      if(i<0||!Number.isInteger(index))return
      const [item]=p.patch.splice(i,1)
      p.patch.splice(Math.max(0,Math.min(index,p.patch.length)),0,item)
    }),
    'patch-auto':async()=>{s.patchDraft.address=(await assignment(s.patchDraft)).address;render()},
    'patch-save':()=>cfgUpdate('Faro salvato',(_,p)=>replaceItem(p.patch,s.patchDraft)),
    'patch-remove':id=>removePatchedFixture(id),
    'patch-copy':()=>cfgUpdate('Copie aggiunte',(c,p)=>{
      const src=s.patchDraft, width=getMode(s,src).footprint
      const count=Math.min(32,Math.max(1,s.copies||1))
      for(let i=0;i<count;i++){
        const occupied=Array.from({length:512},()=>false)
        for(const f of p.patch.filter(f=>f.universe===src.universe)){
          occupied.fill(true,f.address-1,f.address-1+getMode({config:c},f).footprint)
        }
        const idx=occupied.findIndex((v,i)=>!v&&i+width<=512&&!occupied.slice(i,i+width).includes(true))
        if(idx<0)throw new Error('Spazio insufficiente per le copie')
        p.patch.push({...clone(src),id:uid(),name:src.name.slice(0,84)+' copia '+(i+1),address:idx+1})
      }
    }),
    'patch-identify':()=>preview(s.patchDraft.id,s.status?.fixture.find(f=>f.id===s.patchDraft.id)?.position??[.5,.5],true,true),
    'patch-cal':()=>{
      const id=s.patchDraft.id
      s.calLead=moving(s).some(f=>f.id===id)?id:null
      s.calIds=s.calLead?[s.calLead]:null
      open('calibration')
    },
    'patch-test':()=>{s.rawFixture=s.patchDraft.id;open('simulator')},
    'group-new':()=>{s.groupDraft={id:uid(),name:'',members:[]};draft();render()},
    'group-edit':id=>{
      s.groupDraft=clone(p().groups.find(g=>g.id===id))
      if(!s.groupDraft?.automatic)draft()
      render()
    },
    'group-icon':key=>{if(!s.groupDraft||s.groupDraft.automatic)return;s.groupDraft.icon=key;draft();render()},
    'group-save':()=>cfgUpdate('Gruppo salvato',(_,p)=>replaceItem(p.groups,s.groupDraft)),
    'group-remove':()=>ctx.removeWithUndo('Gruppo rimosso','groups',s.groupDraft.id)
      .then(()=>{s.groupDraft=null;render()}),
    'fixture-new':()=>{
      s.fixtureDraft={version:1,id:uid(),manufacturer:'',model:'',category:'Wash',demo:true,modes:[
        {id:'standard',name:'Standard',footprint:1,channels:[{index:1,name:'Dimmer',kind:'dimmer',min:0,max:255,initial:0,ranges:[]}]}]}
      s.modeDraft='standard';draft();render()
    },
    'fixture-edit':id=>{s.fixtureDraft=clone(s.config.fixtures.find(v=>v.id===id));s.modeDraft=s.fixtureDraft.modes[0].id;draft();render()},
    'fixture-duplicate':()=>{s.fixtureDraft={...clone(s.fixtureDraft),id:uid(),model:s.fixtureDraft.model.slice(0,89)+' copia'};draft();render()},
    'fixture-export':()=>download('fixture.json',s.fixtureDraft),
    'fixture-icon-remove':()=>{delete s.fixtureDraft.icon;draft();render()},
    'fixture-remove':async()=>await ask('Il profilo viene tolto dalla libreria.',{title:'Rimuovere il profilo?',confirm:'Rimuovi',danger:true})&&cfgUpdate('Profilo rimosso',c=>{
      c.fixtures=c.fixtures.filter(f=>f.id!==s.fixtureDraft.id)
    }).then(()=>{s.fixtureDraft=null;render()}),
    'fixture-save':()=>cfgUpdate('Profilo salvato',c=>replaceItem(c.fixtures,s.fixtureDraft)),
    'fixture-apply-json':async()=>{
      const value=JSON.parse($('#fixture-json').value)
      const {profile}=await api('/api/fixture-import','POST',{format:'native',value})
      s.fixtureDraft=profile;s.modeDraft=profile.modes[0].id;draft();render()
    },
    'fixture-refresh-json':()=>{$('#fixture-json').value=JSON.stringify(s.fixtureDraft,null,2)},
    'mode-add':()=>{const m=clone(activeMode());m.id=uid();m.name='Nuova modalità';s.fixtureDraft.modes.push(m);s.modeDraft=m.id;draft();render()},
    'mode-remove':()=>{s.fixtureDraft.modes=s.fixtureDraft.modes.filter(m=>m.id!==activeMode().id);s.modeDraft=s.fixtureDraft.modes[0].id;draft();render()},
    'ch-add':()=>{
      const m=activeMode(), i=Array.from({length:512},(_,i)=>i+1).find(i=>!m.channels.some(c=>c.index===i))
      if(!i)throw new Error('Nessuno slot disponibile')
      m.footprint=Math.max(m.footprint,i)
      m.channels.push({index:i,name:'Canale '+i,kind:'special',min:0,max:255,initial:0,ranges:[]});draft();render()
    },
    'ch-remove':i=>{activeMode().channels.splice(Number(i),1);draft();render()},
  }
  return {actions,updatePatchAddressCheck,invalidateBatch,movePatchedFixture,removePatchedFixture,submitBatch,requirePatchEditable}
}
