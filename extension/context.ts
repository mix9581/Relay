import type {CurrentControl} from './observe.js'
import {allowedClick,clean,harmful,hasSecret,protectedName,sensitiveField} from './policy.js'

type Visible=(el:Element)=>el is HTMLElement
function usable(text?:string|null,maximum=58){
 const value=text?.trim()
 if(!value||value.length>maximum||hasSecret(value)||sensitiveField(value)||harmful(value))return
 return clean(value,maximum)
}

/** A table column may carry a label in the preceding row, outside the input's own cell. */
export function columnLabel(el:HTMLElement,visible:Visible){
 const cell=el.closest('td,th')
 const row=cell?.parentElement,above=row?.previousElementSibling
 if(!(cell instanceof HTMLTableCellElement)||cell.colSpan!==1||!(row instanceof HTMLTableRowElement)||
    !(above instanceof HTMLTableRowElement)||above.cells.length!==row.cells.length)return
 const prior=above.cells.item(cell.cellIndex)
 if(!prior||prior.colSpan!==1||prior.rowSpan!==1)return
 const heading=prior.matches('th')?prior:prior.querySelector('label,strong,b,[role=columnheader]')
 if(!heading||!visible(heading)||heading.querySelector('select,textarea,button'))return
 return usable(heading.innerText)?.replace(/[：:]\s*$/,'')
}

const arithmetic=/\b(?:percent(?:age)?|calculate|convert|compute|calculator|sum|difference|ratio|multiply|divide|fraction|average)\b|[%×÷=]|计算|百分|换算|转换|平均|求和/i
const solver=/\b(?:calculate|compute|convert|evaluate|solve)\b|计算|换算|转换|求值/i
const excluded='script,noscript,style,textarea,select,button,option,output,[contenteditable],[role=status],[aria-live],[hidden],[aria-hidden=true]'
const number=/^[+-]?(?:\d{1,8}(?:\.\d*)?|\.\d+)(?:e[+-]?\d{1,3})?$/i
/** Only infer an unnamed field for a public calculator with explicit action and results.
 * Construct the expression from rendered static text. Input values never become labels. */
export function calculation(form:HTMLFormElement,el:HTMLElement,visible:Visible){
 if(!['INPUT','BUTTON'].includes(el.tagName)||form.elements.length>20)return
 const fields=Array.from(form.elements)
 const submits=fields.filter((field):field is HTMLInputElement|HTMLButtonElement=>
   (field instanceof HTMLInputElement||field instanceof HTMLButtonElement)&&field.type==='submit'&&visible(field))
 if(submits.length!==1)return
 const submit=submits[0]
 const text=submit instanceof HTMLInputElement?submit.value:submit.innerText
 if(!solver.test(text)||!allowedClick(text)||submit.hasAttribute('formaction')||submit.hasAttribute('formmethod')||submit.hasAttribute('formtarget'))return
 const inputs=fields.filter((field):field is HTMLInputElement=>
  field instanceof HTMLInputElement&&['text','number'].includes(field.type)&&!field.readOnly&&visible(field))
 if(!inputs.length||inputs.length>5||!inputs.some(field=>!field.name&&!field.labels?.length&&!field.placeholder))return
 if(inputs.some(field=>field.value&&!number.test(field.value.trim())))return
 if(!Array.from(form.querySelectorAll('output,input[readonly],[role=status]')).some(visible))return
 const area=inputs[0].closest('fieldset')??form
 if(!inputs.every(field=>area.contains(field)))return
 const parts:string[]=[]
 const walk=document.createTreeWalker(area,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT)
 let node:Node|null,seen=0
 while((node=walk.nextNode())){
  if(++seen>180)return
  if(node instanceof HTMLInputElement){
   const index=inputs.indexOf(node)
   if(index>=0)parts.push('['+String.fromCharCode(65+index)+']')
  }else if(node.nodeType===Node.TEXT_NODE&&node.parentElement&&!node.parentElement.closest(excluded)){
   const text=node.textContent?.trim()
   if(text&&visible(node.parentElement))parts.push(text)
  }
 }
 const expression=usable(parts.join(' '),70)
 if(!expression||!arithmetic.test(expression))return
 const index=inputs.indexOf(el as HTMLInputElement)
 return {group:expression,slot:index<0?undefined:String.fromCharCode(65+index)}
}

