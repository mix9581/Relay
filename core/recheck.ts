
import {Stop,type Experience,type Skill,type Attempt} from './types.js'
import {object,list,jsonString,think} from './mind.js'
import {learnMeter} from './meter-practice.js'
import {studyWorkflow,validWorkflow} from './workflow.js'
import {startAt} from './replay.js'
import {trial} from './learn.js'
import {observe,delay,validateParams,norm,routeId,startURL,openTrial,closeTrial,trialEntry,resolveAnchor} from './observe.js'
import {verifyPractice} from './evidence.js'
import {verifiedSkill} from './plans.js'

/** Read new public filter examples without keeping the last visitor's query
 * or writing trial data to the personal manual. */
async function filterSamples(x:Experience,s:Skill){
 const field=s.steps.at(-1)
 if(s.fields.length!==1||!field||field.kind!=='fill'||field.anchor.multiline||
    !/\bfilter(?:ing)?\b|筛选|过滤/i.test(field.anchor.label+' '+(field.anchor.hint??'')))return
 const target=s.steps.length===1?s.entry:s.steps.at(-2)?.anchor.path
 if(!target||s.steps.slice(0,-1).some(step=>step.anchor.role!=='link'))return
 const url=new URL(target,s.entry)
 if(url.origin!==x.origin||startURL(url.href)!==url.href||routeId(url.href)!==field.page)return
 const tab=await openTrial(x,url.href)
 try{
  const p=await trialEntry(x,tab,field)
  const input=resolveAnchor(p,field.anchor)
  if(!input||input.value||!p.filterView||p.filterView.ref!==input.ref||p.filterView.items.length<2)return
  return p.filterView.items.map(row=>row.label)
 }finally{await closeTrial(x,tab)}
}

/** Reuse the first independent observation as the first trial, never the user's live tab. */
async function recheckWorkflow(x:Experience,s:Skill,act:()=>void){
 const stale=()=>new Stop('原站条件或结果未通过两次独立核对，请重新学习。','stale')
 if(!validWorkflow(s))throw stale()
 const isolated:Experience={...x,browser:async(req,signal)=>{
  if(req.tab==='current'&&req.op!=='open')throw stale()
  const reply=await x.browser(req,signal)
  if(req.op==='act'||req.op==='study')act()
  return reply
 }}
 if(s.workflow?.kind==='meter'){
  const next=await learnMeter(isolated,s.entry)
  if(!next||next.version!==s.version||next.id!==s.id)throw stale()
  return next
 }
 const fresh=async()=>{
  const tab=await openTrial(isolated,s.entry)
  let closed=false
  const close=async()=>{if(!closed){closed=true;await closeTrial(isolated,tab)}}
  try{
   for(const ms of [0,160,320,640,1000,1300]){
    if(ms)await delay(ms,x.signal)
    const page=await observe(isolated,tab)
    if(page.url!==s.entry||page.protectedText||page.unstableURL)throw stale()
    if(!page.settling&&startAt(s,page)===0)return {tab,page,close}
   }
   throw stale()
  }catch(error){await close();throw error}
 }
 const first=await fresh()
 try{
  let used=false
  const next=await studyWorkflow(isolated,first.page,async()=>{
   if(used)return fresh()
   used=true
   return first
  })
  if(!next||next.id!==s.id||next.version!==s.version||next.title!==s.title||next.entry!==s.entry)throw stale()
  return next
 }finally{await first.close()}
}

/** An explicit health check uses an existing manual, never the visitor's values or previous practice examples. */
export async function recheck(x:Experience,s:Skill,act:()=>void):Promise<Skill>{
 if(s.origin!==x.origin)throw new Stop('只能复验本站的操作。','policy')
 if(s.workflow!==undefined)return recheckWorkflow(x,s,act)
 x.note('复验','plan','为原来的操作选择两组新参数')
 const availableFilters=await filterSamples(x,s)
 const samples=await think<{values:{field:string;one:string;two:string}[]}>(x,'复验','resample',
  'Create two distinct public, non-personal sets of practice inputs for the same read-only task. They must yield clearly DIFFERENT valid results, not just different arguments. Check the expected calculation or lookup mentally for both. Avoid zeros, equivalent ratios, round trips, symmetric pairs and outputs that equal any input. Prefer modest, simple values within the limits of the original labels. Use plain decimal strings without any symbols, commas, percentage marks, spaces or unit suffixes for calculations, even if the site uses a text input. Use the exact available options for selects. If availableFilters is provided, use two different distinctive exact labels from that list. When examples are public multiline text, use real newlines for line-by-line tools. Preserve field ids. Do not invent steps. '+JSON.stringify({availableFilters,title:s.title,purpose:s.summary,criteria:s.witness.marker,fields:s.fields,targets:s.steps.map(t=>[t.kind,t.field,t.anchor.label,t.anchor.group])}),
  object({values:list(object({field:jsonString,one:jsonString,two:jsonString}))}))
 const sets=(['one','two'] as const).map(k=>validateParams(s,Object.fromEntries(samples.values.map(i=>[i.field,i[k]]))))
 const changed=s.fields.some(f=>f.kind==='number'?Number(sets[0][f.id])!==Number(sets[1][f.id]):norm(sets[0][f.id])!==norm(sets[1][f.id]))
 if(!changed)throw new Stop('没有生成不同的练习条件，请重新复验。','invalid')
 const task:Attempt={...s,agent:'复验',examples:[sets[0],sets[1]]}
 x.note('复验','act','在独立标签复测原路径')
 const one=await trial(x,{...task,examples:[sets[1],sets[0]]},act,stamp=>{task.landing=stamp})
 x.note('复验','act','重开页面换参检查')
 const two=await trial(x,task,act,stamp=>{if(task.landing!==stamp)delete task.landing})
 x.note('复验','verify','核对两次原站结果')
 const witness=await verifyPractice(x,'复验',s.title,one,two,undefined,s.witness,s.section||s.steps.at(-1)?.anchor.catalogueField?s.fields[0].choices:undefined)
 if(witness.family!==s.witness.family)throw new Stop('功能用途与上次不同，请重新学习。','stale')
 const next=verifiedSkill(task,witness)
 if(s.businessFit!==undefined)next.businessFit=s.businessFit
 return next
}
