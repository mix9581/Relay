import {resourceSignpost} from './resource-signpost.js'
import type {Control,Observation} from './protocol.js'

/** A walk-through is not a grant to type, press Enter or activate its button.
 * Consult the original observation, even when only one field survived redaction. */
export function guidedOnly(p:Observation,ref:string){
 return p.controls.some(c=>c.guideInputs&&(c.ref===ref||c.guideInputs.includes(ref)))
}

/** Public text and navigation checks run in the host, worker and page adapters. */
const secretTokens = /(?:[\w.%+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\d ()-]{7,}\d)|(?=[a-z0-9_+=-]*\d)[a-z0-9_+=-]{32,}|(?:\b(?:bearer|cookie|token|session|api[-_ ]?key|password)\b|验证码|密钥|口令)\s*[:=]?\s*[\w+./=-]{4,})/gi
const privateKey = /(?:auth(?!or(?:$|s$|[._-]))|token|password|passwd|secret|signature|credential|cookie|session|csrf|oauth|bearer|user_?id|email|mobile|address|phone|card|(?:^|[^a-z]|access|api|private|public|app|client|pass|reset|verify|verification|security|login|one[-_]?time)(?:code|key)(?:[^a-z]|$))/i
const route = /(?:^|[/?#&=])(?:log[-_]?in|log[-_]?out|sign[-_]?(?:in|out|up)|account|admin|auth|register|members?|profile|settings|users?|me|orders?|wallet|banking|address|payment|checkout|inbox|credentials|personal|unsubscribe|session|private|password|dashboard|secret|token|invoice|billing)(?:[/?&#=.:-]|$)/i
const forbidden = /(?:\b(?:log\s*(?:in|out)|sign\s*(?:in|out|up)|logout|register|delete|edit|remove|cancel|submit|post|commit|send|save|reset|apply now|close account|add (?:to )?(?:cart|bag|list|order)|checkout|buy|order|sell|pay|purchase|charge|confirm|approve|connect|subscribe|unsubscribe|activate|donate|favorite|follow|join|share|upload|download|install|launch|accept|agree|consent|allow|grant|print|invite|transfer|enable|disable|settings|create|update|write|like|oauth|sso|admin|private|password|credit|sms)\b|登录|登入|登出|退出|注销|注册|验证|个人资料|账户|账号|密码|绑定|授权|删除|编辑|修改|提交|保存|清空|清除|重置|申请|下单|购买|支付|付款|充值|确认|开通|发票|关注|订购|收藏|分享|发送|提交|下载|上传|安装|同意|接受|允许|启用|停用|新增|创建|发布|点赞|转账|预约|订阅|联系)/i
const informational = /(?:\b(?:search|find|lookup|look up|filter|show|hide|view|read|display|see|explore|sort|deduplicate|count words|count lines|count duplicates|compare|convert|calculate|compute|estimate|preview|refresh|tools|menu|more|query|details|select|choose|next|previous|back|results|expand|collapse|list|run calculation|go|browse|check|apply filters?)\b|搜[索寻]?|查[询找看]|查拼音|拼音转换|统计重复|统计字数|字数统计|去重排序|文本去重|检索|筛选|排序|对比|比较|换算|转换|计算|估算|预览|显示|展开|收起|更多|详细|详情|下一页|上一页|选择|浏览|刷新)/i

export function nonce(){
 return Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('')
}
// Preserve fractional conversion factors. Integer identifiers and contact details stay masked.
const factor=/^[+-]?\d{1,5}\.\d+(?:e[+-]?\d{1,3})?$/i
function protectedParts(text:string){
 if(!text.includes('.')||sensitiveField(text)||text.includes('@'))return [text]
 return text.split(/(?<![\w.])([+-]?\d{1,5}\.\d+(?:e[+-]?\d{1,3})?)(?![\w.])/i)
}
export function hasSecret(text:string){
 const match=new RegExp(secretTokens.source,'i')
 return protectedParts(text).some(part=>!factor.test(part)&&match.test(part))
}
// Only normalize a complete spoken date calculation. Bare dates, form fields,
// search terms and page text still pass through the ordinary privacy checks.
export function calendarQuestion(text:string,fields?:readonly {kind:string}[]){
 if(typeof text!=='string'||text.length>320||!text.includes('-')||fields?.some(f=>f.kind!=='number')||
    /[#\u0000-\u001f\u007f\u2028\u2029]|\d +\d/u.test(text))return text
 const iso=/([1-9]\d{3})-(\d{2})-(\d{2})/g
 const shape=text.replace(iso,(date,y,m,d)=>
  new Date(Date.UTC(+y,+m-1,+d)).toISOString().slice(0,10)===date?'#':date)
 if(!shape.includes('#')||shape.includes('-'))return text
 const zh=shape.replaceAll(' ','').replace(/^(?:请)?(?:帮我)?(?:计算|算一下|算)?(?:从)?/u,'')
   .replace(/[。！!？?]+$/u,'')
 const chinese=/^#(?:到|至|与|和)#(?:之间)?(?:一共|总共)?(?:相隔|相差|间隔|有|隔了|差了)?(?:几天|多少天|天数)(?:[，,。？?]?(?:不?含|不?包含)结束(?:日|当天|日期))?$/u.test(zh)||
   /^#(?:加上?|减去?|往[前后]推|向[前后]推)(?:\d{1,4}(?:年|个月|月|周|天|日)){1,4}(?:后|前)?(?:是(?:哪一天|哪天|几月几日|什么日期))?$/u.test(zh)
 const en=shape.trim().replace(/ +/g,' ').replace(/^please /i,'').replace(/[.!?]+$/u,'')
 if(!chinese&&!/^(?:how many days(?: are there)?|calculate (?:the )?(?:number of )?days) (?:between # and #|from # to #)$/i.test(en)&&
    !/^what date is \d{1,4} (?:days?|weeks?|months?|years?) (?:before|after) #$/i.test(en))return text
 return text.replace(iso,(_,y,m,d)=>chinese?y+'年'+(+m)+'月'+(+d)+'日':y+'/'+(+m)+'/'+(+d))
}
export function clean(value:string|null|undefined,limit=110):string{
 const text=(value??'').normalize('NFKC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,' ')
   .replace(/\s+/g,' ')
 return protectedParts(text).map(part=>factor.test(part)?part:part.replace(secretTokens,'[隐去]')).join('').trim().slice(0,limit)
}
export function protectedName(text:string){
 return privateKey.test(text)||sensitiveField(text)
}
export function sensitiveField(text:string){
 return /(?:password|passcode|passwd|payment|security code|login|secret|token|api.?key|one.time|verification|e.?mail|phone|address|credit|card.?number|username|user.?id|\b(?:ssn|ccv|cvv|cvc|passport|surname)\b|billing|birth.?date|(?:full|first|middle|given|family|last).?name|postal.?code|验证码|支付|私钥|密码|身份证|姓名|姓氏|护照|手机号|电话|邮箱|银行卡|联系方式|家庭住址|登录)/i.test(text)
}
/** This applies only to an already confirmed title in public query results,
 * never to fields, form values collected from the page, or free text. */
export function publicQueryTitle(text:string){
 return text.length<=96&&/^\p{L}[\p{L}\p{M} ]+$/u.test(text)&&!hasSecret(text)&&
  !sensitiveField(text.replace(/\bSecret\s+(?=\p{Lu}\p{Ll}{2,24}\b)/gu,''))&&
  !/\b(?:key|code|credentials?|client|access|user|pass|login|private|api|session|token|personal|cookie|secret\s+value)\b/i.test(text)
}
export function harmful(text:string){
 return forbidden.test(text.normalize('NFKC').replace(/[-_]+/g,' '))
}
/** Metadata nouns in a proposed task title are descriptive. The action
 * allowlist below continues to reject publication, update and submission controls. */
export function unsafePurpose(label:string){
 const named=label.replace(/发布(?:时间|日期|年份|年月|日|年|状态|阶段)|更新(?:日期|时间|年份|记录|编号|文档)|\b(?:publication|release|update) (?:date|year)\b/gi,'metadata')
 return harmful(named)
}
export function allowedClick(label:string){
 return !harmful(label)&&informational.test(label)
}
function decode(raw:string){
 for(let n=0;n<3;n++){
  try{
   const decoded=decodeURIComponent(raw)
   if(decoded===raw)break
   raw=decoded
  }catch{break}
 }
 return raw.normalize('NFKC')
}
export function webURL(raw:string):URL{
 const url=new URL(raw)
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.href.length>4000)
   throw Error('仅支持普通网页，请先切换页面。')
 return url
}
/** Match private destinations, not a general login link in public site navigation. */
export function privateHeading(raw:string){
 const value=raw.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'')
 const section=/^(?:(?:my|your) (?:account|profile|orders?|messages|inbox|purchases|payments|invoices?|addresses|wallet|details|subscriptions)|(?:account|profile|personal|payment|order|invoice|billing|shipping) (?:settings|details|information|history|management|balance|activity)|(?:billing|shipping|delivery|saved) address(?:es)?|personal data|private messages|payment methods|credit cards|inbox|address book)(?:\s*[#(]\s*\d+\)?)?$/i
 if(value.split(/[|›»⟩\/>:·\n]|\s[-–]\s/u).some(part=>section.test(part.trim().replace(/\s+/g,' '))))return true
 return /(?:^|[^\p{Script=Han}])(?:我的(?:账户|账号|帐户|帐号)|(?:我的)?(?:个人(?:中心|资料|信息|账户|账号)|用户中心|会员中心|(?:账户|账号|帐户|帐号)(?:信息|详情|管理|安全|设置|余额)|订单(?:详情|信息|列表|管理|记录|中心)|我的订单|私信(?:箱|列表|详情|中心)?|站内信|收件箱|开票(?:详情|资料|记录|信息)|发票(?:详情|记录|抬头|管理)|我的发票|我的账单|账单(?:详情|记录|明细)|收货地址))(?=$|[^\p{Script=Han}])/u.test(value)
}
/** A dated preset is accepted only on a public reporting route and with
 * the complete preset grammar. Search text and identifiers are never allowed. */
export function summaryRoute(raw:string){
 try{
  const u=webURL(raw)
  if(u.protocol!=='https:'||u.hash||u.port||u.pathname.length>120||protectedName(u.pathname)||route.test(u.pathname))return false
  const publicHost=u.hostname.replace(/^www\./,'')
  return u.pathname==='/'+publicHost&&publicHost.includes('.')&&!/^[0-9.]+$/.test(publicHost)||
   /^\/(?:demo|reports?|stats|reporting|analytics|insights|overview)(?:\/(?:reports?|stats|demo|analytics|overview))?\/?$/i.test(u.pathname)
 }catch{return false}
}
export function reportQuery(raw:string){
 try{
  const u=webURL(raw)
  if(!summaryRoute(raw)||u.href!==raw||u.search.length>84||!/^\?[A-Za-z0-9=&-]+$/.test(u.search))return false
  const p=u.searchParams
  if(!/^(?:day|yesterday|today|7d|28d|30d|90d|91d|month|year|12mo|6mo|week|last-month|last-week|24h)$/i.test(p.get('period')??''))return false
  for(const [key,v] of p){
   if(!['period','date','keybindHint'].includes(key)||p.getAll(key).length!==1)return false
   if(key==='keybindHint'&&!/^[A-Z]$/.test(v))return false
   if(key==='date'&&(!/^20\d{2}-\d{2}-\d{2}$/.test(v)||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v))return false
  }
  return true
 }catch{return false}
}
function routeText(url:URL){
 if(url.searchParams.has('date')&&reportQuery(url.href))return decode(url.pathname+url.search.replace(/([?&]date=)20\d{2}-\d{2}-\d{2}(?=&|$)/,'$1calendar'))
 return decode(url.pathname+url.search+url.hash)
}
export function privateRoute(raw:string){
 const url=webURL(raw)
 const resource=routeText(url)
 if(route.test(resource)||privateHeading(resource)||hasSecret(resource))return true
 // Query strings can also be embedded inside hash routers and redirect values.
 return resource.split(/[?&#;]/).slice(1).some(field=>{
  const separator=field.indexOf('=')
  const key=separator===-1?field:field.slice(0,separator)
  return protectedName(key)
 })
}
export function publicURL(raw:string){
 return privateRoute(raw)?webURL(raw).origin+'/':trimmedURL(raw)
}
function publicSelector(name:string,value:string){
 if(name==='product')return /^[A-Z]{2,8}$/.test(value)&&!protectedName(value)&&!harmful(value)&&
  !route.test(value)&&!/^(?:ID|UID|UUID|KEY|CODE|PIN|OTP|SSO|SESSION|REDIRECT|ACCOUNT)$/.test(value)
 return /^(?:type|tab|mode|tool|format|view|section)$/.test(name)&&/^\d{1,3}$/.test(value)
}
/** A saved public entry may include small view selectors. Search terms,
 * opaque IDs and arbitrary hash fragments never become part of a manual. */
export function viewPath(raw:string){
 const url=webURL(raw)
 const selectors=new URLSearchParams()
 for(const [name,value] of url.searchParams){
  if(publicSelector(name,value)&&url.searchParams.getAll(name).length===1)selectors.set(name,value)
 }
 selectors.sort()
 const search=selectors.toString()
 const section=/^#(?:tab|mode|view|section)[-_/]?\d{1,3}$/.test(url.hash)?url.hash:''
 return url.pathname+(search?'?'+search:'')+section
}
// A catalogue link is never clicked. Discard inert attribution fields
// first, then re-check the exact reconstructed destination under the ordinary
// URL policy. No raw href or referral identifier is returned to the host.
const tracking=/^(?:_vtm_|utm_(?:source|medium|campaign|term|content|id)|gclid|fbclid|msclkid)$/
const indirect=/(?:^|[/_.-])(?:api|ajax|cdn|files?|assets?|links?|click|external|go|jump|out|open|redirect|return|callback|forward|tracking|track|referral|visitors?|id|uid|mine|my|customers?|clients?|contacts?|account|auth|access|sso|private|session|personal|oauth|login|profile|cart|checkout|subscriptions?|pay|order|invoice|download|attachments?|upload|export|run|execute|action|deploy|start|stop|trial|promo|promotion|campaign)(?:[/_.-]|$)/i
export function publicCatalogueEntry(raw:string,origin:string):string|undefined{
 try{
  if(typeof raw!=='string'||raw.length>2000||/[\s%#\\]/u.test(raw)||/\/\.{1,2}(?:\/|\?|$)/.test(raw))return
  const absolute=/^\/(?!\/)/.test(raw)?origin+raw:raw
  const url=webURL(absolute)
  if(url.origin===origin&&url.href===absolute&&!url.search&&summaryRoute(absolute))return permitURL(absolute,origin)
  if(url.origin!==origin||url.href!==absolute||url.pathname.length>160||
     !/^(?:\/[a-z][a-z\d_-]{0,31}){1,6}(?:\/|\.html?)?$/i.test(url.pathname)||
     /\d{5}/.test(url.pathname)||indirect.test(url.pathname)||protectedName(url.pathname))return
  if(absolute.includes('?')&&!/^\?[a-z_]+=[a-zA-Z0-9._-]+(?:&[a-z_]+=[a-zA-Z0-9._-]+){0,8}$/.test(url.search))return
  let kept=0
  for(const [name,value] of url.searchParams){
   if(url.searchParams.getAll(name).length!==1)return
   if(tracking.test(name)){
    if(value.length>256||!/[a-z\d]/i.test(value))return
   }else if(!publicSelector(name,value)||++kept>3)return
  }
  const destination=origin+viewPath(url.href)
  return permitURL(destination,origin)
 }catch{return}
}
/** A site can insert presentation defaults after opening a saved entry.
 * Passing this test only forwards a one-use preview request. The local
 * host must verify the full URL with two matching anonymous observations. */
export function presentationLanding(entry:string,actual:string){
 try{
  const target=webURL(actual)
  if(entry===actual||target.origin+viewPath(actual)!==entry||privateRoute(actual)||target.hash||
     target.searchParams.size!==1||publicURL(actual)!==actual)return false
  const [[key,value]]=[...target.searchParams]
  return /^(?:config|format|lang|language|locale|layout|view|mode|theme)$/.test(key)&&
    /^[a-z][a-z0-9_-]{0,23}$/i.test(value)&&!hasSecret(value)
 }catch{return false}
}
export function trimmedURL(raw:string){
 const url=webURL(raw)
 const preset=reportQuery(url.href)
 for(const [key,value] of [...url.searchParams])if(protectedName(key)||!preset&&hasSecret(value)||value.length>180)url.searchParams.delete(key)
 if(hasSecret(decode(url.pathname)))url.pathname='/'
 if(!viewPath(url.href).includes('#'))url.hash=''
 return url.href
}
export function permitURL(raw:string,origin:string){
 const url=webURL(raw)
 const resource=routeText(url)
 if(url.origin!==origin||privateRoute(raw)||harmful(resource)||hasSecret(resource)||
    /\.(?:pdf|zip|exe|dmg|pkg|deb|docx?|xlsx?|xlsm|msi|tgz|crx|mp3|mp4|csv|tar|rar|apk)(?:\?|#|$)/i.test(resource))
   throw Error('已停止，目标页面不在本次可操作的范围内。')
 return url.href
}
export function pattern(origin:string){
 const u=webURL(origin)
 return u.protocol+'//'+u.hostname+'/*'
}
/** Chrome host permissions cover all ports. Sessions still require the exact origin. */
export function affectsOrigin(origins:string[]|undefined,origin:string){
 if(!origins?.length)return false
 const url=webURL(origin)
 return origins.some(value=>{
  if(value==='<all_urls>')return true
  const parts=/^(\*|https?):\/\/([^/]+)(?:\/|$)/i.exec(value)
  if(!parts||parts[1]!=='*'&&parts[1].toLowerCase()+':'!==url.protocol)return false
  const host=parts[2].toLowerCase()
  if(host==='*'||host===url.hostname||host===url.host)return true
  return host.startsWith('*.')&&(url.hostname===host.slice(2)||url.hostname.endsWith(host.slice(1)))
 })
}
export const dedicatedLookup=(label:string)=>/^submit (?:search|query)$/i.test(label.trim())
/** A pointer may indicate a visible external link. A destination never gains
 * action authority from being highlighted on a different website. */
export function signpost(c:Control){
 const search=c.role==='search'&&['站内搜索框','Site search'].includes(c.label)&&
  Object.keys(c).every(k=>['ref','role','risky','outbound','signpost','label','rect','scope'].includes(k))
 return (c.role==='link'||search)&&!!c.risky&&!c.href&&!c.disabled&&!c.inPlace&&!c.submit&&
  !!c.outbound&&/^(?=.{4,160}$)(?:[a-z0-9-]+\.)+[a-z]{2,30}$/i.test(c.outbound)&&
  /^[a-f0-9]{16}$/.test(c.signpost??'')&&!!c.label&&!c.label.includes('隐去')&&!harmful(c.label)&&
  !sensitiveField(c.label)&&!hasSecret(c.label)&&!privateHeading(c.label)
}
export function menuSignpost(c:Control){
 if(c.resourceCaption!==undefined)return resourceSignpost(c)
 return c.role==='other'&&c.risky===true&&/^[a-f0-9]{16}$/.test(c.menuHint??'')&&
  !c.outbound&&!c.signpost&&!c.href&&!c.disabled&&!c.inPlace&&!c.submit&&!c.value&&!c.searchPath&&
  !c.expandable&&!c.searchSubmit&&!c.embedded&&!c.choices&&!!c.label&&c.label.length<=48&&
  !c.label.includes('隐去')&&!harmful(c.label)&&!sensitiveField(c.label)&&!hasSecret(c.label)&&!privateHeading(c.label)
}
export function allowPoint(c:Control,only?:boolean){
 if(only===true&&(c.resourceCaption===undefined&&signpost(c)&&!c.menuHint||menuSignpost(c)))return
 allowControl(c)
}
export function allowControl(c:Control){
 const lookup=c.role==='button'&&c.submit&&c.searchSubmit&&dedicatedLookup(c.label)
 if(c.resourceCaption!==undefined||c.menuHint||c.outbound||c.signpost||c.disabled||c.risky||!c.label||harmful(c.label)&&!lookup||hasSecret(c.label))throw Error('该控件不可自动操作，请手动完成。')
}
/** Only short public content for a recognised text conversion tool. */
export function assertPublicText(value:unknown,maximum=120):asserts value is string{
 if(typeof value!=='string'||!value.trim()||value.length>maximum||value.split('\n').length>24||
    /[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]|https?:\/\//iu.test(value)||
    sensitiveField(value)||hasSecret(value)||hasSecret(value.replace(/\s+/g,'')))
  throw Error('文本工具只能使用不含隐私信息的公开短文本，最多 120 个字、24 行。')
}
export function assertPublicValue(value:unknown,maximum=160):asserts value is string{
 if(typeof value!=='string'||value.length>maximum||hasSecret(value)||/[\u0000-\u001f\u007f]/.test(value))
   throw Error('只能填写不含个人信息的简短查询或筛选条件。')
}

/** Recognise common public redirects solely to offer a local launcher.
 * Permissions, storage, site settings and skills still require an exact origin. */
export function welcomeAlias(source:string,destination:string){
 try{
  const from=webURL(source),to=webURL(destination)
  if(to.protocol!=='https:'||to.port||from.port||from.origin===to.origin)return false
  permitURL(to.href,to.origin)
  const a=from.hostname,b=to.hostname
  return a===b||'www.'+a===b||a==='www.'+b
 }catch{return false}
}

export function titleMatches(label:string,query:string,first:boolean){
 const normalize=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase()
 const title=normalize(label),term=normalize(query)
 if(!term||term.length>110||hasSecret(term)||sensitiveField(term))return false
 if(/^\d{1,8}$/.test(term))return /^(?:[a-z]{1,10}[ -]?#?\s*)?(\d{1,8})\s*[:：]?$/.exec(title)?.[1]===term
 return title===term||first===true&&term.length>=2&&title.startsWith(term)&&/^[\s:,.\-/(]/.test(title.slice(term.length))
}
