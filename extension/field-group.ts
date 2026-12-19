import {clean,harmful,hasSecret,privateHeading,sensitiveField} from './policy.js'
import {formInfo} from './numeric-form.js'

type Visible=(el:Element)=>el is HTMLElement
const title='legend,h1,h2,h3,h4,h5,h6,[role=heading]'
const labelled='fieldset,section,article,[role=group],[role=radiogroup],[role=search]'
const key=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()
function privateLabel(s:string){
 return hasSecret(s)||sensitiveField(s)||privateHeading(s)||harmful(s)||
  /\b(?:birthdays?|date of birth|dob)\b|生日|出生日期|\[隐去\]/iu.test(s)
}

// Refuse mixed headings: innerText alone can include an invisible caption.
export function visibleTitle(node:Element|null|undefined,visible:Visible){
 if(!node||!visible(node)||node.querySelector('input,select,textarea,button,[contenteditable]'))return
 if(Array.from(node.querySelectorAll('*')).some(el=>el.textContent?.trim()&&!visible(el)))return
 return node.innerText.trim()||undefined
}

/** A branch stops owning a caption once another identically named input
 * shares its container. Never infer ownership from DOM order or geometry. */
function branch(field:HTMLElement,peers:HTMLElement[],form:HTMLFormElement,visible:Visible){
 for(let box=field.parentElement;box&&box!==form;box=box.parentElement){
  if(peers.some(other=>field!==other&&box!.contains(other)))break
  if(box.matches(labelled)&&visible(box)){
   const explicit=box.getAttribute('aria-label')?.trim()
   if(explicit)return privateLabel(explicit)?null:explicit
  }
  const titles=Array.from(box.children).filter(child=>child.matches(title)&&visible(child))
  if(!titles.length)continue
  if(titles.length!==1||!(titles[0].compareDocumentPosition(field)&Node.DOCUMENT_POSITION_FOLLOWING))return ''
  const text=visibleTitle(titles[0],visible)
  if(!text)return ''
  if(privateLabel(text))return null
  const context=box.matches(labelled)?'':form.getAttribute('aria-label')?.trim()
  return context?context+' · '+text:text
 }
 return ''
}

/** Undefined keeps the existing single-field context. A missing or repeated
 * caption leaves the controls ambiguous. A private group excludes its peers. */
export function repeatedGroup(el:HTMLElement,name:string,caption:(item:HTMLElement)=>string|undefined,visible:Visible){
 if(!(el instanceof HTMLInputElement||el instanceof HTMLSelectElement)||!el.form)return
 const form=el.form,items=formInfo(form).elements
 if(items.length>160||!Node.prototype.contains.call(form,el))return
 const peers=Array.from(items).filter((item):item is HTMLElement=>
  (item instanceof HTMLInputElement||item instanceof HTMLSelectElement)&&
  item.tagName===el.tagName&&visible(item)&&key(caption(item)??'')===key(name))
 if(peers.length<2||!peers.includes(el))return
 if(peers.length>12||peers.some(item=>!Node.prototype.contains.call(form,item)))return ''
 const context=form.getAttribute('aria-label')
 if(context&&privateLabel(context))return null
 const titles=peers.map(item=>branch(item,peers,form,visible))
 if(titles.includes(null))return null
 const names=titles.map(text=>clean(text,70))
 if(names.some(text=>!text||privateLabel(text))||new Set(names.map(key)).size!==names.length)return ''
 return names[peers.indexOf(el)]
}
