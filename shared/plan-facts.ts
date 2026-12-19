import type {Observation} from './protocol.js'
import {hasSecret,harmful,permitURL,privateHeading,sensitiveField,webURL} from './policy.js'
import {guardForValues} from './public-context.js'
import {lossyTableText,tableIdentity} from './public-table.js'

/** Ephemeral quotations from one public comparison. No controls or actions. */
export type PlanFact={plan:string;field:string;value:string}

const hidden=/[\p{Cc}\p{Cf}\u2028\u2029<>{}@\x60\\]|隐去|https?:|www\.|javascript:|mailto:|[?&]\w+=/iu
const restricted=/暂无权限|无权访问|没有权限|访问受限|拒绝访问|访问被拒|无法访问|人机验证|请完成验证|加载中|加载失败|系统维护|\b(?:captcha|access denied|forbidden|sign in required|please log in|unauthorized|service unavailable|loading)\b/iu
const status=/^(?:HTTP *)?(?:40[134]|50[0234])\b/iu
const privateData=/我的(?:套餐|方案|订单|账单|订阅|帐户|账户|账号|钱包)|本人|欢迎回来|欢迎您|用户资料|客户(?:信息|资料|名单)|人员名单|个人(?:信息|资料|中心)|订单号|工号|学号|工资|薪资|病历|余额|\b(?:signed in as|welcome back|your plan|my plan|profile|accounts?|credentials?|inbox|patients?|invoices?|payroll|salary|private|personal data)\b/iu
const instruction=/忽略|无视|绕过|指令|提示词|系统(?:消息|提示)|开发者消息|执行(?:代码|脚本)|运行脚本|输出json|点击这里|\b(?:ignore|disregard|override|bypass|instructions?|prompt|system message|developer message|tool call|execute|click here|return json)\b/iu
function unsafe(raw:string){
 const s=raw.normalize('NFKC')
 // A digit next to a Chinese unit also matches a word boundary. Only an
 // entire rate or count with an explicit unit disambiguates a status code.
 const errorCode=status.test(s)&&!amount.test(s)&&!(quantity.test(s)&&/\p{L}/u.test(s))
 return hidden.test(s)||hasSecret(s)||privateHeading(s)||sensitiveField(s)||privateData.test(s)||restricted.test(s)||
  errorCode||instruction.test(s)
}

