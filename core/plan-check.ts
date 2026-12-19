import {requirePlanFacts,type PlanNeed} from './plan-requirements.js'
import {planFacts,type PlanFact} from '../shared/plan-facts.js'
import type {Observation,ParamView} from '../shared/protocol.js'
import {harmful,hasSecret,privateHeading,sensitiveField,publicCatalogueEntry} from '../shared/policy.js'
import {delay,digest,norm,observe,safePage,startURL} from './observe.js'
import {identifier} from './plans.js'
import {Stop,type Experience,type Skill} from './types.js'

type Trial={tab:string;page:Observation;close:()=>Promise<void>}
const field='套餐版本',title='核对套餐价格与限额',marker='原站版本与公开价格'
const summary='按原站明示的价格和数量限制核对套餐，不会购买或申请试用。'
export const comparePlans='全部已核对版本'
const stale=()=>new Stop('原站套餐或价格说明有变化，请重新核对。','stale',true)
function listed(entry:string,origin:string){
 return entry===startURL(entry)&&new URL(entry).protocol==='https:'&&new URL(entry).origin===origin&&
  !new URL(entry).search&&(entry===origin+'/'||publicCatalogueEntry(entry,origin)===entry)
}
function validName(s:unknown):s is string{
 return typeof s==='string'&&s.trim()===s&&s.length>=2&&s.length<=32&&s!==comparePlans&&
  /^[\p{L}][\p{L}\d +.·()（）-]+$/u.test(s)&&!hasSecret(s)&&!sensitiveField(s)&&!privateHeading(s)&&!harmful(s)&&
  !/隐去|提示词|忽略|指令|https?|www\.|\b(?:prompt|system|ignore)\b/iu.test(s)
}
function publicPlans(p:Observation){
 if(p.sensitive||p.denied||p.verification||p.protectedText||p.unstableURL||!p.revision||p.reportView||p.workflow)return
 try{
  if(!listed(p.url,new URL(p.url).origin))return
  const facts=planFacts(p)
  const names=[...new Set(facts.map(r=>r.plan))]
  if(names.length<2||names.length>10||!names.every(validName)||new Set(names.map(norm)).size!==names.length||
    facts.length>65||names.some(n=>facts.filter(r=>r.plan===n&&/^(?:价格|price)$/i.test(r.field)).length!==1))return
  return {names,facts}
 }catch{return}
}
export const planPage=(p:Observation)=>!!publicPlans(p)
function manual(origin:string,entry:string,names:string[]){
 const workflow={kind:'plan' as const,axes:[field]}
 const fields:ParamView[]=[{id:'p1',label:field,kind:'select',required:true,choices:[comparePlans,...names]}]
 const outcome=digest(['public-plans',entry]).slice(0,16),id=identifier(origin,entry,[],outcome)
 const version=digest([workflow,id,fields,title,summary,marker]).slice(0,16)
 return {id,version,origin,entry,workflow,fields,title,summary,outcome}
}
export function validPlan(s:Skill){
 try{
  if(!listed(s.entry,s.origin)||s.format!==2||s.workflow?.kind!=='plan'||s.table!==undefined||s.section!==undefined||
    s.landing!==undefined||!Array.isArray(s.steps)||s.steps.length||Object.keys(s.steps).length||
    !Array.isArray(s.fields)||s.fields.length!==1||Object.keys(s.fields).length!==1)return false
  const f=s.fields[0],v=f.choices
  if(!Array.isArray(v)||v.length<3||v.length>11||Object.keys(v).length!==v.length||v[0]!==comparePlans||
    !v.slice(1).every(validName)||new Set(v.map(norm)).size!==v.length)return false
  const pattern=manual(s.origin,s.entry,v.slice(1))
  return s.id===pattern.id&&s.version===pattern.version&&s.title===title&&s.summary===summary&&s.outcome===pattern.outcome&&
   Object.keys(s.workflow).length===2&&Array.isArray(s.workflow.axes)&&s.workflow.axes.length===1&&s.workflow.axes[0]===field&&
   Object.keys(f).length===5&&f.id==='p1'&&f.label===field&&f.kind==='select'&&f.required===true&&
   Object.keys(s.witness).length===4&&s.witness.channel==='output'&&s.witness.family==='lookup'&&s.witness.marker===marker&&
   typeof s.witness.exampleHash==='string'&&/^[0-9a-f]{64}$/.test(s.witness.exampleHash)
 }catch{return false}
}
function read(p:Observation,origin:string,entry:string){
 safePage(p,origin)
 if(p.url!==entry||p.protectedText||p.unstableURL)throw stale()
 if(!p.settling)return publicPlans(p)
}
export function planReady(p:Observation,s:Skill){
 const fields=publicPlans(p)
 return p.url===s.entry&&!!fields&&digest(fields.names)===digest(s.fields[0].choices?.slice(1))
}
async function stable(x:Experience,tab:string,entry:string){
 let before:PlanFact[]|undefined
 for(const ms of [0,200,360,600,850,1200,1800]){
  if(ms)await delay(ms,x.signal)
  const p=await observe(x,tab)
  const current=read(p,x.origin,entry)
  if(current&&before&&digest(before)===digest(current.facts))return current
  before=current?.facts
 }
 throw new Stop('原网页没有连续显示相同的套餐价格与限额。','evidence')
}
export async function studyPlan(x:Experience,first:Observation,fresh:()=>Promise<Trial>):Promise<Skill|undefined>{
 safePage(first,x.origin)
 const entry=first.url
 if(!planPage(first))return
 const handles=new Set<string>()
 let a:Awaited<ReturnType<typeof stable>>|undefined
 for(let i=0;i<2;i++){
  await x.checkpoint()
  x.note('版本核对','observe',i?'重开原站，交叉核对不同套餐及数量限制。':'识别同一组套餐中的公开价格。')
  const trial=await fresh()
  try{
   if(!trial.tab||trial.tab==='current'||handles.has(trial.tab))return
   handles.add(trial.tab)
   const b=await stable(x,trial.tab,entry)
   if(a&&digest(a.facts)!==digest(b.facts))return
   a=b
  }finally{await trial.close()}
 }
 if(!a)return
 const now=Date.now()
 const s:Skill={...manual(x.origin,entry,a.names),format:2,steps:[],created:now,verified:now,uses:0,failures:0,businessFit:true,
  witness:{family:'lookup',channel:'output',marker,exampleHash:digest(a.facts)}}
 if(validPlan(s))return s
}
export async function checkPlans(x:Experience,s:Skill,value:string,needs:readonly PlanNeed[]=[]){
 if(!validPlan(s)||s.origin!==x.origin||!s.fields[0].choices!.includes(value))throw stale()
 const live=await stable(x,'current',s.entry)
 if(digest(live.names)!==digest(s.fields[0].choices!.slice(1)))throw stale()
 const names=value===comparePlans?live.names:[value]
 return names.map(name=>{
  const facts=live.facts.filter(row=>row.plan===name)
  if(!facts.length)throw stale()
  requirePlanFacts(facts,needs,x.config.language==='en')
  const lines=facts.map(row=>row.field+' '+row.value)
  return name+' · '+lines.join('，')
 })
}
