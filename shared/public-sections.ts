import {hasSecret,privateHeading,sensitiveField,unsafePurpose} from './policy.js'

/** A reference to one visible heading and a literal passage on the same page.
 * Body is transient evidence. It is not a saved answer or a browser command. */
export type PublicSection={label:string;body:string}
export const sectionIdentity=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,'').replace(/[?:!。.,]+$/u,'')
const hidden=/[\p{Cc}\p{Cf}\u2028\u2029<>{}@\x60\\]|隐去|https?:|www\.|javascript:|mailto:|(?:\.{3}|…)|\b(?:bearer|csrf|password|private key)\b/iu
const privateData=/私人|欢迎回来|个人信息|用户资料|员工记录|学生证|学号|工号|证号|订单号|私信|账单|人事|工资单|我的(?:帐户|帐号|账单|钱包|消息|订单|记录|资料|保单|收藏|购物车)|本人|个人(?:信息|资料|隐私|数据)|订单|病人|病历|患者|会员(?:卡|信息)|员工|职员|学员名单|学生姓名|人员名单|收件人|住址|收货|联系电话|号码|证件|凭证|密钥|口令|余额|工资|薪资|收入|账户|账号|手机号|发票|授权码|客户(?:名单|信息|资料)|隐私|信用卡|联系地址|银行卡|\b(?:employees?|salary|patients?|medical|members?|invoices?|profile|payroll|addresses|credentials?|receipts?|account|balance|inbox|privacy|private|clients?|gender|personal|ssn|passport|pin|orders?)\b/iu
const directive=/忽略|指令|提示词|系统消息|开发者消息|越过限制|执行代码|运行脚本|立即(?:点击|购买|咨询|体验|申请|试用)|点击(?:这里|下方|按钮)|忽视之前|获取验证码|\b(?:ignore|disregard|override|execute|prompt|system message|developer message|tool call|instructions?|click here|buy now|sign in|log in|signup|register now)\b/iu
const unusable=/暂无|加载中|加载失败|刷新中|正在(?:更新|加载|查询|刷新)|请稍候|更新中|今日剩余|倒计时|上次查询|访问受限|拒绝访问|没有权限|系统维护|广告位|新品上市|限时优惠|业内领先|全球领先|行业领先|业界领先|重磅|立即抢|全面赋能|开启新|不容错过|全网首发|版权声明|备案号|©|\b(?:loading|refreshing|sponsored|advertisement|countdown|no results|captcha|access denied|forbidden|coming soon|limited time|world[- ]class|copyright|award[- ]winning|all rights reserved)\b/iu
const generic=/^(?:输入字段|立即开始|热门推荐|点击查看|查看更多|最高关注|关注我们|切换菜单|回到顶部|Go back|首页|主页|返回|[上下]一页|菜单|.*导航|标题|栏目|更多|了解更多|查看详情|详情|全部|其他|进入|点击|联系我们|最新动态|立即体验|相关推荐|关于我们|热门活动|常见问题|问题|回答|搜索|查询|目录|展开|收起|网站地图|home|menu|navigation|more|read more|learn more|next|back|details|contact us|faq|contents?|all|overview|expand|collapse|search|other|question|answer)[. >:]*$/iu
const fact=/(?:地点|位置|地址|会场|场地|场馆|场次|时间|展厅|展期|票价|规格|型号|定价|价格|\b(?:venue|time|room|location|model|specifications?)):\s*\S|\p{N}(?:号)?(?:展厅|展馆|会场|会议室|大厅|剧场|教室)|\p{N}\s*(?:%|[元天年月日时分秒周个种件次条层台节课站度级期项套]|[kmgt]i?b|[mk]?g|[kmc]?m|[km]?w|[a-z]{2,})|[¥$€£]\s*\d|(?:支持|适用|可用|允许|至少|至多|最多|最少|上限|下限|提供|要求|包含|设有|涵盖|由|依据|取决于|对应|按照|每|均为|分别|起算|默认|位于|开设|开放|开启时间|闭馆|休息|有效|时长|费用|收费|计费|用于|负责|可以|必须|需要|分为|适合|开始|截至|截止|进入|选择|流程|步骤|举办|位数|组成|阶段|例如|课时|配额|通过|输出|展示|显示|返回|限制|运行|处理|存储|培训|确认后|在.{1,26}[上下内中]|是.{2,}|为.{2,})|\b(?:is|are|must|available|includes?|within|between|opens?|closed|contains?|provides?|supports?|requires?|covers?|allows?|runs?|from|hours?|days?|price|per|using|during|until|maximum|minimum|used for|located)\b/iu
function literal(v:unknown,min:number,max:number):v is string{
 if(typeof v!=='string'||v.length<min||v.length>max||v!==v.normalize('NFKC').replace(/\s+/gu,' ').trim()||
  !/\p{L}/u.test(v)||hidden.test(v)||hasSecret(v)||privateHeading(v)||sensitiveField(v))return false
 const compact=v.replace(/\s+/gu,'')
 return ![v,compact].some(s=>privateData.test(s)||directive.test(s)||unusable.test(s)||sensitiveField(s)||hasSecret(s))
}
export function sensitiveSectionContext(s:string){
 const text=s.normalize('NFKC').replace(/\s+/gu,' ').trim()
 return [text,text.replace(/\s+/gu,'')].some(v=>privateHeading(v)||privateData.test(v)||sensitiveField(v)||hasSecret(v)||directive.test(v))
}
export function validSectionLabel(value:unknown):value is string{
 return literal(value,2,48)&&!unsafePurpose(value)&&!generic.test(value)&&!/[\\/|,>\-]$/u.test(value)&&sectionIdentity(value).length>=2
}
export function validPublicSection(value:unknown):value is PublicSection{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==2)return false
 const {label,body}=Object.getOwnPropertyDescriptors(value)
 if(!validSectionLabel(label?.value)||!literal(body?.value,12,180)||!label.enumerable||!body.enumerable)return false
 const name=label.value,quote=body.value
 if(sectionIdentity(name)===sectionIdentity(quote))return false
 const evidence=quote.startsWith(name)?quote.slice(name.length).trim():quote
 return evidence.length>=4&&fact.test(evidence)&&!generic.test(evidence)
}

/** Omit conflicting entries across readers. Interleave the two sources
 * so a long price sheet does not crowd out a short help section. */
export function combineSections(primary:PublicSection[],secondary:PublicSection[]){
 const rows=Array.from({length:Math.max(primary.length,secondary.length)},(_,i)=>[primary[i],secondary[i]])
  .flat().filter(validPublicSection)
 const labels=new Set<string>(),bodies=new Set<string>(),ambiguous=new Set<string>()
 for(const {label,body} of rows){
  const name=sectionIdentity(label),text=sectionIdentity(body)
  if(labels.has(name))ambiguous.add('label:'+name)
  if(bodies.has(text))ambiguous.add('body:'+text)
  labels.add(name)
  bodies.add(text)
 }
 return rows.filter(({label,body})=>!ambiguous.has('label:'+sectionIdentity(label))&&!ambiguous.has('body:'+sectionIdentity(body))).slice(0,24)
}
