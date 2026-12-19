import {meterDuration,meterLabel} from '../shared/metered.js'
import {meterEntry} from '../extension/meter-route.js'
import {learnMeter} from './meter-practice.js'
import {pricePanel,pricesLoading,waitForPrices} from './estimate-loading.js'
import {harmful,publicCatalogueEntry,reportQuery} from '../shared/policy.js'
import type {Observation} from '../shared/protocol.js'
import {eventTerms as event,eventFilterTitle as compatibleTitle,type WorkflowKind} from '../shared/workflow.js'
import {closeTrial,delay,digest,norm,observe,openTrial,request,startURL} from './observe.js'
import {Stop,stopped,type Experience,type Skill} from './types.js'
import {planPage} from './plan-check.js'
import {pathStep} from './service-path-policy.js'
import {studyWorkflow} from './workflow.js'

type Candidate=NonNullable<Observation['businessEntries']>[number]
type Goal={kind:WorkflowKind;needsExport:boolean}
const kindOf=(p:Observation)=>p.reportView?'report':p.workflow?.kind??(p.workflowOpener==='wk-expand'?'filter':planPage(p)?'plan':undefined)
const relevant=(p:Observation)=>!!kindOf(p)
const server=/服务器|云主机|虚拟机|云资源|实例|\b(?:cloud|servers?|virtual machines?|instances?|vms?)\b/i
const price=/报价|估价|价格|费用|成本|多少钱|\b(?:quotes?|pricing|prices?|costs?)\b/i
const tools:Record<WorkflowKind,RegExp>={
 filter:event,
 meter:/按量|小时|计价|价格|pricing|hourly/i,
 plan:/套餐|版本|定价|价格|资费|\b(?:plans?|pricing|packages?|tiers?)\b/i,
 estimate:/定价|资费|计费|选配|选型|配置|\b(?:configure|resources?|plans?)\b/i,
 report:/报表|统计|数据分析|数据看板|仪表板|演示|\b(?:reports?|statistics|analytics|dashboard|demo)\b/i
}
const lookup=/请|麻烦|帮我|给我|我要|我想|一下|查看|看看|查询|核对|显示|的|\b(?:please|get|show|me|a|the|see|view|check|for|by|of|and)\b/gi
const genericPrice=/配置|规格|资源|预估|估算|报价|估价|价格|费用|成本|试算|测算|计算器?|\b(?:configuration|estimate|calculator|calculate|costs?|pricing|prices?|quotes?)\b/gi
const genericReport=/按|最近|过去|近|上|本|[一二三四五六七八九十百两\d]+|个|天|周期?|月|年|切换|选择|并|导出|下载|统计|网站|站点|数据|报表|汇总|指标|\b(?:switch|change|select|reporting|reports?|period|statistics|stats|analytics|site|website|data|metrics|export|download|past|last|days?|weeks?|months?|years?)\b/gi
const only=(q:string,terms:RegExp)=>!q.replace(terms,' ').replace(lookup,' ').replace(/[\s,.?!。？！、]/g,'')
// Reduce a request to a local capability. Keep the original words and any
// concrete values out of the learner, the saved task and diagnostics.
export function businessGoal(request:string):Goal|'blocked'|undefined{
 const q=norm(request).replace(/购买时长|报名中|报名状态|报名开放|开放报名/g,' ')
 if(harmful(q.replace(/下载|\bdownload\b/g,''))||
  /报名|参赛|买|采购|部署|注册|开通|不要|别帮|无需|\b(?:enroll|enter|deploy|not|never)\b/.test(q))return 'blocked'
 if(meterDuration(request))return {kind:'meter',needsExport:false}
 const needsExport=/导出|下载|\b(?:export|download)\b/.test(q)
 const filter=event.test(q)&&/筛选|过滤|查找|搜[索寻]|检索|找到|\b(?:filters?|find|search|refine)\b/.test(q)
 const plan=/(?:套餐|版本|付费方案|产品方案|\b(?:plan|tier)s?\b)/i.test(q)&&
  /对比|比较|限额|价格|资费|费用|多少钱|容量|人数|成员|席位|\b(?:costs?|pricing|prices?|compare|seats?|limits?)\b/i.test(q)
 const estimate=price.test(q)&&(server.test(q)||only(q,genericPrice)&&
  /配置|预估|估算|报价|估价|试算|测算|计算|\b(?:configuration|quotes?|estimate|calculator|calculate)\b/.test(q))
 const report=/访问(?:量|数|统计|数据|指标|概况|报表|报告|次数)|访客|浏览量|网站流量|\b(?:visitors?|visits?|page ?views?|site traffic|web analytics)\b/.test(q)||
  /报表|统计周期|统计数据|\b(?:reports?|reporting period|analytics|stats|statistics)\b/.test(q)&&only(q,genericReport)
 if(!filter&&!estimate&&!report&&!plan)return
 if(Number(filter)+Number(estimate)+Number(report)+Number(plan)!==1||!report&&(needsExport||/报表|\breports?\b/.test(q))||
  /教程|说明书|报名表|规则|赛程|排行榜|排名|发票|转化率|\b(?:tutorial|rules|leaderboard|conversion rate)\b/.test(q))return 'blocked'
 return {kind:report?'report':filter?'filter':plan?'plan':'estimate',needsExport}
}
function possible(c:Candidate,goal:Goal){
 if(typeof c.label!=='string')return false
 return goal.kind==='meter'&&meterLabel.test(c.label)||tools[goal.kind].test(c.label)||goal.kind==='estimate'&&(server.test(c.label)||price.test(c.label))||
  c.kind==='product'&&/^(?:产品|产品中心|产品目录|产品与服务|服务中心|产品列表|products?|catalogue|services?)$/i.test(c.label)
}
function cleanEntries(o:Observation,origin:string):Candidate[]{
 if(o.sensitive||o.denied||o.verification||o.protectedText||!Array.isArray(o.businessEntries))return []
 return o.businessEntries.slice(0,8).filter(c=>c&&['workspace','product'].includes(c.kind)&&
  typeof c.url==='string'&&publicCatalogueEntry(c.url,origin)===c.url)
}
export function hasBusinessArea(p:Observation){
 return relevant(p)||p.meterLanding===true||pricesLoading(p)||!!p.businessEntries?.length
}
// Keep public navigation links that were painted before hydration. The
// live page and its controls remain untouched. Every link is opened and
// independently verified before it can support a reusable operation.
export function discoveryPage(previous:Observation,latest:Observation,origin:string):Observation{
 if(previous.url!==latest.url||previous.unstableURL||latest.unstableURL||latest.sensitive||
    latest.protectedText||latest.verification||latest.denied||relevant(latest))return latest
 const links=new Map<string,Candidate>()
 for(const item of [...cleanEntries(latest,origin),...cleanEntries(previous,origin)])if(!links.has(item.url))links.set(item.url,item)
 return links.size?{...latest,businessEntries:[...links.values()].slice(0,8)}:latest
}
// Some responsive headers only offer a collapsed menu. A public desktop
// visit may expose that same site's actual product catalogue. Never infer
// a child URL from the label or carry a personalised path into practice.
export function shouldRevisitHome(p:Observation){
 if(hasBusinessArea(p)||p.sensitive||p.denied||p.verification||p.protectedText||p.unstableURL)return false
 try{
  const u=new URL(p.url)
  if(u.protocol!=='https:'||u.origin+u.pathname!==p.url||
   !/^\/(?:(?:zh(?:-cn)?|en(?:-us)?)\/?|index\.html?)?$/i.test(u.pathname))return false
 }catch{return false}
 const signals=/产品|云服务|云平台|云计算|大模型|云上|价格|定价|计费|套餐|解决方案|控制台|统计报表|数据看板|数据分析|赛事|比赛|黑客松|\b(?:products?|pricing|plans|solutions|cloud|analytics|reports?|dashboard|hackathon|events?)\b/i
 if(p.publicMenus?.length)return true
 if(!p.controls.length)return false
 if(signals.test(p.title)||signals.test(p.heading))return true
 // Service discovery already verifies ordinary directory links. Keep the
 // desktop trial for pending menus and any additional business signal.
 const pending=p.settling||p.controls.some(c=>c.expandable||c.menuHint)
 const directory=/^(?:产品列表|产品目录|product (?:list|catalog(?:ue)?))$/i
 return p.controls.some(c=>signals.test(c.label)&&
  (pending||c.role!=='link'||!directory.test(c.label)||!pathStep(p,c)))
}
// A request can narrow the visible routes. Only independent trials on
// the actual destination can produce a skill.
export async function studyBusinesses(x:Experience,first:Observation,known:Skill[],accept:(skill:Skill)=>Promise<void>,goal?:Goal){
 const here=startURL(first.url)
 const pending=(!goal||goal.kind==='estimate')&&pricesLoading(first)&&first.url===here&&
  publicCatalogueEntry(here,x.origin)===here?pricePanel(first):undefined
 const metered=first.meterLanding&&first.url===here&&meterEntry(here)&&!first.protectedText&&!first.sensitive&&
   !first.verification&&!first.denied&&(!goal||goal.kind==='meter')
 const visited=new Set<string>(pending||metered?[]:[here])
 const seen=new Set(known.filter(s=>s.workflow).map(s=>s.entry))
 const started=Date.now()
 let attempts=0,saved=0
 const active=()=>!saved&&Date.now()-started<80_000
 const room=()=>active()&&attempts<5
 const candidates=(p:Observation)=>cleanEntries(p,x.origin).filter(c=>!goal||possible(c,goal))
 async function open(entry:string){
  const tab=await openTrial(x,entry)
  let closing:Promise<void>|undefined
  const close=()=>closing??=closeTrial(x,tab)
  try{
   const page=await observe(x,tab)
   if(startURL(page.url)!==entry||page.unstableURL||page.protectedText)throw new Stop('这个入口不能稳定复用。','conflict')
   return {tab,page,close}
  }catch(e){await close();throw e}
 }
 async function examine(p:Observation,discovery?:Awaited<ReturnType<typeof open>>){
  if(!relevant(p)||goal&&kindOf(p)!==goal.kind)return
  if(goal?.kind==='filter'&&p.workflow&&!compatibleTitle(p.workflow.title))return
  const entry=startURL(p.url)
  if(seen.has(entry)||p.unstableURL||p.protectedText||entry!==p.url&&!(p.reportView&&reportQuery(p.url)))return
  seen.add(entry)
  // An anonymous destination reached by opening a verified public link is
  // already a clean exercise. It has only been observed. Use it once, then
  // release its slot before the independent second trial opens a new page.
  let first=discovery
  const skill=await studyWorkflow(x,p,async()=>{
   if(!first)return open(entry)
   const current=first
   first=undefined
   return {...current,page:p}
  })
  if(!skill||goal&&(skill.workflow?.kind!==goal.kind||goal.needsExport&&!skill.workflow.canExport||
   goal.kind==='filter'&&!compatibleTitle(skill.title)))return
  await x.checkpoint()
  await accept(skill)
  saved++
 }
 async function visit(candidate:Candidate,depth:number){
  if(!room()||visited.has(candidate.url))return
  visited.add(candidate.url)
  attempts++
  x.note('业务探索','observe',depth===1?'查看主页提供的业务入口。':'核对二级页面的实际办理条件。')
  try{
   if(candidate.kind==='workspace'&&meterEntry(candidate.url)&&meterLabel.test(candidate.label)&&
      !seen.has(candidate.url)&&(!goal||goal.kind==='meter')){
    const skill=await learnMeter(x,candidate.url)
    if(skill){
     await x.checkpoint()
     await accept(skill)
     saved++
     return
    }
   }
   const trial=await open(candidate.url)
   let page=trial.page
   try{
    const waits=[200,450,850,1350,1950,2400]
    if(candidate.kind==='workspace')waits.push(2000,2600)
    let reads=1
    for(const ms of waits){
     if(relevant(page)||candidate.kind==='product'&&candidates(page).some(c=>c.kind==='workspace')||!active())break
     await delay(ms,x.signal)
     page=await observe(x,trial.tab)
     reads++
     if(startURL(page.url)!==candidate.url||page.unstableURL||page.protectedText)return
    }
    if(active()&&candidate.kind==='workspace'&&(!goal||goal.kind==='estimate')&&pricesLoading(page)){
     page=await waitForPrices(x,trial.tab,page)
    }
    x.audit('workflow.destination',{depth,category:candidate.kind,entries:candidates(page).length,kind:kindOf(page)??'none',reads,settling:!!page.settling,elapsed:Date.now()-started})
    if(saved||!active()&&page.workflow?.kind!=='estimate')return
    if(relevant(page)&&(!goal||kindOf(page)===goal.kind))return await examine(page,trial)
   }finally{await trial.close()}
   if(!active())return
   if(depth<2){
    const entries=candidates(page).filter(c=>c.kind==='workspace')
    for(const next of entries.slice(0,2))if(room())await visit(next,depth+1)
   }
  }catch(e){
   if(x.signal.aborted||stopped(e)||e instanceof Stop&&e.code==='verification')throw e
   x.audit('workflow.declined',{reason:e instanceof Stop?e.code:'unavailable',depth})
  }
 }
 if(metered&&!seen.has(here))await visit({kind:'workspace',url:here,label:'价格计算器'},0)
 else if(relevant(first))await examine(first)
 else if(pending&&!seen.has(here))await visit({kind:'workspace',label:pending,url:here},0)
 let root=first
 const wantsMenu=first.publicMenus?.length&&!relevant(first)&&!candidates(first).some(c=>c.kind==='workspace')
 if(!saved&&room()&&(wantsMenu||shouldRevisitHome(first))){
  attempts++
  try{
   const trial=await open(first.url)
   try{
    let page=trial.page
    let advances=0
    const tried=new Set<string>()
    if(!relevant(page)&&!candidates(page).some(c=>c.kind==='workspace')){
     for(const wait of [0,320,640,980,1300]){
      if(wait){await delay(wait,x.signal);page=await observe(x,trial.tab)}
      if(!active()||page.url!==first.url||page.unstableURL||page.protectedText||relevant(page))break
      const section=page.publicMenus?.find(k=>!tried.has(k)&&(!goal||k==='products'||(goal.kind==='report'?k==='reports':k==='pricing')))
      if(!section){if(!first.publicMenus?.length&&!page.settling)break;continue}
      tried.add(section)
      x.note('业务探索','observe','在独立练习中展开公开导航，查找可直接办理的入口。')
      await request(x,{op:'study',step:section,revision:page.revision,tab:trial.tab})
      await delay(920,x.signal)
      page=await observe(x,trial.tab)
      if(page.url!==first.url||page.unstableURL||page.protectedText)return 0
      const found=candidates(page).filter(e=>e.kind==='workspace').length
      x.audit('workflow.menu',{section,found})
      if(found)break
     }
    }
    for(const ms of [230,350,470,580,700,800]){
     if(hasBusinessArea(page)||!active())break
     if(page.url!==first.url||page.unstableURL||page.protectedText)return 0
     if(ms>230){
      const after=await observe(x,trial.tab,true)
      if(after.url!==first.url||after.unstableURL||after.protectedText)return 0
      page=discoveryPage(page,after,x.origin)
      advances++
     }
     if(hasBusinessArea(page))break
     await delay(ms,x.signal)
     page=discoveryPage(page,await observe(x,trial.tab),x.origin)
     if(page.url!==first.url||page.unstableURL||page.protectedText)return 0
    }
    x.audit('workflow.browse',{advances,found:hasBusinessArea(page)})
    if(page.url===first.url&&!page.unstableURL&&!page.protectedText)root=discoveryPage(first,page,x.origin)
   }finally{await trial.close()}
   x.audit('workflow.home',{entries:candidates(root).length,form:relevant(root),ms:Date.now()-started})
   if(relevant(root)&&active())await examine(root)
  }catch(e){
   if(x.signal.aborted||stopped(e)||e instanceof Stop&&e.code==='verification')throw e
   x.audit('workflow.declined',{reason:e instanceof Stop?e.code:'unavailable',depth:0})
  }
 }
 if(!saved){
  const entries=candidates(root)
  const products=entries.filter(c=>c.kind==='product')
  const workspaces=entries.filter(c=>c.kind==='workspace')
  const queue=goal?[...workspaces,...products]:[...workspaces.slice(0,1),...products.slice(0,2),...workspaces.slice(1,2)]
  async function branch(){
   while(room()&&queue.length){
    const next=queue.shift()
    if(next)await visit(next,1)
   }
  }
  const settled=await Promise.allSettled(Array.from({length:goal?1:Math.min(2,x.config.parallel)},branch))
  for(const result of settled)if(result.status==='rejected')throw result.reason
 }
 x.audit('workflow.study',{visits:attempts,verified:saved,ms:Date.now()-started,source:digest(first.url)})
 return saved
}
