import {harmful,hasSecret,permitURL,privateHeading,protectedName} from './policy.js'
import {numericExpression} from './math-labels.js'

/** A named control can hide even form.action, form.elements or form.id. */
export function formInfo(f:HTMLFormElement):{
 action:string;method:string;target:string;elements:HTMLFormControlsCollection;name:string;id:string
}{
 const native=HTMLFormElement.prototype
 return {
  action:Reflect.get(native,'action',f),method:Reflect.get(native,'method',f),
  target:Reflect.get(native,'target',f),elements:Reflect.get(native,'elements',f),
  name:Reflect.get(native,'name',f),id:Reflect.get(native,'id',f)
 }
}

const calculator=/\b(?:calculator|calculation|converter)\b|计算器|换算器/i
const results=/\b(?:calculator|calculation|converter|answer|results?|solve for)\b|计算器|换算器|计算结果|换算结果/i
const calculate=/^(?:calculate|compute|solve|convert|计算|换算)$/i
const submitName=/^(?:(?:calc(?:ulate)?|compute|solve|convert|计算|换算)(?:[_-]?(?:button|btn))?|action|operation|task)$/i
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/
const numericRole=/\b(?:[a-z]\d*|radius|angle|sides?|base|height|width|length|distance|area|perimeter|volume|mass|diameter|circumference|hypotenuse|degrees|scale|dimension|factor)\b|长|宽|高|半径|直径|角度|边长|面积|体积|数值/i
const choiceRole=/\b(?:units?|decimals?|precision|rounding|significant figures|solve for|calculate|calculation|given|dimensions?|scale|metric)\b|单位|计算|精度|小数|求解|保留/i
const prohibited=/\b(?:person|identity|profile|account|user|address|age|weight loss|patient|medical|health|dosage|financial|finance|tax|bank|invoice|donation|loan|mortgage|insurance|income|credit|debit|salary|balance|currency|phone|pin|card|payment|price|order|purchase|offer|contact|membership|shipping|transfer|reservation|subscription|cart|quantity|registration|coupon|message|delivery|booking|donate|birth)\b|身份|姓名|年龄|患者|医疗|诊断|药物|体重|账户|订单|注册|快递|开票|支付|金额|价格|财务|金融|贷款|转账|缴费|余额|留言|联系方式|收件/i
function suspect(text:string){
 const spaced=text.normalize('NFKC').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ')
 return hasSecret(text)||protectedName(text)||harmful(spaced)||prohibited.test(spaced)||privateHeading(spaced)||
  /\b(?:employee|appointment|customer|household|member|personal|applicant|beneficiary|policy|plan|package)\b|预约|个人信息|员工|客户|会员/i.test(spaced)
}
function shown(node:HTMLElement){
 return node.getClientRects().length>0&&node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
  !node.closest('[aria-hidden=true],[hidden],[inert]')
}
function roleText(node:HTMLInputElement|HTMLSelectElement|HTMLButtonElement){
 return [node.name,node.id,node.getAttribute('aria-label'),...Array.from(node.labels??[],l=>l.innerText)]
  .filter(Boolean).join(' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ')
}
function safeState(field:HTMLInputElement,choices:HTMLSelectElement[]){
 const {name,value}=field
 if(!value||value.length>32||suspect(name)||suspect(value))return false
 if(/^(?:action|operation|task)$/i.test(name))return /^(?:calc|calculate|compute|convert|solve)$/i.test(value)
 // Only a visible option's short, nonsecret mirror can act as previous calculation state.
 return choices.some(select=>select.name&&/^[\w.-]{1,24}$/.test(value)&&
  ['_last','_previous','_prev','_old'].some(s=>name===select.name+s)&&
  Array.from(select.options).some(opt=>opt.value===value&&!opt.disabled))
}

/** An icon-only calculation may distinguish neighboring forms by a short
 * numeric mode mirrored exactly in the owning form's static identifier. */
function calculatorMode(field:HTMLInputElement,id:string){
 const {name,value}=field
 return /^[a-z]{0,15}(?:calc|calculation|calculator|formula|equation)$/i.test(name)&&
  !suspect(name+' '+field.id)&&/^[1-9]\d?$/.test(value)&&id===name+value
}

/** Separate, deliberately narrow exception for public numeric calculators that render
 * results by posting back to the same page. Never authorizes a generic POST or Enter. */
