import type {Control,Observation} from '../shared/protocol.js'
import type {SiteBrief} from './brief.js'
import {offerFields} from './field-guide.js'
import {proposeLocator} from './locator.js'
import {publicLabel} from '../shared/trail.js'
import {reflectionGuard} from '../shared/public-context.js'
import {isHelpCaption} from '../extension/help-priority.js'
import {resourceCopy,resourceSignpost} from '../shared/resource-signpost.js'
import {menuSignpost,publicCatalogueEntry,signpost,summaryRoute,viewPath,webURL} from '../shared/policy.js'
import {rankBusinessEntries} from '../extension/business-entries.js'
import {businessDomain} from '../shared/business-taxonomy.js'
import {publicText} from './service-path-policy.js'
import {norm} from './observe.js'

const common=/文档|使用说明|服务指南|使用指南|新手|入门|常见问题|服务中心|办事|售后|帮助|客户服务|客服|支持|操作指南|用户指南|服务大厅|自助服务|服务网点|查询|检索|办理进度|产品中心|产品与服务|产品列表|资费|定价|费用|价格|解决方案|活动日历|赛事日程|报名指南|参赛指南|指南|对比|选型|\b(?:documentation|docs|help|customer service|support|faq|guide|tutorial|getting started|manuals|pricing|service center|products|catalogue|find|track|compare|schedule|search|status|locations|returns)\b/i
const boilerplate=/网站地图|集团新闻|最新公告|企业动态|合作伙伴|加入我们|人才招聘|免责声明|相关网站|新闻中心|版权|隐私|用户协议|法律声明|备案|语言切换|切换语言|无障碍声明|cookie|privacy|legal notice|copyright|careers|newsroom|disclaimer|accessibility statement|terms of/i
const promotion=/限时(?:特惠|优惠|折扣|抢购)|限量抢|新品首发|抢先体验|优惠活动|促销活动|立即抢|\b(?:limited time offer|flash sale|special offer|buy now|free trial)\b/i
const chrome=/^(?:下一页|上一页|首页|切换语言|更多|了解详情|立即体验|联系我们|人才招聘|新闻中心|关于我们|企业动态|网站地图|copyright|careers|about us|news|next|prev(?:ious)?|go to slide \d+|read more|more|sitemap|home)$/i
const locale=/^(?:中文|简体中文|繁体中文|English|中[英文]切换|en|zh|日本語|国内站|国际站|[A-Z]{2}[-_][A-Z]{2})$/i

