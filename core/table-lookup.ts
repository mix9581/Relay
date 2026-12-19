import type {Observation,ParamView} from '../shared/protocol.js'
import {reflectionGuard} from '../shared/public-context.js'
import {tableLine,hasTableValue,publicRowLabel,tableIdentity,tableLabel,tableLimits,tableUnits,validPublicTable,type PublicTable} from '../shared/public-table.js'
import {digest,safePage,safeText,siteRoot} from './observe.js'
import {checkPathPage} from './service-path-policy.js'
import {Stop,type Params,type Pass} from './types.js'

export type TableOption={
 key:string
 title:string
 fields:[ParamView,ParamView]
 examples:[Params,Params]
 proof:[string,string]
}

type Positioned={row:number;col:number;value:string}
type Scoped={table:PublicTable;key:string}
const stale=()=>new Stop('当前页面的表头、选项或来源已经变化，请重新学习。','stale',true)
const invalid=()=>new Stop('请选择原表中的完整行名和项目，方向及单位需要完全一致。','invalid')
const unavailable=()=>new Stop('当前表格没有显示所选项目的数值，请查看原网页。','evidence')

function scoped(p:Observation):Scoped[]{
 try{
  checkPathPage(p,siteRoot(p.url))
  const tables=p.tables
  if(!Array.isArray(tables)||tables.length>tableLimits.tables||p.denied||!p.revision||
     !p.title&&!p.heading||Object.keys(tables).length!==tables.length)return []
  const echoed=reflectionGuard(p)
  if([p.title,p.heading,p.url].some(echoed))return []
  const results:Scoped[]=[],titles=new Set<string>()
  for(const table of tables){
   if(!validPublicTable(table))return []
   const {title,rowLabel,columns,rows}=table
   const id=tableIdentity(title)
   if(titles.has(id)||[title,rowLabel,...columns].some(echoed)||
      rows.some(r=>echoed(r.label)||r.values.some(echoed)))return []
   titles.add(id)
   // Bind every dimension in its original order, including cells with
   // currently unavailable data. Always read actual values again on use.
   const key=digest(['public-table-1',p.url,title,rowLabel,columns,rows.map(r=>r.label),tableUnits(table)]).slice(0,16)
   results.push({table,key})
  }
  return results
 }catch{return []}
}
function project(t:PublicTable):[ParamView,ParamView]{
 const label=/\p{Script=Han}/u.test(t.title+t.rowLabel)?'查询项目':'Column'
 const missingByRow=t.rows.map(r=>r.values.reduce((mask,value,j)=>hasTableValue(value)?mask:mask|1<<j,0))
 return [
  {id:'p1',label:t.rowLabel,kind:'select',required:true,choices:t.rows.map(r=>r.label)},
  {id:'p2',label,kind:'select',required:true,choices:[...t.columns],missingByRow}
 ]
}
function at(t:PublicTable,params:Params):Positioned{
 if(!params||Object.getPrototypeOf(params)!==Object.prototype||Object.keys(params).length!==2||
    !Object.hasOwn(params,'p1')||!Object.hasOwn(params,'p2'))throw invalid()
 const row=t.rows.findIndex(r=>r.label===params.p1),col=t.columns.indexOf(params.p2)
 if(row<0||col<0)throw invalid()
 const value=t.rows[row].values[col]
 if(!hasTableValue(value))throw unavailable()
 return {row,col,value}
}
function receipt(t:PublicTable,{row,col}:Positioned){
 const text=tableLine(t,row,col)
 const proof=safeText(text,230)
 if(proof!==text.normalize('NFKC')||proof.includes('隐去'))throw unavailable()
 return proof
}
function examples(t:PublicTable):[Positioned,Positioned]|undefined{
 const cells:Positioned[]=[]
 for(const [row,r] of t.rows.entries())for(const [col,value] of r.values.entries()){
  if(hasTableValue(value))cells.push({row,col,value})
 }
 if(cells.length<3||new Set(cells.map(c=>tableIdentity(c.value))).size<2)return
 for(const a of cells){
  const b=cells.find(other=>other.row!==a.row&&other.col!==a.col&&tableIdentity(other.value)!==tableIdentity(a.value))
  if(b)return [a,b]
 }
}
function option({key,table:t}:Scoped):TableOption|undefined{
 const pair=examples(t)
 if(!pair)return
 const params=({row,col}:Positioned):Params=>({p1:t.rows[row].label,p2:t.columns[col]})
 const fields=project(t)
 const pos=(c:Positioned)=>c.row*t.columns.length+c.col
 fields[1].practiced=[pos(pair[0]),pos(pair[1])]
 if(tableIdentity(fields[0].label)===tableIdentity(fields[1].label))return
 try{
  return {key,title:t.title,fields,examples:[params(pair[0]),params(pair[1])],proof:[receipt(t,pair[0]),receipt(t,pair[1])]}
 }catch{return}
}

