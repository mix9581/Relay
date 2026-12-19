import {clean,hasSecret,sensitiveField,harmful,permitURL,protectedName} from './policy.js'
import {formInfo} from './numeric-form.js'

const decimal=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d{1,3})?$/i
const blocked=/\b(?:account|person|customer|identity|profile|login|member|user|billing|email|phone|invoice|address|currency|wallet|payment|bank|tax|finance|loan|patient|contact)\b|账户|账号|个人|手机|姓名|支付|汇率|货币|邮箱|地址|银行/i
const privateText=(text:string)=>protectedName(text)||hasSecret(text)||
 blocked.test(text.normalize('NFKC').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]/g,' '))
const unsafe=(text:string)=>privateText(text)||harmful(text)
function shown(node:HTMLElement){
 const rect=node.getBoundingClientRect()
 return rect.width>=2&&rect.height>=2&&rect.right>0&&node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
  !node.closest('[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[contenteditable]')
}
function ordinary(field:HTMLInputElement|HTMLSelectElement){
 if(!shown(field)||field.matches(':disabled,[form],[formaction],[formmethod],[formtarget],[role],[list]'))return false
 if(unsafe([field.name,field.id,field.title,field.getAttribute('aria-label'),field.getAttribute('placeholder'),
  ...Array.from(field.labels??[],label=>label.innerText)].join(' ')))return false
 if(field.autocomplete&&!['off','on'].includes(field.autocomplete))return false
 return Array.from(field.attributes).every(a=>!a.name.startsWith('on')||
  /^(?:onkeyup|onchange|oninput)$/.test(a.name)&&/^\s*[a-z_$][\w$]*\(\s*\)\s*;?\s*$/i.test(a.value)&&
  !/submit|send|fetch|post|open|write|close|print|reset|save/i.test(a.value))
}
function publicOption(o:HTMLOptionElement){
 if(!o.hasAttribute('value')||o.matches(':disabled,[hidden],[aria-hidden=true],[aria-disabled=true],[label]')||
    o.parentElement?.tagName!=='SELECT'||o.value.length>120||Array.from(o.attributes).some(a=>a.name.startsWith('on')))return false
 const style=getComputedStyle(o)
 return style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0
}
// All annotated rows together can corroborate rounding or truncation. A
// standalone readonly result has no other witnesses, so require rounding.
function displayed(raw:string,allRows=false){
 const n=Number(raw)
 const [significand,exp='0']=raw.split(/e/i)
 const precision=10**(Number(exp)-(significand.split('.')[1]?.length??0))
 const step=allRows?precision:precision/2
 const tolerance=allRows?1e-12:8*Number.EPSILON
 return (expected:number)=>Number.isFinite(expected)&&Math.abs(n-expected)<=
  Math.min(step,Math.abs(expected)*1e-3)+Math.abs(expected)*tolerance
}
function calculatedLabels(from:HTMLSelectElement,to:HTMLSelectElement,scales:number[],input:string,output:string){
 if(!input||!output)return false
 const source=Number(input),base=scales[from.selectedIndex]
 let direct=true,inverse=true
 for(let i=0;i<scales.length;i++){
  const label=from.options[i].label,caption=to.options[i].label
  if(!caption.startsWith(label+' (')||!caption.endsWith(')'))return false
  const raw=caption.slice(label.length+2,-1),n=Number(raw)
  if(raw.length>32||!decimal.test(raw)||!Number.isFinite(n))return false
  const close=displayed(raw,true)
  if(i===from.selectedIndex&&!close(source)||i===to.selectedIndex&&n!==Number(output))return false
  direct&&=close(source*scales[i]/base)
  inverse&&=close(source*base/scales[i])
  if(!direct&&!inverse)return false
 }
 return true
}

/** A coefficient may resemble a phone number. Only admit the exact public
 * caption plus a bracketed scale in two matching native unit lists.
 * The scale never becomes a choice, model input or stored value. */
