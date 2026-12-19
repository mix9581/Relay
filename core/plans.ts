import {helpTerm} from '../extension/help-query.js'
import {helpSearchPage} from './help-search.js'
import {helpResults} from './help-results.js'
import {pathTarget} from './service-path-policy.js'
import {checkSectionWitness} from './section-lookup.js'
import {checkTableWitness} from './table-manual.js'
import type {Observation, Control, ParamView} from '../shared/protocol.js'
import {Stop,type Idea,type Attempt,type Step,type Experience,type Params,type Skill,type Pass} from './types.js'
import {digest,norm,fieldKind,makeAnchor,resolveAnchor,
 request,observe,inspectChange,checkStep,readOnly,stepKey,routeId,validateValue,safeText,siteRoot,groupMembers,filterIdentity} from './observe.js'
import {guidedOnly,hasSecret,harmful,unsafePurpose,viewPath} from '../shared/policy.js'
import {checkQuery,checkSubmitted} from './query.js'
import {pinUnitCategory,validateUnitValues} from './embedded.js'
import {choosePublicItem,publicLookup,lookupPass} from './public-lookup.js'
import {calculatedRows} from './amounts.js'
import {checkPicture} from './mind.js'

export function cleanName(raw:string){
 const v=safeText(raw,64)
 if(!v||v.includes('隐去')||hasSecret(raw)||unsafePurpose(v)||/[<>{}]/.test(v))
   throw new Stop('未取得可复用的目标名称。')
 return v
}
const placeholder=/^(?:select|choose|pick|please select|please choose|请选择|选择.*|[.…-]+)$/i
function alternatives(c:Control,sample:string,variant:string){
 const field=fieldKind(c)
 if(field==='select'){
  const options=(c.choices??[]).filter(s=>!placeholder.test(s.trim())&&!harmful(s)&&!hasSecret(s))
  if(options.length<2)throw new Stop('选项不足以换参复测。')
  const pick=(v:string)=>options.find(s=>norm(s)===norm(v))
  const first=pick(sample)||options.find(s=>s!==c.value)||options[0]
  const second=pick(variant)
  return [first,second&&second!==first?second:options.find(s=>s!==first)!]
 }
 if(!sample||!variant||norm(sample)===norm(variant))throw new Stop('需要两组不同的非敏感练习参数。')
 const values=[validateValue(sample,c),validateValue(variant,c)]
 if(field==='number'&&Number(sample)===Number(variant))throw new Stop('需要两组不同的数值。')
 return values
}
function ensureKind(c:Control,k:Step['kind']){
 if(k==='enter'&&c.multiline)throw new Stop('多行输入不能作为提交快捷键。','policy')
 if(k==='enter'&&!['textbox','search','number'].includes(c.role))throw new Stop('回车目标不是查询框。')
 if(k==='click'&&(!['link','button','radio','checkbox','tab','option'].includes(c.role)))throw new Stop('目标不是可点击的业务入口。')
 if(c.href&&new URL(c.href).origin+viewPath(c.href)!==c.href)throw new Stop('带有动态参数的入口需要另行验证。')
}
function optionsStamp(states:string[],except:number[]){
 return digest(states.map((v,i)=>except.includes(i)?null:v)).slice(0,16)
}
function rememberFixed(extra:Step[],p:Observation){
 const items=extra.map(step=>resolveAnchor(p,step.anchor))
 for(const [i,item] of items.entries()){
  if(!item?.scope||item.expandable||item.role==='link')continue
  const query=!!item.selectionStamp||p.controls.some(c=>c.scope===item.scope&&c.role==='search')
  if(!item.optionState?.length&&!query)continue
  const variable=new Set<number>(),foldable=new Set<number>()
  for(const [j,other] of items.entries()){
   if(!other||other.scope!==item.scope||!['click','select'].includes(extra[j].kind))continue
   const peers=extra[j].anchor.filterField?groupMembers(p,other.group??''):[other]
   for(const peer of peers)for(const slot of peer.optionSlots??[]){
    variable.add(slot)
    if(extra[j].anchor.filterField)foldable.add(slot)
   }
  }
  const except=[...variable].sort((a,b)=>a-b)
  extra[i].fixed={stamp:optionsStamp(item.optionState??[],except),except,...(foldable.size?{foldable:except.filter(i=>foldable.has(i))}:{})}
 }
}
/** A direction switch can set a page-specific default, such as a
 * spelling variant. Pin all of those public options as seen immediately
 * before the first fill. The second practice and real use must match. */
