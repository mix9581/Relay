import type {Control} from '../shared/protocol.js'
import {hasOutput,isLoadingText} from './conversion-output.js'
import {fingerprint} from './form-options.js'
import {optionEntries} from './options.js'
import {assertPublicText,clean,harmful,hasSecret,privateHeading,protectedName} from './policy.js'

/** Standalone, publicly labelled conversion widgets with a native toolbar
 * between a source and a read-only output. Other editors stay out of scope. */
type Source=HTMLTextAreaElement
type Button=HTMLInputElement|HTMLButtonElement
type Layout={source:Source;bar:HTMLElement;out:HTMLElement}
type Panel=Layout&{
 action:Button;label:string;group:string;name:string;states:string[];signature:string;waiting:boolean
 controls:Map<HTMLElement,Omit<Control,'ref'>>;formats:string[]
}
type Owned=Layout&{
 action:Button;input:string;signature:string;release:()=>void
 armed?:number;previous?:string;accepted?:string;pending?:{text:string;since:number}
}
const owned=new WeakMap<Source,Owned>()
const masked=new WeakSet<Element>()
const active=new Set<()=>void>()
/** A global privacy stop must not inspect any editor, including its value. */
export function retireSections(){
 for(const release of active)release()
}
const lifetime=150_000
const intent=/转[换写]|轉[換寫]|拼音|注音|简繁|繁简|繁簡|簡繁|\b(?:convert|conversion|converter|transliteration|transliterate|romanization|pronunciation)\b/i
const language=/汉字|漢字|拼音|注音|粤拼|发音|發音|转写|轉寫|罗马音|羅馬音|文字|字符|简体|簡體|繁体|繁體|简繁|繁简|繁簡|簡繁|语音|語音|字母|大小写|大小寫|\b(?:language|text|phonetic|pronunciation|romanization|transliterate|transliteration|pinyin|case|accent|script|alphabet)\b/i
const convert=/^(?:(?:開始|开始|立即)?(?:转换|轉換|转写|轉寫)(?:文字|文本|汉字|漢字)?|(?:convert|transliterate|romanize)(?: text| now)?)$/iu
const isCase=(choices:string[])=>choices.every(x=>/大写|小写|大寫|小寫|uppercase|lowercase|capital|case/i.test(x))
const extra=/^(?:更多选项|更多選項|高级选项|進階選項|(?:more|advanced) options)$/i
const blocked=/转发|轉發|邮件|郵件|留言|评论|評論|反馈|反饋|笔记|筆記|草稿|备注|備註|联系|聯繫|个人|個人|客户|客戶|私信|消息|訊息|会话|會員|会员|地址|工单|投诉|客服|同意|授权|授權|密钥|密鑰|加密|解密|签名|身份|订单|账户|電話|電郵|姓名|信用卡|手机号|隐私|隱私|發送|發佈|刪除|上傳|下载|下載|訂閱|帳號|密碼|付款|转账|付费|收件|comment|message|contact|feedback|draft|support|private|profile|ticket|billing|shipping|address|consent|reply|signature|note[s]?\b|encrypt|decrypt|payment|contact|recipient|upload|transfer/i
const excluded='form,[role=form],dialog,[role=dialog],a[href],[download],[contenteditable],[inert],[hidden],[aria-hidden=true],[aria-disabled=true]'
const overrides='[role=link],[data-href],[download],[form],[formaction],[formmethod],[formtarget],[formenctype],[command],[commandfor],[popovertarget],[aria-labelledby],[aria-describedby]'
const norm=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim()
const unsafe=(s:string)=>blocked.test(s)||protectedName(s)||hasSecret(s)||harmful(s)||privateHeading(s)
const metadata=(el:HTMLElement)=>['name','id','aria-label','title','placeholder','autocomplete'].map(k=>el.getAttribute(k)).join(' ')
function visible(el:HTMLElement){
 const r=el.getBoundingClientRect()
 return el.isConnected&&r.width>1&&r.height>1&&r.right>0&&!el.closest(excluded)&&
  el.checkVisibility({checkVisibilityCSS:true,checkOpacity:true})
}
function eligible(el:Source|HTMLInputElement|HTMLButtonElement|HTMLSelectElement,waiting=false){
 const off=(el instanceof HTMLSelectElement||waiting)&&el.disabled
 if(!visible(el)||el.form||el.matches('[readonly],'+overrides)||
    !off&&(el.matches(':disabled')||getComputedStyle(el).pointerEvents==='none'))return false
 // A native button without submission semantics may have the generic id "submit".
 const meta=(el instanceof HTMLInputElement||el instanceof HTMLButtonElement)&&el.type==='button'&&/^submit$/i.test(el.id)
  ?[el.name,el.title,el.getAttribute('aria-label')].join(' '):metadata(el)
 if(unsafe(meta))return false
 const label=el.labels?.[0]
 return (el.labels?.length??0)<=1&&(!label||visible(label)&&!unsafe(label.innerText+' '+metadata(label))&&
   !label.matches(overrides)&&!label.querySelector('a,button,[role=button]'))
}
function plain(s:string){
 const label=norm(s)
 return label&&label.length<=60&&!unsafe(label)&&clean(label)===label?label:''
}
function layout(source:Source):Layout|undefined{
 if(source.form||!source.isConnected)return
 const bar=source.nextElementSibling,out=bar?.nextElementSibling
 if(!(bar instanceof HTMLElement)||!(out instanceof HTMLElement)||
   !bar.matches('div,section,fieldset,nav,[role=toolbar]')||!out.matches('div,output,section,pre,[role=status]')||
   !bar.querySelector('select')||!bar.querySelector('input[type=button],button'))return
 masked.add(out)
 return {source,bar,out}
}
/** Exclude result text from ordinary observation and image capture even
 * for unsupported layout variants, untrusted output and previous drafts. */
