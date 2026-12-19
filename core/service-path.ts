import {hasSharedCatalogue} from './catalog-extension.js'
import type {Observation} from '../shared/protocol.js'
import {hasSecret} from '../shared/policy.js'
import {bool,choice,num,object,think} from './mind.js'
import {closeTrial,delay,digest,norm,observe,openTrial,resolveAnchor,routeId,safeText,trialEntry} from './observe.js'
import {publicRouteSnippet,routePreview} from './route-preview.js'
import type {VerifiedVisits} from './table-manual.js'
import {perform} from './plans.js'
import {verifiedOutline} from './route-outline.js'
import {maxRouteDepth,ordinaryRouteDepth,plainRouteLink,routeFocus} from './route-focus.js'
import {Stop,type Experience,type Step} from './types.js'
import {checkPathArrival,checkPathPage,destinationOf,facts,pathStep,pathTarget,possibleArrival,reached,serviceRequest,validPath,
 type Proof,type ServicePath} from './service-path-policy.js'

export {pathTarget,reached,validPath,type ServicePath}
type Request={title:string;description:string}
type PageSummary={destination:string;destinationKey:string;fresh:Proof[]}
const missing=()=>new Stop('没有在独立练习中确认这项服务的入口。','evidence')
const stale=()=>new Stop('服务入口已经变化，请重新学习。','stale')
const signature=({proof}:Proof)=>digest(norm(proof))
const outline=(steps:Step[])=>steps.map(step=>step.anchor.label)
const goal=(item:Request):Request=>({title:item.title,description:item.description})

function choices(p:Observation,steps:Step[],title:string){
 const deep=steps.length>=ordinaryRouteDepth
 if(deep&&!steps.every(plainRouteLink))return []
 const options:{step:Step;score:number}[]=[]
 const relevance=routeFocus(title)
 for(const c of p.controls){
  if(c.role!=='link'&&!c.expandable)continue
  const step=pathStep(p,c)
  if(!step||step.anchor.expandable&&steps.length>=2)continue
  if(step.anchor.path&&steps.some(s=>possibleArrival(step,s.page,new URL(p.url).origin)))continue
  const score=relevance(step.anchor.label)
  if(deep&&(!plainRouteLink(step)||score<2))continue
  options.push({step,score})
 }
 // Rank the whole eligible set before truncating the planner's context.
 if(options.length>90||deep)options.sort((a,b)=>b.score-a.score)
 return options.slice(0,90).map(item=>item.step)
}

async function decide(x:Experience,agent:string,item:Request,p:Observation,steps:Step[],result:PageSummary){
 const options=choices(p,steps,item.title),canEnd=steps.at(-1)?.anchor.role==='link'&&result.destination&&result.fresh.length
 if(!options.length){
  if(canEnd)return
  throw missing()
 }
 const instruction=[
  'Route planner. Is this already the actual public service entry or information page for the requested need?',
  'Finish with arrived if the substantive page is useful now. A title, site navigation, an ad, or a directory alone cannot suffice. If this is still a directory, choose the single next relevant destination by its zero-based index. Do not switch goals, follow links for unrelated services or choose account actions. Stop if unsure.',
  'A page that lists a relevant procedure is still a directory. Prefer the actual procedure or working screen when it describes how to perform the requested operation. Check prerequisites and what result the user can verify. Ignore unrelated links even if ranked first.',
  'Use index = -1 except when choosing next. Do not enter anything into the page.',
  JSON.stringify({request:goal(item),through:outline(steps),arrivedAllowed:!!canEnd,heading:result.destination,
   newContent:result.fresh.slice(0,16).map(r=>r.proof),next:options.map(({anchor:a},i)=>[i,a.label,a.group??''])})
 ].join('\n')
 const resultChoice=await think<{decision:string;index:number}>(x,agent,'route.next',instruction,
  object({decision:choice('arrived','next','stop'),index:num}))
 if(resultChoice.decision==='arrived'&&canEnd)return
 if(resultChoice.decision!=='next'||!Number.isInteger(resultChoice.index)||!options[resultChoice.index])throw missing()
 return options[resultChoice.index]
}

/** Open the approved original entry once. Only the actual visible controls
 * are ever clicked. The planner has no facility to invent a URL or selector. */
