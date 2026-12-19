import {allowedClick,assertPublicText,permitURL,protectedName,sensitiveField} from './policy.js'
import {optionDetails} from './form-options.js'
import {hasOutput,readOutput,type OutputProof} from './conversion-output.js'
import {formInfo} from './numeric-form.js'
import {armInline,fillInline,guideInline,inlineResult} from './inline-converter.js'
import {armSection,fillSection,guideSection,sectionResult} from './section-text.js'
import {guidePassive} from './passive-transform.js'
import {armPaired,fillPaired,guidePaired,pairedResult} from './paired-text.js'

/** Only explicitly labelled conversion or counting forms qualify. A general editor is never a parameter. */
type TextTool={form:HTMLFormElement;source:HTMLTextAreaElement;output:HTMLElement}
type Ownership=TextTool&OutputProof&{
 input:string;options?:string;expires:number;release:()=>void
}
const owned=new WeakMap<HTMLTextAreaElement,Ownership>()
const resultArea='output,[data-result],[id*=result i],[class~=result i],[role=status]'
const lifetime=150_000
const blocked=/草稿|笔记|备注|评论|反馈|留言|发送|提交|发布|消息|私信|签名|工单|联系|投诉|注册|个人|账户|地址|验证码|支付|comment|message|contact|feedback|draft|tickets?|support|chat|notes?|reply|recipient|profile|send|submit|publish|private|payment|signature|billing|shipping|personal|description of issue/i
const conversion=/统计|排序|去重|拼音|转写|转换|字数|转为|\b(?:convert|deduplicate|sort|count|transliterate)\b/i
const resultName=/结果|输出|转换后|统计后|output|result|^out\b|\bdestination\b/i
const inputName=/输入|文本|粘贴|转[换写]|处理|统计|汉字|原文|input|source|paste|lines?|words?|text|entries/i
const meta=(el:HTMLElement)=>['id','name','aria-label','placeholder','title','autocomplete'].map(key=>Element.prototype.getAttribute.call(el,key)??'').join(' ')
const hasTextarea=(f:HTMLFormElement|null)=>!!f&&!!Element.prototype.querySelector.call(f,'textarea')
function caption(el:HTMLTextAreaElement){
 const refs=['aria-labelledby','aria-describedby'].flatMap(k=>(el.getAttribute(k)??'').split(/\s+/).filter(Boolean))
 const nodes:Array<Element|null>=[...el.labels,...refs.map(id=>document.getElementById(id))]
 if(el.previousElementSibling?.matches('label,legend'))nodes.push(el.previousElementSibling)
 return [meta(el),...nodes.map(node=>{
  if(!node||node.matches('textarea,input,select'))return ''
  if(!node.querySelector('textarea,input,select'))return node.textContent
  const copy=node.cloneNode(true) as Element
  copy.querySelectorAll('textarea,input,select,button').forEach(field=>field.remove())
  return copy.textContent
 })].join(' ')
}
function shown(el:HTMLElement){
 const rect=el.getBoundingClientRect()
 return rect.width>1&&rect.height>1&&!el.closest('[inert],[hidden],[aria-hidden=true]')&&
  (!el.checkVisibility||el.checkVisibility({checkVisibilityCSS:true,checkOpacity:true}))
}
function operation(el:HTMLButtonElement){
 const s=el.innerText.trim()
 return el.type==='button'&&!el.disabled&&!el.hasAttribute('formaction')&&!el.hasAttribute('formmethod')&&
  !el.hasAttribute('formtarget')&&s.length<65&&conversion.test(s)&&allowedClick(s)&&!blocked.test(s)
}
function hasEmbeddedControls(f:HTMLFormElement){
 // Ads can arrive after calculation. Never enter the frame or allow it to wrap a tool control.
 for(const frame of Element.prototype.querySelectorAll.call(f,'iframe')){
  if(!/^(?:ad|advertisement|广告)$/i.test(frame.getAttribute('aria-label')||frame.getAttribute('title')||''))return true
  const ad=frame.closest('ins[data-ad-client],ins[data-ad-status],[data-ad-slot],[data-ad-unit]')
  if(!ad||!Node.prototype.contains.call(f,ad)||ad.closest('label,button,[role=button],'+resultArea)||
    ad.querySelector('textarea,input,select,button,label,'+resultArea))return true
 }
 return false
}
function identify(f:HTMLFormElement):TextTool|undefined{
 const {action,method,elements}=formInfo(f)
 if(method!=='get'||!f.isConnected||!(elements instanceof HTMLFormControlsCollection)||elements.length>50||
    Element.prototype.querySelector.call(f,'[contenteditable]:not([contenteditable=false]),[role=dialog]')||hasEmbeddedControls(f))return
 try{permitURL(action,location.origin)}catch{return}
 const title=Element.prototype.closest.call(f,'article,main,[role=main]')?.querySelector('h1,h2,h3,[role=heading]')?.textContent??''
 if(blocked.test(meta(f)+' '+title)||sensitiveField(title))return
 let source:HTMLTextAreaElement|undefined,output:HTMLTextAreaElement|undefined,hasOperation=false
 for(const el of Array.from(elements)){
  if(!(el instanceof HTMLElement)||!Node.prototype.contains.call(f,el))return
  const name=el instanceof HTMLTextAreaElement?caption(el):meta(el)
  if(sensitiveField(name)||blocked.test(name)||protectedName(el.getAttribute('name')??''))return
  if(el instanceof HTMLTextAreaElement){
   if(resultName.test(name)||el.matches('.output,.result')){if(output)return;output=el}
   else if(inputName.test(name)&&!source&&!el.readOnly&&!el.disabled&&shown(el))source=el
   else return
  }else if(el instanceof HTMLButtonElement){
   if(el.type==='submit'||blocked.test(el.innerText))return
   if(operation(el)&&shown(el))hasOperation=true
  }else if(el instanceof HTMLInputElement&&(!['radio','checkbox','text','number'].includes(el.type)||
    el.type==='text'&&el.value.trim()))return
 }
 if(!source||!hasOperation)return
 if(output)return {source,output,form:f}
 // Use only the innermost dedicated result area, excluding surrounding toolbars.
 const areas=Array.from(Element.prototype.querySelectorAll.call(f,resultArea)).filter((n):n is HTMLElement=>
  n instanceof HTMLElement&&!n.matches('input,button,select,textarea')&&!n.querySelector(resultArea+',input,textarea,button,select'))
 if(areas.length===1)return {source,output:areas[0],form:f}
}
function signature(t:TextTool){
 return JSON.stringify([...optionDetails(t.form).values()])
}
function known(t:TextTool){
 const entry=owned.get(t.source)
 if(!entry)return
 if(entry.form===t.form&&entry.output===t.output&&entry.expires>Date.now()&&entry.input===t.source.value&&
    (entry.options===undefined||entry.options===signature(t)))return entry
 entry.release()
}
function validState(t:TextTool){
 const entry=known(t)
 if(!entry)return !t.source.value&&!hasOutput(t.output)
 if(readOutput(entry,t.output,entry.input))return true
 entry.release()
 return false
}
export function previousTextPresent(f:HTMLFormElement){
 const t=identify(f)
 return !!t&&!validState(t)
}
export function publicTextForm(f:HTMLFormElement){
 const tool=identify(f)
 return !!tool&&validState(tool)
}
export function isToolSource(field:HTMLTextAreaElement){
 const tool=field.form&&identify(field.form)
 return !!tool&&tool.source===field&&validState(tool)
}
export function canUseToolButton(field:HTMLButtonElement){
 return !hasTextarea(field.form)||operation(field)
}
function remember(t:TextTool){
 const {source,output}=t
 const prior=owned.get(source)
 const previous=prior?.pending?.body??prior?.result??prior?.previous
 prior?.release()
 if(!source.value)return
 assertPublicText(source.value)
 // Retire an accepted value if a person starts editing the result themselves.
 function revoke(e:Event){if(e.isTrusted)release()}
 function optionChanged(e:Event){
  if(e.isTrusted&&owned.get(source)?.options!==undefined&&
     (e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement&&['radio','checkbox'].includes(e.target.type)))release()
 }
 function release(){
  window.clearTimeout(timer)
  output.removeEventListener('input',revoke,true)
  t.form.removeEventListener('input',optionChanged,true)
  owned.delete(source)
 }
 const timer=window.setTimeout(release,lifetime)
 output.addEventListener('input',revoke,true)
 t.form.addEventListener('input',optionChanged,true)
 owned.set(source,{...t,input:source.value,previous,expires:Date.now()+lifetime,release})
}
export function fillTextInput(field:HTMLTextAreaElement,value:unknown,visual:boolean){
 assertPublicText(value)
 if(!field.form){
  if(!fillSection(field,value,visual)&&!fillInline(field,value,visual))fillPaired(field,value,visual)
  return
 }
 const tool=field.form&&identify(field.form)
 if(!tool||tool.source!==field||!validState(tool))throw Error('原文本框已变化，未覆盖现有内容。')
 if(field.maxLength>=0&&value.length>field.maxLength)throw Error('文字超过页面允许的长度。')
 if(visual)field.setRangeText(value,0,field.value.length,'end')
 else Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')?.set?.call(field,value)
 if(field.value!==value)throw Error('页面没有保留输入的公开文本。')
 remember(tool)
}
export function armTextResult(el:HTMLElement){
 if(armSection(el)||armInline(el))return
 if(!(el instanceof HTMLButtonElement))return
 if(!el.form)return armPaired(el)
 if(!hasTextarea(el.form))return
 const tool=identify(el.form),entry=tool&&known(tool)
 if(!tool||!entry||!operation(el)||!validState(tool))throw Error('请先核对本次公开文本。')
 entry.options=signature(tool)
 entry.previous=entry.result
 entry.result=undefined
 entry.accepted=undefined
 entry.pending=undefined
 entry.waiting=false
 entry.armedUntil=Date.now()+15_000
}
export function textResult(el:HTMLTextAreaElement){
 if(!el.form)return sectionResult(el)??inlineResult(el)??pairedResult(el)
 const tool=identify(el.form)
 if(!tool||el!==tool.source||!validState(tool))return
 return known(tool)?.result
}
let clearGuide:(()=>void)|undefined
export function clearTextGuide(){
 clearGuide?.()
 clearGuide=undefined
}
export function markTextGuide(el:HTMLElement){
 clearTextGuide()
 clearGuide=guideSection(el)??guidePassive(el)
 if(clearGuide)return
 if(!(el instanceof HTMLTextAreaElement||el instanceof HTMLButtonElement))return
 if(!el.form){clearGuide=guideInline(el)??guidePaired(el);return}
 if(!hasTextarea(el.form))return
 const tool=identify(el.form)
 if(!tool||!validState(tool))return
 if(el!==tool.source&&(!(el instanceof HTMLButtonElement)||!operation(el)))return
 let ready=false
 const displayed=()=>{
  const entry=owned.get(tool.source)
  return entry?.result??entry?.previous
 }
 const initial=displayed()
 const before=(e:Event)=>{
  const current=identify(tool.form)
  ready=e.isTrusted&&current?.source===el&&current.output===tool.output&&validState(tool)&&initial===displayed()
 }
 const track=(e:Event)=>{
  if(!e.isTrusted)return
  try{
   if(el===tool.source){
    // Chromium may emit a series of input events for one multiline paste.
    if(!ready&&known(tool))return
    if(!ready||initial!==displayed()){owned.get(tool.source)?.release();return}
    remember(tool)
   }else armTextResult(el)
  }catch{owned.get(tool.source)?.release()}
  finally{ready=false}
 }
 const event=el===tool.source?'input':'click'
 if(el===tool.source)el.addEventListener('beforeinput',before,true)
 el.addEventListener(event,track,true)
 const timer=window.setTimeout(clearTextGuide,lifetime)
 clearGuide=()=>{
  window.clearTimeout(timer)
  el.removeEventListener('beforeinput',before,true)
  el.removeEventListener(event,track,true)
 }
}
