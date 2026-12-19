import {activities,facets,type Behavior} from '../shared/activity.js'
import type {BrowserRequest,BrowserResult,UiState} from '../shared/protocol.js'
import {validMeterReceipt} from '../shared/metered.js'
import {practiceAdvance,studyStep} from '../shared/protocol.js'
import {browser,isRecord,type HintStyle,type PageAnswer,type PageCall} from './platform.js'
import {affectsOrigin,nonce,permitURL,privateRoute,webURL,pattern} from './policy.js'
import {publicMeterRoute,meterArrival} from './meter-route.js'
import {verifiedDownload} from './download-receipt.js'
import {sanitizeCapture} from './capture.js'

export interface Frame {id:number;rendered?:true;doc?:string;ready?:string;attached?:string;altered?:boolean}
export const rememberedKey=(origin:string)=>'site:'+origin
export const consentKey=(origin:string)=>'model:'+origin
export const activityKey=(origin:string)=>'activity:'+origin
export const hintKey=(origin:string)=>'hint:'+origin
const removedPrefix='removed:'
/** Fresh browser profiles have no opt-in. The native database alone is insufficient. */
export function consentRevoked(data:Record<string,unknown>,origin:string){
 return data[consentKey(origin)]!==true
}
/** An unconnected launcher may display a hint only for a confirmed per-site choice. */
export function localHintStyle(data:Record<string,unknown>,origin:string):HintStyle|undefined{
 const style=data[hintKey(origin)]
 if(data[rememberedKey(origin)]!=='on'||consentRevoked(data,origin)||!isRecord(style)||
    style.enabled!==true||typeof style.large!=='boolean'||(style.language!=='zh'&&style.language!=='en'))return
 return {language:style.language,large:style.large}
}
export function removedChoices(data:Record<string,unknown>,patterns:string[]){
 const remove=Object.keys(data).filter(key=>{
  if(!key.startsWith('site:')&&!key.startsWith('model:')&&!key.startsWith('hint:')&&!key.startsWith('activity:'))return false
  const origin=key.slice(key.indexOf(':')+1)
  try{return affectsOrigin(patterns,origin)}catch{return false}
 })
 const markers=Object.fromEntries(patterns.map(pattern=>[removedPrefix+pattern,true]))
 return {remove,markers}
}
export function memoryGranted(data:Record<string,unknown>,origin:string){
 return data[rememberedKey(origin)]!=='off'&&data[activityKey(origin)]===true
}
export function memoryPath(raw:string){
 const url=webURL(raw)
 if(privateRoute(raw))return
 // No identifiers, query, fragments or product slugs in a dormant handshake.
 return /^\/(?:pricing|prices?|products?|services?|calculator|reports?|events?|projects?|tools?|catalogue|search)\/?$/i.test(url.pathname)?
  url.pathname:undefined
}
const personalSignals=new Set(['open','select','fill','back','invalid','dwell','retry','attempt','complete','help','cancel','leave'])
export function publicBehavior(value:unknown):Behavior|undefined{
 if(!isRecord(value)||Object.keys(value).length!==3)return
 const {activity,facet,kind}=value
 if(typeof activity!=='string'||!Object.hasOwn(activities,activity)||typeof facet!=='string'||!Object.hasOwn(facets,facet)||
   typeof kind!=='string'||!personalSignals.has(kind))return
 return {activity,facet,kind} as Behavior
}
/** In-memory only. A suspended host cannot receive a delayed batch from an
 * older document or from before a consent change. */
