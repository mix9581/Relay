import {randomUUID} from 'node:crypto'
import {digest} from '../core/observe.js'
import {activities,activityNames,actionNames,facets,facetNames,signals,type Activity,type Behavior,type Frequency,type MemoryAction} from '../shared/activity.js'
import type {Skill} from '../core/types.js'
import {canChooseReference,isArticleSearch} from './dialogue.js'
import type {HabitPreview,LocalPage,LocalTopic,SkillView,TrailItem,UiCommand,UiState} from '../shared/protocol.js'
import {localCommand,localTopic} from '../shared/local-assistance.js'
import {periodKey} from '../shared/report.js'
import {businessDomain} from '../shared/business-taxonomy.js'
import type {ActivityStore} from './activity-store.js'

const minute=60_000
type LocalHelp=Extract<UiCommand,{kind:'localHelp'}>
type HelpCase={page:string;at:number;activity:Activity;caseId:string}
type LocalContext={
 page:LocalPage;ticket:number
 entry?:{at:number;topic:LocalTopic}
 ack?:UiState['localAck']
 request?:Pick<LocalHelp,'topic'|'issue'>&{caseId:string;handed?:true;rated?:true;at:number}
}
const human=new Set(['open','select','fill','back','invalid','dwell','retry','attempt','complete','help','cancel','leave'])
const completed=(kind:Behavior['kind'])=>kind==='complete'||kind==='verified'
const hostLookup=(activity:Activity)=>activity==='articleSearch'||activity==='referenceLookup'
function helpEvent(activity:Activity,facet:Behavior['facet'],kind:'help'|'handoff'):Behavior{
 if(activity==='referenceLookup')return {activity,facet:'details',kind}
 return {activity:activity==='report'&&facet==='period'?'data':activity,facet,kind}
}
function valid(b:Behavior|undefined):b is Behavior{
 return !!b&&typeof b.activity==='string'&&Object.hasOwn(activities,b.activity)&&
  typeof b.facet==='string'&&Object.hasOwn(facets,b.facet)&&signals.includes(b.kind)
}
// A preview requires a structured signal from a recognized public workspace.
function previewHint(b:Behavior|undefined){
 return !!b&&Object.keys(b).length===3&&b.kind==='open'&&(
  b.activity==='quote'&&b.facet==='cost'||b.activity==='eventSearch'&&(b.facet==='filter'||b.facet==='entry')||
  b.activity==='data'&&b.facet==='period'||b.activity==='subscription'&&b.facet==='cost')
}
export function taskActivity(s:Pick<SkillView,'workflow'|'articles'|'referenceChoices'>|Skill):Activity|undefined{
 const workflow='steps' in s?s.workflow?.kind:s.workflow
 if(workflow==='estimate'||workflow==='meter')return 'quote'
 if(workflow==='filter')return 'eventSearch'
 if(workflow==='plan')return 'subscription'
 if(workflow==='report')return 'data'
 if('steps' in s?isArticleSearch(s):s.articles===true)return 'articleSearch'
 if('steps' in s?canChooseReference(s):s.referenceChoices===true)return 'referenceLookup'
}
function match(s:Pick<UiState,'skills'>,activity:Activity){
 // A matching noun in a guide, lookup or generic result is not a business outcome.
 const choices=s.skills.filter(item=>item.status==='ready'&&(taskActivity(item)===activity||
  activity==='report'&&item.workflow==='report'&&item.canExport))
 return choices.length===1?choices[0]:undefined
}
const steps:Partial<Record<Behavior['kind'],string>>={
 open:'进入',select:'选择',fill:'填写',back:'回到',invalid:'校验未通过',dwell:'停留在',retry:'重试',
 attempt:'尝试办理',complete:'网页显示完成',cancel:'取消',leave:'离开',verified:'已核验',unconfirmed:'结果未确认',review:'待核对',failed:'未能完成'
}
function phrase(b:Behavior,en:boolean){
 if(en)return actionNames[b.kind][1]+' · '+facetNames[b.facet]
 return [steps[b.kind],facets[b.facet]].filter(Boolean).join(' · ')
}
const tally=(count:number,en:boolean)=>en?' · '+count+' delegated':' · 其中 '+count+' 次由 Relay 代办'
function personalHabits(state:UiState,ranked:Frequency[]):UiState['habit']{
 ranked=ranked.filter(item=>item.activity!=='referenceLookup')
 if(!ranked.length)return
 const en=state.settings.language==='en'
 const current={skills:state.skills.filter(skill=>!skill.offPage)}
 const exportItem=ranked.find(item=>item.activity==='report'&&item.periodic)
 const exportTask=exportItem?match(current,'report'):undefined
 function preview(item:Frequency,skill?:SkillView):HabitPreview{
  const basis=en?item.count+' verified sessions on '+item.days+' days':item.count+' 次独立办理成功记录，分布在 '+item.days+' 天'
  const source=item.assistant?tally(item.assistant,en):''
  const pattern=item.periodic?(en?' · At least 3 consecutive months':' · 连续至少三个月有完成记录'):''
  const label=en?activityNames[item.activity]:activities[item.activity]
  const title=item.activity==='report'?(en?'Export a report':activities.report):
   item.activity==='articleSearch'?label:skill?.title??label
  const monthExport=item.activity==='report'&&item.periodic&&skill?.workflow==='report'&&skill.canExport===true&&
   skill.fields.length===1&&skill.fields[0].choices?.filter(value=>periodKey(value)==='month').length===1&&
   current.skills.filter(k=>k.workflow==='report'&&k.status==='ready').length===1
  return {title,basis:basis+source+pattern,...(skill?{id:skill.id}:{}),...(monthExport?{monthExport:true as const}:{})}
 }
 const selected=new Map<string,HabitPreview>()
 for(const item of ranked){
  const skill=match(current,item.activity)
  if(!skill?.id||selected.has(skill.id))continue
  // An eligible export keeps its own rank and evidence, even when metrics are more frequent.
  if(item.activity==='data'&&exportItem&&skill.id===exportTask?.id&&preview(exportItem,exportTask).monthExport)continue
  selected.set(skill.id,preview(item,skill))
  if(selected.size===3)break
 }
 const [first,...others]=selected.values()
 if(!first)return preview(ranked[0])
 return others.length?{...first,others}:first
}
function probable(trail:TrailItem[]):Behavior|undefined{
 for(const item of trail.slice().reverse()){
  const activity=item.label&&businessDomain(item.label)
  if(activity)return {activity,facet:'entry',kind:'open'}
 }
}