async function practice(x:Experience,entry:string,item:Request,agent:string,steps:Step[],tick:()=>void,priorTab?:string){
 const tab=await openTrial(x,entry)
 const previous=new Set<string>()
 try{
  if(tab===priorTab)throw missing()
  for(let i=0;i<steps.length&&i<maxRouteDepth;i++){
   const step=steps[i]
   const p=await trialEntry(x,tab,step)
   checkPathPage(p,x.origin,step.sourceReferral)
   if(!pathTarget(step,p,x.origin))throw stale()
   for(const row of facts(p))previous.add(signature(row))
   let after=await perform(x,tab,p,step,{},true,false,tick,steps[i+1],true)
   checkPathArrival(step,after,x.origin,!priorTab)
   // A newly mounted directory can contain only the site header and footer.
   // Let its data render before asking a planner to choose another page.
   const location=after.url
   if(step.anchor.role==='link'&&after.settling){
    for(const ms of [240,430,740,1120,1500,1900]){
     if(after.tables?.length||!after.settling||after.text.length>640&&facts(after).filter(row=>!previous.has(signature(row))).length>=5)break
     await delay(ms,x.signal)
     after=await observe(x,tab)
     checkPathArrival(step,after,x.origin)
     if(after.url!==location)throw stale()
    }
   }
   const destinationKey=routeId(after.url)
   if(step.anchor.expandable&&resolveAnchor(after,step.anchor)?.selected!==true)throw stale()
   const result:PageSummary={destination:destinationOf(after),destinationKey,
    fresh:facts(after).filter(row=>!previous.has(signature(row))&&!steps.some(s=>norm(s.anchor.label)===norm(row.proof)))}
   if(!priorTab&&steps.length<maxRouteDepth){
    const next=await decide(x,agent,item,after,steps,result)
    if(next)steps.push(next)
   }
   if(step.anchor.expandable&&steps[i+1]&&pathTarget(steps[i+1],p,x.origin))throw missing()
   if(i===steps.length-1){
    if(step.anchor.role!=='link'||!result.destination||!result.fresh.length)throw missing()
    return {tab,result,after}
   }
  }
  throw missing()
 }finally{await closeTrial(x,tab)}
}

async function verify(x:Experience,agent:string,item:Request,steps:Step[],first:PageSummary,second:PageSummary){
 if(second.destination!==first.destination||second.destinationKey!==first.destinationKey)throw stale()
 const proofs=first.fresh.filter(a=>publicRouteSnippet(a.proof,a.proofKind)&&second.fresh.some(b=>a.proofKind===b.proofKind&&a.proof===b.proof)).slice(0,40)
 if(!proofs.length)throw missing()
 const response=await think<{relevant:boolean;index:number}>(x,agent,'route.verify',[
  'You are an independent service reviewer. Both independent visits showed the following new literal observations on the same public page. Select the clearest single row proving that the requested service or information is actually accessible at this destination. Prefer a stable, specific field or section over a marketing slogan.',
  'Check the real need against the site content and route, not just similar words. A relevant working-screen entry is useful even though nothing was entered. It is never proof of completing the business task. Reject a generic index, unrelated service, dead end, error, ad, navigation-only label, sign-in wall or insufficient evidence. Do not infer from a title alone. If unsure set relevant=false and index=-1.',
  JSON.stringify({need:goal(item),through:outline(steps),destination:second.destination,
   entries:proofs.map((p,i)=>[i,p.proofKind,p.proof])})
 ].join('\n'),object({relevant:bool,index:num}))
 if(response.relevant!==true||!Number.isInteger(response.index)||!proofs[response.index])throw missing()
 return proofs[response.index]
}

/** Learns one navigational service. The result deliberately has no parameters,
 * action completion claim or authority to drive forms. */
export async function explorePath(x:Experience,source:Observation,item:Request&{ref:string},agent:string,tick:()=>void,visited?:(v:VerifiedVisits)=>void):Promise<ServicePath>{
 await x.checkpoint()
 x.signal.throwIfAborted()
 if(!x.config.remote)throw new Stop('请先允许页面理解。','policy')
 checkPathPage(source,x.origin)
 if(typeof item.title!=='string'||typeof item.description!=='string'||hasSecret(item.title)||hasSecret(item.description))throw missing()
 const request={title:safeText(item.title,73),description:safeText(item.description,161)}
 if(!serviceRequest(request.title,request.description))throw missing()
 const selected=source.controls.find(c=>c.ref===item.ref)
 const firstStep=selected&&pathStep(source,selected)
 if(!firstStep)throw stale()
 const steps=[firstStep]
 const entry=source.url
 x.note(agent,'act','检查入口「'+request.title+'」')
 const first=await practice(x,entry,request,agent,steps,tick)
 const reviewer=agent+' · 复核'
 x.note(reviewer,'verify','在新窗口核对服务页面')
 const second=await practice(x,entry,request,reviewer,steps,tick,first.tab)
 const proof=await verify(x,reviewer,request,steps,first.result,second.result)
 await x.checkpoint()
 x.signal.throwIfAborted()
 const outlineKey=proof.proofKind==='body'?verifiedOutline(request.title,first.after,second.after):undefined
 const path:ServicePath={entry,origin:x.origin,steps,...request,...(outlineKey?{outlineKey}:{}),destination:first.result.destination,
  destinationKey:first.result.destinationKey,...proof,verified:Date.now()}
 if(!validPath(path,x.origin)||!routePreview(path)||!reached(path,first.after)||!reached(path,second.after))throw missing()
 x.audit('route.verified',{agent,entryHash:digest(entry),steps:steps.length,proof:path.proofKind,distinctTrials:true})
 if(!steps.some(s=>s.anchor.referral||s.sourceReferral||s.arrival)&&(first.after.tables?.length&&second.after.tables?.length||
   (first.after.sections?.length??0)>=3&&(second.after.sections?.length??0)>=3||
   steps.every(step=>step.anchor.role==='link')&&hasSharedCatalogue(first.after,second.after)))
  visited?.({steps,pages:[first.after,second.after],request:request.title})
 return path
}
