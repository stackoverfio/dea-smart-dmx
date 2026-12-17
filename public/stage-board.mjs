import { escape, icon } from './ui.mjs'

export function stageBoard(fixtures,names,selected,action='stage-select',showNames=false) {
  const markers=fixtures.filter(f=>names.has(f.id)).map(f=>{
    const name=escape(names.get(f.id)), id=escape(f.id), active=f.id===selected
    const align=f.x<.2?'left':f.x>.8?'right':'center'
    const position=f.y>.8?'above':'below'
    return '<button type="button" class="stage-fixture'+(active?' selected':'')+'" data-stage="'+id+
      '" data-act="'+action+'" data-value="'+id+'" aria-label="'+name+'" title="'+name+'" aria-pressed="'+active+
      '" style="left:'+f.x*100+'%;top:'+f.y*100+'%"><i style="transform:rotate('+f.angle+'deg)">'+icon('fixture',14)+'</i>'+
      (showNames?'<span class="stage-fixture-name" data-align="'+align+'" data-position="'+position+'" aria-hidden="true">'+name+'</span>':'')+
      '</button>'
  }).join('')
  return '<div id="stage-board"><span class="stage-label">CONSOLLE DJ</span><div id="stage-field">'+markers+'</div></div>'
}
