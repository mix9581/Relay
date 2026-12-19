import type {Observation} from '../shared/protocol.js'
import {sectionEntries,passagesFor} from './page-facts.js'
export {sectionEntries} from './page-facts.js'
import {sectionIdentity,validSectionLabel} from '../shared/public-sections.js'
import {reflectionGuard} from '../shared/public-context.js'
import {awaitingContent,delay,digest,observe,routeId,safePage,safeText} from './observe.js'
import {checkPathPage,pathURL,possibleArrival,serviceRequest} from './service-path-policy.js'
import {publicReadingRoute} from './table-manual.js'
import {jsonString,list,num,object,think} from './mind.js'
import {Stop,type Attempt,type Experience,type Params,type Pass,type Skill,type Step} from './types.js'

type Manual=Pick<Attempt,'section'|'table'|'entry'|'origin'|'fields'|'steps'|'outcome'>
const identity=(url:string,choices:string[])=>digest(['sections-v1',url,choices]).slice(0,16)
const commitment=(key:string,label:string,choices:string[],hint?:string)=>digest(['section-read',key,label,choices,...(hint?[hint]:[])]).slice(0,16)
const sourceLabel=(choice:string,hint?:string)=>hint?hint+'·'+choice:choice

/** Separate only an identical, literal heading prefix. Keep the original
 * label binding, and show that scope at both selection and confirmation. */
function fieldOptions(names:string[]){
 const parts=names[0].split('·')
 while(parts.length>1){
  parts.pop()
  const hint=parts.join('·')
  if(!validSectionLabel(hint)||!names.every(name=>name.startsWith(hint+'·')))continue
  const choices=names.map(name=>name.slice(hint.length+1))
  if(choices.every(validSectionLabel))return {choices,hint}
 }
 return {choices:names,hint:undefined}
}
const stale=()=>new Stop('原网页的入口或可选项目已变化，请重新学习。','stale',true)

// An on-page reading can bind directly to its own query-free entry. It
// cannot turn into navigation by dropping steps from an ordinary route.
function onPage(t:Pick<Manual,'entry'|'origin'|'steps'>){
 return Array.isArray(t.steps)&&!t.steps.length&&!Object.keys(t.steps).length&&pathURL(t.entry,t.origin)
}
function sectionManual(t:Manual){
 if(t.table!==undefined||!t.section||typeof t.section!=='string'||(!onPage(t)&&!publicReadingRoute(t))||!Array.isArray(t.fields)||t.fields.length!==1)return false
 const f=t.fields[0],choices=f?.choices
 if(!f||f.id!=='p1'||f.required!==true||f.kind!=='select'||!validSectionLabel(f.label)||
   Object.keys(f).some(k=>!['id','label','required','kind','choices','hint'].includes(k))||
   !Array.isArray(choices)||choices.length<(onPage(t)?2:3)||choices.length>12||Object.keys(choices).length!==choices.length||
   !choices.every(validSectionLabel)||new Set(choices.map(sectionIdentity)).size!==choices.length||
   f.hint!==undefined&&!validSectionLabel(f.hint)||commitment(t.section,f.label,choices,f.hint)!==t.outcome)return false
 const names=choices.map(value=>sourceLabel(value,f.hint))
 if(!names.every(validSectionLabel))return false
 if(onPage(t))return identity(t.entry,names)===t.section
 const url=t.origin+t.steps.at(-1)!.anchor.path
 return [url,url.endsWith('/')?url.slice(0,-1):url+'/'].some(u=>pathURL(u,t.origin)&&identity(u,names)===t.section)
}
export function checkSectionWitness(t:Manual,w:Skill['witness']){
 return sectionManual(t)&&w.channel==='output'&&w.family==='lookup'&&(w.minLines??1)===1
}
export async function sectionCandidate(x:Experience,source:Observation,steps:Step[],agent:string,request:string,first:Observation,second?:Observation){
 const origin=x.origin
 const route={steps,entry:source.url,origin},here=onPage(route)
 if(!pathURL(source.url,origin)||!pathURL(first.url,origin)||
    second&&(first.url!==second.url||first.revision===second.revision))return
 if(here){
  if(!second||source.url!==first.url||new Set([source.revision,first.revision,second.revision]).size!==3)return
 }else if(!publicReadingRoute(route)||!possibleArrival(steps.at(-1)!,routeId(first.url),origin)||first.url===source.url)return
 const entries=here?passagesFor:sectionEntries
 const original=here?entries(source):undefined
 const again=second?entries(second):undefined
 const reflected=reflectionGuard(source)
 const items=entries(first).filter(({label,body})=>!reflected(label)&&!reflected(body)&&
   (original?original.some(s=>s.label===label&&s.body===body):!sectionIdentity(source.text).includes(sectionIdentity(body)))&&
   (!again||again.some(s=>s.label===label&&s.body===body)))
 const minimum=here?2:3
 if(items.length<minimum)return
 const selection=await think<{title:string;summary:string;label:string;indices:number[]}>(x,agent,'select-section',[
  'Pick one useful public information lookup directly related to the service and common user intent. Choose '+minimum+' to 12 related items whose heading names a distinct available option and whose complete, literal passage answers a practical question. Include all good alternatives up to 12. Put two different representative options first.',
  'Return zero-based indices, a short field label, a specific lookup title and a short description of what can actually be checked. The same claim must apply to every option. Do not include passage text, names of individuals, amounts or answers in the description. Do not imply application, purchase, calculation or any action beyond reading.',
  'Return empty indices for advertising, generic advantages, news, policy boilerplate, ambiguous or unrelated excerpts, or if a more specific question cannot be answered by the passage as written.',
  JSON.stringify({service:request,items:items.map((item,index)=>({index,...item}))})
 ].join('\n'),object({title:jsonString,summary:jsonString,label:jsonString,indices:list(num)}))
 const {indices}=selection
 if(!Array.isArray(indices)||indices.length<minimum||indices.length>12||new Set(indices).size!==indices.length||
    !indices.every(i=>Number.isInteger(i)&&!!items[i]))return
 const [title,summary,label]=[selection.title,selection.summary,selection.label].map(s=>typeof s==='string'?s.normalize('NFKC').trim():'')
 if(title.length>64||!serviceRequest(title,summary)||!validSectionLabel(label)||
   [title,summary,label].some(t=>reflected(t)||items.some(item=>t.includes(item.body))))return
 const names=indices.map(i=>items[i].label)
 const {choices,hint}=fieldOptions(names)
 const section=identity(first.url,names)
 const task:Attempt={origin,entry:source.url,steps,agent,title,summary,section,outcome:commitment(section,label,choices,hint),
  fields:[{id:'p1',label,choices,...(hint?{hint}:{}),kind:'select',required:true}],examples:[{p1:choices[0]},{p1:choices[1]}]}
 if(sectionManual(task))return task
}

