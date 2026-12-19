import type {BrowserStep,Control,Rect} from '../shared/protocol.js'
import {allowControl,assertPublicValue,harmful,hasSecret,permitURL,privateHeading,protectedName} from './policy.js'

type Entry={control:Control;element:HTMLElement}
export type EmbeddedPanel={frame:HTMLIFrameElement;controls:Entry[];output?:string}
type Widget={
 frame:HTMLIFrameElement;doc:Document;category:HTMLSelectElement;from:HTMLSelectElement;to:HTMLSelectElement
 source:HTMLInputElement;destination:HTMLInputElement;categoryLabels:string[];units:string[]
 current:string;first:string;last:string;state:string;initial:[string,string]
}
type Identity=Pick<Widget,'source'|'destination'|'category'|'from'|'to'|'state'|'first'|'last'>
type Proof=Identity&{input:string;previous:string;expires:number;result?:string;choice?:{first:string;last:string;seen:string}}
type Activity={edited:boolean;hint?:{panel:Widget;element:HTMLElement;previous:string};proof?:Proof}
const snapshots=new WeakMap<EmbeddedPanel,Widget>()
const history=new WeakMap<Document,Activity>()
const conversion=/\b(?:units?|measures?|measurement|metric)\s+(?:conversion|converter|conversions)|\bconvert\s+(?:units?|measurements?)\b|(?:度量衡|单位|單位)(?:换算|转换|換算|轉換)/iu
const dimension=/^(?:(?:linear|angular|electric|electrical|magnetic|mass|volume|volumetric|fluid|data|luminous|specific|heat|dry|liquid|digital|rotational|surface) )?(?:acceleration|angles?|area|capacity|charge|concentration|conductivity|current|density|distance|electricity|energy|flow(?: rate)?|force|frequency|illumination|length|light|mass|power|pressure|resistance|speed|storage|stress|temperature|time|torque|velocity|voltage|volume|weight|work|长度|長度|时间|時間|温度|溫度|质量|質量|速度|面积|面積|体积|體積|压力|壓力|能量|功率|容量|角度)$/iu
const swap=/^(?:(?:swap|switch|reverse|exchange)(?: units?| values?)?|交换|互换|切换单位|交換|互換|⇄|⇆|↔)$/iu
const decimal=/^[+-]?(?:\d+\.?\d*|\.\d+)$/
const number=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d{1,3})?$/i
const privateWords=/\b(?:financial|currency|money|account|profile|employee|identity|patient|health|finance|wallet|tax|pin|billing|personal|userid|phone|payment|credentials?|cart|credit|secret|member|contact|address|password)\b|个人|账户|账号|汇率|货币|密钥|验证码|身份|会员|银行卡|金额|邮箱|电话/i
const invalid='嵌入工具或选项有变化，请重新查看原网页。'
const blocked='这个位置被遮挡或不在当前可见范围内。'
const outside='[inert],[hidden],[aria-hidden=true],[aria-disabled=true],[contenteditable]:not([contenteditable=false]),dialog,form,[role=dialog],a[href],[data-relay-ui]'
const changes='[form],[formaction],[formtarget],[formmethod],[formnovalidate],[dirname],[contenteditable],[autofocus],[aria-labelledby],[aria-describedby],[list],[role],[popovertarget],[command],[commandfor]'
function unsafe(text:string){
 const copy=text.normalize('NFKC').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ')
 return hasSecret(text)||protectedName(text)||privateHeading(copy)||harmful(copy)||privateWords.test(copy)
}
function caption(el:HTMLElement){
 return ['name','id','title','placeholder','aria-label'].map(k=>el.getAttribute(k)||'').join(' ')
}
function validNumber(value:string){
 return value.length<=36&&!hasSecret(value)&&number.test(value)&&Number.isFinite(Number(value))
}
function plain(el:HTMLElement){
 if(!el.isConnected||el.closest(outside)||!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return false
 const rect=el.getBoundingClientRect()
 if(rect.width<2||rect.height<2)return false
 const view=el.ownerDocument.defaultView
 if(!view||view.getComputedStyle(el).pointerEvents==='none')return false
 for(let n:HTMLElement|null=el;n;n=n.parentElement){
  const style=view.getComputedStyle(n)
  if(style.transform!=='none'||style.rotate!=='none'||style.scale!=='none'||style.translate!=='none'||
    Number(style.opacity)!==1||Number(style.zoom)!==1||style.filter!=='none'||style.clipPath!=='none')return false
 }
 return true
}
function parentOf(el:HTMLElement){
 const doc=el.ownerDocument,frame=doc.defaultView?.frameElement
 if(!(frame instanceof HTMLIFrameElement)||frame.ownerDocument!==document||frame.contentDocument!==doc)throw Error(invalid)
 return frame
}
/** Both CSS boxes are expressed in viewport coordinates. CSS transforms and zoom are excluded. */
export function toScreenRect(el:HTMLElement):DOMRect{
 const r=el.getBoundingClientRect()
 if(el.ownerDocument===document)return r
 const frame=parentOf(el),box=frame.getBoundingClientRect()
 return new DOMRect(box.left+frame.clientLeft+r.left,box.top+frame.clientTop+r.top,r.width,r.height)
}
export function hitEmbedded(el:HTMLElement):boolean{
 try{
  if(el.ownerDocument===document||!plain(el))return false
  const frame=parentOf(el)
  if(!plain(frame))return false
  const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2
  if(el.ownerDocument.elementFromPoint(x,y)!==el)return false
  const top=toScreenRect(el)
  return document.elementFromPoint(top.x+top.width/2,top.y+top.height/2)===frame
 }catch{return false}
}
function rect(el:HTMLElement):Rect{
 const {x,y,width,height}=toScreenRect(el)
 return {x,y,width,height}
}
function options(el:HTMLSelectElement,max:number){
 if(el.multiple||el.size>1||el.selectedIndex<0||el.selectedOptions.length!==1||el.length<2||el.length>max)return
 const labels:string[]=[]
 for(const option of el.options){
  const label=option.label.trim()
  if(option.parentElement!==el||option.matches(':disabled,[hidden],[aria-hidden=true],[aria-disabled=true]')||
    option.getAttribute('label')!=null&&label!==option.text.trim()||option.value.length>96||
    unsafe(option.value)||unsafe(label)||label.length>56||!/\p{L}/u.test(label)||/[<>@\\\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(label))return
  const style=el.ownerDocument.defaultView!.getComputedStyle(option)
  if(style.visibility!=='visible'||style.display==='none'||Number(style.opacity)!==1)return
  labels.push(label)
 }
 if(new Set(labels.map(s=>s.normalize('NFKC').toLowerCase())).size!==labels.length||
    new Set(Array.from(el.options,o=>o.value)).size!==labels.length)return
 return labels
}
function framePanel(frame:HTMLIFrameElement):Widget|undefined{
 if(!plain(frame)||unsafe(caption(frame))||frame.matches('[srcdoc],[sandbox],[credentialless]'))return
 const doc=frame.contentDocument,view=doc?.defaultView
 if(!doc?.body||!view||doc.designMode!=='off'||doc.readyState==='loading'||view.frameElement!==frame)return
 if(frame.hasAttribute('src')&&frame.src!=='about:blank'&&frame.src!==doc.URL)return
 if(doc.URL!=='about:blank')permitURL(doc.URL,location.origin)
 if(doc.querySelector('form,textarea,iframe,frame,a[href],object,embed,[contenteditable],[role=button],[role=form],[role=textbox],[role=link],base,meta[http-equiv=refresh i]'))return
 if(unsafe(doc.title)||unsafe(doc.body.innerText.slice(0,1800)))return
 const children=Array.from(doc.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,select,button'))
 if(children.length<5||children.length>7)return
 const inputs:HTMLInputElement[]=[],menus:HTMLSelectElement[]=[]
 let swaps=0,ranges=0
 for(const el of children){
  if(!(el instanceof view.HTMLInputElement||el instanceof view.HTMLSelectElement||el instanceof view.HTMLButtonElement)||
     el.form||el.matches(':disabled,'+changes)||unsafe(caption(el))||!plain(el)||
     Array.from(el.labels??[]).some(l=>unsafe(l.innerText)))return
  if(el instanceof view.HTMLButtonElement){
   if(++swaps>1||!swap.test(el.innerText.trim()))return
   continue
  }
  if(!/^(?:off|on)?$/i.test(el.autocomplete))return
  if(el instanceof view.HTMLSelectElement){menus.push(el);continue}
  if(el.type==='range'){if(++ranges>1)return;continue}
  if(!['text','number'].includes(el.type)||!validNumber(el.value))return
  inputs.push(el)
 }
 if(menus.length!==3||inputs.length!==2)return
 const top=(el:HTMLElement)=>el.getBoundingClientRect().top+el.getBoundingClientRect().height/2
 const [category,from,to]=menus.sort((a,b)=>top(a)-top(b))
 const [source,destination]=inputs.sort((a,b)=>top(a)-top(b))
 for(const el of [...inputs,...menus]){
  const r=el.getBoundingClientRect()
  if(doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==el)return
 }
 if(source.readOnly||top(category)>=Math.min(top(source),top(from))||
    Math.max(top(source),top(from))>=Math.min(top(destination),top(to)))return
 const categoryLabels=options(category,36),units=options(from,120),other=options(to,120)
 if(!categoryLabels||!units||!other||JSON.stringify(units)!==JSON.stringify(other)||
    !categoryLabels.every(label=>label.split(/\s+(?:&|and|per|\/)\s+/i).every(word=>dimension.test(word))))return
 const current=categoryLabels[category.selectedIndex],first=units[from.selectedIndex],last=units[to.selectedIndex]
 const state=JSON.stringify([location.href,doc.URL,categoryLabels,units,current,
  menus.map(m=>Array.from(m.options,o=>o.value)),children.map(c=>[c.type,caption(c)])])
 return {frame,doc,category,from,to,source,destination,categoryLabels,units,current,first,last,state,initial:[source.value,destination.value]}
}
function identify(){
 if(window!==window.top||document.designMode!=='off'||document.querySelector('input[type=password],input[autocomplete=one-time-code]'))return
 permitURL(location.href,location.origin)
 const title=document.title+' '+(document.querySelector<HTMLElement>('h1')?.innerText??'')
 if(!conversion.test(title)||unsafe(title))return
 const frames=document.getElementsByTagName('iframe')
 if(frames.length>16)return
 let result:Widget|undefined
 for(const frame of frames){
  if(!frame.contentDocument)continue
  const panel=framePanel(frame)
  if(!panel)continue
  if(result)return
  result=panel
 }
 return result
}


/** A converter can fill both boxes from script before the extension arrives.
 * Never assume a typed 0/1 is a default. For blank markup the visible
 * starting equation must corroborate both numbers and the untouched pair. */
function initialPair(w:Widget){
 const {source:x,destination:y,from,to,doc}=w
 if([x,y].some(el=>doc.activeElement===el||el.matches(':user-valid,:user-invalid')))return false
 const unchanged=(el:HTMLInputElement)=>el.defaultValue!==''&&el.value===el.defaultValue
 if(unchanged(x)&&(y.readOnly||unchanged(y)))return true
 if(x.defaultValue||y.defaultValue||!/^1(?:\.0+)?$/.test(x.value)||
    from.selectedIndex!==0||to.selectedIndex!==1)return false
 const equations=Array.from(doc.querySelectorAll<HTMLElement>('output,[role=status]')).filter(el=>
  el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&el.innerText.includes('='))
 const printed=(equations.length===1?equations[0]:doc.body).innerText.split('\n').map(line=>line.trim()).filter(line=>line.includes('='))
 if(printed.length!==1)return false
 const parts=printed[0].split('=')
 return parts.length===2&&parts.every((part,i)=>{
  const match=/^(\d+(?:\.\d+)?)\s*[\p{L}μ°%/]{1,24}$/u.exec(part.trim())
  return !!match&&match[1]===w.initial[i]
 })
}
function track(w:Widget){
 const state=history.get(w.doc)
 if(state)return state
 const fresh:Activity={edited:!initialPair(w)}
 history.set(w.doc,fresh)
 // A user's input in either direction wins over a later action. Only a
 // deliberate guided edit can associate a new result with the assistant.
 w.doc.addEventListener('input',event=>{
  if(!event.isTrusted)return
  fresh.proof=undefined
  const input=event.target,view=w.doc.defaultView,hint=fresh.hint
  if(!view)return
  if(input instanceof view.HTMLSelectElement){
   fresh.hint=undefined
   if(hint?.element!==input||!hitEmbedded(input)||hint.panel.destination.value!==hint.previous)return
   const now=identify()
   const proof=now&&unitChoice(hint.panel,now,input)
   if(!proof)return
   fresh.proof=proof
   // Capture the value after the site's native change handler. The next
   // observation must see the same result on the same pair of controls.
   window.setTimeout(()=>{
    if(fresh.proof!==proof||!proof.choice)return
    const value=proof.destination.value
    if(validNumber(value))proof.choice.seen=value
   },0)
   return
  }
  if(!(input instanceof view.HTMLInputElement))return
  fresh.edited=true
  if(!hint||hint.element!==input||hint.panel.source!==input||!hitEmbedded(input))return
  // A partially typed decimal or negative sign can briefly erase the
  // result. Keep the last numeric baseline and recheck the original panel.
  const before=hint.panel.destination.value
  if(validNumber(before))hint.previous=before
  if(validNumber(input.value))fresh.proof=candidate(hint.panel,input.value,hint.previous)
 },true)
 return fresh
}
function candidate(w:Widget,input:string,previous=w.destination.value):Proof{
 const {source,destination,category,from,to,state,first,last}=w
 return {source,destination,category,from,to,state,first,last,input,previous,expires:Date.now()+15_000}
}
function sameControls(w:Widget,p:Identity){
 return p.source===w.source&&p.destination===w.destination&&p.category===w.category&&p.from===w.from&&p.to===w.to&&p.state===w.state
}
function unitChoice(before:Widget,w:Widget,menu:HTMLSelectElement):Proof|undefined{
 if(!sameControls(w,before)||w.source.value!==before.initial[0]||w.first===w.last)return
 if(menu===w.from?before.first===w.first:menu!==w.to||before.last===w.last)return
 const proof=candidate(w,before.initial[0],before.initial[1])
 proof.choice={first:before.first,last:before.last,seen:w.destination.value}
 return proof
}
function matches(w:Widget|undefined,p:Proof){
 return w&&sameControls(w,p)&&p.first===w.first&&p.last===w.last&&p.input===w.source.value&&w.first!==w.last&&
  (!p.choice||(p.choice.first===w.first)!==(p.choice.last===w.last))
}
function verified(w:Widget,a:Activity){
 const p=a.proof
 if(!p)return
 if(!matches(w,p)||Date.now()>p.expires){
  a.proof=undefined
  return
 }
 const value=w.destination.value
 if(p.result!==undefined&&p.result!==value){a.proof=undefined;return}
 if(p.choice&&p.choice.seen!==value){p.choice.seen=value;return}
 if(Number(value)===Number(p.previous)||Number(value)===Number(p.input))return
 if(p.result===undefined)p.expires=Date.now()+150_000
 p.result=value
 if(!p.choice)a.edited=false
 return value+' '+w.last
}

/** Only validated strings and public geometry enter a page observation.
 * Keep frame identities and independently observed prior values local. */
export function embeddedUnits():EmbeddedPanel|undefined{
 try{
  const w=identify()
  if(!w)return
  const a=track(w),controls:Entry[]=[]
  const add=(element:HTMLElement,data:Omit<Control,'ref'>)=>{
   controls.push({element,control:{ref:'c'+(7001+controls.length),scope:'embedded',rect:rect(element),...data}})
  }
  for(const label of w.categoryLabels)add(w.category,{role:'option',embedded:'category',label,group:'Unit category',selected:w.current===label})
  add(w.from,{role:'select',embedded:'from',label:'Source unit',group:w.current,choices:w.units.slice(),value:w.first})
  add(w.to,{role:'select',embedded:'to',label:'Target unit',group:w.current,choices:w.units.slice(),value:w.last})
  add(w.source,{role:'number',embedded:'input',label:'Source value',group:w.current,value:w.source.value})
  const panel={frame:w.frame,controls,output:verified(w,a)}
  snapshots.set(panel,w)
  return panel
 }catch{return}
}
function recheck(panel:EmbeddedPanel,ref:string){
 const was=snapshots.get(panel)
 const old=panel.controls.find(item=>item.control.ref===ref)
 const current=embeddedUnits(),w=current&&snapshots.get(current)
 const item=current?.controls.find(item=>item.control.ref===ref)
 if(!was||!old||!w||!item||old.element!==item.element||was.doc!==w.doc||!sameControls(w,was)||
    was.first!==w.first||was.last!==w.last||old.control.label!==item.control.label||
    was.initial[0]!==w.source.value||was.initial[1]!==w.destination.value)
  throw Error(invalid)
 allowControl(item.control)
 return {w,item}
}
export function resolveEmbedded(panel:EmbeddedPanel,ref:string):Entry{
 return recheck(panel,ref).item
}

function change(el:HTMLInputElement|HTMLSelectElement){
 const view=el.ownerDocument.defaultView!
 el.dispatchEvent(new view.Event('input',{bubbles:true,composed:true}))
 el.dispatchEvent(new view.Event('change',{bubbles:true}))
}
function useMenu(w:Widget,item:Entry,step:BrowserStep){
 const kind=item.control.embedded
 const category=kind==='category'
 if(category?step.kind!=='click'||step.value!==undefined:step.kind!=='select')throw Error(invalid)
 const raw=category?item.control.label:step.value
 assertPublicValue(raw)
 const menu=category?w.category:kind==='from'?w.from:w.to
 const index=(category?w.categoryLabels:w.units).indexOf(raw)
 if(index<0||menu.options[index].disabled||unsafe(raw))throw Error(invalid)
 if(menu.selectedIndex===index)return
 menu.selectedIndex=index
 change(menu)
 const now=identify()
 if(!now||now.doc!==w.doc||menu.selectedIndex!==index||
    (category?now.current:kind==='from'?now.first:now.last)!==raw)throw Error(invalid)
 if(!category)return unitChoice(w,now,menu)
}
function fill(w:Widget,a:Activity,step:BrowserStep){
 const value=step.value
 assertPublicValue(value)
 const {source}=w
 if(step.kind!=='fill'||!decimal.test(value)||!validNumber(value)||w.first===w.last||
    source.maxLength>=0&&source.maxLength<value.length||
    source.min!==''&&Number(value)<Number(source.min)||source.max!==''&&Number(value)>Number(source.max))throw Error(invalid)
 if(Number(source.value)===Number(value))throw Error('网页上的数值已相同，没有新的换算结果。')
 const view=w.doc.defaultView!
 const proof=candidate(w,value)
 const setter=Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype,'value')?.set
 if(!setter)throw Error(invalid)
 setter.call(source,value)
 if(source.value!==value)throw Error(invalid)
 change(source)
 // Some calculators listen only to key release. Never emit a shortcut or Enter.
 if(w.destination.value===proof.previous&&/\d$/.test(value)&&source.isConnected){
  if(!matches(identify(),proof)||!hitEmbedded(source))throw Error(invalid)
  const key=value.slice(-1)
  source.dispatchEvent(new view.KeyboardEvent('keyup',{key,code:'Digit'+key,bubbles:true,composed:true}))
 }
 if(!matches(identify(),proof))throw Error(invalid)
 a.proof=proof
}
export function performEmbedded(panel:EmbeddedPanel,step:BrowserStep):void{
 if(step.point!==undefined||step.record!==undefined)throw Error('嵌入换算器仅支持控件定位。')
 const target=resolveEmbedded(panel,step.ref)
 if(!hitEmbedded(target.element)){
  const r=toScreenRect(target.element)
  if(r.top<0||r.bottom>innerHeight||r.left<0||r.right>innerWidth)
   target.element.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
 }
 const {w,item}=recheck(panel,step.ref),a=track(w)
 if(!hitEmbedded(item.element))throw Error(blocked)
 if(a.edited)throw Error('已保留你在换算器中的手动输入。请核对原页面。')
 a.proof=undefined
 if(item.control.embedded==='input')fill(w,a,step)
 else a.proof=useMenu(w,item,step)
}
/** While typing, only the two numeric values may change under the hint. */
export function guidedInputActive(panel:EmbeddedPanel):boolean{
 const old=snapshots.get(panel)
 if(!old||history.get(old.doc)?.hint?.element!==old.source)return false
 const now=identify()
 return !!now&&sameControls(now,old)&&now.first===old.first&&now.last===old.last
}
export function markEmbeddedGuide(panel:EmbeddedPanel,ref:string):()=>void{
 const {w,item}=recheck(panel,ref)
 if(item.control.embedded==='category')return ()=>{}
 const a=track(w),hint={panel:w,element:item.element,previous:w.destination.value}
 a.hint=hint
 return ()=>{if(a.hint===hint)a.hint=undefined}
}
