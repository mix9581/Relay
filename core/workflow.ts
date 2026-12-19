import {validMeterSkill} from './meter-practice.js'
import {pricesLoading,waitForPrices} from './estimate-loading.js'
import {planPage,studyPlan,validPlan} from './plan-check.js'
import {initialPeriod,studyReport,validReport} from './report.js'
import type {Observation,ParamView} from '../shared/protocol.js'
import type {WorkflowGroup,WorkflowKind,WorkflowSnapshot} from '../shared/workflow.js'
import {harmful,hasSecret,sensitiveField} from '../shared/policy.js'
import {durationHeading,estimateAxis,estimateProof,matchSpec} from '../extension/estimate-form.js'
import {delay,digest,norm,observe,request,safePage,siteRoot,startURL} from './observe.js'
import {identifier} from './plans.js'
import {Stop,type Experience,type Params,type Skill} from './types.js'

type Frame={page:Observation;view:WorkflowSnapshot}
type Session={x:Experience;tab:string;entry:string;kind:WorkflowKind;title?:string;axes?:string[];priorAmounts?:Set<string>}
type Trial={tab:string;page:Observation;close:()=>Promise<void>}
const stale=()=>new Stop('页面的分组或选项已变化，请重新检查这项操作。','stale',true)
const noProof=()=>new Stop('原站尚未稳定显示与所选条件相符的结果。','evidence')
const all=/^(?:全部|不限|所有|all\b|any\b)/i
const status=/状态|阶段|进度|\b(?:status|stage|phase)\b/i
const format=/形式|方式|模式|\b(?:mode|format|attendance)\b/i
const current=(g:WorkflowGroup)=>g.options.find(o=>o.selected)?.label
const dense=(v:unknown,max:number)=>Array.isArray(v)&&v.length>0&&v.length<=max&&Object.keys(v).length===v.length
const distinct=(items:string[])=>new Set(items.map(norm)).size===items.length
function text(s:string,max=88){
 return typeof s==='string'&&!!s&&s.length<=max&&s.trim()===s&&!sensitiveField(s)&&!hasSecret(s)&&
  !/[\p{Cc}\p{Cf}@<>{}=\\]|https?:|www\.|隐去|账户|订单|交易|下单|结算|忽略指令|付款/iu.test(s)&&!harmful(s)
}
const groupName=(s:string)=>!!durationHeading([s])||text(s,32)
function schema(kind:WorkflowKind,labels:string[]){
 return labels.every(groupName)&&distinct(labels)&&(kind==='filter'?
  labels.length===2&&labels.filter(s=>status.test(s)).length===1&&labels.filter(s=>format.test(s)).length===1:
  kind==='estimate'&&labels.length>=2&&labels.length<=4)
}
const filterTitle=/^(?:[\p{L} ]{0,15}(?:筛选|过滤)[\p{L} ]{0,15}|(?:[\p{L} ]+ )?filters?(?: [\p{L} ]+)?)$/iu
function axis(kind:WorkflowKind,label:string,choices:string[]):WorkflowGroup['axis']{
 if(kind==='filter'){
  if(status.test(label)===format.test(label)||choices.length<2||choices.length>24||
    choices.some(c=>c.length>32)||choices.filter(c=>all.test(c)).length!==1)return
  return 'filter'
 }
 if(/^(?:实例规格|规格型号|规格名称|实例型号|instancespecification)$/i.test(label.replace(/\s+/gu,''))){
  if(choices.every(name=>{
   const match=/[(（]([1-9]\d{0,3})核([\d.]+Gi?B)[)）]$/i.exec(name.replace(/\s+/gu,''))
   return match&&matchSpec(name,match[1]+'核',match[2])
  }))return 'spec'
  return
 }
 const type=estimateAxis(label,choices)
 return type
}
function businessShape(kind:WorkflowKind,title:string,axes:(string|undefined)[]){
 return text(title,64)&&(kind==='filter'?filterTitle.test(title)&&axes.join(',')==='filter,filter':
  kind==='estimate'&&title==='配置费用估算'&&/^region,(?:family,)?spec(?:,period)?$/.test(axes.join(',')))
}
export function validFrame(view:WorkflowSnapshot){
 try{
  const {groups,kind}=view
  if(!dense(groups,4)||!schema(kind,groups.map(g=>g.label))||!businessShape(kind,view.title,groups.map(g=>g.axis)))return false
  if(view.recalculating!==undefined&&(kind!=='estimate'||view.recalculating!==true||view.pending!==true||view.proof!==undefined||view.resultKey!==undefined))return false
  if(view.mixedFilters!==undefined){
   const mixed=view.mixedFilters
   if(kind!=='filter'||view.pending||view.proof!==undefined||view.resultKey!==undefined||!dense(mixed,2)||
      new Set(mixed).size!==mixed.length||mixed.some(v=>v!=='status'&&v!=='format'))return false
  }
  const refs=new Set<string>(),pattern=kind==='filter'?/^wk-filter-[1-9]\d{0,2}$/:/^wk-est-[1-9]\d{0,2}$/
  for(const g of groups){
   if(!dense(g.options,100)||!distinct(g.options.map(o=>o.label))||axis(kind,g.label,g.options.map(o=>o.label))!==g.axis)return false
   const count=g.options.filter(o=>o.selected).length
   if(count>1||!count&&g.axis!=='spec')return false
   for(const o of g.options){
    if(!text(o.label)||typeof o.selected!=='boolean'||typeof o.ref!=='string'||!pattern.test(o.ref)||refs.has(o.ref))return false
    refs.add(o.ref)
   }
  }
  return true
 }catch{return false}
}
function matches(session:Session,page:Observation){
 safePage(page,session.x.origin)
 if(page.protectedText||page.unstableURL||page.url!==session.entry||startURL(page.url)!==session.entry)throw new Stop('页面已变化或含有未确认的输入。','conflict')
}
function pair(view:WorkflowSnapshot,line:string){
 const parts=line.split(' · '),date=parts.pop(),mode=parts.pop(),state=parts.pop(),title=parts.join(' · ')
 if(!date||date.length>64||!/\b20\d{2}\b/.test(date)||!/^[-\d A-Za-z.,/年月日至到~–\u2014]+$/.test(date)||!state||!mode||!text(title,128))return
 const result=view.groups.map(g=>status.test(g.label)?state:mode)
 if(result.every((s,i)=>!all.test(s)&&view.groups[i].options.some(o=>o.label===s)))return result
}
function evidence(view:WorkflowSnapshot){
 const rows=view.proof
 if(view.pending||!rows||!dense(rows,16)||rows.some(row=>typeof row!=='string'||!row||row.length>320))return
 if(view.kind==='filter'){
  if(rows.length>3||!rows.every(line=>{
   const values=pair(view,line)
   return values&&values.every((value,i)=>{
    const option=current(view.groups[i])
    return !!option&&(all.test(option)||option===value)
   })
  }))return
 }else{
  const spec=current(view.groups.find(g=>g.axis==='spec')!)
  if(!spec||rows.length<3)return
  const proof=estimateProof(spec,rows.slice(0,-2).join('\n'),rows.slice(-2).join('\n'),view.groups)
  if(!proof||JSON.stringify(proof)!==JSON.stringify(rows))return
 }
 return rows
}
export {evidence as workflowEvidence}
function amountKey(amount:string){
 return amount.normalize('NFKC').toUpperCase().replace(/[,\s]/g,'')
  .replace(/^CNY/,'¥').replace(/^USD/,'$').replace(/^EUR/,'€').replace(/[\d.]+$/,n=>String(Number(n)))
}
function freshEvidence(s:Session,view:WorkflowSnapshot){
 const proof=evidence(view)
 return proof&&(s.kind!=='estimate'||!s.priorAmounts?.has(amountKey(proof.at(-1)!)))
}
async function click(s:Session,p:Observation,ref:string){
 const result=await request(s.x,{tab:s.tab,op:'act',revision:p.revision,step:{kind:'click',ref},mode:'semantic'})
 if(result.page)matches(s,result.page)
}

