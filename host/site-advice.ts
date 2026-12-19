import type {Observation,SiteHelpView,Settings} from '../shared/protocol.js'
import type {Store} from './store.js'
import {siteRoot,startURL,digest} from '../core/observe.js'
import {serviceRef,servicesView,validServices,type Services} from '../core/services.js'
import {Stop} from '../core/types.js'

/** A binding identifies a visible entry, never a page selector or an instruction.
 * The fitted view contains no browser references. */
export class SiteAdvice{
 private board?:Services
 private source:'live'|'saved'='live'
 private persisted=false
 private generation=0
 constructor(private store:Store,private origin:string){}
 reset(){this.board=undefined;this.persisted=false}
 known(entry:string,language:Settings['language']){
  try{return !!this.store.services(startURL(entry),language)}
  catch{return false}
 }
 clear(){this.reset();this.store.clearServices(this.origin)}
 present(s:Services,p:Observation,visible:boolean,generation:number){
  if(siteRoot(p.url)!==this.origin||s.entry!==startURL(p.url)||generation!==this.store.serviceGeneration(this.origin))return
  if(s.reviewed&&s.items.length&&!validServices(s,this.origin)){
   if(visible)this.reset()
   return
  }
  if(s.reviewed&&(!s.position||!s.items.length)){
   if(!this.store.retireServices(this.origin,s.entry,s.language,generation,s.at))return
   if(!s.position){if(visible)this.reset();return}
  }
  const persisted=s.reviewed&&validServices(s,this.origin)&&this.store.saveServices(this.origin,s,generation)
  if(!visible)return
  if(s.reviewed&&s.items.length&&!persisted&&validServices(s,this.origin)||
     !s.reviewed&&!s.instant&&s.at<=this.store.retiredAt(this.origin,s.entry,s.language)){
   this.reset()
   return
  }
  this.generation=generation
  this.persisted=persisted
  this.board=s
  this.source='live'
  return servicesView(s,'live',p)
 }
 bind(p:Observation,settings:Settings):SiteHelpView|undefined{
  if(!settings.remote||p.sensitive||p.denied||p.verification){this.reset();return}
  let entry:string
  try{entry=startURL(p.url)}catch{this.reset();return}
  const generation=this.store.serviceGeneration(this.origin)
  if(this.generation!==generation)this.reset()
  this.generation=generation
  if(!this.board||this.board.entry!==entry||this.board.language!==settings.language){
   this.board=this.store.services(entry,settings.language)
   this.source='saved'
   this.persisted=!!this.board
  }
  if(this.board)return servicesView(this.board,this.source,p)
 }
 /** Give the assistant a public service name and a live page reference.
  * No stored DOM identity, historical quote or address goes into a question. */
 questionEntries(p:Observation,shown:SiteHelpView|undefined){
  if(!this.board?.reviewed||!shown?.reviewed||shown.source==='instant'||p.protectedText||p.sensitive||p.denied||p.verification)return []
  try{
   const entries=[]
   for(const view of shown.services.slice(0,3)){
    if(view.level==='understood')continue
    const {entry,item}=this.get(view.key,shown)
    const ref=serviceRef(p,item)
    if(!ref||entry!==startURL(p.url))continue
    entries.push({ref,goal:item.title,entry:item.entry})
   }
   return entries
  }catch{return []}
 }
 routeFor(p:Observation,shown:SiteHelpView|undefined,ref:string){
  if(!shown?.reviewed||shown.source==='instant')return
  try{
   const matches=shown.services.filter(view=>{
    if(view.level!=='route'||!view.steps?.length)return false
    const {entry,item}=this.get(view.key,shown)
    return entry===startURL(p.url)&&!!item.route&&serviceRef(p,item)===ref
   })
   return matches.length===1?matches[0].key:undefined
  }catch{return}
 }
 get(key:string,shown:SiteHelpView|undefined){
  const s=this.board,item=s?.items.find(t=>t.key===key)
  const view=shown?.services.find(t=>t.key===key)
  const local=s&&this.persisted?this.store.services(s.entry,s.language):undefined
  if(!s||!item||!view||this.store.serviceGeneration(this.origin)!==this.generation||this.persisted&&(!local||digest(local)!==digest(s)))
   throw new Stop('这条建议已经变化，请重新查看。','stale')
  return {entry:s.entry,item,view}
 }
}
