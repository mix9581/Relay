import {periodText,servicePage,validPeriod,type UnicomRequest,type ServiceResult} from './manifest.js'
import {allowedClick,caption,done,drawAttention,fixed,one,stop,until,visible} from './dom.js'

export const invoiceQuestions={
 missing:'为什么我找不到要开的发票？',
 quota:'为什么我还有可开票额度，但是没有发票可以开具？',
 failure:'开发票提示开票失败如何处理？'
} as const
export const onForm=()=>servicePage(location.href)==='invoice'&&location.hash.split('?')[0]==='#/tomakeinvoice'
const hasDetails=()=>onForm()&&!!caption('抬头类型')&&!!caption('发票抬头')&&!!caption('接收方式')&&!!caption('确认')
const busy=()=>fixed('.van-loading,[aria-busy=true]').length>0
const stillOnList=()=>servicePage(location.href)==='invoice'&&!onForm()
const tabs=()=>fixed('.tab-box > div').filter(el=>['未开发票','已开发票'].includes(el.innerText.trim()))
// The two tabs keep the same class names. The active tab has the colored
// background and white text, even when previous rows are still on screen.
export function invoiceTab(){
 const items=tabs()
 const selected=one(items.filter(el=>{
  const css=getComputedStyle(el)
  return css.color==='rgb(255, 255, 255)'&&css.backgroundColor!=='rgb(255, 255, 255)'&&css.backgroundColor!=='rgba(0, 0, 0, 0)'
 }))
 return selected?.innerText.trim()
}
export function invoiceType(){return one(fixed('.options .checknoicetype'))?.innerText.trim()}
function currentYear(){return one(fixed('.van-dropdown-menu__title .van-ellipsis'))?.innerText.trim().match(/^(20\d{2})年$/)?.[1]}
export function invoiceRows(){
 if(!stillOnList()||invoiceTab()!=='未开发票'||invoiceType()!=='月结发票')return []
 const year=currentYear()
 return fixed('.message .invoicedate > span').flatMap(el=>{
  const parts=/^月结\s*(20\d{2})年(0?[1-9]|1[0-2])月$/.exec(el.innerText.trim())
  if(!parts||parts[1]!==year)return []
  return [{el,period:parts[1]+'-'+parts[2].padStart(2,'0')}]
 })
}
async function chooseYear(period:string,signal:AbortSignal){
 if(currentYear()===period.slice(0,4))return true
 const selector=one(fixed('.van-dropdown-menu__title .van-ellipsis'))
 if(!selector||!currentYear()||!allowedClick(selector,signal))return false
 const choice=await until(signal,()=>one(fixed('.van-dropdown-item__option .van-cell__title span',period.slice(0,4)+'年')),1800)
 if(!choice||!allowedClick(choice,signal))return false
 return !!await until(signal,()=>currentYear()===period.slice(0,4)&&!busy()&&!fixed('.van-dropdown-item__option').length)
}
async function openQuestion(name:string,signal:AbortSignal){
 const text=await until(signal,()=>caption(name))
 const item=text?.closest<HTMLElement>('[aria-expanded]')
 if(!text||!item||!visible(item))return stop('当前页没有找到这条原站解答。')
 if(item.getAttribute('aria-expanded')!=='true'&&!allowedClick(text,signal))return stop('未展开原站解答。')
 const opened=await until(signal,()=>item.isConnected&&item.getAttribute('aria-expanded')==='true',2000)
 if(!opened)return stop('请在原站「常见问题」中查看这条说明。')
 drawAttention(item)
 return done('已展开联通原文，具体条件以页面说明为准。')
}

export async function invoiceSkill({action,period}:UnicomRequest,signal:AbortSignal):Promise<ServiceResult>{
 if(onForm()){
  if(!await until(signal,hasDetails,3200))return stop('当前不是已识别的发票详情页，请核对原站。')
  if(action==='fields'||action==='receiver'){
   const target=caption(action==='fields'?'发票抬头':'接收方式')
   if(target)drawAttention(target)
   return done(action==='fields'?'请核对抬头类型、发票抬头、税号、项目、金额和接收方式。未提交。':'在原站核对电子邮箱和接收号码，最终确认由你操作。')
  }
  return stop('已有开票表单，已保留当前填写内容。请在原页面核对。')
 }
 if(!await until(signal,()=>stillOnList()&&tabs().length===2&&invoiceTab()&&!busy()))
  return stop('暂未读到发票列表，请在联通页面检查登录状态。')
 if(action==='missing'||action==='quota'||action==='failure')return openQuestion(invoiceQuestions[action],signal)
 const history=action==='history'
 const name=history?'已开发票':'未开发票'
 const oldRows=invoiceTab()!==name?fixed('.message .invoicedate, .message .invoicedate > span'):[]
 const priorEmpty=invoiceTab()!==name?caption('未找到任何已开票信息'):undefined
 if(invoiceTab()!==name){
  const tab=one(tabs().filter(el=>el.innerText.trim()===name))
  if(!tab||!allowedClick(tab,signal)||!await until(signal,()=>invoiceTab()===name&&!busy()))return stop('没有切换到「'+name+'」，请在原页核对。')
 }
 if(history){
  const result=await until(signal,()=>!busy()&&invoiceTab()===name&&
    (!priorEmpty&&caption('未找到任何已开票信息')||fixed('.message .invoicedate').some(el=>!oldRows.includes(el))))
  if(!result)return stop('已切换到已开发票，未能确认有可查看的记录。')
  return done(caption('未找到任何已开票信息')?'已查询，当前年份和类型没有已开发票。':'已打开已开发票列表，未下载或发送。')
 }
 const type=action==='paid'?'实缴发票':'月结发票'
 if(invoiceType()!==type){
  const target=one(fixed('.options > div',type))
  if(!target||!allowedClick(target,signal))return stop('没有找到相应的发票类型。')
 }
 const ready=await until(signal,()=>!busy()&&invoiceTab()===name&&invoiceType()===type&&currentYear())
 if(!ready)return stop('未能确认当前发票类型，请核对原站。')
 if(action==='paid')return done('已切换到实缴发票，请按实际支付记录选择。')
 if(action==='invoices')return done('已打开月结发票列表，未申请开票。')
 if(action!=='invoice'||!validPeriod(period))return stop('请先选择要办理的月份。')
 if(!await chooseYear(period,signal))return stop('当前页面没有这一年份的可选入口。')
 const row=await until(signal,()=>!busy()&&one(invoiceRows().filter(r=>r.period===period&&!oldRows.includes(r.el))),4600)
 if(!row)return stop(periodText(period)+'未找到唯一的可开记录。可查看「为什么找不到要开的发票？」。')
 // The month caption opens the form directly. Never click the row checkbox,
 // 下一步, 确认, or any submit control, even if navigation takes time.
 if(!stillOnList()||!allowedClick(row.el,signal))return stop('页面已经变化，未继续开票。')
 if(!await until(signal,hasDetails))return stop('已选择月份，未核实开票详情。请查看原站提示，未点确认。')
 return done('已打开'+periodText(period)+'的开票表单，请核对抬头和接收方式。未提交。')
}
