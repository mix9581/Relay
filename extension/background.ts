import type {UiCommand,UiState,BrowserToHost,HostToBrowser,DirectoryItem,ManualRequest,ManualPage} from '../shared/protocol.js'
import {browser,type HintStyle,type Native,type Tab,type Input,type Sender,isRecord,rejectText} from './platform.js'
import {affectsOrigin,nonce,pattern,permitURL,viewPath,publicURL,privateRoute,webURL,welcomeAlias,presentationLanding} from './policy.js'
import {Targets,siteGrant,activityKey,memoryGranted,memoryPath,publicBehavior,PendingBehaviors,rememberedKey,consentKey,consentRevoked,hintKey,localHintStyle,removedChoices,pageMessage,stable,delay} from './tabs.js'
import {EntryTransfer} from './entry-transfer.js'
import {localPage} from './local-page.js'
import {localCommand} from '../shared/local-assistance.js'
import {meterHours,sameMeter,validMeterQuote,type MeterQuote} from '../shared/metered.js'
import {publicMeterRoute} from './meter-route.js'
import {desktopConnector} from './pipe.js'
import {resolveSite} from '../site-skills/index.js'
import {enterpriseMessage,recordServiceEvent} from '../enterprise/store.js'
import {bridgeFor,checkHandoff,forgetLaunch,serviceAccessRemoved,serviceMessage} from './skill-bridge.js'

function clientBuild(){
 const build=browser.runtime.getManifest().version_name
 return build?{build}:{}
}
const connectDesktop=desktopConnector(()=>browser.runtime.connectNative('dev.relay.desktop'))
const sessions=new Map<number,Session>()
const prompts=new Map<string,{session:Session;expires:number;downloadOnly?:boolean}>()
type Preview={entry:string;key:string}
const welcome=new Map<number,{origin:string;expires:number;preview?:Preview;siteId?:string}>()
const loads=new Set<number>()
const disconnected='本机助手暂未连接。请启动 Relay 或检查安装后重试。'
const report=(id:number,text:string)=>{
 void browser.action.setTitle({tabId:id,title:text||'在本页打开或收起 Relay'}).catch(()=>{})
 void browser.action.setBadgeText({tabId:id,text:text?'!':''}).catch(()=>{})
}
let choices=browser.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'}).catch(()=>{})
function saveChoice(change:()=>Promise<void>){
 const write=choices.then(change)
 choices=write.catch(()=>{})
 return write
}

const installKey='relayInstallId'
const quietKey=(id:number)=>'hint-shown:'+id
const shown=new Map<number,string>()
const unavailable=new Set<string>()
async function storedHint(origin:string){
 if(unavailable.has(origin))return
 const data=await browser.storage.local.get([rememberedKey(origin),consentKey(origin),hintKey(origin)])
 return localHintStyle(data,origin)
}
async function hintShown(id:number,origin:string){
 if(shown.get(id)===origin)return true
 const key=quietKey(id)
 return (await browser.storage.session?.get(key))?.[key]===origin
}
function hideLauncherHints(origin:string){
 for(const other of sessions.values()){
  if(other.origin===origin&&!other.port)void pageMessage(other.targets.primary,{task:'quiet'}).catch(()=>{})
 }
}
/** Mirror only confirmed appearance and hint preferences. Never open a host connection to check them. */
function hintPreferences(origin:string,current:UiState['settings'],previous?:UiState['settings']){
 if(!current.remote||previous?.remote&&previous.hints===current.hints&&previous.language===current.language&&previous.large===current.large)return
 if(!current.hints)hideLauncherHints(origin)
 const key=hintKey(origin)
 void saveChoice(async()=>{
  const data=await browser.storage.local.get([consentKey(origin),rememberedKey(origin),key])
  if(consentRevoked(data,origin)||data[rememberedKey(origin)]!=='on')return
  // Do not let a stale second tab re-enable a preference just because its language changed.
  const prior=data[key]
  const enabled=isRecord(prior)&&previous?.remote&&previous.hints===current.hints?prior.enabled===true:current.hints
  await browser.storage.local.set({[key]:{enabled,language:current.language,large:current.large}})
  unavailable.delete(origin)
 }).catch(()=>{unavailable.add(origin);hideLauncherHints(origin)})
}
async function localHint(id:number,sender:Sender):Promise<HintStyle|undefined>{
 if(!sender.url||!sender.documentId||!sender.tab?.active||privateRoute(sender.url)||workerOf(id))return
 const origin=webURL(sender.url).origin
 const session=sessions.get(id)
 if(session&&(session.targets.primary.doc!==sender.documentId||session.origin!==origin||session.expanded||session.port||!session.allowed))return
 let result:HintStyle|undefined
 await saveChoice(async()=>{
  if(await hintShown(id,origin))return
  const tab=await browser.tabs.get(id)
  if(!tab.active||tab.pendingUrl||!tab.url||webURL(tab.url).origin!==origin||privateRoute(tab.url))return
  if(!(await browser.permissions.contains({origins:[pattern(origin)]})))return
  const style=await storedHint(origin)
  if(!style||session!==sessions.get(id)||session?.expanded||session?.port)return
  await browser.storage.session?.set({[quietKey(id)]:origin})
  shown.set(id,origin)
  if(session)session.quiet=true
  result=style
 })
 return result
}
function appearancePreference(d:unknown):HintStyle|undefined{
 if(isRecord(d)&&(d.language==='zh'||d.language==='en')&&typeof d.large==='boolean')return {language:d.language,large:d.large}
}
async function localChoice(origin:string){
 let installation:string|undefined,revoked=true,memoryRevoked=true,display:HintStyle|undefined
 try{
  await saveChoice(async()=>{
   const data=await browser.storage.local.get([installKey,consentKey(origin),activityKey(origin),rememberedKey(origin),'relayDisplay'])
   display=appearancePreference(data.relayDisplay)
   const id=data[installKey]
   if(typeof id==='string'&&/^[a-f0-9]{24}$/.test(id)){
    installation=id
    revoked=consentRevoked(data,origin)
    memoryRevoked=!memoryGranted(data,origin)
   }else{
    const fresh=nonce()
    await browser.storage.local.set({[installKey]:fresh})
    installation=fresh
   }
  })
 }catch{revoked=memoryRevoked=true}
 return {installation,revoked,memoryRevoked,display}
}

type MemoryMutation='enable'|'disable'|'clear'
type MemoryChange={id:string;source:Session;action:MemoryMutation;done:Promise<void>;finish:()=>void}
const changing=new Map<string,MemoryChange>()
const memoryEpoch=new Map<string,number>()
function withoutMemory(state:UiState):UiState{
 return {...state,activityEnabled:state.activityEnabled===undefined?undefined:false,activityScope:undefined,
  localRecording:undefined,localHistory:undefined,localAck:undefined,localOnly:state.localOnly==='protected'?'protected':state.localOnly?'private':undefined,
  habit:undefined,activityReport:undefined,contextHelp:undefined,handoff:undefined}
}
// A dormant launcher can outlive its MV3 worker. Broadcast only to existing
// content scripts, never inject code or open a port to find a silent peer.
async function dormantPeers(origin:string,enabled:boolean,epoch:number){
 try{
  const tabs=await browser.tabs.query({url:pattern(origin)})
  if((memoryEpoch.get(origin)??0)!==epoch)return
  for(const tab of tabs){
   const id=tab.id
   if(id==null||sessions.has(id)||workerOf(id)||!tab.url||webURL(tab.url).origin!==origin)continue
   const localScope=enabled&&!privateRoute(tab.url)?nonce():undefined
   void browser.tabs.sendMessage(id,{task:'memory',origin,localScope},{frameId:0}).catch(()=>{})
  }
 }catch{/* Unavailable after the site permission was removed. */}
}
function stopSiteMemory(origin:string){
 const epoch=(memoryEpoch.get(origin)??0)+1
 memoryEpoch.set(origin,epoch)
 changing.get(origin)?.finish()
 for(const peer of sessions.values())if(peer.origin===origin)peer.freezeMemory()
 void dormantPeers(origin,false,epoch)
 return epoch
}
function removeMemory(origin:string){
 stopSiteMemory(origin)
 return saveChoice(()=>browser.storage.local.remove(activityKey(origin)))
}
function changeMemory(source:Session,action:MemoryMutation){
 const origin=source.origin,id=nonce()
 if(changing.has(origin)&&action!=='disable')return
 stopSiteMemory(origin)
 let resolve!:()=>void
 const done=new Promise<void>(end=>{resolve=end})
 const timer=setTimeout(()=>{
  if(changing.get(origin)?.id===id)void removeMemory(origin).catch(()=>{})
 },12000)
 changing.set(origin,{source,action,id,done,finish(){
  clearTimeout(timer)
  if(changing.get(origin)?.id===id)changing.delete(origin)
  resolve()
 }})
 // Closing the browser before the native acknowledgement must not restore
 // a disabled permission during the next handshake.
 if(action==='disable')void saveChoice(()=>browser.storage.local.remove(activityKey(origin))).catch(()=>{})
 return id
}

