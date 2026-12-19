import {businessGoal,hasBusinessArea,shouldRevisitHome,studyBusinesses,discoveryPage} from './business-study.js'
import {visitEntry} from './entry-reading.js'
import {extendCatalogue,hasSharedCatalogue} from './catalog-extension.js'
import {chooseSource} from './source-choice.js'
import {readSection,sectionCandidate,waitForSection} from './section-lookup.js'
import {tableOptions} from './table-lookup.js'
import {tableCandidate,tableAttempts,readTable,waitForTable,type VerifiedVisits} from './table-manual.js'
import {catalogues} from './public-catalogue.js'
import {publicLookup} from './public-lookup.js'
import {deniedNotice,verificationNotice} from '../shared/protocol.js'
import type { Observation, Progress } from '../shared/protocol.js'
import {type Experience,type LearningPurpose,type LearningEvents,type Attempt,type Pass,type Skill,type Step,Stop,stopped,message} from './types.js'
import {showImmediate,studyServices,type Services} from './services.js'
import {practiceWindows} from './slots.js'
import {learningTarget} from './priorities.js'
import {capture,discover,think,bool,object} from './mind.js'
import {closeTrial,delay,observe,openTrial,trialEntry,startURL,stateKey,taskKey,titleOf,routeId,landingStamp} from './observe.js'
import {appendSteps,cleanName,playSteps,toPass,verifiedSkill,pinTextMode,directConversion} from './plans.js'
import {verifyPractice} from './evidence.js'
import {safeText,digest,norm} from './observe.js'

