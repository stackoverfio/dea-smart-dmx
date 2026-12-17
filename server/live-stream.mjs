import { isDeepStrictEqual as equal } from 'node:util'

// Una sola revisione in volo. Il worker produce oggetti nuovi a ogni campione.
// Se manca l'ACK, il tick successivo alla conferma confronta direttamente lo stato più recente.
export function liveStream(initial,now=performance.now()){
  let previous=initial, seq=0, waiting=true, syncAt=now, anchor=initial?.clock
  return {
    ack(id){
      if(!waiting||id!==seq)return false
      waiting=false
      return true
    },
    next(current,at,detail=false){
      if(waiting)return null
      const clock=current.clock
      const expected=anchor&&anchor.beats+(at-syncAt)*anchor.bpm/60000
      const sync=!anchor||at-syncAt>=2000||clock.source!==anchor.source||
        clock.bpm!==anchor.bpm||Math.abs(clock.beats-expected)>.08
      const value={}
      let changes
      for(const [key,item] of Object.entries(current)){
        if(key==='clock'&&!sync&&!detail)continue
        if(!detail&&!sync&&previous&&key==='djLink'&&item.selected===previous.djLink.selected&&
          item.state===previous.djLink.state&&item.selectedByMidi===previous.djLink.selectedByMidi)continue
        if(key==='fixture'&&previous?.fixture?.length===item.length){
          changes=[]
          for(let i=0;i<item.length;i++){
            const row=item[i], old=previous.fixture[i]
            if(row.id!==old.id||Object.keys(old).some(k=>!Object.hasOwn(row,k))){
              changes=undefined
              break
            }
            const fields={}
            for(const k of Object.keys(row))if(!equal(row[k],old[k]))fields[k]=row[k]
            if(Object.keys(fields).length)changes.push([i,fields])
          }
          if(changes)continue
        }
        if(key==='net'&&!sync&&!detail&&previous){
          // Il contatore Art-Net non deve provocare un invio per ogni frame.
          if(equal({...item,sent:0},{...previous.net,sent:0}))continue
        }
        if(!previous||!equal(previous[key],item))value[key]=item
      }
      if(!Object.keys(value).length&&!changes?.length)return null
      if(sync){anchor=clock;syncAt=at}
      previous={...previous,...value,fixture:current.fixture}
      waiting=true
      return {type:'delta',seq:++seq,value,...(changes?.length?{changes}:{})}
    }
  }
}
