import type {BrowserStep,Mode,Observation} from '../shared/protocol.js'
import type {WorkflowTarget} from '../shared/workflow.js'
import {estimateView,radioCaption} from './estimate-form.js'
import {filterOpener,filterView} from './filter-form.js'
import {hasPersonalData,visible} from './dom-guard.js'
import {harmful,hasSecret,privateRoute} from './policy.js'

const openerRef='wk-expand'
const changed='此页选项或选中条件已变化，请重新读取。'
const blocked='a,[role=link],[aria-disabled=true],[aria-busy=true],[onclick],[oninput],[onchange],[onmousedown],[onpointerdown],[formaction],[formtarget],[formmethod],[popovertarget],[commandfor]'
type Bound=WorkflowTarget&{radio?:HTMLInputElement;caption?:HTMLButtonElement}
export type WorkflowBindings={targets:Map<string,Bound>;reserved:Set<HTMLElement>;state:string}
export type WorkflowPage={page:Observation;at:string;created:number;choices?:WorkflowBindings}

function extract(){
 const triggers=document.querySelectorAll<HTMLButtonElement>('button[type=button][aria-label][aria-haspopup=dialog][aria-expanded]')
 const hasFilter=triggers.length>0
 const view=(hasFilter?filterView():undefined)??(document.querySelector('th,[role=columnheader]')?estimateView():undefined)
 const opener=!view&&hasFilter&&filterOpener()
 if(!view&&!opener)return
 const targets=new Map<string,Bound>(),reserved=new Set<HTMLElement>()
 let state:string
 if(view){
  state=JSON.stringify(view.snapshot)
  if(view.snapshot.kind==='filter')for(const button of triggers)if(button.getAttribute('aria-label')?.trim()===view.snapshot.title)reserved.add(button)
  for(const [ref,target] of view.targets){
   const el=target.element
   reserved.add(el)
   if(el instanceof HTMLLabelElement){
    const radio=el.control
    if(!(radio instanceof HTMLInputElement)||radio.type!=='radio')return
    reserved.add(radio)
    const caption=el.querySelector('button')??undefined
    if(caption){
     if(!radioCaption(el,radio,caption))return
     reserved.add(caption)
    }
    targets.set(ref,{...target,radio,caption})
   }else targets.set(ref,target)
  }
 }else if(opener){
  const option=opener.getAttribute('aria-label')!
  state=JSON.stringify([option,opener.innerText,opener.getAttribute('aria-controls')])
  reserved.add(opener)
  targets.set(openerRef,{element:opener,option,group:'',selected:false})
 }else return
 return {targets,reserved,state,snapshot:view?.snapshot}
}

/** Keep DOM identities in the content script. Dedicated references have no c-number aliases. */
export function observeWorkflow(page:Observation):WorkflowBindings|undefined{
 if(page.sensitive||page.verification||page.denied||page.protectedText)return
 const found=extract()
 if(!found)return
 if(found.snapshot)page.workflow=found.snapshot
 else page.workflowOpener=openerRef
 return found
}
export function reservedChoice(bindings:WorkflowBindings,el:HTMLElement){
 if(el instanceof HTMLLabelElement&&el.control&&bindings.reserved.has(el.control))return true
 for(let node:HTMLElement|null=el;node;node=node.parentElement)if(bindings.reserved.has(node))return true
 return false
}

function validate(target:Bound){
 const {element:el,radio,caption,selected}=target
 if(selected||!visible(el)||el.closest(blocked)||el.querySelector(blocked)||getComputedStyle(el).pointerEvents==='none')
  throw Error(changed)
 if(radio){
  if(!(el instanceof HTMLLabelElement)||el.control!==radio||!el.contains(radio)||radio.type!=='radio'||
    radio.checked||radio.matches(':disabled,[aria-disabled=true],[form]')||
    radio.form?.matches('[action],[method],[onsubmit],[target]'))throw Error(changed)
  if(caption&&(!visible(caption)||caption.type!=='button'||caption.disabled||!radioCaption(el,radio,caption)||
    getComputedStyle(caption).pointerEvents==='none'))throw Error(changed)
 }else if(!(el instanceof HTMLButtonElement)||el.type!=='button'||el.disabled||el.form||el.closest('form,label'))
  throw Error(changed)
 for(const node of [el,radio])if(node){
  const name=[node.getAttribute('aria-label'),node.title].join(' ')
  if(harmful(name)||hasSecret(name))throw Error(changed)
 }
}
function publicNow(current:WorkflowPage){
 if(!document.body||location.href!==current.at||privateRoute(location.href)||hasPersonalData()||
    document.querySelector('input[type=password],input[autocomplete^="cc-"],input[autocomplete="one-time-code"]'))
  throw Error('请返回已观察的公开页面。')
}

/** Native label activation can send a second click to its radio. Only that exact child
 * may occupy the center of the label in place of its ordinary decorative content. */
export function clickWorkflow(current:WorkflowPage|undefined,revision:string,step:BrowserStep,mode:Mode,
 reveal:(element:HTMLElement)=>void,hit:(element:HTMLElement,point:undefined,radio?:HTMLInputElement)=>unknown){
 if(!current?.choices||!revision||current.page.revision!==revision||current.page.sensitive||current.page.protectedText||
    current.page.denied||current.page.verification||current.page.unstableURL||current.page.settling||Date.now()-current.created>90_000||
    mode!=='semantic'||step.kind!=='click'||Object.keys(step).some(k=>k!=='kind'&&k!=='ref')||
    !/^wk-(?:expand|(?:est|filter)-[1-9]\d{0,2})$/.test(step.ref))throw Error(changed)
 const before=current.choices
 const target=before.targets.get(step.ref)
 if(!target)throw Error(changed)
 publicNow(current)
 validate(target)
 reveal(target.caption??target.element)
 publicNow(current)
 const after=extract(),fresh=after?.targets.get(step.ref)
 if(!after||after.state!==before.state||!fresh||fresh.element!==target.element||fresh.radio!==target.radio||fresh.caption!==target.caption||
    fresh.option!==target.option||fresh.group!==target.group||fresh.selected!==target.selected)throw Error(changed)
 validate(fresh)
 const recipient=fresh.caption??fresh.element
 hit(recipient,undefined,fresh.caption?undefined:fresh.radio)
 let submitted=false
 const stop=(event:SubmitEvent)=>{
  submitted=true
  event.preventDefault()
  event.stopImmediatePropagation()
 }
 window.addEventListener('submit',stop,{capture:true})
 try{
  recipient.click()
  if(submitted)throw Error('检测到表单提交，已停止。请在原网页核对。')
 }finally{window.removeEventListener('submit',stop,{capture:true})}
}