class Session{
 readonly targets:Targets
 state?:UiState
 ready=false
 vision=false
 port?:Native
 allowed=false
 expanded=false
 quiet=false
 private nativeHints?:boolean
 private sharedHints?:boolean
 private requestedHints?:boolean
 private staleHint=false
 private attaching?:Promise<void>
 private offlineReason?:string
 private revoking=false
 private accessRevision=0
 private routePending=false
 private publicScreen=false
 private claimed=false
 private requestedRun=false
 private fileTimer?:ReturnType<typeof setTimeout>
 private pendingFile?:{id:number;doc:string;skill:string;expires:number;detail:NonNullable<UiState['downloadToCheck']>}
 private confirmedMeter?:{id:string;preset:string;hours:number;expires:number}
 private meterIntent?:{key:string;doc:string;quote:MeterQuote;hours:number;expires:number}
 private downloadIntent?:{id:string;period:string;expires:number}
 private memoryAllowed=false
 private memoryOnly=false
 private memorySync?:string
 private localScope?:string
 private pending=new PendingBehaviors()
 private entry=new EntryTransfer()
 private lastPrivate?:{doc:string;kind:string;at:number}
 private localEvents=Promise.resolve()
 private waiting=0
 private activation=false
 constructor(readonly id:number,readonly origin:string,public canCapture=false){
  this.targets=new Targets(origin,id,{state:()=>this.state,attached:()=>this.attach(false),ambiguous:(file,doc)=>{
   const view=this.state
   if(!view?.selected||view.phase!=='running'||!this.publicScreen||!view.settings.remote||!this.live()||
      !this.requestedRun||this.claimed||this.revoking||this.memoryOnly||!browser.downloads?.show)return
   const record={id:file.id,doc,skill:view.selected,expires:Date.now()+120_000,detail:{format:file.format,bytes:file.bytes}}
   this.clearFile()
   this.pendingFile=record
   this.fileTimer=setTimeout(()=>{
    if(this.pendingFile!==record)return
    this.clearFile()
    if(this.live()&&this.reportReview())void this.showView()
   },120_000)
  }})
 }
 live(){return sessions.get(this.id)===this}
 freezeMemory(){
  this.entry.clear()
  this.memoryAllowed=false
  this.memorySync=undefined
  this.localScope=undefined
  this.pending.clear()
  this.endSilent()
  if(this.state)this.state=withoutMemory(this.state)
  void pageMessage(this.targets.primary,{task:'memory',origin:this.origin}).catch(()=>{})
 }
 private endSilent(){
  if(!this.memoryOnly)return
  const port=this.port
  this.port=undefined
  this.memoryOnly=false
  this.activation=false
  this.ready=false
  this.state=undefined
  port?.disconnect()
 }
 private async syncMemory(epoch:number){
  const grant=await siteGrant(this.origin)
  if(!this.live()||(memoryEpoch.get(this.origin)??0)!==epoch||changing.has(this.origin))return
  this.memoryAllowed=grant.memory&&this.allowed
  if(this.port){
   this.memorySync=nonce()
   this.post({type:'memorySync',memoryId:this.memorySync})
  }else if(grant.remember&&this.memoryAllowed){
   this.localScope=nonce()
   await pageMessage(this.targets.primary,{task:'memory',origin:this.origin,localScope:this.localScope})
  }
 }
 private async confirmMemory(change:MemoryChange,view:UiState){
  const {origin}=this
  const current=()=>this.live()&&changing.get(origin)===change
  const enabled=view.activityEnabled===true&&!!view.activityScope
  try{
   if(!current()||change.action==='enable'&&!enabled||change.action==='disable'&&enabled)throw Error()
   await saveChoice(async()=>{
    if(!current())return
    const grant=await siteGrant(origin)
    if(!current())return
    if(enabled&&grant.allowed&&(change.action==='enable'||grant.memory))
     await browser.storage.local.set({[activityKey(origin)]:true})
    else await browser.storage.local.remove(activityKey(origin))
   })
   const grant=await siteGrant(origin)
   if(!current())return
   this.memoryAllowed=enabled&&grant.memory
   change.finish()
   const epoch=(memoryEpoch.get(origin)??0)+1
   memoryEpoch.set(origin,epoch)
   for(const peer of sessions.values())if(peer!==this&&peer.origin===origin)
    void peer.syncMemory(epoch).catch(()=>peer.freezeMemory())
   void dormantPeers(origin,grant.remember&&this.memoryAllowed,epoch)
  }catch{
   if(current())await removeMemory(origin).catch(()=>{})
  }
 }
 async restoreLauncher(doc:string,scope:string){
  if(!this.live()||this.port||this.targets.primary.doc||changing.has(this.origin))return false
  const grant=await siteGrant(this.origin)
  if(!grant.remember||!grant.memory||!this.live()||this.port||this.targets.primary.doc)return false
  const result=await pageMessage({id:this.id,doc},{task:'memoryCheck',scope})
  if(!result.ready||!this.live()||this.port||this.targets.primary.doc||changing.has(this.origin))return false
  this.allowed=true
  Object.assign(this.targets.primary,{doc,ready:doc,attached:doc})
  this.localScope=scope
  return true
 }
 localEvent(data:Extract<Input,{event:'localBehavior'}>,sender:Sender){
  const item=publicBehavior(data.behavior)
  if(!item)return Promise.resolve(false)
  if(this.waiting>=12)return Promise.resolve(true)
  const started=Date.now()
  // A navigation can precede the async permission check. Buffer only a
  // known foreground entry from this exact launcher's document.
  if(this.live()&&this.allowed&&!this.expanded&&(!this.port||this.memoryOnly)&&sender.tab?.active&&
     sender.documentId===this.targets.primary.doc&&sender.documentId===this.targets.primary.attached&&
     !changing.has(this.origin)&&this.localScope&&this.localScope===data.scope)
   this.entry.capture(item,started)
  this.waiting++
  const check=async()=>{
   const current=()=>this.live()&&!!this.localScope&&data.scope===this.localScope&&
    this.targets.primary.doc===sender.documentId&&!changing.has(this.origin)&&!workerOf(this.id)&&
    !this.expanded&&(!this.port||this.memoryOnly)
   if(!current())return false
   await choices
   const [grant,tab]=await Promise.all([siteGrant(this.origin),browser.tabs.get(this.id)])
   if(started>Date.now()||Date.now()-started>=10000)return true
   if(!current()||!grant.memory||!grant.remember||!tab.url||privateRoute(tab.url)||tab.url!==sender.url||
      tab.pendingUrl||!tab.active&&item.kind!=='leave')return false
   if(this.memoryOnly&&this.ready&&this.state?.activityScope){
    this.behavior(item,this.state.activityScope)
   }else{
    this.pending.add(item,started)
    if(!this.port)await this.connect(undefined,data.scope)
   }
   return !!this.port&&(current()||this.activation)
  }
  const next=this.localEvents.then(check).finally(()=>{this.waiting--})
  this.localEvents=next.then(()=>{},()=>{})
  return next
 }
 async activateMemory(){
  if(!this.memoryOnly||this.activation)return
  this.activation=true
  if(!this.ready)return
  await this.activateReady()
 }
 private async activateReady(){
  const tab=await browser.tabs.get(this.id)
  if(!this.live()||!this.memoryOnly||!this.port)return
  if(!tab.active||tab.pendingUrl||!tab.url||webURL(tab.url).origin!==this.origin){this.activation=false;return}
  this.memoryOnly=false
  this.activation=false
  this.localScope=undefined
  this.pending.clear()
  this.entry.clear()
  this.changed('navigation',undefined,undefined,tab.url)
  this.post({type:'activate'})
 }
 // The optional-permissions build may practice in an isolated process
 // only after a toolbar invocation and a separate on-page confirmation.
 private get temporaryPractice(){
  return this.publicScreen&&this.canCapture&&!this.allowed&&!browser.runtime.getManifest().host_permissions?.length
 }
 private pageAccess(isPublic:boolean,force=false){
  const before=this.temporaryPractice
  this.publicScreen=isPublic
  const after=this.temporaryPractice
  if(!this.port||this.allowed||!this.canCapture||browser.runtime.getManifest().host_permissions?.length||
    before===after&&!force)return
  if(!after&&this.state)this.state={...this.state,canLearnOnce:false}
  this.post({type:'permission',scope:'page',canLearn:false,canLearnOnce:after})
 }
 async toolbarAccess(){
  if(!this.port||this.allowed||!this.canCapture)return
  const tab=await browser.tabs.get(this.id)
  if(!this.live()||!tab.url||tab.pendingUrl||webURL(tab.url).origin!==this.origin)return
  this.pageAccess(!localPage(tab.url,false),true)
 }
 // A history route and a document load can share the same event sequence.
 // Keep only a flag during attachment, never the query or fragment.
 routeChanging(raw:string){
  this.clearFile()
  if(localPage(raw,true)==='protected')this.entry.clear()
  this.retireLauncher()
  this.accessRevision++
  this.routePending=true
  if(localPage(raw,false)||this.temporaryPractice&&['learning','paused'].includes(this.state?.phase??''))this.pageAccess(false)
 }
 retireLauncher(){
  if(!this.localScope&&!this.memoryOnly)return
  if(this.entry.departing()){
   this.pending.clear()
   this.localScope=undefined
   if(!this.entry.retainHost)this.endSilent()
  }else this.freezeMemory()
  // Force a fresh binding even when Chrome keeps the same DOM document.
  if(!this.port)this.targets.primary.attached=undefined
 }
 async attachedNavigation(previous?:string){
  const frame=this.targets.primary
  if(!this.live()||!this.routePending&&previous===frame.attached)return
  const tab=await browser.tabs.get(this.id)
  if(!this.live()||!frame.doc||frame.doc!==frame.attached||tab.pendingUrl||!tab.url)return
  if(webURL(tab.url).origin!==this.origin){this.close();return}
  this.routePending=false
  if(!this.targets.pending.has('current')||localPage(tab.url,false))this.changed('navigation',undefined,undefined,tab.url)
 }
 /** Chrome also emits loading/complete for history.replaceState. A message
  * arriving while doc is invalidated must wait for the same document, not
  * be dropped or delivered to its replacement. Never repeat the command. */
 async matchesDocument(id:string,source?:string){
  const frame=this.targets.primary
  if(!this.live()||frame.attached!==id)return false
  if(frame.doc)return frame.doc===id
  const access=this.accessRevision
  try{
   await this.attach(false)
   const tab=await browser.tabs.get(this.id)
   if(!tab.url||tab.pendingUrl||webURL(tab.url).origin!==this.origin||privateRoute(tab.url)||
      source&&webURL(source).href!==webURL(tab.url).href)return false
  }catch{return false}
  return this.live()&&frame.doc===id&&frame.ready===id&&frame.attached===id&&access===this.accessRevision
 }
 attach(open:boolean,initial=false){
  if(!this.attaching){
   this.attaching=this.mount(open,initial).finally(()=>{this.attaching=undefined})
  }
  return this.attaching
 }
 private async mount(open:boolean,initial:boolean){
  const frame=this.targets.primary
  if(!this.live())return
  if(!frame.doc||frame.doc!==frame.ready)await stable(frame,this.origin,()=>{
   if(!this.live())throw Error('原页面已离开当前网站。')
  })
  // A history navigation may restore the same document after a disconnect
  // happened while Chrome had no document to receive the notification.
  if(!initial&&frame.doc===frame.attached&&(!this.offlineReason||this.port))return
  const epoch=memoryEpoch.get(this.origin)
  const grant=await siteGrant(this.origin)
  this.allowed=grant.allowed
  if(!this.live())return
  const doc=frame.doc
  if(!this.port||this.memoryOnly){
   const tab=await browser.tabs.get(this.id)
   if(!this.live()||frame.doc!==doc||!tab.url||webURL(tab.url).origin!==this.origin)return
   const page=localPage(tab.url,grant.memory)
   if(!grant.remember||!grant.memory||changing.has(this.origin)||!this.entry.land(page)){
    this.entry.clear()
    if(this.memoryOnly&&!this.localScope)this.endSilent()
   }
  }
  if(open)this.expanded=true
  const moved=!!frame.attached&&frame.attached!==doc
  const idle=!this.state||!['learning','guiding','running','paused'].includes(this.state.phase)
  // Never paint the previous document's form or result on a newly loaded page.
  const dormant=grant.remember&&!this.expanded&&!this.port&&!this.quiet?
   await storedHint(this.origin).catch(()=>undefined):undefined
  const display=!dormant&&(!this.state||moved&&idle)?
    await browser.storage.local.get('relayDisplay').then(data=>appearancePreference(data.relayDisplay)).catch(()=>undefined):undefined
  if(!this.live()||frame.doc!==doc)return
  if(!this.port){
   this.localScope=grant.remember&&grant.memory&&!this.expanded&&!changing.has(this.origin)&&epoch===memoryEpoch.get(this.origin)?nonce():undefined
  }
  await pageMessage(frame,{task:'attach',open:this.expanded,explicit:open&&initial,state:this.memoryOnly||moved&&(idle||!this.publicScreen)?undefined:this.state,
   canLearn:this.allowed,dormant,display,remembered:grant.remember,localScope:this.localScope})
  if(!this.live()||frame.doc!==doc)return
  frame.attached=doc
  if(this.expanded&&!initial)await this.showOffline()
 }
 visibility(open:boolean){
  if(typeof open!=='boolean')return
  this.expanded=open
  if(open||!this.ready||!this.port||this.memoryOnly||!this.publicScreen||!this.state?.meter)return
  // The user may change the configuration while the assistant is folded.
  // A new opening must read the page again before it can show a price.
  this.meterIntent=undefined
  this.post({type:'command',command:{kind:'meterOffer'}})
 }
 private post(data:BrowserToHost){
  if(!this.port||!this.live())throw Error(disconnected)
  this.port.postMessage(data)
 }
 // A native view belongs to one tab. Only propagate the site preference, never
 // another tab's active task, form, focus, or cancellation state.
 private syncHints(enabled:boolean){
  if(!enabled)hideLauncherHints(this.origin)
  for(const peer of sessions.values()){
   if(peer===this||peer.origin!==this.origin||!peer.port||peer.memoryOnly)continue
   peer.sharedHints=enabled
   peer.requestedHints=undefined
   if(!peer.state)continue
   if(peer.state.hint)peer.staleHint=true
   peer.state={...peer.state,hint:false,settings:{...peer.state.settings,hints:enabled}}
   void pageMessage(peer.targets.primary,{task:'hints',enabled}).catch(()=>{})
  }
 }
 async connect(preview?:Preview,silentScope?:string):Promise<void>{
  if(this.port||!this.live())return
  await changing.get(this.origin)?.done
  await choices
  const epoch=memoryEpoch.get(this.origin)
  const {installation,revoked,display,memoryRevoked}=await localChoice(this.origin)
  const grant=await siteGrant(this.origin)
  this.quiet=await hintShown(this.id,this.origin).catch(()=>true)
  const tab=await browser.tabs.get(this.id)
  if(!tab.url||webURL(tab.url).origin!==this.origin||!this.live())throw Error('请在原页面点击助手。')
  if(this.port){if(!silentScope)await this.activateMemory();return}
  if(changing.has(this.origin)||epoch!==memoryEpoch.get(this.origin)){
   if(!silentScope)return await this.connect(preview)
   return
  }
  this.memoryAllowed=!memoryRevoked&&grant.memory&&this.allowed
  if(silentScope&&(this.localScope!==silentScope||!this.memoryAllowed||!grant.remember||
     !tab.active||tab.pendingUrl||privateRoute(tab.url)||this.expanded||workerOf(this.id))){
   this.pending.clear()
   return
  }
  this.memoryOnly=!!silentScope
  if(!silentScope)this.localScope=undefined
  let native:Native
  try{native=connectDesktop()}catch{this.offline();return}
  this.port=native
  native.onMessage.addListener(m=>void this.receive(native,m))
  native.onDisconnect.addListener(()=>{
   void browser.runtime.lastError
   if(this.port===native)this.offline()
  })
  // Only the host can approve a presentation default observed during practice.
  const frame=this.targets.primary
  const requested=preview&&!!tab.url&&(preview.entry===tab.url||presentationLanding(preview.entry,tab.url))&&tab.active&&!tab.pendingUrl&&this.allowed&&
    frame.doc&&frame.doc===frame.attached&&frame.doc===frame.ready?{previewKey:preview.key}:{}
  const restricted=localPage(tab.url,this.memoryAllowed)
  const recentEntry=this.memoryAllowed&&grant.remember&&!silentScope&&tab.active&&!tab.pendingUrl&&restricted?
   this.entry.take(restricted):undefined
  if(!silentScope)this.entry.clear()
  this.publicScreen=!restricted
  try{this.post({type:'hello',...clientBuild(),...(restricted?{localOnly:restricted}:{}),...(recentEntry?{recentEntry}:{}),url:restricted||this.memoryOnly?this.origin+'/':publicURL(tab.url),
   ...(this.memoryOnly?{memoryOnly:true,memoryPath:memoryPath(tab.url)}:{}),...(!this.memoryAllowed?{memoryRevoked:true}:{}),
   canLearn:this.allowed,...(this.temporaryPractice?{canLearnOnce:true}:{}),client:'chrome',installation,...requested,
   ...(display?{display}:{}),...(revoked?{consentRevoked:true}:{})})}
  catch{this.offline();native.disconnect()}
 }
 private offline(message=disconnected){
  this.clearFile()
  this.offlineReason=message
  this.entry.clear()
  this.pending.clear()
  this.localScope=this.memorySync=undefined
  this.memoryAllowed=this.memoryOnly=this.activation=false
  if(changing.get(this.origin)?.source===this)void removeMemory(this.origin).catch(()=>{})
  this.port=undefined
  this.ready=false;this.vision=false;this.revoking=false;this.state=undefined
  this.targets.cancel()
  void this.showOffline()
 }
 private async showOffline(){
  const frame=this.targets.primary
  if(!this.offlineReason||this.port||!this.live()||!frame.doc||frame.doc!==frame.attached)return
  await pageMessage(frame,{task:'offline',message:this.offlineReason,canLearn:this.allowed}).catch(()=>{})
 }
 private clearFile(){
  clearTimeout(this.fileTimer)
  this.fileTimer=undefined
  this.pendingFile=undefined
  if(this.state?.downloadToCheck)this.state={...this.state,downloadToCheck:undefined}
 }
 // Only this session retains Chrome's opaque id. A file reveal cannot read
 // the file, re-run the export or alter a previously unconfirmed outcome.
 private async revealFile(){
  const doc=this.targets.primary.doc,file=this.pendingFile,view=this.state,port=this.port
  if(!file||!view?.downloadToCheck||!doc||!port||!this.expanded||!this.reportReview())return
  this.clearFile()
  const current=this.state
  const valid=()=>this.live()&&this.port===port&&current===this.state&&this.reportReview()&&this.expanded&&
   doc===file.doc&&doc===this.targets.primary.doc&&doc===this.targets.primary.attached&&
   file.skill===view.selected&&view.phase==='error'&&view.downloadVerification==='enabled'&&file.expires>Date.now()
  try{
   if(!valid()||!await browser.permissions.contains({permissions:['downloads']}))return
   const tab=await browser.tabs.get(this.id)
   if(!valid()||!tab.active||!tab.url||tab.pendingUrl||privateRoute(tab.url)||webURL(tab.url).origin!==this.origin)return
   browser.downloads?.show(file.id)
  }catch{/* The original warning still points to Chrome downloads. */}
  finally{if(this.live()&&this.state===current)await this.showView()}
 }
 private reportReview(){
  const view=this.state
  return !!(view?.settings.remote&&view.connected&&this.publicScreen&&!view.localOnly&&!view.receipt&&
   !['asking','learning','guiding','running','paused'].includes(view.phase)&&
   !this.memoryOnly&&view.skills.some(s=>s.id===view.selected&&s.status==='ready'&&s.workflow==='report'&&s.canExport))
 }
 // A permission event only repaints the open review. It never resumes a request.
 async showView(permissionChanged=false){
  if(permissionChanged){this.confirmedMeter=undefined;this.meterIntent=undefined;this.downloadIntent=undefined;this.clearFile()}
  const frame=this.targets.primary,doc=frame.attached,port=this.port
  if(!port||!this.live()||!this.state||!doc)return
  const report=this.reportReview()
  if(permissionChanged&&!report)return
  // Invalidate any older read, including one overtaken by a revocation.
  if(report)this.state={...this.state,downloadVerification:'unavailable'}
  const view=this.state
  let access:UiState['downloadVerification']
  if(report){
   try{
    const granted=await browser.permissions.contains({permissions:['downloads']})
    access=granted===true?'enabled':granted===false?'disabled':'unavailable'
   }catch{access='unavailable'}
  }
  if(this.state!==view||!await this.matchesDocument(doc))return
  if(this.state!==view||this.port!==port||!this.live()||frame.doc!==doc)return
  const file=this.pendingFile
  const canShow=report&&access==='enabled'&&view.phase==='error'&&file?.doc===doc&&file.skill===view.selected&&file.expires>Date.now()
  if(report)this.state={...view,downloadVerification:access,downloadToCheck:canShow?file.detail:undefined}
  await pageMessage(frame,{task:'view',state:this.state}).catch(()=>{})
 }
 private async receive(port:Native,message:HostToBrowser){
  if(port!==this.port||!this.live())return
  const frame=this.targets.primary
  switch(message.type){
   case 'skillEvent':{
    if(!this.ready||!this.publicScreen||this.memoryOnly||!this.state||(!this.state.settings.remote&&!this.state.activityEnabled)||this.state.localOnly||
       this.state.activitySandbox||this.state.activityDevelopment||browser.runtime.getManifest().host_permissions?.length||message.event?.source!=='learned')return
    const tab=await browser.tabs.get(this.id).catch(()=>undefined)
    if(tab&&!tab.incognito&&port===this.port&&this.live()&&this.publicScreen&&(this.state?.settings.remote||this.state?.activityEnabled))
     await recordServiceEvent(message.event).catch(()=>{})
    return
   }
   case 'incompatible':
    this.offline('扩展与本机助手版本不一致。请关闭独立窗口后重新打开，日常 Chrome 请重新加载最新版扩展。')
    port.disconnect()
    return
   case 'view':{
    const mutation=changing.get(this.origin)
    if(message.memoryId){
     if(mutation?.source===this&&mutation.id===message.memoryId){
      await this.confirmMemory(mutation,message.state)
      if(port!==this.port||!this.live())return
     }else if(message.memoryId===this.memorySync)this.memorySync=undefined
     else return
    }
    if(this.memoryOnly){
     if(!this.memoryAllowed||!message.state.activityEnabled||!message.state.activityScope){
      const opening=this.activation
      if(message.state.activityEnabled===false&&this.memoryAllowed)await removeMemory(this.origin).catch(()=>{})
      else this.freezeMemory()
      if(opening&&this.live())await this.connect()
      return
     }
     const scope=message.state.activityScope
     if(this.ready&&this.state?.activityScope!==scope){this.freezeMemory();return}
     const local=this.localScope
     if(!local||!frame.doc||frame.doc!==frame.attached)return
     const [grant,tab,check]=await Promise.all([siteGrant(this.origin),browser.tabs.get(this.id),
       pageMessage(frame,{task:'memoryCheck',scope:local})]).catch(()=>[undefined,undefined,undefined] as const)
     if(!this.live()||this.port!==port||this.localScope!==local||!this.memoryOnly)return
     if(!grant?.remember||!grant.memory||!tab?.active||!tab.url||webURL(tab.url).origin!==this.origin||tab.pendingUrl||
       privateRoute(tab.url)||!check?.ready){this.freezeMemory();return}
     this.offlineReason=undefined
     this.ready=true
     this.state=message.state
     for(const event of this.pending.take())this.behavior(event,scope)
     if(this.activation)await this.activateReady()
     return
    }
    if(!message.memoryId&&this.publicScreen!==!message.state.localOnly)return
    if(changing.has(this.origin)||this.memorySync||!this.memoryAllowed&&(message.state.activityEnabled||message.state.localRecording))
     message={...message,state:withoutMemory(message.state)}
    else if(this.ready&&!message.memoryId&&this.state?.activityScope&&message.state.activityScope&&
       message.state.activityScope!==this.state.activityScope)return
    else if(this.memoryAllowed&&message.state.activityEnabled===false&&this.allowed&&this.publicScreen){
     void removeMemory(this.origin).catch(()=>{})
    }
    if(this.revoking&&message.state.settings.remote)return
    this.revoking=false
    if(!['running','paused'].includes(message.state.phase)){
     this.claimed=false
     this.requestedRun=false
     this.confirmedMeter=undefined
     this.meterIntent=undefined
     this.downloadIntent=undefined
    }
    this.offlineReason=undefined
    this.ready=true
    const raw=message.state.settings
    // Compare with this host's actual last reply, not the mirrored UI. An
    // unchanged reply from a sibling must not undo a site-wide opt-out.
    const changed=this.nativeHints!==raw.hints&&(this.nativeHints!==undefined||!raw.hints)
    if(this.requestedHints===raw.hints||changed&&this.sharedHints===undefined){
     this.requestedHints=undefined
     this.sharedHints=undefined
     this.syncHints(raw.hints)
    }
    this.nativeHints=raw.hints
    const settings={...raw,hints:this.sharedHints??raw.hints}
    if(!message.state.hint)this.staleHint=false
    else if(!settings.hints)this.staleHint=true
    hintPreferences(this.origin,settings,this.state?.settings)
    if(!settings.remote||message.state.localOnly||message.state.selected!==this.pendingFile?.skill||
       !['running','error'].includes(message.state.phase))this.clearFile()
    this.state={...message.state,settings,downloadToCheck:undefined,downloadVerification:undefined,canLearn:this.allowed,canCapture:this.publicScreen&&this.canCapture,
     canLearnOnce:!!message.state.canLearnOnce&&this.temporaryPractice,
     hint:!!message.state.hint&&!this.quiet&&!this.staleHint&&settings.remote&&settings.hints}
    if(!message.state.settings.vision)this.vision=false
    await this.showView()
    break
   }
   case 'cancel':this.targets.cancel();break
   case 'call':{
    const {id,request}=message
    try{
     if(this.memoryOnly)throw Error('静默记忆不能调用页面操作。')
     if((!this.publicScreen||this.state?.localOnly)&&!['clear','close'].includes(request.op))
      throw Error('当前页面仅支持本机求助。')
     if(this.claimed&&request.tab==='current'&&!['close','clear'].includes(request.op))
      throw Error('你已接手当前页面。')
     if(this.revoking&&request.op!=='close'&&request.op!=='clear')throw Error('本站模型访问授权已关闭。')
     if(request.op==='capture'&&!this.canCapture)throw Error('请在当前网页点击工具栏 Relay 图标，再启用视觉理解。')
     if(request.op==='capture'&&!this.vision)throw Error('请在本次会话明确允许视觉观察。')
     if(request.op==='study')throw Error('练习操作仅限独立浏览器。')
     if(request.op==='meterRun'){
      const confirmed=this.confirmedMeter
      this.confirmedMeter=undefined
      if(!confirmed||confirmed.expires<=Date.now()||!this.allowed||!this.requestedRun||!this.expanded||
         request.tab!=='current'||request.id!==confirmed.id||request.hours!==confirmed.hours||request.preset!==confirmed.preset||
         this.state?.phase!=='running'||!this.state.settings.remote||this.state.selected!==confirmed.id)
       throw Error('请先核对本次公开配置和时长。')
     }
     if(request.op==='meter'){
      const intent=this.meterIntent
      this.meterIntent=undefined
      if(!intent||request.tab!=='current'||this.state?.phase!=='running'||intent.key!==request.key||
         !this.expanded||!this.allowed||!this.state.settings.remote||!this.requestedRun||intent.expires<=Date.now()||
         this.targets.primary.doc!==intent.doc||request.hours!==intent.hours||!sameMeter(intent.quote,request.quote))
       throw Error('请重新核对配置并确认本次时长。')
     }
     if(request.op==='downloadReport'){
      const intent=this.downloadIntent
      this.downloadIntent=undefined
      if(!intent||request.tab!=='current'||this.state?.phase!=='running'||intent.id!==this.state.selected||
         !this.state.settings.remote||!this.requestedRun||intent.expires<=Date.now()||request.period!==intent.period)
       throw Error('未确认这个周期的原站报表下载。')
     }
     const result=await this.targets.execute(request)
     if(request.op==='capture'&&!this.vision)throw Error('视觉观察授权已撤销。')
     if(port===this.port&&this.live())this.post({type:'reply',id,result})
    }catch(e){
     if(port===this.port&&this.live()){
      try{this.post({type:'reply',id,error:rejectText(e)})}catch{}
     }
    }
   }
  }
 }
 async command(cmd:UiCommand){
  if(cmd.kind==='showDownload')return this.revealFile()
  if(this.pendingFile)this.clearFile()
  if(this.port&&!this.memoryOnly&&(!this.publicScreen||this.state?.localOnly)&&!localCommand(cmd))return
  if(cmd.kind==='localHelp'){
   if(!this.state?.localOnly||!this.memoryAllowed||!this.state.localRecording||!this.expanded||
      this.publicScreen||!this.ready||this.memorySync||changing.has(this.origin))return
   const rev=this.accessRevision,port=this.port
   const tab=await browser.tabs.get(this.id)
   if(!this.live()||this.port!==port||rev!==this.accessRevision||!tab.active||!tab.url||tab.pendingUrl||
      webURL(tab.url).origin!==this.origin||this.publicScreen||localPage(tab.url,true)!==this.state?.localOnly||
      !this.memoryAllowed||!this.state?.localRecording)return
  }
  const busy=this.state&&['learning','asking','running','guiding','paused'].includes(this.state.phase)
  if(cmd.kind==='meterOffer'||cmd.kind==='meter'){
   const state=this.state,doc=this.targets.primary.doc,port=this.port,rev=this.accessRevision
   if(!port||!doc||busy||!this.ready||this.memoryOnly||!state?.settings.remote||state.selected||state.localOnly||
      !this.allowed||!this.expanded||!this.publicScreen||!['ready','idle'].includes(state.phase))return
   const tab=await browser.tabs.get(this.id)
   if(!this.live()||this.port!==port||this.accessRevision!==rev||this.revoking||!this.expanded||
      this.targets.primary.doc!==doc||!tab.active||!tab.url||tab.pendingUrl||webURL(tab.url).origin!==this.origin||
      !publicMeterRoute(tab.url)||this.state?.meter?.key!==state.meter?.key)return
   if(cmd.kind==='meterOffer'){
    if(cmd.quote!==undefined&&!validMeterQuote(cmd.quote))return
   }else{
    const offer=state.meter
    if(!offer||offer.key!==cmd.key||!validMeterQuote(offer.quote))return
    if(cmd.action==='check'){
     if(!offer.review||!offer.targetHours||cmd.hours!==undefined||this.meterIntent)return
     this.meterIntent={key:cmd.key,quote:offer.quote,hours:offer.targetHours,doc,expires:Date.now()+30000}
     this.requestedRun=true
    }
   }
  }
  if(cmd.kind==='directory'){
   // Only the trusted, current panel can open the fixed local extension page.
   if(!this.port||!this.ready||busy)return
   const tab=await browser.tabs.get(this.id)
   if(!tab.active||tab.pendingUrl||!this.live()||!tab.url||webURL(tab.url).origin!==this.origin)return
   await browser.tabs.create({url:browser.runtime.getURL('welcome.html'),active:true,windowId:tab.windowId})
   return
  }
  // Changes to permissions must not get ahead of the native task's guard.
  if(cmd.kind==='configure'&&busy&&cmd.settings.remote!==false)return
  if(cmd.kind==='permission'){
    const downloadOnly=cmd.scope==='downloads'
    if(downloadOnly){
     if(!this.ready||busy||!this.expanded||!this.reportReview()||this.state?.downloadVerification!=='disabled')return
     const view=this.state,tab=await browser.tabs.get(this.id)
     if(!this.live()||this.state!==view||!tab.active||!tab.url||tab.pendingUrl||privateRoute(tab.url)||webURL(tab.url).origin!==this.origin)return
    }
    const code=nonce()
    for(const [key,item] of prompts)if(item.expires<Date.now()||item.session===this)prompts.delete(key)
    prompts.set(code,{session:this,expires:Date.now()+120000,downloadOnly})
    await browser.windows.create({url:browser.runtime.getURL('permission.html')+'#'+code,type:'popup',focused:true,width:this.state?.settings.large?510:455,height:this.state?.settings.large?620:535})
    return
  }
  if(!this.port){
   if(cmd.kind!=='refresh')throw Error(disconnected)
   await this.connect()
   return
  }
  if(this.memoryOnly){
   if(cmd.kind==='refresh')await this.activateMemory()
   return
  }
  if(cmd.kind==='memory'&&['enable','disable','clear'].includes(cmd.action)){
   if(!this.ready||busy||!this.allowed||this.state?.activityEnabled===undefined)return
   const tab=await browser.tabs.get(this.id)
   if(!this.live()||!this.port||!tab.active||tab.pendingUrl||!tab.url||
      webURL(tab.url).origin!==this.origin||privateRoute(tab.url))return
   const memoryId=changeMemory(this,cmd.action as MemoryMutation)
   if(memoryId)this.post({type:'command',command:cmd,memoryId})
   return
  }
  if(cmd.kind==='learn'&&cmd.once){
   const frame=this.targets.primary,doc=frame.doc,revision=this.accessRevision,port=this.port
   const current=await browser.tabs.get(this.id)
   if(cmd.once!==true||!this.live()||port!==this.port||this.accessRevision!==revision||this.revoking||
     !this.expanded||!this.temporaryPractice||!this.state?.canLearnOnce||!this.state.settings.remote||
     !doc||frame.doc!==doc||frame.attached!==doc||frame.ready!==doc||!current.active||current.pendingUrl||
     !current.url||webURL(current.url).origin!==this.origin||privateRoute(current.url))
    throw Error('请在当前公开网页重新点击工具栏打开助手，再确认本次练习。')
  }
  if(['run','stop','reset','dismiss'].includes(cmd.kind)){this.downloadIntent=undefined;this.meterIntent=undefined;this.confirmedMeter=undefined}
  if(cmd.kind==='run'){
   const view=this.state,skill=view?.skills.find(s=>s.id===cmd.id)
   if(skill?.workflow==='meter'){
    const hours=meterHours(cmd.params?.p1),preset=skill.fields[1]?.choices?.[0]
    if(!hours||!preset||cmd.params?.p2!==preset||busy||!view?.settings.remote||!this.expanded||
       !this.allowed||view.selected!==cmd.id||skill.status!=='ready'||cmd.download!==undefined)
     throw Error('请核对公开配置，时长应为 1 到 8760 的整数。')
    this.confirmedMeter={id:cmd.id,hours,preset,expires:Date.now()+90000}
   }
  }
  if(cmd.kind==='run'&&cmd.download!==undefined){
   const view=this.state,skill=view?.skills.find(s=>s.id===cmd.id)
   if(busy||cmd.download!==true||!view||!view.settings.remote||!this.expanded||view.selected!==cmd.id||view.downloadVerification!=='enabled'||
     skill?.workflow!=='report'||skill.status!=='ready'||!skill.canExport||
     !skill.fields[0]?.choices?.includes(cmd.params?.p1))return
   this.downloadIntent={id:cmd.id,period:cmd.params.p1,expires:Date.now()+90000}
  }
  // A pause waits at the host checkpoint. Complete an already dispatched action once.
  if(cmd.kind==='run'||cmd.kind==='service'&&cmd.mode==='open')this.requestedRun=true
  if(cmd.kind==='stop'||cmd.kind==='reset'){
   this.claimed=true
   this.targets.cancel()
  }
  let preference=cmd.kind==='configure'?cmd.settings.hints:undefined
  // A mirrored switch may already have the requested value in its native host.
  // Recognize the same explicit user phrases, then wait for the host to confirm.
  if(cmd.kind==='ask'){
   const text=cmd.text.normalize('NFKC').trim().toLowerCase().replace(/[。?！!.？]+$/u,'').replace(/^(?:请|麻烦|please\s+)/u,'').trim()
   if(/^(?:开启|打开|允许)(?:主动|卡住时|轻)?(?:提示|提醒)$|^hints on$/.test(text))preference=true
   if(/^(?:关闭|禁用|停用)(?:主动|卡住时|轻)?(?:提示|提醒)$|^hints off$/.test(text))preference=false
  }
  if(typeof preference==='boolean'){
   this.requestedHints=preference
   if(!preference){this.sharedHints=false;this.syncHints(false)}
  }
  if(cmd.kind==='configure'&&cmd.settings.remote===false){
   // Native replies contain state only. Broadcast to ports directly, never via command().
   hideLauncherHints(this.origin)
   const revoked=saveChoice(()=>browser.storage.local.set({[consentKey(this.origin)]:false,[hintKey(this.origin)]:false}))
   const off:UiCommand={kind:'configure',settings:{remote:false,vision:false,mode:'semantic'}}
   for(const other of sessions.values()){
    if(other.origin!==this.origin)continue
    if(other.memoryOnly){
     // Model consent has no effect on the user's separate local opt-in.
     // Retire the silent link before the next explicit activation instead
     // of issuing settings or model commands to a memory-only host.
     other.freezeMemory()
     void revoked.then(()=>other.syncMemory(memoryEpoch.get(this.origin)??0)).catch(()=>{})
     continue
    }
    other.vision=false
    other.accessRevision++
    other.targets.cancel()
    if(!other.port)continue
    other.revoking=true
    try{other.post({type:'command',command:off})}
    catch{other.close()}
   }
   await revoked
   return
  }
  if(cmd.kind==='configure'&&cmd.settings.remote===true){
   if(this.revoking)return
   const port=this.port,revision=this.accessRevision,doc=this.targets.primary.doc
   const current=()=>this.live()&&this.port===port&&this.accessRevision===revision&&
    this.targets.primary.doc===doc&&!this.revoking
   // A different tab can turn off the site while a local preference is being saved.
   await saveChoice(async()=>{
    if(current())await browser.storage.local.set({[consentKey(this.origin)]:true})
   })
   if(!current())return
  }
  if(cmd.kind==='configure'&&typeof cmd.settings.vision==='boolean'){
   if(cmd.settings.vision&&!this.canCapture){
    if(this.state)await pageMessage(this.targets.primary,{task:'view',state:{...this.state,canCapture:false,
     message:'请按 Alt + Shift + R 或点一次工具栏 Relay 图标，然后启用视觉理解。'}})
    return
   }
   this.vision=cmd.settings.vision
  }
  if(cmd.kind==='reset')this.vision=false
  this.post({type:'command',command:cmd})
 }
 behavior(behavior:import('../shared/activity.js').Behavior,activityScope:string){
  const item=publicBehavior(behavior)
  if(item&&this.publicScreen&&this.port&&this.ready&&this.memoryAllowed&&!this.memorySync&&!changing.has(this.origin)&&
    this.state?.activityEnabled&&activityScope===this.state.activityScope){
   this.post({type:'behavior',behavior:item,activityScope})
   if(this.memoryOnly)this.entry.delivered(item)
  }
 }
 changed(reason:Extract<BrowserToHost,{type:'changed'}>['reason'],ref?:string,revision?:string,raw?:string,trace?:import('../shared/protocol.js').TrailItem,behavior?:import('../shared/activity.js').Behavior,activityScope?:string){
  // An extension can finish loading a different document while the first
  // native view is still in flight. Synchronize its scope after the hello.
  if(this.memoryOnly||!this.port||!this.ready&&reason!=='navigation'&&reason!=='return')return
  const restricted=raw?localPage(raw,this.memoryAllowed):undefined
  if((restricted||!this.publicScreen)&&reason!=='navigation'&&reason!=='return')return
  let path:string|undefined
  if(raw&&(reason==='navigation'||reason==='return')){
   this.clearFile()
   this.meterIntent=undefined
   const url=webURL(raw)
   path=url.origin===this.origin&&!restricted?viewPath(raw):''
  }
  behavior=publicBehavior(behavior)
  const memory=behavior&&activityScope&&this.memoryAllowed&&!this.memorySync&&!changing.has(this.origin)&&this.state?.activityEnabled&&this.state.activityScope===activityScope&&raw&&!privateRoute(raw)
  if(!restricted&&path!==undefined)this.lastPrivate=undefined
  if(restricted){
   const doc=this.targets.primary.doc,prior=this.lastPrivate,at=Date.now()
   // Chrome's history update and hashchange can describe the same view.
   if(doc&&prior?.doc===doc&&prior.kind===restricted&&at>=prior.at&&at-prior.at<1100)return
   this.lastPrivate=doc?{doc,kind:restricted,at}:undefined
   this.vision=false
   this.downloadIntent=undefined
   this.targets.cancel()
   this.post({type:'changed',reason,path:'',localOnly:restricted})
  }else this.post({type:'changed',reason,ref,revision,path,...(trace&&this.publicScreen&&this.state?.settings.remote?{trace}:{}),...(memory?{behavior,activityScope}:{})})
  if(path!==undefined)this.pageAccess(!!path)
  // A queued go request runs in this worker and never reaches the page's
  // local action gate. Cancel it before waiting for the host's confirmation.
  const state=this.state
  if(reason==='interaction'&&
     (this.requestedRun||state?.phase==='running'||state?.phase==='paused'&&state.selected&&!state.guide&&!state.progress)){
   // A delayed go may arrive after the interaction, when no call is pending.
   this.claimed=true
   this.targets.cancel()
  }
 }
 stopLauncher(scope?:string){
  if(scope!==undefined&&(!scope||this.localScope!==scope))return
  if(this.localScope||this.memoryOnly)this.freezeMemory()
 }
 revokeAccess(){
  this.allowed=false
  this.freezeMemory()
  this.accessRevision++;this.vision=false;this.targets.cancel()
  if(!browser.runtime.getManifest().host_permissions?.length)this.canCapture=false
  if(this.port)this.post({type:'permission',canLearn:false})
 }
 async grant(force=false){
  const current=await siteGrant(this.origin)
  if(!this.live()||!force&&current.allowed===this.allowed)return
  if(!current.allowed){this.revokeAccess();return}
  this.allowed=true
  if(this.port&&!this.memoryOnly)this.post({type:'permission',canLearn:true})
 }
 close(){
  this.offlineReason=undefined
  this.entry.clear()
  this.pending.clear()
  this.localScope=undefined
  if(changing.get(this.origin)?.source===this)void removeMemory(this.origin).catch(()=>{})
  if(this.live())sessions.delete(this.id)
  for(const [code,info] of prompts)if(info.session===this)prompts.delete(code)
  this.targets.cancel(true)
  const port=this.port
  this.port=undefined
  port?.disconnect()
 }
}

