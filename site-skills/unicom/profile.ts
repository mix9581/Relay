import {choices,followUp,menuNames,periodAction,periodText,recentPeriods,actions,tasks,type UnicomAction,type UnicomPage} from './manifest.js'
import type {DockAction,DockState} from '../../ui/ServiceDock.js'
import {caption,fixed,one} from './dom.js'
import {invoiceRows,invoiceTab,invoiceType,onForm} from './invoice.js'
import {billPeriods,chosenPeriod} from './reader.js'
import {prioritize} from './discovery.js'

export type ServiceStatus=Pick<DockState,'notice'|'tone'|'busy'|'draft'>
export interface LiveContext {
 picked?:string
 intent?:UnicomAction
 intentAt?:number
 activeBill?:string
 discovered?:UnicomAction[]
 frequent?:UnicomAction[]
}
export function clickedBusiness(e:Event):UnicomAction|undefined{
 const el=e.target
 if(!e.isTrusted||!(el instanceof HTMLElement)||el.closest('input,textarea,select,[contenteditable],[data-relay-ui]'))return
 // Record only a known action ID, never a page excerpt or the clicked value.
 const raw=el.childElementCount?undefined:el.textContent?.trim()
 if(raw&&Object.hasOwn(choices,raw))return choices[raw]
}
function monthlyOptions(page:UnicomPage,previous:LiveContext){
 const [current,last]=recentPeriods()
 if(page==='statement'){
  const live=billPeriods(document),selected=chosenPeriod(document)
  const periods=live.length?live:recentPeriods()
  if(previous.activeBill&&previous.activeBill!==selected&&selected)previous.picked=selected
  if(selected)previous.activeBill=selected
  const value=previous.picked&&periods.includes(previous.picked)?previous.picked:
   selected??(periods.includes(last)?last:periods[0])
  return {value,periods}
 }
 if(page==='invoice'){
  const live=invoiceRows().map(r=>r.period)
  const years=new Set(live.map(row=>row.slice(0,4)))
  const otherYears=recentPeriods(new Date(),24).slice(1).filter(m=>Number(m.slice(0,4))>=Number(current.slice(0,4))-1&&!years.has(m.slice(0,4)))
  const periods=[...new Set([...live,...otherYears])]
  const value=previous.picked&&periods.includes(previous.picked)?previous.picked:live[0]??last
  return {value,periods}
 }
 const periods=recentPeriods().slice(1)
 return {value:previous.picked&&periods.includes(previous.picked)?previous.picked:last,periods}
}
export function toCard(action:UnicomAction,period?:string):DockAction{
 const spec=actions[action]
 const name=spec.label,hint='hint' in spec?spec.hint:undefined
 const stamp=period&&periodText(period)
 let label:string=name
 if(stamp&&periodAction(action))label=action==='invoice'?'帮我开'+stamp+'的月结发票':
  action==='bill'?'查'+stamp+'账单':'准备下载'+stamp+'账单'
 return {id:action,label,detail:hint,parameter:'parameter' in spec ? spec.parameter : undefined}
}
export const loggedOut=()=>!!one(fixed('.head_sign_in').filter(e=>/请登录/.test(e.innerText)))||!!caption('[ 请登录 ]')
export function describeService(page:UnicomPage,memory:LiveContext,state:ServiceStatus):DockState{
 const form=page==='invoice'&&onForm()
 const support=state.busy?undefined:toCard('support')
 if(form)return {
  title:'发票开具',context:'已到最终核对页，确认由你操作',actions:['fields','receiver','failure'].map(a=>toCard(a as UnicomAction)),
  more:[],support,...state
 }
 const {value,periods}=monthlyOptions(page,memory)
 let primary:UnicomAction[]=[...followUp[page]]
 let context: string=page==='home'?'用当前 Chrome 的联通登录状态办理':menuNames[page]+' · 只在本机处理'
 const intent=memory.intent&&Date.now()-(memory.intentAt??0)<120000?memory.intent:undefined
 if(page==='invoice'){
  const tab=invoiceTab(),type=invoiceType()
  if(tab&&type)context=tab+' · '+type
  if(tab==='已开发票')primary=['history','invoices','missing']
  else if(type==='实缴发票')primary=['paid','history','invoice']
  else if(type&&type!=='月结发票')primary=['history','missing','invoice']
  else if(tab&&!invoiceRows().length&&!state.busy)primary=['missing','quota','history']
 }else if(page==='statement'){
  if(value===recentPeriods()[0])primary=['bill','balance','data']
  if(caption('请选择下载方式'))context='已到下载选择页，未保存或发送'
 }else if(page==='usage'){
  const selected=one(fixed('.van-tab[aria-selected=true] .van-tab__text')
   .filter(el=>['语音','短信','流量'].includes(el.innerText.trim())))?.innerText.trim()
  if(selected&&['语音','短信','流量'].includes(selected)){
   context='正在看'+selected+'余量'
   primary=[choices[selected]!,...primary]
  }
 }else if(page==='home'&&loggedOut()){
  context='请先在联通官网登录，再继续办理'
 }else if(page==='home'&&memory.discovered?.length){
  primary=prioritize(primary,memory.discovered)
  context='已从官网菜单识别 '+memory.discovered.length+' 项服务'
 }
 // Explicit activity outranks personal habits. A form always keeps its own next steps.
 if(page==='home'&&!loggedOut()&&memory.frequent?.length){
  primary.unshift(...memory.frequent.filter(id=>tasks.includes(id)).slice(0,2))
 }
 if(intent&&page!=='invoice')primary.unshift(intent)
 const list=[...new Set([...primary,...tasks])]
 const showPicker=list.some(periodAction)
 return {
  title:page==='home'?'中国联通 · 快捷办理':menuNames[page],context,
  actions:list.slice(0,3).map(a=>toCard(a,value)),
  more:list.slice(3).map(a=>toCard(a,value)),support,...state,
  picker:showPicker?{label:'办理月份',value,options:periods.map(p=>({value:p,label:periodText(p)}))}:undefined
 }
}