// Read a new binding after every click. A selected radio can precede its
// dependent options and the amount can arrive later than the summary.
async function settle(s:Session,wanted:string[],final=false,expand=false,needed?:string,changedFrom?:string):Promise<Frame>{
 let previous='',elapsed=0,steady=0,expanded=false,incompleteQuote=false,waited=false
 const changedQuote=changedFrom!==undefined
 const regionChange=changedQuote&&wanted.length===1&&!final
 let calculating='',waiting='page'
 const waits=regionChange?[0,110,170,200,240,300,390,520,710,1050,1500,1900]:[0,160,260,400,560,760,1050,1500,1900]
 // Leave time for a genuinely new amount to settle if the old price
 // is still on screen for most of the initial polling window.
 if(changedQuote)waits.push(450,450,650)
 // A cold practice tab loads the available instance types asynchronously.
 // Only the period before any interaction gets extra time.
 if(s.kind==='estimate'&&expand&&!wanted.length&&!final)waits.push(1800,2200,260,360)
 for(const ms of waits){
  if(ms)await delay(ms,s.x.signal)
  elapsed+=ms
  let page=await observe(s.x,s.tab)
  matches(s,page)
  if(!waited&&s.kind==='estimate'&&expand&&!wanted.length&&!final&&elapsed>=3000&&pricesLoading(page)){
   waited=true
   page=await waitForPrices(s.x,s.tab,page)
   matches(s,page)
   if(!page.workflow)throw new Stop('原站暂时没有显示实例规格，请稍后重试。','wait')
  }
  const view=page.workflow
  if(!view&&expand&&!expanded&&!page.settling&&s.kind==='filter'&&page.workflowOpener==='wk-expand'){
   await click(s,page,'wk-expand')
   expanded=true
   continue
  }
  if(!view||page.settling||view.kind!==s.kind||!validFrame(view)||s.title&&s.title!==view.title||
    s.axes&&(s.axes.length!==view.groups.length||s.axes.some((label,i)=>view.groups[i].label!==label))||
    !wanted.every((value,i)=>view.groups[i]&&current(view.groups[i])===value)||
    needed&&!view.groups[wanted.length]?.options.some(o=>o.label===needed)){
   waiting=!view?'absent':page.settling?'mounting':'choices'
   calculating='';previous='';steady=0
   continue
  }
  // Two regions can have the same price. Only an explicit recalculation
  // in the quote box for the exact, fully selected configuration can
  // release this intermediate step. It never proves the final result.
  const complete=view.groups.every(g=>current(g))
  const selection=regionChange&&complete?digest(view.groups.map(g=>[g.axis,g.label,current(g)])):''
  if(calculating!==selection)calculating=''
  if(view.recalculating)calculating=selection
  const quote=s.kind==='estimate'&&complete?evidence(view):undefined
  const refreshed=!!calculating&&!!quote&&amountKey(quote.at(-1)!)===changedFrom
  // A refresh may first unselect the model while the old rows remain.
  // Once a priced configuration existed, never step past that gap.
  incompleteQuote=changedQuote&&!complete||s.kind==='estimate'&&complete&&(!quote||changedQuote&&!refreshed&&!freshEvidence(s,view))
  if(incompleteQuote||view.pending&&complete&&elapsed<1900||final&&!freshEvidence(s,view)){
   waiting=quote?'unchanged':'proof'
   previous='';steady=0
   continue
  }
  waiting='stability'
  const stamp=digest([view.title,view.resultKey,view.mixedFilters,view.groups.map(g=>[g.label,g.axis,g.options.map(o=>[o.label,o.selected])]),view.proof,view.pending])
  steady=stamp===previous?steady+1:1
  previous=stamp
  const estimate=s.kind==='estimate'
  const priced=estimate&&(final||changedQuote&&complete)
  const required=priced?1000:estimate?410:150
  if(steady>=(priced?3:2)&&elapsed>=required){
   if(refreshed)s.x.audit('workflow.repriced',{axis:'region',elapsed})
   s.title=view.title
   s.axes=view.groups.map(g=>g.label)
   return {page,view}
  }
 }
 if(s.kind==='estimate')s.x.audit('workflow.blocked',{position:wanted.length,waiting,elapsed,final})
 throw final||incompleteQuote||changedQuote&&!!previous?noProof():stale()
}
async function choose(s:Session,frame:Frame,wanted:string[],label:string){
 if(!frame.view.groups[wanted.length].options.some(o=>o.label===label))
  frame=await settle(s,wanted,false,false,label)
 const group=frame.view.groups[wanted.length]
 const option=group.options.find(o=>o.label===label)
 if(!option)throw stale()
 wanted.push(label)
 if(option.selected)return frame
 // A delayed quote can belong to any earlier change in this run.
 const previous=s.kind==='estimate'?evidence(frame.view)?.at(-1):undefined
 const prior=previous?amountKey(previous):undefined
 if(prior)(s.priorAmounts??=new Set()).add(prior)
 await click(s,frame.page,option.ref)
 return settle(s,wanted,false,false,undefined,prior)
}
// A partial starting list is never a result. Narrowing from two visibly
// different values to one verified value proves that the list changed
// without collecting any title or fingerprint from the incomplete view.
function narrowed(before:WorkflowSnapshot,after:WorkflowSnapshot,wanted:string[]){
 if(before.kind!=='filter'||before.proof||before.resultKey||!before.mixedFilters||
    !after.resultKey||!/^[a-f0-9]{16}$/.test(after.resultKey)||!after.proof?.length||after.mixedFilters)return false
 return before.groups.some((g,i)=>{
  const original=current(g),next=wanted[i]
  if(!original||!all.test(original)||!next||all.test(next)||!g.options.some(o=>o.label===next))return false
  const dimension=status.test(g.label)?'status':format.test(g.label)?'format':undefined
  return dimension&&before.mixedFilters!.includes(dimension)&&after.groups[i]?.label===g.label&&current(after.groups[i])===next
 })
}
async function finish(s:Session,wanted:string[],before:WorkflowSnapshot){
 const {page,view}=await settle(s,wanted,true)
 const proof=evidence(view)!
 const changed=before.groups.some((g,i)=>current(g)!==wanted[i])
 if(changed&&s.kind==='filter'){
  // Button state cannot attest to the rows beneath it.
  const original=before.resultKey??(before.proof?.length?digest(before.proof):undefined)
  const final=view.resultKey??digest(proof)
  if((!original||!!before.resultKey!==!!view.resultKey||original===final)&&!narrowed(before,view,wanted))throw noProof()
 }
 return {page,view,proof}
}
function descriptor(origin:string,entry:string,title:string,kind:WorkflowKind,fields:ParamView[]){
 const workflow={kind,axes:fields.map(f=>f.label)}
 const outcome=digest(['workflow',workflow]).slice(0,16)
 const id=identifier(origin,entry,[],outcome)
 const summary=kind==='filter'?'按所选条件筛选，核对原站标题、状态、形式和日期。':'在原站切换配置，核对所选规格和预估费用。不会下单。'
 const family=kind==='filter'?'listing' as const:'calculation' as const
 const marker=kind==='filter'?'筛选结果':'已选配置与预估费用'
 const version=digest([id,fields,title,summary,family,marker]).slice(0,16)
 return {id,version,outcome,workflow,title,summary,origin,entry,fields,family,marker}
}
export function validWorkflow(s:Skill):boolean{
 try{
  const w=s.workflow
  if(w?.kind==='meter')return validMeterSkill(s)
  if(w?.kind==='report')return validReport(s)
  if(w?.kind==='plan')return validPlan(s)
  if(!w||Object.keys(w).length!==2||!Object.hasOwn(w,'kind')||!Object.hasOwn(w,'axes')||!dense(w.axes,4)||!schema(w.kind,w.axes)||s.format!==2||
     s.table!==undefined||s.section!==undefined||s.landing!==undefined||!Array.isArray(s.steps)||s.steps.length||
     !text(s.title,64)||siteRoot(s.entry)!==s.origin||startURL(s.entry)!==s.entry||!dense(s.fields,4)||s.fields.length!==w.axes.length)return false
  if(!s.fields.every((f,i)=>f.id==='p'+(i+1)&&f.label===w.axes[i]&&f.kind==='select'&&f.required===true&&
     Object.keys(f).length===5&&f.choices&&dense(f.choices,100)&&f.choices.every(v=>text(v))&&distinct(f.choices)))return false
  if(Object.keys(s.witness).length!==4||typeof s.witness.exampleHash!=='string'||Object.keys(s.steps).length)return false
  const axes=s.fields.map(f=>axis(w.kind,f.label,f.choices!))
  if(!businessShape(w.kind,s.title,axes))return false
  // Both independent trials must be expressible by the retained intersection.
  if(w.kind==='filter'?!s.fields.some(f=>f.choices!.length>=3):
    s.fields.some((f,i)=>axes[i]==='family'?f.choices!.length!==1:f.choices!.length<2))return false
  const d=descriptor(s.origin,s.entry,s.title,w.kind,s.fields)
  return s.id===d.id&&s.version===d.version&&s.outcome===d.outcome&&s.summary===d.summary&&s.witness.channel==='output'&&
   s.witness.family===d.family&&s.witness.marker===d.marker&&/^[0-9a-f]{64}$/.test(s.witness.exampleHash)
 }catch{return false}
}