function workerOf(id:number){
 for(const s of sessions.values())if(s.targets.lookup(id))return s
}
async function begin(id:number,origin:string,open:boolean,viaToolbar=false,preview?:Preview){
 const previous=sessions.get(id)
 if(previous?.origin===origin){
  if(open)await previous.activateMemory()
  const unlock=viaToolbar&&!previous.canCapture
  if(unlock){
   previous.canCapture=true
   if(previous.state)previous.state={...previous.state,canCapture:true}
  }
  if(!previous.port||unlock||!previous.targets.primary.doc){
   await previous.attach(true,true)
   if(unlock&&previous.port)await previous.toolbarAccess()
   await previous.connect()
  }else if(open)await pageMessage(previous.targets.primary,{task:'toggle'})
  return
 }
 previous?.close()
 const session=new Session(id,origin,viaToolbar)
 sessions.set(id,session)
 try{
  await session.attach(open,true)
  if(open)await session.connect(preview)
  report(id,'')
 }catch(e){
  session.close()
  throw e
 }
}
browser.action.onClicked.addListener(tab=>{
 const {id,url}=tab
 if(id==null)return
 if(!url){report(id,'请先打开一个普通网页。');return}
 const route=resolveSite(url)
 if(route.kind!=='general'){
  sessions.get(id)?.close()
  if(route.kind==='restricted'){report(id,'当前子页面不支持办理，请回到已识别的业务入口。');return}
  void bridgeFor(route.site).enableService(id,route.page).then(()=>report(id,''),e=>report(id,rejectText(e)))
  return
 }
 workerOf(id)?.targets.adopted(id)
 try{
  const origin=webURL(url).origin
  void begin(id,origin,true,true).catch(e=>report(id,rejectText(e)))
 }catch(e){report(id,rejectText(e))}
})
async function loaded(id:number,tab:Tab){
 if(loads.has(id)||workerOf(id))return
 const route=resolveSite(tab.url)
 if(route.kind!=='general'){
  if(tab.status!=='complete')return
  sessions.get(id)?.close()
  const invitation=welcome.get(id)
  welcome.delete(id)
  if(route.kind==='site'){
   const requested=invitation?.siteId===route.site.id&&invitation.expires>Date.now()&&
     !!tab.url&&new URL(tab.url).origin===invitation.origin
   await bridgeFor(route.site).loadService(id,route.page,requested)
  }
  return
 }
 loads.add(id)
 try{
  const session=sessions.get(id),requested=welcome.get(id)
  if(requested)welcome.delete(id)
  if(!tab.url){
   session?.close()
   if(requested)report(id,'无法访问此网站，请在页面里点击扩展图标。')
   return
  }
  let origin:string
  try{origin=webURL(tab.url).origin}catch{session?.close();return}
  if(requested){
   if(requested.siteId){report(id,'已离开可办理的页面，请在官网业务页点击 Relay。');return}
   if(requested.origin===origin&&requested.expires>Date.now())await begin(id,origin,true,false,requested.preview)
   else if(requested.expires>Date.now()&&welcomeAlias(requested.origin,tab.url)&&
           (await siteGrant(origin)).allowed){
    // Let the user choose to connect to the new origin. Keep its native port closed.
    await begin(id,origin,false)
   }else report(id,'网页已重定向或加载时间过长。请在最终页面点击工具栏图标。')
   return
  }
  if(session){
   if(session.origin!==origin){session.close();return}
   const old=session.targets.primary.attached
   await session.attach(false)
   await session.attachedNavigation(old)
   return
  }
  // A remembered site installs a launcher. A separate local opt-in can
  // start a silent connection on the first recognized foreground action.
  if((await siteGrant(origin)).remember&&!workerOf(id)&&!sessions.has(id))await begin(id,origin,false)
 }finally{loads.delete(id)}
}

