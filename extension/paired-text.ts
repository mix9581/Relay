import type {Control} from '../shared/protocol.js'
import {assertPublicText,harmful,hasSecret,protectedName} from './policy.js'

type Field=HTMLTextAreaElement
type Pair={root:HTMLElement;fields:Field[];buttons:HTMLButtonElement[];names:string[];formats:string[]}
type Entry=Pair&{source:Field;target:Field;input:string;previous:string;result?:string;armed?:number;release:()=>void}
const memory=new WeakMap<HTMLElement,Entry>()
const lifetime=150_000
const forbidden=/草稿|笔记|备注|留言|发送|评论|反馈|消息|私信|签名|工单|联系|投诉|个人|账户|地址|加密|解密|comment|contact|feedback|draft|tickets?|support|chat|notes?|reply|recipient|profile|publish|private|payment|billing|shipping|personal|encrypt|decrypt|ciphertext/i
const plain=/^(?:native(?: text)?|plain[ -]?text|text|原文|普通文本|文本|中文)$/i
const escaped=/^(?:ascii|unicode(?: escapes?)?|utf[ -]?8|转义文本)$/i
const arrow=/->|<-|→|←|⇒|⇐|⟶|⟵/g
const sample=/^(?:(?:这(?:里)?是)?(?:一(?:个|段|条|份))?(?:示例|例子|样例|示范)(?:文本|文字)?|(?:this is )?(?:(?:a|an) )?(?:example|sample|demo)(?: text)?)$/i
const normalize=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim()
function unsuitable(text:string){
 return hasSecret(text)||protectedName(text)||forbidden.test(text)||harmful(text)
}
function visible(node:HTMLElement){
 const b=node.getBoundingClientRect()
 return b.width>1&&b.height>1&&!node.closest('[hidden],[inert],[aria-hidden=true],[aria-disabled=true],form,[role=form],dialog,[role=dialog],a[href],[contenteditable]')&&
  node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
}
function format(field:Field){
 if(field.labels.length>1)return ''
 const previous=field.previousElementSibling
 const candidate=field.labels[0]??previous
 if(!(candidate instanceof HTMLElement)||!visible(candidate)||candidate.querySelector('input,textarea,select,button,a'))return ''
 const label=normalize(candidate.innerText).replace(/:$/,'').trim()
 if(field.hasAttribute('aria-label')&&field.getAttribute('aria-label')!==label)return ''
 return label
}
function direction(button:HTMLButtonElement,names:string[]){
 const s=normalize(button.innerText),marks=s.match(arrow)
 if(marks?.length!==1)return -1
 const index=/^(?:->|→|⇒|⟶)$/.test(marks[0])?0:1
 return s.replace(arrow,'').trim().toLowerCase()===names[1-index].toLowerCase()?index:-1
}
/** Two visible text formats, two matching arrows in the middle, and no submission target.
 * Each direction has its own scope. There is no editor or generic button fallback. */