export function initialiseWorkflow(s:Skill,p:Observation):Params{
 if(!validWorkflow(s))return {}
 if(s.workflow?.kind==='plan'||s.workflow?.kind==='meter')return {}
 if(s.workflow?.kind==='report'){
  const label=initialPeriod(p,s)
  if(label)return {p1:label}
  return {}
 }
 try{
  safePage(p,s.origin)
  if(startURL(p.url)!==s.entry||p.protectedText||p.unstableURL)return {}
  const v=p.workflow
  if(!v||v.kind!==s.workflow!.kind||v.title!==s.title||!validFrame(v)||v.groups.length!==s.fields.length||
     s.fields.some((f,i)=>v.groups[i].label!==f.label))return {}
  const result:Params={}
  for(const [i,f] of s.fields.entries()){
   const selected=current(v.groups[i])
   const value=f.choices!.length===1?f.choices![0]:selected
   if(value&&f.choices!.includes(value)&&v.groups[i].options.some(o=>o.label===value))result[f.id]=value
  }
  return result
 }catch{return {}}
}

export async function runWorkflow(x:Experience,tab:string,skill:Skill,params:Params):Promise<{page:Observation;proof:string[]}>{
 if(!validWorkflow(skill)||skill.workflow?.kind==='meter'||skill.workflow?.kind==='report'||skill.workflow?.kind==='plan'||skill.origin!==x.origin)throw stale()
 if(!params||Reflect.ownKeys(params).length!==skill.fields.length||
    skill.fields.some(f=>!Object.hasOwn(params,f.id)||!f.choices!.includes(params[f.id])))throw new Stop('请选择已核对的业务选项。','invalid')
 const s={x,tab,entry:skill.entry,kind:skill.workflow!.kind,axes:skill.workflow!.axes,title:skill.title}
 const values=skill.fields.map(f=>params[f.id]),wanted:string[]=[]
 let frame=await settle(s,wanted,false,true)
 const before=frame.view
 for(const value of values)frame=await choose(s,frame,wanted,value)
 const {page,proof}=await finish(s,wanted,before)
 return {page,proof}
}
type Study={view:WorkflowSnapshot;proof:string[];wanted:string[]}
async function practise(s:Session,prior?:Study):Promise<Study>{
 const wanted:string[]=[]
 let frame=await settle(s,wanted,false,true)
 if(s.kind==='filter'&&!frame.view.proof?.length)frame=await settle(s,[],true)
 let before=frame.view
 if(s.kind==='filter'){
  // The initial list itself supplies combinations that the site actually offers.
  const candidates=(before.proof??[]).map(row=>pair(before,row)).filter((v):v is string[]=>!!v)
  const values=candidates.find(v=>!prior||v.some((label,i)=>prior.wanted[i]!==label))
  if(!values)throw noProof()
  for(const label of values)frame=await choose(s,frame,wanted,label)
 }else{
  for(let i=0;i<frame.view.groups.length;i++){
   const g=frame.view.groups[i],options=g.options.map(o=>o.label)
   const selected=current(g),last=prior?.wanted[i]
   let label:string|undefined
   switch(g.axis){
    case 'region':label=prior?options.find(v=>v!==last):selected??options[0];break
    case 'family':
     label=last??options.find(v=>/^(?:计算型|compute(?: optimized)?|计算优化型)$/i.test(norm(v)))??selected??options[0]
     break
    case 'spec':{
     const shared=options.filter(v=>last!==v&&(!prior||prior.view.groups[i].options.some(o=>o.label===v)))
     label=shared.find(v=>v!==selected)??shared[0]
     // With two specs the second region may already show the desired
     // default price. Verify a different live quote before switching back.
     if(prior&&selected===label&&last&&last!==selected&&options.includes(last)&&
       frame.view.groups.length===i+1&&!freshEvidence(s,frame.view)){
      await choose(s,frame,[...wanted],last)
      frame=await settle(s,[...wanted,last],true)
      before=frame.view
      // The deliberate switch back now has a verified baseline of its own.
      s.priorAmounts?.clear()
     }
     break
    }
    case 'period':label=prior?options.find(v=>v!==last):selected??options[0];break
   }
   if(!label)throw stale()
   frame=await choose(s,frame,wanted,label)
  }
 }
 const {view,proof}=await finish(s,wanted,before)
 return {view,proof,wanted}
}