browser.tabs.onUpdated.addListener((id,change,tab)=>{
 if(change.url||change.status==='complete')checkHandoff(id,change.url??tab.url)
 const session=sessions.get(id)??workerOf(id)
 if(change.url&&session?.id===id){
  try{
   if(webURL(change.url).origin!==session.origin)session.close()
   else if(session.targets.primary.attached&&(change.status||tab.status==='loading'))session.routeChanging(change.url)
   else if(!change.status&&tab.status==='complete'&&session.targets.primary.doc&&!session.targets.pending.has('current')){
    session.retireLauncher()
    if(!session.targets.primary.attached)void session.attach(false).catch(()=>{})
    else session.changed('navigation',undefined,undefined,change.url)
   }
  }catch{session.close()}
 }
 if(change.status==='loading'){
  if(session?.id===id)session.retireLauncher()
  session?.targets.navigation(id)
  const prompt=welcome.get(id),original=sessions.get(id)
  if(prompt||original)void delay(650).then(async()=>{
   if(prompt&&welcome.get(id)!==prompt||original&&sessions.get(id)!==original)return
   const current=await browser.tabs.get(id)
   if(current.status==='loading'&&!current.pendingUrl&&current.url&&/^https?:/.test(current.url))
    await loaded(id,current)
  }).catch(e=>{if(sessions.has(id)||prompt)report(id,rejectText(e))})
 }
 if(change.status==='complete'){
  const requested=welcome.has(id)
  void loaded(id,tab).catch(e=>{if(sessions.has(id)||requested)report(id,rejectText(e))})
 }
})
browser.tabs.onRemoved.addListener(id=>{
 forgetLaunch(id)
 shown.delete(id)
 void browser.storage.session?.remove(quietKey(id)).catch(()=>{})
 sessions.get(id)?.close()
 workerOf(id)?.targets.adopted(id)
 welcome.delete(id)
})
browser.tabs.onActivated.addListener(({tabId})=>workerOf(tabId)?.targets.adopted(tabId))
function downloadPermissionChanged({permissions}:{permissions?:string[]}){
 if(!permissions?.includes('downloads'))return
 for(const session of sessions.values())void session.showView(true).catch(()=>{})
}
browser.permissions.onAdded?.addListener(downloadPermissionChanged)
browser.permissions.onRemoved.addListener(({origins,permissions})=>{
 serviceAccessRemoved(origins)
 downloadPermissionChanged({permissions})
 if(!origins?.length)return
 const affected=new Set([...sessions.values()].map(session=>session.origin))
 for(const origin of affected)if(affectsOrigin(origins,origin))stopSiteMemory(origin)
 void saveChoice(async()=>{
  const data=await browser.storage.local.get(null)
  const {remove,markers}=removedChoices(data,origins)
  await browser.storage.local.set(markers)
  if(remove.length)await browser.storage.local.remove(remove)
 }).catch(()=>{})
 for(const session of sessions.values()){
  if(!session.allowed||!affectsOrigin(origins,session.origin))continue
  if(!session.port)void pageMessage(session.targets.primary,{task:'quiet'}).catch(()=>{})
  try{session.revokeAccess()}catch{session.close()}
 }
})
function ownPage(sender:Sender,name:string){
 return sender.url?.split('#')[0]===browser.runtime.getURL(name)&&sender.id===browser.runtime.id&&sender.frameId===0
}
async function permission(data:Extract<Input,{code:string}>,sender:Sender){
 if(!ownPage(sender,'permission.html')||sender.url?.split('#')[1]!==data.code)throw Error('需要从扩展窗口完成操作。')
 const pending=prompts.get(data.code)
 if(!pending||pending.expires<Date.now()||!pending.session.live())throw Error('授权申请已过期。')
 const {origin,id}=pending.session
 const tab=await browser.tabs.get(id)
 if(!tab.url||webURL(tab.url).origin!==origin)throw Error('已切换网站，请重新请求。')
 if(pending.downloadOnly&&(tab.pendingUrl||privateRoute(tab.url)||!pending.session.live()))throw Error('请回到原报表重新申请。')
 const site=pattern(origin)
 if(data.event==='permissionInfo'){
  const style=pending.session.state?.settings
  if(pending.downloadOnly)return {origin,pattern:site,language:style?.language,large:style?.large,allowed:false,remember:false,downloadOnly:true}
  return {...await siteGrant(origin),origin,pattern:site,language:style?.language,large:style?.large}
 }
 if(pending.downloadOnly)return {ok:false}
 prompts.delete(data.code)
 if(data.enable){
  if(!await browser.permissions.contains({origins:[site]}))throw Error('未获本站访问权限。')
  await saveChoice(()=>browser.storage.local.set({[rememberedKey(origin)]:data.remember?'on':'allowed'}))
  if(!data.remember){
   hideLauncherHints(origin)
   for(const peer of sessions.values())if(peer.origin===origin&&!peer.expanded)peer.stopLauncher()
   void dormantPeers(origin,false,memoryEpoch.get(origin)??0)
  }else if(pending.session.state)hintPreferences(origin,pending.session.state.settings)
 }else{
  hideLauncherHints(origin)
  stopSiteMemory(origin)
  await saveChoice(async()=>{
   await browser.storage.local.set({[rememberedKey(origin)]:'off',[consentKey(origin)]:false,[hintKey(origin)]:false})
   await browser.storage.local.remove(activityKey(origin))
  })
 }
 // Settle our own opt-out first. The subsequent browser removal must not notify twice.
 await Promise.all([...sessions.values()].filter(s=>s.origin===origin).map(s=>s.grant(!data.enable)))
 if(!data.enable&&!browser.runtime.getManifest().host_permissions?.length)await browser.permissions.remove({origins:[site]})
 return {ok:true}
}
/** Only our top-level welcome page can request a short-lived local connection.
 * Regular directory reads and preview keys cannot delete saved records. */