// Order visible controls by purpose. These categories are only used locally
// to spread the shortlist across different needs. They never create actions.
const topics=[
 /(?:定价|资费|计费|价格|费用|收费|票价|报价)(?:表|标准|方案|说明|规则|方式|详情|中心|政策|查询|与套餐)?$|\b(?:prices?|pricing|fees?|rates?|fares?|costs?)\b/i,
 /(?:对比|比较|比价|选型|版本区别|规格参数)(?:工具|中心|指南)?$|\b(?:comparisons?|compare|plan features|specifications)\b/i,
 /(?:保修|维修|售后|退换货|退货|质保|故障排查)(?:服务|政策|说明|服务点|网点|指南|中心|范围|查询)?$|\b(?:warranty|repairs?|returns?|troubleshooting)\b/i,
 /(?:周边信息|配送范围|服务范围|网点|门店|营业厅|位置|地址|地点)(?:查询|分布|地图)?$|\b(?:locator|locations?|shipping|delivery options|coverage)\b/i,
 /(?:时刻|班次|时间表|车时间|营业时间|开放时间|运行状态|行程规划|赛程|赛事日程|活动日历)(?:表|查询)?$|\b(?:timetables?|schedules?|route planner|fixtures|service status|opening hours)\b/i,
 /(?:办事指南|办事大厅|办事服务|乘车规定|参赛指南|报名指南|参赛规则|竞赛规则|赛事规则|比赛规则|参赛条件|报名条件|所需材料|办理条件|办事流程)$|\b(?:eligibility|requirements|rules|how to enter)\b/i,
 /(?:题库|真题|练习题|题目列表|在线练习|课程目录|课程列表|课程表)$|\b(?:problem sets?|practice tests?|course catalog(?:ue)?)\b/i,
 /(?:排行榜|榜单|成绩查询|进度查询|物流查询|查询|检索|问答)$|\b(?:standings|rankings|track shipment|directory|lookup)\b/i,
 /(?:使用手册|常见问题|文档中心|开发文档|技术文档|快速入门|帮助中心|指南|客服中心)$|\b(?:manuals?|help center|faq|getting started|quickstart|documentation)\b/i
]
// Only explicit public task captions support a question before review. No
// answer, required role or destination content can be inferred from a link.
const needs=[
 {match:/^(?:(?:角色|访问|成员|团队|用户|功能)?权限(?:管理|说明|分配|不足)?|(?:access |role |user )?permissions?|access control)$/i,
  zh:'怎样核对权限范围？',en:'Where can I check access permissions?'},
 {match:/^(?:(?:企业|组织|商家|机构)?(?:入驻|入驻身份|身份认证|资质认证)(?:条件|要求|指南|服务|须知)?|(?:办理|使用|准入)(?:要求|条件|须知)|(?:business |organization )?onboarding(?: guide| requirements)?)$/i,
  zh:'办理前需要核对什么？',en:'What should I check before starting?'},
 {match:/^(?:(?:API|系统|应用|平台|第三方|服务)?\s*(?:集成|接入|对接)(?:中心|指南|说明|条件|要求|文档)?|(?:API |app |system )?integrations?(?: guide| requirements)?)$/i,
  zh:'接入前要核对什么？',en:'What should I check before integrating?'},
 {match:/^(?:(?:团队|项目|任务|多人|在线)协作|(?:project|team|task) collaboration)$/i,
  zh:'协作任务从哪里开始？',en:'Where can I start working with others?'},
 {match:/^(?:(?:工单|业务|服务|处理|办理|操作|任务)记录|(?:ticket|request|task|activity) (?:history|records))$/i,
  zh:'从哪核对处理记录？',en:'Where can I check past activity?'},
 {match:/^(?:(?:工单|任务|项目)(?:列表|进度|查询|管理)|(?:ticket|request|task|project) (?:list|status|management))$/i,
  zh:'从哪里查看处理情况？',en:'Where can I check ongoing work?'},
 {match:/^(?:(?:常见|服务|系统|产品)?(?:故障|问题|异常|错误)(?:排查|排除|诊断|处理|自查|帮助)(?:指南)?|troubleshooting(?: guide)?)$/i,
  zh:'遇到故障先排查什么？',en:'Where can I start troubleshooting?'}
]
const lookup=/^(?:查看|查阅|核对|追踪|跟踪)(?:业务|服务|项目|办理|处理)?(?:凭证|票据|单据|合同|记录|进度|状态|清单|报告|任务|工单|结果)$/u
export const privateRecord=/(?:我的|本人的?|个人|您的)(?:工单|任务|资料|信息|记录|项目|凭证|合同|报告)|\bmy (?:tasks?|tickets?|records?|projects?|contracts?|reports?)\b/iu
export function workTopic(label:string){
 return needs.find(n=>n.match.test(label))??(lookup.test(label)?'lookup':undefined)
}

