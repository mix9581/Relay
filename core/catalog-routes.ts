import type {Control,Observation} from '../shared/protocol.js'
import {permitURL} from '../shared/policy.js'
import {makeAnchor,norm,readOnly} from './observe.js'

const converter=/\b(?:converter|conversion)\b|(?:单位|單位)?(?:转换|換算|换算|轉換)(?:器|工具)?$/u
function category(label:string){
 const name=norm(label)
 const stem=/^([\p{L}][\p{L}\p{M} &-]{0,39}?) (?:units? )?(?:converter|conversion)$/u.exec(name)?.[1]??
  /^([\p{Script=Han}]{2,14}?)(?:单位|單位)?(?:转换|換算|换算|轉換)(?:器|工具)?$/u.exec(name)?.[1]
 if(!stem||/^(?:units?|measurements?|all|other|online|free|单位|單位|全部|其他)$|\b(?:to|versus|vs|currency|money|exchange|crypto|file|document|image|video|audio)\b|到|转|轉|货币|貨幣|汇率|匯率|文件/u.test(stem))return
 return stem
}
function pairedMenus(p:Observation,origin:string){
 const menus=p.controls.filter(c=>c.role==='select'&&c.scope&&readOnly(c,origin)&&c.choices&&c.choices.length>=2)
 return menus.some((menu,i)=>{
  const names=new Set(menu.choices!.map(norm))
  if(names.size!==menu.choices!.length||names.has(''))return false
  const sameScope=(c:Control)=>c.scope===menu.scope
  const twin=menus.slice(i+1).some(c=>sameScope(c)&&c.ref!==menu.ref&&c.choices!.length===names.size&&
   new Set(c.choices!.map(norm)).size===names.size&&c.choices!.every(name=>names.has(norm(name))))
  if(!twin)return false
  const fields=p.controls.filter(c=>sameScope(c)&&(c.role==='number'||c.role==='textbox')&&!c.multiline&&readOnly(c,origin))
  if(fields.length!==1)return false
  const field=fields[0]
  return (!field.value||/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(field.value.trim()))&&
   (field.role==='number'||/\b(?:from|value|number|amount|source|input)\b|原值|输入|數值|数值|来源|从/i.test(field.label))
 })
}

/** Suggestions only. Leave the initial tool to one explorer. Other explorers
 * choose among visible category links and must inspect each new page in turn. */
export function catalogueRoutes(p:Observation,shard:number):{refs:string[];instruction:string}|undefined{
 if(!Number.isSafeInteger(shard)||shard<1||p.sensitive||!converter.test(norm(p.heading))&&!converter.test(norm(p.title)))return
 let current:URL
 try{current=new URL(p.url);permitURL(p.url,current.origin)}catch{return}
 if(!pairedMenus(p,current.origin))return
 const active=new Set([category(p.heading),...p.controls.filter(c=>c.selected&&c.role==='tab').map(c=>category(c.label)??norm(c.label))])
 const rows=p.text.split(/\n/).slice(0,14).map(norm).filter(Boolean)
 const lead=new Set(rows)
 const candidates=p.controls.flatMap(c=>{
  if(c.role!=='link'||!c.href||c.submit||c.selected||!/^[\w-]{1,32}$/.test(c.ref)||!readOnly(c,current.origin))return []
  const name=category(c.label)
  if(!name||active.has(name))return []
  const dest=new URL(c.href)
  if(dest.search||dest.hash||dest.pathname===current.pathname)return []
  try{makeAnchor(c,p)}catch{return []}
  const aliases=[name,...name.split(/\s+(?:and|&)\s+/)]
  const promoted=aliases.some(s=>lead.has(s))
  return [{ref:c.ref,name,aliases,path:dest.pathname,rank:promoted?0:/[ &-]/.test(name)?2:1}]
 })
 const seenNames=new Set<string>(),seenPaths=new Set<string>()
 const routes=candidates.filter(({name,path})=>{
  if(seenNames.has(name)||seenPaths.has(path))return false
  seenNames.add(name);seenPaths.add(path)
  return true
 })
 if(routes.length<3)return
 // A simple text strip directly below a generic heading often starts with
 // the default tool. Deprioritize that hint, but never exclude a link on it.
 if(active.size===1&&active.has(undefined)&&converter.test(rows[0]??'')){
  const menu=rows.slice(1,4).map(row=>routes.find(r=>r.aliases.includes(row)))
  if(menu.length===3&&menu.every(Boolean)&&new Set(menu).size===3)menu[0]!.rank=3
 }
 routes.sort((a,b)=>a.rank-b.rank)
 const refs=routes.slice(0,10).map(route=>route.ref)
 const offset=(shard-1)%refs.length
 refs.push(...refs.splice(0,offset))
 return {refs,instruction:'当前换算表单已有其他探索者负责。请从同站完整类别链接 '+refs.join('、')+' 中自行挑选一个与当前单位不同、日常用途广的类别，优先参考靠前的选择，跳过固定单位对。本轮仅点击一个普通链接，end=false。到下一页核实有可填数值、两组可选单位和可读结果，再尝试不同数值与单位，核对结果变化。'}
}
