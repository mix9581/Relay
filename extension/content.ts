import type {Behavior} from '../shared/activity.js'
import type {UiCommand,UiState} from '../shared/protocol.js'
import {revealPublicNav} from './public-nav.js'
import {practiceAdvance,studyStep} from '../shared/protocol.js'
import {fallbackState,mount,type RelayUI} from '../ui/mount.js'
import {browser,isRecord,rejectText,type HintStyle,type PageCall,type PageAnswer,type Input} from './platform.js'
import {allowControl,allowPoint,clean,privateRoute,publicURL,permitURL} from './policy.js'
import {localPage} from './local-page.js'
import {localCommand} from '../shared/local-assistance.js'
import {hasPersonalData,observe,resolveFresh,resolveHint,confirmListing,type CurrentPage} from './observe.js'
import {publicMeterRoute} from './meter-route.js'
import {MeterReview} from './meter-review.js'
import {readMeter,checkMeter,prepareHourly} from './meter-dom.js'
import {meterPreset,meterHours,sameMeter} from '../shared/metered.js'
import {matchesPeriod} from '../shared/report.js'
import {actReport} from './report-action.js'
import {act} from './act.js'
import {markTextGuide,clearTextGuide} from './text-tools.js'
import {resultSource} from './result-source.js'
import {Guide} from './guide.js'
import {guidedInputActive,hitEmbedded,markEmbeddedGuide} from './embedded-units.js'
import {gestureTrace} from './trace.js'
import {BehaviorCapture,currentBusiness} from './behavior.js'
import {regions} from './capture.js'
import {resolveFrame,resolveSite} from '../site-skills/index.js'
import {activateSite} from '../site-skills/content.js'

