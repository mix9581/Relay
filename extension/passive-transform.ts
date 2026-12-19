import type {Control} from '../shared/protocol.js'
import {formInfo} from './numeric-form.js'
import {isLoadingText,readOutput,type OutputProof} from './conversion-output.js'
import {assertPublicText,harmful,hasSecret,permitURL,privateHeading,protectedName} from './policy.js'

type Field=HTMLTextAreaElement
type Mode='base64'|'percent'
type Tool={
 form:HTMLFormElement;source:Field;mode:HTMLSelectElement;output:Field
 kind:Mode;heading:string;label:string;direction:string;signature:string
}
type Owned=Tool&OutputProof&{input:string;recent:string[];expires:number;release:()=>void}
type Edit={output:string;prior?:Owned}
const owners=new WeakMap<Field,Owned>()
const lifetime=150_000
const sensitive=/\b(?:drafts?|profile|account|contact|contactus|comments?|message|feedback|support|recipient|chat|personal|identity|signature|billing|shipping|confidential|credentials?|pin|otp|auth|bearer|session|token|cookie|secret|keys?|files?|script|execute|javascript|attachment|bank)\b|私信|工单|账号|账户|反馈|留言|草稿|签名|身份|个人|密钥|秘钥|凭证|附件|文件|脚本|执行/i
const unavailable='[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[contenteditable],[role=dialog],dialog,a[href],[role=button]'
const forbidden='[role],[form],[formaction],[formmethod],[formtarget],[formenctype],[formnovalidate],[dirname],[command],[commandfor],[popovertarget],[aria-labelledby],[aria-describedby],[contenteditable],:disabled'
const normalize=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim()
function unsafe(s:string){
 const text=normalize(s).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ')
 return hasSecret(s)||protectedName(s)||privateHeading(text)||harmful(text)||sensitive.test(text)
}
function ordinary(value:unknown):asserts value is string{
 assertPublicText(value)
 if(unsafe(value)||!/^[\p{L}\p{M}\p{N}\n .,;:!?'’"“”()_\-，。！？、；：（）]+$/u.test(value)||
    !/\p{L}/u.test(value)||/\b(?:function|eval|exec|import|javascript|data|file|vbscript)\s*[:(]|\p{L}\s*\([^)]*\)|[A-Za-z0-9_-]{29,}/iu.test(value))
  throw Error('这里只能转换普通的公开短文字，请勿填写代码或私人内容。')
}
function shown(el:HTMLElement){
 const r=el.getBoundingClientRect()
 return el.isConnected&&r.width>1&&r.height>1&&r.right>0&&!el.closest(unavailable)&&
  el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
}
function caption(field:Field|HTMLSelectElement,form:HTMLFormElement){
 const label=field.labels?.[0]
 if(!label||field.labels?.length!==1||label.control!==field||!form.contains(label)||!shown(label)||
    label.querySelector('textarea,select')||!shown(field)||getComputedStyle(field).pointerEvents==='none')return ''
 const name=normalize(label.innerText).replace(/:\s*$/,'')
 if(field.hasAttribute('aria-label')&&normalize(field.getAttribute('aria-label')!)!==name)return ''
 return name
}
function conversion(heading:string):Mode|undefined{
 if(/^(?:online )?base[- ]?64(?: (?:text )?(?:conversion|converter|encoding|encode(?:\/decode)?|encoder(?:\/decoder)?))?(?:编码|转换)?$/i.test(heading))return 'base64'
 if(/^(?:(?:url|uri(?: component)?|percent)[ -](?:encoding|encoder|encode(?:\/decode)?)|百分号编码|URL编码)$/i.test(heading))return 'percent'
}
function directions(mode:HTMLSelectElement,kind:Mode){
 if(mode.multiple||mode.size>1||mode.selectedIndex!==0||mode.options.length!==2||mode.matches('[readonly],[aria-readonly=true]'))return
 const [a,b]=mode.options
 if(a.value===b.value||[a,b].some(o=>o.parentElement!==mode||o.disabled||o.hidden||o.hasAttribute('aria-label')||
    o.label!==o.text||!/^\d{1,4}$/.test(o.value)&&o.value.toLowerCase()!==o.label.toLowerCase()||unsafe(o.value)||unsafe(o.label)))return
 const forward=normalize(a.label),reverse=normalize(b.label)
 if((/^encode$/i.test(forward)&&/^decode$/i.test(reverse))||
    (forward==='编码'&&reverse==='解码')||
    (kind==='base64'&&/^crypt$/i.test(forward)&&/^decrypt$/i.test(reverse)))return forward
}

/** Only one visible source, a forward format selection and a dedicated
 * read-only result qualify. The form is never a submission target. */
function structure(el:HTMLElement):Tool|undefined{
 if(!(el instanceof HTMLTextAreaElement||el instanceof HTMLSelectElement)||!el.form||!el.isConnected)return
 const form=el.form
 try{
  const {action,method,elements,target}=formInfo(form)
  if(location.protocol!=='https:'||location.search||location.hash||document.forms.length!==1||
     permitURL(action,location.origin)!==location.href||!['get','post'].includes(method)||
     (target||document.querySelector<HTMLBaseElement>('base[target]')?.target||'_self').toLowerCase()!=='_self'||
     !(elements instanceof HTMLFormControlsCollection)||elements.length!==3||!shown(form))return
  const [source,mode,output]=elements
  if(!(source instanceof HTMLTextAreaElement)||!(mode instanceof HTMLSelectElement)||!(output instanceof HTMLTextAreaElement)||
     source.readOnly||source.matches('[aria-readonly=true]')||!output.readOnly||![source,mode,output].includes(el)||
     [source,mode,output].some(c=>c.form!==form||!Node.prototype.contains.call(form,c))||
     Array.from(document.querySelectorAll<HTMLInputElement>('input[type=image]')).some(i=>i.form===form))return
  const heads=[...document.querySelectorAll<HTMLElement>('h1,[role=heading][aria-level="1"]')].filter(shown)
  if(heads.length!==1||unsafe(document.title))return
  const heading=normalize(heads[0].innerText),kind=conversion(heading)
  if(!kind)return
  const nodes=[form,...form.querySelectorAll<HTMLElement>('*')]
  if(nodes.length>48||nodes.some(node=>!node.matches('form,div,p,span,br,label,textarea,select,option')||
    node.matches(forbidden)||node.getAttributeNames().some(key=>/^on/i.test(key))||
    !/^(?:off)?$/i.test(node.getAttribute('autocomplete')??'')||
    unsafe(['name','id','class','title','aria-label','placeholder'].map(k=>node.getAttribute(k)).join(' '))))return
  if(form.querySelectorAll('label').length!==3||unsafe(form.innerText))return
  const label=caption(source,form),direction=directions(mode,kind)
  if(!direction||!/^(?:input(?: data| text)?|source(?: text)?|plain ?text|原文|输入(?:文本|文字)?)$/i.test(label)||
     !/^(?:convert|conversion|mode|direction|format|转换|方向|格式|模式)$/i.test(caption(mode,form))||
     !/^(?:output(?: text| data)?|result|converted text|输出(?:文本|结果)?|转换结果|结果)$/i.test(caption(output,form)))return
  const signature=JSON.stringify([action,method,target,heading,label,direction,mode.value,source.name,mode.name,output.name])
  return {source,mode,output,form,kind,heading,label,direction,signature}
 }catch{return}
}
function same(a:Tool,b:Tool|undefined){
 return !!b&&a.form===b.form&&a.source===b.source&&a.mode===b.mode&&a.output===b.output&&a.signature===b.signature
}
function identify(el:HTMLElement){
 const tool=structure(el)
 const entry=el instanceof HTMLTextAreaElement&&owners.get(el)
 if(entry&&!same(entry,tool))entry.release()
 return tool
}

/** Check an observed representation against its exact source. No forward
 * conversion or inferred text is returned as evidence. */
function original(kind:Mode,body:string){
 try{
  assertPublicText(body,230)
  if(harmful(body)||hasSecret(body))return
  // An unescaped prefix is a valid intermediate echo. readOutput requires
  // fresh output distinct from the source before publishing any evidence.
  if(kind==='percent')return /^(?:[\w.!~*'()-]|%[\da-f]{2})+$/i.test(body)?decodeURIComponent(body):undefined
  if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=)?$/.test(body))return
  const bytes=Uint8Array.from(atob(body),c=>c.charCodeAt(0))
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
 }catch{return}
}
function available(tool:Tool){
 const entry=owners.get(tool.source)
 if(!entry)return !tool.source.value&&!tool.output.value
 const body=tool.output.value
 if(same(entry,tool)&&entry.input===tool.source.value&&entry.expires>Date.now()&&
   (entry.result||entry.armedUntil&&entry.armedUntil>Date.now())){
  const pending=!body||body===entry.previous||isLoadingText(body)
  const text=pending?undefined:original(tool.kind,body)
  if((pending||text===entry.input)&&readOutput(entry,tool.output,entry.input))return true
  // A late reply to a trusted keystroke interrupts the stability check.
  // Never emit it or grant ownership for any unrecognised value.
  if(!entry.result&&text!==undefined&&text!==entry.input&&entry.recent.includes(text)){
   entry.pending=undefined
   entry.waiting=true
   return true
  }
 }
 entry.release()
 return !tool.source.value&&!body
}
function remember(tool:Tool,edit?:Edit){
 const {source,mode,output}=tool
 const prior=edit?.prior
 if(source.value||!prior?.input)ordinary(source.value)
 const recent=prior?[...prior.recent,prior.input].filter(Boolean).slice(-120):[]
 owners.get(source)?.release()
 const expires=Date.now()+lifetime
 const timer=window.setTimeout(release,lifetime)
 const armedUntil=Date.now()+15_000
 const entry:Owned={...tool,input:source.value,recent,previous:edit?.output??output.value,waiting:true,expires,release,armedUntil}
 function edited(e:Event){if(e.isTrusted)release()}
 function stopSubmit(e:Event){
  if(e.target!==tool.form||entry.result||Date.now()>armedUntil)return
  e.preventDefault()
  e.stopImmediatePropagation()
  release()
 }
 function release(){
  window.clearTimeout(timer)
  window.removeEventListener('submit',stopSubmit,true)
  window.removeEventListener('pagehide',release,true)
  source.removeEventListener('input',edited,true)
  mode.removeEventListener('input',release,true)
  mode.removeEventListener('change',release,true)
  output.removeEventListener('input',edited,true)
  if(owners.get(source)===entry)owners.delete(source)
 }
 window.addEventListener('submit',stopSubmit,true)
 window.addEventListener('pagehide',release,true)
 source.addEventListener('input',edited,true)
 mode.addEventListener('input',release,true)
 mode.addEventListener('change',release,true)
 output.addEventListener('input',edited,true)
 owners.set(source,entry)
 return entry
}

const byteLimit=(kind:Mode)=>kind==='base64'?21:76
export function passiveControl(el:HTMLElement,ref:string):Control|null|undefined{
 const tool=identify(el)
 if(!tool)return
 if(tool.source!==el||!available(tool))return null
 return {ref,role:'textbox',label:tool.label,group:tool.heading,multiline:true,maxBytes:byteLimit(tool.kind),value:tool.source.value,
  formats:[tool.heading+' · '+tool.direction+' (Encode)'],hint:'Public text only, automatic encoding'}
}
export function protectedPassive(field:Field){
 const tool=identify(field)
 return !!tool&&!available(tool)
}
export function passiveResult(field:Field){
 const tool=identify(field)
 if(!tool||field!==tool.source||!available(tool))return
 return owners.get(field)?.result
}
export function fillPassive(field:Field,value:unknown,visual:boolean){
 const tool=identify(field)
 if(!tool)return false
 ordinary(value)
 const maximum=byteLimit(tool.kind)
 if(new TextEncoder().encode(value).length>maximum)throw Error('这项转换最多支持 '+maximum+' 字节。')
 if(tool.source!==field||!available(tool)||field.value===value||field.value&&!owners.get(field)?.result)
  throw Error('原文或结果已经变化，请先核对页面。')
 if(field.maxLength>=0&&value.length>field.maxLength)throw Error('文字超过页面允许的长度。')
 if(visual)field.setRangeText(value,0,field.value.length,'end')
 else Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')?.set?.call(field,value)
 if(field.value!==value)throw Error('页面没有保留公开文字。')
 const entry=remember(tool)
 const verify=()=>{
  if(owners.get(field)===entry&&same(tool,identify(field))&&field.value===value)return
  entry.release()
  throw Error('网页尝试提交或转换设置已经变化，已停止。')
 }
 field.dispatchEvent(new InputEvent('input',{bubbles:true,composed:true,inputType:'insertText',data:value}))
 verify()
 // Legacy live tools may wait for a key release. Never send Enter or submit.
 if(tool.output.value===entry.previous){
  field.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true,composed:true,key:/[\p{L}\p{N}]$/u.test(value)?value.slice(-1):'Unidentified'}))
  verify()
 }
 return true
}
export function guidePassive(el:HTMLElement){
 const tool=identify(el)
 if(!tool||el!==tool.source||!available(tool))return
 const {source,output}=tool
 let edit:Edit|undefined
 const before=(e:Event)=>{
  edit=e.isTrusted&&same(tool,identify(source))&&available(tool)?{output:output.value,prior:owners.get(source)}:undefined
 }
 const track=(e:Event)=>{
  if(!e.isTrusted)return
  try{
   if(!edit||!same(tool,identify(source)))return
   remember(tool,edit)
   if(output.value!==edit.output)available(tool)
  }catch{owners.get(source)?.release()}
  finally{edit=undefined}
 }
 source.addEventListener('beforeinput',before,true)
 source.addEventListener('input',track,true)
 const timer=window.setTimeout(release,lifetime)
 function release(){
  window.clearTimeout(timer)
  source.removeEventListener('beforeinput',before,true)
  source.removeEventListener('input',track,true)
 }
 return release
}
