import type {Control,Observation} from '../shared/protocol.js'
import {readOnly,siteRoot} from './observe.js'

const field=(c:Control)=>['textbox','search','number','select'].includes(c.role)
const computation=/\b(?:calculate|convert|compute|solve|estimate)\b|计算|换算|转换|估算/i

/** Partition real forms before assigning a worker. A free-form search or
 * expression box at the top of a page can overshadow all the labelled tools. */
export function orderedForms(controls:Control[]){
 const forms=new Map<string,Control[]>()
 for(const c of controls){
  if(!c.scope||!field(c))continue
  const prior=forms.get(c.scope)??[]
  prior.push(c)
  forms.set(c.scope,prior)
 }
 const priority=(scope:string,items:Control[])=>{
  const actions=controls.filter(c=>c.scope===scope&&c.role==='button')
  const explicit=actions.some(c=>computation.test(c.label))
  const inputs=items.filter(c=>c.role==='number'||c.multiline)
  if(explicit&&inputs.length&&items.length<=4)return 3
  if(explicit&&items.length>1&&items.length<=4||inputs.length&&items.length<=4)return 2
  if(items.length===1&&items[0].role==='search')return 0
  return 1
 }
 return [...forms].sort(([a,x],[b,y])=>priority(b,y)-priority(a,x)).map(([scope])=>scope)
}
const filter=/\b(?:filter(?:s|ing)?|refine)\b|筛选|过滤/i
const advanced=/\b(?:advanced|more|additional|expand)\b|高级|更多|展开/i
const aggregate=/\b(?:across|in|from)\b|分组|共计|涉及|覆盖/i
/** Grouped totals are useful outcomes only when the site announces them.
 * Never rely on a number guessed from the length of a truncated page. */
export function catalogSignals(p:Observation,usable=p.controls.filter(c=>readOnly(c,siteRoot(p.url)))){
 const candidates=usable.filter(c=>c.role==='search'&&c.scope)
 const ranked=(c:Control)=>usable.some(other=>c.scope===other.scope&&
  (other.filterGroup||other.role==='button'&&filter.test(other.label)&&advanced.test(other.label)))
 const search=candidates.find(ranked)??candidates[0]
 if(!search)return {}
 const same=usable.filter(c=>c.scope===search.scope)
 const toggle=same.find(c=>c.role==='button'&&filter.test(c.label)&&advanced.test(c.label))
 const summary=p.outputs.find(row=>row.length<180&&aggregate.test(row)&&(row.match(/\b\d[\d,]*\b/g)?.length??0)>=2&&
  /\b(?:showing|results?|found|matching)\b|显示|结果|找到|匹配/i.test(row))
 return {toggle,summary,search,groups:same.filter(c=>c.filterGroup)}
}

/** Make room for a third shortcut only when there are three complete
 * public forms. A global search box or newsletter is not another tool. */
export function learningTarget(p:Observation){
 const usable=p.controls.filter(c=>readOnly(c,siteRoot(p.url)))
 const independent=orderedForms(usable).filter(scope=>{
  const members=usable.filter(c=>c.scope===scope)
  return members.some(c=>field(c)&&c.role!=='search')&&
   members.some(c=>c.role==='button'&&!c.expandable)
 })
 return independent.length>=3?3:2
}

/** Assign different observed directions of a public text tool. The model
 * still chooses the operation, trial inputs and a falsifiable result. */
export function textDirection(usable:Control[],index:number){
 const inputs=usable.filter(c=>c.multiline&&c.role==='textbox'&&c.scope&&c.optionState?.length)
 if(inputs.length!==1)return
 const field=inputs[0]
 const peers=usable.filter(c=>c.scope===field.scope)
 const options=peers.filter(c=>c.role==='radio'&&c.group)
 const active=options.filter(c=>c.selected)
 if(active.length!==2||active[0].group===active[1].group)return
 const source=active.find(c=>/\b(?:source|from|input)\b|來源|来源|原文/i.test(c.group!))
 const target=active.find(c=>/\b(?:target|to|output|destination)\b|目標|目标|輸出|输出/i.test(c.group!))
 if(!source||!target||target===source)return
 const swap=peers.filter(c=>c.role==='button'&&/⇄|⇆|↔|對換|对换|互换|交換|交换|\b(?:swap|reverse)\b/i.test(c.label))
 const alternate=options.filter(c=>c.group===target.group&&!c.selected&&c.label!==source.label)
 if(swap.length===1)alternate.splice(1,0,swap[0])
 const selected=alternate[index]
 if(selected)return {selected,field,swap:selected.role==='button'}
}

// Main-content order is a stronger signal of a tool's usual purpose than
// the first link in the site's global navigation or a footer recommendation.
export function leadingTools(p:Observation):Control[]{
 if(p.sensitive)return []
 const here=new URL(p.url)
 const clean=(value:string)=>value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ')
 const text=clean(p.text.slice(0,1700))
 const items:{item:Control;offset:number;target:string}[]=[]
 for(const item of p.controls){
  if(item.role!=='link'||!item.href||item.selected||item.submit||!readOnly(item,here.origin))continue
  const target=new URL(item.href,here)
  if(target.origin!==here.origin||target.search||target.hash||target.pathname===here.pathname)continue
  const title=clean(item.label)
  if(!/\b(?:calculator|converter|estimator|counter|conversion|finder|checker|comparison|lookup)\b|计算器|計算機|换算|转换器|查询工具/iu.test(title))continue
  const offset=text.indexOf(title)
  if(offset>=0)items.push({item,offset,target:target.href})
 }
 const ordered=items.filter(row=>items.filter(other=>other.target===row.target).length===1)
  .sort((a,b)=>a.offset-b.offset)
 return ordered.length>1?ordered.map(row=>row.item):[]
}