/** Lives in the extension's isolated world and never listens to messages from the web page. */
function activate(){
 let ui:RelayUI|undefined,state:UiState|undefined
 let snapshot:CurrentPage|undefined,pointed:CurrentPage|undefined,targetRef:string|undefined,canLearn=false
 const meterReview=new MeterReview()
 let expanded=false,meterTimer=0
 let meterCheck:NonNullable<UiState['meter']>|undefined
 function offerMeter(attempt=0){
  clearTimeout(meterTimer)
  const eligible=()=>expanded&&state?.connected&&state.canLearn&&state.settings.remote&&
   !state.localOnly&&!state.selected&&!state.handoff&&!state.insights&&!state.background&&
   ['idle','ready'].includes(state.phase)&&!leaving&&!running&&!claimed&&
   publicMeterRoute(location.href)&&document.visibilityState==='visible'&&document.hasFocus()&&!localPage(location.href,false)
  if(!eligible())return
  meterTimer=window.setTimeout(()=>{
   if(!eligible())return
   let quote
   try{quote=readMeter()}catch{}
   const offer=state?.meter
   if(quote&&(!offer||!sameMeter(offer.quote,quote))||!quote&&offer)
    notify({event:'command',command:{kind:'meterOffer',quote}})
   // Prices and selection tables may settle independently after a site edit.
   if(attempt<3&&(!quote||attempt===0))offerMeter(attempt+1)
  },[280,810,1700,2950][attempt])
 }
 let sourceTimer=0
 let timer=0,captureTimer=0,pointOnly=false,watchRoute=false
 let running=false,claimed=false,acting=false,leaving=false
 let practiceRetired=false
 let dormant=false,localShown=false,localTimer=0,epoch=0
 let appearance:HintStyle|undefined
 let first=0,gesture=0
 let remembered=false,localScope:string|undefined
 function sendBehavior(item:Behavior){
  if(state?.connected){
   if(state.activityEnabled&&state.activityScope)notify({event:'behavior',behavior:item,activityScope:state.activityScope})
  }else if(localScope){
   const scope=localScope
   const stop=()=>{if(localScope===scope){localScope=undefined;behavior.clear()}}
   try{
    void browser.runtime.sendMessage<{ok?:boolean}>({event:'localBehavior',scope,behavior:item})
     .then(result=>{if(!result?.ok)stop()}).catch(stop)
   }catch{stop()}
  }
 }
 const behavior=new BehaviorCapture(
  ()=>!leaving&&!running&&!acting&&state?.phase!=='paused'&&(state?.connected?
    state.activityEnabled===true&&!!state.activityScope:remembered&&!!localScope),
  sendBehavior
 )
 function memory(scope?:string){
  behavior.clear()
  localScope=!state?.connected&&remembered&&canLearn&&!privateRoute(location.href)?scope:undefined
  if(state){
   state={...state,activityScope:undefined,activityEnabled:state.activityEnabled===undefined?undefined:false,
    localOnly:state.localOnly==='protected'?'protected':state.localOnly?'private':undefined,localHistory:undefined,localRecording:undefined,localAck:undefined,
    habit:undefined,activityReport:undefined,handoff:undefined,contextHelp:undefined}
   ui?.update(state)
  }
 }
 const guide=new Guide(rect=>ui?.avoid(rect))
 const gestures=['pointerdown','click','keydown','beforeinput','change','input','invalid']
 let frameWatch:{doc:Document;stop:()=>void}|undefined
 let stopHint:(()=>void)|undefined,typing=0,reported=false
 function updateRun(next:UiState|undefined){
  if(!next?.connected||!next.settings.remote||!next.canLearn||next.localOnly)meterReview.clear()
  const active=next?.phase==='running'||next?.phase==='paused'&&
   (running||!!next.selected&&!next.progress&&!next.guide)
  if(active!==running)clearTimeout(timer)
  running=active
  if(!active){meterCheck=undefined;claimed=false}
  offerMeter()
  behavior.sync(next?.connected?next.activityScope:localScope)
  if(running&&snapshot)listenFrame(snapshot.units?.frame)
  if(!running&&!pointed)listenFrame()
 }
 // Close the gate here, before a round trip to the host. A late progress
 // update for the same execution cannot reclaim a form the user has edited.
 function takeOver(){
  if(!running||claimed||acting||!state?.connected)return
  claimed=true
  listenFrame()
  clearTimeout(timer)
  snapshot=undefined
  clearPoint()
  restore()
  notify({event:'changed',reason:'interaction'})
 }
 function disconnectedView(hint=false):UiState{
  return {...fallbackState,site:location.host,canLearn,message:'正在连接本机助手…',hint,
   settings:{...fallbackState.settings,...appearance}}
 }
 function quiet(){
  epoch++
  clearTimeout(localTimer)
  first=gesture=0
  dormant=false
  if(localShown&&!state?.connected)ui?.update(disconnectedView())
  localShown=false
 }
 // Store only two timestamps in this document. A failed submission can emit many
 // invalid events, so consume the actual gesture once and coalesce paired returns.
 function friction(reason:'return'|'error'){
  if(!dormant||!ui||document.hidden||privateRoute(location.href))return
  const now=Date.now()
  if(reason==='error'){
   if(!gesture||now-gesture>750)return
   gesture=0
  }
  if(now-first<550)return
  if(!first||now-first>75000){first=now;return}
  clearTimeout(localTimer)
  const check=++epoch
  localTimer=window.setTimeout(async()=>{
   if(!dormant||check!==epoch||document.hidden||!document.hasFocus()||privateRoute(location.href))return
   if(document.querySelector('input[type="password"],input[autocomplete="one-time-code"]'))return
   // The background sees only a preference request. No field or error data leaves the page.
   try{
    const reply=await browser.runtime.sendMessage<{style?:HintStyle}>({event:'localHint'})
    if(!reply?.style||!dormant||check!==epoch||document.hidden||!document.hasFocus()||privateRoute(location.href))return
    dormant=false
    localShown=true
    appearance=reply.style
    ui?.update(disconnectedView(true))
   }catch{ /* An unavailable extension or preference store stays silent. */ }
  },850)
 }
 // Events in a child document do not bubble to its parent. Attach only to a
 // recognized tool while it is in use, and retire the exact document on exit.
 function listenFrame(frame?:HTMLIFrameElement){
  const doc=frame?.contentDocument
  if(frameWatch&&frameWatch.doc===doc)return
  frameWatch?.stop()
  frameWatch=undefined
  if(!frame||!doc)return
  const abort=new AbortController()
  const options={signal:abort.signal,capture:true}
  frameWatch={doc,stop:()=>abort.abort()}
  const leave=()=>{
   if(frameWatch?.doc!==doc)return
   listenFrame()
   snapshot=undefined
   if(running){takeOver();return}
   if(pointed?.units?.frame===frame)lostPoint(pointed)
  }
  const activity=(e:Event)=>{
   if(!e.isTrusted||acting||!ui||!e.target||frameWatch?.doc!==doc)return
   if(!frame.isConnected||frame.contentDocument!==doc){leave();return}
   if(running){if(e.type!=='blur')realActivity(e);return}
   const current=pointed
   if(!current?.units||current.units.frame!==frame||!['click','input','change','blur'].includes(e.type))return
   const view=doc.defaultView
   if(!view||!(e.target instanceof view.HTMLElement))return
   const element=e.target,select=element instanceof view.HTMLSelectElement
   // A native menu click opens the popup. Only its committed choice counts.
   if(select&&e.type!=='change'||!select&&e.type==='change')return
   const choice=select?element.selectedOptions[0]?.label.trim():undefined
   const item=current.units.controls.find(({element:el,control:c})=>
    el===element&&(c.embedded!=='category'||c.label===choice))
   const source=item?.control.embedded==='input'&&item.control.ref===targetRef
   const send=()=>notify({event:'changed',reason:'interaction',revision:current.page.revision,ref:item?.control.ref??'unknown'})
   if(e.type==='blur'){
    if(!source||!typing&&!reported)return
    const pending=!!typing
    clearPoint()
    if(pending)send()
    return
   }
   if(item&&!hitEmbedded(element)){lostPoint(current);return}
   if(e.type==='click'&&source)return
   snapshot=undefined
   if(e.type==='input'&&source&&!pointOnly){
    // The host can already be checking the first digit while a person is
    // typing the second. Keep the guide alive until the next step or blur.
    if(reported)return
    clearTimeout(typing)
    typing=window.setTimeout(()=>{
     if(pointed!==current)return
     typing=0
     reported=true
     send()
    },280)
    return
   }
   clearPoint()
   send()
  }
  for(const event of [...gestures,'blur'])doc.addEventListener(event,activity,options)
  doc.defaultView?.addEventListener('pagehide',leave,options)
  frame.addEventListener('load',()=>{if(frame.contentDocument!==doc)leave()},options)
 }
 function lostPoint(current:CurrentPage){
  if(snapshot===current)snapshot=undefined
  clearPoint()
  notify({event:'changed',reason:'error',revision:current.page.revision})
 }
 function clearPoint(){
  clearTimeout(sourceTimer)
  sourceTimer=0
  if(!running||claimed||leaving)listenFrame()
  clearTimeout(typing)
  typing=0
  reported=false
  stopHint?.()
  stopHint=undefined
  if(pointOnly)clearTimeout(timer)
  pointOnly=false
  watchRoute=false
  clearTextGuide()
  pointed=undefined
  targetRef=undefined
  guide.clear()
 }
 function offline(message:string){
  localScope=undefined
  behavior.clear()
  quiet()
  clearPoint()
  if(state?.settings)appearance={language:state.settings.language,large:state.settings.large}
  state=undefined
  snapshot=undefined
  restore()
  updateRun(state)
  const english=appearance?.language==='en'
  const detail=english&&/[\p{Script=Han}]/u.test(message)?
   (message.includes('版本不一致')?'The extension and the local app are different versions. Reopen Relay, or load the latest extension in Chrome.':
    'Start the local Relay app and reconnect. If you just updated the extension, reload this page.'):message
  ui?.update({...disconnectedView(),message:detail})
 }
 // Wait for each local question to pass the active-tab check before
 // sending its follow-up. Stop the chain if the document has changed.
 let localQueue=Promise.resolve()
 async function deliver(data:Input){
  try{
   const result=await browser.runtime.sendMessage<{error?:string}>(data)
   if(result?.error)offline(result.error)
  }catch{offline('连接中断。请点击扩展工具栏重新打开。')}
 }
 function notify(data:Input){
  if(data.event==='command'&&data.command.kind==='localHelp'){
   const at=location.href
   localQueue=localQueue.then(async()=>{
    if(state?.connected&&state.localRecording&&state.localOnly&&state.localOnly!=='protected'&&at===location.href)
     await deliver(data)
   })
   return
  }
  void deliver(data)
 }
 function showResult(){
  if(!state?.connected||state.phase!=='success'||!state.receipt?.source||!state.settings.remote||
     !navigator.userActivation.isActive||document.visibilityState!=='visible')return
  clearPoint()
  const current=snapshot,receipt={...state.receipt}
  delete receipt.sourceUnavailable
  state={...state,receipt}
  ui?.update(state)
  const el=resultSource(state,current)
  const lost=()=>{
   if(state?.receipt!==receipt)return
   clearPoint()
   state={...state,receipt:{...receipt,sourceUnavailable:true}}
   ui?.update(state)
  }
  if(!el){lost();return}
  sourceTimer=window.setTimeout(()=>clearPoint(),15_000)
  const message=state.settings.language==='en'?'Source of this result':'本次结果的原文'
  guide.show(el,message,{pointerOnly:true,valid:()=>current===snapshot&&state?.receipt===receipt&&resultSource(state,current)===el,lost})
 }
 function issue(command:UiCommand){
   if((state?.localOnly||localPage(location.href,false))&&!localCommand(command))return
   const runId=command.kind==='run'?command.id:undefined
   if((command.kind==='showDownload'||command.kind==='run'&&(command.download||state?.skills.some(s=>s.id===runId&&s.workflow==='meter'))||command.kind==='permission'&&command.scope==='downloads')&&
      (!navigator.userActivation?.isActive||document.visibilityState!=='visible'||!document.hasFocus()))return
   if(command.kind==='meter'){
    const offer=state?.meter
    if(!expanded||!offer||offer.key!==command.key||!state?.settings.remote||!state.canLearn||!publicMeterRoute(location.href)||
       !navigator.userActivation?.isActive||document.visibilityState!=='visible'||!document.hasFocus())return
    if(command.action==='check'){
     if(!offer.review||!offer.targetHours||meterCheck)return
     meterCheck=offer
    }
   }
   const preview=command.kind==='contextHelp'&&command.action==='preview'
   if(command.kind==='contextHelp'&&(command.action==='request'||preview&&state?.activityEnabled))
    command={...command,pageHint:currentBusiness(snapshot)}
   if(!preview)behavior.clear()
   if(command.kind==='memory'&&state&&(command.action==='disable'||command.action==='clear'))
    state={...state,activityEnabled:false}
   if(command.kind==='revealResult'){showResult();return}
   if(sourceTimer)clearPoint()
   if(command.kind==='learn'&&command.once&&(!state?.canLearnOnce||state.canLearn||!state.settings.remote||
      !navigator.userActivation.isActive||document.visibilityState!=='visible'))return
   if(command.kind==='dismiss'&&!state?.connected){quiet();return}
   if(command.kind==='run'||command.kind==='meter'&&command.action==='check'||command.kind==='service'&&command.mode==='open'){
    clearTimeout(timer)
    running=true
   }
   if(command.kind==='stop'||command.kind==='reset'){
    meterCheck=undefined
    claimed=true
    clearTimeout(timer)
    snapshot=undefined
    clearPoint()
    restore()
   }
   notify({event:'command',command})
 }
 function signal(reason:'navigation'|'interaction'|'return'|'error',e?:Event,proxy=false){
   if(!ui)return
   if(!state?.connected){
    if(e&&!proxy&&localScope){
     const item=behavior.capture(e)
     if(item)sendBehavior(item)
    }
    if(reason==='error'||reason==='return')friction(reason)
    return
   }
   clearTimeout(timer)
   offerMeter()
   const data:Extract<Input,{event:'changed'}>={event:'changed',reason}
   if(e&&state?.guide?.pointOnly&&!pointed)return
   if(e&&!proxy){
    const item=behavior.capture(e)
    if(item){data.behavior=item;data.activityScope=state.activityScope}
   }
   if(e&&state.settings.remote&&!running){
    const trace=gestureTrace(e)
    if(trace)data.trace=trace
   }
   // Send only a known opaque reference, never the user's keystrokes or text.
   if(e&&pointed){
    const path=e.composedPath()
    const labels=path.filter((n):n is HTMLLabelElement=>n instanceof HTMLLabelElement)
    data.revision=pointed.page.revision
    const active=targetRef&&pointed.targets.get(targetRef)?.element
    data.ref=pointOnly&&active&&targetRef&&path.includes(active)?targetRef:Array.from(pointed.targets.values()).find(({element})=>
      path.includes(element)||labels.some(label=>label.control===element))?.control.ref??'unknown'
    // One gesture retires the hint before the site's own handlers run.
    if(pointOnly||watchRoute||stopHint){
     clearPoint()
     notify(data)
     return
    }
    if(e.type==='click'){
     // A focus click on the requested field is not a wrong answer. Wait for its value.
     const role=pointed.targets.get(data.ref)?.control.role
     if(!state?.guide?.pointOnly&&data.ref===targetRef&&role&&['number','search','textbox','select'].includes(role))return
     notify(data)
     return
    }
   }
   if(data.behavior||data.trace&&data.trace.kind!=='invalid'){notify(data);return}
   timer=window.setTimeout(()=>notify(data),280)
 }
 // A sign-in dialog can replace an account without navigating. A silent
 // launcher cannot infer the new identity, so close this document's lease.
 function accountBoundary(e:Event){
  if(!localScope||state?.connected||!(e.target instanceof Element))return false
  if(e.target.matches('input[type=password],input[autocomplete~=username],input[autocomplete~=one-time-code]'))return true
  if(e.type!=='click')return false
  const button=e.target.closest('a,button,[role=button],[role=menuitem]')
  if(!button||button.closest('[contenteditable]'))return false
  const identity=/^(?:切换(?:账户|账号|用户)|退出(?:登录|账户|账号)|登录|登出|sign (?:in|out)|log ?(?:in|out)|switch (?:user|account)s?)$/i
  const plain=button.childNodes.length===1&&button.firstChild instanceof Text?button.firstChild.data:''
  return [plain,button.getAttribute('aria-label')].some(v=>v&&v.length<32&&identity.test(v.trim()))
 }
 function realActivity(e:Event){
  if(!e.isTrusted||acting||!e.target)return
  if(!ui){practiceRetired=true;return}
  if(e.composedPath().includes(ui.element)||e.target instanceof Element&&e.target.closest('[data-relay-ui]')){
   behavior.clear()
   return
  }
  if(e.type==='beforeinput'||e.type==='input'||e.type==='change'||e.type==='click')meterReview.clear()
  if(localScope&&accountBoundary(e)){
   const scope=localScope
   localScope=undefined
   behavior.clear()
   try{void browser.runtime.sendMessage({event:'memoryBoundary',scope}).catch(()=>{})}catch{}
   return
  }
  if(running&&e.type!=='invalid'){
   // A site can also click a dependent switch in a later timer. Physical
   // switch gestures have a trusted click, key or pointer event of their own.
   if((e.type==='input'||e.type==='change')&&e.target instanceof HTMLInputElement&&
     ['radio','checkbox'].includes(e.target.type))return
   if(e instanceof KeyboardEvent&&['Alt','Control','Shift','Meta'].includes(e.key))return
   takeOver()
   return
  }
  // New physical input supersedes any pending public receipt. Do not
  // inspect what was typed, and let the later click or change classify it.
  if(e.type==='pointerdown'||e.type==='beforeinput'){behavior.suspend();return}
  if(e.type==='click'&&(pointOnly||watchRoute)&&!guide.checkClick(e.target))return
  if(e instanceof MouseEvent&&e.type==='click'&&e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.shiftKey&&
     !e.defaultPrevented&&e.cancelable&&state?.phase==='guiding'&&!pointOnly&&!state.guide?.pointOnly&&pointed&&targetRef){
   const highlighted=pointed.targets.get(targetRef)
   if(highlighted?.control.inPlace&&e.composedPath().includes(highlighted.element)){
    e.preventDefault()
    e.stopImmediatePropagation()
    try{
     const fresh=resolveFresh(pointed,pointed.page.revision,targetRef)
     allowControl(fresh.control)
     if(!fresh.rawHref||!fresh.control.inPlace)throw Error('入口已变化。')
     behavior.clear()
     signal('interaction',e,true)
     location.assign(permitURL(fresh.rawHref,location.origin))
    }catch{signal('error',e,true)}
    return
   }
  }
  if(dormant&&e.type!=='invalid'){
   epoch++
   clearTimeout(localTimer)
   if(e.type==='click'||e.type==='keydown')gesture=Date.now()
  }
  if(e.type==='keydown')return
  snapshot=undefined
  if(e.type==='click'||e.type==='change'||e.type==='input')signal('interaction',e)
  if(e.type==='invalid')signal('error',e)
 }
 for(const event of gestures)document.addEventListener(event,realActivity,true)
 for(const event of ['wheel','touchstart'])document.addEventListener(event,e=>{
  if(e.isTrusted)practiceRetired=true
 },{capture:true,passive:true})
 // A site may update its own route or hash while computing a result. A
 // browser-initiated navigation or a switch to another tab gives up control.
 const navigation=(window as Window&{navigation?:EventTarget&{currentEntry?:{index:number}}}).navigation
 navigation?.addEventListener('navigate',e=>{
  if(!e.isTrusted)return
  const route=e as Event&{navigationType?:string;destination?:{index:number;sameDocument?:boolean};userInitiated?:boolean}
  const index=route.destination?.index??-1
  if(route.userInitiated&&route.navigationType==='traverse'&&index>=0&&index<(navigation.currentEntry?.index??0))
   behavior.leave('back')
  else if(route.destination?.sameDocument)behavior.clear()
  if(route.userInitiated){practiceRetired=true;takeOver()}
 })
 document.addEventListener('visibilitychange',e=>{
  if(e.isTrusted&&document.hidden&&!leaving){
   practiceRetired=true
   behavior.leave()
   takeOver()
  }
 })
 window.addEventListener('blur',e=>{if(e.isTrusted)behavior.suspend()})
 window.addEventListener('focus',e=>{if(e.isTrusted)behavior.clear()})
 window.addEventListener('hashchange',()=>{meterReview.clear();behavior.clear();signal('navigation')})
 window.addEventListener('popstate',e=>{
  if(!e.isTrusted||acting)return
  behavior.clear()
  if(!running)signal('return')
  else if(!navigation)takeOver()
 })
 window.addEventListener('pageshow',e=>{
  if(!e.isTrusted||!e.persisted)return
  leaving=false
  if(running)takeOver()
  else signal('return')
 })
 window.addEventListener('pagehide',e=>{
   if(!e.isTrusted)return
   practiceRetired=true
   behavior.leave()
   leaving=true
   localScope=undefined
   behavior.clear()
   epoch++
   clearTimeout(localTimer)
   snapshot=undefined
   clearTimeout(timer)
   clearPoint()
   restore()
 })
 function restore(){
  clearTimeout(captureTimer)
  guide.capture(false)
  ui?.capture(false)
 }
 function attach(m:Extract<PageCall,{task:'attach'}>){
  practiceRetired=true
  quiet()
  canLearn=m.canLearn
  remembered=!!m.remembered
  localScope=remembered&&canLearn&&!m.state&&!privateRoute(location.href)?m.localScope:undefined
  appearance=m.dormant??m.display??appearance
  dormant=!!m.dormant&&canLearn&&!m.open&&!m.state
  if(!ui?.element.isConnected){
   ui?.destroy()
   ui=mount(issue,open=>{
    expanded=open
    if(!open)meterReview.clear()
    offerMeter()
    if(open)quiet()
    try{void browser.runtime.sendMessage({event:'visibility',open}).catch(()=>{})}catch{}
   })
  }
  expanded=m.open
  state=m.state
  updateRun(state)
  ui.update(state??disconnectedView())
  if(m.open)ui.show(!!m.explicit)
  else ui.hide()
 }
 async function checkedCosts(request:Extract<import('../shared/protocol.js').BrowserOp,{op:'meter'}>):Promise<PageAnswer>{
  const offer=meterCheck
  meterCheck=undefined
  const live=()=>!!state?.connected&&state.settings.remote&&state.canLearn&&!state.localOnly&&state.phase==='running'&&
   running&&!leaving&&!claimed&&expanded&&!!ui?.element.isConnected&&publicMeterRoute(location.href)&&
   !localPage(location.href,false)&&document.visibilityState==='visible'&&document.hasFocus()
  if(!offer?.review||offer.key!==request.key||offer.targetHours!==request.hours||!sameMeter(offer.quote,request.quote)||
     !('tab' in request)||request.tab!=='current'||!live())throw Error('未确认这次核对或页面已经变化。')
  behavior.clear()
  clearPoint()
  snapshot=undefined
  try{
   const meter=await checkMeter(offer.quote,request.hours,live,hidden=>ui?.capture(hidden))
   if(!live())throw Error('网页操作已停止，请核对原站。')
   return {ok:true,meter}
  }finally{ui?.capture(false)}
 }
 async function study(request:unknown):Promise<PageAnswer>{
  const previous=snapshot
  // The disposable practice browser does not own the desktop focus.
  // The private practice controller binds its active document and revision.
  // Real input, tab changes, or attaching a personal panel retire that document.
  const live=()=>!ui&&!state&&!running&&!acting&&!leaving&&!practiceRetired&&!claimed&&!pointed&&
   document.visibilityState==='visible'
  if(!studyStep(request)||!previous||previous.at!==location.href||!live()||previous.page.sensitive||
     previous.page.verification||previous.page.denied||previous.page.protectedText||
     previous.page.revision!==request.revision||hasPersonalData())throw Error('练习页已变化。')
  snapshot=undefined
  if(request.step==='meter'&&request.hours){
   const quote=await prepareHourly(live)
   const meter=await checkMeter(quote,request.hours,live)
   return {ok:true,meter}
  }
  if(request.step==='meter'||previous.page.unstableURL||!previous.page.publicMenus?.includes(request.step)||
     !revealPublicNav(request.step)||!live()||location.href!==previous.at)throw Error('未能展开公开菜单。')
  return {ok:true}
 }
 async function runHourly(request:Extract<import('../shared/protocol.js').BrowserOp,{op:'meterRun'}>):Promise<PageAnswer>{
  const live=()=>!!state?.connected&&state.canLearn&&state.settings.remote&&state.phase==='running'&&state.selected===request.id&&
   !state.localOnly&&running&&!leaving&&!claimed&&expanded&&!!ui?.element.isConnected&&publicMeterRoute(location.href)&&
   !localPage(location.href,false)&&document.visibilityState==='visible'&&document.hasFocus()
  const item=state?.skills.find(s=>s.id===request.id)
  if(!('tab' in request)||request.tab!=='current'||!live()||item?.workflow!=='meter'||item.status!=='ready'||
    item.fields[1]?.choices?.[0]!==request.preset||meterHours(String(request.hours))!==request.hours)
   throw Error('请先核对按量费用的配置和时长。')
  snapshot=undefined
  behavior.clear()
  clearPoint()
  if(request.revision!==undefined&&location.hash!=='#/commodity/ecs')
   throw Error('原站计费方式已改变，请重新核对。')
  const cover=(hidden:boolean)=>ui?.capture(hidden)
  const quote=await prepareHourly(live,cover)
  if(request.revision!==undefined&&!meterReview.consume(request.revision,quote))
   throw Error('原站条件已变化，已停止。请根据当前配置重新预览。')
  if(meterPreset(quote)!==request.preset)throw Error('原站默认配置已改变，请按网页上的当前配置重新预览。')
  const meter=await checkMeter(quote,request.hours,live,cover)
  if(!live())throw Error('核对已停止，请检查原站。')
  return {ok:true,meter}
 }
 function process(m:PageCall):PageAnswer{
  const answer:PageAnswer={ok:true,url:publicURL(location.href)}
  switch(m.task){
   case 'status':
    answer.ready=!!document.body&&document.readyState!=='loading'
    break
   case 'attach':attach(m);break
   case 'memory':
    if(m.origin===location.origin)memory(m.localScope)
    break
   case 'memoryCheck':
    answer.ready=!!localScope&&m.scope===localScope&&remembered&&canLearn&&!state?.connected&&!leaving&&
     !privateRoute(location.href)&&!hasPersonalData()
    break
   case 'quiet':quiet();break
   case 'hints':
    if(state?.connected){
     state={...state,hint:false,settings:{...state.settings,hints:m.enabled}}
     ui?.update(state)
    }else if(!m.enabled)quiet()
    break
   case 'toggle':ui?.toggle();break
   case 'view':
    localScope=undefined
    if(dormant||localShown)quiet()
    state=m.state
    updateRun(state)
    canLearn=state.canLearn
    ui?.update(state)
    if(!['guiding','running'].includes(state.phase))clearPoint()
    break
   case 'destroy':localScope=undefined;remembered=false;behavior.clear();quiet();clearPoint();restore();ui?.destroy();ui=undefined;snapshot=undefined;state=undefined;updateRun(state);break
   case 'offline':canLearn=m.canLearn;offline(m.message);break
   case 'cancel':meterCheck=undefined;if(running)claimed=true;behavior.clear();snapshot=undefined;listenFrame();clearPoint();restore();break
   case 'screenshot':{
    if(!m.hidden){restore();break}
    if(claimed)throw Error('你已接手当前页面。')
    if(!state?.settings.vision||!state.settings.remote)throw Error('请先允许本次视觉观察和脱敏分析。')
    const masks=regions()
    guide.capture(true)
    ui?.capture(true)
    clearTimeout(captureTimer)
    captureTimer=window.setTimeout(restore,4500)
    return {...answer,...masks}
   }
   case 'do':{
    const request=m.request
    if('advance' in request&&!practiceAdvance(request))throw Error('只允许在独立练习页向下查看。')
    if(request.op!=='clear'&&(state?.localOnly||localPage(location.href,false)))throw Error('当前页面仅支持本机求助。')
    if(claimed&&request.op!=='clear')throw Error('你已接手当前页面。')
    switch(request.op){
     case 'observe':
      if(request.advance){
       // An attached panel or a trusted gesture retires this document for
       // practice scrolling, even if the panel later closes.
       const previous=snapshot
       snapshot=undefined
       if(!previous||previous.at!==location.href||previous.page.sensitive||previous.page.verification||previous.page.denied||previous.page.protectedText||
          previous.page.unstableURL||practiceRetired||ui||state||running||acting||leaving||pointed||
          document.visibilityState!=='visible'||navigator.userActivation?.hasBeenActive)
        throw Error('练习页已变化或已被接管，未滚动。')
       // A sign-in or verification prompt can appear between observations.
       const fresh=observe()
       if(fresh.page.sensitive||fresh.page.verification||fresh.page.denied)return {...answer,page:fresh.page}
       if(fresh.at!==previous.at||fresh.page.unstableURL||fresh.page.protectedText||!document.body)
        throw Error('当前页面不适合向下查看。')
       window.scrollBy({top:Math.floor(Math.min(innerHeight,window.visualViewport?.height??innerHeight)*0.82),behavior:'instant'})
      }
      snapshot=observe()
      if(snapshot.page.meterLanding&&location.hash==='#/commodity/ecs'&&state?.connected&&
         state.settings.remote&&state.canLearn&&!state.localOnly){
       const key=meterReview.observe(readMeter())
       if(key)snapshot.page.meterRevision=key
      }else meterReview.clear()
      if(running)listenFrame(snapshot.units?.frame)
      return {...answer,page:snapshot.page}
     case 'downloadReport':{
      const active=snapshot
      snapshot=undefined
      if(!active?.report||!running||state?.phase!=='running'||!state.settings.remote||request.revision!==active.page.revision||
        !matchesPeriod(active.page,request.period))throw Error('周期或权限已经改变，导出已停止。')
      behavior.clear()
      clearPoint()
      acting=true
      try{ui?.capture(true);actReport(active.report,'rp-export',true)}
      finally{ui?.capture(false);acting=false}
      break
     }
     case 'act':{
      behavior.clear()
      const active=snapshot
      snapshot=undefined
      clearPoint()
      // Native checkbox and radio activation can synchronously raise
      // trusted input/change events even when a script performs the click.
      acting=true
      try{ui?.capture(true);act(active,request.revision,request.step,request.mode)}
      finally{ui?.capture(false);acting=false}
      break
     }
     case 'point':{
      const current=snapshot
      const node=resolveFresh(current,request.revision,request.ref)
      allowPoint(node.control,request.pointOnly)
      if(request.record)confirmListing(node.element,request.record)
      // Visible copy can change independently of a fixed accessible name.
      const caption=()=>clean(node.element instanceof HTMLInputElement&&['button','submit'].includes(node.element.type)
       ?node.element.value:node.element.innerText,160)
      const text=(request.pointOnly||request.watchRoute)&&['button','link','tab','option'].includes(node.control.role)?caption():undefined
      clearPoint()
      if(node.control.embedded&&current?.units)stopHint=markEmbeddedGuide(current.units,request.ref)
      listenFrame(current?.units?.frame)
      pointOnly=!!request.pointOnly
      watchRoute=!!request.watchRoute
      if(pointOnly||watchRoute){
       clearTimeout(timer)
       clearTextGuide()
      }else if(!node.control.embedded)markTextGuide(node.element)
      pointed=current
      targetRef=request.ref
      guide.show(node.element,request.message,pointOnly||request.watchRoute||node.control.embedded?{
       pointerOnly:pointOnly,
       valid(clicked){
        try{
         if((typing||reported)&&node.control.embedded==='input'&&current?.units)
          return Date.now()-current.created<=300_000&&!hasPersonalData()&&guidedInputActive(current.units)
         const fresh=resolveHint(current,request.revision,request.ref,clicked)
         allowPoint(fresh.control,pointOnly)
         return fresh.control.hint===node.control.hint&&(text===undefined||text===caption())
        }catch{return false}
       },
       lost(){if(current)lostPoint(current)}
      }:undefined)
      break
     }
     case 'clear':clearPoint();break
     default:throw Error('此动作不在页面允许的操作范围内。')
    }
   }
  }
  return answer
 }
 browser.runtime.onMessage.addListener((message,sender,reply)=>{
  if(sender.id!==browser.runtime.id||!isRecord(message)||!('task' in message))return
  const call=message as PageCall
  if(call.task==='do'&&(call.request?.op==='study'||call.request?.op==='meterRun')){
   const task=call.request.op==='study'?study(call.request):runHourly(call.request)
   void task.then(reply,err=>reply({ok:false,error:rejectText(err)}))
   return true
  }
  if(call.task==='do'&&call.request?.op==='meter'){
   void checkedCosts(call.request).then(reply,e=>reply({ok:false,error:rejectText(e)}))
   return true
  }
  try{reply(process(call))}catch(e){reply({ok:false,error:rejectText(e)})}
 })
}
const isolated=globalThis as unknown as {__relayMounted?:boolean}
if(!isolated.__relayMounted){
 if(self!==top){
  const site=resolveFrame(location.href)
  if(site){isolated.__relayMounted=true;activateSite(site,'frame')}
 }else{
  isolated.__relayMounted=true
  const route=resolveSite(location.href)
  if(route.kind==='general')activate()
  else activateSite(route.site,'page')
 }
}
