import {sensitiveSectionContext} from '../shared/public-sections.js'
import {publicText,type ServicePath} from './service-path-policy.js'
import {unsafePurpose} from '../shared/policy.js'

type Kind=ServicePath['proofKind']
// A tariff fragment such as an amount per GB lacks its row, region and plan.
// Never turn a detached rate or a private label into a customer-facing answer.
const price=/\p{Sc}|人民币|[港台澳新]币|\d\s*(?:[万亿千百]?[美港澳新欧日加韩英]?元|块钱|英镑|日圆|美金|卢布|镑|折|角|毛|%|USD|CNY|RMB|EUR|GBP|HKD|JPY|dollars?|cents?|yuan|euros?)|(?:USD|CNY|RMB|EUR|GBP|HKD|JPY)\s*[\d.]/iu
const bare=/^[\s\d.,:+\-()<>=~*/]+(?:(?:[kmgt]i?b|[km]?g|[kcm]?m|[km]?w|(?:hour|second|minute|day|month|year)s?)\b|(?:小时|分钟|秒钟|[时分秒年月周天])(?:$|[\s/]))/iu
const fragment=/\.{3}|…|[\p{Cc}\p{Cf}\u2028\u2029]|点击(?:下|上|左|右|此|该|本)|立即(?:购买|体验|咨询|领取|开通)|(?:办理|申领|提交|查询|报名|付款|激活|领取)成功|个人空间|我的资料|您的|先生|女士|尊敬的|欢迎您|\b(?:my profile|welcome back|dear|your (?:booking|record|details|reservation|message|request)|mr|mrs|ms|successfully)\b/iu

/** The input must be a complete, literal line from a public page. Do not
 * shorten or transform it here. On arrival it must still match that page. */
export function publicRouteSnippet(text:string,kind:Kind){
 if(!publicText(text,130)||sensitiveSectionContext(text)||unsafePurpose(text))return false
 const compact=text.replace(/\s+/gu,'')
 if([text,compact].some(v=>price.test(v)||fragment.test(v))||bare.test(text))return false
 return (kind==='body'||kind==='field')&&compact.length>=2
}
export function routePreview(route:ServicePath){
 if(!publicRouteSnippet(route.destination,'body')||!publicRouteSnippet(route.proof,route.proofKind))return
 return {text:route.proof,kind:route.proofKind}
}