/** Examples are proposed from one page only. Learning must perform a
 * second independent visit and check tablePass again before saving a skill. */
export function tableOptions(p:Observation):TableOption[]{
 return scoped(p).flatMap(item=>option(item)??[])
}

function sourceFor(p:Observation,key:string){
 const matches=scoped(p).filter(o=>o.key===key)
 if(matches.length!==1)throw stale()
 return matches[0].table
}
export function lookupCell(p:Observation,key:string,params:Params):string{
 const t=sourceFor(p,key)
 return receipt(t,at(t,params))
}
export function tablePass(before:Observation,after:Observation,key:string,params:Params):Pass{
 safePage(before,siteRoot(after.url))
 if(before.protectedText||before.revision===after.revision)throw stale()
 const t=sourceFor(after,key)
 const fields=project(t)
 if(tableIdentity(fields[0].label)===tableIdentity(fields[1].label))throw stale()
 const proof=receipt(t,at(t,params))
 // Never make the whole table available to evidence selection.
 const result={...after,outputs:[proof,...after.outputs]}
 delete result.tables
 delete result.sections
 delete result.listingMatches
 if(result.lineOutput!==undefined)result.lineOutput++
 if(result.embeddedOutput!==undefined)result.embeddedOutput++
 delete result.filterView
 const prior={...before}
 delete prior.tables
 delete prior.sections
 return {before:prior,after:result,ownedRows:[proof],table:{title:t.title,columns:[...t.columns]},params:{[fields[0].label]:params.p1,[fields[1].label]:params.p2}}
}

/** Sanity check on saved labels. This does not replace a fresh evidence
 * check. A changed title, row order or column must invalidate the key. */
export function validTableFields(fields:ParamView[]){
 try{
  if(!Array.isArray(fields)||fields.length!==2||fields[0]?.id!=='p1'||fields[1]?.id!=='p2')return false
  if(!publicRowLabel(fields[0].label)||!['Column','查询项目'].includes(fields[1].label)||tableIdentity(fields[1].label)===tableIdentity(fields[0].label))return false
  if(Object.hasOwn(fields[1],'practiced')&&!Object.hasOwn(fields[1],'missingByRow'))return false
  if(Object.hasOwn(fields[1],'missingByRow')){
   const masks=fields[1].missingByRow
   const cols=fields[1].choices?.length??0,rows=fields[0].choices?.length??0
   if(rows>tableLimits.rows||cols>tableLimits.columns||!Array.isArray(masks)||masks.length!==rows||
     Reflect.ownKeys(masks).length!==rows+1)return false
   const all=(1<<cols)-1
   let available=0,nonempty=0
   for(let i=0;i<rows;i++){
    const mask=masks[i]
    if(!Object.hasOwn(masks,i)||!Number.isSafeInteger(mask)||mask<0||mask>all)return false
    if(mask!==all)nonempty++
    available|=all^mask
   }
   if(nonempty<2||!(available&(available-1)))return false
   if(Object.hasOwn(fields[1],'practiced')){
    const pair=fields[1].practiced
    if(!Array.isArray(pair)||pair.length!==2||Reflect.ownKeys(pair).length!==3||
       !Object.hasOwn(pair,0)||!Object.hasOwn(pair,1)||
       pair.some(n=>!Number.isSafeInteger(n)||n<0||n>=cols*rows||masks[Math.floor(n/cols)]&(1<<(n%cols)))||
       Math.floor(pair[0]/cols)===Math.floor(pair[1]/cols)||pair[0]%cols===pair[1]%cols)return false
   }
  }
  return fields.every((f,i)=>{
   const a=f.choices
   return Reflect.ownKeys(f).every(k=>typeof k==='string'&&(['id','label','kind','required','choices'].includes(k)||i===1&&(k==='missingByRow'||k==='practiced')))&&
    tableLabel(f.label,tableLimits.axis)&&f.kind==='select'&&f.required===true&&Array.isArray(a)&&
    a.length>=(i?2:3)&&a.length<=(i?tableLimits.columns:tableLimits.rows)&&Object.keys(a).length===a.length&&
    a.every(v=>tableLabel(v,i?tableLimits.column:tableLimits.axis))&&new Set(a.map(tableIdentity)).size===a.length
  })
 }catch{return false}
}
