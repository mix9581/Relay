import type {Observation} from '../shared/protocol.js'
import {awaitingContent,delay,digest,observe,routeId,safePage} from './observe.js'
import {checkPathPage,pathURL,possibleArrival,validStep} from './service-path-policy.js'
import {tableOptions,tablePass,validTableFields,type TableOption} from './table-lookup.js'
import {allowedDepth} from './route-focus.js'
import {Stop,type Attempt,type Experience,type Params,type Skill,type Step} from './types.js'

type Manual=Pick<Attempt,'table'|'section'|'outcome'|'origin'|'entry'|'steps'|'fields'>
export const columnIdentity=(key:string)=>digest(['public-table',key]).slice(0,16)
export function publicReadingRoute(t:Pick<Manual,'steps'|'entry'|'origin'>){
 if(!allowedDepth(t.steps))return false
 const seen=new Set<string>()
 for(const [i,step] of t.steps.entries()){
  if(!validStep(step,t.origin)||!i&&step.page!==routeId(t.entry)||seen.has(step.page))return false
  if(step.anchor.role==='link')seen.add(step.page)
  if(t.steps[i+1]&&!possibleArrival(step,t.steps[i+1].page,t.origin))return false
 }
 return true
}
export function tableManual(t:Manual){
 return t.section===undefined&&!!t.table&&/^[a-f0-9]{16}$/.test(t.table)&&columnIdentity(t.table)===t.outcome&&
  t.fields.length===2&&publicReadingRoute(t)&&validTableFields(t.fields)
}
export function readTable(t:Manual,initial:Observation,p:Observation,params:Params){
 safePage(initial,t.origin)
 if(initial.protectedText)throw new Stop('原页面含有输入，请先保存。','conflict')
 safePage(p,t.origin)
 const last=t.steps.at(-1)
 if(!last||!t.table||!tableManual(t)||!possibleArrival(last,routeId(p.url),t.origin))throw new Stop('无法核对原网站的表格入口。','stale',true)
 const option=tableOptions(p).find(v=>v.key===t.table)
 if(!option||option.fields.some((f,i)=>f.label!==t.fields[i]?.label||digest(f.choices)!==digest(t.fields[i]?.choices)))
  throw new Stop('原站表头或可选项目已经变化，请重新学习。','stale',true)
 return tablePass(initial,p,t.table,params)
}

/** Responses may load separately from the route. A different table
 * appearing first is not evidence that the learned table has changed. */
export async function waitForTable(x:Experience,tab:string,page:Observation,expectedKey?:string){
 let p=page
 safePage(page,x.origin)
 for(const ms of [0,190,340,620,920,1300,1700]){
  if(ms){
   await delay(ms,x.signal)
   p=await observe(x,tab)
   if(p.url!==page.url)throw new Stop('网页已变化，无法核实表格。','conflict')
  }
  if(expectedKey){
   if(awaitingContent(p)&&!p.protectedText&&pathURL(p.url,x.origin))continue
   checkPathPage(p,x.origin)
   if(tableOptions(p).some(t=>t.key===expectedKey))return p
  }else if(p.tables?.length||(p.sections?.length??0)>=3||p.protectedText)break
 }
 if(expectedKey&&awaitingContent(p))throw new Stop('表格仍在加载，请查看原网页。','wait')
 return p
}

export type VerifiedVisits={steps:Step[];pages:[Observation,Observation];request:string}
export function tableCandidate(source:Observation,steps:Step[],agent:string,en:boolean,option:TableOption){
 const {key,fields,examples}=option
 const summary=(en?'Check ':'查询')+option.title+(en?' by ':'，按')+fields.map(f=>f.label).join(en?' and ':'和')+(en?'.':'核对原表。')
 const task:Attempt={origin:new URL(source.url).origin,entry:source.url,steps,fields,table:key,outcome:columnIdentity(key),agent,
  title:(en?'Look up ':'查')+option.title,summary,examples}
 if(tableManual(task)&&digest(examples[0])!==digest(examples[1]))return task
}
export function tableAttempts(source:Observation,visited:VerifiedVisits,agent:string,en:boolean){
 const [one,two]=visited.pages
 if(one.url!==two.url||one.revision===two.revision||!one.tables?.length||!two.tables?.length)return []
 const possibilities=tableOptions(one)
 const confirmed=tableOptions(two)
 return possibilities.flatMap(option=>{
  if(!confirmed.some(other=>option.key===other.key&&digest(option.fields)===digest(other.fields)))return []
  const task=tableCandidate(source,visited.steps,agent,en,option)
  if(!task)return []
  try{
   const first=readTable(task,source,one,task.examples[0]),second=readTable(task,source,two,task.examples[1])
   if(!first.ownedRows?.length||!second.ownedRows?.length)return []
   return [{task,first,second,request:visited.request}]
  }catch(e){
   if(e instanceof Stop&&(e.code==='evidence'||e.code==='stale'))return []
   throw e
  }
 })
}
export function checkTableWitness(task:Manual,w:Skill['witness']){
 return !!task.table&&tableManual(task)&&w.channel==='output'&&w.family==='lookup'&&(w.minLines??1)===1
}
