import {fingerprint} from './form-options.js'
import {formInfo} from './numeric-form.js'
import {allowedClick,harmful,hasSecret,nonce,permitURL,privateHeading,protectedName} from './policy.js'

export type GridResult={key:string;label:string;value:string;heading:string;item:string}
type Caption=Pick<GridResult,'heading'|'item'>
const catalogue=/\b(?:calculators?|calculation|converter|estimator)\b|计算器|换算器|估算器/i
const calculate=/^(?:(?:calculate|compute|convert|estimate)(?:\s+(?:total|results?|now|amount))?|run calculation|计算|开始计算|换算|估算|计算总量)$/i
const resultWord=/\b(?:results?|output|answer|calculated|estimated|converted)\b|计算结果|换算结果|估算结果|输出|答案/i
const quantity=/\b(?:number of|length|area|width|height|volume|mass|weight|distance|duration|speed|rate|capacity|power|energy|units?|total)\b|\d[.,\d]*\s*(?:["′″]|\p{L}+)|长度|面积|高度|宽度|体积|质量|重量|距离|时长|速度|容量|功率|能量|数量|单位|合计/iu
const personal=/\b(?:account|personal|profile|private|contact|customer|recipient|identity|patient|health|dosage|medical|employee|member|bank|salary|tax|income|finance|loan|insurance|financial|balance|price|cost|invoice|billing|shipping|cart|pin|passport|registration|address|payment|message|identifier|id)\b|个人|身份|隐私|账户|账号|客户|会员|患者|工资|贷款|金额|价格|订单|收件|联系|证件|编号/i
const numeric=/^[+-]?(?:\d{1,8}|[1-9]\d{0,2}(?:,\d{3}){1,2})(?:\.\d{1,10})?(?:e[+-]?\d{1,2})?$/i
const unavailable='[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[contenteditable]:not([contenteditable=false])'
const tags=new WeakMap<Element,string>()
const drafts=new WeakMap<HTMLInputElement,boolean>()

function identity(el:Element){
 let value=tags.get(el)
 if(!value){value=nonce();tags.set(el,value)}
 return value
}
function unsafe(value:string){
 const text=value.normalize('NFKC').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ')
 return /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(value)||hasSecret(value)||protectedName(value)||
  privateHeading(text)||harmful(text)||personal.test(text)
}
function shown(el:HTMLElement){
 const box=el.getBoundingClientRect()
 return !el.closest(unavailable)&&box.width>=2&&box.height>=2&&box.right>0&&box.bottom+scrollY>0&&
  el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
}
function trim(text:string){
 return text.replace(/\s+/g,' ').trim().replace(/\s*[:：]$/u,'').trim()
}
function agrees(aria:string,caption:Caption){
 if(!aria)return true
 // Assistive labels may reorder a dimension and its unit, but must not change either.
 const tokens=(s:string)=>(s.normalize('NFKC').toLowerCase().match(/\d+(?:\.\d+)?|\p{L}+/gu)??[])
  .filter(word=>!/^(?:a|an|of|the|for|number|result|results|output)$/.test(word)).join(' ')
 const target=tokens(aria)
 return !!target&&[caption.item,caption.heading+' '+caption.item,caption.item+' '+caption.heading].some(text=>target===tokens(text))
}
function tableCaption(input:HTMLInputElement):Caption|undefined{
 const cell=input.closest('td'),table=cell?.closest('table'),row=cell?.parentElement
 if(!cell||!table||!(row instanceof HTMLTableRowElement)||table.parentElement?.closest('table')||
   table.rows.length<2||table.rows.length>17||cell.cellIndex<1||row.rowIndex<1)return
 const header=table.rows[0],column=header.cells[cell.cellIndex],group=row.cells[0]
 if(header.cells.length!==row.cells.length||!column||!group||column.tagName!=='TH'||
    !shown(column)||!shown(group)||column.querySelector('input,button,select')||group.querySelector('input,button,select')||
    cell.querySelectorAll('input').length!==1||cell.innerText.trim()||
    Array.from(table.rows).some(r=>r.cells.length!==header.cells.length||
     Array.from(r.cells).some(c=>c.rowSpan!==1||c.colSpan!==1)))return
 return {heading:trim(group.innerText),item:trim(column.innerText)}
}

/** Read bounded rendered lines between adjacent controls. A block may begin
 * with a common dimension, followed by one caption per quantity. */
function captions(form:HTMLFormElement,button:HTMLElement,outputs:HTMLInputElement[]){
 if(outputs.some(field=>field.closest('table')&&form.contains(field.closest('table')))){
  return outputs.map(tableCaption)
 }
 const found=new Map<HTMLInputElement,Caption>()
 let active=false,line='',heading='',steps=0
 let lines:string[]=[]
 const flush=()=>{
  const text=trim(line)
  if(text)lines.push(text)
  line=''
 }
 const visit=(node:Node,depth:number)=>{
  if(++steps>360||depth>16)throw Error('Complex form')
  if(node===button){active=true;return}
  if(node.nodeType===Node.TEXT_NODE){
   if(active&&node.nodeValue?.trim()){
    const range=document.createRange()
    range.selectNodeContents(node)
    const box=range.getBoundingClientRect()
    if(box.width<1||box.height<1||box.right<=0)throw Error('Unrendered caption')
    line+=node.nodeValue
   }
   return
  }
  if(!(node instanceof HTMLElement)||node.matches('script,style,noscript,template'))return
  if(node instanceof HTMLInputElement&&active){
   flush()
   if(lines.length<1||lines.length>2)throw Error('Ambiguous caption')
   if(lines.length===2)heading=lines[0]
   found.set(node,{heading,item:lines.at(-1)!})
   lines=[]
   return
  }
  if(node!==form&&!node.matches('br,hr')&&!node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return
  const boundary=node.matches('div,section,fieldset,legend,p,br,hr,strong,h2,h3,h4,h5,h6,li')
  if(boundary)flush()
  if(node.parentElement===form&&node.matches('div,section,fieldset'))heading=''
  for(const child of node.childNodes)visit(child,depth+1)
  if(boundary)flush()
 }
 visit(form,0)
 return outputs.map(field=>found.get(field))
}

/** Editable output slots must start blank. A trusted user edit invalidates
 * that slot for the rest of its lifetime, even if the user clears it. */
function writableOutput(input:HTMLInputElement){
 if(!drafts.has(input)){
  drafts.set(input,!!input.value||!!input.defaultValue)
  const mark=(e:Event)=>{if(e.isTrusted)drafts.set(input,true)}
  input.addEventListener('input',mark,true)
  input.addEventListener('change',mark,true)
 }
 return !drafts.get(input)
}

/** A snapshot, never proof of a new answer. The caller must compare the same
 * bound calculation before and after a click, excluding unchanged and echoed
 * values. Per-node identities deliberately expire when the document changes. */
export function gridResults(control:HTMLElement):GridResult[]|undefined{
 try{
  if(!(control instanceof HTMLInputElement||control instanceof HTMLButtonElement)||
     !control.isConnected||control.ownerDocument!==document||!control.form||location.protocol!=='https:')return
  const form=control.form
  const {action,method,target,elements,id,name}=formInfo(form)
  if(method!=='get'||elements.length<4||elements.length>26||permitURL(action,location.origin)!==location.href||
     (target||document.querySelector<HTMLBaseElement>('base[target]')?.target||'_self').toLowerCase()!=='_self'||
     unsafe(name+' '+id)||!Node.prototype.contains.call(form,control))return
  const fields=Array.from(elements)
  if(fields.some(el=>[el.id,el.getAttribute('name')].some(k=>!!k&&k in HTMLFormElement.prototype)))return
  const headings=Array.from(document.querySelectorAll<HTMLElement>('h1,[role=heading][aria-level="1"]')).filter(shown)
  const titles=[document.title,...headings.map(h=>h.innerText)]
  if(!titles.some(text=>catalogue.test(text))||titles.some(unsafe)||form.querySelectorAll('*').length>160||
    form.querySelector('a[href],textarea,select,iframe,object,[role=button],[contenteditable],input[type=image],[form],[formaction],[formtarget],[formmethod],[formenctype],[formnovalidate]')||
    Array.from(document.querySelectorAll<HTMLInputElement>('input[type=image][form]')).some(el=>el.form===form)||
    unsafe(form.innerText)||unsafe([form.title,form.getAttribute('aria-label')].join(' ')))return
  let button:HTMLElement|undefined
  const sources:HTMLInputElement[]=[],outputs:HTMLInputElement[]=[]
  const signature:unknown[]=[identity(form),name,id]
  for(const el of fields){
   if(!(el instanceof HTMLInputElement||el instanceof HTMLButtonElement||el instanceof HTMLFieldSetElement)||
      el.form!==form||!form.contains(el)||!shown(el)||el.matches(':disabled,[aria-labelledby],[aria-describedby],[dirname]'))return
   const aria=el.getAttribute('aria-label')??''
   const meta=[el.name,el.id,aria,el.title,el.getAttribute('placeholder'),el.getAttribute('autocomplete')]
   if(meta.some(text=>text&&unsafe(text))||!/^(?:off|on)?$/i.test(el.getAttribute('autocomplete')??''))return
   signature.push([identity(el),el.type,...meta])
   if(el instanceof HTMLFieldSetElement)continue
   if(el.type==='button'){
    const text=trim(el instanceof HTMLInputElement?el.value:el.innerText)
    if(button||!allowedClick(text)||!calculate.test(text)||[aria,el.title].some(t=>t&&trim(t).toLowerCase()!==text.toLowerCase()))return
    signature.push(text)
    button=el
   }else{
    if(!(el instanceof HTMLInputElement)||!['text','number'].includes(el.type)||
       !button&&el.readOnly||Array.from(el.labels??[]).some(l=>!form.contains(l)||!shown(l)||unsafe(l.innerText)))return
    signature.push(el.readOnly)
    if(button)outputs.push(el)
    else sources.push(el)
   }
  }
  if(!button||!sources.length||sources.length>4||outputs.length<2||outputs.length>16||
    control!==button&&!sources.some(field=>field===control)||sources.some(s=>s.value&&!numeric.test(s.value)))return
  const labels=captions(form,button,outputs)
  const rows:Omit<GridResult,'key'|'value'>[]=[]
  for(const [index,el] of outputs.entries()){
   const caption=labels[index]
   if(!caption||!caption.item||caption.heading.length>90||caption.item.length>90||
      !agrees(el.getAttribute('aria-label')??'',caption))return
   const label=[caption.heading,caption.item].filter(Boolean).join(' · ')
   if(!/\p{L}/u.test(label)||!quantity.test(label)&&!resultWord.test(label)||unsafe(label)||
      rows.some(row=>row.label.toLowerCase()===label.toLowerCase())||
      !el.readOnly&&(!resultWord.test(label)||!writableOutput(el)))return
   rows.push({...caption,label})
  }
  const group=fingerprint([...signature,rows])
  const values=outputs.map(field=>field.value.trim())
  if(values.some(value=>value&&(!numeric.test(value)||hasSecret(value.replaceAll(',',''))||!Number.isFinite(Number(value.replaceAll(',',''))))))return
  return rows.map((row,i)=>({...row,key:fingerprint([group,i]),value:values[i]}))
 }catch{return}
}
