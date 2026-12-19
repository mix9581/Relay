import {hasOutput,readOutput,type OutputProof} from './conversion-output.js'
import type {Control} from '../shared/protocol.js'
import {assertPublicText,clean,harmful,hasSecret,protectedName} from './policy.js'

type Field=HTMLTextAreaElement
type Choice={input:HTMLInputElement;label:HTMLLabelElement;name:string;group:string;slot:number}
type Panel={
 root:HTMLElement;editor:HTMLElement;source:Field;name:string;convert:HTMLButtonElement;action:string
 swap?:HTMLButtonElement;choices:Choice[];options:string[];automatic:number[];formats:string[]
 output?:HTMLElement;signature:string;direction:string
}
type Owned=OutputProof&{editor:HTMLElement;signature:string;value:string;release:()=>void}
const memory=new WeakMap<Field,Owned>()
const lifetime=150_000
const excluded='form,[role=form],dialog,[role=dialog],[hidden],[inert],[contenteditable],[aria-hidden=true],[aria-disabled=true],a[href]'
const controls='[form],[formaction],[formtarget],[formmethod],[command],[commandfor],[popovertarget],[onclick],[onmousedown],[onpointerdown],[aria-labelledby],[aria-describedby]'
const danger=/草稿|笔记|筆記|备注|備註|留言|消息|訊息|私信|评论|評論|反馈|反饋|聯繫|會員|客服|传送|傳送|發送|發佈|發布|提交|個人|个人|帳戶|賬戶|帳號|密碼|身份證|身分證|手機|電話|郵件|地址|付款|密鑰|驗證碼|簽名|下載|上傳|同意|訂閱|購買|刪除|授權|加密|解密|comment|contact|feedback|draft|support|message|chat|notes?|reply|recipient|profile|publish|private|payment|billing|shipping|personal|encrypt|decrypt|ciphertext|consent/i
const purpose=/转换|轉換|转写|轉寫|繁简|繁簡|簡繁|简繁|\b(?:convert|converter|conversion|transliterate|transliteration)\b/i
const inputName=/輸入|输入|原文|粘貼|貼上|粘贴|\b(?:text|paste|input|source)\b/i
const outputName=/^(?:(?:轉換|转换|转写|轉寫)?(?:結果|结果)|輸出(?:文字|文本)?|输出(?:文字|文本)?|(?:conversion )?result|output(?: text)?|converted text):?$/i
const transform=/^(?:(?:点[击选]|點[擊選]|開始|开始|立即)?(?:轉換|转换|转写|轉寫)(?:文字|文本)?|(?:convert|transliterate)(?: text| now)?)$/i
const reverse=/^(?:[⇄⇆↔⇌]\s*)?(?:(?:對換|对换|交換|交换|互換|互换)(?:來源|来源)(?:與|和|与)(?:目標|目标)|swap (?:languages|source (?:and|&) target))$/i
const directionOf=(s:string)=>/來源|来源|源語言|源语言|\b(?:source|from)\b/i.test(s)?0:/目標|目标|\b(?:target|to|destination)\b/i.test(s)?1:-1
const outputArea='output,[data-result],[role=status],[id*=output i],[id*=result i],[class*=output i],[class*=result i]'
const normalize=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim()
function unsuitable(s:string){
 return danger.test(s)||hasSecret(s)||protectedName(s)||harmful(s)
}
function meta(el:HTMLElement){
 return ['name','id','aria-label','placeholder','title','autocomplete'].map(k=>el.getAttribute(k)).join(' ')
}
function visible(node:Element):node is HTMLElement{
 if(!(node instanceof HTMLElement)||node.closest(excluded))return false
 const rect=node.getBoundingClientRect()
 return rect.width>1&&rect.height>1&&rect.right>0&&node.checkVisibility({checkVisibilityCSS:true,checkOpacity:true})
}
function publicLabel(raw:string){
 const text=normalize(raw)
 return text&&text.length<=64&&!unsuitable(text)&&clean(raw)===text?text:''
}
function caption(el:HTMLButtonElement){
 const texts=[el.innerText,el.getAttribute('aria-label'),el.title].filter((s):s is string=>!!s?.trim())
 const label=publicLabel(texts[0]??'')
 if(!label||texts.some(text=>publicLabel(text).replace(/^[⇄⇆↔⇌]\s*/,'')!==label.replace(/^[⇄⇆↔⇌]\s*/,'')))return ''
 return label
}
function actionable(node:HTMLElement){
 return visible(node)&&!node.matches(controls+',:disabled,[readonly],[download]')&&!node.querySelector('button,a,input,textarea,select,[role=button]')&&
  getComputedStyle(node).pointerEvents!=='none'&&!unsuitable(meta(node))
}
function buttons(root:HTMLElement,kind:RegExp){
 return Array.from(root.querySelectorAll('button')).filter(b=>!b.form&&b.type!=='reset'&&actionable(b)&&kind.test(caption(b)))
}
function fieldOf(el:HTMLElement){
 const fields=document.getElementsByTagName('textarea')
 if(fields.length!==1)return
 const source=fields[0]
 if(source.form||source.matches(controls)||!source.isConnected||!source.parentElement)return
 if(!el.isConnected)return
 return source
}