function unitPair(field:HTMLSelectElement){
 const form=field.form
 if(!form||!form.isConnected||location.search||location.hash||document.querySelector('base[target]'))return false
 const meta=formInfo(form)
 if(meta.method!=='get'||meta.action!==location.href||meta.target||meta.elements.length!==4||
    form.elements!==meta.elements||form.action!==meta.action||form.method!==meta.method||
    Element.prototype.matches.call(form,'[onsubmit],[onchange],[oninput],[role],[target]')||unsafe(meta.name+' '+meta.id))return false
 try{permitURL(meta.action,location.origin)}catch{return false}
 const title=document.querySelector<HTMLElement>('h1')
 if(!title||!shown(title)||unsafe(title.innerText)||!/(?:\b(?:converter|conversion)\b|换算|換算|单位转换|單位轉換)/i.test(title.innerText))return false
 const fields=Array.from(meta.elements)
 if(!fields.every(el=>(el instanceof HTMLInputElement||el instanceof HTMLSelectElement)&&
   el.form===form&&Node.prototype.contains.call(form,el)&&ordinary(el)))return false
 const menus=fields.filter((el):el is HTMLSelectElement=>el instanceof HTMLSelectElement)
 const inputs=fields.filter((el):el is HTMLInputElement=>el instanceof HTMLInputElement)
 const source=/^(?:[a-z]{0,4}[-_]?)?(?:from|input|source)(?:[-_]?(?:units?|value))?$/i
 const destination=/^(?:[a-z]{0,4}[-_]?)?(?:to|output|target|destination)(?:[-_]?(?:units?|value))?$/i
 if(menus.length!==2||!menus.includes(field)||menus.some(m=>m.multiple||m.selectedOptions.length!==1)||
    !menus.some(m=>source.test(m.name))||!menus.some(m=>destination.test(m.name))||
    inputs.length!==2||!inputs.some(el=>!el.readOnly&&source.test(el.name))||!inputs.some(el=>el.readOnly&&destination.test(el.name))||
    inputs.some(el=>!['number','text'].includes(el.type)||el.value&&
     (!decimal.test(el.value)||!Number.isFinite(Number(el.value))||hasSecret(el.value))))return false
 const a=menus.find(m=>source.test(m.name))!,b=menus.find(m=>destination.test(m.name))!
 if(a.length<4||a.length>320||a.length!==b.length)return false
 const names=new Set<string>(),factors=new Set<number>()
 const scales:number[]=[]
 let symbols=0,fractional=false,excluded=0,computed=false
 for(let i=0;i<a.length;i++){
  const first=a.options[i],other=b.options[i]
  if(!publicOption(first)||!publicOption(other)||first.value!==other.value)return false
  if(first.label!==other.label)computed=true
  const label=first.label.trim(),name=clean(label,80).toLowerCase()
  if(!label||label.length>80||privateText(label)||names.has(name)||!first.value.startsWith(label+' [')||!first.value.endsWith(']'))return false
  const raw=first.value.slice(label.length+2,-1)
  if(raw.length>32||!decimal.test(raw)||!Number.isFinite(Number(raw))||Number(raw)<=0)return false
  scales.push(Number(raw))
  names.add(name)
  // A unit caption may contain an action verb. Keep it entirely unavailable;
  // never apply the exception to a form currently using that item.
  if(harmful(label)){
   if(first.selected||other.selected||++excluded>1)return false
   continue
  }
  factors.add(Number(raw))
  if(/\[[^\]]*\p{L}[^\]]*\]/u.test(label))symbols++
  if(/[.e]/i.test(raw))fractional=true
 }
 if(names.size-excluded<4||symbols<2||!fractional||factors.size<2)return false
 const input=inputs.find(e=>!e.readOnly)!,output=inputs.find(e=>e.readOnly)!
 const valid=!computed||calculatedLabels(a,b,scales,input.value,output.value)
 return {from:a,to:b,scales,input,output,computed,valid}
}
function unitSource(field:HTMLSelectElement){
 const pair=unitPair(field)
 return pair&&pair.valid&&pair.from
}
export function publicUnitPair(field:HTMLSelectElement){return !!unitSource(field)}

// Some tools store units per base and others store base per unit. Once an
// observation distinguishes those conventions, a new selection cannot flip
// that convention just because an old amount fits the reciprocal ratio.
const conventions=new WeakMap<HTMLFormElement,{signature:string;direct:boolean}>()
/** Undefined means an unrelated form. Null means a paired tool that has
 * not produced a verifiable result, even if its output is named "Result". */
