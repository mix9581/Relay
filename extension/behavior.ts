import type {Activity,Behavior} from '../shared/activity.js'
import type {WorkflowSnapshot,WorkflowView} from '../shared/workflow.js'
import {estimateView} from './estimate-form.js'
import {meterField,readMeter} from './meter-dom.js'
import {publicMeterRoute} from './meter-route.js'
import {filterOpener,filterView} from './filter-form.js'
import {hasPersonalData,visible,type CurrentPage} from './observe.js'
import {observeReport} from './report-action.js'
import {localPage} from './local-page.js'
import {clean,hasSecret,privateHeading,publicCatalogueEntry,sensitiveField} from './policy.js'
import {planFacts} from '../shared/plan-facts.js'
import {businessDomain as domain,classifyBehavior,workflowBehavior,unsafeScreen as unsafe} from '../shared/business-taxonomy.js'

// Public receipt phrases are deliberately exact. An optimistic click, a
// generic toast, pending jobs, negative clauses and a different business fail.
const receipts:Partial<Record<Activity,RegExp>>={
 invoice:/^(?:开票成功|发票(?:已开具|开具成功)|invoice issued(?: successfully)?)$/i,
 register:/^(?:报名成功|参赛报名成功|作品提交成功|registration (?:successful|complete))$/i,
 server:/^(?:(?:云服务器|云主机|实例)(?:创建|配置|部署)成功|(?:server|instance) (?:created|configured|deployed)(?: successfully)?)$/i,
 team:/^(?:(?:加入|创建)团队成功|团队创建成功|team (?:created|joined)(?: successfully)?)$/i,
 project:/^(?:项目(?:创建|保存|更新)成功|project (?:created|saved|updated)(?: successfully)?)$/i,
 workspace:/^(?:工作区创建成功|workspace created(?: successfully)?)$/i,
 file:/^(?:文件导出成功|file exported(?: successfully)?)$/i
}
// Resolve an action to a fixed test before arming the observer. No caption
// or field value is retained while waiting for the page to acknowledge it.
export function confirmationFor(activity:Activity,action:string){
 switch(activity){
  case 'invoice':return /开票|开具|issue/i.test(action)?/开票|发票|invoice/i:undefined
  case 'file':return /导出|export/i.test(action)?/导出|export/i:undefined
  case 'register':return /作品/.test(action)?/作品/:/报名|比赛|register/i.test(action)?/报名|registration/i:undefined
  case 'team':return /加入|join/i.test(action)?/加入|joined/i:/创建|新建|create/i.test(action)?/创建|created/i:undefined
  case 'project':case 'server':case 'workspace':
   if(/创建|新建|create/i.test(action))return /创建|created/i
   if(/部署|deploy/i.test(action))return /部署|deployed/i
   if(/配置/.test(action))return /配置|configured/i
   if(/保存|save/i.test(action))return /保存|更新|saved|updated/i
 }
}
export function receipt(activity:Activity,caption:string){
 if(!caption||caption.length>64)return
 const text=caption.trim().replace(/[。.!！]$/,'')
 if(receipts[activity]?.test(text))return 'complete'
 if(/^(?:提交失败|导出失败|保存失败|创建失败|格式错误|请检查输入|必填项未填写|invalid input|submission failed|export failed)$/i.test(text)||
    domain(text)===activity&&/失败$|\bfailed$/i.test(text))return 'invalid'
}

