import type {TrailItem} from '../shared/protocol.js'
import {guardForValues} from '../shared/public-context.js'
import {publicLabel} from '../shared/trail.js'
import {describe,hasPersonalData} from './observe.js'

const dynamic='dialog,[role=dialog],[contenteditable],[role=option],[role=listbox],[role=status],[role=alert],'+
 '[aria-live]:not([aria-live=off]),[data-user],[data-username],[data-account],[data-profile]'
const privateArea=/(?:^|[-_\s])(?:profile|personal|avatar|username|account|user[-_]?(?:menu|name|info|card|profile|avatar)|autocomplete|suggestions?|recent|history|notifications?)(?:$|[-_\s])/i
const greeting=/^(?:欢迎(?:回来|您|你)|你好|您好|hi\b|hello\b|signed in as\b|welcome back\b|welcome[, !])/iu
function dynamicArea(target:HTMLElement){
 if(target.closest(dynamic))return true
 for(let el:HTMLElement|null=target;el;el=el.parentElement){
  if(privateArea.test(el.id+' '+el.className))return true
 }
 return false
}
// Only inspect current edits on meaningful gestures. No input listener,
// clipboard access, persisted values, or keystroke-by-keystroke scans.
function echoed(target:HTMLElement,label:string){
 const fields=document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>(
  'input:not([type]),input[type=text],input[type=search],input[type=number],textarea')
 if(fields.length>160)return true
 const values=Array.from(fields,c=>c.value)
 if(guardForValues(location.href,values)(label))return true
 return target instanceof HTMLAnchorElement&&guardForValues(target.href,[])(label)
}

export function gestureTrace(event:Event):TrailItem|undefined{
 if(!event.isTrusted||!['change','click','invalid'].includes(event.type))return
 try{
  const target=event.composedPath().find((n):n is HTMLElement=>n instanceof HTMLElement&&
    n.matches('a[href],button,summary,input:not([type=hidden]),select,[role=tab],[role=button]'))
  if(!target||dynamicArea(target)||hasPersonalData())return
  const c=describe(target,'trace')?.control
  if(!c||c.risky||c.disabled||c.multiline||c.recordTitle||c.embedded)return
  if(event.type==='click'&&!['link','button','tab'].includes(c.role))return
  const label=publicLabel(c.label)
  if(!label||greeting.test(label)||c.value&&label.includes(c.value)||echoed(target,label))return
  if(event.type==='invalid')return {kind:'invalid',label}
  if(event.type==='click')return {kind:'open',label}
  if(['select','radio','checkbox'].includes(c.role))return {kind:'selected',label}
  if(['textbox','number','search'].includes(c.role)&&c.value)return {kind:'filled',label}
 }catch{return}
}