export function publicUnitResult(target:HTMLSelectElement,field:HTMLInputElement){
 const pair=unitPair(target)
 if(!pair)return
 const {from,to,scales,input,output,computed,valid}=pair
 if(!valid||to!==target||output!==field||!input.value||!output.value)return null
 if(!computed){
  const source=Number(input.value),value=Number(output.value)
  const base=scales[from.selectedIndex],destination=scales[to.selectedIndex]
  if((source===0)!==(value===0))return null
  if(source===0){
   // Reject nonzero values that underflowed when parsed as a number.
   if([input.value,output.value].some(raw=>/[1-9]/.test(raw.split(/e/i)[0])))return null
  }else{
   const close=displayed(output.value)
   const direct=close(source*destination/base),inverse=close(source*base/destination)
   if(!direct&&!inverse)return null
   const form=from.form
   if(!form)return null
   const signature=JSON.stringify(Array.from(from.options,(option,i)=>[option.label,scales[i]]))
   const prior=conventions.get(form)
   if(prior?.signature===signature){
    if(prior.direct?!direct:!inverse)return null
   }else if(direct!==inverse)conventions.set(form,{signature,direct})
  }
 }
 return clean(from.options[to.selectedIndex].label,80)
}

/** Read-only calculation widgets may annotate every option with today's computed amount.
 * Use the stable part only when the whole list is unambiguous and the option values
 * are stable numeric keys or match a second, unchanged list. Never emit keys. */
export function optionEntries(el:HTMLSelectElement){
 const items=Array.from(el.options)
 const form=el.form
 const protectedValues=items.some(opt=>hasSecret(opt.value))
 const units=protectedValues&&unitSource(el)
 if(units)return items.flatMap((opt,i)=>{
  const name=clean(units.options[i].label,80)
  return harmful(name)?[]:[{opt,name}]
 })
 const identity=(v:HTMLOptionElement)=>v.hasAttribute('value')&&v.value.length<70&&
  /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.value.trim())&&!hasSecret(v.value)
 const labels=items.map(item=>item.label.normalize('NFKC').trim())
 const strip=/\s+\(\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*\)\s*$/i
 let computed=false
 if(form&&items.length>=4&&items.length<=320&&form.querySelector('input[readonly],output')&&
    form.querySelector('input:not([readonly])[onkeyup],input[type=number]:not([readonly])')&&
    labels.every(label=>strip.test(label))){
   const bases=labels.map(label=>label.replace(strip,'').trim())
   const twin=Array.from(form.elements).some(other=>other instanceof HTMLSelectElement&&other!==el&&
    other.options.length===items.length&&other.getBoundingClientRect().height>0&&
    items.every((item,i)=>item.hasAttribute('value')&&item.value===other.options[i].value&&
      other.options[i].label.normalize('NFKC').trim()===bases[i]))
   computed=(twin||items.every(identity))&&bases.every(text=>text.length>0&&text.length<80&&!hasSecret(text)&&!harmful(text)&&!sensitiveField(text))&&
    new Set(bases.map(t=>t.toLowerCase())).size===items.length&&new Set(items.map(t=>t.value)).size===items.length
   if(computed)labels.splice(0,labels.length,...bases)
 }
 return items.flatMap((opt,i)=>{
  const label=labels[i]
  if(!label||opt.matches(':disabled')||hasSecret(label)||hasSecret(opt.value)||
     sensitiveField(label)||protectedValues&&harmful(label))return []
  return [{opt,name:clean(label,80)}]
 })
}
export function notifyNumericEdit(el:HTMLInputElement){
 // Some public calculators recompute on key release. Never press Enter or
 // synthesize a shortcut, and never send key events to a search form.
 const form=el.form
 if(!form||!el.hasAttribute('onkeyup')||el.hasAttribute('oninput')||el.hasAttribute('onchange')||
   !form.querySelector('input[readonly],output')||form.matches('[role=search]')||
   !['number','text'].includes(el.type)||!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(el.value))return
 const key=el.value.slice(-1)
 if(!/^[0-9]$/.test(key))return
 el.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true,composed:true,key,code:'Digit'+key}))
}