/** Displayed labels may replace a visually collapsed native radio. Always
 * click the label itself. Never target a hidden input or read its value. */
function modes(root:HTMLElement){
 const all=root.querySelectorAll('input')
 if(all.length>64)return
 const choices:Choice[]=[],options:string[]=[],automatic:number[]=[],formats:string[]=[]
 const groups:[Choice[],Choice[]]=[[],[]]
 const names=new Set<string>()
 for(const input of all){
  if(!['checkbox','radio'].includes(input.type)||input.form||input.indeterminate||input.matches(controls)||
     input.closest(excluded)||protectedName(meta(input))||danger.test(meta(input))||!input.labels||input.labels.length!==1)return
  const label=input.labels[0]
  if(!root.contains(label)||!visible(label)||label.control!==input||!label.htmlFor||label.htmlFor!==input.id||
     label.matches(controls)||label.querySelector('a,button,textarea,select,[role=button]'))return
  const name=publicLabel(label.innerText)
  if(!name||danger.test(meta(label)))return
  if(input.type==='checkbox'){
   if(!label.contains(input)&&label.parentElement!==input.parentElement)return
   if(input.matches(':disabled'))automatic.push(options.length)
   options.push(JSON.stringify([name,input.checked]))
   if(input.checked)formats.push(name)
   continue
  }
  const set=input.closest('fieldset')
  const legend=set?.querySelector(':scope > legend')
  if(!set||!legend||!visible(legend)||!set.contains(label)||!input.name||
     label.parentElement!==input.parentElement||label.querySelector('input')||!input.id||
     getComputedStyle(label).pointerEvents==='none'&&!input.disabled)return
  const group=publicLabel(legend.innerText),slot=directionOf(group)
  if(slot!==0&&slot!==1)return
  const peers=groups[slot]
  if(peers.length&&(peers[0].group!==group||peers[0].input.name!==input.name||
    peers[0].input.closest('fieldset')!==set||peers.some(c=>c.name===name)))return
  const choice={input,label,group,name,slot}
  peers.push(choice)
  choices.push(choice)
  names.add(input.name)
 }
 if(choices.length&&(names.size!==2||groups.some(g=>g.length<2||g.length>24||g.filter(c=>c.input.checked&&!c.input.disabled).length!==1)))return
 if(choices.length&&Array.from(document.querySelectorAll('input[type=radio]')).some(el=>
   el instanceof HTMLInputElement&&!el.form&&names.has(el.name)&&!root.contains(el)))return
 const selected=groups.map(g=>g.find(c=>c.input.checked)?.name??'')
 const direction=choices.length?selected.join(' → '):''
 if(direction.length>70)return
 const state=choices.length?groups.map((g,i)=>JSON.stringify([g[0].group,g.map(c=>c.name),selected[i]])):[]
 return {choices,direction,options:[...state,...options],automatic:automatic.map(i=>i+state.length),formats:direction?[direction,...formats]:formats}
}

function outputHeadings(editor:HTMLElement){
 return Array.from(editor.querySelectorAll<HTMLElement>('label,strong,b,h1,h2,h3,h4,span,legend,[role=heading]')).filter(n=>
  !n.children.length&&!n.closest('button,output,[contenteditable]')&&
  outputName.test(normalize(n.textContent??''))&&visible(n))
}
function outputPane(title:HTMLElement,editor:HTMLElement){
 let side=title
 while(side.parentElement&&side.parentElement!==editor&&!side.parentElement.querySelector('textarea'))side=side.parentElement
 return side
}

/** Require one standalone editor, an explicit conversion action, and a
 * distinct, labelled read-only output. Its result node can mount after input. */
