import {expression} from './math-labels.js'
import {formInfo,safeNumericPost} from './numeric-form.js'
import {allowedClick,nonce,harmful,hasSecret,permitURL,privateHeading,protectedName} from './policy.js'

const calculator=/\b(?:calculator|calculation)\b|计算器|计算工具/i
const action=/^(?:calculate|compute|计算)$/i
const number=/^[+-]?(?:\d{1,8}(?:\.\d{0,12})?|\.\d{1,12})$/
const reserved=/^(?:elements|submit|requestSubmit|length|action|method|target|id|name|enctype|autocomplete|form|ownerDocument|isConnected|attributes)$/i
const privateTerms=/\b(?:profile|customer|subscriber|person|personal|bill(?:ing)?|bank|account|identity|address|employee|user|age|birthday|birth|health|medical|patient|dosage|tax|mortgage|loan|insurance|salary|balance|pin|card|price|quantity|shipping|donation|finance|financial|register|registration|reservation|booking|income|delivery|credit|contact|purchase|payment|checkout|invoice|message|member)\b|用户|身份|个人|账户|账单|支付|收款|转账|价格|快递|贷款|保险|工资|生日|年龄|体重|医疗|剂量|会员|客户|留言/i
const extra=[
 'a,area,iframe,object,embed,img,video,audio,svg,canvas,summary,form,textarea,select,output',
 '[hidden],[inert],[contenteditable],[role=button],[role=link],[role=checkbox],[role=option],[role=tab]',
 '[tabindex]:not(input,button),[onclick]:not(input[type=button],button[type=button]),[download],[form]',
 '[formmethod],[formaction],[formtarget],[formenctype],[formnovalidate],[popovertarget],[command]',
 '[aria-labelledby],[aria-describedby]'
].join(',')
const metadata=['name','id','title','class','placeholder','aria-label','aria-description','alt']
function suspect(s:string){
 const words=s.normalize('NFKC').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_\d-]+/g,' ')
 return harmful(words)||protectedName(s)||protectedName(words)||privateTerms.test(words)||hasSecret(s)||privateHeading(s)||
  /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(s)
}
function safeMetadata(el:HTMLElement){
 return metadata.every(attr=>!suspect(Element.prototype.getAttribute.call(el,attr)??''))
}
function visible(el:HTMLElement){
 const r=el.getBoundingClientRect()
 return r.width>=2&&r.height>=2&&r.right>0&&el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
  !el.closest('[hidden],[inert],[aria-hidden=true],[aria-disabled=true],dialog,[role=dialog],a,[contenteditable],[download]')
}
function buttonCaption(el:HTMLButtonElement|HTMLInputElement){
 const label=(el instanceof HTMLInputElement?el.value:el.innerText).trim()
 if(!action.test(label)||!allowedClick(label))return
 // Neither an accessible name nor a title can override a conflicting visible action.
 const aliases=[el.title,el.getAttribute('aria-label'),el.getAttribute('alt'),el.getAttribute('aria-description'),
  ...Array.from(el.labels??[],l=>l.innerText)]
 if(aliases.some(s=>s&&s.trim().toLowerCase()!==label.toLowerCase()))return
 if(el instanceof HTMLButtonElement&&(el.childElementCount||el.value&&el.value!==label))return
 return label
}

type Formula={fields:HTMLInputElement[];button:HTMLInputElement|HTMLButtonElement;output:HTMLInputElement;caption:string;group:string;area?:HTMLTableRowElement;answer?:string}
const ids=new WeakMap<Element,string>()
function identify(el:Element){
 if(!ids.has(el))ids.set(el,nonce())
 return ids.get(el)!
}
function groupTable(f:HTMLFormElement,controls:(HTMLInputElement|HTMLButtonElement)[]):Formula[]|undefined{
 const tables=f.querySelectorAll('table')
 if(tables.length!==1)return
 const [heading,...rows]=Array.from(tables[0].rows)
 if(!heading||!visible(heading)||heading.cells.length!==1||heading.querySelector('input,button')||
    !calculator.test(heading.innerText)||suspect(heading.innerText)||heading.innerText.length>80)return
 const list:Formula[]=[]
 const order:Element[]=[]
 for(const row of rows){
  if(!visible(row))return
  const cells=Array.from(row.cells)
  if(cells.length===1&&row===rows.at(-1)){
   const reset=cells[0].querySelector('input')
   if(!reset||reset.type!=='reset'||reset.hasAttribute('onclick')||reset.value&&!/^(?:reset|clear|重置)$/i.test(reset.value))return
   order.push(reset)
   continue
  }
  if(cells.length!==3||!cells.every(visible))return
  const [operands,result,run]=cells
  const fields=Array.from(operands.querySelectorAll('input'))
  const output=result.querySelector('input')
  const button=run.querySelector('input,button')
  if(!output||!(button instanceof HTMLButtonElement||button instanceof HTMLInputElement)||
     button.type!=='button'||run.innerText.trim()&&button instanceof HTMLInputElement||
     fields.length<2||fields.length>4||fields.some(c=>c.readOnly))return
  const caption=buttonCaption(button),group=expression(operands,fields)
  const answer=result.innerText.trim().replace(/\s+/g,' ')
  if(!caption||!group||/^(\[[A-D]\]\s*){2,4}%?$/.test(group)||
     !/^(?:answer|result|答案|结果)\s*:?(\s*%)?$/i.test(answer)||
     list.some(x=>x.group.replace(/\s/g,'').toLowerCase()===group.replace(/\s/g,'').toLowerCase()))return
  order.push(...fields,output,button)
  list.push({fields,button,output,caption,group,area:row,answer:answer.replace(/\s*:\s*/,' ').trim()})
 }
 if(list.length<2||list.length>4||order.length!==controls.length||order.some((c,i)=>c!==controls[i]))return
 return list
}

