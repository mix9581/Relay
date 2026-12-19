import type {Observation} from '../shared/protocol.js'
import {makeAnchor,norm,routeId} from './observe.js'
import {Stop,type Attempt,type Step,type Params} from './types.js'

/** The final result must belong to a single visible category and a directed
 * pair of units. Navigation may precede the panel, never split its actions. */
export function completeUnitPlan(steps:Step[]){
 const first=steps.findIndex(s=>s.anchor.embedded)
 if(first===-1)return false
 if(steps.slice(0,first).some(s=>s.anchor.role!=='link'||s.kind!=='click'||s.field))return false
 const segment=steps.slice(first)
 if(segment.length!==4)return false
 const [category,from,to,input]=segment
 const fields=[from,to,input]
 return category.anchor.embedded==='category'&&category.kind==='click'&&category.anchor.role==='option'&&!category.field&&
  from.anchor.embedded==='from'&&to.anchor.embedded==='to'&&[from,to].every(s=>s.kind==='select'&&s.anchor.role==='select')&&
  input.anchor.embedded==='input'&&input.kind==='fill'&&input.anchor.role==='number'&&
  fields.every(s=>!!s.field&&s.page===category.page&&s.anchor.group===category.anchor.label)&&
  new Set(fields.map(s=>s.field)).size===3
}

export function validateUnitValues(steps:Step[],params:Params){
 if(!completeUnitPlan(steps))throw new Stop('换算条件不完整，请重新学习这项操作。','stale')
 const [from,to]=steps.slice(-3)
 const a=norm(params[from.field!]),b=norm(params[to.field!])
 if(!a||!b||a===b)throw new Stop('请选择两个不同的换算单位。','invalid')
}
export function pinUnitCategory(task:Attempt,extra:Step[],p:Observation,end:boolean){
 const all=[...task.steps,...extra]
 if(!all.some(s=>s.anchor.embedded))return
 if(!end){
  if(extra.length!==1||extra[0].anchor.embedded!=='category'||task.steps.some(s=>s.anchor.role!=='link'))
   throw new Stop('需要先选择换算类别，等页面显示对应的单位。')
  return
 }
 const active=p.controls.filter(c=>c.embedded==='category'&&c.selected)
 if(active.length!==1)throw new Stop('无法确认当前换算类别。')
 if(!all.some(s=>s.anchor.embedded==='category'))
  extra.unshift({kind:'click',page:routeId(p.url),anchor:makeAnchor(active[0],p)})
 const full=[...task.steps,...extra]
 if(full.length>10||full.at(-4)?.anchor.label!==active[0].label)throw new Stop('当前页面的换算类别已变化。','conflict')
 for(const example of task.examples)validateUnitValues(full,example)
}
