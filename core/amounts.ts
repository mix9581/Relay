import type {Observation} from '../shared/protocol.js'
import {Stop,type Params,type Step} from './types.js'
import {readOnly,resolveAnchor,routeId,siteRoot} from './observe.js'
import {hasSecret,sensitiveField} from '../shared/policy.js'

function failed():never{throw new Stop('结果区域或对应规格已变化，请核对原网页。','evidence')}
function area(p:Observation,last:Step,steps:Step[],params:Params){
 const button=resolveAnchor(p,last.anchor,params)
 if(!button?.grid||!button.scope||!readOnly(button,siteRoot(p.url))||last.page!==routeId(p.url))return failed()
 const sections=p.calculations?.filter(t=>t.scope===button.scope)
 const row=sections?.[0]?.rows
 if(!row||sections?.length!==1||!row.length||row.length>16||
    new Set(row.map(cell=>cell.key)).size!==row.length)return failed()
 const fields=steps.filter(s=>s.field)
 if(!fields.length||!fields.every(s=>s.page===last.page&&s.kind==='fill'&&
    resolveAnchor(p,s.anchor,params)?.scope===button.scope))return failed()
 return {scope:button.scope,row}
}
export function calculatedRows(before:Observation,after:Observation,steps:Step[],params:Params){
 const last=steps.at(-1)
 if(!last?.anchor.grid||last.kind!=='click'||before.url!==after.url)return failed()
 const initial=area(before,last,steps,params),final=area(after,last,steps,params)
 if(initial.scope!==final.scope||initial.row.length!==final.row.length)return failed()
 const inputs=Object.values(params).map(Number)
 if(!inputs.length||!inputs.every(Number.isFinite))return failed()
 const result=new Map<string,string[]>()
 for(const [i,c] of final.row.entries()){
  const prior=initial.row[i]
  if(c.key!==prior.key||!c.key||prior.label!==c.label||prior.heading!==c.heading||prior.item!==c.item||
     !c.item||c.label.length>125||hasSecret(c.label)||sensitiveField(c.label)||c.label.includes('隐去'))return failed()
  if(!c.value||c.value===prior.value)continue
  if(!/^[+-]?(?:\d{1,8}|[1-9]\d{0,2}(?:,\d{3}){1,2})(?:\.\d{1,12})?(?:e[+-]?\d{1,2})?%?$/i.test(c.value)||hasSecret(c.value))return failed()
  const read=(v:string)=>Number(v.replace(/[,%]/g,''))
  if(inputs.includes(read(c.value))||prior.value&&read(c.value)===read(prior.value))continue
  const group=result.get(c.heading)??[]
  group.push(c.item+' = '+c.value)
  result.set(c.heading,group)
 }
 const lines=[...result.entries()].map(([heading,cells])=>[heading,...cells].filter(Boolean).join(' · '))
 if(!lines.length||lines.length>4||lines.some(line=>line.length>230))return failed()
 return lines
}
