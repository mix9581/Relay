import {filterTarget} from './filter-groups.js'
import {formInfo} from './numeric-form.js'
import {optionEntries} from './options.js'
import {harmful,hasSecret,protectedName,sensitiveField} from './policy.js'

type Choice=HTMLInputElement|HTMLSelectElement
const unavailable='[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[contenteditable]:not([contenteditable=false])'
const personal=/个人|账户|账号|隐私|收货|通讯录|联系人|订阅|会员|性别|出生|证件|客户|我的|同意|\b(?:account|personal|profile|private|contact|customer|recipient|gender|consent|billing|shipping|newsletter|subscription)\b/i
function publicName(text:string){
 return text.length<=160&&!hasSecret(text)&&!sensitiveField(text)&&!personal.test(text)&&!harmful(text)
}
function normalize(text:string){
 return text.normalize('NFC').replace(/\s+/g,' ').trim()
}
function visible(el:Element){
 if(!(el instanceof HTMLElement)||el.closest(unavailable))return false
 const rect=el.getBoundingClientRect()
 return rect.width>=2&&rect.height>=2&&rect.right>0&&el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
}
/** Legacy tools often put a bare text node after a radio instead of a label.
 * Only the adjacent rendered text is meaningful, never the raw option value. */
export function adjacentChoice(el:HTMLElement){
 if(!(el instanceof HTMLInputElement)||!['checkbox','radio'].includes(el.type)||!el.form||
    !el.name||protectedName(el.name)||!visible(el))return ''
 const node=el.nextSibling
 if(!node||node.nodeType!==Node.TEXT_NODE)return ''
 const text=normalize(node.nodeValue??'')
 if(!text||text.length>50||!/\p{L}/u.test(text)||!publicName(text)||/\d{4}/u.test(text))return ''
 const range=document.createRange()
 range.selectNodeContents(node)
 const box=range.getBoundingClientRect(),control=el.getBoundingClientRect()
 return box.width>=2&&box.height>=2&&box.bottom>=control.top-3&&box.top<=control.bottom+3?
  text:''
}
function caption(field:Choice){
 const labels=Array.from(field.labels??[])
 const ids=field.getAttribute('aria-labelledby')?.split(/\s+/)??[]
 const nodes=[...labels,...ids.map(id=>document.getElementById(id))].filter((n):n is HTMLElement=>!!n&&visible(n))
 const text=nodes.map(n=>{
  // A wrapping label may contain other fields. Never inspect their text or read their values.
  if(n.matches('textarea,input,select,[role=textbox]')||n.querySelector('textarea,output,[contenteditable],[role=textbox]'))return ''
  if(!n.querySelector('select'))return n.innerText
  return [...n.childNodes].filter(node=>node.nodeType===Node.TEXT_NODE).map(node=>node.textContent).join(' ')
 })
 return normalize([field.getAttribute('aria-label'),...text].join(' '))||normalize(field.title)||adjacentChoice(field)
}

/** A visually replaced select only counts if its adjacent accessible widget renders the same choice.
 * The visible widget is a state witness and receives no new action permissions. */
function displayedSelect(el:HTMLSelectElement):HTMLElement|undefined{
 if(visible(el))return el
 if(!el.matches('[aria-hidden=true]')||el.multiple||el.selectedOptions.length!==1)return
 const sibling=el.nextElementSibling
 if(!sibling||sibling.querySelector('input,textarea,select,[contenteditable]'))return
 const boxes=sibling.matches('[role=combobox]')?[sibling]:[...sibling.querySelectorAll('[role=combobox]')]
 const box=boxes[0]
 if(boxes.length!==1||!(box instanceof HTMLElement)||!visible(box)||box.matches('[aria-expanded=true]'))return
 const display=document.getElementById(box.getAttribute('aria-labelledby')??'')
 if(!display||!box.contains(display)||!display.matches('[role=textbox][aria-readonly=true]')||!visible(display))return
 return normalize(display.innerText)===normalize(el.selectedOptions[0].label)?box:undefined
}

function selection(el:HTMLSelectElement){
 const list=optionEntries(el).filter(({opt,name})=>!opt.matches(unavailable)&&
  !opt.closest('optgroup[hidden],optgroup[aria-hidden=true],optgroup[aria-disabled=true]')&&publicName(name))
 const selected=[]
 for(const choice of el.selectedOptions){
  const index=list.findIndex(item=>item.opt===choice)
  if(index<0)return
  selected.push([index,list[index].name])
 }
 return selected.length?selected:undefined
}

// FNV-1a over a short public descriptor. This checks UI drift, never identity or authorization.
export function fingerprint(parts:unknown[]){
 const text=JSON.stringify(parts)
 let hash=0xcbf29ce484222325n
 for(let i=0;i<text.length;i++)hash=BigInt.asUintN(64,(hash^BigInt(text.charCodeAt(i)))*0x100000001b3n)
 return hash.toString(16).padStart(16,'0')
}