export function pinTextMode(s:Step,p:Observation){
 if(!s.anchor.multiline||!s.fixed?.except.length)return
 const source=resolveAnchor(p,s.anchor)
 if(!source?.optionState?.length)throw new Stop('未能确认当前转换选项。','conflict')
 s.fixed={stamp:optionsStamp(source.optionState,[]),except:[]}
}
export function confirmOptions(s:Step,c:Control,folded=false){
 if(!s.fixed){
  // Old manuals have no stamp for an originally empty search form.
  if(!c.expandable&&c.selectionStamp&&c.optionState?.length)
   throw new Stop('这里多了筛选条件，请重新检查这项操作。','conflict')
  return
 }
 const {stamp,except,foldable=except}=s.fixed
 let states=c.optionState??[]
 if(folded&&except.length){
  // Only the learned, variable filter slots may be folded away. Keep all
  // still-visible options, such as sort order, in their original positions.
  let next=0
  states=Array.from({length:states.length+foldable.length},(_,i)=>foldable.includes(i)?'':states[next++])
 }
 if(optionsStamp(states,except)!==stamp)
  throw new Stop('表单选项和学习时不同，请恢复默认选项再继续。当前选择已保留。','conflict')
}
// A range or grouped calculator can use three controls per logical input.
// Keep the normal limit for open text, mixed scopes and intermediate steps.
function boundedForm(idea:Idea,p:Observation){
 const rows=idea.steps,finish=rows.at(-1)
 if(!idea.end||!finish||finish.kind!=='click'||rows.length<7||rows.length>9)return false
 const button=p.controls.find(c=>c.ref===finish.ref)
 if(!button?.scope||button.role!=='button'||button.expandable||
   !/\b(?:calculate|compute|convert|compare|solve|estimate|find|show result)\b|计算|换算|转换|比较|求解/i.test(button.label))return false
 let selects=0
 return rows.slice(0,-1).every(row=>{
  const c=p.controls.find(control=>control.ref===row.ref)
  if(!c||c.scope!==button.scope||c.multiline||c.risky||c.disabled)return false
  if(c.role==='select'&&row.kind==='select')return ++selects<=1
  return ['number','textbox'].includes(c.role)&&row.kind==='fill'&&
   [row.sample,row.alternative].every(v=>v.length<=16&&/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v))
 })
}
export function appendSteps(task:Attempt,idea:Idea,p:Observation):Step[]{
 const expanded=task.fields.length===0&&idea.steps.length>6&&boundedForm(idea,p)
 if(!idea.steps.length||idea.steps.length>6&&!expanded||idea.steps.length+task.steps.length>10)throw new Stop('没有找到适合独立核对的新操作。')
 const extra:Step[]=[]
 const bound=new Map<string,string>()
 for(const raw of idea.steps){
  const c=p.controls.find(item=>item.ref===raw.ref)
  if(!c||guidedOnly(p,c.ref)||!readOnly(c,task.origin))throw new Stop('有操作超出当前页面的允许范围。','policy')
  if(c.role==='link'&&raw.kind==='select'){
   const {step,field,one,two}=choosePublicItem(p,idea,cleanName(raw.name))
   if(task.fields.length||!publicLookup({steps:[...task.steps,step],fields:[field]}))throw new Stop('选择前的操作无法独立核对。')
   task.fields.push(field)
   task.examples[0][field.id]=one;task.examples[1][field.id]=two
   extra.push(step)
   continue
  }
  if(c.filterGroup){
   if(raw.kind!=='select'||!c.group||!c.scope)throw new Stop('筛选项必须从已显示的选项中选择。')
   const members=groupMembers(p,c.group)
   const choices=members.map(t=>t.label)
   const both=[raw.sample,raw.alternative].map(v=>choices.find(item=>norm(item)===norm(v)))
   const [one,two]=both
   const key='filter:'+c.group
   if(!one||!two||one===two||bound.has(key))throw new Stop('需要从同一组筛选项中选择两个不同的练习条件。')
   const id='p'+(task.fields.length+1)
   const label=cleanName(raw.name||c.group)
   if(task.fields.some(t=>norm(t.label)===norm(label)))throw new Stop('参数名称重复，无法辨别。')
   bound.set(key,id)
   const anchor={role:'checkbox' as const,label:c.group,group:c.group,searchKey:filterIdentity(choices),filterField:id}
   extra.push({anchor,kind:'click',page:routeId(p.url),field:id})
   task.fields.push({id,label,kind:'select',choices,required:true})
   task.examples[0][id]=one;task.examples[1][id]=two
   continue
  }
  ensureKind(c,raw.kind)
  const anchor=makeAnchor(c,p)
  const s:Step={anchor,kind:raw.kind,page:routeId(p.url)}
  if(raw.kind==='fill'||raw.kind==='select'){
   if(bound.has(c.ref))throw new Stop('计划重复填写同一条件。')
   const id='p'+(task.fields.length+1)
   const v=alternatives(c,raw.sample,raw.alternative)
   checkStep(c,s,v[0],task.origin)
   s.field=id
   const label=cleanName(raw.name||c.label)
   const hint=safeText(c.hint??'')
   const grid=c.scope&&p.controls.some(t=>t.grid&&t.scope===c.scope)
   const f:ParamView={id,label,kind:(expanded||grid)&&raw.kind==='fill'?'number':fieldKind(c),required:true,
    ...(c.multiline?{multiline:true}:{}),...(c.autoText&&c.maxBytes?{maxBytes:c.maxBytes}:{}),
    ...(c.choices?{choices:c.choices.filter(item=>!hasSecret(item)&&!harmful(item)).slice(0,120)}:{}),
    ...(hint?{hint}:{})}
   if(f.kind==='select'&&(!f.choices?.includes(v[0])||!f.choices?.includes(v[1])))throw new Stop('选项不一致。')
   if(task.fields.some(t=>norm(t.label)===norm(label)))throw new Stop('参数名称重复，无法辨别。')
   bound.set(c.ref,id)
   task.fields.push(f)
   task.examples[0][id]=v[0];task.examples[1][id]=v[1]
  }else if(raw.kind==='enter'){
   const id=bound.get(c.ref)
   if(!id)throw new Stop('不能提交来历不明的搜索条件。','policy')
   s.field=id
  }
  extra.push(s)
  if((raw.kind==='enter'||raw.kind==='click'&&c.href)&&extra.length<idea.steps.length)throw new Stop('应先等待页面变化。')
 }
 // A disclosure might already be open in the person's tab, but not in a fresh practice browser.
 const choiceStep=extra.find(step=>step.anchor.filterField)
 if(choiceStep){
  const choice=resolveAnchor(p,choiceStep.anchor)
  const toggles=p.controls.filter(c=>c.scope===choice?.scope&&c.expandable&&c.selected&&readOnly(c,task.origin))
  if(toggles.length===1){
   const disclosure=makeAnchor(toggles[0],p)
   const present=[...task.steps,...extra].some(s=>s.page===choiceStep.page&&s.anchor.expandable&&s.anchor.label===disclosure.label)
   if(!present)extra.unshift({page:choiceStep.page,anchor:disclosure,kind:'click'})
  }
  if(extra.length+task.steps.length>10)throw new Stop('筛选步骤太多，请先打开具体功能。')
 }
 if(task.fields.length>(expanded?8:5))throw new Stop('表单条件过多，请先打开具体功能。')
 pinUnitCategory(task,extra,p,idea.end)
 rememberFixed(extra,p)
 if(!task.steps.length&&extra.length===2&&idea.end&&!idea.openRecord&&extra[0].kind==='fill'&&
    extra[1].kind==='enter'&&extra[0].anchor.role==='search'&&extra[0].field===extra[1].field&&
    extra[0].anchor.searchKey&&extra[0].anchor.searchKey===extra[1].anchor.searchKey&&helpSearchPage(p)){
  // Keep both validation runs and later sessions on the same evidence type.
  for(const step of extra)step.helpQuery=true
 }
 task.steps.push(...extra)
 return extra
}
export function identifier(origin:string,entry:string,steps:Step[],outcome?:string){
 return digest([origin,entry,steps.map(stepKey),...(outcome?[outcome]:[])]).slice(0,20)
}
/** A direct live conversion is useful on its own. It is never counted
 * as a multi-step task and cannot be a standalone click or submission. */