export class PendingBehaviors{
 private expiry=0
 private items:Behavior[]=[]
 private timer?:ReturnType<typeof setTimeout>
 clear(){
  clearTimeout(this.timer)
  this.items=[]
  this.expiry=0
 }
 add(item:Behavior,now=Date.now()){
  if(now>=this.expiry){
   this.clear()
   this.expiry=now+10000
   this.timer=setTimeout(()=>this.clear(),10000)
  }
  if(this.items.length<12)this.items.push(item)
 }
 take(now=Date.now()){
  const items=now<this.expiry&&now>=this.expiry-10000?this.items:[]
  this.clear()
  return items
 }
}
export async function siteGrant(origin:string){
 const key=rememberedKey(origin)
 const [granted,choice]=await Promise.all([browser.permissions.contains({origins:[pattern(origin)]}),browser.storage.local.get([key,activityKey(origin)])])
 return {allowed:granted&&choice[key]!=='off',remember:granted&&choice[key]==='on',memory:granted&&memoryGranted(choice,origin)}
}
export const delay=(n:number)=>new Promise<void>(resolve=>setTimeout(resolve,n))
async function bounded<T>(request:Promise<T>,ms:number):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined
 const timeout=new Promise<never>((_,reject)=>{
   timer=setTimeout(()=>reject(Error('当前页面未及时响应，未重复操作。请先查看网页。')),ms)
 })
 try{return await Promise.race([request,timeout])}
 finally{clearTimeout(timer)}
}
export async function pageMessage(t:Frame,data:PageCall):Promise<PageAnswer>{
 if(!t.doc)throw Error('网页正在加载，请稍等。')
 const op=data.task==='do'?data.request.op:undefined
 const timeout=op==='study'||op==='meterRun'?27500:op==='meter'?11000:6200
 const answer=await bounded(browser.tabs.sendMessage(t.id,data,{frameId:0,documentId:t.doc}),timeout)
 if(!answer?.ok)throw Error(answer?.error||'无法连接当前页面。')
 return answer
}
async function inject(t:Frame,origin:string){
 const before=await browser.tabs.get(t.id)
 if(!before.url||webURL(before.url).origin!==origin)throw Error('页面已离开当前网站，已停止。')
 if(t.doc){
  const answer=await pageMessage(t,{task:'status'}).catch(()=>undefined)
  if(answer?.url&&webURL(answer.url).origin===origin)return answer
 }
 const result=await bounded(browser.scripting.executeScript({target:{tabId:t.id},files:['content.js'],injectImmediately:true}),5200)
 const id=result.find(item=>item.frameId===0)?.documentId
 if(!id)throw Error('浏览器未允许在该页使用助手。')
 t.doc=id
 const next=await pageMessage(t,{task:'status'})
 if(!next.url||webURL(next.url).origin!==origin)throw Error('原网站已切换，已停止。')
 return next
}