/** Call once per eligible form. Map insertion order follows the published controls in the form. */
export function optionDetails(form:HTMLFormElement):Map<HTMLElement,string>{
 const details=new Map<HTMLElement,string>()
 for(const el of formInfo(form).elements){
  if(!(el instanceof HTMLSelectElement||el instanceof HTMLInputElement&&['checkbox','radio'].includes(el.type))||
     el.form!==form||!Node.prototype.contains.call(form,el)||el.matches(':disabled,[hidden],[aria-disabled=true]')||
     !/^(?:on|off)?$/i.test(el.getAttribute('autocomplete')??'')||
     protectedName(el.name)||protectedName(el.id)||personal.test(el.name+' '+el.id))continue
  const target=el instanceof HTMLSelectElement?displayedSelect(el):visible(el)?el:filterTarget(el)
  if(!target)continue
  const name=caption(el)
  if(!publicName(name))continue
  const state=el instanceof HTMLSelectElement?selection(el):el.indeterminate?'mixed':el.checked
  if(state!==undefined)details.set(target,fingerprint([el.type,name,state]))
 }
 return details
}

/** Only describe displayed presentation options of approved public text tools. */
export function toolFormats(form:HTMLFormElement,details:Map<HTMLElement,string>){
 const formats:string[]=[]
 for(const el of formInfo(form).elements){
  if(!(el instanceof HTMLSelectElement)||el.multiple||el.selectedOptions.length!==1)continue
  const box=displayedSelect(el)
  if(!box||!details.has(box))continue
  let name=caption(el)
  for(const node of [el.previousElementSibling,el.parentElement?.previousElementSibling]){
   if(!name&&node instanceof HTMLElement&&visible(node)&&!node.querySelector('input,textarea,select,button,[contenteditable]'))name=normalize(node.innerText)
  }
  const value=normalize(el.selectedOptions[0].label)
  if(!name||name.length>26||!value||value.length>36||!publicName(name)||!publicName(value))continue
  if(!/(?:格式|大小写|声调|汉字|文字|空格|间隔|行距|分隔|顺序|排序|样式|多音字|拼音|换行|标点|输出|重复|大小|format|case|delimiter|output|display|sort|order|space|separator|tone)/i.test(name))continue
  if(/[\d@{}<>/:\\]/.test(value)||/[{}<>@\\]/.test(name))continue
  formats.push((name.replace(/[:：]\s*$/,'')+' '+value).trim())
 }
 return formats.slice(0,8)
}

/** Keep query detection identical for visible inputs and hidden defaults. */
export function queryInput(el:Element){
 return el instanceof HTMLInputElement&&(el.type==='search'||el.type==='text'&&
  (el.matches('[role=searchbox]')||!!el.closest('[role=search]')||/^q$|search|query|keyword/i.test(el.name)))
}
/** A collapsed filter can remain active. Track structure and booleans only,
 * never read a hidden option value or include form names in observations. */
export function queryState(form:HTMLFormElement,details:Map<HTMLElement,string>){
 const meta=formInfo(form)
 if(meta.method!=='get'||meta.elements.length>160||!Array.from(meta.elements).some(queryInput))return
 const flags:unknown[]=[],collapsed:unknown[]=[]
 let unseen=false
 for(const el of meta.elements){
  if(el instanceof HTMLSelectElement&&!el.matches(':disabled')){
   const box=displayedSelect(el)
   const selected=Array.from(el.selectedOptions,opt=>opt.index)
   if(!box||!details.has(box)){
    // Add a fixed slot after any visible variables. A server can rebuild
    // an earlier user choice as a default even after collapsing a panel.
    collapsed.push([flags.length,el.name,el.id,el.multiple,el.options.length,selected])
    const all=Array.from(el.options)
    const defaults=all.filter(o=>o.defaultSelected).map(o=>o.index)
    if(!el.multiple){
     if(!defaults.length&&el.size<=1){
      const first=all.find(o=>!o.matches(':disabled'))
      if(first)defaults.push(first.index)
     }else if(defaults.length>1)defaults.splice(0,defaults.length-1)
    }
    if(selected.length!==defaults.length||selected.some((v,i)=>v!==defaults[i]))unseen=true
   }
   flags.push(['select',el.name,el.id,selected])
   continue
  }
  if(!(el instanceof HTMLInputElement)||!['radio','checkbox'].includes(el.type)||el.matches(':disabled'))continue
  const exposed=details.has(el)||Array.from(el.labels??[]).some(l=>details.has(l))
  if(!exposed&&(el.checked||el.indeterminate))unseen=true
  flags.push([el.name,el.id,el.checked,el.indeterminate])
 }
 if(collapsed.length)details.set(form,fingerprint(collapsed))
 return {selectionStamp:fingerprint(flags),...(unseen?{unseenChoices:true as const}:{})}
}
