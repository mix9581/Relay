import type {Activity,Behavior,Facet} from './activity.js'
import type {WorkflowGroup,WorkflowKind} from './workflow.js'

// Only short control captions and public section headings qualify as context.
// A generic "submit", date or help link cannot start a business on its own.
const domains:[Activity,RegExp][]=[
 ['invoice',/发票|开票|开具票据|\binvoic(?:es?|ing)\b/i],
 ['report',/报表|导出报告|下载报告|\breports?\b/i],
 ['quote',/(?:云服务器|云资源|云主机|实例|配置)(?:价格|费用)?(?:估算|预估|估价|报价)|(?:估算|预估)(?:云资源|云主机|云服务器|实例|配置)(?:费用|价格)|(?:费用|价格)(?:估算器|计算器)|\b(?:cloud|server|instance) (?:pricing calculator|cost estimate)\b/i],
 ['eventSearch',/(?:筛选|过滤|查找|搜索|检索)(?:赛事|比赛|大赛|黑客松)|(?:赛事|比赛|大赛|黑客松)(?:筛选|过滤|搜索|检索)|\b(?:filter (?:events?|competitions?|contests?|hackathons?)|(?:event|competition|contest|hackathon) filters?)\b/i],
 ['server',/云服务器|云主机|云实例|计算实例|配置实例|虚拟机|实例规格|\b(?:cloud servers?|virtual machines?|compute instances?|instance type)\b/i],
 ['team',/团队|组队|战队|队伍|\bteams?\b/i],
 ['register',/比赛项目|参赛|赛事|报名|大赛|赛道|提交作品|\b(?:competition|hackathon|contest|event registration|register for|submit entry)\b/i],
 ['project',/(?<!比赛)项目|\bprojects?\b/i],
 ['workspace',/工作区|工作空间|\bworkspaces?\b/i],
 ['subscription',/选择套餐|订阅方案|套餐选择|套餐价格|套餐对比|版本对比|版本价格|\b(?:choose a plan|subscription plans?)\b/i],
 ['resource',/配置资源|资源配置|\bconfigure resources?\b/i],
 ['application',/提交申请|申请表|\bsubmit application\b/i],
 ['file',/导出文件|\bexport files?\b/i],
 ['integration',/配置集成|集成配置|\bconfigure integrations?\b/i],
 ['data',/筛选数据|数据筛选|\bfilter data\b/i]
]
const steps:[Facet,RegExp,Activity[]?][]=[
 ['period',/日期|时间范围|起止时间|开始时间|结束时间|周期|月份|本月|上月|\b(?:date|month|period|time range)\b/i,['report','invoice','data']],
 ['format',/格式|\b(?:csv|excel|xlsx?|pdf|format)\b/i,['report','file','data']],
 ['filter',/筛选|过滤|\bfilters?\b/i],
 ['tax',/抬头|纳税|税号|税务|开票资料|\btax\b/i,['invoice']],
 ['company',/单位|企业|公司|\bcompany\b/i,['invoice','application']],
 ['region',/区域|地域|地区|可用区|\b(?:region|zone)\b/i,['server','resource','quote']],
 ['spec',/机型|规格|算力|核数|内存|\b(?:ram|cpu|vcpu|instance type|memory)\b/i,['server','resource','quote']],
 ['image',/镜像|操作系统|\b(?:image|os)\b/i,['server','resource','quote']],
 ['disk',/磁盘|硬盘|云盘|存储|\b(?:storage|disk|volume)\b/i,['server','resource','quote']],
 ['network',/网络|带宽|公网|子网|安全组|\b(?:vpc|bandwidth|network|subnet)\b/i,['server','resource','quote']],
 ['cycle',/购买时长|使用时长|包年|包月|计费周期|\b(?:duration|billing cycle)\b/i,['server','resource','subscription','quote']],
 ['quantity',/数量|\bquantity\b/i],
 ['cost',/费用|价格|计费|\b(?:price|cost)\b/i],
 ['event',/赛道|赛事选择|选择赛事|比赛项目|\b(?:track|choose event)\b/i,['register']],
 ['member',/队员|队长|成员|\bmembers?\b/i],
 ['work',/作品|\bsubmission\b/i,['register','team']],
 ['type',/类型|种类|类别|\btype\b/i],
 ['options',/配置|参数|选项|\b(?:options|configuration)\b/i],
 ['review',/核对|预览|复核|\breview\b/i],
 ['details',/详情|名称|描述|简介|介绍|标题|\b(?:details|name|description|title)\b/i]
]
const direct=/^(?:立即|现在|确认|开始|重新|一键)?(?:提交|完成报名|报名参赛|参加比赛|导出|下载|开票|开具|申请开票|保存|创建|新建|加入|部署|应用配置|确认配置|发布)(?:项目|工作区|报表|报告|文件|发票|申请|报名|作品|团队|队伍|战队|云服务器|云主机|实例|配置|更改|修改|信息|申请表)?$|^(?:submit|export|download|save|create|join|deploy|issue|register)(?: (?:the |a )?(?:report|file|invoice|project|team|application|entry|changes|workspace|instance|server|configuration))?$/i
const special=[
 ['help',/帮助|操作指引|常见问题|如何|怎么|\b(?:help|faq|how to)\b/i],
 ['back',/^(?:返回|回退|上一步|上一页|重新选择|back|go back|previous(?: step)?)$/i],
 ['cancel',/^(?:取消|放弃|cancel|discard)$/i],
 ['retry',/^(?:重试|再试一次|重新提交|重新导出|retry|try again)$/i]
] as const
export const unsafeScreen=/密码|验证码|校验码|短信验证|登录|登入|注册账号|人机验证|身份验证|安全验证|\b(?:otp|captcha|log ?in|sign ?in|verification code|passcode|password)\b/i
export const businessDomain=(text:string):Activity|undefined=>domains.find(([,pattern])=>pattern.test(text))?.[0]
export function classifyBehavior(caption:string,heading:string,action:'click'|'edit'|'choose'|'invalid',last?:Behavior):Behavior|undefined{
 if(!caption||[caption,heading].some(t=>t.length>80||unsafeScreen.test(t)))return
 const named=businessDomain(caption),context=businessDomain(heading)
 const activity=named??context??(special.some(([,match])=>match.test(caption))?last?.activity:undefined)
 if(!activity)return
 const previous=last?.activity===activity?last:undefined
 const step=steps.find(([,pattern,list])=>(!list||list.includes(activity))&&pattern.test(caption))?.[0]
 const facet=step??previous?.facet??'entry'
 if(action==='invalid'&&previous)return {activity,facet,kind:'invalid'}
 if(action==='invalid')return
 if(action!=='click'){
  if(!step&&!named)return
  return {activity,facet:step??'details',kind:action==='choose'?'select':'fill'}
 }
 for(const [kind,match] of special)if(match.test(caption)){
  if(!named&&!previous&&!step)return
  return {activity,facet,kind}
 }
 // Browsing a calculator or an event list has no submit receipt. The
 // dedicated controls must independently verify a new result.
 if((activity==='quote'||activity==='eventSearch')&&direct.test(caption))return
 if(direct.test(caption)){
  if(!named&&!previous&&!/^(?:导出|开票|确认导出|确认开票|export|submit)$/i.test(caption))return
  const repeated=previous&&(previous.kind==='attempt'||previous.kind==='invalid')
  return {activity,facet:step??previous?.facet??'review',kind:repeated?'retry':'attempt'}
 }
 if(!step&&!named&&!(previous&&/^(?:下一步|继续|next|continue)$/i.test(caption)))return
 return {activity,facet:step??(named?'entry':facet),kind:'open'}
}

export function workflowBehavior(kind:WorkflowKind,axis?:WorkflowGroup['axis']):Behavior|undefined{
 if(kind==='plan')return {activity:'subscription',facet:'cost',kind:'open'}
 if(kind==='filter'){
  if(axis&&axis!=='filter')return
  return {activity:'eventSearch',facet:'filter',kind:axis?'select':'open'}
 }
 if(axis==='filter')return
 const facet:Facet=axis==='region'?'region':axis==='period'?'cycle':axis==='family'?'type':axis==='spec'?'spec':'cost'
 return {activity:'quote',facet,kind:axis?'select':'open'}
}
