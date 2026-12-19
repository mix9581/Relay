import type {Observation} from '../shared/protocol.js'
import {sectionIdentity,validPublicSection,type PublicSection} from '../shared/public-sections.js'
import {reflectionGuard} from '../shared/public-context.js'
import {checkPathPage} from './service-path-policy.js'
import {siteRoot} from './observe.js'

/** Each label must name just one independent passage on a public page.
 * Both reads and discovery use the same criteria, including draft exclusion. */
export function passagesFor(p:Observation):PublicSection[]{
 try{
  checkPathPage(p,siteRoot(p.url))
  const items=p.sections
  if(!p.revision||!p.title&&!p.heading||!Array.isArray(items)||items.length<1||
    items.length>24||Object.keys(items).length!==items.length)return []
  const echoed=reflectionGuard(p)
  if([p.title,p.heading,p.url].some(echoed))return []
  const labels=new Set<string>(),bodies=new Set<string>()
  for(const item of items){
   if(!validPublicSection(item)||echoed(item.label)||echoed(item.body))return []
   const name=sectionIdentity(item.label),body=sectionIdentity(item.body)
   if(labels.has(name)||bodies.has(body))return []
   labels.add(name)
   bodies.add(body)
  }
  return items
 }catch{return []}
}

export function sectionEntries(p:Observation){
 const items=passagesFor(p)
 return items.length>=3?items:[]
}

/** Model selection is a one-based index. It cannot supply quotation text.
 * Reordering is safe. Even a one-character edit cancels the proposed quote. */
export function livePassage(before:Observation,current:Observation,index?:number){
 if(typeof index!=='number'||!Number.isInteger(index)||index<1||before.url!==current.url)return
 const entry=passagesFor(before)[index-1]
 if(entry)return passagesFor(current).find(item=>item.label===entry.label&&item.body===entry.body)
}
