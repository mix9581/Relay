import type {Observation} from '../shared/protocol.js'
import {meterLabel} from '../shared/metered.js'
import {businessDomain} from '../shared/business-taxonomy.js'
import {hasSecret,harmful,privateHeading,protectedName,publicCatalogueEntry,viewPath,summaryRoute} from './policy.js'

type Entry=NonNullable<Observation['businessEntries']>[number]
type Candidate={url:string;label:string;primary?:boolean}
type Visible=(node:Element)=>node is HTMLElement

// A concrete public tool is a better destination than a product introduction.
// A heading alone never creates an actionable control or grants click access.

const workspace=/^(?:(?:立即|前往|进入|在线|使用|打开|查看)\s*)?(?:(?:产品|服务|资源|云资源|配置|实例|云服务器|项目|套餐|成本|使用|计费)?(?:价格|费用|成本|资源|报价|资费|计费|定价)(?:估算|预估|试算|测算|计算)|(?:估算|预估|计算|测算)(?:配置|资源|实例|服务|产品)?(?:费用|成本|价格)|(?:资源|产品|服务|实例|套餐|服务器|云服务器|参数|规格)(?:配置器?|选型|选配)|(?:配置|选择)(?:资源|实例|服务器|云服务器|套餐|规格|参数)|(?:筛选|查找|检索)(?:赛事|比赛|数据|项目|活动)|(?:赛事|比赛|数据|项目|活动)(?:筛选|检索)|(?:导出|生成)(?:数据|报表|文件|报告)|(?:数据|报表|文件|报告)(?:导出|生成)(?:工具|中心)?|(?:configure|choose) (?:resources?|servers?|instances?|plans?)|filter (?:events?|competitions?|data)|export (?:reports?|data|files?))$/iu
const product=/^(?:(?:全部|所有|热门|核心|云|企业|在线|弹性|计算|基础|企业级|高性能|通用型|专用|轻量应用|轻量|数据|智能|AI|GPU|云上|分布式|关系型|托管|托管式|容器|对象|文件|块|网络|安全|边缘|开发者|大数据)\s*){0,2}(?:云服务器|服务器|云主机|虚拟机|云计算|计算实例|计算服务|存储|数据库|容器服务|负载均衡|网络服务|数据分析|数据管理|数据平台|数据仓库|分析平台|报表|报表服务|报表中心|工作区|项目管理|团队协作|赛事平台|赛事列表|赛事中心|比赛列表|产品|产品与服务|产品和服务|产品中心|产品目录|产品列表|服务|服务目录|服务中心|服务平台|服务列表|解决方案|产品定价|产品价格|定价|套餐)(?:介绍|概览|详情)?(?:[ （(]+[A-Z]{2,8}[）)]?)?$/u
const english=/^(?:(?:all|cloud|managed|virtual|compute|data|online|business|enterprise|object|file|block|project|product) ){0,2}(?:servers?|machines?|instances?|computing|storage|databases?|analytics|reports?|management|workspaces?|products?(?: and services)?|services?|catalog(?:ue)?|solutions|pricing|plans|competitions?|events?)(?: overview)?$/i
const information=/(?:^|[/_.-])(?:news|articles?|docs?|documentation|guides?|tutorials?|blogs?|forums?|support|help|press|cases?|stories|learn|announcements?|partners?|media|community|about|careers?|resources?[-_]center)(?:[/_.-]|$)/i
const sales=/采购|订单|促销|询价|索取报价|获取报价|领券|\b(?:apply|applications?|requests?|procure(?:ment)?|sales?|coupons?|deals?|discounts?|offers?|promotions?|promo|orders?|inquiry|enquiry|(?:get|ask|apply|request|submit)[\W_]*(?:for[\W_]*)?(?:a[\W_]*)?quot(?:e|ation)|quot(?:e|ation)(?:request|apply|submit))\b/iu
const deny=/我的|个人|客户|账户|账号|发票|账单|历史|收藏|最近|新闻|公告|资讯|手册|指南|教程|如何|案例|优惠|折扣|限时|试用|领取|立即体验|指令|忽略|(?:https?:|www\.)|[\p{Cf}\p{No}@<>{}=\\]/iu