export function readSection(t:Manual,initial:Observation,p:Observation,params:Params):Pass{
 safePage(initial,t.origin)
 if(initial.protectedText)throw new Stop('原页面含有输入，请先保存。','conflict')
 safePage(p,t.origin)
 if(!sectionManual(t))throw stale()
 const field=t.fields[0],choices=field.choices!
 if(!params||Object.getPrototypeOf(params)!==Object.prototype||Reflect.ownKeys(params).length!==1||
    !Object.hasOwn(params,'p1')||!choices.includes(params.p1))throw new Stop('请选择手册中已有的服务项目。','invalid')
 const here=onPage(t)
 if((here?p.url!==t.entry||initial.url!==t.entry:!possibleArrival(t.steps.at(-1)!,routeId(p.url),t.origin))||
    identity(p.url,choices.map(c=>sourceLabel(c,field.hint)))!==t.section||
    initial.revision===p.revision)throw stale()
 const items=here?passagesFor(p):sectionEntries(p)
 if(!choices.every(c=>items.some(v=>v.label===sourceLabel(c,field.hint))))throw stale()
 const item=items.find(v=>v.label===sourceLabel(params.p1,field.hint))!
 // A local lookup issues no browser action. Both live reads must contain
 // the exact selected public text before it can become a receipt.
 if(here){
  const prior=passagesFor(initial)
  if(!choices.every(c=>prior.some(v=>v.label===sourceLabel(c,field.hint)))||
    !prior.some(v=>v.label===item.label&&v.body===item.body))throw stale()
 }
 const proof=item.label+' · '+item.body
 const echoed=reflectionGuard(initial)
 if(safeText(proof,230)!==proof||echoed(item.label)||echoed(item.body)||!here&&sectionIdentity(initial.text).includes(sectionIdentity(item.body)))
   throw new Stop('原文未能独立核对，请查看网页。','evidence')
 const after={...p,outputs:[proof,...p.outputs]},before={...initial}
 for(const page of [before,after]){
  delete page.tables
  delete page.sections
 }
 delete after.listingMatches
 delete after.filterView
 if(after.lineOutput!==undefined)after.lineOutput++
 if(after.embeddedOutput!==undefined)after.embeddedOutput++
 return {before,after,ownedRows:[proof],params:{[field.label]:item.label}}
}
export async function waitForSection(x:Experience,tab:string,page:Observation,t:Manual){
 let p=page
 for(const ms of [0,180,350,680,1100,1600]){
  if(ms){
   await delay(ms,x.signal)
   p=await observe(x,tab)
   if(p.url!==page.url)throw new Stop('网页已变化，未确认结果。','conflict')
  }
  safePage(p,x.origin)
  if(awaitingContent(p)&&pathURL(p.url,x.origin)&&!p.protectedText)continue
  checkPathPage(p,x.origin)
  const items=onPage(t)?passagesFor(p):sectionEntries(p)
  if(t.fields[0]?.choices?.every(c=>items.some(v=>v.label===sourceLabel(c,t.fields[0].hint))))return p
 }
 if(awaitingContent(p))throw new Stop('原网页内容仍在加载，请稍候。','wait')
 return p
}