/** A POST declaration alone never makes an input editable. This recognizer only
 * covers a visible, closed arithmetic expression with no submit control. */
function formulas(f:HTMLFormElement):Formula[]|undefined{
 try{
  const {action,method,target,elements}=formInfo(f)
  if(method!=='post'||!(elements instanceof HTMLFormControlsCollection)||elements.length<4||elements.length>25||
     !f.isConnected||!safeMetadata(f)||f.matches('[onsubmit],[onclick],[aria-labelledby],[aria-describedby],[role=dialog],[role=search]')||
     !/^(?:off)?$/i.test(f.getAttribute('autocomplete')??'')||
     f.querySelector(extra)||Array.from(document.querySelectorAll<HTMLInputElement>('input[type=image]')).some(e=>e.form===f))return
  const here=new URL(location.href)
  if(here.protocol!=='https:'||here.search||here.hash||permitURL(action,here.origin)!==here.href||
     (target||document.querySelector<HTMLBaseElement>('base[target]')?.target||'_self').toLowerCase()!=='_self'||
     Reflect.get(HTMLFormElement.prototype,'enctype',f)!=='application/x-www-form-urlencoded')return
  const heading=Array.from(document.querySelectorAll<HTMLElement>('h1,[role=heading][aria-level="1"]')).find(visible)
  const multi=elements.length>=8
  if(!multi&&!calculator.test(heading?.innerText||document.title)||suspect(document.title)||suspect(heading?.innerText??'')||
     document.querySelector('input[type=password],input[autocomplete="one-time-code"],input[autocomplete^="cc-"]'))return
  const all:(HTMLInputElement|HTMLButtonElement)[]=[]
  const fields:HTMLInputElement[]=[]
  let button:HTMLInputElement|HTMLButtonElement|undefined,output:HTMLInputElement|undefined
  for(const el of Array.from(elements)){
   if(!(el instanceof HTMLInputElement||el instanceof HTMLButtonElement)||el.form!==f||!Node.prototype.contains.call(f,el)||
      !visible(el)||!safeMetadata(el)||reserved.test(el.name)||reserved.test(el.id)||el.matches(':disabled,[dirname],[role],[list]')||
      !/^(?:off)?$/i.test(el.getAttribute('autocomplete')??'')||hasSecret(el.value)||
      Array.from(el.labels??[]).some(label=>!f.contains(label)||suspect(label.innerText)))return
   all.push(el)
   if(multi&&(el.type==='button'||el.type==='reset'))continue
   if(el.type==='button'){
    if(button)return
    button=el
   }else{
    if(!(el instanceof HTMLInputElement)||!['text','number'].includes(el.type)||el.matches('[onclick],[onchange],[oninput]')||
       !/^(?:numeric|decimal|text)?$/i.test(el.inputMode))return
    if(el.readOnly){
     if(output&&!multi||el.value&&!number.test(el.value.trim().replace(/%$/,'')))return
     output=el
    }else{
     if(el.value&&!number.test(el.value))return
     fields.push(el)
    }
   }
  }
  if(multi)return groupTable(f,all)
  if(!button||!output||fields.length<2||fields.length>4)return
  const caption=buttonCaption(button)
  const group=caption&&expression(f,fields)
  // A lone unit after two unlabelled boxes does not tell us their relationship.
  if(caption&&group&&(!/^(\[[A-D]\]\s*){2,4}%?$/.test(group)))return [{fields,button,output,caption,group}]
 }catch{return}
}

export function localFormula(f:HTMLFormElement){return formulas(f)?.[0]}
function specific(f:HTMLFormElement,el:HTMLElement){
 return formulas(f)?.find(row=>row.button===el||row.output===el||el instanceof HTMLInputElement&&row.fields.includes(el))
}
export function localFormulaControl(f:HTMLFormElement,el:HTMLElement):{label:string;group:string;operand:boolean;output:boolean;area?:HTMLElement;rows?:import('../shared/protocol.js').AmountRow[]}|undefined{
 const info=specific(f,el)
 if(!info)return
 const index=el instanceof HTMLInputElement?info.fields.indexOf(el):-1
 const output=info.output===el,operand=index>=0
 const label=el===info.button?info.caption:output?'Result':operand?String.fromCharCode(65+index):undefined
 if(!label)return
 const base={label,group:info.group,operand,output}
 if(!info.area||!info.answer)return base
 const rows=el===info.button?[{key:identify(info.area)+identify(info.output),value:info.output.value.trim(),
  item:info.answer,heading:'',label:info.answer}]:undefined
 return {...base,area:info.area,rows}
}

/** Suppress unexpected synchronous submit events during a single local gesture.
 * Never alter the user's next click or retry an action with an unknown outcome. */
export function protectLocalEdit<T>(el:HTMLElement,operation:()=>T):T{
 const f=(el instanceof HTMLInputElement||el instanceof HTMLButtonElement)?el.form:null
 if(!f||formInfo(f).method!=='post'||safeNumericPost(f))return operation()
 const info=specific(f,el)
 if(!info||info.button!==el&&(!(el instanceof HTMLInputElement)||!info.fields.includes(el)))
  throw Error('计算区域已经变化，请重新核对。')
 let attempted=false
 const prevent=(event:SubmitEvent)=>{
  if(event.target!==f)return
  attempted=true
  event.preventDefault()
  event.stopImmediatePropagation()
 }
 window.addEventListener('submit',prevent,true)
 try{
  const result=operation()
  if(attempted)throw Error('计算按钮尝试提交表单，已停止。请查看原网页。')
  return result
 }finally{window.removeEventListener('submit',prevent,true)}
}