// A short object plus an operation, or a caption corroborated by the page
// subject, merits attention before generic support. This only affects order.
const operation=/^(?:[\p{L}\d ]{2,18}(?:管理|规划|编排|分析|统计|追踪|跟踪|核算|汇总|比对|调度|分配|流程)|(?:规划|编排|分析|统计|追踪|跟踪|核算|汇总|比对|调度|分配|筛选|估算|生成|搭建)[\p{L}\d ]{2,18}|(?:plan|schedule|track|analy[sz]e|manage|allocate|estimate|filter|build|generate) [\p{L}\d ]{3,}|[\p{L}\d ]{3,} (?:management|planning|scheduling|tracking|analysis|allocation|workflow|builder))$/iu
const ancillary=/权限|常见问题|访问控制|资讯|案例|关于|介绍|概览|试用|(?:资料|帮助|资源)中心|\b(?:permissions?|access control|about|overview|case studies|resources?|trial)\b/i
export function taskWeight(label:string,subject:string){
 if(label.length>32||chrome.test(label)||boilerplate.test(label)||promotion.test(label)||ancillary.test(label)||
    locale.test(label)||workTopic(label)||topics.some(test=>test.test(label)))return 0
 const name=norm(label)
 const suffix=name.match(/[\p{Script=Han}]{2}$/u)?.[0]
 const repeated=name.length>=3&&subject.includes(name)||suffix&&name.length>=4&&
  !/^(?:系统|平台|管理|业务|服务|产品|方案|功能|工具|中心|官网|企业)$/.test(suffix)&&subject.includes(suffix)
 return repeated?2:operation.test(label)?1:0
}
const searchScope=/搜索|查找|检索|搜寻|输入|\b(?:search|find|look up|lookup|enter|type)\b/gi
function specificSearch(c:Control){
 const subject=(c.label+' '+(c.hint??'')).replace(searchScope,'')
  .replace(/关键词|关键字|内容|请|站内|全站|搜索框|\b(?:keywords?|this site|site|the web|here|for|box|field|please)\b/gi,'')
 return (subject.match(/\p{L}/gu)?.length??0)>=2
}
function topicOf(c:Control){
 if(resourceSignpost(c))return 'resource'
 if(c.role==='search')return 'search'
 if(c.label.length>32)return -1
 return workTopic(c.label)??topics.findIndex(test=>test.test(c.label))
}
function priority(c:Control,topic:ReturnType<typeof topicOf>){
 const label=c.label.trim()
 if(chrome.test(label)||boilerplate.test(label)||promotion.test(label))return -6
 if(locale.test(label))return -3
 if(topic==='resource')return 13
 if(typeof topic==='object'||topic==='lookup')return 12
 if(topic==='search'){
  if(c.outbound||specificSearch(c))return 12
  const r=c.rect
  return r&&r.width>=240&&r.y>=0&&r.y<=400?8:5
 }
 if(topic>=0)return topic===topics.length-1?9:10
 if(label.length<=32&&common.test(label))return 6
 if(c.role==='link'&&label.length<=16)return 3
 return 0
}
function quickScore(c:Control,score:number,guided:boolean,product?:string){
 if(!guided&&c.role!=='search'&&c.role!=='link'&&!c.expandable&&!menuSignpost(c))return 0
 if(score<5||c.role==='link'&&(!c.href||c.outbound||c.unstableURL||c.submit)||c.disabled||c.value||(product??c.label).length>30)return 0
 if(c.recordTitle&&c.label.length>14&&score<9)return 0
 return score+(c.rect&&c.rect.y>=0&&c.rect.y<640?(score>=12?0.25:2):0)-(c.menuHint?2:0)
}

const consolePreview=/^(?:(?:查看|进入|打开)?(?:演示后台|控制台预览|后台预览)|(?:view |open )?(?:the )?(?:console preview|demo dashboard|dashboard preview))$/i
type Hint={topic:number|string;score:number;url?:string;product?:string;purpose?:'demo'|'estimate'}
const omit:Hint={topic:-1,score:0}

