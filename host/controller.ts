import {runSkill} from '../shared/skill-runtime.js'
import {activitySteps,contextEvent,describeLearned,helpEvent} from './learned-skill.js'
import type {ServiceEvent} from '../enterprise/events.js'

import {costReceipt} from '../core/meter-practice.js'
import {meterDuration,validMeterReceipt,validMeterQuote,sameMeter} from '../shared/metered.js'
import {localCommand,localTopic,matchesEntry} from '../shared/local-assistance.js'
import type {Activity} from '../shared/activity.js'
import {periodKey} from '../shared/report.js'
import {keptMenuChoice} from '../shared/task-commands.js'
import {articleRequest,mentionsArticles} from './article-request.js'
import {helpSearchPage} from '../core/help-search.js'
import {currentReportAction,reportDownload,reportPeriodEdit,reportRequest} from './report-request.js'
import {planNeeds,type PlanNeed} from '../core/plan-requirements.js'
import {planChoice} from './plan-choice.js'
import {workflowTopic,compatibleGoal} from './workflow-intent.js'
import {workflowChoices} from './workflow-choices.js'
import {businessGoal} from '../core/business-study.js'
import {ContextMemory,taskActivity} from './context-memory.js'
import {localLocation,locationAnswer} from './location-answer.js'
import {livePassage} from '../core/page-facts.js'
import {routePreview} from '../core/route-preview.js'
import {readOutline} from '../core/route-outline.js'
import {randomUUID} from 'node:crypto'
import {assistance,type HelpRequest} from './support-request.js'
import type {InsightInput,HelpTag} from '../shared/insights.js'
import {SiteAdvice} from './site-advice.js'
import {binding,serviceRef} from '../core/services.js'
import {followService} from '../core/service-run.js'
import {Trail} from '../shared/trail.js'
import {proposeLocator,pointOnly,stillPointable,type Locator} from '../core/locator.js'
import {followFields,offerFields} from '../core/field-guide.js'
import {resourceSignpost} from '../shared/resource-signpost.js'
import type {UiCommand,UiState,Observation,Intelligence,BrowserToHost,Progress,Settings,DraftState} from '../shared/protocol.js'
import {learn} from '../core/learn.js'
import {recheck} from '../core/recheck.js'
import {capture,interpret} from '../core/mind.js'
import {Stop,stopped,type Skill,type Experience,type LearningPurpose,type Params} from '../core/types.js'
import {currentInputs,replay,startAt} from '../core/replay.js'
import {currentChoices} from '../core/current-choices.js'
import {delay,siteRoot,observe,safePage,safeText,digest,titleOf,startURL,landingStamp} from '../core/observe.js'
import {menuReply} from '../shared/task-commands.js'
import {bindRequest} from './translation.js'
import {fingerprint,offer,firstMatchRequested,selectionContext,localReply,numericReply,type FollowUp} from './request.js'
import {hasSecret,assertPublicValue,assertPublicText,calendarQuestion,viewPath,privateRoute} from '../shared/policy.js'
import {IntelligenceError} from '../intelligence/index.js'
import {Bridge} from './bridge.js'
import {canChooseReference,referenceBinding,command,isArticleSearch,questions,skillView,suggest} from './dialogue.js'
import {Store,health,directoryKey} from './store.js'
import {Job} from './job.js'
import {activity,explain} from './language.js'
import {browserForJob} from './job-browser.js'
import {panelView} from './panel-view.js'
type Hello=Extract<BrowserToHost,{type:'hello'}>
type HelpCase={id:string;activity?:Activity;at:number;fromContext?:boolean}
type MenuBinding={values:Params;reselect:string[]}
const liveCase=(ref?:HelpCase)=>ref&&Date.now()>=ref.at&&Date.now()-ref.at<30*60_000?ref:undefined
type Preview={exportIntent?:true;planNeeds?:PlanNeed[];help?:HelpCase;binding?:string;id:string;version:string;verified:number;path:string;seen:Params;explicit:Params;choiceRevision?:number}
function pagePeriod(skill:Skill,page:Observation){
 if(page.settling||page.reportView?.options||page.reportView?.openMenu)return
 return currentInputs(skill,page).p1
}
function workflowBinding(p:Observation){
 return digest([p.meterLanding,p.meterRevision,p.reportView?.period,p.reportView?.openMenu,!!p.reportView?.options,p.workflowOpener,p.workflow?.kind,p.workflow?.groups.map(g=>[g.label,g.options.map(o=>[o.label,o.selected])])])
}
function learnedChoices(skill:Skill,text:string){
 const goal=businessGoal(text)
 if(!goal||goal==='blocked'||!skill.workflow||skill.businessFit===false||!compatibleGoal(skill,text,goal.kind))return
 if(skill.workflow.kind==='meter'){
  const p1=meterDuration(text),p2=skill.fields[1]?.choices?.[0]
  if(p1&&p2)return {download:false,bound:{values:{p1,p2} as Params,reselect:[] as string[]}}
  return
 }
 const report=reportRequest(skill,text,false)
 const download=report?.download??false
 if(download&&!skill.workflow.canExport)return
 const parsed=report?.bound??planChoice(skill,text)??workflowChoices(skill,text)
 const values=parsed?.values??{}
 // The page may already have a complete form. Only a fixed, verified
 // family can fill a gap in the first preview of the original question.
 const reselect=skill.fields.filter(f=>parsed?.reselect.includes(f.id)||!Object.hasOwn(values,f.id)&&
  !(parsed&&goal.kind==='estimate'&&f.choices?.length===1)).map(f=>f.id)
 return {download,bound:{values,reselect}}
}
type Action=(x:Experience,j:Job)=>Promise<void>
const blank={meter:undefined,reviewRequest:undefined,contextHelp:undefined,activityReport:undefined,learningInteractive:undefined,locator:undefined,focus:undefined,inputUpdate:undefined,guide:undefined,progress:undefined,receipt:undefined,selected:undefined,answer:undefined,cited:undefined,prompt:undefined,handoff:undefined,detail:undefined,hint:false}
function problem(e:unknown,en:boolean){
 if(e instanceof Stop||e instanceof IntelligenceError)return en?explain(e.message,e.code):e.message
 if(e instanceof Error&&/^[\p{Script=Han}]/u.test(e.message)&&e.message.length<164&&!hasSecret(e.message))return en?explain(e.message):e.message
 return en?'This step could not be completed. Check the original page.':'这一步没有完成，请查看原网页。'
}

// Derive the next turn's topic only from a currently visible public control.
// The model can cite a reference, never insert arbitrary text into history.
function freshPointer(before:Observation,current:Observation,ref:string){
 const prior=before.controls.find(c=>c.ref===ref)
 if(!prior||!proposeLocator(before,ref))return
 const key=binding(prior,before)
 if(!key)return
 const live=current.controls.filter(c=>c.label===prior.label&&binding(c,current)===key)
 if(live.length!==1)return
 const target=proposeLocator(current,live[0].ref)
 if(target)return {target,ref:live[0].ref,topic:prior.recordTitle||live[0].recordTitle?undefined:target.label}
}

