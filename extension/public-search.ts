import {literalScope,readableInk} from './literal.js'
import {clean,harmful,hasSecret,privateHeading,protectedName,sensitiveField} from './policy.js'

export type Visible=(el:Element)=>el is HTMLElement
export type PublicSearch={area:HTMLElement;input:HTMLInputElement;button:HTMLButtonElement}
const keyword=/^(?:(?:请)?(?:输入|键入)?(?:搜索|查询|检索)?(?:关键[词字]|搜索词|检索词|书名)|站内搜索|搜索|检索|(?:please )?(?:enter |type )?(?:keywords?|search(?: (?:keywords?|terms?|query|books|the site))?|book title))[. …]*$/iu
const lookup=/^(?:搜索|站内搜索|查询|检索|查找|search|find|look ?up)$/iu
const fields='input:not([type]),input[type=text],input[type=search]'
const forbidden='form,textarea,select,iframe,object,a,[contenteditable],[role=button],[role=link],[role=option],[role=listbox],'+
 '[role=combobox],[role=checkbox],[role=radio],[role=tab],[role=textbox],[form],[formaction],[formmethod],[formtarget],'+
 '[command],[commandfor],[popovertarget],[aria-labelledby],[aria-controls],[aria-haspopup],[list],[download],[ping]'
const privateArea='aside,footer,nav,dialog,[role=dialog],[role=navigation],[role=menu],[role=alert],[role=complementary],'+
 '[data-user],[data-username],[data-account],[data-profile],[data-ad],[data-sponsored],.ad,.ads,.advertisement,.sponsored,[aria-disabled=true]'
const restricted=/(?:个人|账号|账户|订单|联系人|用户|会员|昵称|地址|隐私|广告|赞助|推广|隐去|\b(?:account|personal|profile|user|customer|order|private|advertisement|sponsored|promoted)\b)/iu
export const publicWords=(s:string)=>!restricted.test(s)&&!hasSecret(s)&&!harmful(s)&&!sensitiveField(s)&&!privateHeading(s)
export function publicTerm(s:string){
 const value=s.normalize('NFKC')
 return !!value.trim()&&s.length<=120&&clean(value,120)===value.trim()&&publicWords(value)&&
  !hasSecret(value.replace(/\s+/g,''))&&!/[<>@\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|https?:\/\//iu.test(value)
}
export function publicArea(el:HTMLElement){
 if(el.closest(privateArea))return false
 for(let node:HTMLElement|null=el;node&&node!==document.body;node=node.parentElement){
  if(!publicWords(node.getAttribute('aria-label')??'')||
     /(?:^|[-_\s])(?:ad|ads|promo|advert|sponsored|account|profile|personal|users?|username|nickname|customer|members?|orders?|messages?|private|history)(?:$|[-_\s])/i.test(node.id+' '+node.className))return false
 }
 return true
}
export function legible(el:HTMLElement,visible:Visible){
 if(!visible(el)||!literalScope()(el))return false
 const style=getComputedStyle(el)
 if(!readableInk(style)||style.pointerEvents==='none'||Number.parseFloat(style.fontSize)<7)return false
 for(let node:HTMLElement|null=el;node&&node!==document.body;node=node.parentElement){
  const s=getComputedStyle(node)
  if(s.clipPath!=='none'||s.clip!=='auto'||s.maskImage!=='none'||s.filter!=='none')return false
 }
 return true
}
export const scripted=(el:Element)=>el.getAttributeNames().some(name=>name.startsWith('on'))||
 el instanceof HTMLElement&&!!(el.onclick||el.onmousedown||el.onpointerdown)

function named(field:HTMLInputElement){
 return [field.placeholder,field.getAttribute('aria-label'),field.title].some(s=>s&&keyword.test(s.trim()))
}
function compact(area:HTMLElement,field:HTMLInputElement,button:HTMLButtonElement,visible:Visible){
 if(!visible(area)||!publicArea(field)||!publicArea(button)||area.closest(forbidden)||area.querySelector(forbidden)||
    !legible(field,visible)||!legible(button,visible)||field.form||button.form||button.type!=='button'||
    field.matches(':disabled,[readonly],[disabled]')||button.matches(':disabled,[disabled]')||
    field.labels?.length||button.labels?.length||!['','off'].includes(field.autocomplete)||
    !['','text','search'].includes(field.inputMode)||field.value&&!publicTerm(field.value))return false
 const captions=[field.placeholder,field.title,field.getAttribute('aria-label')].filter(Boolean)
 const name=button.innerText.trim()
 if(!captions.every(t=>keyword.test(t!.trim()))||!lookup.test(name)||area.innerText.trim()!==name||
   [button.title,button.getAttribute('aria-label')].some(t=>t&&t.trim()!==name))return false
 const nodes=area.querySelectorAll('*')
 if(nodes.length>36||scripted(area))return false
 for(const n of nodes){
  if(scripted(n)||n.matches('[aria-disabled=true],[aria-hidden=true]:not(svg),[tabindex]:not(input,button,[tabindex="-1"])'))return false
  if(n instanceof HTMLElement){
   const words=[n.id,n.getAttribute('name'),n.getAttribute('aria-label'),n.title].join(' ')
   if(protectedName(words)||!publicWords(words))return false
   if(button.contains(n)&&(!visible(n)||n.innerText.trim()&&!legible(n,visible)))return false
  }
 }
 const a=field.getBoundingClientRect(),b=button.getBoundingClientRect()
 const gap=Math.max(b.left-a.right,a.left-b.right)
 const aligned=gap>=-4&&gap<=100&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>=6
 const stacked=b.top>=a.bottom&&b.top-a.bottom<=16&&b.left>=a.left-4&&b.right<=a.right+4
 return (aligned||stacked)&&
  Math.max(a.height,b.height)<=100&&a.width>=36&&b.width>=18&&area.getBoundingClientRect().height<=150
}

/** Only a narrowly paired native button can activate a form-free keyword field.
 * Null denotes a rejected pair. Other controls retain their original semantics. */
export function publicSearch(el:HTMLElement,visible:Visible):PublicSearch|null|undefined{
 const field=el instanceof HTMLInputElement&&el.matches(fields)&&named(el)
 const action=el instanceof HTMLButtonElement&&lookup.test(el.innerText.trim())
 if(!field&&!action||el.closest('form'))return
 let area=el.parentElement
 for(let depth=0;area&&depth<4;depth++,area=area.parentElement){
  if(!area.matches('div,span,search,[role=search]'))return
  const inputs=area.querySelectorAll('input'),buttons=area.querySelectorAll('button')
  if(!inputs.length||!buttons.length)continue
  const input=inputs[0],button=buttons[0]
  if(action&&!Array.from(inputs).some(i=>i.matches(fields)&&visible(i)&&named(i)))return
  if(inputs.length!==1||buttons.length!==1||!input.matches(fields)||!named(input)||
     !compact(area,input,button,visible))return null
  const peers=document.querySelectorAll<HTMLInputElement>(fields)
  if(peers.length>128||Array.from(peers).some(i=>i!==input&&!i.form&&visible(i)&&named(i)))return null
  return {area,input,button}
 }
}