function identify(el:HTMLElement):Panel|undefined{
 const source=fieldOf(el)
 if(!source||!actionable(source)||source.labels.length>1||!/^(?:off|on)?$/i.test(source.autocomplete))return
 if(!purpose.test([source.placeholder,document.title,source.closest('article,main')?.querySelector('h1,[role=heading]')?.textContent].join(' ')))return
 const label=source.labels[0]
 if(label&&(!visible(label)||label.querySelector('button,select,input,a,textarea')))return
 const name=publicLabel(label?.innerText||source.getAttribute('aria-label')||source.placeholder)
 if(!inputName.test(name))return
 let editor=source.parentElement
 for(let depth=0;editor&&depth<6&&editor!==document.body;editor=editor.parentElement,depth++){
  if(!editor.querySelector('button')||!visible(editor))continue
  const titles=outputHeadings(editor)
  if(!titles.length)continue
  if(titles.length!==1)return
  const actions=buttons(editor,transform)
  if(actions.length!==1||!editor.matches('div,section,article,main,fieldset'))return
  const convert=actions[0]
  // Other actions are never exposed. A second purpose such as sending a
  // message disqualifies the editor even when the convert button looks safe.
  for(const button of editor.querySelectorAll('button')){
   if(button===convert)continue
   const label=normalize(button.innerText)
   if(button.form||button.matches(controls)||unsuitable(meta(button))||
    unsuitable(label)&&!/^(?:清空|清除|clear(?: text)?)$/i.test(label))return
  }
  const root=!editor.querySelector('input[type=radio]')&&editor.parentElement?.matches('div,section,main,article')&&
   editor.parentElement.querySelector('fieldset input[type=radio]')?editor.parentElement:editor
  if(!root.contains(el)||!visible(root)||root.querySelector('form,iframe,[role=form],dialog,[role=dialog],[contenteditable],select,[role=textbox],[role=button],input:not([type=radio],[type=checkbox])'))return
  const heading=(root.closest('article,main')??root).querySelector('h1,[role=heading]')?.textContent??''
  const title=[heading,document.title,meta(root),meta(editor),name].join(' ')
  if(!purpose.test(title)||unsuitable(title))return
  const state=modes(root)
  if(!state)return
  const swaps=buttons(root,reverse)
  if(swaps.length>1||swaps.length&&!state.direction)return
  const outputs=Array.from(editor.querySelectorAll<HTMLElement>(outputArea)).filter(node=>
   node!==source&&!node.contains(source)&&!node.contains(titles[0])&&!node.closest('button,textarea,label')&&
   !!(titles[0].compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)&&!node.querySelector(outputArea))
  if(outputs.length>1)return
  const output=outputs[0]
  const side=outputPane(titles[0],editor)
  if(side!==titles[0]){
   const walker=document.createTreeWalker(side,NodeFilter.SHOW_TEXT)
   for(let n=walker.nextNode();n;n=walker.nextNode()){
    if(!n.parentElement||n.parentElement===titles[0]||output?.contains(n)||n.parentElement.closest('label,button,svg'))continue
    if(n.nodeValue?.trim())return
   }
  }
  if(output&&(output.querySelector('a,button,iframe,script,style,textarea,input,select,[role=button],[hidden],[inert],[aria-hidden=true]')||
      output.matches('[contenteditable],[role=button]')||unsuitable(meta(output))))return
  const action=caption(convert)
  const signature=JSON.stringify([name,action,state.options])
  return {root,editor,source,name,convert,action,output,swap:swaps[0],signature,...state}
 }
}

/** Exclude rendered result nodes from generic page text and screenshot
 * collection, even when the current tool is invalid or contains old text. */