export function safeNumericPost(f:HTMLFormElement):boolean{
 try{
  const {action,method,target,elements,id,name}=formInfo(f)
  if(method!=='post'||!f.isConnected||elements.length<2||elements.length>24||
     !(elements instanceof HTMLFormControlsCollection)||suspect(id+' '+name))return false
  const here=new URL(location.href)
  if(here.protocol!=='https:'||here.search||here.hash||permitURL(action,here.origin)!==here.href||
    (target||document.querySelector<HTMLBaseElement>('base[target]')?.target||'_self').toLowerCase()!=='_self'||
    Reflect.get(HTMLFormElement.prototype,'enctype',f)!=='application/x-www-form-urlencoded')return false
  const page=Array.from(document.querySelectorAll<HTMLElement>('h1,[role=heading][aria-level="1"]')).find(shown)
  if(!page||!calculator.test(page.innerText)||suspect(page.innerText))return false
  const body=Reflect.get(HTMLElement.prototype,'innerText',f) as string
  const formula=numericExpression(f)
  if(prohibited.test(body)||!results.test(body)&&!formula)return false
  if(formula){
   const attr=(key:string)=>Element.prototype.getAttribute.call(f,key)
   if(attr('aria-labelledby')||attr('aria-describedby')||suspect(['aria-label','title','class'].map(attr).join(' ')))return false
   const handler=attr('onsubmit')?.trim()
   if(handler&&!/^(?:return\s+)?(?:process|compute|calculate|evaluate|solve)(?:form|expression|calculation|numbers?)?\(this\);?$/i.test(handler))return false
  }
  if(Element.prototype.querySelector.call(f,'[role=button],[contenteditable]:not([contenteditable=false])'))return false
  // HTMLFormControlsCollection excludes image buttons, including external form associations.
  if(Array.from(document.querySelectorAll<HTMLInputElement>('input[type=image]')).some(c=>c.form===f))return false
  const hidden:HTMLInputElement[]=[],choices:HTMLSelectElement[]=[]
  let numbers=0,submits=0,resets=0
  for(const c of Array.from(elements)){
   if(!(c instanceof HTMLInputElement||c instanceof HTMLSelectElement||c instanceof HTMLButtonElement)||
      c.form!==f||!Node.prototype.contains.call(f,c)||c.matches(':disabled,[aria-disabled=true],[dirname],[formaction],[formmethod],[formtarget],[formenctype],[formnovalidate]'))return false
   if(c instanceof HTMLInputElement&&c.type==='hidden'){hidden.push(c);continue}
   if(!shown(c))return false
   if(c.type==='reset'){
    if(++resets>1||!/^(?:clear|reset|清除|重置)$/i.test((c.innerText||c.value).trim()))return false
    continue
   }
   const role=roleText(c)
   if(suspect([role,c.name,c.id,c.title,c.getAttribute('placeholder')].join(' '))||suspect(c.value)||
      !/^(?:|off)$/i.test(c.getAttribute('autocomplete')||''))return false
   if(c.type==='submit'){
    if(++submits>1||formula?.button!==c&&!calculate.test((c.innerText||c.value).trim())||c.matches('[onclick],[popovertarget],[command]'))return false
    // A button's displayed caption can differ from the operation it submits.
    if(c.name&&(!submitName.test(c.name)||!calculate.test(c.value)))return false
   }else if(c instanceof HTMLSelectElement){
    if(!choiceRole.test(role)||c.multiple||!c.name||!c.options.length||c.options.length>160||choices.length>=6)return false
    if(Array.from(c.options).some(o=>suspect(o.label)||suspect(o.value)||o.value.length>64||/[:/@<>]/.test(o.value)))return false
    choices.push(c)
   }else if(c instanceof HTMLInputElement&&(c.type==='number'||c.type==='text'&&/^(?:decimal|numeric)$/.test(c.inputMode))){
    if(!numericRole.test(role)||++numbers>8||!c.name||c.readOnly||c.value&&!decimal.test(c.value))return false
   }else return false
  }
  if(formula)return submits===1&&numbers===formula.fields.length&&hidden.length<=1&&hidden.every(h=>calculatorMode(h,id))
  return numbers>0&&submits===1&&hidden.length<=2&&new Set(hidden.map(h=>h.name)).size===hidden.length&&
   hidden.every(h=>safeState(h,choices))
 }catch{return false}
}
