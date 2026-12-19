import type {Observation} from '../shared/protocol.js'
import {reflectionGuard} from '../shared/public-context.js'
import {bool,jsonString,num,object,think} from './mind.js'
import {norm,routeId,siteRoot} from './observe.js'
import {appendSteps} from './plans.js'
import {catalogues,type Catalogue} from './public-catalogue.js'
import {publicLookup,sameDestination} from './public-lookup.js'
import {checkPathPage,pathTarget,pathURL,possibleArrival,publicText,serviceRequest} from './service-path-policy.js'
import {publicReadingRoute,type VerifiedVisits} from './table-manual.js'
import {Stop,type Attempt,type Experience} from './types.js'

const incidental=/新闻|资讯动态|集团动态|活动|促销|优惠|特惠|限时|广告|公告|企业(?:动态|文化|介绍|荣誉)|历史沿革|关于我们|公司(?:简介|动态|文化)|媒体报道|投资者关系|加入我们|招聘|\b(?:press|news(?:room)?|events?|promotions?|offers?|about us|careers?|company culture|investor relations)\b/iu
const claim=/[\d%¥￥$€]|无限量|永久免费|保证|全部支持|已确认|\b(?:guaranteed|unlimited|always free|confirmed)\b/iu

/** The digest binds every visible choice to its actual link. A changed order
 * or fresh ref is harmless. Never keep only a convenient subset of the list. */
function common(a:Observation,b:Observation):Catalogue[]{
 if(!a.revision||!b.revision||a.revision===b.revision||a.url!==b.url)return []
 try{
  const origin=siteRoot(a.url)
  checkPathPage(a,origin)
  checkPathPage(b,origin)
  const keys=new Set(catalogues(b).map(g=>g.key))
  return catalogues(a).filter(g=>keys.has(g.key)&&!incidental.test(g.section)&&g.items.every(({choice,control:c})=>
   !!c.href&&pathURL(c.href,origin)&&!incidental.test(choice)&&publicText(choice,56)))
 }catch{return []}
}
export function hasSharedCatalogue(a:Observation,b:Observation):boolean{
 return common(a,b).length>0
}
type PickList={related:boolean;menu:number;first:number;second:number;title:string;summary:string;label:string}

/** A reviewed route is only the prefix of a candidate. The caller must run
 * both examples in new windows and check the evidence before saving it. */
export async function extendCatalogue(x:Experience,first:Observation,v:VerifiedVisits,agent:string):Promise<Attempt|undefined>{
 const [a,b]=v.pages,origin=x.origin,entry=first.url
 const steps=structuredClone(v.steps)
 if(!publicReadingRoute({steps,entry,origin})||!steps.every(step=>step.anchor.role==='link')||
    !pathTarget(steps[0],first,origin)||!pathURL(a.url,origin)||!possibleArrival(steps.at(-1)!,routeId(a.url),origin)||
    steps.some(step=>step.page===routeId(a.url))||!serviceRequest(v.request,v.request)||incidental.test(v.request))return
 const guards=[first,a,b].map(reflectionGuard)
 const reflected=(s:string)=>guards.some(test=>test(s))
 if(reflected(v.request))return
 const inherited=new Set(first.controls.filter(c=>c.role==='link').map(c=>c.href))
 const groups=common(a,b).filter(g=>!g.items.every(i=>inherited.has(i.control.href))&&
   !g.items.some(({choice,control:c})=>reflected(choice)||reflected(c.group??'')||
    reflected(decodeURIComponent(new URL(c.href!).pathname))||sameDestination(entry,c.href!)||
    steps.some(step=>possibleArrival(step,routeId(c.href!),origin))))
 if(!groups.length)return
 const response=await think<PickList>(x,agent,'extend-catalogue',[
  'Independently pick one coherent public list for the reviewed customer service. All its choices must be comparable items where customers need the same factual lookup. For example, they may need to check an item’s actual use or a service requirement.',
  'Use zero-based indexes for menu and two different representative choices (first and second) within it. These are candidates for new trials. Nothing about the detail pages has been verified yet.',
  'Name the exact fact to check in the lookup title, short summary, and give a short field label for the choice. Never predict the answer. Exclude examples, numbers, claims, personal information, transaction instructions and URLs.',
  'If no list directly helps the stated need, set related=false and indexes to -1. Reject generic menus, mixed purposes, events, corporate news, advertising, promotions and mere navigation.',
  JSON.stringify({request:v.request,menus:groups.map(g=>({group:g.items[0].control.group,choices:g.items.map(i=>i.choice)}))})
 ].join('\n'),object({related:bool,menu:num,first:num,second:num,title:jsonString,summary:jsonString,label:jsonString}))
 if(response?.related!==true||![response.menu,response.first,response.second].every(Number.isInteger)||
    response.first===response.second)return
 const selected=groups[response.menu]
 if(!selected)return
 const one=selected.items[response.first],two=selected.items[response.second]
 if(!one||!two)return
 const [title,summary,label]=[response.title,response.summary,response.label].map(s=>typeof s==='string'?s.normalize('NFKC').trim():'')
 if(title.length>64||summary.length>115||label.length>40||!serviceRequest(title,summary)||!serviceRequest(label,label)||
    [title,summary,label].some(s=>claim.test(s)||incidental.test(s)||reflected(s)||
     selected.items.some(i=>norm(s).includes(norm(i.choice)))))return
 const task:Attempt={origin,entry,steps,agent,title,summary,fields:[],examples:[{},{}]}
 try{
  appendSteps(task,{title,summary,end:true,openRecord:false,steps:[{
   ref:one.control.ref,kind:'select',name:label,sample:one.choice,alternative:two.choice
  }]},a)
  if(publicLookup(task)&&task.steps.at(-1)?.anchor.searchKey===selected.key)return task
 }catch(e){
  if(!(e instanceof Stop))throw e
 }
}
