import {accessDenied} from './access-denied.js'
import {retireSections} from './section-text.js'
import {privateHeading,privateRoute,sensitiveField} from '../shared/policy.js'

export const excluded='[data-relay-ui],#relay-desktop-host,[inert],[hidden],[aria-hidden=true],dialog:not([open]),[contenteditable]:not([contenteditable=false])'
const confidential='input[type=password],input[autocomplete^="cc-"],input[autocomplete="one-time-code"],input[autocomplete="current-password"],input[autocomplete="new-password"]'

export function visible(node:Element):node is HTMLElement {
 if(!(node instanceof HTMLElement)||!node.isConnected||node.closest(excluded))return false
 const rect=node.getBoundingClientRect()
 if(rect.width<2||rect.height<2||rect.right<-1||rect.bottom<-document.documentElement.scrollHeight)return false
 const style=getComputedStyle(node)
 if(style.visibility!=='visible'||style.display==='none'||Number(style.opacity)===0)return false
 if(node.checkVisibility&&!node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return false
 return true
}

export function confidentialField(n:HTMLElement){
 const tokens=['name','id','aria-label','autocomplete','placeholder'].map(k=>n.getAttribute(k)).join(' ')
 return n.matches(confidential)||sensitiveField(tokens)||
  n.matches('input[autocomplete="name"],input[autocomplete^="cc-"],input[autocomplete^="bday"],input[autocomplete^="tel"]')||
  (n instanceof HTMLInputElement&&['file','tel','password','email','url','date','time','datetime-local'].includes(n.type))
}

/** Stop on a visible human-verification gate. Never inspect the internals
 * of a verification iframe or treat the challenge text as a result. */
export function needsPerson(){
 const gate=/verify (?:that )?you(?: are|'re) (?:a )?human|checking (?:if )?you are human|confirm (?:that )?you are (?:a )?human|i(?:'m| am) not a robot|(?:进行|完成|通过|需要|请先)(?:安全|真人|人机|身份)验证|拖动滑块|请验证您是|人机验证|安全验证|请完成拼图|^(?:captcha|security verification|verify human)$/iu
 const targets='h1,h2,[role=heading],[role=alert],[role=dialog],dialog[open],[aria-modal=true],iframe,input[type=range],[role=slider],[class*=captcha i],[id*=captcha i]'
 for(const node of Array.from(document.querySelectorAll(targets)).slice(0,160)){
  if(!visible(node))continue
  if([node.getAttribute('aria-label'),node.title,node.innerText].some(t=>t&&t.length<800&&gate.test(t.trim())))return true
  if(node.matches('iframe,input[type=range],[role=slider]')&&/captcha|recaptcha|hcaptcha|turnstile/i.test(node.title+' '+node.getAttribute('aria-label')))return true
 }
 return false
}
export function hasPersonalData(verification=needsPerson(),denied=!verification&&accessDenied(visible)){
 if(verification||denied){retireSections();return true}
 if(privateRoute(location.href)||privateHeading(document.title))return true
 const main='h1,[role=heading][aria-level="1"],main [role=heading]:not([aria-level])'
 const trail='[aria-label*="面包屑"],[aria-label*="breadcrumb" i],[class*="breadcrumb" i],[id*="breadcrumb" i],[itemtype$="BreadcrumbList"]'
 for(const el of document.querySelectorAll(main+','+trail)){
  if(!visible(el)||el.closest('nav,[role=navigation]')&&!el.matches(trail))continue
  if(privateHeading(el.innerText))return true
  if(el.matches(trail)){
   for(const item of el.querySelectorAll('a,li,span,[aria-current=page]')){
    if(visible(item)&&privateHeading(item.innerText))return true
   }
  }
 }
 if(Array.from(document.querySelectorAll(confidential)).some(el=>{
   const r=el.getBoundingClientRect()
   return r.width>0&&r.height>0&&getComputedStyle(el).visibility==='visible'
 }))return true
 return Array.from(document.querySelectorAll('[role=dialog],form')).slice(0,45).some(f=>
   visible(f)&&f.matches('[role=dialog]')&&!!f.querySelector('input[type=email],input[type=tel]'))
}
