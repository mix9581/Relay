import {comparePlans} from '../core/plan-check.js'
import {norm} from '../core/observe.js'
import type {Params,Skill} from '../core/types.js'
import {hasSecret,harmful} from '../shared/policy.js'

const plans=/各?套餐|版本|资费|定价|付费方案|\b(?:plans?|pricing|tiers?|packages?)\b/i
const pricing=/容量|存储|空间|每月|每年|年付|月付|费用|价格|限额|上限|年费|月费|多少钱|成员|人数|组织数量|席位|配额|价钱|资费|定价|对比|比较|\b(?:allowance|cost|prices?|pricing|members?|compare|seats?|limits?)\b/i
const other=/付款|开通|续费|签署|开票|发票|下单|试用|升级|降级|折扣|优惠|申请|充值|账单|退订|订单|销户|公司名称|联系|不要|别|不用|取消|个人|历史|能否|购买|买|帮我选|推荐|怎么算|怎么|如何|\b(?:order|discount|subscribe|payment|cancel|invoice|recommend|upgrade|not|trial)\b/i
// Never select a plan from a number, guessed entitlement or fuzzy brand.
export function planChoice(s:Skill,text:string,active=false):{values:Params;reselect:string[]}|undefined{
 if(s.workflow?.kind!=='plan')return
 const q=norm(text),field=s.fields[0],names=field?.choices?.slice(1)
 if(!names?.length||!q||hasSecret(q)||harmful(q)||other.test(q)||/\d/.test(q))return
 const hasName=(choice:string)=>{
  const word=norm(choice)
  if(!/^[a-z]/.test(word))return q.includes(word)
  return q.split(/[^a-z\d+.-]+/i).includes(word)
 }
 const matches=names.filter(hasName)
 if(!matches.length&&!plans.test(q)&&!(active&&pricing.test(q)))return
 const all=/全部|所有|各个|各版|各套|对比|比较|对照|\b(?:all|compare)\b/.test(q)
 if(!active&&!pricing.test(q)&&!all)return
 const rest=matches.reduce((v,m)=>v.replace(norm(m),' '),q)
  .replace(/那就|那|呢|吧|按年|按月|年付|月付|存储|空间|请|麻烦|帮我|给我|我想知道|我想看|我想|我要|查看|看看|查一下|查查|查|看|核对|显示|换成|改成|选择|切换|一下|原站|公开|当前|能|有哪些|分别|各个|全部|所有|各|之间|对比|对照|比较|不同|套餐|版本|定价|资费|收费|价格|价钱|年费|月费|费用|限额|上限|数量|人数|组织|成员|最多|容量|席位|多少钱|多少|配额|每年|一年|每月|一个月|人|家|的|是|和|与|以及|可以|支持|包括|多少|\b(?:please|show|check|compare|the|all|plans?|tiers?|pricing|prices?|costs?|members?|limits?|allowances?|seats?|and|for|of|how much|is)\b/giu,'')
  .replace(/[\s,，。！？、?!.「」“”]/gu,'')
 if(rest&&!matches.length&&!plans.test(q))return
 if(rest||matches.length>1)return {values:{},reselect:[field.id]}
 if(active&&!matches.length&&!all&&!plans.test(q)&&pricing.test(q))return {values:{},reselect:[]}
 if(matches.length===1||all||pricing.test(q))return {values:{[field.id]:matches[0]??comparePlans},reselect:[]}
}