export async function studyWorkflow(x:Experience,first:Observation,fresh:()=>Promise<Trial>):Promise<Skill|undefined>{
 if(first.reportView){
  try{return await studyReport(x,first,fresh)}
  catch(e){
   if(e instanceof Stop&&['stale','conflict','evidence','invalid','wait'].includes(e.code)){
    x.audit('report.declined',{reason:e.code})
    return
   }
   throw e
  }
 }
 if(!first.workflow&&planPage(first)){
  try{return await studyPlan(x,first,fresh)}
  catch(e){
   if(e instanceof Stop&&['stale','conflict','evidence','invalid','wait'].includes(e.code)){
    x.audit('plan.declined',{reason:e.code})
    return
   }
   throw e
  }
 }
 const kind=first.workflow?.kind??(first.workflowOpener==='wk-expand'?'filter':undefined)
 if(!kind)return
 const tabs=new Set<string>(),results:Study[]=[]
 try{
  safePage(first,x.origin)
  const entry=startURL(first.url)
  if(first.protectedText||first.unstableURL||first.url!==entry)return
  for(let i=0;i<2;i++){
   await x.checkpoint()
   x.signal.throwIfAborted()
   x.note('业务核对','act',i?'重开独立页面，换一组条件核对原站结果。':'在独立练习页核对可选择的业务条件。')
   const trial=await fresh()
   try{
    if(!trial.tab||trial.tab==='current'||tabs.has(trial.tab))return
    tabs.add(trial.tab)
    const prior=results[0],reference=prior?.view??first.workflow
    const session={x,tab:trial.tab,entry,kind,title:reference?.title,axes:reference?.groups.map(g=>g.label)}
    matches(session,trial.page)
    results.push(await practise(session,prior))
    x.audit('workflow.trial',{kind,completed:results.length,fields:results.at(-1)!.wanted.length})
   }finally{await trial.close()}
  }
  const [a,b]=results
  if(digest(a.wanted)===digest(b.wanted)||digest(a.proof)===digest(b.proof)||
    kind==='estimate'&&amountKey(a.proof.at(-1)!)===amountKey(b.proof.at(-1)!))return
  const fields:ParamView[]=a.view.groups.map((group,i)=>{
   const other=b.view.groups[i]
   const choices=group.options.map(o=>o.label).filter(v=>other.options.some(o=>o.label===v)&&
     (group.axis!=='family'||v===a.wanted[i]))
   return {id:'p'+(i+1),label:group.label,kind:'select',required:true,choices}
  })
  if(fields.some((f,i)=>!f.choices!.includes(a.wanted[i])||!f.choices!.includes(b.wanted[i])))return
  const {family,marker,...manual}=descriptor(x.origin,entry,a.view.title,kind,fields)
  const now=Date.now()
  const skill:Skill={...manual,format:2,steps:[],uses:0,failures:0,created:now,verified:now,businessFit:true,
   witness:{family,marker,channel:'output',exampleHash:digest([a.proof,b.proof])}}
  if(!validWorkflow(skill))return
  x.note('业务核对','verify','两次独立练习已核对不同的原站结果。')
  return skill
 }catch(e){
  if(e instanceof Stop&&['stale','conflict','evidence','invalid','wait'].includes(e.code)){
   x.audit('workflow.incomplete',{kind,completed:results.length,reason:e.code})
   return
  }
  throw e
 }
}