const personal='[data-user],[data-user-id],[data-profile],[data-account],[data-account-id],[data-username],[data-private],[data-personal]'
const ignored=personal+',[data-relay-ui],#relay-desktop-host,[contenteditable],[aria-hidden=true],[hidden],[inert],code,pre'
const restrictedEntry=personal+',form,[form],label,table,[role=table],[role=row],[role=cell],[role=grid],[role=gridcell],dialog,[role=dialog],[aria-modal=true],[aria-disabled=true]'
const control='button,summary,a[href],select,input:not([type=hidden]),[role=button],[role=tab],[role=link],[role=menuitem],[role=radio],[role=checkbox]'
const status='[role=status],[role=alert],[aria-live=polite],[aria-live=assertive]'
function shortText(node:Element|null){
 if(!node||node.closest(ignored)||node.childNodes.length>8)return ''
 let text=''
 for(const part of node.childNodes){
  if(part instanceof Text)text+=part.data
  else if(part instanceof HTMLElement&&part.matches('span,strong,b,em')&&part.childNodes.length===1&&part.firstChild instanceof Text&&!part.closest(ignored))text+=part.firstChild.data
  if(text.length>80)return ''
 }
 return text.normalize('NFKC').trim().replace(/\s+/g,' ')
}
function publicPage(){
 try{
  if(localPage(location.href,false)||unsafe.test(document.title)||
     document.querySelector('input[type=password],input[autocomplete~=one-time-code],[id*=captcha i],[class*=captcha i]'))return false
  // A long configuration table can contain hundreds of native radio pairs.
  // Inspect credential controls and their labels independently of row count.
  const fields=document.querySelectorAll('input:not([type=hidden],[type=radio],[type=checkbox]),select,textarea')
  const headings=document.querySelectorAll('h1,h2,[role=heading],label:not(:has(input[type=radio],input[type=checkbox]))')
  for(const field of fields){
   if(['name','id','placeholder','aria-label','autocomplete'].some(key=>unsafe.test(field.getAttribute(key)??'')))return false
  }
  for(const heading of headings){
   if(visible(heading)&&unsafe.test(shortText(heading)))return false
  }
  return !hasPersonalData()
 }catch{return false}
}
function captionOf(node:HTMLElement){
 if(node instanceof HTMLInputElement||node instanceof HTMLSelectElement){
  if(node.matches('input[type=file],input[type=email],input[type=tel],input[type=url],input[type=search]'))return ''
  const hint=['name','id','placeholder','autocomplete'].map(k=>node.getAttribute(k)).join(' ')
  if(sensitiveField(hint))return ''
  return node.getAttribute('aria-label')||shortText(node.labels?.item(0)??null)||node.getAttribute('placeholder')||''
 }
 return node.getAttribute('aria-label')||shortText(node)
}
function headingOf(node:HTMLElement){
 const scope=node.closest('form,section,dialog,[role=dialog],[role=region]')
 const local=scope?.getAttribute('aria-label')||shortText(scope?.querySelector(':scope > legend,:scope > h1,:scope > h2,:scope > [role=heading]')??null)
 if(local&&(domain(local)||privateHeading(local)||sensitiveField(local)||unsafe.test(local)||hasSecret(local)))return local
 const heading=document.querySelector('main h1,h1,[role=heading][aria-level="1"]')
 return heading&&visible(heading)?shortText(heading):''
}
function notice(activity:Activity,changes?:MutationRecord[],expected?:RegExp){
 const entries=document.querySelectorAll(status)
 if(entries.length>12)return 'ambiguous'
 let result:'complete'|'invalid'|undefined
 for(const node of entries){
  if(!visible(node)||node.closest(ignored)||node.closest(control)||node.childElementCount>0)continue
  const rect=node.getBoundingClientRect()
  if(rect.bottom<=0||rect.top>=innerHeight||rect.right<=0||rect.left>=innerWidth)continue
  if(changes&&!changes.some(m=>node.contains(m.target)||Array.from(m.addedNodes).some(n=>n.contains(node))))continue
  const text=shortText(node)
  const current=receipt(activity,text)
  if(current==='invalid')return current
  if(current&&(!changes||expected?.test(text)))result=current
 }
 return result
}

