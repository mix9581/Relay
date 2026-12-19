import {deniedNotice,studyStep,verificationNotice} from '../shared/protocol.js'
import type {BrowserRequest,BrowserResult} from '../shared/protocol.js'
import {browser,isRecord,rejectText,type Tab} from './platform.js'
import {affectsOrigin,permitURL,webURL} from './policy.js'
import {siteGrant,stable,Targets,type Frame} from './tabs.js'

/** A single disposable workspace, driven only by its own private extension document. */
const handle='exercise'
const tabs=browser.tabs as typeof browser.tabs & {getCurrent():Promise<Tab|undefined>}
const controller=browser.runtime.getURL('practice.html')
const ended='本次独立练习已停止。'
const invalid='只支持在独立练习页上观察和执行已核对的控件操作。'
type Reply={result?:BrowserResult;error?:string}

function exact(value:Record<string,unknown>,keys:string[]){
 return Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k))
}
function valid(value:unknown):value is BrowserRequest{
 if(!isRecord(value))return false
 if(value.op==='open')return exact(value,['tab','op','url'])&&value.tab==='current'&&typeof value.url==='string'
 if(value.tab!==handle)return false
 if(value.op==='study')return studyStep(value)
 if(value.op==='observe'&&'advance' in value)return value.advance===true&&exact(value,['tab','op','advance'])
 if(value.op==='close'||value.op==='observe')return exact(value,['tab','op'])
 if(value.op!=='act'||value.mode!=='semantic'||!exact(value,['tab','op','mode','step','revision'])||
    typeof value.revision!=='string'||!isRecord(value.step))return false
 const step=value.step
 if(typeof step.ref==='string'&&/^(?:wk-(?:expand|(?:filter|est)-[1-9]\d{0,2})|rp-(?:period|(?:choice|menu)-[1-9]\d?))$/.test(step.ref))
  return step.kind==='click'&&exact(step,['kind','ref'])
 if(typeof step.ref!=='string'||!/^c[1-9]\d{0,3}$/.test(step.ref))return false
 if(step.kind==='fill'||step.kind==='select')return exact(step,['kind','ref','value'])&&typeof step.value==='string'
 if(step.kind==='click'&&isRecord(step.record)){
  return exact(step,['kind','ref','record'])&&exact(step.record,['text','first'])&&
    typeof step.record.text==='string'&&typeof step.record.first==='boolean'
 }
 return (step.kind==='click'||step.kind==='enter')&&exact(step,['kind','ref'])
}

let issued=false,closed=false,pending=false
let targets:Targets|undefined,child:Frame|undefined,revision:string|undefined

function stop(adopted=false){
 closed=true
 revision=undefined
 if(adopted&&child)targets?.adopted(child.id)
 targets?.cancel(true)
}
function ensure(){
 if(closed||location.href!==controller)throw Error(ended)
}
async function open(raw:string,rendered:boolean):Promise<BrowserResult>{
 if(issued)throw Error('一个练习窗口只能打开一个网站。')
 const origin=webURL(raw).origin
 const url=permitURL(raw,origin)
 issued=true
 const current=await tabs.getCurrent()
 if(!current?.active||current.id==null||!(await siteGrant(origin)).allowed)throw Error('当前网站未获准独立练习。')
 ensure()
 const pool=new Targets(origin,current.id,{state:()=>undefined,attached:async()=>{}})
 targets=pool
 // A dedicated headless browser must paint menus and charts. Switching
 // tabs stops the exercise. Regular profiles keep their inactive workers.
 const tab=await tabs.create({active:rendered,windowId:current.windowId,url:'about:blank'})
 if(tab.id==null)throw Error('无法打开独立练习标签页。')
 const frame:Frame={id:tab.id,...(rendered?{rendered:true as const}:{})}
 child=frame
 pool.workers.set(handle,frame)
 tabs.onActivated.addListener(info=>{
  if(info.windowId===current.windowId&&(info.tabId===frame.id)!==rendered)stop(true)
 })
 tabs.onRemoved.addListener(id=>{if(id===frame.id)stop(true)})
 tabs.onUpdated.addListener((id,change,next)=>{
  if(closed||id!==frame.id)return
  if(next.active!==rendered||next.windowId!==current.windowId){stop(true);return}
  if(change.url&&(change.url!=='about:blank'||frame.doc)){
   try{permitURL(change.url,origin)}catch{stop();return}
  }
 })
 browser.permissions.onRemoved.addListener(p=>{if(affectsOrigin(p.origins,origin))stop()})
 if(tab.active!==rendered)stop(true)
 if(closed)pool.cancel(true)
 ensure()
 await tabs.update(frame.id,{url})
 await stable(frame,origin,ensure)
 ensure()
 return {tab:handle}
}
async function relayPractice(req:BrowserRequest,surface?:'isolated-render'):Promise<Reply>{
 if(!valid(req))return {error:invalid}
 if(req.op==='close'&&issued){
  if(!closed){
   closed=true
   revision=undefined
   if(targets?.workers.has(handle))await targets.execute(req).catch(()=>{})
   targets?.cancel(true)
  }
  return {result:{tab:handle}}
 }
 if(closed)return {error:ended}
 if(pending)return {error:'页面正在处理上一步，未重复操作。'}
 if(req.op==='open'&&issued)return {error:'一个练习窗口只能打开一个网站。'}
 if(req.op!=='open'&&!targets)return {error:invalid}
 pending=true
 try{
  ensure()
  if(req.op==='open')return {result:await open(req.url,surface==='isolated-render')}
  if(req.op==='observe'&&req.advance){
   if(!child?.rendered||!revision)return {error:invalid}
   revision=undefined
  }
  if(req.op==='study'&&(surface!=='isolated-render'||!child?.rendered))return {error:invalid}
  if(req.op==='act'||req.op==='study'){
   if(!revision||req.revision!==revision)return {error:'页面已变化，请重新观察。'}
   // Spend this observation before dispatch, including in the event of a timeout.
   revision=undefined
  }
  const result=await targets!.execute(req)
  ensure()
  if(result.page?.sensitive){
   stop()
   return {error:result.page.denied?deniedNotice:result.page.verification?verificationNotice:'此页可能含有个人信息，练习已停止。'}
  }
  if(req.op==='observe')revision=result.page?.revision
  return {result}
 }catch(e){
  if(req.op==='open'||req.op==='observe')stop()
  return {error:rejectText(e)}
 }finally{pending=false}
}

// No URL parameters, DOM bridge, runtime command listener, or web-accessible resource.
if(window===top&&location.href===controller&&browser.runtime.getManifest().host_permissions?.length){
 Object.defineProperty(globalThis,'relayPractice',{value:relayPractice})
 window.addEventListener('pagehide',()=>stop(),{once:true})
}