const landmark='header,footer,main,aside,nav,section,[role=banner],[role=contentinfo],[role=navigation],[role=main],[role=complementary]'
const buttons='button,input[type=button],input[type=submit],input[type=reset],[role=button]'
const actionOverride='[formaction],[formmethod],[formtarget],[form],[download]'
const actionName=(el:HTMLElement)=>el instanceof HTMLInputElement?el.value:el.innerText.trim()
function ancillaryButton(el:HTMLElement){
 const label=actionName(el)
 return /^(?:clear|reset|清空|重置)$/i.test(label)||
  !harmful(label)&&/^(?:copy (?:the )?(?:link|result|results|answer)(?: to (?:this |the )?(?:calculation|answer|result|clipboard))?|复制(?:结果|链接|答案))$/i.test(label)
}
function calculatorAction(el:HTMLElement){
 const name=actionName(el)
 return (el instanceof HTMLButtonElement||el instanceof HTMLInputElement)&&
   !el.matches(actionOverride+',:disabled,[aria-disabled=true]')&&el.type!=='reset'&&solver.test(name)&&allowedClick(name)
}

/** Anonymous numeric fields are actionable only within a small, self-contained
 * expression. Use the smallest common area of the operands, omitting any
 * dynamic result, button labels, form values or selected options. */
export function inlineCalculation(el:HTMLElement,visible:Visible){
 if(!(el instanceof HTMLInputElement||el instanceof HTMLSelectElement||el instanceof HTMLButtonElement)||
    el.form||el.closest('form,nav,header,footer,aside,[role=dialog]'))return
 const isButton=el.matches(buttons)
 if(isButton&&!calculatorAction(el))return
 if(!isButton&&el instanceof HTMLInputElement&&!numericOperand(el))return
 let area=el.parentElement
 for(let level=0;area&&level<5;level++,area=area.parentElement){
  if(area.matches('body,main,[role=main]'))break
  const actions=Array.from(area.querySelectorAll(buttons)).filter(visible)
  const inputs=Array.from(area.querySelectorAll<HTMLInputElement>('input:not([type=button],[type=reset],[type=submit])'))
  if(actions.length&&inputs.length>=2){
   const primary=actions.filter(calculatorAction)
   if(primary.length!==1||isButton&&primary[0]!==el||inputs.length>5||
      actions.some(n=>n!==primary[0]&&!ancillaryButton(n))||
      area.querySelector('form,textarea,[contenteditable],'+actionOverride)||
      inputs.some(n=>!numericOperand(n)||!visible(n))||
      !inputs.some(n=>!n.name&&!n.labels?.length&&!n.placeholder&&!n.hasAttribute('aria-label')&&!n.hasAttribute('aria-labelledby')))return
   const selects=Array.from(area.querySelectorAll('select'))
   if(selects.length>1||selects.some(n=>n.multiple||!visible(n)||!publicOperand(n)||
        n.options.length<2||n.options.length>16||Array.from(n.options).some(o=>!usable(o.label,30)||hasSecret(o.value))))return
   let line=inputs[0].parentElement
   while(line&&line!==area&&![...inputs,...selects].every(n=>line!.contains(n)))line=line.parentElement
   if(!line||!area.contains(line))return
   const expression=inlineExpression(line,inputs,selects[0],visible)
   if(!expression)return
   const slot=el instanceof HTMLSelectElement?'Operator':
    isButton?undefined:String.fromCharCode(65+inputs.indexOf(el as HTMLInputElement))
   return {group:expression,slot,area}
  }
  if(area.matches(landmark+',fieldset,article'))break
 }
}
function publicOperand(n:HTMLInputElement|HTMLSelectElement){
 const description=['id','name','aria-label','autocomplete','title','placeholder'].map(k=>n.getAttribute(k)).join(' ')+
   ' '+Array.from(n.labels??[]).map(label=>label.innerText).join(' ')
 return !n.form&&!n.matches(':disabled,[readonly],[aria-disabled=true]')&&
   (!n.autocomplete||n.autocomplete==='off')&&!protectedName(description)&&!harmful(description)&&!hasSecret(description)
}
function numericOperand(n:HTMLInputElement){
 return (n.type==='number'||n.type==='text'&&['decimal','numeric'].includes(n.inputMode))&&publicOperand(n)&&
   (!n.value||number.test(n.value.trim())&&!hasSecret(n.value))
}
function inlineExpression(line:HTMLElement,inputs:HTMLInputElement[],picker:HTMLSelectElement|undefined,visible:Visible){
 const parts:string[]=[]
 const walk=document.createTreeWalker(line,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT)
 let n:Node|null,seen=0
 while((n=walk.nextNode())){
  if(++seen>130)return
  if(n instanceof HTMLInputElement){
   const index=inputs.indexOf(n)
   if(index>=0)parts.push('['+String.fromCharCode(65+index)+']')
  }else if(n===picker)parts.push('[Operator]')
  else if(n.nodeType===Node.TEXT_NODE&&n.parentElement&&!n.parentElement.closest(excluded+',h1,h2,h3,p,[data-result]')){
   const text=n.textContent?.trim()
   if(text&&visible(n.parentElement))parts.push(text)
  }
 }
 const expression=usable(parts.join(' '),70)
 if(!expression||/\d/.test(expression)||!/[=×÷%+−*/]/.test(expression))return
 return expression
}