type Ensure=()=>void
export async function stable(t:Frame,origin:string,ensure:Ensure){
 const began=Date.now()
 while(Date.now()-began<25_000){
  ensure()
  const tab=await browser.tabs.get(t.id)
  if(!tab.pendingUrl&&tab.url&&tab.url!=='about:blank'){
   if(webURL(tab.url).origin!==origin)throw Error('页面已切换到另一个网站，已停止。')
   if(tab.status==='complete'||t.doc||Date.now()-began>=550){
    const first=await inject(t,origin)
    ensure()
    if(first.ready&&t.doc){
     if(tab.status==='complete'){t.ready=t.doc;return}
     // Third-party assets can keep the tab loading well after the DOM is interactive.
     const doc=t.doc
     await delay(145)
     ensure()
     const later=await browser.tabs.get(t.id)
     if(t.doc===doc&&!later.pendingUrl&&later.url===tab.url){
      const again=await pageMessage(t,{task:'status'})
      ensure()
      if(again.ready&&again.url===first.url&&t.doc===doc){t.ready=doc;return}
     }
    }
   }
  }
  if(tab.status==='complete'&&!tab.url&&!tab.pendingUrl&&Date.now()-began>600)
    throw Error('页面没有相应权限，或已跳转到其他网站。')
  await delay(110)
 }
 throw Error('等待原站超时。请核对结果，不要重复操作。')
}
export type Hooks={
 state:()=>UiState|undefined
 attached:()=>Promise<void>
 ambiguous?:(file:{id:number;format:'zip'|'csv';bytes:number},doc:string)=>void
}
let captureQueue:Promise<unknown>=Promise.resolve()
let lastCapture=0
async function viewport(frame:Frame,origin:string,ensure:Ensure){
 const prev=captureQueue
 const next=prev.catch(()=>{}).then(async()=>{
   await delay(Math.max(0,600-(Date.now()-lastCapture)))
   const doc=frame.doc
   const active=async()=>{
    ensure()
    const tab=await browser.tabs.get(frame.id)
    if(!tab.active||!tab.url||webURL(tab.url).origin!==origin||frame.doc!==doc)
     throw Error('请将需要观察的标签页保持在前台。')
    return tab
   }
   const first=await active()
   try{
    const before=await pageMessage(frame,{task:'screenshot',hidden:true})
    await delay(85)
    await active()
    lastCapture=Date.now()
    const data=await browser.tabs.captureVisibleTab(first.windowId,{format:'png'}).catch((reason:unknown)=>{
     const problem=reason instanceof Error?reason.message:''
     if(/MAX_CAPTURE|quota|frequent|频繁/i.test(problem))throw Error('画面读取过于频繁。请稍等片刻再试。')
     if(/activeTab|all_urls|permission|权限/i.test(problem))
      throw Error('浏览器尚未允许本页截图。请等网页加载，切到前台后点击工具栏 Relay 图标再试。')
     throw Error('暂时读不到画面。请等待页面稳定并将浏览器置于前台，再尝试视觉理解。')
    })
    await active()
    const after=await pageMessage(frame,{task:'screenshot',hidden:true})
    ensure()
    return await sanitizeCapture(data,before,after)
   }finally{
    await pageMessage(frame,{task:'screenshot',hidden:false}).catch(()=>{})
   }
 })
 captureQueue=next.then(()=>undefined,()=>undefined)
 return next
}