interface Pool {
  routes:Map<string,'closed'|'retry'|Promise<void>>
  knownPaths:Set<string>
  prefixes:Map<string,{visits:number;retried:boolean}>
  assess:boolean
  business?:Services
  reviewed?:Promise<void>
  focus?:string
  firstMatch?:boolean
  visited:Set<string>
  hints:string[]
  ids:Set<string>
  count:number
}
const maxDepth=4
async function reserve(pool:Pool,a:Attempt,end:boolean){
 const base=taskKey(a.entry,a.steps)
 // A requested, independently checked output may share its entire interaction
 // with another task. Reserve the route once per purpose and compare semantics before saving.
 if(end&&pool.focus&&pool.knownPaths.has(base))a.outcome=digest(['outcome',norm(pool.focus)]).slice(0,16)
 const path=taskKey(a.entry,a.steps,a.outcome)
 // Two functions can share a gateway. Allow a second independent look
 // without letting workers revisit the same prefix indefinitely.
 if(!end){
  const prefix=pool.prefixes.get(path)??{visits:0,retried:false}
  if(prefix.visits>=2)throw new Stop('已经检查过这条入口，尝试其他路径。','conflict')
  prefix.visits++
  pool.prefixes.set(path,prefix)
  return (retry:boolean)=>{
   if(retry&&!prefix.retried){prefix.visits--;prefix.retried=true}
  }
 }
 // A simultaneous proposal can reuse its own budget if the first window
 // never becomes ready. Wait only for entry, never for actions or verification.
 let state=pool.routes.get(path)
 while(state instanceof Promise){await state;state=pool.routes.get(path)}
 if(state==='closed')throw new Stop('本轮已检查过这条路径。','conflict')
 let wake!:()=>void
 pool.routes.set(path,new Promise<void>(resolve=>{wake=resolve}))
 return (retry:boolean)=>{
  if(retry&&state!=='retry')pool.routes.set(path,'retry')
  else{
   pool.routes.set(path,'closed')
   pool.hints.push(a.title+' · '+a.steps.map(s=>s.anchor.label).join(' / ').slice(0,90))
  }
  wake()
 }
}
async function practice(x:Experience,pool:Pool,start:Observation,picture:string|undefined,index:number,peers:number,worker:number){
 const agent='Agent '+worker
 const task:Attempt={agent,title:'',origin:x.origin,entry:startURL(start.url),steps:[],fields:[],examples:[{},{}],summary:''}
 const branch=new Set<string>()
 let live=start,tab:string|undefined,initial=start,form:Observation|undefined
 x.note(agent,'plan','根据可见入口选择有用的操作')
 try{
  for(let depth=0;depth<maxDepth;depth++){
   const key=stateKey(live)
   if(branch.has(key)&&!(task.steps.length===1&&task.steps[0].anchor.embedded==='category'))throw new Stop('已返回同一页面，跳过循环路径。')
   branch.add(key)
   x.audit('state',{state:key,agent,depth,shared:pool.visited.has(key)})
   pool.visited.add(key)
   const idea=await discover(x,agent,index,peers,live,task.title,pool.hints,depth===0?picture:undefined,pool.focus,pool.business)
   if(!idea.steps.length)throw new Stop('当前分支没有找到可核对的操作。','invalid',false,'no-operation')
   task.title=cleanName(idea.title)
   task.summary=safeText(idea.summary,115)
   const previous=task.steps.slice()
   const steps=appendSteps(task,idea,live)
   let detail:Step|undefined
   if(idea.openRecord){
    const query=steps[0],submit=steps[1]
    if(!idea.end||task.fields.length!==1||steps.length!==2||query.kind!=='fill'||query.anchor.role!=='search'||!query.field||
        !(submit.kind==='enter'||submit.kind==='click'&&submit.anchor.role==='button')||task.steps.length>=10)
     throw new Stop('详情查询需要一个明确的搜索框和提交入口。')
    const en=x.config.language==='en'
    const label=pool.firstMatch?(en?'First matching title':'第一条匹配的标题'):(en?'Unique exact title':'唯一匹配的标题')
    detail={kind:'click',page:'',anchor:{role:'link',label,recordField:query.field,...(pool.firstMatch?{firstMatch:true}:{})}}
    task.steps.push(detail)
   }
   if(!tab&&idea.end&&(!task.fields.length||steps.length<2&&!directConversion(task)&&!publicLookup(task)))throw new Stop('只找到单步入口，未加入多步技能。')
   const finishOpening=await reserve(pool,task,idea.end)
   if(!tab){
    let retry=false
    try{
     tab=await openTrial(x,task.entry)
     initial=await trialEntry(x,tab,steps[0])
     task.landing=landingStamp(task.entry,initial.url)
     live=initial
    }catch(e){
     retry=e instanceof Stop&&(e.code==='wait'||e.code==='stale')
     if(tab){await closeTrial(x,tab);tab=undefined}
     throw e
    }finally{finishOpening(retry&&!x.signal.aborted)}
   }else{
    // A prior step already ran. A missing reply cannot authorize repeating it.
    finishOpening(false)
    // The reasoning step may have lasted longer than the page's render cycle.
    // Resolve the already chosen semantic anchor again on a fresh observation.
    live=await trialEntry(x,tab,steps[0])
   }
   x.note(agent,'act','练习「'+task.title+'」')
   live=await playSteps(x,tab,live,steps,task.examples[0],(step,_i,page)=>{
    pool.count++
    if(step.kind==='fill'||step.kind==='select'||step.anchor.filterField||step.anchor.catalogueField)form=page
    if(step.anchor.multiline&&!task.steps.some(s=>s.kind==='select'||s.anchor.filterField))pinTextMode(step,page)
   },false,previous)
   if(detail){
    detail.page=routeId(live.url)
    form=live
    live=await playSteps(x,tab,live,[detail],task.examples[0],()=>{pool.count++},false,[...previous,...steps])
   }
   if((pool.focus||pool.assess)&&!task.fields.length&&task.steps.at(-1)?.anchor.role==='link'){
    if(pool.focus&&live.settling&&!live.tables?.length&&(live.sections?.length??0)<3)live=await waitForTable(x,tab,live)
    const handbooks:Attempt[]=[]
    for(const option of tableOptions(live)){
     const proposal=tableCandidate(initial,task.steps,agent,x.config.language==='en',option)
     if(proposal&&proposal.entry===task.entry){
      proposal.title=cleanName(proposal.title)
      handbooks.push(proposal)
     }
    }
    const purpose=pool.focus||task.title
    if((live.sections?.length??0)>=3){
     const candidate=await sectionCandidate(x,initial,task.steps,agent,purpose,live)
     if(candidate&&candidate.entry===task.entry)handbooks.push(candidate)
    }
    const available=handbooks.filter(a=>!pool.routes.has(taskKey(a.entry,a.steps,a.outcome)))
    const selected=await chooseSource(x,agent,purpose,available)
    if(selected){
     const key=taskKey(selected.entry,selected.steps,selected.outcome)
     if(!pool.routes.has(key)){
      pool.routes.set(key,'closed')
      const read=selected.section?readSection:readTable
      return {task:selected,pass:read(selected,initial,live,selected.examples[0])}
     }
    }
   }
   if(idea.end){
    if(task.fields.length===0||task.steps.length<2&&!directConversion(task)&&!publicLookup(task))throw new Stop('未发现需要换参的多步功能。')
    return {task,pass:toPass(form??initial,live,task.fields,task.examples[0],task.steps)}
   }
   x.note(agent,'observe','继续查看「'+titleOf(live)+'」')
  }
  throw new Stop('已到本次学习深度，保留原页面。')
 }finally{if(tab)await closeTrial(x,tab)}
}
export async function trial(x:Experience,task:Attempt,update:()=>void,opened?:(stamp:string|undefined)=>void,sample:0|1=1){
 const tab=await openTrial(x,task.entry)
 try{
  if(task.section&&!task.steps.length){
   const initial=await waitForSection(x,tab,await observe(x,tab),task)
   return readSection(task,initial,await observe(x,tab),task.examples[sample])
  }
  const initial=await trialEntry(x,tab,task.steps[0])
  opened?.(landingStamp(task.entry,initial.url))
  let form:Observation|undefined
  const values=task.examples[sample]
  const to=await playSteps(x,tab,initial,task.steps,values,(s,_i,page)=>{update();if(s.kind==='fill'||s.kind==='select'||s.anchor.filterField||s.anchor.recordField||s.anchor.catalogueField)form=page})
  if(task.section)return readSection(task,initial,await waitForSection(x,tab,to,task),values)
  if(task.table)return readTable(task,initial,await waitForTable(x,tab,to,task.table),values)
  return toPass(form??initial,to,task.fields,values,task.steps)
 }finally{await closeTrial(x,tab)}
}
async function verify(x:Experience,pool:Pool,first:Pass,task:Attempt){
 const label='复验 '+task.agent.split(' ').at(-1)
 x.note(label,'verify','新标签换参复测「'+task.title+'」')
 const second=await trial(x,task,()=>{pool.count++},stamp=>{if(task.landing!==stamp)delete task.landing})
 x.note(label,'verify','对照两次原站结果')
 const witness=await verifyPractice(x,label,task.title,first,second,pool.focus,undefined,task.section||publicLookup(task)?task.fields[0].choices:undefined)
 const s=verifiedSkill(task,witness)
 await relevance(x,pool,label,s)
 return s
}
async function relevance(x:Experience,pool:Pool,label:string,s:Skill){
 if(pool.assess){
  await pool.reviewed
  x.signal.throwIfAborted()
  const site=pool.business
  s.businessFit=false
  if(site?.reviewed&&site.position){
   try{
    const check=await think<{relevant:boolean}>(x,label,'relevance',[
     'Independently review customer-service relevance. Is the verified task a practical, common need of this site’s intended audience? Judge the actual output, not just a shared word or the presence of a link. A general site search alone is not enough unless finding records is core to this service. A narrow technical detail may matter to expert visitors. Reject irrelevant promotional or incidental features.',
     JSON.stringify({site:site.position,audience:site.audience,needs:site.items.map(t=>t.title),
      actual:{title:s.title,summary:s.summary,fixedScope:s.section?s.fields[0]?.hint:undefined,inputs:s.fields.map(f=>f.label),available:s.section||publicLookup(s)?s.fields[0].choices:undefined,proof:s.witness.marker}})
    ].join('\n'),object({relevant:bool}))
    s.businessFit=check.relevant===true
   }catch(e){if(stopped(e)||x.signal.aborted)throw e}
  }
  x.audit('task.relevance',{id:s.id,reviewed:!!site?.reviewed,matched:s.businessFit})
 }
 return s
}