/** Each native connection is one tab. The opaque scope never grants access to another site's history. */
export class ContextMemory{
 private scope?:string
 private ticket?:number
 private session=randomUUID()
 private last=0
 private timeline:{at:number;page:string;b:Behavior;actor:'person'|'assistant'}[]=[]
 private focus?:HelpCase&Pick<Behavior,'facet'>&{confirmed:boolean;handed:boolean;finished:boolean}
 private personal?:HelpCase
 private habits?:Frequency[]
 private local?:LocalContext
 constructor(private store:ActivityStore|undefined,private origin:string){}
 private forget(){
  this.local=undefined
  this.focus=undefined
  this.personal=undefined
  this.timeline=[]
  this.habits=undefined
  this.session=randomUUID()
  this.last=0
 }
 private rotate(ticket?:number){
  this.forget()
  this.ticket=ticket
  this.scope=ticket?randomUUID():undefined
 }
 private active(now=Date.now()){
  if(this.last&&(now-this.last>=30*minute||now<this.last))this.forget()
  if(this.focus&&(now<this.focus.at||now-this.focus.at>=10*minute))this.dismissHelp()
  if(this.personal&&(now<this.personal.at||now-this.personal.at>=10*minute))this.personal=undefined
  this.timeline=this.timeline.filter(item=>now>=item.at&&now-item.at<10*minute)
 }
 sync(state:UiState,allowed:boolean){
  if(state.localOnly==='protected')return this.localPage(state,false)
  state.localAck=undefined
  state.localHistory=undefined
  state.localRecording=undefined
  if(this.local)this.rotate()
  const available=allowed&&!!this.store
  const ticket=available?this.store?.ticket(this.origin):undefined
  if(this.ticket!==ticket||!available&&state.activityEnabled!==undefined){
   this.rotate(ticket)
   state.contextHelp=undefined
   state.handoff=undefined
   state.activityReport=undefined
  }
  state.activityEnabled=available?!!ticket:undefined
  state.activityScope=this.scope
  state.habit=undefined
  if(!ticket||!this.store)return
  const offer=this.focus
  this.active()
  if(!this.focus&&(offer||state.contextHelp?.confidence==='observed'))state.contextHelp=undefined
  if(!this.habits){
   try{this.habits=this.store.snapshot(this.origin).habits}catch{return}
  }
  state.habit=personalHabits(state,this.habits)
 }
 private lastEntry(page:LocalPage):LocalContext['entry']{
  const latest=this.timeline.at(-1)?.b.activity
  for(let i=this.timeline.length-1;i>=0;i--){
   const {actor,b,at}=this.timeline[i]
   if(actor!=='person'||b.activity!==latest)return
   // Page hiding can emit leave between a click and its navigation.
   if(b.kind==='dwell'||b.kind==='leave')continue
   if(b.kind!=='open')return
   const topic=b.activity==='data'||b.activity==='report'?'report':b.activity==='invoice'||b.activity==='billing'?b.activity:undefined
   if(topic&&(page==='private'||page===topic))return {at,topic}
   return
  }
 }
 arrival(state:UiState,entry:import('../shared/protocol.js').PreviousEntry){
  if(state.localOnly==='protected'||!state.canLearn||hostLookup(entry.activity))return
  this.sync(state,true)
  const {activity,at}=entry
  this.record('/business-entry',{activity,kind:'open',facet:activity==='data'?'period':'entry'},'person',at)
 }
 localPage(state:UiState,allowed:boolean){
  const now=Date.now(),page=state.localOnly
  const ticket=allowed&&page!=='protected'&&page===localTopic(page)?this.store?.ticket(this.origin):undefined
  this.active(now)
  if(!ticket||!page||this.local?.ticket!==ticket||this.local.page!==page){
   const entry=ticket&&page&&this.ticket===ticket?this.lastEntry(page):undefined
   const session=this.session
   this.rotate()
   if(entry){this.session=session;this.last=entry.at}
   if(ticket&&page)this.local={page,ticket,entry}
  }
  const entry=this.local?.entry
  if(this.local&&entry&&(now<entry.at||now-entry.at>=10*minute))this.local.entry=undefined
  state.localAck=this.local?.ack
  state.localHistory=this.local?.entry?.topic
  state.localRecording=this.local?true:undefined
  state.activityScope=undefined
  state.activityEnabled=undefined
  state.activityReport=undefined
  state.habit=undefined
  state.contextHelp=undefined
  state.handoff=undefined
  state.trail=undefined
  state.insights=undefined
  state.siteHelp=undefined
 }
 localHelp(state:UiState,allowed:boolean,cmd:LocalHelp){
  const previous=this.local
  if(!previous||!state.localOnly||!state.localRecording)return false
  this.localPage(state,allowed)
  const local=this.local
  if(!local||previous.ticket!==local.ticket||previous.page!==local.page){
   this.localPage(state,false)
   return false
  }
  if(cmd?.kind!=='localHelp'||!localCommand(cmd))return false
  const {action,topic,issue}=cmd
  const current=local.request,now=Date.now()
  if(action==='request'){
   if(current?.topic===topic&&current.issue===issue&&!current.handed&&!current.rated&&
      Math.floor(current.at/minute)===Math.floor(now/minute))return false
   local.ack={topic,issue,state:'expired'}
   const caseId=randomUUID()
   if(!this.store?.record(this.origin,local.ticket,'/local-support',this.session,'person',helpEvent(topic,issue,'help'),undefined,caseId,true))return false
   local.request={topic,issue,caseId,at:now}
   local.ack={topic,issue,state:'pending'}
  }else{
   if(!current||current.topic!==topic||current.issue!==issue||now<current.at||now-current.at>=30*minute){
    if(!current||current.topic===topic&&current.issue===issue)
     local.ack={topic,issue,state:'expired',...(cmd.feedbackId?{feedbackId:cmd.feedbackId}:{})}
    return false
   }
   if(action==='handoff'){
    if(current.handed||!this.store?.record(this.origin,local.ticket,'/local-support',this.session,'person',helpEvent(topic,issue,'handoff'),undefined,current.caseId))return false
    current.handed=true
   }else{
    const {activity,facet}=helpEvent(topic,issue,'help')
    if(current.rated||!this.store?.feedback(this.origin,local.ticket,this.session,current.caseId,activity,facet,action))return false
    current.rated=true
    local.ack={topic,issue,state:action,feedbackId:cmd.feedbackId}
   }
  }
  this.last=now
  return true
 }
 report(state:UiState,action:MemoryAction,allowed:boolean){
  if(!this.store||action==='close'){state.activityReport=undefined;return}
  if(action==='enable'&&!allowed)throw new Error('当前网页无法开启本站记忆。')
  const {report,habits}=this.store.snapshot(this.origin,action)
  if(action==='clear'||action==='disable'){
   this.forget()
   state.contextHelp=undefined
   state.handoff=undefined
  }
  this.habits=allowed&&report.enabled?habits:undefined
  this.sync(state,allowed)
  state.activityReport=report
 }
 private historyPage(path:string){
  return digest([this.scope,new URL(path,this.origin).pathname])
 }
 private record(path:string,b:Behavior,actor:'person'|'assistant',observedAt?:number,caseId?:string){
  const at=observedAt??Date.now()
  this.active(at)
  if(!this.store||!this.ticket||!valid(b)||!this.store.record(this.origin,this.ticket,path,this.session,actor,b,observedAt,caseId))return false
  this.last=at
  if(completed(b.kind))this.habits=undefined
  if(b.kind!=='help'&&b.kind!=='handoff'){
   const {kind,activity,facet}=b
   if(kind!=='dwell'||this.focus?.activity!==activity||this.focus.facet!==facet)this.focus=undefined
   this.timeline=[...this.timeline.slice(-11),{at,page:this.historyPage(path),actor,b:{kind,activity,facet}}]
  }
  return true
 }
 accept(path:string,scope:string|undefined,b?:Behavior){
  // Only the host can connect a saved lookup to its checked result.
  if(!this.scope||scope!==this.scope||!valid(b)||!human.has(b.kind)||hostLookup(b.activity))return false
  this.active()
  // The suggestion disappears on the first edit. Keep only its confirmed,
  // page-bound reference until this person finishes or changes direction.
  const follow=this.personal
  const caseId=follow&&b.kind!=='help'&&follow.activity===b.activity&&follow.page===digest([scope,path])?follow.caseId:undefined
  if(!caseId||b.kind==='complete'||b.kind==='leave'||b.kind==='cancel')this.personal=undefined
  if(b.kind==='help')this.focus=undefined
  return this.record(path,b,'person',undefined,caseId)
 }
 // Only a user's explicit question, or acceptance of a shown suggestion,
 // can open a case. Bound references are never sent to the browser.
 requested(path:string,activity:Activity,caseId:string,initialScope:string|undefined){
  if(!initialScope||initialScope!==this.scope)return false
  this.dismissHelp()
  const facet=activity==='referenceLookup'?'details':activity==='articleSearch'?'keyword':activity==='data'?'period':activity==='report'?'format':activity==='eventSearch'?'filter':'cost'
  return this.record(path,{activity,facet,kind:'help'},'person',undefined,caseId)
 }
 // A manually requested price check can also become a handoff. Retain
 // its identifier only inside this live consent scope, never in the UI.
 requestedQuote(path:string,caseId:string,scope:string|undefined){
  if(!this.requested(path,'quote',caseId,scope))return
  this.focus={at:Date.now(),page:digest([scope,path]),activity:'quote',facet:'cost',caseId,
   confirmed:true,handed:false,finished:false}
 }
 acceptedCase(path:string,activity:Activity|undefined){
  this.active()
  const f=this.focus
  if(f?.confirmed&&f.page===digest([this.scope,path])&&
   (f.activity===activity||activity==='data'&&f.activity==='report'))return {id:f.caseId,activity:f.activity,at:f.at,fromContext:true}
 }
 begin(path:string,activity:Activity|undefined,caseId?:string){
  this.personal=undefined
  const facet=activity==='referenceLookup'?'details':activity==='articleSearch'?'keyword':'options'
  if(!activity||!this.record(path,{activity,facet,kind:'attempt'},'assistant',undefined,caseId))return
  const session=this.session,scope=this.scope
  let pending=true
  return (end:string,kind:'verified'|'unconfirmed'|'review'|'failed')=>{
   this.active()
   if(!pending||this.session!==session||this.scope!==scope)return
   pending=false
   this.record(end,{activity,facet:'result',kind},'assistant',undefined,caseId)
  }
 }
 dismissHelp(){
  this.focus=undefined
  this.personal=undefined
  if(this.local)this.forget()
 }
 confirmHelp(path:string){
  this.active()
  if(this.ticket&&this.ticket!==this.store?.ticket(this.origin))this.rotate()
  const focus=this.focus
  if(!focus)return false
  if(focus.page!==digest([this.scope,path])){this.dismissHelp();return false}
  if(focus.confirmed)return false
  focus.confirmed=this.record(path,helpEvent(focus.activity,focus.facet,'help'),'person',undefined,focus.caseId)
  this.personal=focus.confirmed&&!focus.finished?focus:undefined
  return focus.confirmed
 }
 handoff(path:string){
  this.confirmHelp(path)
  const focus=this.focus
  if(!focus||focus.handed)return
  focus.handed=true
  this.record(path,helpEvent(focus.activity,focus.facet,'handoff'),'person',undefined,focus.caseId)
 }
 request(s:UiState,path:string,hint:Behavior|undefined,trail:TrailItem[],recordRequest=true):UiState['contextHelp']{
  if(s.localOnly==='protected'){this.localPage(s,false);return}
  this.active()
  if(recordRequest)this.personal=undefined
  if(this.ticket&&this.ticket!==this.store?.ticket(this.origin))this.rotate()
  const authorized=this.scope&&this.scope===s.activityScope&&s.activityEnabled===true
  const en=s.settings.language==='en',t=(zh:string,english:string)=>en?english:zh
  const meter=s.meter&&s.connected&&s.canLearn&&s.settings.remote&&!s.localOnly&&!s.meter.review
  const here:Behavior|undefined=meter?{kind:'open',activity:'quote',facet:'cost'}:valid(hint)&&hint.kind==='open'&&!hostLookup(hint.activity)?{kind:hint.kind,activity:hint.activity,facet:hint.facet}:undefined
  // Unfinished steps can cross pages. A result elsewhere closes its preceding
  // steps too, so they cannot resurface as an unfinished task here.
  const currentPage=this.historyPage(path)
  const recent=authorized?this.timeline.slice(this.timeline.findLastIndex(r=>r.page!==currentPage&&completed(r.b.kind))+1):[]
  const latest=recent.at(-1)
  // The same dashboard can expose a period selector after an export. Its
  // generic hint must not replace the completed download with a new request.
  const sameReport=latest?.page===currentPage&&latest.b.activity==='report'&&here?.activity==='data'
  const last=here&&latest?.b.activity!==here.activity&&!sameReport?undefined:latest?.b
  const liveHelp=meter&&!!s.contextHelp||authorized&&previewHint(hint)
  const target=last??(recordRequest?here??probable(trail):liveHelp?here:undefined)
  if(!target){
   this.dismissHelp()
   if(!recordRequest)return
   const question=t('你想在这一页办成什么事？只说结果就行。','What would you like to finish here? Just the result is enough.')
   return {confidence:'likely',question,reason:t('还没有足够的操作线索，无需重复之前的步骤。','I don’t have enough evidence yet. No need to repeat your steps.'),
    summary:s.site+' · '+t('需要协助找到当前页面的业务入口，办理目标待确认。','Please help locate the right entry. The goal is still unclear.')}
  }
  const {activity,facet,kind}=target,goal=t(activities[activity],activityNames[activity]),part=t(facets[facet],facetNames[facet])
  const history=last?recent.filter(r=>r.b.activity===activity).slice(-4):[]
  const finished=completed(kind)
  const pauseOnly=kind==='dwell'&&!history.slice(0,-1).some(r=>r.actor==='person'&&['select','fill','invalid','retry','back'].includes(r.b.kind))
  // A completed, human selection is still useful for a follow-up. It is
  // never itself a request or a failed attempt. Require a current page hint
  // and the same uninterrupted selection, not a choice from another tab.
  const onPage=!meter&&authorized&&s.settings.remote&&here?.activity===activity&&previewHint(hint)&&last&&
   (activity==='quote'||activity==='eventSearch')&&latest?.page===currentPage&&latest.actor==='person'
  const recentChoice=onPage&&recent.slice(-4).reverse().find(r=>r.actor!=='person'||r.page!==currentPage||
   r.b.activity!==activity||!['dwell','attempt','complete'].includes(r.b.kind))
  const ready=match(s,activity)
  // An estimate can retain its previous amount while another price loads.
  // Only offer it after the capture confirmed a changed, stable quote.
  const quoteDone=activity==='quote'&&kind==='complete'&&facet==='result'&&
   recent.at(-2)?.b.kind==='attempt'&&recent.at(-3)?.b.kind==='select'&&
   recent.slice(-3).every(r=>r.actor==='person'&&r.page===currentPage&&r.b.activity==='quote')
  const reuseSelection=(quoteDone||activity==='eventSearch'&&here?.facet==='filter')&&recentChoice&&recentChoice.actor==='person'&&recentChoice.page===currentPage&&
   recentChoice.b.activity===activity&&recentChoice.b.kind==='select'&&
   (kind==='select'||kind==='complete'||kind==='dwell')&&ready&&!ready.offPage&&
   (ready.workflow==='estimate'||ready.workflow==='filter')?ready.workflow:undefined
  if(!recordRequest&&!reuseSelection&&(finished||kind==='cancel'||kind==='leave'||pauseOnly)){this.dismissHelp();return}
  // The calculator shows a live configuration. Do not replace it with a
  // saved preset, even if that preset is the only other quote on this site.
  const currentMeter=!!meter&&activity==='quote'&&!finished&&kind!=='cancel'&&kind!=='leave'
  const task=meter?undefined:reuseSelection?ready:finished||pauseOnly||kind==='cancel'||kind==='leave'?undefined:ready
  // Only a real period selection on this page merits a one-tap review.
  // Neither a generic page hint nor an unconfirmed export is a choice.
  const selectedPeriod=authorized&&s.settings.remote&&last&&latest?.actor==='person'&&latest.page===currentPage&&
   activity==='data'&&facet==='period'&&kind==='select'&&task?.workflow==='report'?
    task.canExport?'export' as const:'metrics' as const:undefined
  // An automatic preview has no effect on request totals until accepted.
  if(authorized&&(last||here)){
   const page=digest([this.scope,path])
   // A price can arrive just after an explicit request on a fresh page.
   // The same confirmed case owns that passive update until the user acts.
   const pending=!recordRequest&&currentMeter&&this.focus?.confirmed&&this.focus.page===page&&
    this.focus.activity===activity&&this.focus.facet===facet?this.focus:undefined
   const at=last&&latest?latest.at:pending?.at??Date.now()
   if(recordRequest||this.focus?.page!==page||this.focus.at!==at||this.focus.activity!==activity||this.focus.facet!==facet)
    this.focus={at,page,activity,facet,finished,confirmed:false,handed:false,caseId:randomUUID()}
   if(recordRequest)this.confirmHelp(path)
  }else this.dismissHelp()
  const issue=currentMeter?t('想核对这台云服务器的实例和系统盘费用吗？','Check the compute and system disk charges on this page?'):
   reuseSelection==='estimate'?t('要沿用当前配置核对费用，或换个规格试算吗？','Check the cost of this configuration or compare another size?'):
   reuseSelection==='filter'?t('要沿用当前筛选，或换个条件再查吗？','Review these filters or change one to search again?'):
   selectedPeriod==='export'?t('要导出刚选的这份报表，还是只看指标？','Export the selected report or just check the metrics?'):
   selectedPeriod?t('要查看刚选周期的指标吗？','Check the metrics for the selected period?'):
   kind==='invalid'?t('页面校验没有通过，该怎么修改？','A check failed. What should I change?'):
   kind==='attempt'||kind==='unconfirmed'?t('刚才的操作完成了吗？','Did the last attempt finish?'):
   finished?t('怎样核对刚才的结果？','How can I check the result?'):
   kind==='retry'||kind==='back'?t('从这一步怎么接着办？','How do I continue from this step?'):
   activity==='articleSearch'?t('怎样找到与关键词匹配的帮助文章？','How do I find a matching help article?'):
   activity==='referenceLookup'?t('怎样核对原站的公开资料？','How do I check the public source on this site?'):
   activity==='quote'?t('选好规格后，如何核对费用？','How do I check the cost of my configuration?'):
   activity==='subscription'?t('各版本的价格和人数限制是多少？','What are the prices and member limits for each plan?'):
   activity==='eventSearch'?t('怎样按状态和举办形式找到合适的赛事？','How do I filter events by status and format?'):
   activity==='data'&&facet==='period'?t('怎样切换报表的统计周期？','How do I change the reporting period?'):
   t('下一步需要做什么？','What should I do next?')
  const goalLine=goal+(facet==='entry'?'':' · '+part)
  const question=currentMeter?issue:goalLine+t('，',' · ')+issue
  const context=history.length?history.map(r=>(r.actor==='assistant'?t('Relay 代办 · ','Relay · '):'')+phrase(r.b,en)).join(' → '):t('根据当前页面推测，尚未确认具体步骤。','Inferred from the page. No step confirmed.')
  const changed=currentMeter&&latest?.actor==='person'&&latest.page===currentPage&&kind==='select'&&
    (facet==='disk'||facet==='cycle')?facet:undefined
  const edit=changed==='disk'?t('刚调整了系统盘。','The system disk was just changed. '):
    changed==='cycle'?t('刚调整了使用时长。','The duration was just changed. '):''
  const situation=currentMeter?edit+t('我会沿用当前配置，只核对费用，不会下单。','I will check the current configuration without placing an order.'):context
  const meterSummary=[s.site,t('我在云服务器按量计价页。','I am on the hourly pricing page. ')+edit,
   t('请帮我核对这台服务器的实例费、系统盘费和合计费用。','Please check the compute charge, disk charge and total for this server.')].join('\n')
  const reason=kind==='dwell'?situation+t('。停留不能说明操作失败。',' · No failure inferred from a pause.'):situation
  return {activity,step:kind,...(currentMeter?{currentMeter:true as const}:{}),confidence:last?'observed':'likely',question,reason,...(reuseSelection?{reuseSelection}:{}),...(selectedPeriod?{selectedPeriod}:{}),...(finished?{finished:true as const}:{}),
   summary:currentMeter?meterSummary:[s.site,goalLine,reason,issue].join('\n'),
   task:task?{id:task.id,title:task.title}:undefined,
   alternative:currentMeter||reuseSelection?undefined:finished?t('已记录本次完成。需要进一步核实时，可把摘要交给客服。','A completion was recorded. Share the summary with support if needed.'):task?undefined:t('还没有匹配的已验证代办，可以先查看当前步骤。','No verified action matches yet. Review this step first.')}
 }
}
