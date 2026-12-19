import {meterDuration} from '../shared/metered.js'
import {businessGoal} from '../core/business-study.js'
import type {Skill} from '../core/types.js'
import {eventFilterTitle,eventTerms} from '../shared/workflow.js'
import {reportWords} from './report-request.js'

/** Explicitly naming a new business beats an old form or a model suggestion.
 * A short field correction without a business still belongs to the form. */
export function workflowTopic(text:string){
 if(meterDuration(text))return 'meter'
 const requested=businessGoal(text)
 if(requested&&requested!=='blocked')return requested.kind
 if(/发票|开票|账单|登录|注册|签署|盖章|印章|航班|天气|\b(?:invoices?|billing|bills?|log ?in|sign up|signatures?|weather|flights?)\b/i.test(text))return 'other'
 if(reportWords.test(text))return 'report'
 if(eventTerms.test(text))return 'filter'
 if(/云主机|云服务器|虚拟机|实例规格|\b(?:cloud servers?|virtual machines?)\b/i.test(text))return 'estimate'
 if(/套餐|版本价格|版本年费|版本月费|\b(?:subscription plans?|plans?|pricing tiers?)\b/i.test(text))return 'plan'
}
export function compatibleGoal(s:Skill,text:string,topic=workflowTopic(text)){
 const kind=s.workflow?.kind
 if(!kind)return true
 if(topic&&topic!==kind)return false
 if(kind==='filter'&&eventTerms.test(text)&&!eventFilterTitle(s.title))return false
 return true
}
