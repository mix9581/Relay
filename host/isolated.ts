import {randomUUID} from 'node:crypto'
import {mkdtemp,rm} from 'node:fs/promises'
import {rmSync} from 'node:fs'
import {isAbsolute,join} from 'node:path'
import {tmpdir} from 'node:os'
import puppeteer,{type Browser as Chrome,type Page} from 'puppeteer-core'
import {Stop,type Browser,type Experience} from '../core/types.js'
import {permitURL,webURL} from '../shared/policy.js'
import {deniedNotice,practiceAdvance,studyStep,verificationNotice} from '../shared/protocol.js'
import {validMeterReceipt} from '../shared/metered.js'
import type {BrowserRequest,BrowserResult} from '../shared/protocol.js'

type Options={
 dir:string;extension:string;origin:string;audit:Experience['audit']
 executable:string;kind:'chrome'|'ego'
}
type Reply={result?:BrowserResult;error?:string}
type RelayWindow=typeof globalThis&{relayPractice?:(r:BrowserRequest,surface?:'isolated-render')=>Promise<Reply>}
type Exercise={
 handle:string;id:string;start:number;life:AbortController
 folder?:string;browser?:Chrome;loading?:Promise<Page>;page?:Page
 revision?:string;pending:boolean;exit?:()=>void;release?:()=>void;closing?:Promise<void>
}
const cancelled=()=>new Stop('已停止练习。','cancel')
const unavailable=()=>new Stop('独立练习窗口没有完成这一步，未重复操作。','wait')
const outside=()=>new Stop('练习只能在获准的公开网站内进行。','policy')

/** One fresh browser process per branch. The only automation endpoint is
 * the bundled extension's private practice page. No site is a pipe endpoint. */
