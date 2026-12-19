import {ArrowRight,Copy,History,MessageCircleQuestion} from 'lucide-react'
import type {UiState} from '../shared/protocol.js'
import {periodKey} from '../shared/report.js'
import {explicitRequest} from '../shared/task-commands.js'
import {busy,copyText,type Common,type Send,type View} from './Common.js'
import {currentMeter} from './Metered.js'

export function contextIntent(input:string){
 const q=explicitRequest(input)
 if(/^(?:我卡住了|我需要帮助|卡住了|i['’]m stuck|i need help)$/.test(q))return 'request'
 if(/^(?:(?:帮我)?接着办|继续处理|continue with relay|continue this task)$/.test(q))return 'continue'
 if(/^(?:复制交接摘要|交接给客服|copy handoff(?: summary)?)$/.test(q))return 'handoff'
 if(/^(?:不相关|关闭建议|not relevant|dismiss suggestion)$/.test(q))return 'dismiss'
 if(/^(?:预览当前配置|核对当前配置|preview current configuration)$/.test(q))return 'selectedEstimate'
 if(/^(?:预览当前筛选|preview current filters)$/.test(q))return 'selectedFilter'
 if(/^(?:沿用当前条件|reuse current selection)$/.test(q))return 'selectedConditions'
 if(/^(?:预览当前导出|预览这份导出|预览当前报表导出|preview selected export)$/.test(q))return 'selectedExport'
 if(/^(?:只看这份指标|预览当前指标|preview selected metrics)$/.test(q))return 'selectedMetrics'
 if(/^(?:预览常办事项|预览第\s*[1一]\s*项(?:常办事项)?|preview usual task(?: 1)?)$/.test(q))return 'habit'
 if(/^(?:预览第\s*[2二]\s*项(?:常办事项)?|preview usual task 2)$/.test(q))return 'habit2'
 if(/^(?:预览第\s*[3三]\s*项(?:常办事项)?|preview usual task 3)$/.test(q))return 'habit3'
 if(/^(?:预览本月导出|preview this month['’]s export)$/.test(q))return 'monthExport'
}
export type ContextAction=NonNullable<ReturnType<typeof contextIntent>>
export function contextReady(s:UiState){
 return s.connected&&!s.localOnly&&!busy(s)&&!s.background&&!s.handoff&&!s.selected&&!s.receipt&&!s.insights&&
  !s.focus&&!s.locator&&!s.answer&&!s.prompt&&(s.phase==='idle'||s.phase==='ready')
}
/** One explicit opening may span connection and a remount under the actual site key. */
export function contextOpening(explicit:boolean){
 if(!explicit)return
 let consumed=false
 return (s:UiState,view:View)=>{
  if(consumed||!s.connected)return
  consumed=true
  if(view==='home'&&contextReady(s))return {kind:'contextHelp',action:'preview'} as const
 }
}
export async function copyContext(summary:string,current:()=>boolean,send:Send){
 const copied=!!summary.trim()&&await copyText(summary)
 if(!current())return
 if(copied)send({kind:'contextHelp',action:'handoff'})
 return copied
}
function habits(s:UiState){
 return s.activityEnabled&&s.habit?[s.habit,...s.habit.others??[]].slice(0,3):[]
}
export function usualTask(s:UiState,index=0){
 const id=habits(s)[index]?.id
 return s.settings.remote&&id?s.skills.find(item=>item.id===id&&item.status==='ready'&&!item.offPage):undefined
}
/** Plain ordinals follow the first visible list. An explicit service or
 * operation still belongs to the main task list. */
export function habitOrdinal(s:UiState,input:string){
 if(!contextReady(s)||s.contextHelp||!s.activityEnabled||!s.habit?.others?.length)return
 const item=explicitRequest(input).match(/^(?:(?:帮我)?(?:打开|选择|查看|选)第?|(?:open|choose) )([一二两三1-3])(?:项|个|条)?$/u)
 if(!item)return
 const index=(Number(item[1])||'零一二三'.indexOf(item[1].replace('两','二')))-1
 if(usualTask(s,index))return (['habit','habit2','habit3'] as const)[index]
}
export function monthExportPreview(s:UiState){
 if(!contextReady(s))return
 const options=habits(s),index=options.findIndex(h=>h.monthExport)
 if(index<0||options.filter(h=>h.monthExport).length!==1)return
 const task=usualTask(s,index),offer=s.contextHelp
 if(!task||task.workflow!=='report'||task.canExport!==true||task.fields.length!==1||
    offer&&(offer.finished||offer.selectedPeriod!=='export'||offer.task?.id!==task.id))return
 const field=task.fields[0]
 if(field.kind!=='select'||field.choices?.filter(label=>periodKey(label)==='month').length!==1)return
 if(s.skills.filter(item=>item.status==='ready'&&item.workflow==='report'&&!item.offPage).length!==1)return
 return {kind:'contextHelp',action:'monthExport'} as const
}
export function ContextHelp({s,t,act,manage,manualCopy,copying}:Pick<Common,'s'|'t'>&{
 act:(action:ContextAction)=>void;manage:()=>void;manualCopy?:boolean;copying?:boolean
}){
 if(!contextReady(s)||!s.contextHelp&&s.activityEnabled===undefined)return null
 const offer=s.contextHelp,usual=habits(s),monthly=monthExportPreview(s)
 const price=offer?.currentMeter&&!offer.finished&&!s.meter?.review?currentMeter(s)?.quote:undefined
 const options=['habit','habit2','habit3'] as const
 const report=offer?.selectedPeriod&&!offer.finished&&s.activityEnabled&&s.settings.remote?
  s.skills.find(k=>k.id===offer.task?.id&&k.status==='ready'&&k.workflow==='report'):undefined
 const reuse=offer?.reuseSelection&&s.activityEnabled&&s.settings.remote&&
  s.skills.some(k=>k.id===offer.task?.id&&k.status==='ready'&&!k.offPage&&k.workflow===offer.reuseSelection)?offer.reuseSelection:undefined
 const file=report?.canExport&&offer?.selectedPeriod==='export'
 return <section className="continuation" aria-label={t('接着处理','Continue a task')}>
  {s.activityDevelopment&&<small>{t('本机开发实测 · 非客户数据','Development run · No customer data')}</small>}
  {s.activitySandbox&&<small>{t('本机隔离开发数据','Local sandbox data')}</small>}
  {offer?<div className="next-help">
   <div className="row">
    <small>{offer.confidence==='observed'?t('根据刚才的操作','From your last steps'):t('你可能想问','You might be asking')}</small>
    <button className="link muted" onClick={()=>act('dismiss')}>{t('不相关','Not relevant')}</button>
   </div>
   <h3 dir="auto">{offer.task&&offer.question.includes('，')?offer.question.slice(offer.question.indexOf('，')+1):offer.question}</h3>
   {price&&<b>{t('原站当前价格','Current site price')} · {price.hours}{t(' 小时',price.hours===1?' hour':' hours')} · <bdi>{price.total}</bdi></b>}
   <small dir="auto">{offer.reason}</small>
   {offer.alternative&&<small dir="auto">{offer.alternative}</small>}
   {offer.currentMeter?null:reuse?<small>{reuse==='estimate'?t('只试算费用，不会购买。','Estimate only. No purchase.'):t('只查询，不会报名。','Search only. No registration.')}</small>:
    report?<small>{t('先核对周期，确认后才会操作。','Review the period before confirming.')}</small>:offer.task&&<small>{t('先核对，再决定是否执行','Review before running')} · <bdi>{offer.task.title}</bdi></small>}
   <div className="actions">
    {offer.currentMeter?price&&<button className="button primary" onClick={()=>act('continue')}>
     {t('预览当前费用','Preview current cost')}<ArrowRight/>
    </button>:reuse?<button className="button primary" onClick={()=>act(reuse==='estimate'?'selectedEstimate':'selectedFilter')}>
     {reuse==='estimate'?t('预览当前配置','Preview current configuration'):t('预览当前筛选','Preview current filters')}<ArrowRight/>
    </button>:report?<>{file&&<button className="button primary" onClick={()=>act('selectedExport')}>{t('预览这份导出','Preview selected export')}<ArrowRight/></button>}
     <button className={'button'+(file?'':' primary')} onClick={()=>act('selectedMetrics')}>{t('预览当前指标','Preview selected metrics')}</button>
    </>:!offer.finished&&<button className="button primary" onClick={()=>act('continue')}>{t('帮我接着办','Continue with Relay')}<ArrowRight/></button>}
    <button className="button" disabled={copying} onClick={()=>act('handoff')}><Copy/>{t('复制交接摘要','Copy handoff')}</button>
   </div>
   {monthly&&<>
    <small>{usual.find(h=>h.monthExport)?.basis}</small>
    <button className="link" onClick={()=>act('monthExport')}>{t('预览本月导出','Preview this month’s export')}<ArrowRight/></button>
   </>}
   {manualCopy?<><small role="alert">{t('未能复制，请手动选取摘要。没有发送。','Copy failed. Select the summary manually. Nothing was sent.')}</small>
    <pre dir="auto">{offer.summary}</pre></>:
    <small>{t('摘要只复制到剪贴板，由你决定发给谁。','Only copied to your clipboard. You choose who to share it with.')}</small>}
  </div>:<div className="row">
   <button className="link" onClick={()=>act('request')}><MessageCircleQuestion/>{t('我卡住了','I’m stuck')}</button>
   {s.activityEnabled!==undefined&&<button className="link muted" onClick={manage}><History/>{t('本站记忆','Site memory')} · {s.activityEnabled?t('开','On'):t('关','Off')}</button>}
  </div>}
  {!offer&&usual.map((habit,index)=><div className="usual-task" key={habit.id??'summary'}>
   <b dir="auto">{habit.title}</b>
   <small dir="auto">{habit.basis}</small>
   {habit.monthExport&&monthly&&<>
    <small>{t('本月也要导出报表吗？每次下载前都需确认。','Export a report for this month too? Each download requires confirmation.')}</small>
    <button className="link" onClick={()=>act('monthExport')}>{t('预览本月导出','Preview this month’s export')}<ArrowRight/></button>
   </>}
   {usualTask(s,index)&&<button className="link" onClick={()=>act(options[index])}>
    {usual.length===1?t('预览常办事项','Preview usual task'):t('预览第 '+(index+1)+' 项','Preview usual task '+(index+1))}<ArrowRight/></button>}
  </div>)}
 </section>
}