/** Check a second functional route against the tasks already verified on this origin.
 * Only generic names and verification rules are needed, never examples or user values. */
async function distinct(x:Experience,s:Skill,prior:Skill[]){
 if(!prior.length)return true
 const summary=(item:Skill)=>({goal:item.title,inputs:item.fields.map(f=>f.label),quantity:item.steps.find(t=>t.anchor.embedded==='category')?.anchor.label,constraints:item.steps.filter(t=>t.field).map(t=>t.anchor.filterField?'Named filter '+t.anchor.group:t.anchor.role),purpose:item.summary,proof:item.witness.marker})
 if(prior.some(t=>norm(t.title)===norm(s.title)))return false
 const answer=await think<{distinct:boolean}>(x,'Relay','compare',[
  'Compare the public tasks by the end result a person gets. Are the inputs and output relation of the candidate substantially different from every saved task?',
  'Treat mirrored forms, aliases, synonyms, an extra optional field, the order of entering fields, different page positions, just changing parameters, or the same arithmetic in a different wording as duplicates.',
  'If a search by text and a structured lookup by required categorical filters impose different, non-interchangeable constraints on the results, these are distinct questions even if their result format and output measures coincide. A change to a value inside the same filter or an extra optional sort alone is not distinct.',
  'If two measurement tasks have different non-interchangeable physical quantities and incompatible unit menus, they are distinct functions. A pair of units within one quantity is just parameters.',
  'Different outputs or an inverse operation with different known and unknown fields can be distinct. Reading a different substantive property on the same detail page is valid if the saved task does not already return it. A different form or different title alone is insufficient. If uncertain return false.',
  JSON.stringify({candidate:summary(s),saved:prior.slice(0,24).map(summary)})
 ].join('\n'),object({distinct:bool}))
 return answer.distinct===true
}

