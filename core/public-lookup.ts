import type {Observation,ParamView} from '../shared/protocol.js'
import type {Idea,Params,Pass,Step} from './types.js'
import {Stop} from './types.js'
import {catalogueTarget,catalogues} from './public-catalogue.js'
import {norm,routeId,siteRoot} from './observe.js'
import {checkPathPage,facts,publicParagraphs,publicText} from './service-path-policy.js'
import {passagesFor} from './page-facts.js'
import {harmful} from '../shared/policy.js'
import {reflectionGuard} from '../shared/public-context.js'
import {sectionIdentity} from '../shared/public-sections.js'

export {catalogueTarget} from './public-catalogue.js'

export function publicLookup(t:{steps:Step[];fields:ParamView[]}){
 const [f]=t.fields,last=t.steps.at(-1)
 return t.fields.length===1&&f.kind==='select'&&f.required===true&&Array.isArray(f.choices)&&
  f.choices.length>=3&&f.choices.length<=32&&f.choices.every(v=>typeof v==='string'&&!!norm(v))&&
  new Set(f.choices.map(norm)).size===f.choices.length&&last?.kind==='click'&&last.field===f.id&&
  last.anchor.catalogueField===f.id&&last.anchor.role==='link'&&last.anchor.label===f.label&&
  !!last.anchor.searchKey&&/^[a-f0-9]{16}$/.test(last.anchor.searchKey)&&!last.fixed&&
  t.steps.slice(0,-1).every(s=>s.kind==='click'&&s.anchor.role==='link'&&!!s.anchor.path&&!s.field&&!s.anchor.recordField&&!s.fixed)
}
export function choosePublicItem(p:Observation,idea:Idea,label:string){
 const raw=idea.steps[0],id='p1'
 const menus=catalogues(p).filter(g=>g.items.some(item=>item.control.ref===raw.ref))
 const found=menus.flatMap(g=>{
  const choices=g.items.map(t=>t.choice)
  const [one,two]=[raw.sample,raw.alternative].map(v=>choices.find(text=>norm(text)===norm(v)))
  return one&&two&&one!==two?[{key:g.key,choices,one,two}]:[]
 })
 if(!idea.end||idea.steps.length!==1||idea.openRecord||found.length!==1)throw new Stop('请选择同一组中的两个不同公开选项。')
 const {key,choices,one,two}=found[0]
 const step:Step={kind:'click',anchor:{role:'link',searchKey:key,catalogueField:id,label},field:id,page:routeId(p.url)}
 const field:ParamView={id,label,kind:'select',choices,required:true}
 return {field,step,one,two}
}
export function sameDestination(target:string|undefined,actual:string){
 return !!target&&target.replace(/\/$/u,'')===actual.replace(/\/$/u,'')
}

/** A visit cannot count as a lookup. Only the destination's own new prose
 * may serve as evidence, and the independent verifier must still accept it. */
export function lookupPass(before:Observation,after:Observation,fields:ParamView[],values:Params,steps:Step[]):Pass{
 const anchor=steps.at(-1)!.anchor
 const source=catalogueTarget(before,anchor,values)
 const item=values[fields[0]?.id]
 if(!publicLookup({fields,steps})||!source||!fields[0].choices!.includes(item)||
    !sameDestination(source.href,after.url)||sameDestination(before.url,after.url))
  throw new Stop('进入的页面与所选项目不符，请先核对入口。','conflict')
 checkPathPage(after,siteRoot(before.url))
 const passages=passagesFor(after)
 const previous=[before.text,...before.outputs,...passagesFor(before).map(t=>t.body)].map(sectionIdentity)
 const names=new Set([before.title,before.heading,after.title,after.heading,...before.controls.map(c=>c.label),
  ...after.controls.map(c=>c.label),...passages.map(t=>t.label),...facts(before).map(t=>t.proof)].map(sectionIdentity))
 const echoed=reflectionGuard(before),key=norm(item)
 const fresh=(text:string)=>{
  const id=sectionIdentity(text)
  return !names.has(id)&&!echoed(text)&&!previous.some(s=>s.includes(id))&&
   norm(text).replaceAll(key,'').replace(/[^\p{L}\d]/gu,'').length>=8
 }
 // A tariff label combines row and column headers. Such projections belong
 // to scoped table lookups, never to the prose of one catalogue item.
 const whole=passages.flatMap(({label,body})=>{
  const row=label+' · '+body
  return !label.includes('·')&&!body.includes(' · ')&&publicText(row,230)&&!harmful(row)&&
   !echoed(label)&&!echoed(row)&&fresh(body)?[row]:[]
 })
 // Keep a passage with all its qualifiers. Do not count its title, a shorter
 // sentence from the same body, or a table header as separate evidence.
 const bodies=passages.map(t=>sectionIdentity(t.body))
 const prose=publicParagraphs(after)
  .filter(text=>fresh(text)&&!bodies.some(body=>body.includes(sectionIdentity(text))))
 const rows=[...whole,...prose]
  .sort((a,b)=>Number(norm(b).includes(key))-Number(norm(a).includes(key))).slice(0,16)
 if(!rows.length)throw new Stop('已到详情页，但没有找到与所选项目对应的新说明。','evidence',false,'no-detail')
 const result={...after,outputs:[...rows,...after.outputs]}
 if(result.lineOutput!==undefined)result.lineOutput+=rows.length
 if(result.embeddedOutput!==undefined)result.embeddedOutput+=rows.length
 return {before,after:result,ownedRows:rows,params:{[fields[0].label]:item}}
}