export function sectionOutputNode(el:Element){
 for(let n:Element|null=el;n;n=n.parentElement){
  if(masked.has(n))return true
  const field:Element|null|undefined=n.previousElementSibling?.previousElementSibling
  if(field instanceof HTMLTextAreaElement&&layout(field)?.out===n)return true
 }
 return false
}
function region(el:HTMLElement){
 if(el instanceof HTMLTextAreaElement)return layout(el)
 if(!el.matches('input,button,label,select,a,[role=button],[role=option]'))return
 for(let n:HTMLElement|null=el.parentElement;n&&n!==document.body;n=n.parentElement){
  const field=n.previousElementSibling
  if(field instanceof HTMLTextAreaElement){
   const r=layout(field)
   if(r?.bar===n)return r
  }
 }
}
function publicChoice(opt:HTMLOptionElement,name:string){
 if(!name||plain(opt.label)!==name||opt.disabled||opt.matches('[hidden],[aria-hidden=true],[aria-disabled=true]')||
    !opt.value||opt.value.length>64||unsafe(opt.value))return false
 const style=getComputedStyle(opt)
 return style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0
}
function menuLabel(el:HTMLSelectElement,choices:string[],zh:boolean){
 const displayed=el.labels?.[0]?.innerText||el.getAttribute('aria-label')||el.title
 if(displayed)return plain(displayed)
 if(isCase(choices))return zh?'字母大小写':'Letter case'
 return zh?'输出格式':'Output format'
}
/** A changing caption is the same action only when its target is a
 * public mode in this toolbar. Other verbs must never share an anchor. */
function actionName(caption:string,controls:Panel['controls']){
 if(convert.test(caption))return caption
 const mode=/^(?:(?:開始|开始|立即)?(?:转换|轉換|转写|轉寫|转|轉)[成為为至]?|convert(?: to)? )\s*(.+?)(?:符号|符號|文字|格式)?$/iu.exec(caption)?.[1]
 if(!mode)return ''
 for(const c of controls.values()){
  if(!c.choices||isCase(c.choices)||mode!==c.value&&mode!==c.choices[0])continue
  return /^convert/i.test(caption)?'Convert':'转换'
 }
 return ''
}
function titleOf(source:Source){
 const root=source.parentElement
 if(!root||!root.matches('main,article,section,div,fieldset,[role=main]')||root.closest(excluded)||
   root.querySelectorAll('textarea').length!==1||unsafe(metadata(root)))return
 // Only a single active text editor may supply a line result in this page.
 const fields=document.getElementsByTagName('textarea')
 if(fields.length>16||Array.from(fields).some(field=>field!==source&&visible(field)))return
 // A recommendation widget may arrive late with its own nested ARIA
 // heading. Prefer the enclosing tool title, still refusing private contexts.
 const headings=Array.from(root.querySelectorAll<HTMLElement>('h1,h2,h3,[role=heading]')).filter(h=>
  visible(h)&&!!(h.compareDocumentPosition(source)&Node.DOCUMENT_POSITION_FOLLOWING)).reverse()
 const title=headings.find(h=>h.matches('h1,h2,h3')||h.parentElement===root)??headings[0]
 if(!title||headings.slice(0,headings.indexOf(title)).some(h=>unsafe(h.innerText)))return
 const value=plain(title.innerText)
 if(!value||!intent.test(value)||!language.test(value)||unsafe(document.title))return
 return value
}

