import type {PlanFact} from '../shared/plan-facts.js'
import {Stop} from './types.js'

const price=/^(?:价格|price)$/i
const monthly=/(?:\/|per\s*)\s*(?:月|mo(?:nth)?s?\b)/iu
const yearly=/(?:\/|per\s*)\s*(?:年|yr?s?\b|years?\b)/iu
const concerns={
 monthly:[/月费|每月|一个月|按月|月付|\b(?:monthly|per month)\b/i,'月费','monthly price'],
 yearly:[/年费|每年|一年|按年|年付|\b(?:annually|annual|per year|yearly)\b/i,'年费','annual price'],
 members:[/成员|人数|席位|多少人|几人|\b(?:members?|users?|seats?|team size)\b/i,'成员人数','member limit'],
 organizations:[/组织数|组织上限|几家|多少家|\b(?:organizations?|workspaces?)\b/i,'组织数量','organization limit'],
 storage:[/容量|存储|空间|\bstorage\b/i,'存储容量','storage'],
 allowance:[/上限|限额|配额|\b(?:limits?|allowances?)\b/i,'数量限制','limits'],
 amount:[/多少钱|价钱|具体价格|\bhow much\b/i,'明确金额','a listed amount']
} as const
export type PlanNeed=keyof typeof concerns

// Keep only the requested categories for the lifetime of a preview. Never
// transform annual prices to monthly ones or infer an allowance from a price.
export function planNeeds(text:string){
 const needs=(Object.keys(concerns) as PlanNeed[]).filter(k=>concerns[k][0].test(text))
 if(needs.some(k=>k==='members'||k==='organizations'||k==='storage'))return needs.filter(k=>k!=='allowance')
 return needs
}
function hasProof(kind:PlanNeed,{field,value}:PlanFact){
 switch(kind){
  case 'monthly':return price.test(field)&&monthly.test(value)
  case 'yearly':return price.test(field)&&yearly.test(value)
  case 'members':return /成员|人数|席位|用户数|members?|users?|seats?|team size/i.test(field)
  case 'organizations':return /组织数|企业数|organizations?|workspaces?/i.test(field)
  case 'storage':return /存储|空间|容量|storage/i.test(field)
  case 'allowance':return !price.test(field)
  case 'amount':return price.test(field)&&/^(?:免费|永久免费|free)$|[0-9]/i.test(value)
 }
}
export function requirePlanFacts(facts:PlanFact[],needs:readonly PlanNeed[],en=false){
 for(const kind of needs){
  if(facts.some(row=>hasProof(kind,row)))continue
  const plan=facts[0].plan,term=concerns[kind][en?2:1]
  const actual=facts.find(row=>price.test(row.field))?.value
  const hint=actual&&['amount','monthly','yearly'].includes(kind)?
   en?' The page lists '+actual+'.':'原站标注为“'+actual+'”。':''
  throw new Stop((en?'Could not verify '+term+' for '+plan+'.':'没有核对到“'+plan+'”的'+term+'。')+hint,'evidence')
 }
}
