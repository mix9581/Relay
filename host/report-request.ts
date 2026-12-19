import type {Skill} from '../core/types.js'
import {norm} from '../core/observe.js'
import {periodKey} from '../shared/report.js'

// Map a requested period to one literal from the verified menu. A missing,
// ambiguous or unsupported option must never degrade into the page default.
const time=/(?:最近|过去|近|前|上|这)?\s*\d{1,4}\s*(?:个月|个月内|天|日|月|年|周)|上个?月|这个月|本月(?:至今)?|今天|今日|昨天|昨日|今年|本年|上周|本周|上年|去年|本季度|上季度|\b(?:(?:last|past|previous|next)\s+\d{1,4}\s+(?:days?|months?|years?|weeks?)|last month|previous month|this month|month to date|this year|year to date|today|yesterday|last week|this week|last year)\b/giu
const refusal=/不要|不[是要想]|别(?:再|帮|选)?|不用|不需要|取消|除了|对比|比较|或者|两份|分别|各自|\b(?:except|not|cancel|neither|instead|compare|both|versus|or|without)\b/i
const unrelated=/分组|来自|来源|按(?:国家|地区|城市|渠道|来源|设备|日|周|月)|明细|筛选|过滤|转化|留存|支付|发票|账单|营收|销售|收入|员工|工资|订单|邮件|发送给|发给|结算|合同|客户名单|项目|(?:^|\b)(?:filter|breakdown|group by|country|revenue|conversion|income|invoice|billing|sales|send|email|customer|order|salary|payroll)\b/i
const unsupported=/xlsx?|excel|pdf|xml|pptx?|json|csv|飞书|网盘|邮箱|钉钉|详情|国家|地区|省份|城市|渠道|定时|定期|每天|每周|每月|每年|自动发送|\b(?:scheduled?|daily|weekly|monthly|quarterly|region|city|channel|detail|to my)\b/i
const otherTime=/(?:上|下|本|这|前|最近|过去|近|往前|每|第|[一二三四五六七八九十百两\d])\s*(?:[零一二三四五六七八九十百两\d]+)?个?(?:季度?|星期|礼拜|周|年|月|天|日)|[自指]定(?:义)?(?:日期|区间|时间)|20\d\d[-/.]\d|\b(?:last|previous|this|next|past)\s+(?:\w+\s+)?(?:weeks?|quarters?|months?|years?|days?)\b/i
const explain=/如何|怎么|哪(?:里|些)|教程|介绍|意思|区别|支持|有没有|可不可以|能不能|是否|为什么|吗[?？。]?$|\b(?:how|can i|why|where|what|tutorial|help page)\b/i
export const reportWords=/报表|指标|访问(?:报表|统计|数据|指标|概况|量|报告|次数|分析|时长)|访客(?:人数|数|量)?|统计周期|网站流量|浏览量|跳出率|统计(?:数据|摘要)|\b(?:reports?|analytics|metrics?|stats|statistics|visitors?|visits?|page ?views?|bounce rate|visit duration|views per visit|site traffic)\b/i
export const exportWords=/导出|下载|\b(?:export|download)\b/i
const view=/查看|查询|看看|只看|看一下|看下|帮我查|显示|核对|\b(?:show|check|view|get|see)\b/i
const noFile=/(?:不(?:需要|用)?|无需)\s*(?:导出|下载)(?:报表|文件)?|\b(?:without (?:downloading|exporting)|(?:no|do not|don't|never) (?:download|export))\b/i
const correction=/^(?:(?:麻烦你?|请)?(?:帮我)?(?:把|将)?(?:周期)?(?:改为|改成|换为|换成|换到|切换到?|调整为|调整到|设为|设置为)|(?:please )?(?:change|switch|set)(?: the period)? to (?:the )?)\s*/i
const alternate=/(?:上|下|本|这|前|最近|过去|近|往前|第|[一二三四五六七八九十百两\d])\s*[零一二三四五六七八九十百两\d]*个?(?:季度|星期|礼拜|周|年|月|天|日)|\b(?:last|previous|this|next|past) (?:\d+ )?(?:weeks?|quarters?|months?|years?|days?)\b/i
const periods=new RegExp(time.source+'|'+alternate.source,'giu')
const onePeriod=new RegExp('^(?:'+periods.source+')$','iu')
const range=/20\d\d[-/.]\d{1,2}[-/.]\d{1,2}\s*(?:到|至|~|to)\s*20\d\d[-/.]\d{1,2}[-/.]\d{1,2}/i
const terms=new RegExp([reportWords,view,exportWords].map(r=>r.source).join('|'),'giu')
const phrasing=/麻烦你?|请|帮我|给我|替我|我要|我想|查一下|查查|一下|的|和|与|并|把|将|按|网站|站点|原站|独立|总|每次访问|平均|统计|汇总|数据|\b(?:please|help|me|the|a|for|of|and|only|just|site|web|website|unique|total|data|summary)\b/gi

export function reportDownload(text:string):boolean{
 const q=norm(text)
 return exportWords.test(q)&&!noFile.test(q)&&!refusal.test(q)
}
function requestText(text:string){
 const q=norm(text)
 if(!view.test(q))return q
 const read=q.replace(noFile,' ')
 return exportWords.test(read)?q:read
}
/** Only a single period can carry a previous action through an edit. */
export function reportPeriodEdit(text:string):boolean{
 const q=norm(text).replace(correction,'').replace(/[。.!]$/,'').trim()
 return onePeriod.test(q)&&!/^(?:第|下|前|上|这)\s*\d/.test(q)
}
// A date alone cannot identify the business. Reject unrecognized words
// even if the visitor report is already open or the text includes "report".
function reportOnly(q:string){
 return !q.replace(correction,'').replace(range,' ').replace(periods,' ').replace(terms,' ').replace(phrasing,' ').replace(/[\s,.!。]/g,'')
}
type Bound={values:Record<string,string>;reselect:string[]}
export function reportChoice(s:Skill,text:string):Bound|undefined{
 if(s.workflow?.kind!=='report'||s.fields.length!==1)return
 const field=s.fields[0],q=requestText(text)
 const matches=[...q.matchAll(time)]
 const reset={values:{},reselect:[field.id]}
 const rest=q.replace(time,' ')
 if(unsupported.test(q)||otherTime.test(rest))return reset
 if(!matches.length)return exportWords.test(q)&&!explain.test(q)?reset:undefined
 if(matches.length!==1||refusal.test(q)||unrelated.test(q)||noFile.test(q)||!reportOnly(rest)||
   /[\d零一二三四五六七八九十百]\s*(?:天|周|日|年|个月)|\d/.test(rest))return reset
 const literal=norm(matches[0][0]).replace(/^过去/,'近').replace(/^这个月$/,'本月')
 const bare=/^\d+\s*天$/.test(literal)&&(reportPeriodEdit(q)||view.test(q)||exportWords.test(q))
 const key=periodKey(bare?'近'+literal:literal)
 const options=field.choices?.filter(c=>key&&periodKey(c)===key)
 return options?.length===1?{values:{[field.id]:options[0]},reselect:[]}:reset
}
export function reportRequest(s:Skill,text:string,active:boolean){
 if(s.workflow?.kind!=='report')return
 const q=requestText(text),download=reportDownload(q)
 if(unrelated.test(q)||unsupported.test(q)||explain.test(q)||refusal.test(q)||noFile.test(q)||!reportOnly(q))return
 const named=reportWords.test(q),reading=view.test(q)||/我要|我想/.test(q)
 if(!active&&(!named||!download&&!reading))return
 const bound=reportChoice(s,q)
 if(!named&&!reportPeriodEdit(q)&&!(bound&&(download||reading)))return
 if(!bound&&!download&&!reading)return
 return {download,bound:bound??{values:{},reselect:[]}}
}

// Only an explicit reference to the visible report can supply its period.
// Plain "export report" still asks the user to choose a reporting period.
const currentZh=/^(?:那|那就|就)?(?:请|麻烦你?)?(?:帮我|给我|替我)?(?:把|将)?(?:导出|下载|查看|看看|只看|核对)?(?:一下)?(?:当前(?:页面|页|显示的|选中的|选的|的)?|刚才(?:我)?(?:选中|选好|选|勾选)的|刚刚(?:我)?选的|现在(?:选中|选|显示)的|本页(?:的|显示的)?|这(?:一)?份|这个)(?:这(?:一)?份|这个|的)?(?:周期|时间段|期间|范围)?(?:的)?(?:访客|访问|流量|网站)?(?:数据|统计|指标|报表|报告|统计报表|统计数据)?(?:导出|下载|查看|核对)?(?:一下|来|出来)?[。.!！]?$/u
const currentEn=/^(?:please )?(?:export|download|view|show|check) (?:me )?(?:this|(?:the )?(?:current|on-screen|selected|visible)) (?:one|report|stats|statistics|metrics|period|period's report|visitor report|traffic report)[.!]?$/i
export function currentReportAction(text:string){
 const q=norm(text)
 if(!currentZh.test(q)&&!currentEn.test(q))return
 const verbs=q.match(/导出|下载|查看|看看|只看|核对|\b(?:export|download|view|show|check)\b/gi)
 if(verbs?.length===1)return exportWords.test(verbs[0])?'export':'metrics'
}