/** Per-connection handles, no tab numbers accepted from the model or native process. */
export class Targets {
 readonly primary:Frame
 readonly workers=new Map<string,Frame>()
 readonly pending=new Set<string>()
 private observations=new WeakMap<Frame,{doc:string;revision:string;url:string}>()
 private epoch=0
 private closed=false
 private opening=0
 private download?:AbortController
 constructor(readonly origin:string,id:number,private readonly hooks:Hooks){this.primary={id}}
 lookup(id:number){
  for(const [handle,f] of this.workers)if(f.id===id)return handle
 }
 private async retire(t:Frame){
  const tab=await browser.tabs.get(t.id).catch(()=>undefined)
  if(tab&&(!tab.active||t.rendered)&&!t.altered)await browser.tabs.remove(t.id).catch(()=>{})
 }
 cancel(closing=false){
  this.epoch++
  this.download?.abort()
  if(closing)this.closed=true
  for(const worker of this.workers.values())void this.retire(worker)
  this.workers.clear()
  void pageMessage(this.primary,{task:closing?'destroy':'cancel'}).catch(()=>{})
 }
 navigation(id:number){
  const t=id===this.primary.id?this.primary:this.workers.get(this.lookup(id)??'')
  if(t){t.doc=undefined;t.ready=undefined}
 }
 adopted(id:number){
  const key=this.lookup(id)
  if(key){
   const t=this.workers.get(key)
   if(t)t.altered=true
   this.workers.delete(key)
  }
 }
 private async open(raw:string,ensure:Ensure){
  if(this.workers.size+this.opening>=6)throw Error('正在学习的标签页已达上限。')
  const url=permitURL(raw,this.origin)
  this.opening++
  let frame:Frame|undefined
  const handle=nonce()
  try{
   const current=await browser.tabs.get(this.primary.id)
   if(!current.url||webURL(current.url).origin!==this.origin)throw Error('原页面已离开当前网站。')
   if(privateRoute(current.url))throw Error('当前页面可能包含敏感信息，请在公开页学习。')
   if(!(await siteGrant(this.origin)).allowed)throw Error('请先允许在本站学习。')
   ensure()
   // Only the shared, headless development browser uses this adapter.
   // Match the isolated desktop host for every practice step, including
   // dynamic secondary forms. Inactive tabs can suspend animation frames.
   const render=this.hooks.state()?.activitySandbox===true
   const tab=render?(await browser.windows.create({focused:false,type:'normal',url:'about:blank',width:1410,height:930})).tabs?.[0]:
    await browser.tabs.create({active:false,windowId:current.windowId,url:'about:blank'})
   if(tab?.id==null)throw Error('未能打开独立练习标签页。')
   frame={id:tab.id,...(render?{rendered:true as const}:{})}
   this.workers.set(handle,frame)
   const guard=()=>{
    ensure()
    if(this.workers.get(handle)!==frame)throw Error('独立标签已由用户接手或关闭。')
   }
   guard()
   await browser.tabs.update(frame.id,{url})
   await stable(frame,this.origin,guard)
   return {tab:handle}
  }catch(e){
   this.workers.delete(handle)
   if(frame)await this.retire(frame)
   throw e
  }finally{this.opening--}
 }
 async execute(req:BrowserRequest):Promise<BrowserResult>{
  const epoch=this.epoch
  const ensure=()=>{
   if(this.closed||this.epoch!==epoch)throw Error('本次操作已停止。')
  }
  ensure()
  const advance='advance' in req
  if(advance&&!practiceAdvance(req))throw Error('只有独立练习页可以向下查看。')
  if(req.op==='open')return this.open(req.url,ensure)
  const primary=req.tab==='current'
  const frame=primary?this.primary:this.workers.get(req.tab)
  if(!frame)throw Error('独立标签页已关闭。')
  if(advance&&(primary||frame.id===this.primary.id||!frame.rendered||frame.altered||frame.attached))
   throw Error('只有独立练习页可以向下查看。')
  const observed=this.observations.get(frame)
  if(req.op==='study'&&(!studyStep(req)||primary||frame.id===this.primary.id||frame.rendered!==true||
    frame.altered||frame.attached||!frame.doc||observed?.doc!==frame.doc||observed.revision!==req.revision))
   throw Error('此操作仅限刚刚观察的独立练习页面。')
  if(req.op==='close'){
   if(primary)throw Error('不能关闭用户原来的标签页。')
   this.workers.delete(req.tab)
   await this.retire(frame)
   return {tab:req.tab}
  }
  const guard=()=>{
   ensure()
   if(!primary&&this.workers.get(req.tab)!==frame)throw Error('练习页已被接管，请停止当前分支。')
  }
  if(this.pending.has(req.tab))throw Error('此页面仍在操作，请不要重复执行。')
  this.observations.delete(frame)
  this.pending.add(req.tab)
  try{
   if(!primary&&!(await siteGrant(this.origin)).allowed)throw Error('本站权限已撤销。')
   await stable(frame,this.origin,guard)
   if(primary)await this.hooks.attached()
   const tab=await browser.tabs.get(frame.id)
   if(!tab.url||webURL(tab.url).origin!==this.origin)throw Error('此操作仅限于当前站点。')
   if(advance&&(tab.pendingUrl||tab.discarded||frame.altered||frame.attached||frame.ready!==frame.doc))
    throw Error('练习页面已变化，请重新观察。')
   if((advance||req.op!=='observe'&&req.op!=='clear')&&privateRoute(tab.url))throw Error('当前页面可能包含敏感信息，已暂停操作。')
   if(!primary&&tab.active!==!!frame.rendered||primary&&!tab.active&&['act','go','point'].includes(req.op))
    throw Error('标签页已切换，操作暂停。')
   guard()
   if(req.op==='study'){
    const check=(current:typeof tab,completed=false)=>{
     guard()
     if(!observed||!current.active||current.pendingUrl||current.discarded||
        (completed&&req.step==='meter'?(!current.url||!meterArrival(observed.url,current.url)):current.url!==observed.url)||
        frame.doc!==observed.doc||frame.ready!==observed.doc||frame.altered||frame.attached||!frame.rendered)
      throw Error('练习页面已变化，请重新观察。')
    }
    check(tab)
    const {meter}=await pageMessage(frame,{task:'do',request:req})
    check(await browser.tabs.get(frame.id),true)
    if(req.step!=='meter')return {tab:req.tab}
    if(!meter||!validMeterReceipt(meter.quote,meter.receipt)||meter.quote.hours!==req.hours)
     throw Error('未能核对练习计价结果。')
    return {tab:req.tab,meter:{quote:meter.quote,receipt:meter.receipt}}
   }
   if(req.op==='meter'||req.op==='meterRun'){
    const state=this.hooks.state()
    if(!primary||!tab.active||tab.pendingUrl||state?.phase!=='running'||!state.canLearn||!state.settings.remote||
       !publicMeterRoute(tab.url)||!frame.doc||frame.attached!==frame.doc)
     throw Error('只能在已授权的当前公开价格计算器中核对。')
    const doc=frame.doc
    const response=await pageMessage(frame,{task:'do',request:req})
    const after=await browser.tabs.get(frame.id)
    guard()
    if(!after.active||after.pendingUrl||!after.url||doc!==frame.doc||!response.meter||
       (req.op==='meterRun'?!meterArrival(tab.url,after.url):after.url!==tab.url))
     throw Error('价格计算器已变化，未能核对。')
    return {tab:req.tab,meter:response.meter}
   }
   if(req.op==='downloadReport'){
    const state=this.hooks.state()
    if(!primary||!tab.active||tab.pendingUrl||state?.phase!=='running'||!state.settings.remote||
       !state.skills.some(s=>s.id===state.selected&&s.workflow==='report'&&s.canExport&&s.fields[0]?.choices?.includes(req.period)))
     throw Error('本次导出必须在已确认的当前报表页进行。')
    const controller=new AbortController(),doc=frame.doc
    this.download=controller
    try{
     const download=await verifiedDownload(this.origin,req.period,async()=>{
      guard()
      await pageMessage(frame,{task:'do',request:req})
      guard()
     },controller.signal,tab.url,file=>{
      guard()
      if(doc&&frame.doc===doc&&frame.attached===doc&&this.download===controller&&!controller.signal.aborted)
       this.hooks.ambiguous?.(file,doc)
     })
     guard()
     return {tab:req.tab,download}
    }finally{if(this.download===controller)this.download=undefined}
   }
   if(req.op==='capture'){
    const s=this.hooks.state()
    if(!primary||!s?.settings.vision||!s.settings.remote)throw Error('需先在当前页启用视觉观察。')
    const image=await viewport(frame,this.origin,guard)
    guard()
    return {tab:req.tab,image}
   }
   if(req.op==='go'){
    await browser.tabs.update(frame.id,{url:permitURL(req.url,this.origin)})
   }else{
    const response=await pageMessage(frame,{task:'do',request:req})
    guard()
    if(req.op==='observe'){
     if(!response.page||webURL(response.page.url).origin!==this.origin)throw Error('未能确认页面当前内容。')
     if(!primary&&frame.rendered&&frame.doc&&!response.page.sensitive&&response.page.revision)
     this.observations.set(frame,{doc:frame.doc,revision:response.page.revision,url:tab.url})
    return {tab:req.tab,page:response.page}
    }
   }
   if(req.op==='act'||req.op==='go'){
    await delay(req.op==='go'||req.step.kind==='click'||req.step.kind==='enter'?300:115)
    await stable(frame,this.origin,guard)
    if(primary)await this.hooks.attached()
   }
   guard()
   return {tab:req.tab}
  }finally{this.pending.delete(req.tab)}
 }
}