export class Controller{
 private readonly origin:string
 private readonly source:string
 private readonly isolatedPractice:boolean
 private meterCase?:{key:string;caseId:string;scope?:string;summary?:string}
 private publicScreen:boolean
 private state:UiState
 private job?:Job
 private background?:Job
 private navigating?:Job
 private readonly memory:ContextMemory
 private readonly trail=new Trail()
 private readonly advice:SiteAdvice
 private modelRequest?:Promise<void>
 private memoryOnly=false
 private closed=false
 private quiet=false
 private hintSent=false
 private friction:number[]=[]
 private preview?:Preview
 private pendingDirectory?:string
 private followUp?:FollowUp&{request?:HelpRequest;activityScope?:string}
 private locator?:{target:Locator;key:string}
 private opening?:Promise<void>
 private touched=false
 private renew?:ReturnType<typeof setTimeout>
 private inputRevision=0
 private viewedPath=''
 private generation=0
 private lastStep?:string
 private lastProblem=''
 private get en(){return this.state.settings.language==='en'}
 private t=(zh:string,en:string)=>this.en?en:zh
 constructor(hello:Hello,private bridge:Bridge,private db:Store,private ai:Intelligence,private audit:Experience['audit'],private readonly practice?:Experience['browser']){
  this.source=hello.url
  this.isolatedPractice=typeof practice==='function'&&practice!==bridge.request
  this.publicScreen=hello.localOnly===undefined&&!privateRoute(this.source)
  this.origin=siteRoot(this.source)
  this.memory=new ContextMemory(db.activity,this.origin)
  this.advice=new SiteAdvice(db,this.origin)
  this.viewedPath=this.publicScreen?viewPath(this.source):''
  const site=new URL(this.origin).host
  this.memoryOnly=hello.memoryOnly===true
  if(this.publicScreen&&this.memoryOnly&&typeof hello.memoryPath==='string'&&/^(?:\/[a-z][a-z_-]{0,25}){1,5}\/?$/i.test(hello.memoryPath)&&
     !privateRoute(this.origin+hello.memoryPath))this.viewedPath=hello.memoryPath
  if((hello.memoryRevoked||!hello.canLearn)&&db.activity?.ticket(this.origin))db.activity.report(this.origin,'disable')
  if(hello.display)db.seedDisplay(this.origin,hello.display)
  if(hello.consentRevoked===true)db.configure(this.origin,db.settings(this.origin),{remote:false,vision:false,mode:'semantic'},[])
  const settings=db.settings(this.origin)
  this.state={site,title:site,settings,skills:[],models:[],modelStatus:'',message:'',connected:true,canLearn:hello.canLearn===true,phase:'idle',questions:[]}
  if(process.env.RELAY_SANDBOX==='1')this.state.activitySandbox=true
  else if(process.env.RELAY_DEVELOPMENT==='1')this.state.activityDevelopment=true
  if(!this.publicScreen){
   this.state.localOnly=localTopic(hello.localOnly)
   if(!this.memoryOnly&&this.state.canLearn&&!hello.memoryRevoked&&hello.recentEntry&&matchesEntry(this.state.localOnly,hello.recentEntry))
    this.memory.arrival(this.state,hello.recentEntry)
  }
  if(hello.canLearnOnce===true&&hello.canLearn===false&&this.publicScreen&&this.isolatedPractice)this.state.canLearnOnce=true
  this.library()
  this.state.phase=this.state.skills.length?'ready':'idle'
  this.publish()
  this.audit('connected',{site:digest(this.origin),count:this.state.skills.length,remote:settings.remote,requestedPreview:hello.previewKey!==undefined})
  if(this.memoryOnly||!this.publicScreen)return
  if(settings.remote)void this.models()
  if(hello.previewKey!==undefined){
   if(hello.canLearn===true&&!privateRoute(this.source))
    this.openDirectoryPreview(hello.previewKey)
   return
  }
  if(settings.remote&&(this.state.canLearn||this.state.canLearnOnce)&&!privateRoute(this.source)&&(this.state.skills.length||this.advice.known(this.source,settings.language)))this.opening=this.suggestOnOpen()
 }
 /** A requested preview is read only, even if a matching manual is ready to run. */
 private openDirectoryPreview(key:string){
  const changed=this.t('这项操作或入口已变化，请在本站重新选择。','This task or its entry changed. Choose a task on this site.')
  const matchesLanding=(s:Skill,url:string)=>s.entry===url||!!s.landing&&s.landing===landingStamp(s.entry,url)
  const find=()=>{
   const matches=this.db.list(this.origin).filter(s=>matchesLanding(s,this.source))
   const requested=matches.find(s=>directoryKey(s)===key)
   if(requested&&matches.filter(s=>s.title===requested.title).length===1)return requested
  }
  const stored=typeof key==='string'&&/^[a-f0-9]{64}$/.test(key)?find():undefined
  if(!stored){
   this.publish({message:changed})
   return
  }
  // A newly opened browser has no model opt-in. It can still display a
  // blank saved form, without reading the website or enabling any actions.
  if(!this.state.settings.remote){
   this.pendingDirectory=key
   this.state.selected=stored.id
   this.library()
   this.publish()
   return
  }
  void this.start('asking',this.t('正在查看你已填的条件','Checking existing values'),async(x,j)=>{
   const p=await observe(x)
   await j.checkpoint()
   const s=find()
   if(!s||!matchesLanding(s,p.url)||!this.state.canLearn)throw new Stop(changed,'conflict')
   this.select(s,p)
  })
 }
 /** A saved service can hydrate later than the document. Recheck locally
  * for a short, bounded time only while the same authorized tab is idle. */
 private mayBind(generation:number){
  return !this.closed&&!this.touched&&!this.job&&this.generation===generation&&this.publicScreen&&
   (this.state.canLearn||this.state.canLearnOnce)&&this.state.settings.remote&&this.db.settings(this.origin).remote
 }
 private rebindSite(generation:number,retry=0){
  clearTimeout(this.renew)
  if(retry>=4)return
  this.renew=setTimeout(()=>{
   if(!this.mayBind(generation))return
   if(this.opening){this.rebindSite(generation,retry+1);return}
   this.opening=this.suggestOnOpen(retry+1)
  },[230,510,870,1230][retry])
  this.renew.unref?.()
 }
 private async suggestOnOpen(retry=0){
  const generation=this.generation
  try{
   const {page}=await this.bridge.request({op:'observe',tab:'current'})
   if(!page||!this.mayBind(generation))return
   safePage(page,this.origin)
   if(viewPath(page.url)!==this.viewedPath)return
   this.remember(page)
   this.library(page)
   this.publish()
   if(page.settling&&(this.state.siteHelp?.services.some(item=>item.level==='understood')||
      !this.state.suggestion&&this.state.skills.length))this.rebindSite(generation,retry)
  }catch{
   // A missing page must not prevent opening or managing the stored manuals.
  }finally{this.opening=undefined}
 }
 get view(){return this.state}
 activate(){
  if(!this.memoryOnly||this.closed)return
  this.memoryOnly=false
  this.library()
  this.publish()
  if(this.state.settings.remote&&this.publicScreen)void this.models()
 }
 syncMemory(memoryId?:string){
  if(this.closed)return
  this.trail.clear()
  if(this.publicScreen)this.memory.sync(this.state,this.state.canLearn)
  if(this.publicScreen&&this.state.insights)try{this.memory.report(this.state,'refresh',this.publicScreen&&this.state.canLearn)}catch{this.state.activityReport=undefined}
  this.publish({contextHelp:undefined,handoff:undefined},memoryId)
 }
 close(){
  clearTimeout(this.renew)
  this.discardOffer()
  this.closed=true
  this.endBackground()
  this.job?.cancel();this.job=undefined
  this.trail.clear()
  this.bridge.cancel()
 }
 private publish(patch:Partial<UiState>={},memoryId?:string){
  if(this.closed)return
  this.state={...this.state,...patch,choiceRevision:this.preview?.choiceRevision}
  this.syncContext()
  this.bridge.send(panelView(this.state,this.publicScreen,memoryId))
 }
 private syncContext(){
  if(!this.state.settings.remote||!this.publicScreen||!this.state.canLearn||this.state.insights)this.state.meter=undefined
  if(!this.state.settings.remote||!this.publicScreen){
   this.advice.reset()
   this.trail.clear()
   this.state.siteHelp=undefined
   this.state.backgroundNotice=undefined
  }
  if(!this.state.meter?.review||this.state.meter.key!==this.meterCase?.key)this.meterCase=undefined
  if(!this.state.meter&&this.state.contextHelp?.currentMeter)this.state.contextHelp=undefined
  if(this.publicScreen)this.memory.sync(this.state,this.state.canLearn)
  else this.memory.localPage(this.state,this.state.canLearn)
  if(!this.state.insights)this.state.activityReport=undefined
  const trail=this.trail.render(this.en)
  this.state.trail=trail.length?trail:undefined
 }
 private library(page?:Observation){
  const skills=this.db.list(this.origin)
  const target=page?suggest(skills,page):suggest(skills,undefined,this.viewedPath)
  const preview=this.preview
  const views=skills.map(s=>{
   const view=skillView(s,this.state.settings,preview&&this.state.selected===s.id&&preview.id===s.id&&
    preview.version===s.version&&preview.verified===s.verified?{...preview.seen,...preview.explicit}:{})
   if((s.workflow||view.articles)&&(s.businessFit===false||!suggest([s],page,this.viewedPath)))view.offPage=true
   return view
  })
  const selected=skills.find(s=>s.id===this.state.selected)
  if(this.state.selected&&!selected)this.clearContext()
  this.state={...this.state,skills:views,selected:selected?.id,suggestion:target?.id,questions:questions(selected??target,this.en)}
 }
 private remember(page:Observation){
  this.viewedPath=viewPath(page.url)
  this.state.title=titleOf(page)
  this.state.siteHelp=this.advice.bind(page,this.state.settings)
 }
 private models(refresh=false){
  if(!this.publicScreen||!this.state.settings.remote||this.closed)return Promise.resolve()
  if(this.modelRequest)return this.modelRequest
  this.publish({modelStatus:this.t('正在连接本机 Codex','Connecting to local Codex')})
  const inventory=this.ai.capabilities?this.ai.capabilities(refresh):
   this.ai.models(refresh).then(names=>names.map(name=>({name,image:false})))
  const load=inventory.then(entries=>{
    if(this.closed||!this.state.settings.remote)return
    const names=entries.map(model=>model.name)
    const imageModels=this.ai.capabilities?entries.filter(model=>model.image===true).map(model=>model.name):undefined
    const chosen=this.state.settings.model||names[0]||''
    this.publish({models:names,imageModels,modelStatus:names.includes(chosen)?'Codex · '+chosen:this.t('请重新选择模型','Select another model')})
  }).catch(e=>{
    if(this.state.settings.remote)this.publish({models:[],imageModels:[],modelStatus:problem(e,this.en)})
  }).finally(()=>{if(this.modelRequest===load)this.modelRequest=undefined})
  this.modelRequest=load
  return load
 }
 private requireImage(model:string){
  const chosen=model||this.state.models[0]
  if(!chosen||!this.state.models.includes(chosen)||!this.state.imageModels)throw new Stop(this.t('请先刷新模型列表，选择支持图片的模型。','Refresh the model list and select an image-capable model.'),'model')
  if(!this.state.imageModels.includes(chosen))throw new Stop(this.t('这个模型仅支持文字。请选择支持图片的模型，或先关闭视觉理解。','This model supports text only. Choose an image-capable model or turn off screen analysis first.'),'model')
  return chosen
 }
 private configure(change:Partial<Settings>){
  const old=this.state.settings
  if((change.remote??old.remote)&&change.vision!==false&&(old.vision||change.vision||change.mode==='visual')){
   const model=change.model??this.db.settings(this.origin).model
   if(change.vision||change.mode==='visual'||model!==old.model||change.model!==undefined)this.requireImage(model)
  }
  const settings=this.db.configure(this.origin,old,change,this.state.models)
  const requested=this.state.selected&&!old.remote&&change.remote!==false?this.pendingDirectory:undefined
  this.state.settings=settings
  if(!settings.hints||!settings.remote)this.state.hint=false
  if(!settings.remote){
   this.clearContext()
   this.pendingDirectory=requested
   this.state={...this.state,answer:undefined,cited:undefined,prompt:undefined,handoff:undefined,models:[],imageModels:[],modelStatus:''}
  }else if(old.model!==settings.model)this.state.modelStatus='Codex · '+(settings.model||this.state.models[0]||'')
  if(old.language!==settings.language){
   this.advice.reset()
   this.state.siteHelp=undefined
  }
  const chooseAgain=settings.remote&&!old.remote&&!!this.state.selected&&!this.preview&&!requested
  if(chooseAgain)this.state.selected=undefined
  this.library()
  this.publish({phase:this.state.receipt?'success':this.state.skills.length?'ready':'idle',detail:undefined,
    message:chooseAgain?this.t('已重新允许页面理解，请重新选择操作。','Access restored. Select a task again.'):this.t('设置已更新。','Settings updated.')})
  this.audit('configured',{model:settings.model,mode:settings.mode,parallel:settings.parallel,scheduler:settings.scheduler,remote:settings.remote,vision:settings.vision})
  if(!this.publicScreen)return
  if(settings.remote&&(!old.remote||!this.state.models.length))void this.models()
  if(settings.remote&&!old.remote&&!requested&&!this.job&&this.advice.known(this.source,settings.language)){
   this.touched=false
   this.opening=this.suggestOnOpen()
  }
  if(settings.remote&&requested){
   this.pendingDirectory=undefined
   this.state.selected=undefined
   this.openDirectoryPreview(requested)
  }
 }
 private check(){
  if(!this.state.settings.remote)throw new Stop(this.t('请先允许 Codex 理解这个网站。已学手册仍可在本机查看。','Enable Codex for this site first. Saved manuals remain available locally.'),'policy')
 }
 private async availability(x:Experience){
  await x.checkpoint()
  if(this.modelRequest)await this.modelRequest
  else if(!this.state.models.length||x.config.model||x.config.vision)await this.models(true)
  await x.checkpoint()
  if(!this.state.models.length)throw new Stop(this.state.modelStatus||this.t('暂时无法核对模型，请重连 Codex。','Reconnect Codex before starting.'),'model')
  if(x.config.model&&!this.state.models.includes(x.config.model))throw new Stop(this.t('选定的模型已不可用，请先在设置里更换。','This model is unavailable. Choose another in Settings.'),'model')
  if(x.config.vision)x.config.model=this.requireImage(x.config.model)
 }
 private current(id:string){
  const v=this.state.skills.find(item=>item.id===id)
  if(!v)throw new Stop(this.t('请重新选择本站的操作。','Choose a saved task on this site.'),'stale')
  return this.db.get(this.origin,id,v.version)
 }
 private clearLocator(){
  this.locator=undefined
  this.state.locator=undefined
 }
 private discardOffer(){
  if(this.publicScreen)this.followUp?.request?.finish()
  this.followUp=undefined
 }
 private clearContext(){
  this.clearLocator()
  this.pendingDirectory=undefined
  this.discardOffer()
  this.state.focus=undefined
  this.preview=undefined
  this.lastStep=undefined
  this.lastProblem=''
 }
 private ready(){
  this.clearContext()
  this.state={...this.state,...blank,message:''}
  this.library()
  this.publish({phase:this.state.skills.length?'ready':'idle'})
 }
 private detachLearning(){
  if(!this.job||this.job.phase!=='learning'||!this.state.learningInteractive||this.job.paused||this.background)return
  this.state.backgroundNotice=undefined
  this.background=this.job
  this.job=undefined
  this.state.background={verified:this.state.progress?.verified??0,agents:this.state.settings.parallel}
  this.state.learningInteractive=undefined
  this.state.phase=this.state.skills.length?'ready':'idle'
  this.audit('learn.background',{active:true})
 }
 private endBackground(){
  this.state.backgroundNotice=undefined
  this.background?.cancel()
  this.background=undefined
  this.state.background=undefined
 }
 private finishedJob(j:Job){
  if(this.navigating===j)this.navigating=undefined
  if(this.background===j){
   this.background=undefined
   this.state.background=undefined
   this.state.backgroundNotice??=this.t('后台练习已结束，可查看本站服务。','Background learning finished. Check site suggestions.')
   this.audit('learn.background',{active:false})
   if(!this.closed){
    const questions=this.state.questions
    this.library()
    if(this.state.answer||this.state.focus||this.state.selected)this.state.questions=questions
    this.publish()
   }
   return false
  }
  if(this.job!==j)return false
  this.job=undefined
  this.state.learningInteractive=undefined
  return true
 }
 private practiceAllowed(oneOff:boolean){
  return oneOff?this.publicScreen&&this.isolatedPractice&&this.state.canLearnOnce===true&&!this.state.canLearn:this.state.canLearn
 }
 private recordService=(event:ServiceEvent)=>{
  if(!this.publicScreen||this.state.localOnly||this.state.activitySandbox||this.state.activityDevelopment||this.closed||(!this.state.settings.remote&&!this.state.activityEnabled))return
  try{this.bridge.send({type:'skillEvent',event})}catch{/* Disconnects must not change an action result. */}
 }
 private helpRequest(method:InsightInput['method'],subject:string,tag?:HelpTag){
  if(!this.publicScreen||!this.viewedPath||!this.state.settings.remote||!this.db.settings(this.origin).remote)return
  const notify=method==='run'||method==='guide'&&tag?.kind==='skill'?undefined:
   (input:InsightInput)=>this.recordService(helpEvent(input))
  return assistance(this.db.support,this.origin,this.viewedPath,this.trail.items(),method,subject,tag,notify)
 }
 private async start(phase:UiState['phase'],message:string,run:Action,selected?:string,oneOff=false,request?:HelpRequest){
  if(this.job||this.closed)return
  this.clearLocator()
  this.discardOffer()
  const j=new Job(phase,oneOff)
  this.job=j
  if(selected!==this.state.selected)this.clearContext()
  this.publish({...blank,phase,selected,message})
  const x:Experience={
   origin:this.origin,source:this.source,config:{...this.state.settings},ai:this.ai,
   browser:browserForJob(j,{
    current:this.bridge.request,
    practice:this.practice??this.bridge.request,
    owner:()=>this.job===j?'foreground':this.background===j?'background':'retired',
    canPractice:()=>this.practiceAllowed(j.oneOff)&&this.state.settings.remote&&this.db.settings(this.origin).remote
   }),
   audit:this.audit,signal:j.signal,checkpoint:async()=>{
    // The browser admits only one request per tab, including the initial suggestion.
    if(this.opening)await this.opening
    await j.checkpoint()
    if(x.config.remote&&(!this.state.settings.remote||!this.db.settings(this.origin).remote)){
     this.state.settings={...this.state.settings,remote:false,vision:false,mode:'semantic'}
     this.endBackground();j.cancel();this.job?.cancel();this.bridge.cancel();this.bridge.send({type:'cancel'})
     throw new Stop(this.t('这个网站已关闭 Codex，本次操作已停止。','Codex was turned off for this site.'),'policy')
    }
   },
   note:(agent,kind,text)=>{
    if(this.job===j&&!j.paused)this.publish({detail:this.en?activity(kind,text):text})
   }
  }
  try{
   await run(x,j)
   await j.checkpoint()
   if(this.finishedJob(j)){
    if(!this.closed&&this.publicScreen&&this.followUp?.request!==request)request?.finish()
    this.publish()
   }
  }catch(e){
   if(!this.closed&&this.publicScreen&&!(e instanceof Stop&&['verification','policy'].includes(e.code)))request?.finish(stopped(e)||j.signal.aborted?'stopped':'unconfirmed')
   if(this.background===j){
    this.audit('learn.background.fail',{code:e instanceof Stop?e.code:'internal'})
    this.state.backgroundNotice=this.t('后台学习已停止。','Background learning stopped. ')+problem(e,this.en)
   }
   if(!this.finishedJob(j)||this.closed)return
   if(stopped(e))return this.halt(false)
   this.fail(e)
  }
 }
 private fail(e:unknown){
  this.clearLocator()
  if(e instanceof Stop&&['policy','verification'].includes(e.code)){
   this.endBackground()
   this.trail.clear()
   this.advice.reset()
   this.state.siteHelp=undefined
  }
  const message=problem(e,this.en)
  this.lastProblem=message
  this.audit('failed',{code:e instanceof Stop?e.code:e instanceof IntelligenceError?e.code:'internal'})
  this.library()
  this.publish({phase:'error',message,detail:undefined,guide:undefined,hint:false,receipt:undefined})
 }
 private halt(clear:boolean){
  this.clearLocator()
  this.endBackground()
  this.navigating=undefined
  this.state.learningInteractive=undefined
  this.discardOffer()
  this.state.focus=undefined
  this.job?.cancel()
  this.job=undefined
  this.bridge.cancel()
  this.bridge.send({type:'cancel'})
  this.audit('stopped',{clear})
  if(clear){
   this.state.settings={...this.state.settings,mode:'semantic',vision:false}
   return this.ready()
  }
  this.library()
  this.publish({phase:'stopped',message:this.t('已停止。你可以直接接手当前页面。','Stopped. You can take over on the page.'),guide:undefined,detail:undefined,prompt:undefined,hint:false})
 }
 private toggle(pause:boolean){
  if(!this.job&&this.background&&this.state.background){
   if(pause)this.background.pause()
   else this.background.resume()
   this.publish({background:{...this.state.background,paused:pause}})
   return
  }
  const j=this.job
  if(!j||j.phase==='asking'||j.paused===pause)return
  if(pause)j.pause()
  else j.resume()
  this.audit(pause?'paused':'resumed',{phase:j.phase})
  this.publish({phase:pause?'paused':j.phase,message:pause?this.t('已暂停后续操作。已经发出的请求可能仍会完成。','Paused. A step already in progress may finish.'):''})
 }
 event(event:Extract<BrowserToHost,{type:'changed'|'permission'|'behavior'}>){
  if(this.closed)return
  if(event.type!=='permission'&&!(event.type==='changed'&&event.localOnly)&&this.publicScreen&&this.state.canLearn&&event.behavior){
   const previous=this.state.activityScope
   this.memory.sync(this.state,true)
   if(previous!==this.state.activityScope)this.publish()
   else if(!this.job||!['running','paused'].includes(this.state.phase)){
    const accepted=this.memory.accept(this.viewedPath,event.activityScope,event.behavior)
    if(accepted&&this.state.contextHelp&&event.behavior.kind!=='dwell')this.publish({contextHelp:undefined})
   }
  }
  if(event.type==='behavior')return
  this.touched=true
  if(event.type==='permission'){
   // A new document can offer practice after a toolbar invocation. This
   // signal is separate from both a site grant and model consent.
   if(event.scope==='page'){
    const enabled=event.canLearnOnce===true&&!this.state.canLearn&&this.publicScreen&&this.isolatedPractice
    if(this.state.canLearnOnce===enabled)return
    this.state.canLearnOnce=enabled
    if(!enabled&&this.background?.oneOff)this.endBackground()
    if(!enabled&&this.job?.oneOff)this.halt(false)
    else this.publish()
    return
   }
   const canLearn=event.canLearn===true
   if(this.background?.oneOff&&canLearn)this.endBackground()
   if(this.job?.oneOff&&canLearn)this.halt(true)
   this.state.canLearn=canLearn
   this.state.canLearnOnce=false
   if(!canLearn){
    if(this.db.activity?.ticket(this.origin))this.db.activity.report(this.origin,'disable')
    this.halt(true)
    this.configure({remote:false,vision:false,mode:'semantic'})
    this.quiet=true
   }
   this.publish({canLearn,message:canLearn?this.t('已允许在本站练习。','Learning enabled for this site.'):this.t('已关闭本站学习与页面推理。','Learning and inference turned off for this site.')})
   return
  }
  if(!this.memoryOnly&&this.state.settings.remote&&this.publicScreen&&this.db.settings(this.origin).remote){
   if(event.reason==='interaction')this.trail.add(event.trace)
   if(event.reason==='return')this.trail.add({kind:'back'})
   if(event.reason==='error')this.trail.add({kind:'invalid',label:event.trace?.label})
  }
  const moved=event.reason==='navigation'||event.reason==='return'&&(event.path!==undefined||event.localOnly!==undefined)
  if(moved)this.state.meter=undefined
  else if(this.state.meter&&(event.reason==='interaction'||event.reason==='error')){
   // An original-page edit immediately retires the last preview, including
   // changes made while the floating panel is closed.
   this.publish({meter:undefined})
  }
  if(!moved&&!this.publicScreen)return
  if(moved){
   this.generation++
   this.state.insights=undefined
   this.viewedPath=event.path?.startsWith('/')?event.path:''
   this.advice.reset()
   this.state.siteHelp=undefined
   const next=event.path?.startsWith('/')&&URL.canParse(event.path,this.origin)?new URL(event.path,this.origin):undefined
   const wasPublic=this.publicScreen
   this.publicScreen=event.localOnly===undefined&&!!next&&next.origin===this.origin&&!privateRoute(next.href)
   this.memory.dismissHelp()
   this.state.localOnly=this.publicScreen?undefined:localTopic(event.localOnly)
   if(!this.publicScreen){
    this.viewedPath=''
    this.state.canLearnOnce=false
    this.state.title=this.state.site
    this.halt(true)
    return
   }
   if(!wasPublic&&this.state.settings.remote&&!this.memoryOnly)void this.models()
   // A single hint is valid for one document. Do not resume it even on a same-URL reload.
   if(this.background&&(this.background.oneOff||!this.publicScreen))this.endBackground()
   if(this.job?.phase==='guiding'&&!this.state.selected&&this.navigating!==this.job){
    this.job.cancel()
    this.job=undefined
    this.bridge.cancel()
    this.bridge.send({type:'cancel'})
   }
  }
  if(this.job?.handsOff(event)){
   this.audit('takeover',{reason:event.reason,paused:this.job.paused})
   this.halt(false)
   return
  }
  if(this.job?.phase==='learning'&&(event.reason==='navigation'||event.reason==='return')&&
     (this.job.oneOff||!this.publicScreen)){
   this.halt(false)
   return
  }
  if(moved&&(!this.job||this.job.phase==='asking')){
   if(this.job){
    this.job.cancel()
    this.job=undefined
    this.bridge.cancel()
   }
   if(this.state.selected)this.audit('context.cleared',{kind:event.reason,matched:event.path===this.viewedPath})
   this.viewedPath=event.path?.startsWith('/')?event.path:''
   this.state.title=this.state.site
   if(!this.publicScreen)this.state.settings={...this.state.settings,mode:'semantic',vision:false}
   this.ready()
   if(!this.memoryOnly&&this.publicScreen&&this.state.canLearn&&this.state.settings.remote&&this.db.settings(this.origin).remote&&
      this.advice.known(this.origin+this.viewedPath,this.state.settings.language)){
    this.touched=false
    this.rebindSite(this.generation)
   }
  }
  this.job?.post(event)
  if(this.job||this.quiet||this.hintSent||event.reason!=='return'&&event.reason!=='error')return
  // A sibling can change the site preference while this tab is open. Read
  // only on friction signals and never adopt another tab's model permission.
  const {hints,remote}=this.db.settings(this.origin)
  if(hints!==this.state.settings.hints){
   this.friction=[]
   this.publish({settings:{...this.state.settings,hints},hint:false})
  }
  if(!hints||!remote||!this.state.settings.remote||this.state.receipt){
   this.friction=[]
   return
  }
  const now=Date.now()
  this.friction=this.friction.filter(n=>now-n<=75_000)
  this.friction.push(now)
  if(this.friction.length>=2){
   this.hintSent=true
   this.publish({hint:true})
  }
 }
 private prepareSelection(mode:'export'|'metrics'|'conditions'){
  const offer=this.state.contextHelp,id=offer?.task?.id,scope=this.state.activityScope
  const download=mode==='export',workspace=mode==='conditions'?offer?.reuseSelection:undefined
  if(!id||!scope||!this.state.activityEnabled||this.state.receipt||this.state.handoff||
     !this.state.settings.remote||!this.db.settings(this.origin).remote)return
  if(mode==='conditions'?!workspace:!offer.selectedPeriod||offer.finished||download&&offer.selectedPeriod!=='export')return
  this.check()
  const path=this.viewedPath
  this.memory.confirmHelp(path)
  const activity=workspace==='estimate'?'quote':workspace==='filter'?'eventSearch':'data'
  const help=this.memory.acceptedCase(path,activity)
  if(!help||help.activity!==activity)return this.publish({contextHelp:undefined})
  const conflict=()=>new Stop(workspace?
   this.t('无法核对当前选择和结果。请等原页更新后重新选择。','Cannot verify the current selection and results. Let the page settle and select again.'):
   this.t('没有核对到刚才的报表。请收起菜单后重新选择周期。','Cannot verify the same report. Close any menu and select the period again.'),'conflict')
  const read=(page:Observation)=>{
   this.memory.sync(this.state,this.state.canLearn)
   if(this.state.activityScope!==scope||viewPath(page.url)!==path||this.memory.acceptedCase(path,activity)?.id!==help.id||
      !this.state.settings.remote||!this.db.settings(this.origin).remote)throw conflict()
   const matches=this.db.list(this.origin).flatMap(skill=>{
    if(skill.workflow?.kind!==(workspace??'report')||health(skill)!=='ready'||skill.businessFit===false)return []
    if(workspace){
     const values=currentChoices(skill,page)
     return values?[{skill,values}]:[]
    }
    const period=pagePeriod(skill,page)
    return period?[{skill,values:{p1:period} as Params}]:[]
   })
   if(matches.length!==1||matches[0].skill.id!==id||download&&!matches[0].skill.workflow?.canExport)throw conflict()
   return matches[0]
  }
  const message=workspace?this.t('正在核对原站选择和结果','Checking the selection and results'):this.t('正在核对当前报表','Checking the current report')
  return this.start('asking',message,async(x,j)=>{
   const first=await observe(x)
   const initial=read(first)
   if(workspace)await delay(workspace==='estimate'?440:160,x.signal)
   await j.checkpoint()
   const page=await observe(x)
   const {skill,values}=read(page)
   if(page.url!==first.url||digest(initial.values)!==digest(values)||initial.skill.version!==skill.version||
      initial.skill.verified!==skill.verified||workspace&&digest(first.workflow)!==digest(page.workflow))
    throw new Stop(this.t('页面条件或结果已变化，请重新选择。','The selection or results changed. Select again.'),'conflict')
   this.bindPreview(skill,page,{values,translations:[],reselect:[]},{})
   if(!this.preview?.choiceRevision)return
   this.preview.help=help
   if(download)this.preview.exportIntent=true
   this.state.reviewRequest={id,revision:this.preview.choiceRevision,export:download}
   this.state.prompt=workspace==='estimate'?this.t('已沿用原站配置。可修改条件，只试算费用，不会购买。','Review or change these settings. Estimate only, no purchase.'):
    workspace==='filter'?this.t('已沿用原站筛选。可修改条件，只查询，不会报名。','Review or change the filters. Search only, no registration.'):
    download?this.t('已读取原站周期。请确认是否下载这份报表。','Check this period before downloading the report.'):
    this.t('已读取原站周期。请核对后确认查看指标。','Review this period before checking the metrics.')
  })
 }
 private prepareMonthly(){
  const monthly=()=>{
   const first=this.state.habit
   if(!first)return
   const choices=[first,...first.others??[]].filter(h=>h.id&&h.monthExport)
   return choices.length===1?choices[0]:undefined
  }
  const habit=monthly(),offer=this.state.contextHelp
  if(!this.state.activityEnabled||!habit?.monthExport||!habit.id||
    offer&&(offer.finished||offer.selectedPeriod!=='export'||offer.task?.id!==habit.id)||
    this.state.receipt||this.state.handoff||!this.state.settings.remote||!this.db.settings(this.origin).remote)return
  const id=habit.id,scope=this.state.activityScope
  const valid=()=>{
   this.memory.sync(this.state,this.state.canLearn)
   const current=monthly()
   const reports=this.db.list(this.origin).filter(s=>s.workflow?.kind==='report'&&s.businessFit!==false&&
    health(s)==='ready'&&suggest([s],undefined,this.viewedPath))
   const skill=reports[0]
   const month=skill?.fields[0]?.choices?.filter(value=>periodKey(value)==='month')
   if(!scope||scope!==this.state.activityScope||!current?.monthExport||id!==current.id||
      reports.length!==1||skill.id!==id||!skill.workflow?.canExport||month?.length!==1)
    throw new Stop(this.t('常办事项已变化，请重新选择。','The usual task changed. Select it again.'),'conflict')
   return {skill,period:month[0]}
  }
  const initial=valid()
  return this.start('asking',this.t('正在准备本月报表预览','Preparing a preview for this month'),async(x,j)=>{
   const page=await observe(x)
   await j.checkpoint()
   const {skill,period}=valid()
   if(initial.skill.version!==skill.version||initial.period!==period)throw new Stop('报表选项已更新，请重新确认。','conflict')
   this.bindPreview(skill,page,{values:{p1:period},translations:[],reselect:[]},{})
   if(!this.preview?.choiceRevision)return
   this.preview.exportIntent=true
   this.state.reviewRequest={id,revision:this.preview.choiceRevision,export:true}
   this.state.prompt=this.t('本月是建议的统计周期。请核对范围，确认后才会下载。','This month is a suggested range. Review it before downloading.')
  },id)
 }
 private chooseReference(cmd:Extract<UiCommand,{kind:'select'}>){
  this.clearContext()
  const initialScope=this.state.activityScope
  const request=this.helpRequest('shortcut','查阅文档')
  return this.start('asking',this.t('正在核对查阅项目','Checking the selected item'),async x=>{
   const conflict=()=>new Stop(this.t('页面或查阅项目已变化，请重新选择。','The page or item changed. Choose again.'),'conflict')
   const {id,option}=cmd
   this.check()
   if(!this.publicScreen||!this.db.settings(this.origin).remote||this.state.suggestion!==id||
      Object.getPrototypeOf(cmd)!==Object.prototype||Reflect.ownKeys(cmd).length!==3||
      !option||Object.getPrototypeOf(option)!==Object.prototype||
      Reflect.ownKeys(option).length!==2||!Object.hasOwn(option,'index')||!Object.hasOwn(option,'version'))throw conflict()
   const {index,version}=option
   const shown=this.state.skills.find(s=>s.id===id)
   if(!shown?.referenceChoices||shown.status!=='ready'||shown.offPage||shown.version!==version||
      !Number.isInteger(index)||index<0||index>2||!shown.fields[0].choices?.[index])throw conflict()
   const saved=this.current(id)
   if(!canChooseReference(saved))throw conflict()
   const read=async()=>{
    const p=await observe(x)
    await x.checkpoint()
    const live=this.db.requireReady(saved)
    const binding=referenceBinding(live,p,index)
    if(!binding||binding.p1!==shown.fields[0].choices![index]||viewPath(p.url)!==this.viewedPath||
       this.state.suggestion!==id||suggest(this.db.list(this.origin),p)?.id!==id)throw conflict()
    return {live,p,binding}
   }
   let selected=await read()
   // Unrelated images may still be loading. Check the same visible
   // choice again without touching the page or bypassing confirmation.
   if(selected.p.settling){
    await delay(260,x.signal)
    const next=await read()
    if(next.binding.start!==selected.binding.start||next.binding.url!==selected.binding.url)throw conflict()
    selected=next
   }
   this.bindPreview(selected.live,selected.p,{values:{p1:selected.binding.p1},translations:[],reselect:[]},{})
   this.previewCase(selected.live,'',false,true,request,initialScope)
   request?.result('preview',{kind:'skill',id:selected.live.id})
   request?.finish()
   if(this.preview?.choiceRevision!==undefined)this.state.reviewRequest={id,revision:this.preview.choiceRevision,export:false}
   this.state.prompt=this.t('请核对所选项目，确认后再查阅原站。','Review the selected item before checking the site.')
  })
 }
 private choose(s:Skill,help?:HelpCase){
  this.clearContext()
  return this.start('asking',this.t('正在查看你已填的条件','Checking existing values'),async(x,j)=>{
   const p=await observe(x)
   await j.checkpoint()
   this.select(s,p)
   if(help&&this.preview?.id===s.id)this.preview.help=help
  },s.id)
 }
 private select(s:Skill,p:Observation,values:Params={},answer?:string,follow?:string[],draft?:DraftState){
  this.remember(p)
  if(this.state.selected!==s.id)this.clearContext()
  const seen=currentInputs(s,p),fields={...seen,...values}
  this.preview={binding:s.workflow?workflowBinding(p):undefined,id:s.id,version:s.version,verified:s.verified,path:digest(p.url),seen,explicit:values,choiceRevision:this.preview?.choiceRevision}
  this.state.selected=s.id
  this.library(p)
  const gaps=selectionContext(s,fields,draft).missing
  const missing=s.fields.filter(f=>gaps.includes(f.id)).map(f=>f.label)
  const hint=startAt(s,p)<0&&viewPath(s.entry)!==viewPath(p.url)?
   this.t('开始后会在当前标签打开本站已验证的入口。','Starting will open the saved entry in this tab.'):undefined
  this.state={...this.state,phase:'ready',message:'',detail:hint,answer,
    questions:follow?.length?follow:this.state.questions,
    prompt:health(s)!=='ready'?undefined:missing.length?this.t('还需要填写','Please fill in ')+missing.join(this.en?', ':'、'):
      isArticleSearch(s)?this.t('核对关键词后，选择「查询原站文章」。','Review the keyword and choose Search site articles.'):
      canChooseReference(s)?this.t('请预览查阅内容，再确认查阅。','Preview the selected reference before confirming.'):
      s.workflow?this.t('请核对条件，再选择「帮我办一次」。','Review the values before running.'):
      this.t('核对条件后，选择「指给我看」或「帮我办一次」。','Check these values, then choose Guide or Run.')}
 }
 /** Keep explicit blanks over the current page and discard only matching
  * panel edits. No draft value has to leave the panel for this decision. */
 private bindPreview(s:Skill,page:Observation,bound:Awaited<ReturnType<typeof bindRequest>>,retained:Params,answer?:string,follow?:string[],draft?:DraftState){
  const {values,translations,reselect}=bound
  const edits={...retained,...values}
  for(const id of reselect)edits[id]=''
  const fields=[...Object.keys(values),...reselect]
  const remaining=draft?{...draft,edits:draft.edits.filter(e=>!fields.includes(e?.field))}:undefined
  this.select(s,page,edits,reselect.length?undefined:answer,follow,remaining)
  const revision=++this.inputRevision
  this.state.inputUpdate={revision,fields}
  if(this.preview&&(reselect.length||s.fields.some(f=>f.kind==='select'&&Object.hasOwn(values,f.id))))
   this.preview.choiceRevision=revision
  if(reselect.length){
   const names=s.fields.filter(f=>reselect.includes(f.id)).map(f=>f.label)
   this.state.message=this.t('请重新选择'+names.join('、')+'。原网页没有改动。','Choose '+names.join(', ')+' again. The page is unchanged.')
  }
  if(translations.length)this.state.message=[this.state.message,this.t('请核对翻译后的选项 ','Check these translated options ')+translations.join(' · ')].filter(Boolean).join(' ')
 }
 private previewCase(selected:Skill,text:string,download:boolean|undefined,asked:boolean,request?:HelpRequest,initialScope?:string,priorValues?:Preview){
  if(this.preview){
   if(selected.workflow?.kind==='plan'){
    const needs=planNeeds(text)
    this.preview.planNeeds=needs.length?needs:priorValues?.planNeeds
   }
   const wantsFile=selected.workflow?.kind==='report'&&(download??reportDownload(text))
   const activity=wantsFile?'report':taskActivity(selected)
   if(wantsFile)this.preview.exportIntent=true
   const priorCase=liveCase(priorValues?.help)
   const continuing=priorCase&&(priorCase.activity===activity||
    priorCase.fromContext&&priorCase.activity==='data'&&activity==='report')?priorCase:undefined
   const lookup=activity==='articleSearch'||activity==='referenceLookup'
   if(continuing||asked||!selected.workflow&&!lookup){
    const ref=continuing??{id:randomUUID(),at:Date.now(),activity}
    this.preview.help=ref
    request?.bind(ref.id,lookup?'document':undefined)
    if(!continuing&&activity)this.memory.requested(this.viewedPath,activity,ref.id,initialScope)
   }
  }
 }
 private reviewWorkflow(selected:Skill,direct:{bound:MenuBinding;download:boolean},draft?:DraftState){
  if(this.preview?.choiceRevision!==undefined&&!direct.bound.reselect.length&&
     selected.fields.every(field=>Object.hasOwn(direct.bound.values,field.id)||
       selected.workflow?.kind==='estimate'&&field.choices?.length===1&&this.state.skills.find(k=>k.id===selected.id)?.fields
        .some(f=>f.id===field.id&&f.value===field.choices![0])&&!draft?.edits.some(e=>e.field===field.id))){
   this.state.reviewRequest={id:selected.id,revision:this.preview.choiceRevision,export:direct.download}
   this.state.prompt=direct.download?this.t('请核对周期，再确认是否下载原站报表。','Check the period before confirming the original download.'):
    selected.workflow?.kind==='meter'?this.t('请核对时长和公开配置，只估价，不下单。','Check the hours and public configuration. No purchase.'):
    selected.workflow?.kind==='plan'?this.t('核对原站公开价格与限额，不会购买。','Check listed prices and limits. No purchase will be made.'):
    selected.workflow?.kind==='estimate'?this.t('请核对配置。确认后只估算费用，不创建资源。','Check the configuration. Only a quote will be requested.'):
    selected.workflow?.kind==='filter'?this.t('请核对筛选条件。确认后只查看结果。','Review the filters. Only the results will be viewed.'):
    this.t('请核对周期，再确认是否查看指标。','Check the period before viewing the metrics.')
  }else if(selected.workflow?.kind==='report'&&direct.bound.reselect.length){
   this.state.message=this.t('原站没有这个周期，或存在多个选择。请重新选择统计周期。','The period is ambiguous or unavailable. Please choose a period.')
  }
 }
 private study(id?:string,focused=false,oneOff=false){
  this.check()
  if(!this.practiceAllowed(oneOff))
   throw new Stop(this.t('请先允许在这个网站学习。','Enable learning on this site first.'),'policy')
  const follow=focused?this.followUp:undefined
  if(focused&&(id||!follow||follow.scope!==this.state.focus||follow.until<Date.now())){
   this.clearContext()
   throw new Stop('没有待学习的操作，请先说出你想完成的事。','conflict')
  }
  const old=id?this.current(id):undefined
  const purpose:LearningPurpose=follow?
   {kind:'followUp',focus:follow.scope,originalRequest:follow.question,firstMatch:firstMatchRequested(follow.question)}:
   {kind:this.isolatedPractice?'discovery':'practice'}
  this.state.backgroundNotice=undefined
  const generation=this.generation
  const serviceGeneration=this.db.serviceGeneration(this.origin)
  if(follow)this.followUp=undefined
  this.clearContext()
  return this.start('learning',old?this.t('正在复验原操作','Checking the saved task'):this.t('正在读取当前页的入口','Reading the current page'),async(x,j)=>{
   if(!old?.workflow)await this.availability(x)
   if(follow&&fingerprint(await observe(x))!==follow.location)throw new Stop('页面已变化，请重新提问。','conflict')
   let saved:Skill[]=[]
   if(old){
    if(this.practice)await observe(x)
    const p:Progress={actions:0,agents:1,verified:0,started:Date.now(),elapsedMs:0,log:[]}
    const progress=()=>{if(this.job===j)this.publish({progress:{...p,elapsedMs:Date.now()-p.started}})}
    progress()
    const item=await recheck({...x,note:(agent,kind,text)=>{p.log.unshift({agent,kind,text,at:Date.now()});progress()}},old,()=>{p.actions++;progress()})
    await j.checkpoint()
    this.db.store(item,old)
    saved=[item];p.verified=1;progress()
    this.audit('rechecked',{id:item.id,version:item.version,steps:item.steps.length})
   }else saved=await learn(x,purpose,{
    ...(purpose.kind==='discovery'?{
     interactive:()=>{if(this.job===j)this.publish({learningInteractive:true})},
     detached:()=>this.job!==j||this.generation!==generation,
     present:(s:import('../core/services.js').Services,page:Observation)=>{
      if(this.closed||this.job!==j&&this.background!==j||j.signal.aborted||!this.practiceAllowed(oneOff)||!this.state.settings.remote||!this.db.settings(this.origin).remote)return
      const visible=this.generation===generation&&this.viewedPath===viewPath(page.url)&&this.publicScreen
      const siteHelp=this.advice.present(s,page,visible,serviceGeneration)
      if(!siteHelp&&visible)this.publish({siteHelp:undefined})
      if(siteHelp&&visible){
       this.publish({siteHelp,title:titleOf(page)})
       this.audit('business.display',{instant:!!s.instant,reviewed:s.reviewed,services:siteHelp.services.length,canPoint:siteHelp.services.some(t=>t.level!=='understood')})
      }
     }
    }:{}),
    progress:p=>{
     if(this.job===j)this.publish({progress:p,message:'',detail:undefined})
     else if(this.background===j&&this.state.background&&this.state.background.verified!==p.verified){
      this.publish({background:{...this.state.background,verified:p.verified}})
     }
    },
    known:this.db.list(this.origin).filter(s=>health(s)==='ready'),
    accept:s=>{
     if((this.job===j||this.background===j)&&!j.signal.aborted&&!this.closed){
      this.db.store(s)
      if(this.job===j&&!follow)this.library()
     }
    }
   })
   await j.checkpoint()
   if(this.background===j)return
   this.state.learningInteractive=undefined
   const p=await observe(x)
   await j.checkpoint()
   this.remember(p)
   this.library(p)
   if(follow&&p&&saved[0]&&fingerprint(p)===follow.location){
    // Bind the original request only after an independent verifier accepted the generic task.
    // A successful study opens a preview. There is no direct path from learning to execution.
    const item=saved[0]
    const direct=item.workflow?learnedChoices(item,follow.question):undefined
    const result=item.workflow?undefined:await interpret(x,follow.question,p,[item])
    const bound=direct?{...direct.bound,translations:[]}:result?.target===item.id?await bindRequest(x,item,follow.question,result.params):undefined
    const current=await observe(x)
    await x.checkpoint()
    if(fingerprint(current)!==follow.location)throw new Stop('页面已变化。已保存手册，请重新选择。','conflict')
    const live=this.db.get(this.origin,item.id,item.version)
    if(live.verified!==item.verified||health(live)!=='ready')throw new Stop('手册有更新，请重新选择。','stale')
    if(!bound){
     this.library(current)
     this.state={...this.state,phase:'ready',message:this.t('已保存新手册。请先查看它是否符合你的需要。','Saved a new task. Check whether it fits your request.'),detail:undefined}
     return
    }
    this.bindPreview(item,current,bound,{},this.t('这项操作已练习两次，尚未代办。请核对条件。','I verified this in two practice tabs. Check the values before running.'))
    if(direct){
     this.previewCase(item,follow.question,direct.download,true,follow.request,follow.activityScope)
     this.reviewWorkflow(item,direct)
     follow.request?.result('preview',{kind:'skill',id:item.id},item.title)
    }
    return
   }
   this.state.phase=saved.length||this.state.skills.length||this.state.siteHelp?'ready':'error'
   this.state.message=saved.length?
     old?this.t('复验通过，可以继续使用。','Verified again. Ready to use.'):this.t('已在本机保存 '+saved.length+' 项操作。','Saved '+saved.length+' verified tasks on this device.'):
     this.state.siteHelp?.services.some(t=>t.level!=='understood')?
      this.t('可以先给你指路。当前还没有核实可代办的新任务。','I can show you the entry. No new tasks have been verified for delegation.'):
    this.state.siteHelp?this.t('可以先问我这个网站怎么用。尚未验证可代办的操作。','You can ask about this site. No new tasks have been verified.'):this.t('未核实新操作。可以直接问我本页怎么用。','No new tasks verified. Ask me about this page.')
   this.state.detail=undefined
  },undefined,oneOff,follow?.request)
 }
 private checkedReplay(x:Experience,s:Skill,preview:Preview,params:Params):Experience{
  let initial=true
  return {...x,
   checkpoint:async()=>{
    await x.checkpoint()
    this.db.requireReady(s)
   },
   browser:async(req,signal)=>{
    const result=await x.browser(req,signal)
    if(req.tab==='current'&&['go','act','point'].includes(req.op))initial=false
    if(initial&&req.op==='observe'&&req.tab==='current'&&result.page){
     await x.checkpoint()
     this.db.requireReady(s)
     const p=result.page
     safePage(p,this.origin)
     const latest=currentInputs(s,p)
     if(digest(p.url)!==preview.path||s.workflow&&preview.binding!==workflowBinding(p)||s.fields.some(f=>preview.seen[f.id]!==latest[f.id])){
      // Preserve explicit edits, but never silently overwrite an intervening page edit.
      const edits={...preview.explicit}
      for(const {id} of s.fields)if(params[id]!==(preview.explicit[id]??preview.seen[id]))edits[id]=params[id]
      this.select(s,p,edits)
      throw new Stop('网页中的条件已改变，请再次核对后再操作。','conflict')
     }
    }
    return result
   }
  }
 }
 private execute(cmd:Extract<UiCommand,{kind:'run'|'guide'}>){
  this.check()
  const s=this.current(cmd.id)
  if(this.state.selected!==s.id||this.state.receipt||health(s)!=='ready')throw new Stop('请重新选择已通过验证的操作。','stale')
  const preview=this.preview
  if(!preview||preview.id!==s.id||preview.version!==s.version||preview.verified!==s.verified)
   throw new Stop('操作已更新，请重新选择并核对条件。','conflict')
  if(preview.choiceRevision!==cmd.choiceRevision)
   throw new Stop(this.t('选项已变化，请先重新选择，再核对条件。','The choices changed. Select an option again and review the values.'),'conflict')
  this.lastProblem=''
  this.lastStep=undefined
  if(cmd.kind==='guide'&&canChooseReference(s))
   throw new Stop(this.t('请先预览资料，再确认查阅。','Preview the reference before confirming.'),'policy')
  if(s.workflow&&cmd.kind==='guide')throw new Stop(this.t('该业务请核对条件后使用代办。','Review the parameters and use Run for this action.'),'policy')
  if(cmd.download!==undefined&&(cmd.download!==true||cmd.kind!=='run'||s.workflow?.kind!=='report'||!s.workflow.canExport))
   throw new Stop('只有已核对的报表入口可申请本次导出。','policy')
  const activity=cmd.download?'report':taskActivity(s)
  const lookup=activity==='articleSearch'||activity==='referenceLookup'
  const reference=liveCase(preview.help)
  const linked=reference&&(reference.activity===activity||reference.fromContext&&reference.activity==='data'&&activity==='report')?reference:undefined
  const request=this.helpRequest(cmd.kind,cmd.download?'导出报表':lookup?'查阅文档':s.title,{kind:'skill',id:s.id})
  // A direct search has its own attempt, without claiming a prior question.
  const caseId=linked?.id??(lookup?randomUUID():undefined)
  const initialScope=this.state.activityScope
  if(caseId)request?.bind(caseId,lookup?'document':undefined)
  // Each explicit attempt spends its association, including on failure or cancellation.
  preview.help=undefined
  preview.exportIntent=undefined
  return this.start(cmd.kind==='guide'?'guiding':'running',this.t('正在核对当前步骤','Checking the current step'),async(x,j)=>{
   if(!s.workflow)await this.availability(x)
   else await x.checkpoint()
   let receipt
   // A grant or clear during the availability check belongs to a different scope.
   // Distinguish repeated direct runs without opening a help request.
   const finish=cmd.kind==='run'&&activity&&initialScope&&this.state.activityScope===initialScope?
    this.memory.begin(this.viewedPath,activity,caseId??randomUUID()):undefined
   try{
    receipt=await runSkill({
     skill:describeLearned(s,cmd,lookup),params:cmd.params,signal:j.signal,
     context:{context:activitySteps(this.trail.items())},
     perform:async params=>{
       const proof=await replay(this.checkedReplay(x,s,preview,params),s,params,cmd.kind,{planNeeds:preview.planNeeds,download:cmd.download,wait:j.next,progress:(step,detail)=>{
        if(this.job!==j||j.paused)return
        this.lastStep=this.t('第 ','Step ')+step.index+' / '+step.total
        const guide=cmd.kind==='guide'?step:undefined
        this.publish({guide,message:guide?'':step.instruction,detail})
       }})
       if(activity==='articleSearch'&&proof.articles!==true)
        throw new Stop(this.t('没有核对到匹配的帮助文章。','No matching help article was verified.'),'evidence')
       if(activity==='referenceLookup'&&(!proof.content?.trim()||s.section&&proof.source?.kind!=='section'))
        throw new Stop(this.t('没有核对到所选的原站资料。','The selected reference could not be verified.'),'evidence')
       await j.checkpoint()
       return proof
     },
     result:()=> 'verified',record:this.recordService
    })
   }catch(e){
    finish?.(this.viewedPath,cmd.download||j.signal.aborted||e instanceof Stop&&e.code==='conflict'?'unconfirmed':'failed')
    if(!j.signal.aborted&&e instanceof Stop){
     if(e.code==='stale'&&x.config.mode!=='visual')this.db.update(s,'stale')
     if(e.code==='evidence'&&e.affectsHealth&&cmd.kind==='run')this.db.update(s,'fail')
    }
    throw e
   }
   finish?.(this.viewedPath,'verified')
   this.db.update(s,'use')
   request?.result('verified',undefined,undefined,receipt.corrections)
   this.clearContext()
   this.state={...this.state,...blank,phase:'success',message:'',receipt}
   this.library()
  },s.id,false,request)
 }
 private query(text:string,draft?:DraftState){
  // A new question closes the previous manual follow-through. A correction
  // can still carry the exact task's case through its validated preview.
  this.memory.dismissHelp()
  this.check()
  text=calendarQuestion(text,this.state.skills.find(s=>s.id===this.state.selected)?.fields)
  if(typeof text==='string'&&text.includes('\n')){
   if(text.length>320)throw new Stop(this.t('消息请控制在 320 字以内。','Use at most 320 characters.'))
   assertPublicText(text,320)
  }else assertPublicValue(text,320)
  const prior=this.state.selected
  const lastHint=this.locator?.target
  const priorValues=this.preview
  const initialScope=this.state.activityScope
  this.trail.beginQuestion()
  const request=this.helpRequest('question',text)
  return this.start('asking',this.t('正在看当前页面','Reading the page'),async(x,j)=>{
   const p=await observe(x)
   this.remember(p)
   const skills=this.db.list(this.origin)
   const active=skills.find(s=>s.id===prior&&s.id===priorValues?.id&&s.version===priorValues.version&&s.verified===priorValues.verified)
   if(draft&&(!active||active.id!==draft.id||active.version!==draft.version||!Array.isArray(draft.edits)))
     throw new Stop(this.t('这项操作已更新，请重新选择。','This task changed. Please select it again.'),'conflict')
   // Only prefill an independently verified search on its original empty form.
   // A question about exporting a report in the docs must not start a download.
   const keyword=articleRequest(text,!!active&&isArticleSearch(active))
   const emptySearch=(page:Observation)=>helpSearchPage(page)&&page.controls.find(c=>c.role==='search')?.value===''
   const searches=keyword&&emptySearch(p)?skills.filter(s=>isArticleSearch(s)&&s.businessFit!==false&&
    health(s)==='ready'&&startAt(s,p)===0):[]
   const article=searches.length===1?searches[0]:undefined
   const currentAction=keyword?undefined:currentReportAction(text)
   const reportContext=!!p.reportView||active?.workflow?.kind==='report'||
    skills.some(s=>s.workflow?.kind==='report')&&/报表|指标|访客|访问统计|\b(?:report|metrics|stats)\b/i.test(text)
   const visibleRequest=reportContext?currentAction:undefined
   const onScreen=visibleRequest?skills.filter(s=>s.workflow?.kind==='report'&&health(s)==='ready'&&s.businessFit!==false&&pagePeriod(s,p)):[]
   if(visibleRequest){
    // A failed or conflicting reference must invalidate the prior Run card.
    this.clearContext()
    this.state.selected=undefined
    this.state.choiceRevision=undefined
    if(onScreen.length!==1)throw new Stop(this.t('没有核对到唯一的当前周期。请收起报表菜单，或直接告诉我想用哪个周期。','I could not verify one period here. Close open menus or specify the period.'),'conflict')
    const fromPage=/当前页|本页|原站|页面|on-screen/i.test(text)
    const old=priorValues?.explicit.p1
    if(!fromPage&&active?.workflow?.kind==='report'&&(active!==onScreen[0]||draft?.edits.some(e=>e.field==='p1')||
       old!==undefined&&old!==pagePeriod(active,p)))
     throw new Stop(this.t('助手里选的周期和原网页可能不同。请指定周期，或说“导出当前页面的报表”。','The period in Relay may differ from the page. Specify a period or say “export the on-screen report”.'),'conflict')
   }
   const topicHint=keyword?'other':visibleRequest?'report':workflowTopic(text)??(skills.some(s=>s.workflow?.kind==='plan'&&health(s)==='ready'&&
    planChoice(s,text)?.values.p1)?'plan':undefined)
   const articleMismatch=!!topicHint&&!keyword&&!mentionsArticles(text)
   const compatible=active&&!(articleMismatch&&isArticleSearch(active))&&
    (keyword?active===article:compatibleGoal(active,text,topicHint))?active:undefined
   if(active&&!compatible){
    this.clearContext()
    this.state.selected=undefined
   }
   const selection=active&&compatible?selectionContext(active,{...currentInputs(active,p),...priorValues?.explicit},draft):undefined
   const candidates=(compatible&&!topicHint?[compatible]:skills).flatMap(s=>{
    if(health(s)!=='ready'||s.businessFit===false||!s.workflow||!compatibleGoal(s,text,topicHint))return []
    if(s.workflow.kind==='meter'){
     const p1=meterDuration(text),p2=s.fields[1]?.choices?.[0]
     if(!p1||!p2)return []
     return [{skill:s,download:false,bound:{values:{p1,p2} as Params,reselect:[] as string[]}}]
    }
    if(visibleRequest){
     if(onScreen[0]!==s)return []
     const p1=pagePeriod(s,p)!
     return [{skill:s,download:visibleRequest==='export',bound:{values:{p1},reselect:[]}}]
    }
    const ask=reportRequest(s,text,s===active)
    if(ask){
     // A correction to the period keeps the pending export. A distinct
     // metrics request never inherits the previous download intent.
     if(s===active&&priorValues?.exportIntent&&reportPeriodEdit(text))ask.download=true
     return [{skill:s,...ask}]
    }
    const plan=planChoice(s,text,s===active)
    if(plan){
     // A new requirement, such as yearly instead of monthly, should not
     // reset a chosen version. Never overwrite a more recent panel edit.
     if(active===s&&!plan.reselect.length&&!Object.keys(plan.values).length&&
       !draft?.edits.some(edit=>edit.field==='p1')&&priorValues?.explicit.p1&&s.fields[0].choices?.includes(priorValues.explicit.p1))
       plan.values.p1=priorValues.explicit.p1
     return [{skill:s,download:false,bound:plan}]
    }
    const reviewed=active===s&&priorValues?{...priorValues.seen,...priorValues.explicit}:undefined
    if(reviewed)for(const edit of draft?.edits??[]){
     const pick=s.fields.find(f=>f.kind==='select'&&f.id===edit?.field)
     if(!pick)continue
     const named=edit.filled===true&&edit.kept===true&&keptMenuChoice(text,pick.choices,pick.label)
     if(named)reviewed[pick.id]=named
     else delete reviewed[pick.id]
    }
    const bound=workflowChoices(s,text,reviewed)
    // A bare location or one generic label cannot pick a task on its own.
    if(!bound||active!==s&&Object.keys(bound.values).length<2&&
      !(s.workflow.kind==='estimate'?/报价|费用|成本|估价|价格|多少钱|云服务器|云主机|\b(?:price|cost|estimate|quote)\b/i:
        /黑客松|赛事|比赛|活动|竞赛|\b(?:events?|competitions?|hackathons?)\b/i).test(text))return []
    return [{skill:s,download:false,bound}]
   })
   const direct=article&&keyword?{skill:article,download:false,bound:{
    values:{[article.fields[0].id]:keyword},reselect:[] as string[]}}:candidates.length===1?candidates[0]:undefined
   if(direct?.download&&!direct.skill.workflow?.canExport)
    throw new Stop(this.t('已核对统计数据，尚未核对到导出入口。可以先查看指标。','Only the metrics have been verified. Export is unavailable.'),'evidence')
   const local:import('../core/mind.js').Interpretation|undefined=direct?{target:direct.skill.id,intent:'run',answer:'',questions:[],
    params:Object.entries(direct.bound.values).map(([field,value])=>({field,value}))}:
    active&&selection&&health(active)==='ready'?localReply(active,text,selection,this.en):undefined
   const directions=!compatible?localLocation(p,text,lastHint):undefined
   let decision=local??directions
   if(!decision){
    try{
     await this.availability(x)
     decision=await interpret(x,text,p,skills,await capture(x),selection,this.trail.render(this.en),this.state.siteHelp?.position,this.advice.questionEntries(p,this.state.siteHelp))
    }catch(e){
     // An unavailable model must never reactivate a choice just ruled out.
     // Discard affected fields locally without another inference request.
     if(active&&compatible&&priorValues&&!stopped(e)&&!j.signal.aborted){
      const rejected=await bindRequest(x,active,text,[],true)
      await j.checkpoint()
      if(rejected.reselect.length)this.bindPreview(active,p,rejected,priorValues.explicit,undefined,undefined,draft)
     }
     throw e
    }
   }
   const q=decision
   const proposed=skills.find(s=>q.target===s.id)
   const fallback=compatible&&(!compatible.workflow||!!local||!!topicHint)?compatible:undefined
   const selected=proposed||(!q.focus&&['explain','none'].includes(q.intent)?fallback:undefined)
   if(selected&&isArticleSearch(selected)&&articleMismatch)
    throw new Stop(this.t('帮助文档检索无法完成这项业务。请在原站打开相应的业务页面。','An article search cannot perform this task. Open the relevant workspace.'),'policy')
   if(selected?.workflow&&!compatibleGoal(selected,text,topicHint))
    throw new Stop(this.t('当前已核对的操作不符合这次需求。原网页没有改动。','This task does not match the new request. The page is unchanged.'),'policy')
   // A separate page question must not bind values into the open task.
   const citation=!local&&!q.target&&!q.focus&&q.intent==='explain'&&'source' in q?q.source:undefined
   if(!direct&&selected?.workflow&&['guide','run'].includes(q.intent)&&businessGoal(text)==='blocked')
    throw new Stop(this.t('这项请求超出了已经核对的操作范围。原网页没有改动。','This request is outside the verified workflow. The page is unchanged.'),'policy')
   const fields=selected&&!citation?direct&&direct.skill===selected?{...direct.bound,translations:[]}:await bindRequest(x,selected,text,q.params):undefined
   await j.checkpoint()
   const current=await observe(x)
   if(current.url!==p.url||titleOf(current)!==titleOf(p))throw new Stop('页面已变化，请重新提问。','conflict')
   if(article&&(!emptySearch(current)||startAt(article,current)!==0))
    throw new Stop(this.t('原站搜索框已变化，请先核对。','The search box changed. Please check the page.'),'conflict')
   if(visibleRequest&&(!direct||pagePeriod(direct.skill,current)!==direct.bound.values.p1))
    throw new Stop(this.t('当前报表周期已变化，请再核对一次。','The report period changed. Please check again.'),'conflict')
   // Keep model predictions out of a pending action. Only verified page lines can become a receipt.
   const pending=!local&&(!!q.focus||!!selected&&['guide','run'].includes(q.intent))
   const quote=livePassage(p,current,citation)
   if(citation&&!quote)throw new Stop(this.t('页面原文已变化，请重新查看。','The source text changed. Please check the page again.'),'conflict')
   const pointer=!selected&&!q.target&&!local&&q.pointRef?freshPointer(p,current,q.pointRef):undefined
   if(directions&&(!pointer||localLocation(current,text,lastHint)?.pointRef!==pointer.ref))
    throw new Stop(this.t('页面入口发生变化，请重新提问。','The entry changed. Please ask again.'),'conflict')
   const directory=pointer&&current.controls.some(c=>c.ref===pointer.ref&&resourceSignpost(c))
   const excerpt=quote?this.t('本页原文 · ','On this page · ')+quote.label+'\n'+quote.body:undefined
   const spot=pointer&&(directions||directory)?locationAnswer(current,pointer.ref,this.en):undefined
   const answer=spot?directions&&excerpt?[excerpt,spot].join('\n'):spot:
    excerpt??(pending&&(!q.pointRef||!!selected)?undefined:safeText(q.answer,260))
   const follow=q.questions.map(t=>safeText(t,90)).filter(Boolean).slice(0,2)
   if(selected&&quote){
    const previous=selected===active&&priorValues?.path===digest(current.url)?priorValues:undefined
    this.select(selected,current,previous?.explicit,answer,follow,previous?draft:undefined)
    if(this.preview&&previous){
     this.preview.planNeeds=previous.planNeeds
     this.preview.exportIntent=previous.exportIntent
     this.preview.help=liveCase(previous.help)
    }
   }else if(selected&&fields){
    const retained=priorValues?.id===selected.id&&priorValues.version===selected.version&&priorValues.verified===selected.verified?priorValues.explicit:{}
    this.bindPreview(selected,current,fields,retained,answer,follow,selected.id===active?.id?draft:undefined)
    this.previewCase(selected,text,direct?.download,!!direct||q.intent==='run'||q.intent==='guide',request,initialScope,active===selected?priorValues:undefined)
    if(article&&direct&&selected===article){
     this.state.prompt=this.t('请核对关键词。点击查询只会搜索原站公开的帮助文章。','Review the keyword. Search only looks up public help articles on this site.')
    }else if(direct&&selected===direct.skill)this.reviewWorkflow(selected,direct,draft)
    else if(local&&answer&&!fields.reselect.length)this.state.prompt=answer
    else if(!fields.reselect.length&&q.params.some(item=>item.value&&!Object.hasOwn(fields.values,item.field)))
     this.state.message=[this.t('有些条件无法确定，我没有改动这些字段，请核对。','Some conditions were unclear. Please review the unchanged fields.'),this.state.message].filter(Boolean).join(' ')
   }else{
    this.clearContext()
    this.state.selected=undefined
    this.library(current)
    this.followUp=offer(q.focus,text,current)
    // A verified workflow can attach the original help gesture to its
    // preview. An abandoned offer is finalized by discardOffer instead.
    const goal=this.followUp&&businessGoal(text)
    if(this.followUp&&goal&&goal!=='blocked'){
     this.followUp.request=request
     this.followUp.activityScope=initialScope
    }
    const target=pointer?.target
    if(target)this.locator={target,key:randomUUID()}
    const related=pointer&&this.state.canLearn&&this.advice.routeFor(current,this.state.siteHelp,pointer.ref)
    const fieldsGuide=pointer?offerFields(current,pointer.ref):undefined
    const locator=this.locator&&{key:this.locator.key,label:this.locator.target.label,...(related?{related}:{}),...(fieldsGuide?{fieldsGuide}:{})}
    const message=target&&this.followUp?this.t('本页可以先从「'+target.label+'」开始。完整结果还需要核对。','Start at “'+target.label+'” on this page. The requested result still needs verification.'):''
    this.state={...this.state,phase:skills.length?'ready':'idle',answer:pending?undefined:answer,message,questions:follow,focus:this.followUp?.scope,locator}
   }
   if(quote)this.state.cited=true
   const topic=(directions?undefined:quote?.label)||selected?.title||this.followUp?.scope||pointer?.topic||(!local&&!q.target&&q.topicRef?freshPointer(p,current,q.topicRef)?.topic:undefined)
   request?.result(quote?'explained':selected?'preview':pointer&&this.followUp?'entryOnly':
    this.state.answer||pointer&&this.state.message?'explained':'unconfirmed',
    selected&&!quote?{kind:'skill',id:selected.id}:undefined,topic)
   if(topic)this.trail.add({kind:'ask',label:topic})
   this.audit('understood',{matched:!!selected&&!quote,fields:quote?0:q.params.length,steps:this.trail.items().length,pointed:!!this.state.locator})
  },prior,false,request)
 }
 private service(cmd:Extract<UiCommand,{kind:'service'}>){
  this.check()
  const {entry,item,view}=this.advice.get(cmd.key,this.state.siteHelp)
  const mode=cmd.mode
  if(!['guide','point','open','explain'].includes(mode)||!this.publicScreen||viewPath(entry)!==this.viewedPath)
   throw new Stop('页面有变化，请重新查看。','stale')
  const request=this.helpRequest(mode==='explain'?'question':mode==='open'?'navigate':mode,item.title,{kind:'service',id:item.key})
  if(mode==='explain'){
   this.clearContext()
   this.trail.add({kind:'ask',label:item.title})
   const sequence=view.steps?.length?view.steps.join(' → '):view.entry
   const explanation=[item.description,item.reason,sequence].filter(Boolean).join('\n')
   request?.result('explained');request?.finish()
   this.audit('service.explain',{verified:view.level==='route'})
   this.publish({...blank,phase:'ready',answer:explanation,message:''})
   return
  }
  const route=mode==='point'?undefined:item.route
  if(view.level==='understood'||mode!=='point'&&(view.level!=='route'||!route||!this.state.canLearn))
   throw new Stop(this.t('请先核实入口并允许本站访问。','First verify the entry and grant site access.'),'conflict')
  this.clearContext()
  this.trail.add({kind:'ask',label:item.title})
  return this.start(mode==='open'?'running':'guiding',this.t('核对服务入口','Checking the entry'),async(x,j)=>{
   if(x.config.mode==='visual')await this.availability(x)
   const p=await observe(x)
   const ref=serviceRef(p,item)
   if(!ref||startURL(p.url)!==entry)throw new Stop('当前入口已经变化，请重新查看。','stale')
   if(mode==='point'){
    const target=proposeLocator(p,ref)
    if(!target)throw new Stop('没有找到唯一可信的入口。','stale')
    await pointOnly(x,target,{wait:j.next,corrected:n=>request?.result('pointed',undefined,undefined,n),show:(instruction,detail)=>{
     if(this.job===j&&!j.paused)this.publish({guide:{instruction,index:1,total:1,pointOnly:true},message:'',detail})
    }})
    await j.checkpoint()
    request?.result('pointed')
    this.state={...this.state,...blank,phase:'ready',message:this.t('本页指路结束。没有代为点击。','Hint closed. No clicks were made for you.')}
    return
   }
   if(!route||!this.state.canLearn)throw new Stop('请先确认本站访问权限。','policy')
   this.navigating=j
   let corrections=0
   const result=await followService({...x,audit:(event,data)=>{
    if(event==='route.arrived'&&typeof data.misses==='number')corrections=data.misses
    x.audit(event,data)
   }},route,mode,{wait:j.next,progress:(guide,detail)=>{
    if(this.job===j&&!j.paused)this.publish({guide:mode==='guide'?guide:undefined,message:mode==='open'?guide.instruction:'',detail})
   }},p)
   await j.checkpoint()
   this.remember(result)
   this.library(result)
   request?.result('arrived',undefined,undefined,corrections)
   this.trail.add({kind:'open',label:item.entry})
   const headings=readOutline(route.title,route.outlineKey,result)
   this.state={...this.state,...blank,phase:'ready',
    message:this.t('已到达「'+route.destination+'」，请在原页继续。','Reached “'+route.destination+'”. Continue on the website.'),
    answer:routePreview(route)?.text,
    prompt:headings?[this.t('原站列出的步骤，仅供参考，尚未执行。','Steps on the page for reference. No steps executed.'),...headings].join('\n'):undefined}
  },undefined,false,request)
 }
 private guideFields(key:string,stamp:string){
  this.check()
  const changed=()=>new Stop(this.t('字段或入口已变化，请重新查看页面。','The fields or entry changed. Check the page again.'),'stale')
  if(!this.publicScreen||this.state.selected||this.state.receipt||this.state.handoff||!key||
    !['idle','ready'].includes(this.state.phase)||!/^[0-9a-f]{24}$/.test(stamp))throw changed()
  const locator=this.state.locator?.key===key&&this.locator?.key===key?this.locator:undefined
  const service=locator?undefined:this.state.siteHelp?.services.find(s=>s.key===key&&s.level==='point')
  const fieldSet=locator?this.state.locator?.fieldsGuide:service?.fieldsGuide
  if(!fieldSet||fieldSet.stamp!==stamp)throw changed()
  const stored=service?this.advice.get(key,this.state.siteHelp):undefined
  const subject=locator?.target.label||service?.title
  if(!subject)throw changed()
  const request=this.helpRequest('guide',subject,service?{kind:'service',id:key}:undefined)
  this.clearContext()
  this.trail.add({kind:'ask',label:subject})
  return this.start('guiding',this.t('正在核对填写顺序','Checking the fields'),async(x,j)=>{
   if(x.config.mode==='visual')await this.availability(x)
   const current=await observe(x)
   const ref=locator?stillPointable(current,locator.target):
    stored&&startURL(current.url)===stored.entry?serviceRef(current,stored.item):undefined
   if(!ref)throw changed()
   const corrections=await followFields(x,current,ref,stamp,{
    wait:j.next,
    show:(guide,detail)=>{if(this.job===j&&!j.paused)this.publish({guide,detail,message:''})},
    corrected:n=>request?.result('pointed',undefined,undefined,n)
   })
   await j.checkpoint()
   this.library()
   request?.result('pointed',undefined,undefined,corrections)
   this.audit('fields.guided',{steps:fieldSet.labels.length+1,corrections})
   this.state={...this.state,...blank,phase:this.state.skills.length?'ready':'idle',
    message:this.t('指引结束。请在网页上核对查询条件和结果。','Guidance finished. Check the form and results on the website.')}
  },undefined,false,request)
 }
 private locate(key:string){
  this.check()
  const request=this.locator
  if(!request||request.key!==key||this.state.locator?.key!==key||this.state.selected||this.state.handoff||
     !['idle','ready'].includes(this.state.phase))throw new Stop(this.t('这条指路提示已失效，请重新提问。','This hint expired. Please ask again.'),'conflict')
  const help=this.helpRequest('point',request.target.label)
  this.clearContext()
  return this.start('guiding',this.t('正在核对目标位置','Checking the target'),async(x,j)=>{
   if(x.config.mode==='visual')await this.availability(x)
   await pointOnly(x,request.target,{wait:j.next,corrected:n=>help?.result('pointed',undefined,undefined,n),show:(instruction,detail)=>{
    if(this.job===j&&!j.paused)this.publish({guide:{instruction,index:1,total:1,pointOnly:true},message:'',detail})
   }})
   await j.checkpoint()
   this.library()
   help?.result('pointed')
   this.state={...this.state,...blank,phase:this.state.skills.length?'ready':'idle',
    message:this.t('已结束本页指路，没有代为点击。','Hint closed. No clicks were made for you.')}
  },undefined,false,help)
 }
 private summary(){
  this.clearLocator()
  const task=this.state.skills.find(s=>s.id===this.state.selected)
  const metered=!task&&this.state.meter&&this.state.canLearn&&this.state.settings.remote&&this.publicScreen
  const pending=this.meterCase
  const sameReview=pending&&pending.scope===this.state.activityScope&&pending.key===this.state.meter?.key&&
   this.memory.acceptedCase(this.viewedPath,'quote')?.id===pending.caseId
  const meterSummary=this.state.contextHelp?.currentMeter?this.state.contextHelp.summary:sameReview?pending.summary:undefined
  if(metered&&(this.state.contextHelp?.currentMeter||sameReview))this.memory.handoff(this.viewedPath)
  const {subject,steps}=this.trail.handoff(this.en)
  const support=this.helpRequest('handoff',task?.title??(metered?'估算云资源费用':subject??''),task?{kind:'skill',id:task.id}:undefined)
  support?.result('prepared');support?.finish()
  const info=[this.t('你好，我在操作时遇到了问题。','Hello, I need help with a task.'),
   this.t('所在网站为 ','Site ')+this.state.site,
   task&&this.t('想完成 ','My goal is ')+task.title,
   metered&&!meterSummary&&this.t('我在云服务器按量计价页，想核对当前配置的实例和系统盘费用。','I am on the hourly pricing page and need to check the compute and system disk charges.'),
   metered&&meterSummary&&meterSummary.split('\n').slice(1).join('\n'),
   !task&&!metered&&subject&&this.t('想了解 ','I need help with ')+subject,
   !metered&&steps.length&&this.t('刚才的操作 ','Recent actions ')+steps.join(' → '),
   this.lastStep,this.lastProblem&&this.t('遇到的提示为 ','Message ')+this.lastProblem,
   this.t('请告诉我下一步该怎么操作。','Please tell me what to do next.')]
  this.publish({handoff:info.filter(Boolean).join('\n'),receipt:undefined,hint:false,meter:undefined})
 }
 private meter(input:Extract<UiCommand,{kind:'meter'|'meterOffer'}>){
  const s=this.state,path=this.viewedPath,scope=s.activityScope
  if(this.job||this.background||s.selected||s.handoff||s.receipt||s.insights||s.localOnly||!this.publicScreen||
     !s.canLearn||!s.settings.remote||!['idle','ready'].includes(s.phase)||!this.db.settings(this.origin).remote||
     !/^\/(?:price|pricing|cost)\/(?:product|calculator|estimate)$/.test(path))return
  const offer=s.meter
  if(input.kind==='meterOffer'){
   if(input.quote===undefined){if(offer)this.publish({meter:undefined});return}
   if(!validMeterQuote(input.quote)||offer&&sameMeter(offer.quote,input.quote))return
   const meter={quote:input.quote,key:randomUUID()}
   // A passive page hint can arrive just before the first stable quote.
   // Upgrade the suggestion without creating a second customer request.
   const late=!offer&&s.contextHelp&&!s.contextHelp.finished
   if(late){
    const contextHelp=this.memory.request({...s,meter},path,{activity:'quote',facet:'cost',kind:'open'},[],false)
    return this.publish({meter,contextHelp})
   }
   const clear=s.contextHelp?.currentMeter||s.contextHelp?.task?.id&&s.skills.some(k=>k.id===s.contextHelp?.task?.id&&k.workflow==='meter')
   return this.publish({meter,...(clear?{contextHelp:undefined}:{})})
  }
  if(!offer||offer.key!==input.key||!validMeterQuote(offer.quote))return
  this.touched=true
  const quote=offer.quote
  if(input.action==='cancel'){
   if(offer.review)this.publish({meter:{quote,key:randomUUID()}})
   return
  }
  if(input.action==='preview'){
   const hours=input.hours===undefined?quote.hours:input.hours
   if(!Number.isSafeInteger(hours)||hours<1||hours>8760)return
   const key=randomUUID()
   const prior=offer.review&&this.meterCase?.key===offer.key&&this.meterCase.scope===scope?this.meterCase:undefined
   // A request for help and the preview it opens are one customer case.
   if(!prior&&s.contextHelp?.currentMeter)this.memory.confirmHelp(path)
   const linked=s.contextHelp?.currentMeter?this.memory.acceptedCase(path,'quote'):undefined
   const caseId=prior?.caseId??linked?.id??randomUUID()
   if(!prior&&!linked)this.memory.requestedQuote(path,caseId,scope)
   // Keep the category-only help note through preview edits, bound to the
   // same accepted request. Values and generic widget labels stay out.
   const summary=linked?s.contextHelp?.summary:prior?.summary
   this.meterCase={key,caseId,scope,summary}
   return this.publish({meter:{quote,key,review:true,targetHours:hours},contextHelp:undefined,hint:false})
  }
  const hours=offer.targetHours
  if(input.action!=='check'||input.hours!==undefined||!offer.review||!hours)return
  const caseId=this.meterCase?.key===offer.key&&this.meterCase.scope===scope?this.meterCase.caseId:randomUUID()
  const request=this.helpRequest('run','估算云资源费用')
  const t=this.t
  return this.start('running',t('正在核对实例和系统盘的原站费用','Verifying compute and disk charges'),async x=>{
   const start=Date.now()
   await x.checkpoint()
   const finish=scope&&this.state.activityScope===scope?this.memory.begin(path,'quote',caseId):undefined
   try{
    const receipt=await runSkill({
     skill:{id:'meter',version:'1',source:'learned',page:'pricing',intent:'meter',action:'run',success:'verified'},
     context:{context:activitySteps(this.trail.items())},params:{hours},signal:x.signal,
     perform:async({hours},signal)=>{
      const reply=await x.browser({op:'meter',tab:'current',quote,key:offer.key,hours},signal)
      await x.checkpoint()
      const result=reply.meter
      if(reply.tab!=='current'||this.viewedPath!==path||!result||!sameMeter(quote,result.quote,quote.hours!==hours)||
         result.quote.hours!==hours||!validMeterReceipt(result.quote,result.receipt))
       throw new Stop(t('原站明细和当前配置无法核对，请查看计算器。','Could not verify the breakdown for this configuration.'),'evidence')
      return costReceipt(result,start,this.en)
     },
     result:()=> 'verified',record:this.recordService
    })
    finish?.(path,'verified')
    request?.result('verified')
    this.clearContext()
    this.state={...this.state,...blank,phase:'success',message:'',receipt}
    this.library()
   }catch(e){finish?.(path,'unconfirmed');throw e}
  },undefined,false,request)
 }
 handle(input:UiCommand,memoryId?:string):void|Promise<void>{
  try{
   if(this.closed||!input||typeof input.kind!=='string')return
   if(this.memoryOnly&&!(input.kind==='memory'&&['disable','clear'].includes(input.action)))return
   if(input.kind==='localHelp'){
    if(!this.publicScreen&&localCommand(input)){
     this.memory.localHelp(this.state,this.state.canLearn,input)
     this.publish()
    }
    return
   }
   if(!this.publicScreen){
    if(input.kind==='learn'||input.kind==='run'||input.kind==='guide')
     throw new Stop('当前页面仅支持本机求助。','policy')
    if(!localCommand(input))return
    if(input.kind==='refresh')return this.publish()
   }
   if(input.kind==='meter'||input.kind==='meterOffer')return this.meter(input)
   if(input.kind!=='contextHelp'||input.action!=='preview')this.touched=true
   const selected=this.preview&&!this.job?this.state.skills.find(s=>s.id===this.state.selected):undefined
   const editing=input.kind==='ask'&&selected&&(menuReply(input.text,selected.fields)||numericReply(input.text))
   const cmd=input.kind==='ask'&&!editing?command(input.text,this.state)??input:input
   if(cmd.kind==='memory'){
    if(!['open','refresh','enable','disable','clear','close'].includes(cmd.action))return
    if(this.job&&!['disable','clear'].includes(cmd.action))return
    if(!this.state.insights&&cmd.action!=='open'&&cmd.action!=='disable'&&cmd.action!=='clear')return
    if(cmd.action==='clear'||cmd.action==='disable')this.trail.clear()
    this.memory.report(this.state,cmd.action,this.publicScreen&&this.state.canLearn)
    const insights=cmd.action==='close'||this.job?undefined:this.db.support.report(this.origin,'open')
    this.publish({insights,contextHelp:undefined},memoryId)
    return
   }
   if(cmd.kind==='insights'){
    if(this.job||!['open','refresh','enable','disable','clear','close'].includes(cmd.action))return
    if(!this.state.insights&&cmd.action!=='open')return
    if(!this.publicScreen&&cmd.action==='enable')throw new Stop('当前页面不支持开启求助记录。','policy')
    try{
     this.memory.report(this.state,cmd.action==='close'?'close':'refresh',this.publicScreen&&this.state.canLearn)
     this.publish({contextHelp:undefined,insights:cmd.action==='close'?undefined:this.db.support.report(this.origin,cmd.action)})
    }catch{
     this.state.insights=undefined
     throw new Stop(this.t('本机服务记录暂时不可用，请稍后重试。','Local insights are temporarily unavailable. Try again later.'),'wait')
    }
    return
   }
   if(this.state.insights&&cmd.kind!=='dismiss')this.state.insights=undefined
   if(cmd.kind==='stopQuestion'){
    if(this.job?.phase!=='asking')return
    this.job.cancel()
    this.job=undefined
    this.bridge.cancel()
    this.ready()
    return
   }
   if(cmd.kind==='reset'&&this.background&&!this.job)return this.ready()
   if(cmd.kind==='reset'||cmd.kind==='stop')return this.halt(cmd.kind==='reset')
   if(cmd.kind==='dismiss'){this.quiet=true;this.publish({hint:false});return}
   if(cmd.kind==='pause'||cmd.kind==='resume')return this.toggle(cmd.kind==='pause')
   if(cmd.kind==='next'){this.job?.post({reason:'next'});return}
   if(this.state.learningInteractive&&['ask','question','service','select','fieldsGuide'].includes(cmd.kind))this.detachLearning()
   if(this.background&&cmd.kind==='configure'&&cmd.settings.remote===false)this.halt(true)
   if(this.background&&['learn','configure','clearServices'].includes(cmd.kind))return
   if(this.job){
    if(cmd.kind==='configure'&&cmd.settings.remote===false)this.halt(true)
    else return
   }
   switch(cmd.kind){
    case 'contextHelp':{
     if(!this.publicScreen||this.background||this.state.selected)return
     this.memory.sync(this.state,this.state.canLearn)
     if(cmd.action==='monthExport')return this.prepareMonthly()
     if(cmd.action==='selectedExport'||cmd.action==='selectedMetrics')return this.prepareSelection(cmd.action==='selectedExport'?'export':'metrics')
     if(cmd.action==='selectedFilter'||cmd.action==='selectedEstimate'){
      const kind=cmd.action==='selectedFilter'?'filter':'estimate'
      if(this.state.contextHelp?.reuseSelection!==kind)
       return this.publish({message:this.t('当前页没有这项选择可供预览。','This selection is unavailable on the current page.')})
      return this.prepareSelection('conditions')
     }
     if(cmd.action==='selectedConditions'||cmd.action==='continue'&&this.state.contextHelp?.reuseSelection)return this.prepareSelection('conditions')
     if(cmd.action==='dismiss'){this.memory.dismissHelp();return this.publish({contextHelp:undefined})}
     if(cmd.action==='request'||cmd.action==='preview'){
      if(cmd.action==='preview'&&(this.state.contextHelp||this.state.answer||this.state.receipt||this.state.handoff))return
      const trail=this.state.settings.remote&&this.db.settings(this.origin).remote?this.trail.items():[]
      const contextHelp=this.memory.request(this.state,this.viewedPath,cmd.pageHint,trail,cmd.action==='request')
      if(cmd.action==='request'&&contextHelp)this.recordService(contextEvent(contextHelp,false))
      return this.publish({contextHelp,hint:false})
     }
     const offer=this.state.contextHelp
     if(!offer)return this.publish()
     if(cmd.action==='continue'&&offer.currentMeter){
      const active=this.state.meter
      if(!active||active.review)return this.publish({contextHelp:undefined})
      return this.meter({kind:'meter',action:'preview',key:active.key})
     }
     if(cmd.action==='handoff'||cmd.action==='continue')this.memory.confirmHelp(this.viewedPath)
     if(cmd.action==='handoff'){
      this.memory.handoff(this.viewedPath)
      this.recordService(contextEvent(offer,true))
      return this.publish({handoff:offer.summary,hint:false})
     }
     if(cmd.action!=='continue'||offer.finished)return
     const task=offer.task
     const saved=task&&this.state.skills.find(s=>s.id===task.id&&s.status==='ready')
     if(saved){
      const ref=this.memory.acceptedCase(this.viewedPath,taskActivity(saved))
      return this.choose(this.current(saved.id),ref)
     }
     if(!this.state.settings.remote||!this.db.settings(this.origin).remote)
      return this.publish({message:this.t('可复制这份摘要，或允许 Codex 理解本站后继续。','Copy this summary or enable Codex on this site.')})
     return this.query(offer.question)
    }
    case 'fieldsGuide':return this.guideFields(cmd.key,cmd.stamp)
    case 'service':return this.service(cmd)
    case 'clearServices':
     this.advice.clear()
     this.trail.clear()
     this.publish({siteHelp:undefined,message:this.t('已清除本站的建议和导航。','Suggestions and routes cleared for this site.')})
     return
    case 'configure':return this.configure(cmd.settings)
    case 'learn':return this.study(cmd.skill,cmd.focused===true,input.kind==='learn'&&input.once===true)
    case 'question':case 'ask':return this.query(cmd.text,cmd.draft)
    case 'guide':case 'run':return this.execute(cmd)
    case 'locate':return this.locate(cmd.key)
    case 'help':return this.summary()
    case 'refresh':
     this.library()
     void this.models(true)
     return this.start('asking',this.t('正在查看本页','Reading the page'),async(x,j)=>{
       const p=await observe(x)
       await j.checkpoint()
       this.remember(p);this.library(p)
       this.state.message=this.t('已重新查看本页。','Page checked.')
       this.state.phase=this.state.skills.length?'ready':'idle'
     })
    case 'favorite':case 'forget':{
     const item=this.current(cmd.id)
     if(cmd.kind==='forget'&&this.state.selected!==cmd.id)throw new Stop('请先打开要移除的操作。','conflict')
     this.db.update(item,cmd.kind)
     if(cmd.kind==='forget'){this.ready();this.publish({message:this.t('已从本机移除。','Removed from this device.')});return}
     this.library();this.publish();return
    }
    case 'select':return 'option' in cmd?this.chooseReference(cmd):this.choose(this.current(cmd.id))
   }
  }catch(e){this.fail(e)}
 }
}