function directory(manuals?:ManualRequest){
 return new Promise<{ok:true;entries:DirectoryItem[];manuals?:ManualPage}|{ok:false;incompatible?:boolean}>(resolve=>{
  let port:Native|undefined,closed=false
  const timer=setTimeout(()=>finish(),5000)
  function finish(entries?:DirectoryItem[],page?:ManualPage,incompatible=false){
   if(closed)return
   closed=true
   clearTimeout(timer)
   if(port){
    port.onMessage.removeListener(receive)
    port.onDisconnect.removeListener(disconnect)
    try{port.disconnect()}catch{}
   }
   resolve(entries?{ok:true,entries,...(page?{manuals:page}:{})}:{ok:false,...(incompatible?{incompatible:true}:{})})
  }
  function receive(message:HostToBrowser){
   if(message.type==='directory'&&Array.isArray(message.entries))finish(message.entries,message.manuals)
   else finish(undefined,undefined,message.type==='incompatible')
  }
  function disconnect(){void browser.runtime.lastError;finish()}
  try{
   port=connectDesktop()
   port.onMessage.addListener(receive)
   port.onDisconnect.addListener(disconnect)
   port.postMessage({type:'directory',...clientBuild(),...(manuals?{manuals}:{})})
  }catch{finish()}
 })
}
const restoring=new Map<number,Promise<Session|undefined>>()
async function launcherSession(id:number,origin:string,doc:string,scope:string){
 if(restoring.has(id))return restoring.get(id)
 const current=sessions.get(id)
 if(current)return current
 const start=async()=>{
  const session=new Session(id,origin)
  sessions.set(id,session)
  try{
   if(await session.restoreLauncher(doc,scope))return session
  }catch{/* A stale document cannot resume collection. */}
  if(session.live()&&!session.port&&!session.targets.primary.doc)sessions.delete(id)
 }
 const startUp=start().finally(()=>restoring.delete(id))
 restoring.set(id,startUp)
 return startUp
}
async function handle(value:unknown,sender:Sender){
 if(isRecord(value)&&value.event==='enterpriseAdmin'){
  if(!ownPage(sender,'enterprise.html')||sender.tab?.incognito||!!browser.runtime.getManifest().host_permissions?.length)return {ok:false}
  return enterpriseMessage(value,sender)
 }
 if(isRecord(value)&&value.event==='openEnterprise'){
  if(sender.id!==browser.runtime.id||sender.frameId!==0||!sender.tab?.active||sender.tab.incognito||!sender.documentId||!sender.url||
     browser.runtime.getManifest().host_permissions?.length)return {ok:false}
  if(!ownPage(sender,'welcome.html')&&resolveSite(sender.url).kind!=='site'&&
     (sender.tab.id==null||sessions.get(sender.tab.id)?.targets.primary.doc!==sender.documentId))return {ok:false}
  await browser.tabs.create({url:browser.runtime.getURL('enterprise.html'),active:true,windowId:sender.tab.windowId})
  return {ok:true}
 }
 if(isRecord(value)&&value.event==='siteSkill')return serviceMessage(value,sender)
 if(sender.id!==browser.runtime.id||sender.frameId!==0||sender.tab?.id==null||!isRecord(value))
  throw Error('需要在已连接的原标签页操作。')
 const id=sender.tab.id
 if(value.type==='welcome-directory'){
  if(!ownPage(sender,'welcome.html'))return {ok:false}
  const action=value.manuals
  if(action===undefined)return directory()
  if(!isRecord(action)||typeof action.page!=='number'||!Number.isSafeInteger(action.page)||action.page<0)return {ok:false}
  const {page,forget}=action
  if(forget===undefined)return directory({page})
  if(!isRecord(forget)||typeof forget.key!=='string'||!/^[a-f0-9]{64}$/.test(forget.key)||
     typeof forget.entry!=='string'||forget.entry.length>4000)return {ok:false}
  const u=webURL(forget.entry)
  permitURL(u.href,u.origin)
  if(u.href!==forget.entry)return {ok:false}
  return directory({page,forget:{entry:u.href,key:forget.key}})
 }
 if(value.type==='welcome-open'&&typeof value.url==='string'&&ownPage(sender,'welcome.html')){
  const u=webURL(value.url)
  permitURL(u.href,u.origin)
  const route=resolveSite(u.href)
  if(route.kind==='restricted')return {ok:false,error:'请从已支持的业务入口打开。'}
  const site=route.kind==='site'?route.site:undefined
  if(!await browser.permissions.contains({origins:site?.origins??[pattern(u.origin)]}))return {ok:false,permission:true,error:'打开前请允许访问本站。'}
  const preview=typeof value.previewKey==='string'&&/^[a-f0-9]{64}$/.test(value.previewKey)&&
    u.origin+viewPath(u.href)===u.href?{entry:u.href,key:value.previewKey}:undefined
  const request={origin:u.origin,expires:Date.now()+60000,preview,siteId:site?.id}
  welcome.set(id,request)
  void delay(50).then(async()=>{
   const t=await browser.tabs.get(id)
   if(welcome.get(id)!==request)return
   if(t.url?.split('#')[0]===browser.runtime.getURL('welcome.html'))await browser.tabs.update(id,{url:u.href})
   else welcome.delete(id)
  }).catch(()=>{if(welcome.get(id)===request)welcome.delete(id)})
  return {ok:true}
 }
 const data=value as Input
 if(data.event==='memoryBoundary'){
  const owner=sessions.get(id)
  if(owner&&sender.documentId&&sender.documentId===owner.targets.primary.doc&&sender.url&&
     webURL(sender.url).origin===owner.origin&&typeof data.scope==='string')owner.stopLauncher(data.scope)
  return {ok:true}
 }
 if(data.event==='localBehavior'){
  if(!sender.documentId||!sender.url||!sender.tab.active&&data.behavior?.kind!=='leave'||workerOf(id)||
     privateRoute(sender.url)||!publicBehavior(data.behavior)||typeof data.scope!=='string'||
     !/^[a-f0-9]{24}$/.test(data.scope))return {ok:false}
  const origin=webURL(sender.url).origin
  const launcher=sessions.get(id)??await launcherSession(id,origin,sender.documentId,data.scope)
  return {ok:!!launcher&&launcher.origin===origin&&await launcher.localEvent(data,sender)}
 }
 if(data.event==='localHint')return {style:await localHint(id,sender)}
 if(data.event==='permissionInfo'||data.event==='permissionFinish')return permission(data,sender)
 const session=sessions.get(id)
 // A launcher on a remembered site can outlive Chrome's idle service worker.
 if(!session&&data.event==='command'&&data.command.kind==='refresh'&&sender.documentId&&sender.url){
  const origin=webURL(sender.url).origin
  const tab=await browser.tabs.get(id)
  const access=await siteGrant(origin)
  const workspace=!!browser.runtime.getManifest().host_permissions?.length
  if(tab.active&&tab.url&&webURL(tab.url).origin===origin&&!workerOf(id)&&
      (access.remember||workspace&&access.allowed&&!privateRoute(tab.url))){
   await begin(id,origin,true)
   return {ok:true}
  }
 }
 if(!session||!sender.documentId||!sender.url||webURL(sender.url).origin!==session.origin||
    !await session.matchesDocument(sender.documentId,sender.url)||!session.live()||
    session.targets.primary.doc!==sender.documentId)throw Error('请点击工具栏重新连接当前网页。')
 if(data.event==='command')await session.command(data.command)
 if(data.event==='changed')session.changed(data.reason,data.ref,data.revision,sender.url,data.trace,data.behavior,data.activityScope)
 if(data.event==='behavior'&&data.activityScope&&!privateRoute(sender.url))session.behavior(data.behavior,data.activityScope)
 if(data.event==='visibility')session.visibility(data.open)
 return {ok:true}
}
browser.runtime.onMessage.addListener((value,sender,reply)=>{
 void handle(value,sender).then(reply,e=>reply({ok:false,error:rejectText(e)}))
 return true
})
