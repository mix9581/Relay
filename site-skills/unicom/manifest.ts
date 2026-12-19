import type { SiteAction, SiteResult } from '../contract.js'

// A taught journey contains clean public entry points and the vocabulary of
// the visible menu. Never attach a captured URL, input value or account to it.
const client='https://imgxx.client.10010.com/'
export const routes={
 home:'https://www.10010.com/wt_service_web/index.html#/',
 invoice:client+'dianzifapiaowt2024/index.html#/',
 statement:client+'wodezhangdanwt2025/index.html#/',
 usage:client+'yuliangchaxunsfwt/index.html#/',
 balance:client+'shengyuhuafeiwt2024/index.html#/',
 tariff:client+'wodetaocanwt2024/index.html#/',
 orders:'https://iservice.10010.com/e4/miniservice/query/bookedBusiness.html',
} as const
export const orderFrame='https://img.client.10010.com/yidingyewuwt/index.html'
const orderDocuments=new Set([orderFrame,client+'yidingyewuwt/index.html'])
export type UnicomPage=keyof typeof routes
export const serviceOrigins=[...new Set([...Object.values(routes),orderFrame].map(r=>new URL(r).origin+'/*'))]
const pathIndex=new Map(Object.entries(routes).map(([name,url])=>[url.split('#')[0],name as UnicomPage]))
// The public homepage may render in place or redirect into the service hall.
pathIndex.set('https://www.10010.com/','home')
export function servicePage(raw?:string):UnicomPage|undefined{
 if(!raw)return
 try{
  const url=new URL(raw)
  if(url.username||url.password||url.protocol!=='https:')return
  const page=pathIndex.get(url.origin+url.pathname)
  if(page==='invoice'&&url.hash.split('?')[0]==='#/tomakeinvoice')return page
  if(url.hash&&url.hash!=='#/'&&!url.hash.startsWith('#/?'))return
  return page
 }catch{return}
}
export function isOrderFrame(raw?:string){
 if(!raw)return false
 try{
  const url=new URL(raw)
  return !url.username&&!url.password&&orderDocuments.has(url.origin+url.pathname)&&
   (!url.hash||url.hash==='#/'||url.hash.startsWith('#/?'))
 }catch{return false}
}
export const menuNames={
 invoice:'电子发票',statement:'我的账单',balance:'剩余话费',usage:'余量查询',tariff:'我的套餐',orders:'已订业务'
} satisfies Record<Exclude<UnicomPage,'home'>,string>
export const actions={
 invoice: { page:'invoice', label:'准备月结发票', action:'run', success:'review', hint:'选中一个月，停在开票确认前', parameter:'month' },
 invoices: { page:'invoice', label:'查看可开发票', action:'run', success:'opened', hint:'打开未开发票列表' },
 paid: { page:'invoice', label:'查看实缴发票', action:'run', success:'opened', hint:'按实际支付额查询' },
 history: { page:'invoice', label:'查看已开发票', action:'run', success:'opened' },
 missing: { page:'invoice', label:'为什么找不到要开的发票？', action:'ask', success:'opened' },
 quota: { page:'invoice', label:'有额度，为什么不能开票？', action:'ask', success:'opened' },
 failure: { page:'invoice', label:'开票失败怎么办？', action:'ask', success:'opened' },
 fields: { page:'invoice', label:'检查开票前要核对的项目', action:'guide', success:'opened', localOnly:true },
 receiver: { page:'invoice', label:'指给我看接收方式', action:'guide', success:'opened', localOnly:true },
 bill: { page:'statement', label:'帮我查账单', action:'run', success:'verified', parameter:'month' },
 download: { page:'statement', label:'准备下载账单', action:'run', success:'review', hint:'停在保存至本地或发送邮箱的选择页', parameter:'month' },
 balance: { page:'balance', label:'查剩余话费', action:'run', success:'verified' },
 data: { page:'usage', label:'查剩余流量', action:'run', success:'verified' },
 voice: { page:'usage', label:'查剩余语音', action:'run', success:'verified' },
 sms: { page:'usage', label:'查剩余短信', action:'run', success:'verified' },
 plan: { page:'tariff', label:'查看我的套餐', action:'run', success:'opened' },
 subscribed: { page:'orders', label:'查看已订业务', action:'run', success:'opened' },
 packages: { page:'orders', label:'查看套餐产品', action:'run', success:'opened' },
 extras: { page:'orders', label:'查看增值业务', action:'run', success:'opened' },
 features: { page:'orders', label:'查看功能产品', action:'run', success:'opened' },
 support: { page:'home', label:'打开通通客服', action:'help', success:'prepared', hint:'不会发送消息或排队' },
} as const satisfies Record<string,SiteAction & {page:UnicomPage}>
export type UnicomAction=keyof typeof actions
export const isAction=(a:unknown):a is UnicomAction=>typeof a==='string'&&Object.hasOwn(actions,a)
export const periodAction=(a:UnicomAction)=>'parameter' in actions[a]
export const validPeriod=(s:unknown):s is string=>typeof s==='string'&&/^20\d\d-(0[1-9]|1[012])$/.test(s)
export const periodText=(s:string)=>s.slice(0,4)+'年'+Number(s.slice(5))+'月'
export function recentPeriods(now=new Date(),count=13){
 const local=new Date(+now+8*3600*1000)
 return Array.from({length:count},(_,i)=>new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth()-i,1)).toISOString().slice(0,7))
}
export interface UnicomRequest {action:UnicomAction;period?:string}
export type ServiceResult=SiteResult
export function parseRequest(v:unknown):UnicomRequest|undefined{
 if(!v||typeof v!=='object'||!('action' in v)||!isAction(v.action))return
 const action=v.action
 if(periodAction(action)){
  if(!('period' in v)||!validPeriod(v.period))return
  return {action,period:v.period}
 }
 return {action}
}
export const followUp:Record<UnicomPage,readonly UnicomAction[]>={
 home:['bill','invoice','data'],
 invoice:['invoice','history','missing'],
 statement:['download','bill','invoice'],
 usage:['data','voice','sms'],
 balance:['bill','data','invoice'],
 tariff:['subscribed','data','voice'],
 orders:['extras','packages','features']
}
export const tasks:UnicomAction[]=['bill','download','invoice','history','paid','balance','data','voice','sms','plan','subscribed','extras','packages','features','missing','quota','failure']
export const choices:Partial<Record<string,UnicomAction>>={
 '我的账单':'bill','查往月账单':'bill','余量查询':'data','查流量':'data','电子发票':'invoice','未开发票':'invoice',
 '已开发票':'history','我的套餐':'plan','查套餐':'plan','剩余话费':'balance','已订业务':'subscribed',
 '实缴发票':'paid','月结发票':'invoice','语音':'voice','短信':'sms','流量':'data','下载账单':'download',
 '发票开具':'invoice','查话费余额':'balance','查已订业务':'subscribed','常见问题':'missing'
}
