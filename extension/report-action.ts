import {hasPersonalData,visible} from './dom-guard.js'
import {harmful,hasSecret,privateRoute,reportQuery,sensitiveField,summaryRoute} from './policy.js'
import {reportExportLabel,reportPanel,reportView,type ReportView} from './report-view.js'

const changed='报表页面、统计周期或菜单已变化，请重新核对。'
const denied='未获得本次导出授权，或报表不在前台。'
const unsafe='表单、个人信息或敏感页面不能自动操作。'
const fields='input:not([type=hidden]),textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox],[role=combobox]'
const blocked='form,label,[aria-disabled=true],[aria-busy=true],[onchange],[oninput],[onclick],[onmousedown],[onpointerdown],[formaction],[formmethod],[formtarget],[popovertarget],[commandfor],[data-user],[data-account],[data-private]'
const interactive='a,button,input,select,textarea,[role=button],[role=link],[contenteditable]'
const transfer=/支付|购买|付费|订阅|交易|收费|升级|分享|发送|邮件|外发|提交|订单|客户|用户明细|\b(?:share|send|upgrade|premium|purchase|subscribe|email|e-mail|checkout|payment|pay|buy|submit|orders?|recipients?|webhook|customers?)\b/i
const choice=/^rp-choice-[1-9]\d?$/
const menu=/^rp-menu-[1-9]\d?$/
const exportName=/^(?:Export stats|Export statistics|导出统计数据|导出统计)$/i
const compact=(raw:string)=>raw.trim().replace(/\s+/gu,' ')
type Binding={href:string;created:number;state:string;targets:Map<string,HTMLElement>}
const observed=new WeakMap<ReportView,Binding>()

function publicPage(){
 const url=new URL(location.href)
 if(!document.body||window.top!==window||url.protocol!=='https:'||url.port||url.username||url.password||url.hash||
   !(summaryRoute(url.href)||url.pathname==='/')||url.search&&!reportQuery(url.href)||privateRoute(url.href)||
   hasPersonalData()||hasSecret(document.title)||sensitiveField(document.title)||
   document.querySelector('input[type=password],input[autocomplete^="cc-"],input[autocomplete="one-time-code"]'))return false
 // An unrelated form is never a source of evidence. Only inspect its presence.
 for(const el of document.querySelectorAll(fields))if(visible(el))return false
 return true
}
function state(view:ReportView){
 return JSON.stringify([view.snapshot,[...view.targets].map(([ref,el])=>[ref,compact(el.innerText),
  ...['aria-label','title','aria-expanded','aria-controls','role','type','href','target'].map(name=>el.getAttribute(name))])])
}
export function observeReport():ReportView|undefined{
 try{
  if(!publicPage())return
  const view=reportView()
  if(!view||view.snapshot.opener!=='rp-period'||!view.targets.has('rp-period'))return
  observed.set(view,{href:location.href,created:Date.now(),state:state(view),targets:new Map(view.targets)})
  return view
 }catch{return}
}

function validate(view:ReportView,ref:string,el:HTMLElement,allowed:boolean){
 if(!visible(el)||getComputedStyle(el).pointerEvents==='none'||el.closest(blocked)||el.querySelector(blocked+','+interactive)||
    el.parentElement?.closest(interactive)||el.matches(':disabled,[disabled],[download],[ping],[attributionsrc]'))throw Error(changed)
 const name=[el.innerText,el.title,el.getAttribute('aria-label')??''].map(compact).join(' ').normalize('NFKC')
 if(transfer.test(name)||hasSecret(name)||sensitiveField(name))throw Error(unsafe)
 const {snapshot,targets}=view
 if(choice.test(ref)){
  if(!(el instanceof HTMLAnchorElement)||!el.hasAttribute('href')||el.target&&el.target.toLowerCase()!=='_self'||
     document.querySelector('base[target]')||harmful(name))throw Error(changed)
  const url=new URL(el.href),opener=targets.get('rp-period')
  if(url.origin!==location.origin||url.pathname!==location.pathname||!reportQuery(url.href)||privateRoute(url.href)||
     !snapshot.options?.some(o=>o.ref===ref)||!opener||!reportPanel(opener)?.contains(el))throw Error(changed)
  return
 }
 if(!(el instanceof HTMLButtonElement)||el.form||el.hasAttribute('form')||
    el.matches('[href],[target],[role=link],[formenctype],[formnovalidate]'))throw Error(changed)
 // A button with no type reflects "submit" even outside a form. This exception
 // applies only to the independently verified statistics export control.
 const type=el.getAttribute('type')
 const standaloneExport=ref==='rp-export'&&type===null&&(el.type==='submit'||el.type==='button')
 if(!standaloneExport&&(type?.toLowerCase()!=='button'||el.type!=='button'))throw Error(changed)
 if(ref==='rp-export'){
  if(allowed!==true||document.visibilityState!=='visible'||!document.hasFocus())throw Error(denied)
  const label=reportExportLabel(el)
  if(!label||!exportName.test(label)||snapshot.exportRef!==ref||snapshot.exportLabel!==label||
     snapshot.menus.filter(id=>{
      const opener=targets.get(id)
      return menu.test(id)&&opener&&reportPanel(opener)?.contains(el)
     }).length!==1)throw Error(changed)
 }else if(harmful(name)||ref!=='rp-period'&&(!menu.test(ref)||!snapshot.menus.includes(ref))||
          !['true','false'].includes(el.getAttribute('aria-expanded')??''))throw Error(changed)
}

function rebind(binding:Binding,ref:string,allowed:boolean){
 const target=binding.targets.get(ref)
 if(!target||binding.href!==location.href||Date.now()-binding.created>90_000||!publicPage())throw Error(changed)
 const live=reportView()
 if(!live||live.targets.get(ref)!==target||state(live)!==binding.state||
    [...binding.targets].some(([id,node])=>live.targets.get(id)!==node))throw Error(changed)
 validate(live,ref,target,allowed)
 return target
}

export function actReport(view:ReportView,ref:string,exportAllowed:boolean):void{
 const binding=observed.get(view)
 if(!binding||typeof ref!=='string'||ref!=='rp-period'&&ref!=='rp-export'&&!choice.test(ref)&&!menu.test(ref))throw Error(changed)
 if(ref==='rp-export'&&exportAllowed!==true)throw Error(denied)
 if(view.targets.get(ref)!==binding.targets.get(ref)||state(view)!==binding.state)throw Error(changed)
 const el=rebind(binding,ref,exportAllowed)
 const box=el.getBoundingClientRect()
 if(box.top<24||box.bottom>innerHeight-24||box.left<0||box.right>innerWidth)
  el.scrollIntoView({behavior:'instant',block:'center',inline:'nearest'})
 rebind(binding,ref,exportAllowed)
 const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
 const hit=x>=0&&x<innerWidth&&y>=0&&y<innerHeight?document.elementFromPoint(x,y):null
 if(!hit||!el.contains(hit)||hit.closest(interactive)!==el)throw Error('报表目标被遮挡，请核对页面。')
 // A single observation authorizes at most one native action, including failures.
 observed.delete(view)
 let submitted=false
 const prevent=(event:SubmitEvent)=>{submitted=true;event.preventDefault();event.stopImmediatePropagation()}
 window.addEventListener('submit',prevent,{capture:true})
 try{
  el.click()
  if(submitted)throw Error('检测到意外表单提交，操作已停止。')
 }finally{window.removeEventListener('submit',prevent,{capture:true})}
}
