import {browser,isRecord} from '../../extension/platform.js'
import {mountServiceDock,type DockState} from '../../ui/ServiceDock.js'
import {unicom} from './index.js'
import {runSiteAction} from '../../extension/site-execution.js'
import {openEnterprise} from '../../ui/open-enterprise.js'
import {parseRequest,actions,isAction,servicePage,isOrderFrame,periodAction,type UnicomRequest,type ServiceResult,type UnicomPage} from './manifest.js'
import {chosenPeriod,needsFreshStatement,readService} from './reader.js'
import {parseContext,supportDraft,type ServiceContext} from './handoff.js'
import {allowedClick,caption,done,drawAttention,fixed,one,stop,until} from './dom.js'
import {clickedBusiness,describeService,loggedOut,type LiveContext,type ServiceStatus} from './profile.js'
import {liveMenu,observeQueries} from './discovery.js'
import {invoiceRows,invoiceSkill,invoiceTab,invoiceType,onForm} from './invoice.js'

async function ask(data:{op:string;[key:string]:unknown}):Promise<ServiceResult>{
 const r=await browser.runtime.sendMessage({...data,event:'siteSkill',siteId:unicom.id})
 return isRecord(r)&&typeof r.ok==='boolean'&&typeof r.message==='string'?{ok:r.ok,message:r.message,forwarded:r.forwarded===true?true:undefined}:
  stop('联通页面暂时无法接续，请在当前页面点工具栏的 Relay 重试。')
}
function takeover(ctrl:AbortController,host?:HTMLElement){
 const abort=(e:Event)=>{if(e.isTrusted&&e.target!==host)ctrl.abort()}
 for(const type of ['pointerdown','keydown','input','change'])document.addEventListener(type,abort,{capture:true,signal:ctrl.signal})
}
function assistant(){
 return one(fixed('iframe[title="通通客服"]').filter(el=>{
  const frame=el as HTMLIFrameElement
  try{const u=new URL(frame.src);return u.origin==='https://cc.10010.com'&&u.pathname==='/cs/myTT/'}catch{return false}
 }))
}
async function support(signal:AbortSignal){
 if(!assistant()){
  // A decorative mascot has no accessible name. Match the observed asset
  // and sidebar, never the position or ordinal of an unknown icon.
  const icon=await until(signal,()=>one(fixed('.side-box .bg_tip img').filter(el=>{
   const img=el as HTMLImageElement
   try{return /\/logo5\.[a-z0-9]+\.png$/i.test(new URL(img.src).pathname)}catch{return false}
  })))
  if(!icon||!allowedClick(icon,signal))return stop('没找到唯一的通通入口。请查看首页右侧的红色吉祥物，或拨打 10010。')
 }
 const frame=await until(signal,assistant)
 if(!frame)return stop('尚未打开通通客服。请在官网右侧查找红色吉祥物。')
 drawAttention(frame)
 return done('通通客服已打开。需要人工时可输入「转人工」，尚未发送消息或排队。')
}

function helpContext(page:UnicomPage,recent?:ServiceContext):ServiceContext{
 if(page==='invoice'&&onForm()){
  if(recent?.action==='fields'||recent?.action==='receiver')return {...recent,stage:'form'}
  return {page,action:'invoice',stage:'form',period:recent?.action==='invoice'?recent.period:undefined}
 }
 if(page==='invoice'&&!recent){
  if(invoiceTab()==='已开发票')return {page,action:'history',stage:'viewing'}
  if(invoiceType()==='实缴发票')return {page,action:'paid',stage:'viewing'}
  if(invoiceType()==='月结发票'||invoiceTab()==='未开发票')return {page,action:'invoices',stage:'viewing'}
 }
 if(page==='statement'){
  const period=chosenPeriod(document)
  if(caption('请选择下载方式'))return {page,action:'download',stage:'picker',period}
  if(recent?.stage==='stopped')return recent
  return {page,action:'bill',stage:'viewing',period}
 }
 if(page==='usage'){
  const selected=one(fixed('.van-tab[aria-selected=true] .van-tab__text')
   .filter(el=>['语音','短信','流量'].includes(el.innerText.trim())))?.innerText.trim()
  if(selected&&recent?.stage!=='stopped')return {page,action:selected==='语音'?'voice':selected==='短信'?'sms':'data',stage:'viewing'}
 }
 if(recent)return recent
 const action=page==='balance'?'balance':page==='tariff'?'plan':page==='orders'?'subscribed':undefined
 return {page,action,stage:'viewing'}
}
function needsNewPage(page:UnicomPage,request:UnicomRequest){
 const {action}=request
 return actions[action].page!==page||
  (page==='invoice'&&onForm()&&action!=='fields'&&action!=='receiver')||
  (page==='statement'&&needsFreshStatement(document))
}
async function localAction(page:UnicomPage,request:UnicomRequest,signal:AbortSignal,context?:ServiceContext):Promise<ServiceResult>{
 const {action,period}=request
 if(document.hidden||signal.aborted||servicePage(location.href)!==page)return stop('已切换页面，请回到原业务重新选择。')
 // The public header is painted before the existing Chrome sign-in is restored.
 if(loggedOut()&&!await until(signal,()=>!loggedOut(),4800))
  return stop('请先在联通官网登录，Relay 不会代填登录凭证。')
 if(document.hidden||signal.aborted||servicePage(location.href)!==page)return stop('已切换页面，请回到原业务重新选择。')
 if(needsNewPage(page,request))
  return ask({op:'launch',request,context})
 if(action==='support')return support(signal)
 if(page==='orders'){
  const ticket=crypto.randomUUID()
  const cancel=()=>void ask({op:'cancel',ticket}).catch(()=>{})
  signal.addEventListener('abort',cancel,{once:true})
  try{return await ask({op:'frame',ticket,request})}
  finally{signal.removeEventListener('abort',cancel)}
 }
 if(page==='invoice')return invoiceSkill(request,signal)
 if(action==='balance'){
  const result=await until(signal,()=>{
   const rows=fixed('.detailImg .top-text')
   const loaded=['上月结转话费','本月存入','本月已消费','剩余话费'].every(name=>{
    const row=one(rows.filter(el=>el.innerText.trim()===name))
    return row?.parentElement&&/\d/.test(row.parentElement.innerText)
   })
   return loaded&&one(fixed('.top-card .title','剩余话费'))
  })
  if(!result)return stop('尚未读到联通话费明细，请在原站检查登录状态。')
  drawAttention(result)
  return done('已找到剩余话费和收支明细，未发起交费。')
 }
 if(action==='data'||action==='voice'||action==='sms'||action==='plan'||action==='bill'||action==='download')
  return readService(action,period,signal)
 return stop('当前页面没有匹配的业务入口。')
}

