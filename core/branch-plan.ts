import {guidedOnly} from '../shared/policy.js'
import {redactPage} from '../shared/public-context.js'
import type {Control,Observation} from '../shared/protocol.js'
import {catalogues,type Catalogue} from './public-catalogue.js'
import {groupMembers,makeAnchor,norm,readOnly,siteRoot} from './observe.js'
import type {Services} from './services.js'

/** A visitor can still ask about a field even when the practice executor
 * has no reliable way to identify it or activate its result. */
export function planningPage(p:Observation){
 const clean=redactPage(p)
 if(!clean.controls.length)return clean
 const origin=siteRoot(p.url)
 const safe=clean.controls.filter(c=>{
  if(guidedOnly(p,c.ref)||c.unstableURL||!readOnly(c,origin))return false
  if(c.filterGroup&&c.group)return groupMembers(p,c.group).some(t=>t.ref===c.ref)
  if(c.role==='textbox'&&!c.multiline&&!c.scope&&!c.autoText&&!c.embedded&&p.filterView?.ref!==c.ref)return false
  try{makeAnchor(c,p);return true}catch{return false}
 })
 clean.controls=safe
 return clean
}

const household=/产品|服务|文档|指南|售后|帮助|价格|费用|时刻|开放|资费|网点|赛事|课程|入门|产品规格|办事|票务|票价|(?:^|[\W_])(?:pricing|fares?|prices?|products?|features?|docs?|services?|guide|manual|reference|support|courses?|catalog|catalogue|schedule|trips?|stations?|venues?|visiting)(?:$|[\W_])/iu
const incidental=/公司新闻|沿革|新闻稿|领导|宣传|公益|招商|人才|招聘|通稿|大事记|企业概况|组织机构|友情链接|媒体报道|招标|中标|合作伙伴|企业文化|品牌故事|\b(?:newsroom|careers?|recruiting|press release|investor|about us|partners?|profile|history)\b/iu
function rank(c:Catalogue,business:Services|undefined){
 const titles=c.items.map(t=>t.choice)
 const hit=business?.items.some(item=>titles.includes(item.entry)||c.section===item.entry)
 const sample=[c.section,...titles.slice(0,12)].join(' ')
 return (hit?10:0)+(household.test(sample)?3:0)-(incidental.test(sample)?8:0)
}

/** The first agent is free to follow a workflow. A second can compare
 * catalogue siblings. Later decisions use the actual service review. */
export function branchPlan(page:Observation,shard:number,prior:string,business?:Services){
 const links=page.controls.filter(c=>c.role==='link'&&c.href)
 const groups=catalogues(page)
 const ranked=groups.filter(g=>rank(g,business)>=0).sort((a,b)=>rank(b,business)-rank(a,business))
 const only=ranked.length===1&&groups.length===1&&!page.controls.some(c=>{
  if(c.role==='link')return !ranked[0].items.some(i=>i.control.ref===c.ref)
  return ['search','number','textbox','select'].includes(c.role)
 })
 if(only&&shard===0&&!prior)return {assigned:ranked[0]}
 if(shard===1&&ranked.length)return {assigned:ranked[0]}
 if(shard===2&&ranked.length>1&&!prior&&!business?.reviewed)return {assigned:ranked[1]}
 if(prior)return {direction:'Stay with this exact workflow. Inspect the current page for a concrete public result, a working form or the next relevant level of navigation. Never switch to an unrelated list.'}
 if(!links.length)return {}
 const direction='Trace a primary workflow past the menu, starting from the most useful actual entry. Choose a concrete service need, and keep that need as the goal through subsequent pages. Start with one relevant public link and end=false if the answer is on another page. Look for named information, conditions, comparisons, schedules or query results. An entry or a homepage introduction alone is insufficient.'
 const remaining=business?.reviewed&&shard>0?business.items.flatMap(t=>{
  const match=links.filter(c=>norm(c.label)===norm(t.entry))
  return match.length===1?[{ref:match[0].ref,request:t.title}]:[]
 }):[]
 function direct(links:Control[]){
  return links.filter(c=>!incidental.test(c.label)&&household.test(c.label)).slice(0,18).map(c=>c.ref)
 }
 const preferred=direct(links)
 if(remaining.length){
  const suggested=remaining[(shard-1)%remaining.length]
  return {direction:direction+' Check the uncovered needs from the independent review, especially '+JSON.stringify(suggested)+'. Assess each entry on its own evidence. Use another important need when this one is already covered or inapplicable.'}
 }
 if(links.length>=3)return {direction:direction+(preferred.length?' Some visible service entries to consider are '+preferred.join(', ')+'. Other visible entries remain available.':'')}
 return {}
}