const challenge=/验证|驗證|滑[块塊动動]|拼[图圖]|拖[动動]|人[机機]|[机機]器人|安全[检檢]查|异常访问|访问受限|captcha|turnstile|challenge|verif(?:y|ication)|not a robot|are you human|security check|slider|slide to|puzzle/i
const warning=(s:string)=>challenge.test(norm(s))||challenge.test(norm(s).replace(/\s+/g,''))
const busy='[aria-busy=true],[role=progressbar],progress'
const interactive='[tabindex],[href],[download],[usemap],[contenteditable],[role=slider],[role=button],[role=link],[role=dialog],[role=alertdialog],[role=textbox],[aria-modal=true]'
function modalOpen(){
 for(const el of document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true],iframe[title],iframe[aria-label]')){
  if(el instanceof HTMLIFrameElement&&!warning(el.title+' '+el.getAttribute('aria-label')))continue
  if(el.getClientRects().length&&el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return true
 }
 return false
}
/** Quarantine explicit, noninteractive loading indicators only while the
 * same action is pending. A challenge or unknown media revokes the action. */
function outputStage(out:HTMLElement,entry?:Owned){
 if(!entry&&hasOutput(out)||modalOpen()||out.matches(interactive)||out.querySelector(interactive))return
 const elements=out.querySelectorAll('*')
 if(elements.length>240)return
 const body=out.innerText.trim()
 if(warning(body))return
 let waiting=isLoadingText(body)||out.matches(busy),media=false
 for(const el of [out,...elements]){
  const labels=['aria-label','title','alt'].map(k=>el.getAttribute(k)??'')
  if(labels.some(warning))return
  if(el.matches('img,svg'))media=true
  if(el.matches(busy)||labels.some(isLoadingText))waiting=true
 }
 if(!waiting)return media?undefined:'normal'
 if(!entry?.armed||body&&!isLoadingText(body)&&!/^in progress$/i.test(body))return
 for(const el of [out,...elements]){
  if(el!==out&&!el.matches('span,div,p,br,small,strong,b,i,em,img,svg,g,path,circle,rect,line,progress')||
     el.getAttributeNames().some(k=>/^on/i.test(k))||
     !el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return
 }
 return 'waiting'
}
function identify(r:Layout):Panel|undefined{
 const {source,bar,out}=r
 const group=titleOf(source)
 if(!group||!eligible(source)||!/^(?:on|off)?$/i.test(source.autocomplete)||!visible(bar)||!visible(out)||
    out.matches('a,button,[role=button],[contenteditable],[tabindex]')||unsafe(metadata(bar)+' '+metadata(out))||
    out.querySelector('input,button,select,textarea,iframe,a[href],[download],[contenteditable],[role=button],[role=textbox],video,object,canvas,script,style')||
    bar.querySelector('form,textarea,iframe,[contenteditable],[role=form],[role=dialog]')||
    bar.querySelector('a[href]:not([hidden])')&&Array.from(bar.querySelectorAll<HTMLElement>('a[href]')).some(e=>e.getClientRects().length>0))return
 const entry=owned.get(source),stage=outputStage(out,entry)
 if(!stage)return
 const waiting=stage==='waiting'
 const zh=/\p{Script=Han}/u.test(group)
 const caption=source.labels[0]?.innerText||source.getAttribute('aria-label')||source.placeholder
 const name=caption?plain(caption):zh?'原文':'Source text'
 if(!name)return
 const controls:Panel['controls']=new Map()
 const widgets=bar.querySelectorAll<HTMLElement>('input,button,select,[role=button]')
 if(widgets.length>96||!widgets.length)return
 const states:string[]=[],formats:string[]=[],fixed:string[]=[]
 const names=new Set<string>()
 let action:Button|undefined,label='',menus=0
 for(const el of widgets){
  if(!(el instanceof HTMLInputElement||el instanceof HTMLButtonElement||el instanceof HTMLSelectElement))return
  if(!visible(el)){
   // Collapsed display choices never become model-visible controls.
   if(!(el instanceof HTMLInputElement)||el.form||!['radio','checkbox','color'].includes(el.type))return
   if(el.type!=='color')fixed.push(el.type+Number(el.checked))
   continue
  }
  if(!eligible(el,waiting&&el===entry?.action))return
  if(el instanceof HTMLSelectElement){
   if(el.multiple||el.size>1||el.selectedOptions.length!==1||el.options.length<2||el.options.length>24)return
   // When the whole case menu is disabled, Chromium marks each option
   // :disabled. Preserve its display state but never offer a click on it.
   const items=el.disabled?Array.from(el.options,opt=>({opt,name:plain(opt.label)})):optionEntries(el)
   const choices=items.map(item=>item.name)
   if(items.length!==el.options.length||items.some(({opt,name})=>opt.parentElement!==el||!publicChoice(opt,name))||
      new Set(choices.map(s=>s.toLowerCase())).size!==choices.length)return
   const title=menuLabel(el,choices,zh),value=choices[el.selectedIndex]
   if(!title||names.has(title)||!value||++menus>4||el.disabled&&!isCase(choices))return
   names.add(title)
   controls.set(el,{role:'select',label:title,hint:choices.slice(0,4).join(' / ').slice(0,64),choices,value,...(el.disabled?{disabled:true}:{}),optionSlots:[states.length]})
   // Keep the menu definition pinned even when a skill parameter is
   // allowed to alter its selected item. No underlying option value leaves the page.
   fixed.push(fingerprint([title,items.map(({name,opt})=>[name,opt.value])]))
   states.push(fingerprint([title,value]))
   if(!el.disabled&&isCase(choices))formats.push(value)
  }else if(el instanceof HTMLInputElement&&el.type==='checkbox'){
   const title=plain(el.labels?.[0]?.innerText??'')
   if(!title||el.indeterminate||names.has(title)||!bar.contains(el.labels?.[0]??null)||
      !/音|调|調|字|空格|分隔|标点|標點|重音|大小写|大小寫|tone|diacritic|accent|case|spacing|separator|punctuation|phonetic/i.test(title))return
   controls.set(el,{role:'checkbox',label:title,selected:el.checked,optionSlots:[states.length]})
   names.add(title)
   states.push(fingerprint([title,el.checked]))
   if(el.checked)formats.push(title)
  }else{
   if(el.type!=='button'||el.querySelector('a,input,textarea,select,button,[role=button]'))return
   const title=plain(el instanceof HTMLInputElement?el.value:el.innerText)
   if(!title||[el.title,el.getAttribute('aria-label')].some(x=>x&&plain(x)!==title))return
   if(extra.test(title))continue
   if(action)return
   action=el
   label=title
  }
 }
 label=actionName(label,controls)
 if(!menus||!action||!label||controls.size>10)return
 states.push(fingerprint(fixed))
 const signature=JSON.stringify([group,name,label,states])
 return {...r,action,label,group,name,signature,controls,states,formats,waiting}
}


/** Some pronunciation tools mark individual syllables as selectable
 * alternatives. Read their rendered text, never follow links or click them. */
function rendered(out:HTMLElement){
 if(!hasOutput(out))return ''
 if(!visible(out))return
 const children=out.querySelectorAll<HTMLElement>('*')
 if(children.length>240)return
 for(const el of children){
  if(!(el instanceof HTMLElement)||!el.matches('div,p,span,em,strong,b,i,small,br,sup,sub,ruby,rt,a:not([href])')||
    el.matches('[role=button],[role=link],[tabindex],[download],[contenteditable],[hidden],[aria-hidden=true],[inert]')||
    !el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return
  if(el instanceof HTMLAnchorElement&&!/^[\p{L}\p{M}\d ]{1,32}$/u.test(el.innerText))return
 }
 const text=out.innerText
 if(!text.trim())return
 try{assertPublicText(text,230)}catch{return}
 if(blocked.test(text)||harmful(text))return
 return text
}
function available(p:Panel){
 const e=owned.get(p.source)
 if(!e)return !p.source.value&&!hasOutput(p.out)
 const invalid=()=>{e.release();return false}
 if(e.action!==p.action||e.out!==p.out||e.bar!==p.bar||e.input!==p.source.value)return invalid()
 if(p.waiting){
  if(!e.armed||Date.now()>e.armed||e.signature!==p.signature)return invalid()
  e.pending=undefined
  return true
 }
 const text=rendered(p.out)
 if(text===undefined)return invalid()
 // Changing a visible choice can clear the result. An old result must never
 // be reinterpreted under the new choice before another deliberate action.
 if(e.signature!==p.signature){
  if(e.armed||text&&text!==(e.accepted??e.previous))return invalid()
  e.signature=p.signature
  e.previous=text||undefined
  e.accepted=undefined
 }
 if(e.accepted)return text===e.accepted||invalid()
 if(!e.armed)return !text||text===e.previous||invalid()
 if(Date.now()>e.armed)return invalid()
 if(!text||text===e.previous||text===e.input){
  e.pending=undefined
  return true
 }
 const now=performance.now()
 if(e.pending?.text!==text)e.pending={text,since:now}
 else if(now-e.pending.since>=115){
  e.accepted=text
  e.pending=undefined
  e.armed=undefined
 }
 return true
}
function checkText(value:string){
 assertPublicText(value)
 if(blocked.test(value)||harmful(value))throw Error('请使用不含个人信息的公开短文本。')
}
function remember(p:Panel){
 const {source,bar,out,action,signature}=p
 const prior=owned.get(source)
 const previous=prior?.pending?.text??prior?.accepted??prior?.previous
 prior?.release()
 if(!source.value)return
 checkText(source.value)
 // A switch to another mode and back between observations must not
 // revive the preceding result or validate a conversion still in flight.
 function changed(event:Event){
  const e=owned.get(source)
  if(!e||!(event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement))return
  if(e.armed){release();return}
  e.previous=e.accepted??e.previous
  e.accepted=undefined
 }
 bar.addEventListener('input',changed,true)
 bar.addEventListener('change',changed,true)
 const timer=window.setTimeout(release,lifetime)
 function release(){
  window.clearTimeout(timer)
  active.delete(release)
  bar.removeEventListener('input',changed,true)
  bar.removeEventListener('change',changed,true)
  owned.delete(source)
 }
 active.add(release)
 owned.set(source,{source,bar,out,action,input:source.value,signature,previous,release})
}
function current(r:Layout){
 const p=identify(r)
 if(!p){owned.get(r.source)?.release();return}
 return available(p)?p:undefined
}
export function protectedSection(source:Source){
 const r=layout(source)
 if(!r)return false
 return !current(r)&&(!!source.value||hasOutput(r.out))
}
export function sectionControl(el:HTMLElement,ref:string):{area:HTMLElement;control:Control}|null|undefined{
 if(sectionOutputNode(el))return null
 const r=region(el)
 if(!r)return
 const p=current(r)
 if(!p||p.waiting)return null
 const {source,group}=p
 let part:Omit<Control,'ref'>|undefined
 if(el===source)part={role:'textbox',label:p.name,multiline:true,value:owned.get(source)?.input??'',formats:p.formats}
 else if(el===p.action)part={role:'button',label:p.label}
 else part=p.controls.get(el)
 if(!part)return null
 return {area:source,control:{ref,group,optionState:p.states,...part}}
}
export function fillSection(source:Source,value:string,visual:boolean){
 const r=layout(source)
 if(!r)return false
 const p=current(r)
 if(!p)throw Error('原文或转换结果已变化，未覆盖原网页。')
 if(owned.get(source)?.armed)throw Error('上一条转换的结果尚未核对，请稍候。')
 checkText(value)
 if(source.maxLength>=0&&value.length>source.maxLength)throw Error('文字超过页面允许的长度。')
 if(visual)source.setRangeText(value,0,source.value.length,'end')
 else Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')?.set?.call(source,value)
 if(source.value!==value)throw Error('原网页没有保留本次输入。')
 remember(p)
 return true
}
export function armSection(el:HTMLElement){
 const r=region(el)
 if(!r)return false
 const p=current(r)
 if(!p||p.waiting)throw Error('页面选项或转换结果已变化，请重新检查。')
 if(p.controls.get(el)?.role==='checkbox')return true
 const e=owned.get(p.source)
 if(el!==p.action||!e||e.armed)throw Error('请先核对要转换的公开短文本。')
 e.previous=e.accepted??e.previous
 e.accepted=undefined
 e.pending=undefined
 e.armed=Date.now()+15_000
 return true
}
export function sectionResult(source:Source){
 const r=layout(source)
 if(!r){owned.get(source)?.release();return}
 if(current(r))return owned.get(source)?.accepted
}
export function guideSection(el:HTMLElement){
 const r=region(el)
 const p=r&&current(r)
 if(!p||p.waiting||el!==p.source&&el!==p.action)return
 const {source,bar,out,signature}=p
 let ready=false
 const before=(event:Event)=>{
  const current=layout(source),next=current&&identify(current)
  ready=!!(event.isTrusted&&!owned.get(source)?.armed&&next&&next.bar===bar&&next.out===out&&next.signature===signature&&available(next))
 }
 const track=(event:Event)=>{
  if(!event.isTrusted)return
  try{
   if(el!==source)armSection(el)
   else if(ready)remember(p)
  }catch{owned.get(source)?.release()}
  finally{ready=false}
 }
 const type=el===source?'input':'click'
 if(el===source)el.addEventListener('beforeinput',before,true)
 el.addEventListener(type,track,true)
 const timer=window.setTimeout(release,lifetime)
 function release(){
  window.clearTimeout(timer)
  active.delete(release)
  el.removeEventListener('beforeinput',before,true)
  el.removeEventListener(type,track,true)
 }
 active.add(release)
 return release
}