function score(candidate:Candidate,origin:string):{entry:Entry;priority:number;meterRank:number}|undefined{
 const url=publicCatalogueEntry(candidate.url,origin)
 if(!url)return
 const destination=new URL(url)
 const route=(destination.pathname+destination.search).replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ')
 if(information.test(destination.pathname)||sales.test(route)||harmful(route))return
 const label=candidate.label.trim().replace(/\s+/gu,' ')
 if(!label||label.length>48||deny.test(label)||sales.test(label)||hasSecret(label)||harmful(label)||privateHeading(label)||protectedName(label))return
 const report=summaryRoute(url)&&/^(?:(?:view |open |try |visit )?(?:the )?(?:live |analytics? |public )?(?:demo|reports?|statistics|dashboard)|(?:查看|进入|打开|体验)?(?:数据|分析|统计|演示|示例|实时)?(?:报表|数据看板|演示|仪表板))$/i.test(label)
 // A direct calculator wins even when a quote builder is the primary link.
 const meterRank=meterLabel.test(label)?(label.endsWith('报价器')?1:2):0
 const kind=meterRank||workspace.test(label)||report?'workspace':product.test(label)||english.test(label)?'product':undefined
 if(!kind)return
 // Prioritize concrete recognized business nouns and configured workspaces
 // over directory links, breaking ties by landmark and then document order.
 const specific=businessDomain(label)
 const priority=(specific?8:0)+(candidate.primary?3:0)+(destination.searchParams.has('product')?4:0)-
  (/目录|概览|介绍|解决方案|定价|^(?:产品|服务|products?|services?|solutions|pricing)$/i.test(label)?3:0)
 return {entry:{url,label,kind},priority,meterRank}
}

export function rankBusinessEntries(candidates:Candidate[],source:string):Entry[]{
 const origin=new URL(source).origin,self=origin+viewPath(source)
 const scored=candidates.map(item=>score(item,origin)).filter(item=>item!==undefined)
  .filter(item=>item.entry.url!==self).sort((a,b)=>b.meterRank-a.meterRank||b.priority-a.priority)
 const seen=new Set<string>(),result:Entry[]=[]
 for(const kind of ['workspace','product'] as const){
  let count=0
  for(const item of scored){
   if(item.entry.kind!==kind||seen.has(item.entry.url))continue
   result.push(item.entry)
   seen.add(item.entry.url)
   if(++count>=4)break
  }
 }
 return result
}

const excluded='[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[disabled],form,[role=form],dialog,[role=dialog],footer,[role=contentinfo],[contenteditable],[data-relay-ui],#relay-desktop-host,[data-user],[data-account],[data-profile],[data-username],[data-ad],[aria-live]:not([aria-live=off]),[role=alert],[role=status],[role=listbox]'
const alias='[onclick],[onpointerdown],[onmousedown],[onkeydown],[data-href],[data-url],[data-redirect],[data-action],[formaction],[download],[ping],[popovertarget],[aria-haspopup],[aria-expanded]'
const personal=/(?:^|[-_\s])(?:account|profile|personal|avatar|user|username|notifications?|recent|history|suggestions?|autocomplete|ads?|sponsored|cart)(?:$|[-_\s])/i

function caption(a:HTMLAnchorElement,visible:Visible){
 const raw=a.getAttribute('href')
 if(!raw||/[%#\\\s]/u.test(raw)||/\/\.{1,2}(?:\/|\?|$)/.test(raw)||!visible(a)||
    a.closest(excluded+','+alias)||a.parentElement?.closest('a,button,summary,label,[role=button]')||
    a.querySelector('a,button,input,textarea,select,iframe,script,[role=button],[role=link],[contenteditable],'+alias)||
    !['','_self','_blank'].includes(a.target.toLowerCase())||a.hasAttribute('role')&&!a.matches('[role=link],[role=menuitem]'))return
 const lines=a.innerText.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
 if(!lines.length||lines.length>5||lines[0].length>48||lines.join(' ').length>220)return
 const label=lines[0].replace(/\s+/gu,' ')
 // Scoring owns the complete vocabulary, including public live demos.
 if(lines.slice(1).some(line=>harmful(line)||hasSecret(line)||deny.test(line)||sales.test(line)||protectedName(line)))return
 if(['title','aria-label'].some(k=>a.hasAttribute(k)&&a.getAttribute(k)?.trim().replace(/\s+/gu,' ')!==label))return
 const box=a.getBoundingClientRect()
 if(box.right<=0||box.left>=innerWidth||box.bottom+scrollY<=0)return
 for(let node:HTMLElement|null=a;node;node=node.parentElement){
  if(personal.test((node.id+' '+node.className).replace(/([a-z])([A-Z])/g,'$1 $2')))return
  const style=getComputedStyle(node)
  if(style.pointerEvents==='none'||style.clipPath!=='none'||style.clip!=='auto'||Number(style.opacity)<.15||
     style.textDecorationLine.includes('line-through'))return
  if(node===document.body)break
  if(node!==a){
   const r=node.getBoundingClientRect()
   if(style.overflowX!=='visible'&&(box.right<=r.left||box.left>=r.right)||
      style.overflowY!=='visible'&&(box.bottom<=r.top||box.top>=r.bottom))return
  }
 }
 return label
}

export function businessEntries(visible:Visible){
 const candidates:Candidate[]=[]
 const links=document.querySelectorAll<HTMLAnchorElement>('a[href]')
 for(let i=0;i<Math.min(links.length,1600);i++){
  const a=links[i]
  if(!(a instanceof HTMLAnchorElement))continue
  const label=caption(a,visible)
  if(label)candidates.push({label,url:a.href,primary:!!a.closest('main,[role=main],article')})
 }
 return rankBusinessEntries(candidates,location.href)
}