function privateAreas(source:Field){
 const areas=new Set<Element>()
 let editor=source.parentElement
 for(let depth=0;editor&&depth<6&&editor!==document.body;editor=editor.parentElement,depth++){
  // Redact dedicated result nodes even when a heading and its text share
  // a wrapper, or the layout is unsuitable for any automated action.
  for(const node of editor.querySelectorAll(outputArea))if(!node.contains(source))areas.add(node)
  const titles=outputHeadings(editor)
  for(const title of titles)areas.add(outputPane(title,editor))
  if(titles.length)break
 }
 return areas
}
// A DOM read or screenshot check is synchronous. Cache only redaction roots
// until this call stack ends, never decisions or the value of an input.
let redaction:{count:number;areas:Set<Element>}|undefined
export function inlineOutputNode(el:Element){
 const fields=document.getElementsByTagName('textarea')
 if(!fields.length)return false
 if(fields.length>24)return !!el.closest(outputArea)&&!el.closest('form')
 if(!redaction||redaction.count!==fields.length){
  const areas=new Set<Element>()
  const standalone=Array.from(fields).filter(field=>!field.form)
  if(standalone.length){
   // A result may be mounted beside the editor or moved into an overlay.
   // Dedicated output nodes stay masked even outside the recognized panel.
   for(const node of document.querySelectorAll('output,[data-result],[id=result i],[id=output i],[class~=result i],[class~=output i]'))
    if(!node.closest('form'))areas.add(node)
  }
  for(const field of standalone)for(const area of privateAreas(field))areas.add(area)
  redaction={count:fields.length,areas}
  queueMicrotask(()=>{redaction=undefined})
 }
 for(const node of redaction.areas)if(node.contains(el))return true
 return false
}
function available(p:Panel){
 const entry=memory.get(p.source)
 if(!entry)return !p.source.value&&!hasOutput(p.output)
 if(entry.editor!==p.editor||entry.signature!==p.signature||p.source.value!==entry.value){
  entry.release()
  return !p.source.value&&!hasOutput(p.output)
 }
 if(readOutput(entry,p.output,entry.value,danger))return true
 entry.release()
 return false
}
function publicInput(value:string){
 assertPublicText(value)
 if(danger.test(value))throw Error('请只输入不含个人信息的公开短文本。')
}
function remember(p:Panel,value:string){
 const {source}=p,previous=memory.get(source)
 const prior=previous?.pending?.body??previous?.result??previous?.previous
 previous?.release()
 if(!value)return
 publicInput(value)
 const timer=window.setTimeout(release,lifetime)
 const changed=(event:Event)=>{
  if(event.isTrusted&&event.target instanceof HTMLInputElement&&['radio','checkbox'].includes(event.target.type))release()
 }
 p.root.addEventListener('input',changed,true)
 function release(){
  window.clearTimeout(timer)
  p.root.removeEventListener('input',changed,true)
  memory.delete(source)
 }
 memory.set(source,{editor:p.editor,signature:p.signature,value,previous:prior,armedUntil:Date.now()+15_000,release})
}
export function protectedInline(source:Field){
 const panel=identify(source)
 return !!panel&&!available(panel)
}
export function inlineControl(el:HTMLElement,ref:string){
 if(!(el instanceof HTMLButtonElement||el instanceof HTMLTextAreaElement||el instanceof HTMLInputElement||el instanceof HTMLLabelElement)||el.form)return
 const p=identify(el)
 if(!p)return
 if(!available(p))return null
 const {source,choices,direction,formats,options,automatic}=p
 const shared={ref,optionState:options.length?options:['no options']}
 let control:Control
 if(el===source)control={...shared,role:'textbox',label:p.name,group:p.action,multiline:true,formats,value:memory.get(source)?.value??''}
 else if(el===p.convert)control={...shared,role:'button',label:p.action,group:p.action}
 else if(el===p.swap)control={...shared,role:'button',label:caption(p.swap),group:direction,optionSlots:[0,1,...automatic]}
 else {
  const c=choices.find(c=>c.label===el)
  if(!c)return null
  control={...shared,role:'radio',label:c.name,group:c.group,selected:c.input.checked,
   disabled:c.input.disabled,optionSlots:[c.slot,...automatic]}
 }
 return {area:source,control}
}
export function fillInline(source:Field,value:string,visual:boolean){
 const p=identify(source)
 if(!p)return false
 if(!available(p))throw Error('原文或转换结果已有内容，请先自行保存并清空。')
 publicInput(value)
 if(source.maxLength>=0&&value.length>source.maxLength)throw Error('文字超过页面允许的长度。')
 if(visual)source.setRangeText(value,0,source.value.length,'end')
 else Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')?.set?.call(source,value)
 if(source.value!==value)throw Error('网页未保留刚才的输入。')
 remember(p,value)
 return true
}
export function armInline(el:HTMLElement){
 if(!(el instanceof HTMLButtonElement||el instanceof HTMLLabelElement)||el.form)return false
 const p=identify(el)
 if(!p)return false
 if(!available(p))throw Error('原文或转换方向已改变，请重新检查。')
 const entry=memory.get(p.source)
 if(el===p.convert){
  if(!entry)throw Error('请先核对本次公开文本。')
  entry.armedUntil=Date.now()+15_000
 }else if(entry||el!==p.swap&&!p.choices.some(c=>c.label===el&&!c.input.disabled))
  throw Error('请在填写文本前选择转换方向。')
 return true
}
export function inlineResult(source:Field){
 const p=identify(source)
 if(!p||!available(p)||!hasOutput(p.output))return
 return memory.get(source)?.result
}
export function guideInline(el:Field|HTMLButtonElement){
 const p=identify(el)
 if(!p||!available(p)||el!==p.source&&el!==p.convert)return
 let ready=false
 function before(e:Event){
  const current=identify(el)
  ready=!!(e.isTrusted&&current&&current.editor===p!.editor&&current.signature===p!.signature&&available(current))
 }
 function track(e:Event){
  if(!e.isTrusted)return
  try{
   if(el instanceof HTMLButtonElement)armInline(el)
   else if(ready)remember(p!,el.value)
  }catch{memory.get(p!.source)?.release()}
  finally{ready=false}
 }
 const event=el===p.source?'input':'click'
 if(el===p.source)el.addEventListener('beforeinput',before,true)
 el.addEventListener(event,track,true)
 const timer=window.setTimeout(release,lifetime)
 function release(){
  window.clearTimeout(timer)
  el.removeEventListener('beforeinput',before,true)
  el.removeEventListener(event,track,true)
 }
 return release
}