const filterButton='button[type=button][aria-label][aria-haspopup=dialog][aria-expanded]'
const eventNoun=/赛事|比赛|大赛|黑客松|\b(?:events?|competitions?|contests?|hackathons?)\b/i
function eventScope(){
 const buttons=document.querySelectorAll<HTMLButtonElement>(filterButton)
 return Array.from(buttons).find(button=>visible(button)&&domain(button.getAttribute('aria-label')??'')==='eventSearch')
}
function eventView(){
 const view=filterView()
 if(view&&eventNoun.test(view.snapshot.title))return view
}
function publicEstimate(){
 return document.querySelector('th,[role=columnheader]')?estimateView():undefined
}
function publicReport(){
 return document.querySelector('button[type=button][aria-expanded]')?observeReport():undefined
}
function reportStep(kind:'open'|'select'):Behavior{
 return {activity:'data',facet:'period',kind}
}
// The reader binds each control to a single live, public summary and its
// expanded panel. Never cache a report snapshot, period, metric or caption.
function reportClick(node:HTMLElement):Behavior|undefined{
 if(!(node instanceof HTMLButtonElement||node instanceof HTMLAnchorElement))return
 const view=publicReport()
 if(!view)return
 const {snapshot,targets}=view
 if(targets.get(snapshot.opener)===node||snapshot.menus.some(ref=>targets.get(ref)===node))return reportStep('open')
 if(snapshot.options?.some(option=>targets.get(option.ref)===node))return reportStep('select')
 if(snapshot.exportRef==='rp-export'&&snapshot.exportLabel&&targets.get('rp-export')===node&&
    snapshot.openMenu&&snapshot.menus.includes(snapshot.openMenu)){
  // Browser download receipts are unavailable to a content script.
  return {activity:'report',facet:'review',kind:'attempt'}
 }
}

// A public navigation label may also be a sensitive field or a private
// page heading. The exception applies only to the exact, data-free control.
function publicEntry(node:HTMLElement,caption:string):Behavior|undefined{
 if(!node.matches('a[href],button,[role=link],[role=button],[role=menuitem],[role=tab]')||
    caption.length>48||node.closest(restrictedEntry)||node instanceof HTMLButtonElement&&node.form)return
 const normalize=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
 const label=normalize(caption)
 let activity:Activity
 if(/^(?:开具发票|开发票|开票|开票申请|发票申请|申请开票|申请发票|开票入口|我要开票|立即开票|查看发票|发票管理|发票中心|(?:view|manage) invoices?|request (?:an? )?invoice|invoice management)$/.test(label))activity='invoice'
 else if(/^(?:查询费用|费用查询|查看费用|费用中心|查询账单|查看账单|账单查询|账单中心|billing|view (?:billing|costs|bills?))$/.test(label))activity='billing'
 else if(/^(?:(?:导出|下载)(?:业务|统计|数据)?报表|(?:业务|统计|数据)?报表(?:导出|下载)|(?:export|download) (?:the )?reports?)$/.test(label))activity='report'
 else if(/^(?:(?:查看|打开)?(?:业务|统计|数据)?报表|(?:view|open) reports?)$/.test(label))activity='data'
 else return
 if(hasSecret(document.title)||sensitiveField(document.title)||
    node.querySelector(restrictedEntry+',input,select,textarea,button,a,[role=textbox],[contenteditable]')||
    node.childNodes.length>8)return
 // An aria-label must not hide a customer name or a conflicting action.
 let text=''
 for(const part of node.childNodes){
  if(part instanceof Text)text+=part.data
  else if(part instanceof Element&&part.matches('svg')&&!part.querySelector('text,title,foreignObject'))continue
  else if(part instanceof HTMLElement&&part.matches('span,strong,b,em')&&part.childNodes.length===1&&
          part.firstChild instanceof Text&&!part.closest(ignored))text+=part.firstChild.data
  else return
  if(text.length>80)return
 }
 const title=node.getAttribute('title')
 if(text.trim()&&normalize(text)!==label||title&&normalize(title)!==label)return
 return activity==='data'?reportStep('open'):{activity,facet:'entry',kind:'open'}
}