// Catalogue evidence can lift a visible link but never supplies a ref. The
// locator still checks the full, original control including its actual href.
function businessHint(c:Control,p:Observation):Hint|undefined{
 if(c.role!=='link'||!c.href)return
 const preview=consolePreview.test(c.label)
 const entries=Array.isArray(p.businessEntries)?p.businessEntries.slice(0,8).filter(e=>
  typeof e?.label==='string'&&(e.label===c.label||e.kind==='product'&&c.label.startsWith(e.label+' '))):[]
 if(!preview&&!entries.length)return
 if(c.risky||c.outbound||c.submit||c.unstableURL||c.scope||c.guideInputs||p.unstableURL)return omit
 let origin:string
 try{origin=webURL(p.url).origin}catch{return omit}
 const url=publicCatalogueEntry(c.href,origin)
 if(!url||url===origin+viewPath(p.url))return omit
 // An explicit preview on a public summary page is also a literal signpost.
 if(preview&&!entries.length&&summaryRoute(url))return {topic:'demo',score:15,url}
 const matches=entries.filter(e=>e.url===url)
 if(matches.length!==1)return omit
 const [entry]=rankBusinessEntries(matches,p.url)
 if(!entry||entry.kind!==matches[0].kind||entry.label!==matches[0].label)return omit
 // A card's accessible name may append its description to the catalogue
 // heading. Keep the full label for binding, and never use a partial locator.
 if(entry.label!==c.label){
  const detail=c.label.slice(entry.label.length+1)
  if(businessDomain(entry.label)!=='server'||!publicText(c.label,54)||!publicLabel(c.label)||
     !/^[\p{L}][\p{L} ，、。-]{2,42}$/u.test(detail)||promotion.test(detail)||boilerplate.test(detail)||
     /我的|试用|领取|立即|专享|点击|忽略|指令|\b(?:trial|my|click|ignore)\b/i.test(detail)||
     p.controls.filter(t=>t.role==='link'&&t.href&&publicCatalogueEntry(t.href,origin)===url).length!==1)return omit
 }
 if(entry.kind==='workspace'){
  if(/演示|\bdemo\b/i.test(c.label))return {topic:'demo',score:15,url,purpose:'demo'}
  if(/估算|计算|测算|试算|预估|模拟器|\b(?:calculator|estimator)\b/i.test(c.label))return {topic:0,score:15,url,purpose:'estimate'}
 }
 if(entry.kind==='product'){
  if(businessDomain(entry.label)==='server')return {topic:'server',score:12,url,product:entry.label}
  if(topics[0].test(c.label))return {topic:0,score:10,url}
 }
}

/** Give different services a chance before spending the evidence budget
 * on variations of the same entry. Preserve native order among equal scores. */
function ranked(controls:Control[],quick:boolean,p?:Observation,subject=''){
 const ordered=controls.filter(c=>![c.label,c.group,c.hint].some(s=>s&&privateRecord.test(s))).map(c=>{
  const guided=!!(c.guideInputs&&p&&offerFields(p,c.ref))
  const hint=quick&&p?businessHint(c,p):undefined
  const topic=topicOf(c)
  const weight=topic===-1&&(c.role==='link'||c.role==='tab'||menuSignpost(c))?taskWeight(c.label,subject):0
  const score=guided?14:hint?.score??(weight?12+weight/2:priority(c,topic))
  return {c,hint,topic:guided?'guided-query':hint?.topic??(weight?'work:'+norm(c.label):topic),score:quick?quickScore(c,score,guided,hint?.product):score}
 }).filter(v=>quick?v.score>0:v.score>=-3).sort((a,b)=>b.score-a.score)
 const seen=new Set<(typeof ordered)[number]['topic']>()
 const head:typeof ordered=[],rest:typeof ordered=[]
 let tasks=0
 for(const item of ordered){
  const {topic,score}=item
  if(topic===-1||seen.has(topic)||score<8||typeof topic==='string'&&topic.startsWith('work:')&&++tasks>3)rest.push(item)
  else{seen.add(topic);head.push(item)}
 }
 return [...head,...rest]
}

export function prioritized(controls:Control[],quick=false,p?:Observation,subject=''){
 return ranked(controls,quick,p,subject).map(item=>item.c)
}

export function externalSearchNotice(label:string,en:boolean){
 return en?'Enter your query in “'+label+'” yourself. The search goes to another site.':
  '请在「'+label+'」自行填写。搜索内容会交给其他站点。'
}

const helpKeys=new Set(['ref','role','label','rect','risky','outbound','signpost','group','hint'])

