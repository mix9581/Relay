import {clean,harmful,hasSecret,protectedName} from './policy.js'

type Expression={group:string;fields:HTMLInputElement[];button:HTMLButtonElement;caption:string}
const action=/^(?:calculate|compute|convert|计算|换算)$/i
const mathWords=/^(?:what|is|are|the|an|of|from|to|and|for|in|by|between|percent|percentage|increase|decrease|change|difference|ratio|fraction|sum|product|average|mean|plus|minus|times|divided|equals?|calculate|compute|convert|value|result|initial|final|original|new|old|base|number|total|part|whole|rate|amount|x|y|z|a|b|c|d)$/i
const marker=/[%×÷=+−*/]|\b(?:percent(?:age)?|difference|ratio|fraction|sum|product|average|mean|plus|minus|times|divided)\b/i
const skip='script,style,noscript,textarea,select,button,output,[role=status],[aria-live],[hidden],[inert],[aria-hidden=true],svg,template'
const slot=(i:number)=>String.fromCharCode(65+i)
function visible(el:Element){
 const r=el.getBoundingClientRect()
 return r.width>=2&&r.height>=2&&r.right>0&&el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
  !el.closest('[hidden],[inert],[aria-hidden=true]')
}
function words(value:string){
 return value.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_\d]+/g,' ')
}
// Recognize just a literal unit glyph drawn inside a number field. Do not decode,
// load, execute or send the page's image to a remote service.
function percent(el:HTMLInputElement){
 const bg=getComputedStyle(el).backgroundImage
 return bg.length<1800&&/^url\("data:image\/svg\+xml(?:;utf-?8)?,\s*<svg\b[^<>]*>\s*<text\b[^<>]*>\s*(?:%|%25|&#37;)\s*<\/text>\s*<\/svg>"\)$/i.test(bg)&&
  !/display|visibility|opacity|transparent|style|hidden/i.test(bg)
}
export function expression(f:HTMLElement,fields:HTMLInputElement[]){
 const walker=document.createTreeWalker(f,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT)
 const parts:string[]=[]
 let index=0,seen=0,n:Node|null
 while((n=walker.nextNode())){
  if(++seen>110)return
  if(n===fields[index]){
   if(!(n instanceof HTMLInputElement)||!visible(n))return
   parts.push('['+slot(index++)+']')
   if(percent(n))parts.push('%')
  }else if(n.nodeType===Node.TEXT_NODE&&n.parentElement&&!n.parentElement.closest(skip)){
   const part=n.textContent?.trim()
   if(!part||!visible(n.parentElement))continue
   if(part.length>70||hasSecret(part)||harmful(part)||protectedName(part))return
   const normalized=clean(part,70)
   if(!/^[a-z\s%?!:.,()=×÷+\-−*/]+$/i.test(normalized)||
      normalized.match(/[a-z]+/gi)?.some(word=>!mathWords.test(word)))return
   parts.push(normalized)
  }
 }
 const text=parts.join(' ')
 if(index===fields.length&&text.length<=70&&marker.test(text))return text
}
function resultArea(area:Element|null){
 if(!(area instanceof HTMLElement)||!area.matches('output,div,span,p,[role=status]')||
    area.closest('[hidden],[inert],[aria-hidden=true]')||area.querySelector('a,input,select,textarea,form,[contenteditable],[role=button]'))return false
 const tag=words(area.id+' '+area.className)
 if(protectedName(tag)||harmful(tag)||
    !area.matches('output,[role=status]')&&!/\b(?:results?|output|answer)\b/i.test(tag))return false
 const buttons=area.querySelectorAll('button')
 // Some results add a copy affordance outside the form. Never expose that
 // action as the calculator. Its copied data must exactly mirror a number.
 if(!buttons.length)return true
 const value=area.innerText.trim(),copy=buttons[0]
 return buttons.length===1&&!copy.form&&!copy.innerText.trim()&&!hasSecret(value)&&
  /^[+-]?(?:\d{1,8}(?:\.\d+)?|\.\d+)%?$/.test(value)&&
  Object.entries(copy.dataset).some(([key,data])=>/^(?:copy|clipboard)(?:Text|Value)?$/i.test(key)&&data===value)
}
function caption(button:HTMLButtonElement,f:HTMLFormElement){
 if(button.name||button.value||button.innerText.trim()||
    button.matches('[aria-labelledby],[aria-describedby],[aria-description],[onclick],[popovertarget],[command]')||
    button.querySelector('a,iframe,script,foreignObject,image,[role=button],[onclick],use,text,[aria-labelledby],[aria-describedby],[aria-description]'))return
 const svg=button.querySelector('svg')
 if(!svg||button.children.length!==1||svg.parentElement!==button||button.querySelectorAll('svg').length!==1||!visible(svg))return
 const mark=words(button.className+' '+button.id)
 if(protectedName(mark)||harmful(mark.replace(/\b(calc(?:ulate|ulator)?|compute|convert) submit\b/gi,'$1')))return
 const labels=[button.title,button.getAttribute('aria-label'),svg.getAttribute('aria-label'),
  ...Array.from(svg.querySelectorAll('title,desc'),el=>el.textContent)]
  .map(t=>t?.trim()).filter((t):t is string=>!!t)
 if(labels.length)return labels.every(label=>action.test(label))?labels[0]:undefined
 // A bare pictogram needs both a calculator marker on the same control and
 // a dedicated result immediately following this formula.
 const area=Reflect.get(Element.prototype,'nextElementSibling',f) as Element|null
 if(/\b(?:calculator|compute|calculate|convert|converter)\b/i.test(mark)&&resultArea(area))return 'Calculate'
}
/** Descriptive evidence only. Callers must validate the form destination,
 * fields, hidden state and public heading with safeNumericPost separately. */
export function numericExpression(f:HTMLFormElement){
 const controls=Reflect.get(HTMLFormElement.prototype,'elements',f) as HTMLFormControlsCollection
 if(controls.length<3||controls.length>6)return
 const fields:HTMLInputElement[]=[]
 let button:HTMLButtonElement|undefined
 for(const control of Array.from(controls)){
  if(control instanceof HTMLInputElement){
   if(control.type==='hidden')continue
   if(!(control.type==='number'||control.type==='text'&&/^(?:decimal|numeric)$/.test(control.inputMode))||
      !/^[a-z]$/i.test(control.name)||!control.required||control.readOnly)return
   fields.push(control)
  }else if(control instanceof HTMLButtonElement&&control.type==='submit'&&!button)button=control
  else return
 }
 if(!button||!visible(button)||fields.length<2||fields.length>4||new Set(fields.map(c=>c.name)).size!==fields.length)return
 const label=caption(button,f)
 if(!label)return
 const group=expression(f,fields)
 if(group)return {button,fields,group,caption:label} satisfies Expression
}
export function mathLabels(form:HTMLFormElement,el:HTMLElement):{label:string;group:string}|undefined{
 const info=numericExpression(form)
 if(!info)return
 if(el===info.button)return {label:info.caption,group:info.group}
 const i=el instanceof HTMLInputElement?info.fields.indexOf(el):-1
 if(i>=0)return {label:slot(i),group:info.group}
}