export function directConversion(task:Pick<Attempt,'steps'|'fields'>){
 const [step]=task.steps,[field]=task.fields
 return task.steps.length===1&&task.fields.length===1&&step.kind==='fill'&&step.anchor.role==='textbox'&&
  step.anchor.multiline===true&&step.anchor.autoText===true&&field.kind==='text'&&field.multiline===true&&
  field.id===step.field&&step.fixed?.except?.length===0
}
export function verifiedSkill(a:Attempt,witness:Skill['witness']):Skill{
 if(a.table!==undefined?!checkTableWitness(a,witness):a.section!==undefined?!checkSectionWitness(a,witness):!a.fields.length||a.steps.length<2&&((!directConversion(a)&&!publicLookup(a))||witness.channel!=='output'))throw new Stop('只找到了入口，尚未验证可用结果。')
 const id=identifier(a.origin,a.entry,a.steps,a.outcome)
 const version=digest([id,a.steps,a.fields,witness.family,witness.channel,witness.marker,a.title,a.summary,...(a.landing?[a.landing]:[])]).slice(0,16)
 const now=Date.now()
 return {format:2,id,version,...(a.table?{table:a.table}:{}),...(a.section?{section:a.section}:{}),origin:a.origin,entry:a.entry,...(a.landing?{landing:a.landing}:{}),...(a.outcome?{outcome:a.outcome}:{}),steps:a.steps,title:a.title,summary:a.summary,
         fields:a.fields,witness,created:now,verified:now,uses:0,failures:0}
}
export function isCorrect(c:Control,step:Step,v?:string){
 if(step.kind==='select'||step.kind==='fill'){
   if(c.value==null||v==null)return false
   if(c.role==='number'&&step.kind==='fill'){
    // Compare exact decimal forms without rounding large integers.
    const decimal=(s:string)=>s.trim().replace(/^\+/,'').replace(/^(\-?)0+(?=\d)/,'$1').replace(/^(\-?)\./,'$10.').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
    const numeric=(s:string)=>/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s.trim())
    return numeric(c.value)&&numeric(v)&&decimal(c.value)===decimal(v)
   }
   return c.value===v
 }
 if(step.kind==='click'&&(c.expandable||['tab','radio','checkbox','option'].includes(c.role)))return c.selected===true
 return false
}
export function checksValue(s:Step){
 return !!s.field&&(s.kind==='fill'||s.kind==='select')||
   s.kind==='click'&&(s.anchor.role==='radio'||s.anchor.role==='checkbox'||s.anchor.embedded==='category')
}
export function confirmFields(p:Observation,prior:Step[],params:Params,beforeAction=false){
 for(const s of prior){
  if(s.page!==routeId(p.url)||!checksValue(s))continue
  const c=resolveAnchor(p,s.anchor,params)
  if(!c&&beforeAction)throw new Stop('找不到刚刚确认的「'+s.anchor.label+'」，已停止后续操作。','conflict')
  if(c&&s.anchor.multiline)confirmOptions(s,c)
  if(c&&!isCorrect(c,s,s.field?params[s.field]:undefined))throw new Stop('页面中的「'+s.anchor.label+'」已改变，请重新核对。','conflict')
 }
}
export function checkExistingConversion(c:Control,x:Experience){
 if(c.unchangedPair)throw new Stop(x.config.language==='en'
   ?'Both fields already match. Check the original page. No new result was requested.'
   :'两边已经是相互对应的文本，请直接查看原网页。这次没有再次点击，也没有生成新结果。','conflict')
}
export function checkProtectedText(p:Observation,steps:Step[]){
 if(!p.protectedText)return
 if(steps.some(t=>t.anchor.role==='link'||t.anchor.expandable))
  throw new Stop('这个页面还有输入或结果，请先保存再继续。','conflict')
 const page=routeId(p.url)
 if(steps.some(step=>step.page===page&&step.anchor.multiline&&!resolveAnchor(p,step.anchor)))
  throw new Stop('网页保留了之前的输入或结果。我没有覆盖它。请先自行保存并清空这两个区域，再继续。','conflict')
}
/** Operates one previously approved step on a fresh snapshot. Never retries a click. */
export async function perform(x:Experience,tab:string,p:Observation,s:Step,params:Params,final:boolean,visual=false,completed?:()=>void,next?:Step,serviceOnly=false){
 if(!serviceOnly&&('sourceReferral' in s||'arrival' in s||'referral' in s.anchor))
  throw new Stop('带有来源信息的链接只能按已经核对过的公开路线打开。','policy')
 if(s.page!==routeId(p.url))throw new Stop('操作期间网页路径已切换，已停在当前步骤。','conflict')
 checkProtectedText(p,[s])
 if(s.helpQuery&&(!s.field||!helpTerm(params[s.field])))throw new Stop('请只输入 2 至 60 字的公开帮助主题。','policy')
 if(s.helpQuery&&!helpSearchPage(p))
  throw new Stop('帮助站的搜索范围或状态已变化，未继续操作。','conflict')
 const target=(page:Observation)=>serviceOnly?pathTarget(s,page,x.origin):resolveAnchor(page,s.anchor,params)
 let c=target(p)
 if(!c&&s.anchor.recordField)throw new Stop('没有找到唯一匹配的记录，请先在原网页核对标题。','conflict')
 if(!c)throw new Stop('页面上的「'+s.anchor.label+'」已变化，请先复验。','stale')
 if(!c.expandable||!c.selected)confirmOptions(s,c)
 checkExistingConversion(c,x)
 const value=s.field?params[s.field]:undefined
 if(s.helpQuery&&s.kind==='fill'&&c.value!==''&&c.value!==value)
  throw new Stop('原网页上已有不同的关键词，请先确认或清空。','conflict')
 if(s.kind==='enter'&&(!value||c.value!==value))throw new Stop('查询条件已变化，未继续提交。','conflict')
 if(isCorrect(c,s,value)){
  // A new choice can update the other unit without changing the source
  // number. Wait for the corresponding result, never simulate retyping.
  if(final&&c.embedded==='input')return inspectChange(x,tab,p,true,c,'fill')
  return p
 }
 const box=c.rect
 if(visual&&c.embedded)await checkPicture(x,p,c)
 if(visual&&x.config.mode==='visual'&&x.config.vision&&x.config.remote&&tab==='current'&&box&&
   box.x>=0&&box.x+box.width<=p.width&&(box.y<0||box.y+box.height>p.height)){
  // A pointer request may reveal a hidden row, but is not an action. Recheck
  // the full form on the new frame before making a visual decision.
  await request(x,{op:'point',tab,revision:p.revision,ref:c.ref,message:c.label})
  try{
   const fresh=await observe(x,tab)
   checkProtectedText(fresh,[s])
   const updated=target(fresh)
   if(p.url!==fresh.url||!updated||p.controls.some(prior=>{
    if(!['number','textbox','search','select','checkbox','radio'].includes(prior.role)||!readOnly(prior,x.origin))return false
    const peer=fresh.controls.find(t=>t.ref===prior.ref&&t.label===prior.label&&t.role===prior.role)
    return !peer||peer.value!==prior.value||peer.selected!==prior.selected
   }))throw new Stop('页面在滚动时发生了变化，已停下。','conflict')
   confirmOptions(s,updated)
   checkExistingConversion(updated,x)
   c=updated;p=fresh
  }finally{if(!x.signal.aborted)await request(x,{op:'clear',tab})}
 }
 if(guidedOnly(p,c.ref))throw new Stop('请自行填写并决定是否查询。','policy')
 const step=checkStep(c,s,value,x.origin)
 if(s.anchor.recordField)step.record={text:params[s.anchor.recordField],first:!!s.anchor.firstMatch}
 if(visual)await checkPicture(x,p,c)
 await request(x,{op:'act',tab,revision:p.revision,step,mode:visual?x.config.mode:'semantic'})
 completed?.()
 x.audit('action',{act:step.kind,role:c.role,phase:s.anchor.expandable?'expand':s.anchor.filterField?'filter':s.anchor.catalogueField?'catalogue':'ordinary',visible:tab==='current',mode:visual?x.config.mode:'semantic'})
 const after=await inspectChange(x,tab,p,final,c,step.kind,next,params,step.kind==='select'?{value:step.value}:s.helpQuery?{articles:true}:undefined)
 checkSubmitted(p,after,c,s,params)
 if(s.anchor.recordField&&after.url!==c.href)throw new Stop('打开的详情页与目标不一致，已停下。','conflict')
 if(step.kind==='fill'||step.kind==='select'){
  const field=resolveAnchor(after,s.anchor)
  if(s.page===routeId(after.url)&&field&&!isCorrect(field,s,step.value))throw new Stop('页面没有保留刚刚输入的条件，已停止。','conflict')
 }
 return after
}
export async function playSteps(x:Experience,tab:string,page:Observation,steps:Step[],params:Params,onStep:(s:Step,i:number,page:Observation)=>void,visible=false,prior:Step[]=[]){
 let p=page
 for(const [i,s] of steps.entries()){
  await x.checkpoint()
  x.signal.throwIfAborted()
  checkQuery(p,[...prior,...steps],params)
  confirmFields(p,[...prior,...steps.slice(0,i)],params,true)
  p=await perform(x,tab,p,s,params,i===steps.length-1,visible,()=>onStep(s,i,p),steps[i+1])
 }
 confirmFields(p,steps,params)
 return p
}
/** Some tools write the result to another editable numeric field. Only compare values that
 * changed in the same public form and were never filled by the assistant. */