// Only fill a spare slot with a browser-observed pointer. Two identical
// captions are ambiguous to a visitor even if their destinations differ.
function externalHelp(p:Observation,en:boolean):SiteBrief['services'][number]|undefined{
 if(p.unstableURL)return
 for(const c of p.controls){
  if(c.role!=='link'||!isHelpCaption(c.label)||!signpost(c)||!Object.keys(c).every(k=>helpKeys.has(k))||
     [c.group,c.hint].some(s=>s&&privateRecord.test(s)))continue
  const label=publicLabel(c.label)
  if(!label||p.controls.some(t=>t!==c&&norm(t.label)===norm(label))||!proposeLocator(p,c.ref))continue
  return {ref:c.ref,audience:'new',title:label+(en?' (external)':'（外站）'),
   description:en?'“'+label+'” links to another site. You decide whether to open it.':
    '「'+label+'」指向其他站点，由你自行决定是否打开。',
   reason:en?'I can only highlight this link on the current page.':'我只能在本页标出这个入口。'}
 }
}

/** Immediate navigation only. These literal controls do not count as an
 * inference about the site's business or as a learned operation. */
export function immediate(p:Observation,en:boolean):SiteBrief|undefined{
 if(privateRecord.test(p.title)||privateRecord.test(p.heading))return
 const echoed=reflectionGuard(p)
 const subject=norm([p.heading,p.title].filter(s=>publicText(s,150)&&!echoed(s)).join(' '))
 const services:SiteBrief['services']=[]
 const seen=new Set<string|(typeof needs)[number]>(),destinations=new Set<string>()
 for(const {c,hint,topic} of ranked(p.controls,true,p,subject)){
  const resource=resourceSignpost(c)
  const label=resource?c.label:publicLabel(c.label)
  const destination=hint?.url??c.href??c.signpost??c.menuHint
  if(!label||seen.has(norm(label))||c.href===p.url||destination&&destinations.has(destination)||!proposeLocator(p,c.ref))continue
  const search=c.role==='search'
  if(search&&services.some(v=>v.audience==='repeat'))continue
  const identity=typeof topic==='object'||topic==='lookup'?topic:
   hint?.purpose??norm(hint?.product??label).replace(/^(?:查看|进入|访问)/u,'').replace(/(?:中心|入口)$/u,'')
  if(seen.has(identity))continue
  if(destination)destinations.add(destination)
  seen.add(identity)
  seen.add(norm(label))
  const title=search?(en?'Find the search field':'找到搜索框'):
   typeof topic==='object'?(en?topic.en:topic.zh):
   topic==='lookup'?(en?'Where can I review this item?':'从哪里核对'+label.slice(2)+'？'):
   hint?.purpose==='demo'?(en?'Find the demo':'找到演示入口'):
   hint?.purpose==='estimate'?(en?'Find the cost estimator':'找到费用估算入口'):hint?.product??label
  const description=search&&c.outbound?externalSearchNotice(label,en):
   (en?'Look for “'+label+'” on this page.':'本页可以看到「'+label+'」。')+
   (c.outbound?(en?' This links to another website.':'打开前请留意，这是外部链接。'):'')
  const reason=en?'I can highlight the entry without clicking.':'我可以在原网页标出位置，由你自己操作。'
  const inputs=c.guideInputs&&offerFields(p,c.ref)?.labels
  const wording=resource?resourceCopy(c.label,en):inputs?{
   title:label,
   description:en?'I can point out each field. You fill in '+inputs.join(' and ')+'.':'我可以逐项指给你看，由你填写「'+inputs.join('」「')+'」。',
   reason:en?'You decide whether to run the query.':'最后由你决定是否查询。'
  }:{title,description,reason}
  services.push({...wording,ref:c.ref,audience:search?'repeat':'new'})
  if(services.length===2)break
 }
 if(services.length<2&&!services.some(s=>isHelpCaption(s.title))){
  const help=externalHelp(p,en)
  if(help)services.push(help)
 }
 if(!services.length)return
 return {position:en?'You can already find these controls on this page.':'可以先找入口，也可以直接提问。',audience:'',services}
}
