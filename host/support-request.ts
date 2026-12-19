import type {InsightInput,HelpTag} from '../shared/insights.js'
import type {TrailItem} from '../shared/protocol.js'
import type {SupportLog} from './local-insights.js'
import {reportDownload,reportWords} from './report-request.js'

/** Classify locally at the time of the help gesture. Free text, control
 * labels, form values and result lines never enter the reporting store. */
export function classifyTopic(s:string):InsightInput['intent']{
 s=s.normalize('NFKC').replace(/\s+/g,' ').trim()
 // A request to report a defect uses "report" as a verb.
 if(/\breport(?:ing)? (?:an? |the )?(?:bug|defect)s?\b/i.test(s))return 'testing'
 if(reportWords.test(s))return reportDownload(s)?'export':'metrics'
 if(/费用估算|费用预估|估算费用|核对按量费用明细|价格计算器|\b(?:cost estimat(?:e|or|ion)|pricing calculator)\b/i.test(s))return 'cost'
 // Prefer specific workflows over generic words such as "plan" or "guide".
 if(/回归测试|测试(?:计划|用例|套件|执行|管理)|关联缺陷|缺陷(?:复测|跟踪)|\b(?:regression test(?:s|ing)?|test (?:plans?|cases?|suites?|runs?)|bug tracking)\b/i.test(s)||
    /缺陷|用例|\b(?:bugs?|defects?)\b/i.test(s)&&/复测|回归验证|\b(?:retest|re-test|verify the fix)\b/i.test(s))return 'testing'
 if(/迭代(?:计划|规划|排期|看板|管理)|(?:创建|启动|结束|关闭)(?:新|本次)?迭代|\bsprint (?:planning|backlog|board|review)\b|\b(?:create|start|close|plan) (?:a |the )?(?:next |new )?sprint\b/i.test(s)||
    /迭代|冲刺|\b(?:sprints?|iterations?)\b/i.test(s)&&
    /待办|需求|工作项|用户故事|敏捷|排期|移入|排入|\b(?:scrum|backlog|work items?|user stor(?:y|ies)|tasks?|issues?)\b/i.test(s))return 'iteration'
 if(/发票|开票|\binvoic(?:es?|ing)\b/i.test(s))return 'invoice'
 if(/[账帐]单|查[账帐]|对[账帐]|(?:费用|扣费|消费)明细|\b(?:billing (?:history|details|statements?|records?)|account statements?|(?:view|check|download|review) (?:my |the )?bills?)\b/i.test(s))return 'billing'
 if(/招聘|应聘|安排面试|面试(?:邀请|安排|反馈|官)|\b(?:hiring|recruit(?:ment|ing)|job interviews?|interview (?:feedback|invitation|schedule))\b/i.test(s)||
    /候选人|简历|岗位|职位|\b(?:candidates?|applicants?)\b/i.test(s)&&/面试|复试|初试|录用|\binterviews?\b/i.test(s))return 'hiring'
 if(/发起(?:多人|批量|在线)?签署|电子签(?:署|约|名)|签署(?:人|流程|顺序|合同|协议|文件)|(?:合同|协议|文件)(?:的)?签署|\b(?:e-signatures?|electronic signatures?|(?:document|contract) signing|sign (?:an? |the )?(?:contract|agreement|document)|(?:request|collect) (?:an? )?signatures?)\b/i.test(s))return 'signing'
 if(/定价|收费|价格|资费|多少钱|套餐|费用|计费|\b(?:price|pricing|costs?|fees?|plans?)\b/i.test(s))return 'cost'
 if(/文档|指南|教程|手册|接入|\b(?:docs?|documentation|guides?|tutorial|manuals?)\b/i.test(s))return 'document'
 if(/产品|商品|能力|云服务|方案|场景|型号|支持什么|\b(?:products?|capabilities|platform|solutions?)\b/i.test(s))return 'product'
 if(/筛选|过滤|范围|条件|排序|\b(?:filters?|sort|refine)\b/i.test(s))return 'filter'
 if(/搜索|查询|检索|查阅|查找|查一下|搜一下|查个|\b(?:look up|lookup|search|query|find)\b/i.test(s))return 'lookup'
 if(/新手|入门|开始|第一次|初次|\b(?:start|first time|begin)\b/i.test(s))return 'start'
 if(/服务|客服|办理|咨询|人工|售后|\b(?:services?|support|assistance)\b/i.test(s))return 'service'
 return s.trim()?'function':'other'
}
function friction(s:string,items:TrailItem[],method:InsightInput['method']):InsightInput['difficulty']{
 if(items.at(-1)?.kind==='invalid'||/报错|填错|填不|无法填写|无效|不通过|校验(?:失败|未通过)|\b(?:invalid|error|rejected|validation failed)\b/i.test(s))return 'validation'
 if(/外语|翻译|看不清|看不懂|英文|中文|大字|读屏|键盘|\b(?:translate|larger text|accessibility|keyboard|language)\b/i.test(s))return 'accessible'
 if(/下一步|接下来|然后呢|点错|继续|\b(?:what next|next step|continue)\b/i.test(s))return 'next'
 if(/重复|再次|每次|每天|再来|再帮|经常|\b(?:often|again|repeat|daily)\b/i.test(s))return 'repeat'
 if(method==='point'||/入口|找不到|怎么找|在哪|哪里|哪儿|哪个按钮|\b(?:where|which button|locate)\b/i.test(s))return 'find'
 if(method==='guide'||/怎么|怎样|如何|帮我|不会|步骤|操作说明|\b(?:how|steps?|instructions?)\b/i.test(s))return 'use'
 return 'other'
}

export type HelpRequest={
 bind:(caseId:string,intent?:'document')=>void
 result:(outcome:InsightInput['outcome'],tag?:HelpTag,topic?:string,corrections?:number)=>void
 finish:(failed?:'unconfirmed'|'stopped')=>void
}
export function assistance(log:SupportLog,origin:string,page:string,steps:TrailItem[],method:InsightInput['method'],message:string,tag?:HelpTag,notify?:(input:InsightInput)=>void):HelpRequest|undefined{
 const confirmedAt=method==='run'||method==='guide'?Date.now():undefined
 const ticket=log.ticket(origin)
 if(ticket===undefined&&!notify)return
 const input:InsightInput={page,method,context:steps.map(({kind})=>({kind})),intent:classifyTopic(message),
   difficulty:friction(message,steps,method),outcome:'unconfirmed',tag}
 const download=reportDownload(message)
 let written=false,caseId:string|undefined
 return {
  bind(id,intent){
   if(written||caseId)return
   caseId=id
   // Keep the original difficulty, but never credit the business described by a help article.
   if(intent)input.intent=intent
  },
  result(outcome,ref,title,corrections){
   input.outcome=outcome
   if(ref)input.tag=ref
   if(title&&['other','function'].includes(input.intent)){
    input.intent=classifyTopic(title)
    if(download&&input.intent==='metrics')input.intent='export'
   }
   if(corrections)input.corrections=corrections
  },
  finish(failed){
   if(written)return
   written=true
   if(failed)input.outcome=failed
   if(ticket!==undefined)log.record(origin,ticket,input,caseId,confirmedAt)
   notify?.(input)
  }
 }
}
