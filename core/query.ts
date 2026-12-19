import type {Control,Observation} from '../shared/protocol.js'
import {groupMembers,resolveAnchor,routeId,siteRoot} from './observe.js'
import {Stop,type Params,type Step} from './types.js'

/** Check all visible groups together so an existing later conflict cannot
 * leave a partially changed form. Never clear a person's filters for them. */
export function checkQuery(p:Observation,steps:Step[],params:Params){
 if(!steps.some(s=>s.anchor.filterField||s.anchor.role==='search'))return
 const here=routeId(p.url)
 const same=steps.filter(s=>s.page===here)
 const groups=same.filter(s=>s.anchor.filterField)
 const scopes=new Set<string>()
 for(const s of same){
  if(!s.anchor.filterField&&!s.anchor.expandable&&s.anchor.role!=='search')continue
  const c=resolveAnchor(p,s.anchor,params)
  if(c?.scope)scopes.add(c.scope)
  if(s.anchor.filterField&&!c&&p.controls.some(t=>t.filterGroup&&t.group===s.anchor.group))
   throw new Stop('筛选组已变化，请重新检查这项操作。','conflict')
 }
 if(!scopes.size)return
 const scope=p.controls.filter(c=>c.scope&&scopes.has(c.scope))
 if(scope.some(c=>c.unseenChoices))
  throw new Stop('还有未展示的筛选条件。请先展开并核对已有选择。','conflict')
 const searches=same.filter(s=>s.anchor.role==='search').map(s=>resolveAnchor(p,s.anchor)?.ref)
 if(groups.length&&scope.some(c=>c.role==='search'&&(c.value||c.risky)&&!searches.includes(c.ref)))
  throw new Stop('网页里已有搜索词。请先自行保存或清空，避免混入这次筛选。','conflict')
 if(scope.some(c=>c.filterGroup&&c.selected&&!groups.some(s=>s.anchor.group===c.group)))
  throw new Stop('网页里还有其他筛选条件。请先核对或取消与本次无关的选择。','conflict')
}

/** Compare a search form with itself when its controls collapse on submit.
 * A fully different destination is still checked through the result witness. */
export function checkSubmitted(p:Observation,after:Observation,c:Control,step:Step,params:Params){
 const submitting=step.kind==='enter'||c.role==='button'&&step.kind==='click'&&!c.expandable
 if(!submitting||routeId(p.url)!==routeId(after.url))return
 const current=resolveAnchor(after,step.anchor,params)
 if(current&&current.selectionStamp!==c.selectionStamp)
  throw new Stop('网页返回时筛选条件发生变化，我没有重复提交。请检查原站结果。','conflict')
}

/** During guidance, repair only a newly introduced mismatch in a group
 * previously safe to use. A conflict present before the attempt stays protected. */
export function newMisclick(before:Observation,after:Observation,steps:Step[],params:Params):Control|undefined{
 const route=routeId(before.url)
 if(route!==routeId(after.url)||siteRoot(before.url)!==siteRoot(after.url))return
 const intended=new Map<string,string>(),scopes=new Set<string>()
 for(const s of steps){
  if(s.page!==route)continue
  if(s.anchor.filterField&&s.anchor.group)intended.set(s.anchor.group,params[s.anchor.filterField])
  else if(s.anchor.role!=='search')continue
  const scope=resolveAnchor(before,s.anchor)?.scope
  if(scope)scopes.add(scope)
 }
 for(const option of after.controls){
  if(!option.filterGroup||!option.group||!option.selected||!option.scope||!scopes.has(option.scope))continue
  const group=option.group,target=intended.get(group)
  if(target===option.label)continue
  const current=groupMembers(after,group),previous=groupMembers(before,group)
  if(!current.length||current.length!==previous.length||
     current.some((c,i)=>c.label!==previous[i].label||c.scope!==previous[i].scope)||
     target&&!current.some(c=>c.label===target))continue
  const idx=current.indexOf(option)
  if(idx>=0&&previous[idx].selected===false)return option
 }
}
