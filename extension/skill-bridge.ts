import {browser,isRecord,type Sender,type Tab} from './platform.js'
import {bundledSites,resolveSite} from '../site-skills/index.js'
import type {SiteDefinition,SiteRequest,TransferContext,SiteResult} from '../site-skills/contract.js'
import {recordServiceEvent,recommendableIntents} from '../enterprise/store.js'
import {classify} from '../enterprise/events.js'

type Frame={frameId:number;documentId:string}
type LocalChrome={
 scripting:{executeScript(o:{target:{tabId:number;allFrames?:boolean};files:string[]}):Promise<Frame[]>}
 tabs:{sendMessage<T>(tab:number,data:unknown,o:{documentId:string}):Promise<T>}
}
const chrome=browser as unknown as LocalChrome
function createBridge(site:SiteDefinition) {
  const {actions,routes,origins,parseRequest,parseContext,match:servicePage}=site
  const onKey='local-journey:'+site.id
  const handoffs=new Map<number,{request:SiteRequest;context?:TransferContext;expires:number}>()
  const positionKey=onKey+':position'
  const hiddenKey=onKey+':hidden'
  const pending=new Map<number,Promise<void>>()
  const runningFrame=new Map<number,{ticket:string;parent:string;child?:string}>()
  const access=()=>browser.permissions.contains({origins})
  const config=async()=>browser.storage.local.get([onKey,positionKey,hiddenKey])
  const denied={ok:false,message:'请先点 Chrome 工具栏里的 Relay，允许访问'+site.label+'业务页。'}
  const send=<T>(id:number,doc:string,data:unknown)=>chrome.tabs.sendMessage<T>(id,data,{documentId:doc})
  const inject=(id:number,frames=false)=>chrome.scripting.executeScript({target:{tabId:id,allFrames:frames},files:['content.js']})
  function coordinates(v:unknown){
   if(!isRecord(v)||typeof v.x!=='number'||typeof v.y!=='number'||![v.x,v.y].every(x=>Number.isFinite(x)&&x>=0&&x<100000))return
   return {x:v.x,y:v.y}
  }
  const expected=(url:string|undefined,page:string)=>url?.replace(/#\/$/,'')===routes[page].replace(/#\/$/,'')
  function checkHandoff(id:number,url?:string){
   // Login redirects may have no readable URL. Cancel on either signal.
   const job=handoffs.get(id)
   if(job&&!expected(url,actions[job.request.action].page))handoffs.delete(id)
  }
  async function take(id:number,page:string){
   const job=handoffs.get(id)
   if(!job)return
   handoffs.delete(id)
   const {request,expires}=job
   if(actions[request.action].page!==page||Date.now()>expires)return
   const target=await browser.tabs.get(id)
   if(!expected(target.url,page)||!target.active||target.pendingUrl)return
   return {request,context:job.context}
  }
  async function attach(id:number,page:string,explicit:boolean){
   const cfg=await config()
   if(!await access()){
    if(explicit)throw Error(denied.message)
    return
   }
   if(explicit){
    await browser.storage.local.set({[onKey]:true})
    await browser.storage.local.remove([hiddenKey])
   }else if(cfg[onKey]!==true||cfg[hiddenKey]===true)return
   const existing=await browser.tabs.get(id)
   if(servicePage(existing.url)!==page||existing.pendingUrl)return
   const frame=(await inject(id)).find(f=>f.frameId===0)
   if(!frame)return
   const frequent=existing.incognito ? [] : await recommendableIntents('bundled')
   const job=await take(id,page)
   const answer=await send<{attached?:string}>(id,frame.documentId,{task:'siteSkill',siteId:site.id,frequent,explicit,...job,position:coordinates(cfg[positionKey])})
   if(answer?.attached!=='siteSkill')throw Error('请刷新原页面后重试。')
  }
  // Serialise tab-complete and toolbar activation so a handoff is consumed once.
  function loadService(id:number,page:string,explicit=false){
   const current=(pending.get(id)??Promise.resolve()).catch(()=>{}).then(()=>attach(id,page,explicit))
   pending.set(id,current)
   return current.finally(()=>{if(pending.get(id)===current)pending.delete(id)})
  }
  async function enableService(id:number,page:string){
   // Invoke the optional site permission synchronously in the toolbar gesture.
   const granted=await browser.permissions.request({origins}).catch(()=>false)
   if(!granted)throw Error('需要允许 '+site.label+' 的站点权限才能跨页办理。')
   await loadService(id,page,true)
  }
  function forgetLaunch(id:number){
   runningFrame.delete(id)
   handoffs.delete(id)
  }
  async function launch(tab:Tab,request:SiteRequest,context?:TransferContext):Promise<SiteResult>{
   if(!tab.active||!await access()||(await config())[onKey]!==true)return denied
   const page=actions[request.action].page
   // Browser-managed navigation keeps sign-in inside Chrome. A worker restart
   // drops the action instead of persisting a request into a later session.
   try{
    const created=await browser.tabs.create({windowId:tab.windowId,url:routes[page],active:true})
    if(created.id===undefined)return denied
    const id=created.id
    handoffs.set(id,{request,context,expires:Date.now()+30000})
    setTimeout(()=>handoffs.delete(id),30000)
    return {ok:true,forwarded:true,message:'已打开'+site.label+'业务页，结果请看新标签页。'}
   }catch{
    return {ok:false,message:'未能打开对应业务，请在原页面重试。'}
   }
  }

  async function frameAction(id:number,request:SiteRequest,ticket:string,parent:string){
   if(runningFrame.has(id))return {ok:false,message:'请等待当前业务完成。'}
   runningFrame.set(id,{ticket,parent})
   try{return await dispatchFrame(id,request,ticket)}
   finally{if(runningFrame.get(id)?.ticket===ticket)runningFrame.delete(id)}
  }
  async function dispatchFrame(id:number,request:SiteRequest,ticket:string){
   if(!site.frame||actions[request.action].page!==site.frame.page||!await access())return denied
   const deadline=Date.now()+5200
   while(Date.now()<deadline){
    if(runningFrame.get(id)?.ticket!==ticket)return denied
    const tab=await browser.tabs.get(id)
    if(servicePage(tab.url)!==site.frame.page||!tab.active)return denied
    const children=(await inject(id,true)).filter(f=>f.frameId!==0)
    const matches=await Promise.all(children.map(async f=>await send<{ready?:boolean}>(id,f.documentId,{task:'skillFrameReady'}).then(v=>v?.ready?f:undefined,()=>undefined)))
    const valid=matches.filter(f=>f!==undefined)
    const current=runningFrame.get(id)
    if(current?.ticket!==ticket)return denied
    if(valid.length===1){
     current.child=valid[0].documentId
     return send<SiteResult>(id,current.child,{task:'skillFrameRun',ticket,request})
    }
    if(valid.length>1)break
    await new Promise(r=>setTimeout(r,350))
   }
   return {ok:false,message:'未找到唯一的业务框架，请等待子页面加载。'}
  }
  async function serviceMessage(value:Record<string,unknown>,sender:Sender){
   const tab=sender.tab
   if(sender.id!==browser.runtime.id||sender.frameId!==0||!sender.documentId||tab?.id==null||!servicePage(sender.url)||servicePage(sender.url)!==servicePage(tab.url))return denied
   const id=tab.id
   const page=servicePage(sender.url)
   if(value.op==='outcome'){
    const event=classify(value.record)
    if(!event||event.source!=='bundled'||!Object.hasOwn(actions,event.intent)||
       !Object.hasOwn(routes,event.page)||!await access())return denied
    if(event.action!=='help'&&event.page!==page)return denied
    await recordServiceEvent(event)
    return {ok:true}
   }
   if(value.op==='cancel'){
    const run=runningFrame.get(id)
    if(run&&run.parent===sender.documentId&&run.ticket===value.ticket){
     runningFrame.delete(id)
     if(run.child)await send(id,run.child,{task:'skillFrameStop',ticket:run.ticket}).catch(()=>{})
    }
    return {ok:true}
   }
   if(value.op==='position'){
    const position=coordinates(value.position)
    if(position)await browser.storage.local.set({[positionKey]:position})
    return {ok:!!position}
   }
   if(value.op==='hide'){
    await browser.storage.local.set({[hiddenKey]:true})
    return {ok:true}
   }
   const request=parseRequest(value.request)
   if(!request||actions[request.action].localOnly)return denied
   if(value.op==='frame'&&site.frame&&page===site.frame.page&&typeof value.ticket==='string')return frameAction(id,request,value.ticket,sender.documentId)
   if(value.op==='launch'){
    const context=actions[request.action].action==='help'?parseContext(value.context):undefined
    return launch(tab,request,context?.page===page?context:undefined)
   }
   return denied
  }
  function serviceAccessRemoved(origins?:string[]){
   if(origins?.some(origin=>site.origins.includes(origin)||origin==='<all_urls>'||origin==='https://*/*')){
    void browser.storage.local.remove([onKey]).catch(()=>{})
   }
  }
  return {checkHandoff,loadService,enableService,forgetLaunch,serviceMessage,serviceAccessRemoved}
}

const channels = new Map(bundledSites.map(site => [site,createBridge(site)]))
export function bridgeFor(site: SiteDefinition) {
  const bridge = channels.get(site)
  if (!bridge) throw Error('未找到本机站点 Skill。')
  return bridge
}
export function checkHandoff(id:number, url?:string) {
  for (const bridge of channels.values()) bridge.checkHandoff(id,url)
}
export function forgetLaunch(id:number) {
  for (const bridge of channels.values()) bridge.forgetLaunch(id)
}
export function serviceAccessRemoved(origins?:string[]) {
  for (const bridge of channels.values()) bridge.serviceAccessRemoved(origins)
}
export function serviceMessage(value:Record<string,unknown>,sender:Sender) {
  const route=resolveSite(sender.url)
  if(route.kind!=='site'||route.site.id!==value.siteId||sender.tab?.incognito && value.op==='outcome') return {ok:false}
  return bridgeFor(route.site).serviceMessage(value,sender)
}
