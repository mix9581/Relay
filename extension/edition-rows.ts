import type {Control} from '../shared/protocol.js'
import {assertPublicText,clean,harmful,permitURL,privateHeading} from './policy.js'
import {inlineOutputNode} from './inline-converter.js'
import {sectionOutputNode} from './section-text.js'

type Result={ref:string;line:string;kind:'outline'|'disclosure'}
type Target={element:HTMLElement;control:Control}
const blocked='header,nav,footer,aside,dialog,form,fieldset,pre,code,output,[role=complementary],[role=menu],[role=search],[role=banner],[role=form],.ad,[data-ad],[role=navigation],[role=dialog],[role=textbox],[role=combobox],[contenteditable],[aria-busy=true],[aria-disabled=true],[inert],[hidden],[aria-hidden=true],[data-relay-ui]'
const interactive='input,textarea,button,select,iframe,object,template,script,style,[role=button],[role=link],[onclick],[onmousedown],[onpointerdown]'
const contents='.toc,#toc,.table-of-contents,[role=doc-toc],.chapters'
const edition=/^(.+?)[\s-]+v?([0-9]{1,4}(?:\.[0-9]{1,4}){0,3})$/iu
const version=/^v?([0-9]{1,4}(?:\.[0-9]{1,4}){1,4})$/iu
const chapter=/^(?:chapter\s+)?[1-9]\d{0,3}[.)、:：．]\s*\p{L}/iu
const manual=/(?:\b(?:documentation|docs|manual|guide|handbook|reference)\b|手册|指南|文档|说明)/iu
const number=/(?:^|\s)v?[0-9]{1,4}(?:\.[0-9]{1,4}){0,3}(?=\s|$|版)/iu

/** Use only visible labels on the page. A later link cannot stand in for an
 * unobserved or unsafe first item, even if the later link has a matching label. */
export function editionRows(controls:ReadonlyMap<string,Target>,visible:(node:Element)=>boolean):Result[]{
 try{permitURL(location.href,location.origin)}catch{return []}
 if(privateHeading(document.title)||!document.querySelector('details[open],'+contents))return []
 const byElement=new Map<HTMLElement,Control|null>()
 for(const [ref,{element,control}] of controls){
  byElement.set(element,byElement.has(element)||control.ref!==ref?null:control)
 }
 const allowed=(node:HTMLElement)=>node.ownerDocument===document&&node.isConnected&&
  !node.closest(blocked)&&visible(node)&&!inlineOutputNode(node)&&!sectionOutputNode(node)
 const label=(node:HTMLElement)=>{
  if(!allowed(node)||node.matches(interactive)||node.querySelector(blocked+','+interactive+',a[href]'))return ''
  if(Array.from(node.querySelectorAll('*')).some(child=>child.textContent?.trim()&&!visible(child)))return ''
  const text=node.innerText.replace(/\s+/gu,' ').trim()
  try{assertPublicText(text,110)}catch{return ''}
  return harmful(text)||privateHeading(text)?'':text
 }
 const target=(node:HTMLElement)=>{
  const c=byElement.get(node)
  if(!c||c.risky||c.disabled||c.submit)return
  const text=label(node)
  if(text&&clean(text)===c.label)return {c,text}
 }
 const first=(list:HTMLElement,container=list)=>{
  if(!allowed(list))return
  const row=Array.from(list.querySelectorAll<HTMLElement>(list.tagName==='DL'?':scope>dt':':scope>li')).find(visible)
  if(!row||!allowed(row))return
  const anchors=Array.from(row.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(visible)
  const a=anchors[0]
  if(anchors.length!==1||Array.from(container.querySelectorAll('a[href]')).find(visible)!==a||
     a.closest('ol,ul,dl')!==list||a.hasAttribute('download')||a.hasAttribute('ping')||
     a.hash||a.search||a.origin!==location.origin||a.pathname===location.pathname)return
  const entry=target(a)
  if(!entry||entry.c.role!=='link')return
  try{if(permitURL(a.href,location.origin)!==entry.c.href)return}catch{return}
  return entry
 }
 for(const h of document.querySelectorAll<HTMLElement>('h1,[role=heading][aria-level="1"]')){
  if(allowed(h)&&(h.querySelector(interactive+', [contenteditable]')||privateHeading(h.innerText)))return []
 }
 const rows:Result[]=[]
 const append=(kind:Result['kind'],ref:string,parts:string[])=>{
  const line=parts.join(' ')
  try{assertPublicText(line,220)}catch{return}
  if(!harmful(line)&&rows.length<12)rows.push({kind,ref,line})
 }
 for(const details of document.querySelectorAll<HTMLDetailsElement>('details[open]')){
  if(rows.length>=12)return rows
  if(!allowed(details)||!details.parentElement||details.parentElement.closest('details'))continue
  const summary=details.querySelector<HTMLElement>(':scope>summary')
  if(!summary||details.firstElementChild!==summary||details.querySelectorAll(':scope>summary').length!==1)continue
  const current=target(summary)
  if(!current||current.c.role!=='button'||!current.c.expandable||!current.c.selected)continue
  const group=edition.exec(current.text)
  if(!group||!/\p{L}/u.test(group[1]))continue
  const peers=Array.from(details.parentElement.querySelectorAll<HTMLElement>(':scope>details>summary')).filter(visible)
   .map(el=>edition.exec(label(el))).filter(m=>m&&m[1]===group[1]).map(m=>m![2])
  if(peers.length<2||new Set(peers).size!==peers.length)continue
  const lists=Array.from(details.querySelectorAll<HTMLElement>(':scope>ul,:scope>ol')).filter(visible)
  if(lists.length!==1)continue
  const item=first(lists[0],details)
  if(!item||!version.exec(item.text)?.[1].startsWith(group[2]+'.'))continue
  append('disclosure',current.c.ref,[current.text,item.text])
 }
 const lists=Array.from(document.querySelectorAll<HTMLElement>('dl,ol,ul')).filter(list=>
  list.closest(contents)&&!list.parentElement?.closest('ol,ul,dl,details')&&allowed(list))
 if(lists.length!==1)return rows
 const list=lists[0],item=first(list,list.parentElement?.closest<HTMLElement>(contents)??list)
 if(!item||!chapter.test(item.text))return rows
 // Some manuals use a table cell for the edition and a heading for the part.
 // Both must belong to the same local document and precede the outline.
 for(let scope=list.parentElement,depth=0;scope&&depth<9;scope=scope.parentElement,depth++){
  const heads=Array.from(scope.querySelectorAll<HTMLElement>('th,h1,h2,h3,[role=heading]')).filter(el=>
   (el.compareDocumentPosition(list)&Node.DOCUMENT_POSITION_FOLLOWING)&&!el.closest('dl,ol,ul,details')&&
   el.closest('article,main,[role=main]')===list.closest('article,main,[role=main]')&&allowed(el))
  const editions=heads.map(label).filter(title=>manual.test(title)&&number.test(title))
  if(editions.length){
   const heading=heads.findLast(el=>!el.matches('th'))
   const part=heading&&label(heading)
   if(editions.length===1&&part)append('outline',item.c.ref,part===editions[0]?[part,item.text]:[editions[0],part,item.text])
   break
  }
  if(scope.matches('main,article,[role=main],body'))break
 }
 return rows
}