function identify(el:HTMLElement):Pair|undefined{
 if(!(el instanceof HTMLTextAreaElement||el instanceof HTMLButtonElement||el instanceof HTMLInputElement&&el.type==='checkbox')||
    el.form||!el.isConnected||el instanceof HTMLButtonElement&&!el.innerText.match(arrow))return
 let root=el.parentElement
 for(let depth=0;root&&depth<5&&root!==document.body;depth++,root=root.parentElement){
  const fields=[...root.querySelectorAll('textarea')]
  if(fields.length<2)continue
  if(fields.length!==2||root.querySelector('form,iframe,[role=form],[role=dialog],[contenteditable],select,input:not([type=checkbox]),[role=textbox],[role=button]')||
     !root.matches('div,section,main,article,fieldset')||!visible(root))return
  const heading=root.closest('article,main,section')?.querySelector('h1,h2,h3,[role=heading]')?.textContent??''
  if(unsuitable([document.title,heading,root.id,root.className,root.getAttribute('aria-label')].join(' ')))return
  const names=fields.map(format)
  if(!(plain.test(names[0])&&escaped.test(names[1])||plain.test(names[1])&&escaped.test(names[0])))return
  const buttons:HTMLButtonElement[]=[]
  for(const button of root.querySelectorAll('button')){
   if(!(fields[0].compareDocumentPosition(button)&Node.DOCUMENT_POSITION_FOLLOWING)||
     !(fields[1].compareDocumentPosition(button)&Node.DOCUMENT_POSITION_PRECEDING))continue
   const i=direction(button,names)
   if(i<0||buttons[i]||button.type==='reset'||button.querySelector('a,input,textarea,select,button'))return
   buttons[i]=button
  }
  if(!buttons[0]||!buttons[1])return
  const choices=[...root.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
  if(choices.length>3)return
  for(const node of [...fields,...buttons,...choices]){
   if(node.form||!visible(node)||node.matches(':disabled,[readonly],[form],[formtarget],[formmethod],[formaction],[command],[commandfor],[popovertarget],[aria-describedby],[aria-labelledby]')||
      !/^(?:on|off)?$/i.test(node.getAttribute('autocomplete')??''))return
   const meta=['name','id','class','title','placeholder','aria-label'].map(k=>node.getAttribute(k)).join(' ')
   if(unsuitable(meta)||node instanceof HTMLButtonElement&&node.hasAttribute('aria-label')&&
       normalize(node.getAttribute('aria-label')!)!==normalize(node.innerText))return
  }
  const formats:string[]=[]
  for(const option of choices){
   const label=option.labels?.[0]
   if(!label||option.labels?.length!==1||!root.contains(label)||!visible(label)||label.querySelector('button,textarea,select,a')||option.indeterminate)return
   const name=normalize(label.innerText)
   if(!name||name.length>55||unsuitable(name))return
   formats.push((option.checked?'☑ ':'☐ ')+name)
  }
  return {root,fields,buttons,names,formats}
 }
}
/** An unchanged default by itself is not evidence. Every clause must be
 * an explicit sample marker, without arbitrary words, identifiers or names. */
function pristine(field:Field){
 const value=field.value
 if(!value)return true
 if(value.length>72||field.defaultValue!==value)return false
 const parts=normalize(value).split(/[,.。!?;、]+/).map(t=>t.trim()).filter(Boolean)
 return parts.length>0&&parts.length<=3&&parts.every(t=>sample.test(t))
}
function validPlain(value:string){
 try{assertPublicText(value,230);return !harmful(value)}
 catch{return false}
}
function decoded(value:string){
 try{
  if(/\\u[0-9a-f]{4}/i.test(value))
   return value.replace(/\\u([0-9a-f]{4})/gi,(_,hex:string)=>String.fromCharCode(parseInt(hex,16)))
  if(/%[0-9a-f]{2}/i.test(value))return decodeURIComponent(value)
  if(/&#(?:x[0-9a-f]+|\d+);/i.test(value))return value.replace(/&#(x[0-9a-f]{1,6}|\d{1,7});/gi,(_,n:string)=>
   String.fromCodePoint(/^x/i.test(n)?parseInt(n.slice(1),16):Number(n)))
 }catch{return}
}
/** Check literal correspondence only. The evidence itself comes from the rendered output field. */
function corresponds(entry:Entry,output:string){
 const writing=plain.test(entry.names[entry.fields.indexOf(entry.source)])
 const [text,representation]=writing?[entry.input,output]:[output,entry.input]
 return validPlain(text)&&validPlain(representation)&&text!==representation&&decoded(representation)===text
}
function matches(a:Pair,b:Pair){
 return a.root===b.root&&a.fields.every((field,i)=>field===b.fields[i]&&a.buttons[i]===b.buttons[i]&&a.names[i]===b.names[i])&&
  JSON.stringify(a.formats)===JSON.stringify(b.formats)
}
function available(pair:Pair){
 const entry=memory.get(pair.root)
 if(!entry)return pair.fields.every(pristine)&&pair.fields.filter(f=>f.value).length<=1
 if(!matches(entry,pair)||entry.input!==entry.source.value){
  entry.release()
  return pair.fields.every(f=>!f.value)
 }
 const current=entry.target.value
 if(entry.result!==undefined)return current===entry.result
 if(current===entry.previous)return true
 if(!entry.armed||entry.armed<Date.now()||!corresponds(entry,current))return false
 entry.result=current
 return true
}
function remember(pair:Pair,source:Field){
 const target=pair.fields.find(field=>field!==source)!
 memory.get(pair.root)?.release()
 if(!source.value)return
 assertPublicText(source.value)
 function changed(e:Event){if(e.isTrusted)release()}
 function release(){
  window.clearTimeout(timer)
  target.removeEventListener('input',changed,true)
  memory.delete(pair.root)
 }
 const timer=window.setTimeout(release,lifetime)
 target.addEventListener('input',changed,true)
 memory.set(pair.root,{...pair,source,target,input:source.value,previous:target.value,release})
}
export function protectedPair(field:Field){
 const pair=identify(field)
 return !!pair&&!available(pair)
}
export function pairedControl(el:HTMLElement,ref:string){
 const pair=identify(el)
 if(!pair)return
 if(el instanceof HTMLInputElement||!available(pair))return null
 const index=el instanceof HTMLTextAreaElement?pair.fields.indexOf(el):pair.buttons.indexOf(el as HTMLButtonElement)
 if(index<0)return
 const area=pair.fields[index]
 const entry=memory.get(pair.root)
 const control:Control={ref,role:el===area?'textbox':'button',label:el===area?pair.names[index]:normalize(el.innerText),
  group:pair.names[index]+' → '+pair.names[1-index],optionState:pair.formats.length?pair.formats:['no options']}
 if(el!==area&&entry?.source===area&&entry.target.value&&corresponds(entry,entry.target.value))control.unchangedPair=true
 if(el===area){
  control.multiline=true
  control.value=entry?.source===el?entry.input:''
  if(pair.formats.length)control.formats=pair.formats
 }
 return {area,control}
}
export function fillPaired(field:Field,text:string,visual:boolean){
 assertPublicText(text)
 const pair=identify(field)
 if(!pair||!available(pair))throw Error('文本区域有变化，未覆盖现有内容。')
 if(escaped.test(pair.names[pair.fields.indexOf(field)])&&!validPlain(decoded(text)??''))
  throw Error('请填写不含个人信息的公开转义文本。')
 if(field.maxLength>=0&&text.length>field.maxLength)throw Error('文字超过页面允许的长度。')
 if(visual)field.setRangeText(text,0,field.value.length,'end')
 else Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')?.set?.call(field,text)
 if(field.value!==text)throw Error('页面没有保留输入的公开文本。')
 remember(pair,field)
}
export function armPaired(el:HTMLButtonElement){
 const pair=identify(el)
 if(!pair)return
 const entry=memory.get(pair.root)
 if(!entry||!available(pair)||pair.buttons[pair.fields.indexOf(entry.source)]!==el)
  throw Error('请先确认输入和转换方向。')
 if(escaped.test(pair.names[pair.fields.indexOf(entry.source)])&&!validPlain(decoded(entry.input)??''))
  throw Error('请填写不含个人信息的公开转义文本。')
 if(entry.target.value&&corresponds(entry,entry.target.value))throw Error('原页面已经显示了这组转换结果，没有再次点击。')
 entry.previous=entry.target.value
 entry.result=undefined
 entry.armed=Date.now()+7500
}
export function pairedResult(field:Field){
 const pair=identify(field)
 if(!pair||!available(pair))return
 const entry=memory.get(pair.root)
 return entry?.target===field?entry.result:undefined
}
export function guidePaired(el:Field|HTMLButtonElement){
 const pair=identify(el)
 if(!pair||!available(pair))return
 const input=el instanceof HTMLTextAreaElement,other=pair.fields.find(f=>f!==el)!
 const prior=other.value
 let ready=false
 const before=(e:Event)=>{
  const current=identify(el)
  ready=!!(e.isTrusted&&input&&current&&matches(pair,current)&&available(pair)&&other.value===prior&&
   (!el.value||memory.has(pair.root)||el.selectionStart===0&&el.selectionEnd===el.value.length))
 }
 const track=(e:Event)=>{
  if(!e.isTrusted)return
  try{
   if(!input)armPaired(el)
   else if(ready&&other.value===prior)remember(pair,el)
  }catch{memory.get(pair.root)?.release()}
  finally{ready=false}
 }
 const event=input?'input':'click'
 if(input)el.addEventListener('beforeinput',before,true)
 el.addEventListener(event,track,true)
 const timer=window.setTimeout(release,lifetime)
 function release(){
  window.clearTimeout(timer)
  el.removeEventListener('beforeinput',before,true)
  el.removeEventListener(event,track,true)
 }
 return release
}