/** A conversion table can present each input unit as a radio in the first
 * column with a plain-text label and an initially empty output column. */
export function unitRow(el:HTMLInputElement,visible:Visible){
 if(el.type!=='radio'||!el.form||!el.name||protectedName(el.name))return
 const row=el.closest('tr')
 if(!row||row.cells.length!==3||!row.cells[0].contains(el))return
 const area=el.closest('fieldset')??el.form
 const actions=Array.from(area.querySelectorAll(buttons)).filter(visible)
 const labelText=area.querySelector('legend')?.innerText??''
 const amount=Array.from(area.querySelectorAll<HTMLInputElement>('input[type=number],input[type=text],input:not([type])'))
 if(actions.length!==1||!calculatorAction(actions[0])||amount.length!==1||
   !visible(amount[0])||amount[0].form!==el.form||amount[0].value&&!number.test(amount[0].value)||
   !/(?:\b(?:convert|conversion|converter)\b|换算|转换)/i.test(actionName(actions[0])+' '+labelText)||
   !usable(labelText||actionName(actions[0]),78)||el.closest('fieldset:disabled'))return
 const choices=Array.from(area.querySelectorAll<HTMLInputElement>('input[type=radio]'))
 if(choices.length<2||choices.length>30||choices.some(choice=>choice.name!==el.name||choice.form!==el.form))return
 const [,label,result]=Array.from(row.cells)
 if(label.colSpan!==1||label.rowSpan!==1||result.colSpan!==1||result.rowSpan!==1||
    !visible(label)||label.querySelector('input,select,textarea,button,a,table')||
    result.querySelector('input,select,textarea,button,a,table'))return
 const name=usable(label.innerText,44)
 if(!name||!/\p{L}/u.test(name)||/\d{4}/.test(name)||protectedName(name))return
 return {name,result}
}
function region(el:HTMLElement){
 const area=el.closest(landmark)
 const form=el.closest('form')
 const labelled=usable(form?.getAttribute('aria-label'))||usable(form?.querySelector('legend,h1,h2,h3,h4')?.textContent)
 const name=usable(area?.getAttribute('aria-label'))||usable(area?.querySelector(':scope > h1,:scope > h2,:scope > h3')?.textContent)
 const role=area?.getAttribute('role')||area?.tagName.toLowerCase()
 return {container:form??area,name:labelled||name||role}
}
function positions(elements:HTMLElement[],group?:string){
 const regions=elements.map(region)
 const names=regions.map(area=>area.name)
 if(names.every(Boolean)&&new Set(names).size===names.length)
  return names.map(name=>clean([name,group].filter(Boolean).join(' · '),70))
 // For repeated symmetric areas, distinguish only two well-separated copies.
 // Adjacent controls in the same form stay ambiguous.
 if(elements.length!==2||!regions[0].container||!regions[1].container||regions[0].container===regions[1].container)return
 const [a,b]=elements.map(el=>el.getBoundingClientRect())
 let sides:string[]
 if(Math.abs(a.top-b.top)>Math.max(130,2*a.height,2*b.height))
  sides=a.top<b.top?['Upper','Lower']:['Lower','Upper']
 else if(Math.abs(a.left-b.left)>Math.max(170,1.5*a.width,1.5*b.width))
  sides=a.left<b.left?['Left','Right']:['Right','Left']
 else return
 return sides.map((side,i)=>clean([side,group||names[i]].filter(Boolean).join(' · '),70))
}
export function distinguish(targets:Iterable<CurrentControl>,visible:Visible){
 const groups=new Map<string,CurrentControl[]>()
 for(const item of targets){
  const {role,label,group,hint,href}=item.control
  const key=JSON.stringify([role,label,group,hint,href?new URL(href).pathname:null]).toLowerCase()
  const bucket=groups.get(key)??[]
  bucket.push(item)
  groups.set(key,bucket)
 }
 for(const members of groups.values()){
  if(members.length<2||members.length>8)continue
  const elements=members.map(item=>item.element)
  const base=members[0].control.group
  const labels=positions(elements,base)
  if(!labels||new Set(labels).size!==labels.length)continue
  members.forEach((item,i)=>{
   item.control.group=labels[i]
   item.relocate=current=>{
    if(current!==base||!elements.every(visible))return
    return positions(elements,current)?.[i]
   }
  })
 }
}