function numericChanges(before:Observation,after:Observation,steps:Step[]){
 if(!steps.length||before.url!==after.url)return []
 const excluded=new Set(steps.map(step=>resolveAnchor(after,step.anchor)?.ref))
 const inputs=steps.filter(t=>t.field).map(t=>resolveAnchor(before,t.anchor)).filter((c):c is Control=>!!c)
 if(!inputs.length)return []
 const changed:string[]=[]
 for(const c of after.controls){
  if(excluded.has(c.ref)||!['textbox','number'].includes(c.role)||!c.value||!readOnly(c,siteRoot(after.url)))continue
  if(!/^[+-]?[$€£¥]?\s*\d[\d,]*(?:\.\d+)?(?:e[+-]?\d+)?\s*%?$/i.test(c.value)||hasSecret(c.value))continue
  const peers=steps.filter(t=>t.field).map(t=>resolveAnchor(after,t.anchor)).filter((t):t is Control=>!!t)
  if(!peers.some(t=>t.scope&&c.scope?t.scope===c.scope:!t.scope&&!c.scope&&!!t.group&&t.group===c.group))continue
  let prior
  try{prior=resolveAnchor(before,makeAnchor(c,after))}catch{continue}
  if(!prior||norm(prior.value)===norm(c.value))continue
  changed.push(safeText(c.label,68)+' = '+c.value)
 }
 return changed.slice(0,6)
}
export function toPass(before:Observation,after:Observation,fields:ParamView[],values:Params,steps:Step[]=[]):Pass{
 if(siteRoot(before.url)!==siteRoot(after.url))throw new Stop('结果离开原网站。','policy')
 const last=steps.at(-1)
 if(last?.anchor.catalogueField)return lookupPass(before,after,fields,values,steps)
 const articles=helpResults(before,after,fields,values,steps)
 if(articles)return articles
 if(last?.anchor.grid){
  const rows=calculatedRows(before,after,steps,values)
  confirmFields(after,steps,values,true)
  return {before,after:{...after,outputs:[...after.outputs,...rows]},ownedRows:rows,
   params:Object.fromEntries(fields.map(f=>[f.label,values[f.id]]))}
 }
 if(steps.some(s=>s.anchor.embedded)){
  validateUnitValues(steps,values)
  if(!last||routeId(after.url)!==last.page||after.embeddedOutput==null||!after.outputs[after.embeddedOutput])
   throw new Stop('没有读到这次换算产生的新结果，请查看网页。','evidence')
  confirmFields(after,steps,values,true)
  return {before:{...before,lineOutput:before.embeddedOutput},after:{...after,lineOutput:after.embeddedOutput},
   ownedTextOnly:true,params:Object.fromEntries(fields.map(f=>[f.label,values[f.id]]))}
 }
 const section=steps.find(s=>s.anchor.sectionText)
 if(section){
  const source=resolveAnchor(after,section.anchor)
  const button=last&&resolveAnchor(after,last.anchor)
  if(!source?.sectionText||!source.scope||!section.field||!isCorrect(source,section,values[section.field])||
     last?.kind!=='click'||button?.role!=='button'||source.scope!==button.scope||
     after.lineOutput==null||!after.outputs[after.lineOutput])
   throw new Stop('没有读到这次文本转换产生的新结果，请查看网页。','evidence')
  confirmFields(after,steps,values,true)
 }
 const owned=last?.kind==='fill'&&last.anchor.autoText
 if(owned){
  const source=resolveAnchor(after,last.anchor)
  if(!source||!last.field||!source.optionState?.length||!source.autoText||!isCorrect(source,last,values[last.field])||
     after.lineOutput==null||!after.outputs[after.lineOutput])
   throw new Stop('没有读到这次输入对应的转换结果，请查看原网页。','evidence')
  confirmOptions(last,source)
 }
 const valuesShown=numericChanges(before,after,steps)
 const result=valuesShown.length?{...after,outputs:[...valuesShown,...after.outputs],
  ...(after.lineOutput!=null?{lineOutput:after.lineOutput+valuesShown.length}:{})}:after
 return {before,after:result,...(owned||section?{ownedTextOnly:true as const}:{}),params:Object.fromEntries(fields.map(f=>[f.label,values[f.id]]))}
}
