// Local actions resolve a live, exact caption on each step. No serialized
// selectors supplied by the page or by a model are evaluated as actions.
import type {ServiceResult} from './manifest.js'
export const stop=(message:string):ServiceResult=>({ok:false,message})
export const done=(message:string):ServiceResult=>({ok:true,message})
export function visible(el:HTMLElement){
 return !el.closest('[hidden],[inert],[aria-hidden=true],[data-relay-ui],script,style,template,noscript')&&
  el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&el.getClientRects().length>0
}
export function one<T>(nodes:T[]):T|undefined{return nodes.length===1?nodes[0]:undefined}
export function fixed(selector:string,name?:string,root:ParentNode=document){
 return [...root.querySelectorAll<HTMLElement>(selector)].filter(el=>visible(el)&&(!name||el.innerText.trim()===name))
}
export function caption(name:string,scope:ParentNode=document){
 if(!document.body||name.includes('"'))return
 const list=document.evaluate('.//*[text()[normalize-space(.)="'+name+'"]]',scope===document?document.body:scope as Element,null,XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,null)
 const matches:HTMLElement[]=[]
 for(let i=0;i<list.snapshotLength;i++){
  const el=list.snapshotItem(i)
  if(el instanceof HTMLElement&&visible(el))matches.push(el)
 }
 return one(matches)
}
export function allowedClick(el:HTMLElement,signal:AbortSignal){
 const reject='input,select,textarea,form,[form],[formaction],a[href],[contenteditable],button[type=submit],[disabled],[aria-disabled=true],[role=link],[onclick],[onmousedown]'
 if(signal.aborted||document.hidden||!visible(el)||el.closest(reject)||el.querySelector(reject)||
  fixed('dialog[open],[aria-modal=true],[role=alertdialog],[role=dialog]').some(d=>!d.contains(el)))return false
 const prevent=(event:Event)=>{event.preventDefault();event.stopImmediatePropagation()}
 document.addEventListener('submit',prevent,true)
 try{el.click()}finally{document.removeEventListener('submit',prevent,true)}
 return true
}
export async function until<T>(signal:AbortSignal,read:()=>T|undefined|false|null,timeout=7000):Promise<T|undefined>{
 const deadline=Date.now()+timeout
 do{
  if(signal.aborted||document.hidden)return
  const found=read()
  if(found)return found
  await new Promise(r=>setTimeout(r,110))
 }while(Date.now()<deadline)
}
export function drawAttention(el:HTMLElement){
 el.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'})
 el.animate([{outline:'3px solid #116eea',outlineOffset:'6px'},{outline:'3px solid transparent',outlineOffset:'8px'}],{duration:2200,iterations:2})
}