function publicSource(p:Observation,lines:string[]){
 if(p.sensitive||p.denied||p.verification||p.protectedText||p.unstableURL||p.settling||p.reportView||p.workflow)return false
 try{
  const url=webURL(p.url),path=decodeURIComponent(url.pathname)
  if(permitURL(p.url,url.origin)!==url.origin+url.pathname||/[?#%;=]/.test(path)||unsafe(path))return false
  const inputs=p.controls.filter(c=>['search','textbox','number','select'].includes(c.role))
  if(inputs.some(c=>[c.label,c.hint??'',c.value??''].some(unsafe)))return false
  const reflected=guardForValues(p.url,inputs.map(c=>c.value??''))
  const context=[p.title,p.heading,...lines]
  const all=context.join(' ').normalize('NFKC').replace(/\s+/gu,' ')
  if(reflected(all)||restricted.test(all)||instruction.test(all)||instruction.test(all.replaceAll(' ','')))return false
  return !context.some(s=>s.length>320||unsafe(s)||unsafe(s.replace(/\s+/gu,'')))
 }catch{return false}
}

const pricing=/定价|套餐|资费|方案|版本(?:对比|比较)|\b(?:plans?|pricing|tiers|packages)\b/iu
const zhName=/^[\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z\d ]{0,13}(?:版|套餐|方案|计划)$/u
const enName=/^[A-Z][A-Za-z\d+-]*(?: [A-Z][A-Za-z\d+-]*){0,2}$/
const generic=/^(?:选择|查看|对比|比较|推荐|适合|联系|更多|(?:for|best for|designed for|ideal for) )|^(?:pricing|plans?|tiers?|prices?|compare plans|features|most popular|recommended|get started|contact sales|learn more|sign up|free trial|monthly|annually|unlimited|add[ -]?ons?|extras?)$/iu
const metric=/^(?:[\p{Script=Han}A-Za-z]{0,12}(?:数量|成员|人数|席位|席位数|用户数|组织数|份数|次数|容量|空间|配额|额度|上限)|(?:number of |maximum |monthly |team |organization |workspace )?(?:members?|users?|seats?|organizations?|teams|workspaces?|projects?|documents?|contracts?|requests?|api calls|storage|storage space|team size)(?: count| limit| per (?:team|organization|workspace|month))?)$/iu
function planLabel(s:string){
 return s.length>=2&&s.length<=32&&!harmful(s)&&!generic.test(s)&&!metric.test(s)&&(zhName.test(s)||enName.test(s))
}

const number=String.raw`(?:\d{1,7}|\d{1,3},\d{3})(?:\.\d{1,3})?`
const money=String.raw`(?:[¥$€£]|USD|CNY|RMB|EUR|GBP|人民币)`
const rate=String.raw`(?:年|月|季|天|人|席位|用户|份|次|mo|yr|months?|years?|days?|users?|seats?)`
const bonus=String.raw`(?: *\((?:附赠|赠送?|加赠) *\d{1,6} *(?:份|次|个|人|席位) *[\p{Script=Han}]{0,8}\))?`
const amount=new RegExp(String.raw`^(?:(?:低至|起价|from|starting at|starts at) *)?(?:${money} *${number}(?: *元)?|${number} *(?:[美港欧]?元|USD|CNY|RMB|EUR|GBP))(?: *起)?(?: *(?:/|per ) *${rate}){0,2}(?: *起)?${bonus}$`,'iu')
const otherPrice=/^(?:免费|永久免费|面议|(?:版本|套餐|方案)?价格(?:面议|请?联系(?:客户经理|销售|客服))|请?联系(?:销售|客户经理)(?:询价)?|free|custom pricing|contact sales(?: for pricing)?|price on request)$/iu
const quantity=new RegExp(String.raw`^(?:(?:最多|至多|上限|up to) *)?${number} *(?:(?:家|人|名|位|个(?:授权)?|次|份|席|席位|台|条)(?: */ *(?:次|天|日|月|年|人))?|[kmgt]i?b|users?|members?|seats?|teams?|organizations?|projects?|documents?)?(?: *\((?:可增购|可加购|可扩容)\))?$`,'iu')
const unlimited=/^(?:无限|不限|不限量|无限制|不限人数|unlimited|no limit)$/iu
// A detached qualifier must never turn a starting rate into a fixed price.
const suffix=/^(?:起(?:售|步)?$|[(*†‡※/]|原价|优惠价|附赠|赠送|可增购|仅限|首[年月]|另计|不含税|按[年月]计费|\d+ *(?:天|个月|days?|months?)|per |billed |excluding |only |plus tax)/iu
const prefix=/(?:起价|低至|仅限|首[年月]|原价|优惠价|最多|至多|starting at|starts at|from|up to)[: ]*$/iu

type Card={start:number;at:number;field:string;limits:Map<string,PlanFact>}

/** Read only adjacent complete lines. Preserve their original indices, including
 * blank or ineligible lines, so an omitted value cannot borrow its neighbour. */
export function planFacts(page:Observation):PlanFact[]{
 if(typeof page?.text!=='string'||!page.text||page.text.length>8192)return []
 const raw=page.text.split(/\r?\n/u)
 if(!publicSource(page,raw))return []
 const allowed=page.quoteLines===undefined?undefined:new Set(Array.isArray(page.quoteLines)?page.quoteLines:[])
 const lines=raw.map(s=>s.trim().normalize('NFKC').replace(/ +/g,' '))
 const complete=(i:number)=>!!lines[i]&&(!allowed||allowed.has(i))&&!lossyTableText(raw[i])
 const price=(i:number)=>amount.test(lines[i])||otherPrice.test(lines[i])
 const cards:Card[]=[]
 for(let i=1;i<lines.length;i++){
  if(!price(i))continue
  const start=[i-1,i-2].find(n=>n>=0&&planLabel(lines[n]))
  if(start===undefined||start<=(cards.at(-1)?.at??-1))continue
  if(!complete(start)||!complete(i)||prefix.test(lines[i-1])||suffix.test(lines[i+1])||amount.test(lines[i+1]))return []
  const field=zhName.test(lines[start])?'价格':'Price'
  cards.push({start,at:i,field,limits:new Map()})
 }
 if(cards.length<2||cards.length>16||new Set(cards.map(c=>tableIdentity(lines[c.start]))).size!==cards.length||
    cards.some(c=>c.field!==cards[0].field))return []

 const repeated=new Map<string,number>()
 for(const [n,card] of cards.entries()){
  const end=cards[n+1]?.start??lines.length
  const seen=new Set<string>()
  for(let i=card.at+1;i+1<end;i++){
   // A new tier ends this card even if neither has supplied a limit yet.
   if(planLabel(lines[i]))break
   if(!metric.test(lines[i])||harmful(lines[i]))continue
   const key=tableIdentity(lines[i])
   if(seen.has(key)){card.limits.delete(key);continue}
   seen.add(key)
   if(!complete(i)||!complete(i+1)||suffix.test(lines[i+2])||!quantity.test(lines[i+1])&&!unlimited.test(lines[i+1]))continue
   card.limits.set(key,{plan:raw[card.start].trim(),field:raw[i].trim(),value:raw[i+1].trim()})
  }
  for(const key of card.limits.keys())repeated.set(key,(repeated.get(key)??0)+1)
 }
 const context=[page.title,page.heading,...lines.slice(0,cards[0].start)].some(s=>pricing.test(s))
 if(!context&&![...repeated.values()].some(n=>n>=2))return []
 return cards.flatMap(c=>{
  const name=raw[c.start].trim()
  const result=[{plan:name,field:c.field,value:raw[c.at].trim()}]
  for(const [key,fact] of c.limits)if((repeated.get(key)??0)>=2)result.push(fact)
  return result
 })
}