// Reuse the authorized observation only. No field values, new observation,
// or plan details enter the context-help message.
function publicComparison({page,at,created,units}:CurrentPage){
 const age=Date.now()-created
 if(window!==window.top||document.hidden||document.readyState!=='complete'||!(age>=0&&age<=90_000)||
    at!==location.href||page.url!==at||page.title!==clean(document.title)||!page.revision||
    location.protocol!=='https:'||location.search||location.hash||
    at!==location.origin+'/'&&publicCatalogueEntry(at,location.origin)!==at)return false
 if(units||page.embeddedOutput!==undefined||page.workflowOpener||!page.quoteLines?.length||
    document.querySelector(personal+',iframe,frame,form,[form],input:not([type=hidden]),select,textarea,[contenteditable],[role=textbox],[role=combobox],dialog[open],[aria-modal=true]')||
    page.controls.some(c=>c.embedded||'value' in c||['search','textbox','number','select'].includes(c.role)))return false
 // planFacts binds complete prices to distinct names. A repeated limit or
 // a recurring rate distinguishes plan comparisons from product cards.
 const facts=planFacts(page)
 const prices=facts.filter(f=>f.field==='价格'||f.field==='Price')
 const stated=prices.map(f=>f.value.normalize('NFKC')).filter(v=>/\d|^(?:永久免费|免费|free)$/iu.test(v))
 return stated.length>=2&&prices.length<=10&&facts.length<=65&&
  (facts.length>prices.length||stated.some(v=>/(?:\/|per ) *(?:年|月|季|天|mo|yr|months?|years?|days?)/iu.test(v)))
}

/** Read only a recognized public workspace. Opening the assistant does not
 * constitute a user action on that workspace, or create a history entry. */
export function currentBusiness(snapshot?:CurrentPage):Behavior|undefined{
 try{
  if(!publicPage())return
  if(publicMeterRoute(location.href))return readMeter()?{activity:'quote',facet:'cost',kind:'open'}:undefined
  if(eventScope()){
   const opener=filterOpener()
   const view=eventView()?.snapshot
   if(view?.proof?.length&&!view.pending&&!view.mixedFilters)return workflowBehavior('filter')
   if(opener&&eventNoun.test(opener.getAttribute('aria-label')??'')||view)
    return {kind:'open',activity:'eventSearch',facet:'entry'}
  }
  if(publicReport())return reportStep('open')
  if(publicEstimate())return workflowBehavior('estimate')
  if(snapshot&&publicComparison(snapshot))return workflowBehavior('plan')
 }catch{return}
}

function choice(snapshot:WorkflowSnapshot,ref:string){
 const group=snapshot.groups.find(g=>g.options.some(o=>o.ref===ref))
 const option=group?.options.find(o=>o.ref===ref)
 return group&&option?{group,option}:undefined
}
/** Only compare snapshots provided by the two public DOM readers. A generic
 * "all" reset, a stale quote or a result for another filter does not qualify. */
export function verifiedSelection(before:WorkflowSnapshot,after:WorkflowSnapshot,ref:string){
 const first=choice(before,ref),last=choice(after,ref)
 if(!first||!last||before.kind!==after.kind||before.title!==after.title||
   before.pending||after.pending||!before.proof?.length||!after.proof?.length||
   first.option.selected||!last.option.selected||first.option.label!==last.option.label||
   first.group.label!==last.group.label||first.group.axis!==last.group.axis||
   after.groups.some(g=>g.options.filter(o=>o.selected).length!==1)||
   JSON.stringify(before.proof)===JSON.stringify(after.proof))return false
 if(after.kind==='filter'){
  if(!!before.resultKey!==!!after.resultKey||before.resultKey&&before.resultKey===after.resultKey)return false
  if(!eventNoun.test(after.title)||last.group.axis!=='filter'||/^(?:全部|不限|所有|all\b|any\b)/i.test(last.option.label))return false
  return after.proof.every(row=>{
   const cells=row.split(' · ')
   return cells.length===4&&cells.slice(1,3).includes(last.option.label)
  })
 }
 const specs=after.groups.filter(g=>g.axis==='spec')
 const spec=specs[0]?.options.find(o=>o.selected)?.label
 const compact=(s:string)=>s.normalize('NFKC').replace(/\s+/g,'')
 return specs.length===1&&!!spec&&after.proof.length>=3&&after.proof.at(-1)!==before.proof.at(-1)&&
  compact(after.proof.slice(0,-2).join('')).includes(compact(spec))
}

