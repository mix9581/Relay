import {actReport} from './report-action.js'
import {clickWorkflow} from './workflow-choices.js'
import type {BrowserStep,Mode,Control} from '../shared/protocol.js'
import {performEmbedded} from './embedded-units.js'
import {guidedOnly,allowControl,allowedClick,assertPublicValue,harmful,hasSecret,permitURL} from './policy.js'
import {localFormulaControl,protectLocalEdit} from './local-formula.js'
import {formInfo,safeNumericPost} from './numeric-form.js'
import {notifyNumericEdit,optionEntries,publicUnitPair} from './options.js'
import {fillPassive} from './passive-transform.js'
import {publicTerm} from './public-search.js'
import {iconQuery} from './search-icon.js'
import {armTextResult,fillTextInput} from './text-tools.js'
import {type CurrentPage,type CurrentControl,resolveFresh,visible,confirmListing,dedicatedSearch,formOf} from './observe.js'

export function reveal(el:HTMLElement){
 const r=el.getBoundingClientRect()
 if(r.top<24||r.bottom>innerHeight-24||r.left<0||r.right>innerWidth)
  el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
}

/** Coordinates must identify the exact observed semantic target. No guessing across overlays. */
function hit(el:HTMLElement,p:BrowserStep['point'],radio?:HTMLInputElement){
 const r=el.getBoundingClientRect()
 const x=p?.x??((Math.max(0,r.left)+Math.min(innerWidth,r.right))/2)
 const y=p?.y??((Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2)
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<r.left||x>r.right||y<r.top||y>r.bottom)
   throw Error('图像中的目标位置已改变。请重新观察。')
 const top=document.elementFromPoint(x,y)
 if(!top||top!==el&&!el.contains(top))throw Error('目标当前被遮挡。请先关闭遮挡内容。')
 const actionable=top.closest('a[href],button,input,select,[role=link],[role=button]')
 if(actionable&&actionable!==el&&actionable!==radio&&!actionable.contains(el))
   throw Error('目标位置有不同的操作，请核对后继续。')
 return {x,y}
}
function fieldChange(el:HTMLElement){
 el.dispatchEvent(new Event('input',{bubbles:true,composed:true}))
 el.dispatchEvent(new Event('change',{bubbles:true}))
}
function enter(el:HTMLInputElement,control:Control){
 const form=el.form
 if(form){
  const meta=formInfo(form)
  if(meta.method!=='get')throw Error('只能执行当前站点的只读查询。')
  permitURL(meta.action,location.origin)
  const submits=Array.from(meta.elements).filter((item):item is HTMLButtonElement|HTMLInputElement=>
   (item instanceof HTMLInputElement||item instanceof HTMLButtonElement)&&item.type==='submit'&&visible(item)&&!item.disabled)
  const first=submits[0]
  const label=first&&(first.getAttribute('aria-label')||first.getAttribute('title')||
    (first instanceof HTMLInputElement?first.value:first.innerText))
  if(first&&(first.hasAttribute('formmethod')||first.hasAttribute('formaction')||first.hasAttribute('formtarget')||
     (label?!allowedClick(label)&&!dedicatedSearch(form,first,label):!iconQuery(el,first,control,visible))))throw Error('尚未确认表单用途，请手动选择查询按钮。')
  if(!first&&!el.matches('[type=search],[role=searchbox]')&&!form.matches('[role=search]')&&
     !/^(?:q|query|search|keyword)$/i.test(el.name))throw Error('这个字段不能自动回车。')
  HTMLFormElement.prototype.requestSubmit.call(form,first)
 }else if(el.matches('[type=search],[role=searchbox]')||el.closest('[role=search]')){
  const init={key:'Enter',code:'Enter',bubbles:true,cancelable:true,composed:true}
  el.dispatchEvent(new KeyboardEvent('keydown',init))
  el.dispatchEvent(new KeyboardEvent('keyup',init))
 }else throw Error('没有找到可确认的查询表单。')
}
function checkPeers(snapshot:CurrentPage,el:HTMLElement){
 const f=formOf(el)
 for(const node of snapshot.targets.values()){
  if(!['textbox','select','search','number','checkbox','radio'].includes(node.control.role)||node.control.risky||node.control.disabled)continue
  if(formOf(node.element)!==f)continue
  resolveFresh(snapshot,snapshot.page.revision,node.control.ref)
 }
}
export function act(snapshot:CurrentPage|undefined,revision:string,step:BrowserStep,mode:Mode){
 if(step.ref.startsWith('rp-')){
  if(!snapshot?.report||snapshot.page.revision!==revision||mode!=='semantic'||step.kind!=='click'||
    Object.keys(step).length!==2||step.ref==='rp-export')throw Error('学习时仅限切换统计周期和查看菜单。')
  return actReport(snapshot.report,step.ref,false)
 }
 if(step.ref.startsWith('wk-'))return clickWorkflow(snapshot,revision,step,mode,reveal,hit)
 if(snapshot&&guidedOnly(snapshot.page,step.ref))throw Error('这个区域只允许逐项指引。')
 const node=resolveFresh(snapshot,revision,step.ref)
 const {element:el,control}=node
 allowControl(control)
 if(node.searchPair){
  const {input,button}=node.searchPair
  if(step.record||!(el===input&&step.kind==='fill'&&typeof step.value==='string'&&publicTerm(step.value)||
     el===button&&step.kind==='click'&&step.value===undefined&&publicTerm(input.value)))
   throw Error('请填写公开关键词，并使用同一搜索区内的查询按钮。')
 }
 if(control.embedded){
  if(mode!=='semantic'||!snapshot?.units)throw Error('嵌入换算器仅支持控件模式。')
  return performEmbedded(snapshot.units,step)
 }
 checkPeers(snapshot!,el)
 if(mode!=='semantic'&&mode!=='visual')throw Error('未知执行方式。')
 let target=step.point
 if(mode==='visual'){
  // The model saw the previous frame. Never follow a control that has moved since.
  const before=snapshot?.targets.get(step.ref)?.control.rect
  const after=control.rect
  if(!before||!after||Math.abs(before.x-after.x)>3||Math.abs(before.y-after.y)>3||
     Math.abs(before.width-after.width)>3||Math.abs(before.height-after.height)>3)
    throw Error('图像中的目标位置已改变。请重新观察。')
  target??={x:before.x+before.width/2,y:before.y+before.height/2}
 }else reveal(el)
 const p=hit(el,mode==='visual'?target:undefined)
 return protectLocalEdit(el,()=>applyAction(el,control,node,step,mode,p))
}
function applyAction(el:HTMLElement,control:Control,node:CurrentControl,
 step:BrowserStep,mode:Mode,p:{x:number;y:number}){
 switch(step.kind){
  case 'click': {
   if(!['button','link','checkbox','radio','option','tab'].includes(control.role))throw Error('操作类型已变化。')
   if(control.role==='link'){
    if(!node.rawHref)throw Error('没有可安全打开的链接。')
    permitURL(node.rawHref,location.origin)
    if(step.record)confirmListing(el,step.record)
    // In background practice tabs an SPA transition can depend on a paint
    // that Chromium defers until the user activates the tab. Open the visible
    // plain link once, as a normal browser navigation, inside the practice tab.
    const url=new URL(node.rawHref)
    const practiceLink=document.hidden&&el instanceof HTMLAnchorElement&&
      !url.hash&&!url.search&&url.pathname!==location.pathname&&
      !el.matches('[onclick],[onmousedown],[onpointerdown],[role=button],[role=tab],[aria-expanded],[aria-controls]')
    if(control.inPlace||practiceLink){location.assign(node.rawHref);break}
   }
   armTextResult(el)
   if(mode==='visual'){
    el.dispatchEvent(new MouseEvent('click',{bubbles:true,composed:true,cancelable:true,view:window,
     button:0,detail:1,clientX:p.x,clientY:p.y}))
   }else el.click()
   break
  }
  case 'fill': {
   if(el instanceof HTMLTextAreaElement&&control.multiline&&control.role==='textbox'){
    if(control.autoText){
     if(!fillPassive(el,step.value,mode==='visual'))throw Error('文字工具已变化，未执行。')
     break
    }
    fillTextInput(el,step.value,mode==='visual')
    fieldChange(el)
    break
   }
   assertPublicValue(step.value)
   if(!(el instanceof HTMLInputElement)||!['number','search','textbox'].includes(control.role))throw Error('只能填写公开查询条件。')
   if(el.form&&!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(step.value)&&
      Array.from(formInfo(el.form).elements).some(f=>f instanceof HTMLSelectElement&&publicUnitPair(f)))
    throw Error('单位换算框只接受普通数字。')
   if(el.form&&formInfo(el.form).method==='post'&&((!safeNumericPost(el.form)&&!localFormulaControl(el.form,el)?.operand)||control.role!=='number'||
     !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(step.value)))throw Error('这个计算框只接受普通数字。')
   if(el.maxLength>=0&&step.value.length>el.maxLength)throw Error('填写内容超过页面长度限制。')
   if(control.role==='number'){
    const n=Number(step.value)
    if(!step.value.trim()||!Number.isFinite(n)||(control.min!=null&&n<control.min)||(control.max!=null&&n>control.max))
     throw Error('数值不符合页面范围。')
   }
   if(mode==='visual'&&['text','search'].includes(el.type))el.setRangeText(step.value,0,el.value.length,'end')
   else {
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set
    if(!setter)throw Error('无法在此页填写。')
    setter.call(el,step.value)
   }
   if(el.value!==step.value)throw Error('页面没有保留输入值，请自行核对。')
   fieldChange(el)
   if(control.role!=='search')notifyNumericEdit(el)
   break
  }
  case 'select': {
   assertPublicValue(step.value)
   if(!(el instanceof HTMLSelectElement)||control.role!=='select'||!control.choices?.includes(step.value)||harmful(step.value))
    throw Error('选项无效或有风险，请手动选择。')
   const options=optionEntries(el).filter(o=>o.name===step.value).map(o=>o.opt)
   if(options.length!==1||hasSecret(options[0].value)&&!publicUnitPair(el))throw Error('选项信息不明确，请在页面选择。')
   if(mode==='visual')options[0].selected=true
   else el.selectedIndex=options[0].index
   fieldChange(el)
   break
  }
  case 'enter': {
   if(!(el instanceof HTMLInputElement)||!['textbox','number','search'].includes(control.role))throw Error('只能在可用查询输入框回车。')
   if(hasSecret(el.value))throw Error('查询内容可能含有个人信息。')
   enter(el,control)
   break
  }
  default:throw Error('操作暂不支持。')
 }
}