export function installFrameService(){
 let active:{ticket:string;ctrl:AbortController}|undefined
 browser.runtime.onMessage.addListener((value,sender,reply)=>{
  if(sender.id!==browser.runtime.id||!isOrderFrame(location.href)||!isRecord(value))return
  if(value.task==='skillFrameReady'){reply({ready:true});return}
  if(value.task==='skillFrameStop'){
   if(active&&active.ticket===value.ticket)active.ctrl.abort()
   reply({ok:true});return
  }
  if(value.task!=='skillFrameRun')return
  const action=parseRequest(value.request)?.action
  if(active||typeof value.ticket!=='string'||document.hidden||action!=='subscribed'&&action!=='extras'&&action!=='features'&&action!=='packages'){
   reply(stop('请在已订业务页面重新选择。'));return
  }
  const ctrl=new AbortController()
  active={ticket:value.ticket,ctrl}
  takeover(ctrl)
  const abort=()=>ctrl.abort()
  document.addEventListener('visibilitychange',abort,{once:true})
  void readService(action,undefined,ctrl.signal).then(reply,()=>reply(stop('未读到订购结果。'))).finally(()=>{
   active=undefined;ctrl.abort();document.removeEventListener('visibilitychange',abort)
  })
  return true
 })
}

export function installService(){
 let dock:ReturnType<typeof mountServiceDock>|undefined
 const memory:LiveContext={}
 let state:ServiceStatus={}
 let view:DockState|undefined
 let running:AbortController|undefined
 let openingTab=false
 let discovery:AbortController|undefined
 let timer=0
 let activePage:UnicomPage|undefined
 let recent:ServiceContext|undefined
 const refresh=()=>{
  const page=servicePage(location.href)
  if(!page||page!==activePage){
   running?.abort();dock?.destroy();dock=undefined;return
  }
  view=describeService(page,memory,state)
  dock?.update(view)
 }
 const schedule=()=>{
  clearTimeout(timer)
  timer=window.setTimeout(refresh,180)
 }
 const run=async(request:UnicomRequest,resumed=false,incoming?:ServiceContext)=>{
  if(!activePage||running||!dock)return
  discovery?.abort()
  if(resumed&&(actions[request.action].page!==activePage||onForm())){
   state={notice:'已保留联通当前页面，请核对后选择操作。'};refresh();return
  }
  if(periodAction(request.action))memory.picked=request.period
  const page=activePage
  const context=request.action==='support'?(incoming??helpContext(page,recent)):undefined
  if(context?.period&&page==='home')memory.picked=context.period
  const controller=running=new AbortController()
  openingTab=needsNewPage(page,request)
  takeover(controller,dock.element)
  state={busy:true,notice:'正在核对联通页面…',tone:'wait'}
  refresh()
  try{
   const draft=context&&page==='home'?supportDraft(context):undefined
   const prior=context??helpContext(page,recent)
   const stage=prior.stage==='viewing'||!prior.stage?'open':prior.stage
   const steps=[prior.page,stage]
   if(prior.action)steps.push(prior.action)
   if(context)steps.push('ask')
   if(request.period)steps.push('select')
   const result=await runSiteAction({
    site:unicom,page,params:request,signal:controller.signal,
    help:context?{page:context.page,intent:context.action,prepared:!!draft}:undefined,
    context:{
     context:steps,
     difficulty:stage==='stopped'?'blocked':stage==='form'?'field':stage==='picker'?'unclear':
      context?'needs-help':actions[request.action].action==='ask'?'unclear':undefined
    },
    perform:(params,signal)=>localAction(page,params,signal,context)
   })
   if(running!==controller||controller.signal.aborted)return
   if(!openingTab&&request.action!=='support'){
    const field=request.action==='fields'||request.action==='receiver'
    recent={page,action:request.action,period:field?recent?.period:request.period,stage:field?'form':result.ok?'viewing':'stopped'}
   }
   state={tone:result.ok?'ok':'wait',notice:result.message,draft}
  }catch{
   state={tone:'error',notice:'本次未能核对联通页面，请在原站检查登录或刷新后重试。'}
  }finally{
   if(running===controller){
    if(controller.signal.aborted)state={notice:'已停止，当前页面由你操作。'}
    running=undefined;openingTab=false;refresh()
   }
   controller.abort()
  }
 }
 const action=(id:string)=>{
  if(!view||![...view.actions,...view.more,view.support].some(a=>a?.id===id))return
  const request=parseRequest({action:id,period:view.picker?.value})
  if(request)void run(request)
 }
 function cancel(){
  discovery?.abort()
  running?.abort()
  running=undefined
  recent=undefined
  state={}
 }
 const clicked=(e:Event)=>{
  if(!dock||!e.isTrusted||e.target===dock.element)return
  const intent=clickedBusiness(e)
  if(intent){memory.intent=intent;memory.intentAt=Date.now()}
  if(!running){
   state={}
   if(!onForm()){
    recent=undefined
    // A user may have chosen the month on the site without opening Relay.
    // Only the matched month is retained, never an input or a row value.
    if(activePage==='invoice'&&e.target instanceof HTMLElement){
     const caption=e.target.closest('.message .invoicedate > span')
     const row=caption&&one(invoiceRows().filter(item=>item.el===caption))
     if(row)recent={page:'invoice',action:'invoice',period:row.period,stage:'viewing'}
    }
   }
  }
  schedule()
 }
 document.addEventListener('click',clicked,true)
 window.addEventListener('hashchange',schedule)
 window.addEventListener('pageshow',schedule)
 window.addEventListener('pagehide',cancel)
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if(!openingTab)running?.abort();return}
  schedule()
 })
 document.addEventListener('mouseover',e=>{
  if(!dock||!e.isTrusted||!(e.target instanceof HTMLElement)||!e.target.matches('.wt-header-subClass'))return
  const candidate=clickedBusiness(e)
  if(candidate){
   memory.discovered=liveMenu()
   if(memory.discovered.includes(candidate)){memory.intent=candidate;memory.intentAt=Date.now()}
  }
 },true)
 browser.runtime.onMessage.addListener((value,sender,reply)=>{
  if(sender.id!==browser.runtime.id||!isRecord(value)||value.task!=='siteSkill'||value.siteId!==unicom.id)return
  const page=servicePage(location.href)
  if(!page)return
  activePage=page
  memory.frequent=Array.isArray(value.frequent)?value.frequent.filter(isAction):[]
  const request=parseRequest(value.request)
  const explicit=value.explicit===true
  if(!dock){
   const pos=isRecord(value.position)?value.position:{}
   view=describeService(page,memory,state)
   dock=mountServiceDock(view,{
    enterprise:openEnterprise,run:action,opened:()=>{
     refresh()
     if(page!=='home'||running||memory.discovered?.length||loggedOut())return
     const agent=discovery=new AbortController()
     void observeQueries(agent.signal).then(list=>{
      if(list.length&&!agent.signal.aborted){memory.discovered=list;refresh()}
     }).catch(()=>{})
    },
    hide:()=>{cancel();void ask({op:'hide'}).catch(()=>{})},
    position:(x,y)=>{void ask({op:'position',position:{x,y}}).catch(()=>{})},
    pick:value=>{
     if(view?.picker?.options.some(item=>item.value===value)){
      memory.picked=value
      state={}
      refresh()
     }
    }
   },{open:explicit||!!request,x:typeof pos.x==='number'?pos.x:undefined,y:typeof pos.y==='number'?pos.y:undefined})
  }else if(explicit)dock.toggle()
  if(request&&actions[request.action].page===page){
   dock.show()
   if(document.hidden){state={notice:'请回到业务页后点击所需操作。'};refresh()}
   else void run(request,true,request.action==='support'?parseContext(value.context):undefined)
  }
  reply({ok:true,attached:'siteSkill'})
 })
}