export class IsolatedPractice {
 private readonly sessions=new Map<string,Exercise>()
 private readonly entry:string
 private closed=false
 constructor(private readonly opts:Options){
  if(!/^[a-p]{32}$/.test(opts.extension)||!isAbsolute(opts.dir)||!isAbsolute(opts.executable)||
     webURL(opts.origin).origin!==opts.origin||!['chrome','ego'].includes(opts.kind))throw outside()
  this.entry='chrome-extension://'+opts.extension+'/practice.html'
 }
 private async launch(s:Exercise){
  const {dir,extension,executable,kind}=this.opts
  const folder=await mkdtemp(join(tmpdir(),'relay-practice-'))
  s.folder=folder
  s.exit=()=>{try{rmSync(folder,{force:true,recursive:true})}catch{}}
  process.once('exit',s.exit)
  if(s.life.signal.aborted)throw cancelled()
  let starting=true
  const chrome=await puppeteer.launch({
   executablePath:executable,userDataDir:folder,pipe:true,headless:true,enableExtensions:true,
   waitForInitialPage:kind==='chrome',defaultViewport:null,timeout:17000,protocolTimeout:36000,
   signal:s.life.signal,handleSIGTERM:false,handleSIGINT:false,handleSIGHUP:false,
   downloadBehavior:{policy:'deny'},networkEnabled:false,issuesEnabled:false,
   targetFilter:target=>starting&&['','about:blank',this.entry].includes(target.url()),
   args:[...(kind==='ego'?['--ego-server-name=relay-'+s.id]:[]),
    '--no-first-run','--no-default-browser-check','--window-size=1410,930','--disk-cache-dir='+join(folder,'Cache')],
   ignoreDefaultArgs:['--disable-popup-blocking','--disable-client-side-phishing-detection']
  })
  s.browser=chrome
  chrome.once('disconnected',()=>{void this.dispose(s,true)})
  if(s.life.signal.aborted)throw cancelled()
  const installed=await chrome.installExtension(join(dir,'workspace'))
  if(installed.id!==extension)throw new Stop('练习扩展版本不匹配，请重新打开 Relay。','policy')
  const page=(await chrome.pages()).find(p=>p.url()==='about:blank')??await chrome.newPage()
  if(page.url()!=='about:blank')throw unavailable()
  await page.goto(this.entry,{waitUntil:'domcontentloaded',timeout:8000})
  await page.bringToFront()
  starting=false
  if(page.url()!==this.entry||s.life.signal.aborted)throw unavailable()
  page.once('close',()=>{void this.dispose(s,true)})
  s.page=page
  return page
 }
 private open(signal?:AbortSignal){
  if(this.sessions.size>=4)throw new Stop('当前已有四个独立练习窗口。','wait')
  const s:Exercise={handle:randomUUID(),id:randomUUID().slice(0,12),start:Date.now(),life:new AbortController(),pending:false}
  this.sessions.set(s.handle,s)
  this.opts.audit('practice.start',{id:s.id,kind:this.opts.kind,elapsedMs:0})
  if(signal){
   const abort=()=>{void this.dispose(s,true)}
   signal.addEventListener('abort',abort,{once:true})
   s.release=()=>signal.removeEventListener('abort',abort)
  }
  s.loading=this.launch(s)
  return s
 }
 private dispose(s:Exercise,force=false){
  if(s.closing)return s.closing
  s.closing=Promise.resolve().then(async()=>{
   s.release?.()
   if(force||!s.page)s.life.abort()
   const kill=setTimeout(()=>s.life.abort(),850)
   try{
    await s.loading?.catch(()=>{})
    if(s.browser?.connected)await s.browser.close().catch(()=>s.life.abort())
   }finally{
    clearTimeout(kill)
    s.life.abort()
   }
   let cleaned=true
   if(s.folder){
    try{await rm(s.folder,{recursive:true,force:true,maxRetries:4,retryDelay:80})}
    catch{cleaned=false}
   }
   if(cleaned&&s.exit)process.off('exit',s.exit)
   this.sessions.delete(s.handle)
   this.opts.audit('practice.close',{id:s.id,kind:this.opts.kind,elapsedMs:Date.now()-s.start,cleaned})
  })
  return s.closing
 }
 private async invoke(s:Exercise,req:BrowserRequest):Promise<BrowserResult>{
  const page=await s.loading
  if(s.life.signal.aborted||s.closing)throw cancelled()
  if(!page||page.url()!==this.entry||page.isClosed())throw unavailable()
  const reply=await page.evaluate(async(expected,r)=>{
   if(location.href!==expected||typeof (globalThis as RelayWindow).relayPractice!=='function')return {}
   return (globalThis as RelayWindow).relayPractice!(r,'isolated-render')
  },this.entry,req) as Reply
  if(reply?.error===deniedNotice)throw new Stop(deniedNotice,'verification')
  if(reply?.error===verificationNotice)throw new Stop(verificationNotice,'verification')
  if(page.url()!==this.entry||reply?.error||reply?.result?.tab!=='exercise')throw unavailable()
  const result:BrowserResult={tab:s.handle}
  if(req.op==='observe'){
   const p=reply.result.page
   if(!p||p.sensitive||!Array.isArray(p.controls)||!Array.isArray(p.outputs))throw outside()
   try{permitURL(p.url,this.opts.origin)}catch{throw outside()}
   result.page=p
   s.revision=p.revision
  }else if(req.op==='study'&&req.step==='meter'){
   const m=reply.result.meter
   if(!m||!validMeterReceipt(m.quote,m.receipt)||m.quote.hours!==req.hours)throw outside()
   result.meter={quote:m.quote,receipt:m.receipt}
  }
  return result
 }
 readonly request:Browser=async(raw,signal)=>{
  if(this.closed||signal?.aborted)throw cancelled()
  if('advance' in raw&&!practiceAdvance(raw))throw outside()
  let req:BrowserRequest,s:Exercise
  if(raw.op==='open'&&raw.tab==='current'){
   let url:string
   try{url=permitURL(raw.url,this.opts.origin)}catch{throw outside()}
   req={op:'open',url,tab:'current'}
   s=this.open(signal)
  }else{
   const known=this.sessions.get(raw.tab)
   if(!known||known.closing||raw.tab==='current')throw unavailable()
   if(known.pending)throw new Stop('练习页面正在处理上一项操作。','wait')
   if(raw.op==='act'&&raw.mode==='semantic'&&!raw.step.point)
    req={op:'act',tab:'exercise',revision:raw.revision,mode:'semantic',step:raw.step}
   else if(raw.op==='study'){
    if(!studyStep(raw)||!known.revision||known.revision!==raw.revision)throw outside()
    req={...raw,tab:'exercise'}
   }
   else if(raw.op==='observe')req={op:'observe',tab:'exercise',...(raw.advance?{advance:true as const}:{})}
   else if(raw.op==='close')req={op:'close',tab:'exercise'}
   else throw outside()
   s=known
  }
  s.revision=undefined
  s.pending=true
  const abort=()=>{void this.dispose(s,true)}
  signal?.addEventListener('abort',abort,{once:true})
  let expired=false
  const timer=setTimeout(()=>{expired=true;abort()},req.op==='open'?35000:req.op==='close'?3200:req.op==='study'?29800:req.op==='act'?32_000:22_000)
  try{
   const result=await this.invoke(s,req)
   if(s.closing||signal?.aborted||expired)throw unavailable()
   if(req.op==='close')await this.dispose(s)
   return result
  }catch(e){
   await this.dispose(s,true)
   if(signal?.aborted||this.closed)throw cancelled()
   if(expired)throw new Stop('独立练习窗口响应超时，未重复操作。','wait')
   throw e instanceof Stop?e:unavailable()
  }finally{
   clearTimeout(timer)
   signal?.removeEventListener('abort',abort)
   s.pending=false
  }
 }
 async close(){
  this.closed=true
  await Promise.all([...this.sessions.values()].map(s=>this.dispose(s,true)))
 }
}