export async function learn(x:Experience,purpose:LearningPurpose,events:LearningEvents){
 const workers=x.config.parallel
 const assess=purpose.kind==='discovery'
 const follow=purpose.kind==='followUp'?purpose:undefined
 const focus=follow?.focus
 const request=follow?businessGoal(follow.originalRequest):undefined
 const goal=request==='blocked'?undefined:request
 const present=events.present??(()=>{})
 const progress:Progress={agents:workers,started:Date.now(),actions:0,elapsedMs:0,verified:0,log:[]}
 const pool:Pool={
  assess,focus,firstMatch:follow?.firstMatch,routes:new Map(),knownPaths:new Set(),
  prefixes:new Map(),hints:[],count:0,ids:new Set(events.known.map(s=>s.id)),visited:new Set()
 }
 for(const skill of events.known){
  pool.knownPaths.add(taskKey(skill.entry,skill.steps))
  pool.routes.set(taskKey(skill.entry,skill.steps,follow?skill.outcome:undefined),'closed')
  pool.hints.push(skill.title+' · '+skill.steps.map(s=>s.anchor.label).join(' / ').slice(0,90))
 }
 const notify=()=>{
  progress.elapsedMs=Date.now()-progress.started
  progress.actions=pool.count
  events.progress({...progress,log:[...progress.log]})
 }
 let openingAttempts=0,openingTimeouts=0
 let halt:Stop|undefined
 const xp:Experience={...x,browser:async(request,signal)=>{
   if(halt&&request.op!=='close')throw halt
   if(request.op!=='open'){
    try{
     const reply=await x.browser(request,signal)
     if(reply.page?.denied)throw new Stop(deniedNotice,'verification')
     if(reply.page?.verification)throw new Stop(verificationNotice,'verification')
     return reply
    }catch(e){
     if(e instanceof Stop&&e.code==='verification')halt=e
     throw e
    }
   }
   openingAttempts++
   try{
    const reply=await x.browser(request,signal)
    if(!reply.tab||reply.tab==='current')openingTimeouts++
    return reply
   }catch(e){
    if(e instanceof Stop&&e.code==='wait')openingTimeouts++
    throw e
   }
 },note:(agent,kind,text)=>{
   progress.log.unshift({agent,kind,text,at:Date.now()})
   progress.log.length=Math.min(progress.log.length,38)
   notify()
 }}
 const windows=practiceWindows(xp.browser,workers,x.signal)
 xp.browser=windows.regular
 let first=await observe(xp)
 let discovered=first
 let shown=false
 const show=()=>{
  if(!shown&&assess)
   shown=showImmediate(xp,first,present,progress.started)
 }
 if(assess&&!x.config.vision){
  events.interactive?.()
  show()
 }
 if((assess||goal)&&first.settling){
  const count=first.controls.length
  // An early header can remain usable while a catalogue or payment-free
  // service form is still rendering. Never read a tab after handing it back.
  for(const ms of [200,380,570,680,810]){
   if(!first.settling||events.detached?.())break
   await delay(ms,x.signal)
   if(events.detached?.())break
   await xp.checkpoint()
   if(events.detached?.())break
   let nextPage:Observation
   try{nextPage=await observe(xp)}catch(e){
    if(events.detached?.()&&!stopped(e)&&!halt)break
    throw e
   }
   if(nextPage.url!==first.url)throw new Stop('页面在载入时跳转，请在新页面开始学习。','conflict')
   discovered=discoveryPage(discovered,nextPage,x.origin)
   first=nextPage
   if(!x.config.vision)show()
  }
  xp.audit('page.settled',{ms:Date.now()-progress.started,initial:count,controls:first.controls.length})
 }
 if(assess)xp.audit('page.context',{controls:first.controls.length,catalogues:catalogues(first).length,entries:first.businessEntries?.length??0,compact:first.width<1080})
 // A proposed label cannot override the original request. Never race an
 // explicit workflow against unrelated sections or general exploration.
 const area=hasBusinessArea(discovered)||(assess||!!goal)&&shouldRevisitHome(first)
 const focusedArea=area&&!!follow&&(!!request||!!businessGoal(follow.focus)||
  !first.controls.length&&(first.sections?.length??0)<2)
 const picture=events.detached?.()||focusedArea?undefined:await capture(xp)
 if(!assess||x.config.vision)events.interactive?.()
 let completeReview=()=>{}
 if(assess)pool.reviewed=new Promise<void>(resolve=>{completeReview=resolve})
 const business=assess?studyServices(xp,first,(s,p)=>{
   if(!s.instant)pool.business=s
   if(s.reviewed)completeReview()
   present(s,p)
  },()=>{pool.count++;notify()},shown,learnLookups).catch(e=>{
   if(e instanceof Stop&&e.code==='verification')halt=e
   xp.audit('business.declined',{code:e instanceof Stop?e.code:'other'})
  }).finally(()=>completeReview()):undefined
 xp.note('Relay','observe','已识别 '+first.controls.length+' 个控件，分配探索范围')
 const wants=follow?1:learningTarget(first), maxTrials=follow?Math.min(4,Math.max(2,workers)):4, begin=Date.now()
 let next=0,active=0,fatal:Stop|undefined
 const results:Skill[]=[]
 const relevant=(s:Skill)=>assess?s.businessFit===true:s.businessFit!==false
 const useful=()=>results.filter(relevant).length
 const full=()=>useful()>=wants||results.length>=wants+2
 // Only acceptance is serialized. Independent observations and trials run in parallel.
 let saving=Promise.resolve()
 async function accept(s:Skill,task:Attempt){
  const {agent}=task
  const check=saving.then(async()=>{
   await xp.checkpoint()
   if(pool.ids.has(s.id))throw new Stop('相同技能已经验证过。','conflict')
   if(full()||!relevant(s)&&results.length-useful()>=2)return
   if(!await distinct(xp,s,[...results,...events.known])){
    xp.audit('task.duplicate',{agent})
    throw new Stop('这项操作与已学功能相同，继续寻找其他用途。','conflict')
   }
   await xp.checkpoint()
   x.signal.throwIfAborted()
   events.accept(s)
   pool.ids.add(s.id)
   results.push(s)
   progress.verified++
   // The optional engineering trace compares a new public value with the two
   // agent-selected samples without persisting any practice or user values.
   const [trialOne,trialTwo]=task.examples.map(sample=>digest(s.fields.map(f=>sample[f.id])))
   xp.audit('skill.verified',{id:s.id,entryHash:digest(s.entry),trialOne,trialTwo,practiceDistinct:true,version:s.version,steps:s.steps.length,fields:s.fields.length,ms:Date.now()-progress.started})
   xp.note(agent,'success','已核对「'+s.title+'」')
  })
  saving=check.catch(()=>{})
  await check
 }
 // A stable menu at a verified destination is an opportunity to go
 // deeper. The route itself is never used as proof of the task result.
 let catalogStarted=false
 const room=()=>!full()&&!fatal&&!halt&&pool.count<32&&Date.now()-begin<135_000
 async function learnCatalogue(v:VerifiedVisits,agent:string){
  if(!room()||catalogStarted||!hasSharedCatalogue(...v.pages))return
  const label=agent+' · 目录'
  try{
   const task=await extendCatalogue(xp,first,v,label)
   if(!task||!room()||catalogStarted)return
   const key=taskKey(task.entry,task.steps,task.outcome)
   if(pool.routes.has(key))return
   // Claim one extension for this learning session. Two fresh trials
   // must fit the action budget before entering a third-level page.
   if(pool.count+task.steps.length*2>32)return
   catalogStarted=true
   pool.routes.set(key,'closed')
   xp.note(label,'act','沿已核对的入口查看不同选项的详情')
   const one=await trial(xp,task,()=>{pool.count++},stamp=>{task.landing=stamp},0)
   await xp.checkpoint()
   if(full())return
   const s=await verify(xp,pool,one,task)
   if(s.businessFit)await accept(s,task)
  }catch(e){
   if(stopped(e)||x.signal.aborted||e instanceof Stop&&e.code==='verification')throw e
   xp.audit('catalogue.declined',{code:e instanceof Stop?e.code:'other'})
   xp.note(label,'skip','保留入口指引，未核实目录详情')
  }
 }
 async function learnLookups(v:VerifiedVisits,agent:string){
  await learnSources(v,agent)
  if(!full())await learnCatalogue(v,agent)
 }
 async function learnSources(v:VerifiedVisits,agent:string){
  const reviewer=agent+' · 表格复核'
  for(const {task,first:one,second:two,request} of tableAttempts(first,v,reviewer,x.config.language==='en')){
   if(full())break
   await xp.checkpoint()
   try{
    xp.note(reviewer,'verify','核对两组公开行列条件与原站数值')
    const witness=await verifyPractice(xp,reviewer,task.title,one,two,undefined,undefined,undefined,request)
    if(witness.channel!=='output'||witness.family!=='lookup')continue
    task.title=cleanName(task.title)
    const skill=verifiedSkill(task,witness)
    await relevance(xp,pool,reviewer,skill)
    if(!skill.businessFit)continue
    await accept(skill,task)
   }catch(e){
    if(x.signal.aborted||!(e instanceof Stop)||!['evidence','invalid','stale','conflict'].includes(e.code))throw e
    xp.audit('table.declined',{code:e.code})
   }
  }
  const [a,b]=v.pages
  if(full()||!a.sections?.length||!b.sections?.length)return
  const reader=agent+' · 服务资料复核'
  try{
   const task=await sectionCandidate(xp,first,v.steps,reader,v.request,a,b)
   if(!task||full())return
   xp.note(reader,'verify','核对不同服务项目对应的原文')
   const one=readSection(task,first,a,task.examples[0])
   const two=readSection(task,first,b,task.examples[1])
   const witness=await verifyPractice(xp,reader,task.title,one,two,pool.focus,undefined,task.fields[0].choices)
   const skill=verifiedSkill(task,witness)
   await relevance(xp,pool,reader,skill)
   if(pool.focus||skill.businessFit)await accept(skill,task)
  }catch(e){
   if(x.signal.aborted||!(e instanceof Stop)||!['evidence','invalid','stale','conflict'].includes(e.code))throw e
   xp.audit('section.declined',{code:e.code})
  }
 }
 async function readEntry(){
  if((!business&&!pool.focus)||(first.sections?.length??0)<2||!room())return
  const agent='当前页面'
  try{
   const pages=await visitEntry(xp,first,room)
   if(!pages||!room())return
   xp.note(agent,'observe','已在两个独立窗口找到相同的公开资料')
   xp.audit('entry.read',{visits:2})
   const request=pool.focus||pool.business?.position||titleOf(first)
   await learnSources({steps:[],request,pages},agent)
  }catch(e){
   if(e instanceof Stop&&e.code==='verification')halt=e
   if(stopped(e)||x.signal.aborted)throw e
   xp.audit('entry.declined',{code:e instanceof Stop?e.code:'other'})
  }
 }
 async function run(worker:number){
  for(let offset=0;;offset++){
   await xp.checkpoint()
   if(full()||fatal||Date.now()-begin>135_000)break
   const index=x.config.scheduler==='partition'?worker-1+offset*exploratory:next++
   if(index>=maxTrials||pool.count>=32)break
   // Do not start more speculative work when enough distinct branches are in flight.
   if(index>=exploratory&&active+useful()>=wants)break
   active++
   try{
    // Preserve an independent first wave. Give one later explorer the
    // actual service review before it spends the last branch on a portal.
    if(index===maxTrials-1&&!pool.focus&&pool.reviewed&&!pool.business?.reviewed&&
      first.controls.filter(c=>c.role==='link'&&c.href&&!c.risky).length>=3){
     await pool.reviewed
     await xp.checkpoint()
     if(!room())break
    }
    const attempt=await practice(xp,pool,first,picture,index,exploratory,worker)
    const s=await verify(xp,pool,attempt.pass,attempt.task)
    await accept(s,attempt.task)
   }catch(e){
    if(stopped(e)||x.signal.aborted)throw e
    if(e instanceof Stop&&(e.code==='model'||e.code==='verification'))fatal=e
    xp.note('Agent '+worker,'skip',message(e).slice(0,115))
    const reason=e instanceof Stop?e.reason:undefined
    xp.audit('branch.skip',{worker,code:e instanceof Stop?e.code:'error',...(reason?{reason}:{})})
   }finally{active--}
  }
 }
 const deep=area&&(!follow||!!goal)
 if(deep)windows.reserve()
 const businessTrial:Experience={...xp,browser:async(req,signal)=>{
  const result=await windows.business(req,signal)
  if((req.op==='act'||req.op==='study')&&req.tab!=='current'){
   pool.count++
   notify()
  }
  return result
 }}
 const workflow=deep?studyBusinesses(businessTrial,discovered,events.known,async skill=>{
  await xp.checkpoint()
  if(halt)throw halt
  if(pool.ids.has(skill.id))return
  events.accept(skill)
  pool.ids.add(skill.id)
  results.push(skill)
  progress.verified++
  xp.audit('workflow.verified',{id:skill.id,version:skill.version,fields:skill.fields.length,ms:Date.now()-progress.started})
  xp.note('独立复核','success','已用两组条件核对「'+skill.title+'」')
 },goal).finally(windows.release):undefined
 const direct=!follow&&(!!first.meterLanding||!!first.reportView||!!first.workflow||first.workflowOpener==='wk-expand')
 // Only open-ended discovery can substitute another operation after a
 // visible filter fails verification.
 const exploratory=focusedArea?0:deep?1:workers
 const done=await Promise.allSettled([
  ...Array.from({length:exploratory},async(_,i)=>{if(!direct||!(await workflow))await run(i+1)}),
  ...(business?[business]:[]),...(workflow?[workflow]:[]),...(focusedArea?[]:[readEntry()])
 ])
 if(x.signal.aborted||done.some(r=>r.status==='rejected'&&stopped(r.reason)))throw new Stop('学习已停止。','cancel')
 if(halt)throw halt
 const reviewed=pool.business?.reviewed?pool.business:undefined
 if(fatal&&!results.length&&!reviewed?.items.length)throw fatal
 const rejected=done.find(r=>r.status==='rejected')
 if(rejected?.status==='rejected'&&!results.length)throw rejected.reason
 if(!results.length&&!reviewed?.items.length&&openingAttempts>0&&openingTimeouts===openingAttempts)
  throw new Stop('独立练习窗口未能打开。请检查网络，重启 Relay 后再学一次。已保存的手册未受影响。','wait')
 xp.audit('learn.end',{ms:Date.now()-progress.started,actions:pool.count,decisions:pool.routes.size,verified:results.length,states:pool.visited.size,services:reviewed?.items.length??0,paths:reviewed?.items.filter(t=>t.route).length??0,workers,scheduler:x.config.scheduler,focused:!!follow,purpose:purpose.kind})
 notify()
 return results
}