type Picked={event:Behavior;view?:WorkflowView;ref?:string}
function picked(path:EventTarget[]):Picked|undefined{
 const button=path.find((n):n is HTMLButtonElement=>n instanceof HTMLButtonElement)
 const label=path.find((n):n is HTMLLabelElement=>n instanceof HTMLLabelElement)
 let view:WorkflowView|undefined
 if(label&&label.control instanceof HTMLInputElement&&label.control.type==='radio')view=publicEstimate()
 else if(button&&eventScope()){
  if(button===filterOpener()&&eventNoun.test(button.getAttribute('aria-label')??'')){
   const event=workflowBehavior('filter')
   if(event)return {event}
  }
  view=eventView()
 }
 if(!view)return
 for(const [ref,target] of view.targets){
  if(!path.includes(target.element))continue
  const axis=choice(view.snapshot,ref)?.group.axis
  const event=axis&&workflowBehavior(view.snapshot.kind,axis)
  if(!event)return
  if(target.selected)return {event:{...event,kind:'open'}}
  return {event,view,ref}
 }
}

export class BehaviorCapture {
 private last?:Behavior
 private timer=0
 private deadline=0
 private follow=0
 private activeRadio?:HTMLInputElement
 private observer?:MutationObserver
 private toggle?:EventTarget
 private invalidUntil=0
 private scope?:string
 constructor(private enabled:()=>boolean,private emit:(behavior:Behavior)=>void){}
 sync(scope?:string){
  if(this.scope!==scope||!this.enabled())this.clear()
  this.scope=scope
 }
 private foreground(){return this.enabled()&&!document.hidden&&document.hasFocus()}
 private stop(){
  clearTimeout(this.timer)
  clearTimeout(this.deadline)
  clearTimeout(this.follow)
  this.activeRadio=undefined
  this.observer?.disconnect()
  this.observer=undefined
 }
 suspend(){
  this.stop()
  this.toggle=undefined
  this.invalidUntil=0
 }
 clear(){
  this.suspend()
  this.last=undefined
 }
 leave(kind:'leave'|'back'='leave'){
  const last=this.last
  this.clear()
  if(last&&last.kind!=='back'&&this.enabled()&&publicPage())this.emit({...last,kind})
 }
 private track(event:Behavior,expected?:RegExp){
  this.stop()
  const retry=event.kind==='retry'&&this.last?.activity===event.activity&&
   (this.last.kind==='attempt'||this.last.kind==='invalid')
  this.last=event
  if(event.kind==='cancel'||event.kind==='complete'){this.clear();return}
  this.timer=window.setTimeout(()=>{
   if(this.last!==event)return
   if(!this.foreground()||!publicPage()){this.clear();return}
   this.emit({...event,kind:'dwell'})
  },30000)
  if(event.kind!=='attempt'&&!retry||!receipts[event.activity]||notice(event.activity))return
  // Observe structural changes briefly, never mutation payloads or form
  // attributes. Only a new, visible, business-specific live message counts.
  const watch=new MutationObserver(changes=>{
   if(this.last!==event||this.observer!==watch)return
   if(!this.foreground()){this.clear();return}
   const kind=notice(event.activity,changes,expected)
   if(!kind)return
   if(kind==='ambiguous'||!publicPage()){this.clear();return}
   const next:Behavior={...event,facet:kind==='complete'?'result':event.facet,kind}
   this.track(next)
   this.emit(next)
  })
  watch.observe(document.body,{subtree:true,childList:true,characterData:true})
  this.observer=watch
  this.deadline=window.setTimeout(()=>watch.disconnect(),8000)
 }
 private verify(event:Behavior,before:WorkflowSnapshot,ref:string,element:HTMLElement){
  // Re-read after settling. Keep only the short-lived public snapshot in
  // this closure. Neither the option caption nor proof leaves the document.
  let stable:string|undefined,reads=0
  const check=()=>{
   if(this.last!==event)return
   try{
    if(!this.foreground()||!publicPage()){this.clear();return}
    const view=before.kind==='estimate'?publicEstimate():eventView()
    const target=view?.targets.get(ref)
    const matching=view&&target?.element===element&&target.selected&&verifiedSelection(before,view.snapshot,ref)
    const state=matching?JSON.stringify(view.snapshot):undefined
    if(state&&state===stable){
     this.clear()
     this.emit({...event,kind:'attempt'})
     if(this.foreground())this.emit({...event,facet:'result',kind:'complete'})
     return
    }
    stable=state
    if(++reads<4)this.follow=window.setTimeout(check,reads===1?600:1100)
   }catch{this.clear()}
  }
  this.follow=window.setTimeout(check,450)
 }
 capture(e:Event){
  if(!e.isTrusted||!this.foreground()||!['click','change','invalid'].includes(e.type))return
  try{
   const path=e.composedPath()
   // Native label activation also sends a click and a change to its child.
   // Never start a second attempt from those synthetic follow-on events.
   if(this.activeRadio&&e.target===this.activeRadio)return
   if(e.type==='click'&&(!navigator.userActivation?.isActive||!(e instanceof MouseEvent)||e.defaultPrevented||
      e.button||e.metaKey||e.altKey||e.ctrlKey||e.shiftKey)){this.clear();return}
   const node=path.find((n):n is HTMLElement=>n instanceof HTMLElement&&n.matches(control))
   const workflow=e.type==='click'&&path.some(n=>n instanceof HTMLLabelElement||n instanceof HTMLButtonElement)
   if((!workflow&&!node)||!publicPage()){this.clear();return}
   if(node instanceof HTMLInputElement&&publicMeterRoute(location.href)){
    // Rebind only the changed picker. A manually edited quote has no receipt.
    const field=e.type==='change'&&!e.defaultPrevented&&e.target===node&&path[0]===node&&
     !node.closest(ignored)&&meterField(node)
    if(!field){this.clear();return}
    const event:Behavior={kind:'select',activity:'quote',facet:field==='hours'?'cycle':'disk'}
    this.track(event)
    return event
   }
   if(workflow){
    const selected=picked(path)
    if(selected){
     const {event,view,ref}=selected
     this.track(event)
     const target=ref&&view?.targets.get(ref)
     if(target&&view&&ref){
      if(target.element instanceof HTMLLabelElement&&target.element.control instanceof HTMLInputElement)
       this.activeRadio=target.element.control
      this.verify(event,view.snapshot,ref,target.element)
     }
     return event
    }
   }
   if(!node||!visible(node)||node.closest(ignored)||node.matches(':disabled,[aria-disabled=true]')){this.clear();return}
   if(e.type==='invalid'&&performance.now()>this.invalidUntil)return
   const toggle=node.matches('input[type=radio],input[type=checkbox]')
   if(toggle&&e.type==='change'&&this.toggle!==node)return
   this.toggle=toggle&&e.type==='click'?node:undefined
   const heading=headingOf(node)
   if(hasSecret(heading)||privateHeading(heading)||sensitiveField(heading)||unsafe.test(heading)){this.clear();return}
   if(e.type==='click'){
    const event=!node.closest(restrictedEntry)&&!node.querySelector(restrictedEntry)&&reportClick(node)
    if(event){this.track(event);return event}
   }
   const change=node.matches('select,input[type=radio],input[type=checkbox]')
   const action=e.type==='invalid'?'invalid':e.type==='click'?'click':change?'choose':'edit'
   const caption=captionOf(node)
   if(hasSecret(caption)){this.clear();return}
   const entry=action==='click'&&publicEntry(node,caption)
   if(entry){this.track(entry);return entry}
   if(privateHeading(caption)||sensitiveField(caption)||node.matches('[role=menuitem]:not(a[href],button)')){this.clear();return}
   const next=classifyBehavior(caption,heading,action,this.last)
   // A keyword, editable field or toast cannot establish a private business
   // step or an export. Keep only navigation/help for a known prior step.
   if(next&&(next.activity==='report'||next.activity==='invoice'||next.activity==='billing')&&
      (this.last?.activity!==next.activity||!['help','back','cancel'].includes(next.kind))){this.clear();return}
   if(next&&action==='click'&&node.matches('input:not([type=button],[type=submit]),select'))next.kind='open'
   if(!next){this.clear();return}
   this.invalidUntil=next.kind==='attempt'?performance.now()+750:0
   this.track(next,confirmationFor(next.activity,caption))
   return next
  }catch{this.clear();return}
 }
}
