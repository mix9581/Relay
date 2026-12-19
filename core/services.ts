import type {VerifiedVisits} from './table-manual.js'
import type {Control,Observation,ServiceView,SiteHelpView} from '../shared/protocol.js'
import {hasSecret,privateRoute,unsafePurpose} from '../shared/policy.js'
import {resourceCopy,resourceSignpost,resourceDirectory} from '../shared/resource-signpost.js'
import {immediate} from './instant.js'
import {understand,reviewBrief,type SiteBrief} from './brief.js'
import {offerFields} from './field-guide.js'
import {proposeLocator} from './locator.js'
import {digest,safePage,startURL,siteRoot} from './observe.js'
import {publicText,pathStep,serviceRequest} from './service-path-policy.js'
import {explorePath,validPath,type ServicePath} from './service-path.js'
import {routePreview} from './route-preview.js'
import {Stop,stopped,type Experience} from './types.js'

export type Service=Omit<SiteBrief['services'][number],'ref'>&{
 key:string;entry:string;binding:string;route?:ServicePath;resourceCaption?:true
}
export type Services={
 entry:string;position:string;audience:string;items:Service[]
 instant?:true;reviewed:boolean;at:number;language:'zh'|'en'
}
export const keyFor=(entry:string,binding:string,title:string)=>digest([entry,binding,title]).slice(0,24)
/** Never store a page reference, an input value, a query string or an external URL. */
export function binding(c:Control,p:Observation){
 if(c.guideInputs){
  const form=offerFields(p,c.ref)
  return form?digest(['field-query',form.stamp]):undefined
 }
 if(resourceSignpost(c))return digest(['resource',c.label,c.menuHint])
 if(c.menuHint)return digest(['menu',c.label,c.menuHint])
 return digest([c.role,c.label,c.group,c.hint,c.href,c.signpost,!!c.inPlace,c.searchPath,!!c.expandable])
}
export function serviceRef(p:Observation,s:Service){
 const hits=p.controls.filter(c=>c.label===s.entry&&resourceSignpost(c)===!!s.resourceCaption&&binding(c,p)===s.binding)
 if(hits.length===1&&proposeLocator(p,hits[0].ref))return hits[0].ref
}
export function toServices(p:Observation,input:SiteBrief,language:Services['language'],reviewed:boolean){
 const entry=startURL(p.url)
 const items:Service[]=[]
 for(const service of input.services){
  const {ref,audience}=service
  const c=p.controls.find(item=>item.ref===ref)
  if(!c||!proposeLocator(p,ref)||!publicText(c.label,110))continue
  const resource=resourceSignpost(c)
  if(!resource&&unsafePurpose(c.label))continue
  const {title,description,reason}=resource?resourceCopy(c.label,language==='en'):service
  if(reviewed&&(!serviceRequest(title,description)||!publicText(reason,110)||unsafePurpose(reason)))continue
  const stamp=binding(c,p)
  if(!stamp)continue
  const key=keyFor(entry,stamp,title)
  if(items.some(item=>item.key===key||item.binding===stamp))continue
  items.push({key,entry:c.label,binding:stamp,title,description,reason,audience,...(resource?{resourceCaption:true as const}:{})})
 }
 const position=publicText(input.position,150)?input.position:''
 const audience=publicText(input.audience,150)?input.audience:''
 return {entry,position,audience,language,items:reviewed&&!position?[]:items,reviewed,at:Date.now()}
}
function only(value:object,keys:string){
 return Object.keys(value).every(key=>keys.split(' ').includes(key))
}
function boundRoute(route:ServicePath,origin:string,entry:string,i:Service){
 return !i.resourceCaption&&validPath(route,origin)&&route.entry===entry&&route.title===i.title&&
   route.description===i.description&&route.steps[0]?.anchor.label===i.entry
}
function validCaption(i:Service,en:boolean){
 if(i.resourceCaption===undefined)return !unsafePurpose(i.entry)&&!resourceDirectory(i.entry)
 if(i.resourceCaption!==true||i.route!==undefined)return false
 const copy=resourceCopy(i.entry,en)
 return !!copy.title&&i.title===copy.title&&i.description===copy.description&&i.reason===copy.reason
}
export function validServices(s:Services,origin:string){
 try{
  return s.reviewed===true&&only(s,'entry position audience items reviewed at language')&&siteRoot(s.entry)===origin&&
   startURL(s.entry)===s.entry&&!privateRoute(s.entry)&&!hasSecret(s.entry)&&!/[?#]/.test(s.entry)&&
   ['zh','en'].includes(s.language)&&publicText(s.position,150)&&(!s.audience||publicText(s.audience,150))&&
   Number.isSafeInteger(s.at)&&s.at>0&&s.at<=Date.now()+60_000&&
   Array.isArray(s.items)&&s.items.length>0&&s.items.length<=3&&new Set(s.items.map(i=>i.key)).size===s.items.length&&
   s.items.every(i=>only(i,'key title description reason entry audience binding route resourceCaption')&&
    /^[a-f0-9]{64}$/.test(i.binding)&&i.key===keyFor(s.entry,i.binding,i.title)&&
    serviceRequest(i.title,i.description)&&publicText(i.reason,110)&&!unsafePurpose(i.reason)&&
    ['new','repeat','access'].includes(i.audience)&&publicText(i.entry,110)&&validCaption(i,s.language==='en')&&
    (i.route===undefined||boundRoute(i.route,origin,s.entry,i)))
 }catch{return false}
}

export function servicesView(s:Services,source:'live'|'saved',p:Observation):SiteHelpView{
 const services=s.items.map((item):ServiceView=>{
  const ref=serviceRef(p,item)
  const {key,title,description,reason,entry,audience,route}=item
  const preview=ref&&route&&s.reviewed&&!s.instant&&!p.protectedText&&Date.now()-route.verified<28*86400_000&&
   s.entry===p.url&&boundRoute(route,siteRoot(p.url),s.entry,item)?routePreview(route):undefined
  const fieldsGuide=ref&&!preview?offerFields(p,ref):undefined
  return {key,title,description,reason,entry,audience,...(fieldsGuide?{fieldsGuide}:{}),level:!ref?'understood':preview?'route':'point',
   ...(preview&&route?{steps:route.steps.map(step=>step.anchor.label),destination:route.destination,preview}:{})}
 })
 return {source:s.instant?'instant':source,position:s.position,audience:s.audience,reviewed:s.reviewed,services}
}

export type Present=(s:Services,p:Observation)=>void
export function showImmediate(x:Experience,p:Observation,present:Present,start:number){
 const initial=immediate(p,x.config.language==='en')
 if(!initial)return false
 const s=toServices(p,initial,x.config.language,false)
 if(!s.items.length)return false
 present({...s,instant:true},p)
 x.audit('business.instant',{ms:Date.now()-start,items:s.items.length})
 return true
}
export async function studyServices(x:Experience,p:Observation,present:Present,tick:()=>void,alreadyVisible=false,checkedTables?:(v:VerifiedVisits,agent:string)=>Promise<void>){
 safePage(p,x.origin)
 const start=Date.now()
 const publish=async(brief:SiteBrief,reviewed:boolean)=>{
  await x.checkpoint()
  if(!brief.position&&!reviewed)return
  const s={...toServices(p,brief,x.config.language,reviewed),at:start}
  present(s,p)
  x.audit(reviewed?'business.reviewed':'business.first',{ms:Date.now()-start,items:s.items.length})
  return s
 }
 const initial=immediate(p,x.config.language==='en')
 if(!alreadyVisible)showImmediate(x,p,present,start)
 const first=await understand(x,p)
 if(first.position)await publish(first,false)
 const approved=await reviewBrief(x,p,first)
 const s=await publish(approved,true)
 if(!s?.items.length){
  if(!approved.position&&initial){
   const fallback=toServices(p,initial,x.config.language,false)
   if(fallback.items.length)present({...fallback,instant:true},p)
  }
  return
 }
 // The reviewed entry and the tested route are separate claims. The first
 // remains useful even when the destination is closed to anonymous visitors.
 const pending=s.items.map((item,index)=>({item,index,ref:serviceRef(p,item)}))
  .filter(({ref})=>{const c=p.controls.find(c=>c.ref===ref);return !!c&&!!pathStep(p,c)})
 let i=0,board=s
 async function worker(){
  for(;;){
   await x.checkpoint()
   const next=pending[i++]
   if(!next)break
   const {item,index,ref}=next
   if(!ref)continue
   const name='导航 '+(index+1)
   try{
    x.note(name,'act','从当前页确认「'+item.title+'」的入口')
    let visits:VerifiedVisits|undefined
    const route=await explorePath(x,p,{ref,title:item.title,description:item.description},name,tick,v=>{visits=v})
    if(!validPath(route,x.origin)||route.entry!==board.entry)throw new Stop('未能复验入口。','stale')
    await x.checkpoint()
    board={...board,items:board.items.map(t=>t.key===item.key?{...t,route}:t)}
    present(board,p)
    x.audit('service.verified',{index,steps:route.steps.length,ms:Date.now()-start})
    x.note(name,'success','已在两次独立练习中到达「'+route.destination+'」')
    if(visits&&checkedTables){
     try{await checkedTables(visits,name)}
     catch(error){
      if(stopped(error)||x.signal.aborted||error instanceof Stop&&error.code==='verification')throw error
      x.audit('table.declined',{index,code:error instanceof Stop?error.code:'other'})
     }
    }
   }catch(e){
    if(stopped(e)||x.signal.aborted||e instanceof Stop&&e.code==='verification')throw e
    x.audit('service.declined',{index,code:e instanceof Stop?e.code:'other'})
    x.note(name,'skip','保留入口指引，未确认后续页面')
   }
  }
 }
 const finished=await Promise.allSettled(Array.from({length:Math.min(x.config.parallel,pending.length)},worker))
 const failed=finished.find(r=>r.status==='rejected')
 if(failed)throw failed.reason
}
