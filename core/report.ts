import type {Observation,ParamView} from '../shared/protocol.js'
import {matchesPeriod as matches,monthName,periodKey,type ReportSnapshot} from '../shared/report.js'
import {reportQuery,summaryRoute,hasSecret} from '../shared/policy.js'
import {delay,digest,norm,observe,request,safePage,startURL} from './observe.js'
import {identifier} from './plans.js'
import {Stop,type Experience,type Skill} from './types.js'

type Trial={tab:string;page:Observation;close:()=>Promise<void>}
type Frame={page:Observation;view:ReportSnapshot}
type Session={x:Experience;tab:string;entry:string}
const noResult=()=>new Stop('没有同时核对到统计周期和更新后的原站指标。','evidence')
const stale=()=>new Stop('报表入口或选项有变化，请重新核对。','stale',true)
const field='统计周期',title='查看访问统计',marker='访问统计汇总'
const metric=/^(unique visitors|total visits|total page ?views|独立访客|访客数|总访问次数|总浏览量|views per visit|每次访问浏览量|bounce rate|跳出率|visit duration|(?:平均)?访问时长) ([0-9][0-9,.:\s%万亿小时分秒hkmbs]{0,20})$/iu
const traffic=/^(?:unique visitors|total visits|total page ?views|独立访客|访客数|总访问次数|总浏览量) /i
const dense=(v:unknown,n:number)=>Array.isArray(v)&&v.length>0&&v.length<=n&&Object.keys(v).length===v.length
const preset=(v:string)=>typeof v==='string'&&v.length<=36&&v.trim()===v&&!!periodKey(v)
const usable=(v:string)=>preset(v)&&periodKey(v)!=='yesterday'
function entries(choices:string[]){
 return dense(choices,20)&&choices.length>=2&&choices.every(usable)&&new Set(choices.map(periodKey)).size===choices.length
}
function metricNames(metrics:string[]){
 return metrics.map(v=>norm(metric.exec(v)?.[1]).replace('page views','pageviews'))
}
function consistentMetrics(values:string[]){
 if(!dense(values,8)||values.length<3||values.some(s=>typeof s!=='string'||!metric.test(s)||hasSecret(s)||/[\r\n]/.test(s)))return false
 const labels=metricNames(values)
 return new Set(labels).size===labels.length&&values.filter(v=>traffic.test(v)).length>=2
}
function fullView(v:ReportSnapshot){
 if(!(preset(v.period)||monthName.test(v.period))||!consistentMetrics(v.metrics)||v.opener!=='rp-period'||
   !dense(v.menus,6)||!v.menus.every((ref,i)=>ref==='rp-menu-'+(i+1))||
   v.openMenu!==undefined&&!v.menus.includes(v.openMenu))return false
 if(v.options!==undefined){
  if(v.openMenu||!dense(v.options,20)||!v.options.every((o,i)=>o.ref==='rp-choice-'+(i+1)&&preset(o.label))||
    new Set(v.options.map(o=>periodKey(o.label))).size!==v.options.length)return false
 }
 if(v.exportRef!==undefined||v.exportLabel!==undefined)
  return !!v.openMenu&&v.exportRef==='rp-export'&&/^(?:export stats|export statistics|导出统计数据|导出统计)$/iu.test(v.exportLabel??'')
 return true
}
function route(page:Observation,entry:string,origin:string){
 safePage(page,origin)
 if(page.unstableURL||page.protectedText||!summaryRoute(entry)||startURL(page.url)!==entry||
    entry!==page.url&&!reportQuery(page.url))throw new Stop('原站页面、数据范围或输入已变化，未继续报表操作。','conflict')
}
export function reportReady(page:Observation,skill:Skill){
 try{
  route(page,skill.entry,skill.origin)
  return !!page.reportView&&fullView(page.reportView)
 }catch{return false}
}
function manual(origin:string,entry:string,choices:string[],download:boolean){
 const workflow={kind:'report' as const,axes:[field],...(download?{canExport:true as const}:{})}
 const fields:ParamView[]=[{id:'p1',label:field,kind:'select',required:true,choices}]
 const outcome=digest(['workflow',workflow]).slice(0,16)
 const id=identifier(origin,entry,[],outcome)
 const summary='在原站选择周期并核对汇总指标。'+(download?'已找到原站导出入口，下载需要另行确认。':'')
 const version=digest([id,title,summary,fields,marker]).slice(0,16)
 return {workflow,title,summary,origin,entry,id,version,outcome,fields}
}
export function validReport(s:Skill){
 try{
  if(s.format!==2||s.workflow?.kind!=='report'||s.workflow.canExport!==undefined&&s.workflow.canExport!==true||
    !summaryRoute(s.entry)||s.entry!==startURL(s.entry)||new URL(s.entry).origin!==s.origin||
    s.table!==undefined||s.section!==undefined||s.landing!==undefined||!Array.isArray(s.steps)||s.steps.length||Object.keys(s.steps).length||
    !dense(s.fields,1)||!entries(s.fields[0].choices!))return false
  const w=manual(s.origin,s.entry,s.fields[0].choices!,!!s.workflow.canExport)
  const f=s.fields[0]
  return Object.keys(s.workflow).length===Object.keys(w.workflow).length&&dense(s.workflow.axes,1)&&s.workflow.axes[0]===field&&
   Object.keys(f).length===5&&f.id==='p1'&&f.kind==='select'&&f.required===true&&f.label===field&&
   s.title===w.title&&s.summary===w.summary&&s.id===w.id&&s.outcome===w.outcome&&s.version===w.version&&
   Object.keys(s.witness).length===4&&s.witness.channel==='output'&&s.witness.marker===marker&&s.witness.family==='lookup'&&
   typeof s.witness.exampleHash==='string'&&/^[0-9a-f]{64}$/.test(s.witness.exampleHash)
 }catch{return false}
}
export function initialPeriod(p:Observation,s:Skill){
 if(reportReady(p,s))return s.fields[0].choices?.find(label=>matches(p,label))
}

async function wait(s:Session,check:(f:Frame)=>boolean,stable=false):Promise<Frame>{
 let last='',since=0
 for(const ms of [0,140,240,380,570,850,1300,2000,2500]){
  if(ms)await delay(ms,s.x.signal)
  const page=await observe(s.x,s.tab)
  route(page,s.entry,s.x.origin)
  const view=page.reportView
  if(!view||page.settling||!fullView(view)||!check({page,view})){last='';continue}
  if(!stable)return {page,view}
  const hash=digest([page.url,view])
  if(hash!==last){last=hash;since=Date.now()}
  else if(Date.now()-since>=280)return {page,view}
 }
 throw noResult()
}
async function click(s:Session,f:Frame,ref:string){
 if(ref!==f.view.opener&&!f.view.menus.includes(ref)&&!f.view.options?.some(o=>o.ref===ref))throw stale()
 await request(s.x,{tab:s.tab,op:'act',revision:f.page.revision,step:{kind:'click',ref},mode:'semantic'})
}
async function showPeriods(s:Session){
 const first=await wait(s,()=>true,true)
 if(first.view.options)return first
 if(first.view.openMenu)throw new Stop('请先收起当前打开的图表菜单。','conflict')
 await click(s,first,first.view.opener)
 return wait(s,f=>!!f.view.options&&f.view.period===first.view.period)
}
async function apply(s:Session,menu:Frame,label:string){
 const choice=menu.view.options?.find(o=>o.label===label&&usable(label))
 if(!choice)throw stale()
 const changed=!matches(menu.page,label)
 await click(s,menu,changed?choice.ref:menu.view.opener)
 const names=digest(metricNames(menu.view.metrics))
 return wait(s,f=>!f.view.options&&!f.view.openMenu&&matches(f.page,label)&&
  names===digest(metricNames(f.view.metrics))&&(!changed||digest(f.view.metrics)!==digest(menu.view.metrics)),true)
}
async function findExport(s:Session,frame:Frame,label:string){
 // Re-identify the open control by its owned panel. Never click an
 // unlabeled menu item, and never use an export click to discover a menu.
 let current=frame
 for(const ref of [...frame.view.menus].reverse()){
  await click(s,current,ref)
  const open=await wait(s,f=>matches(f.page,label)&&f.view.openMenu===ref)
  if(open.view.exportRef==='rp-export'&&open.view.exportLabel)return open
  await click(s,open,ref)
  current=await wait(s,f=>matches(f.page,label)&&!f.view.openMenu&&!f.view.options)
 }
}
type Sample={label:string;choices:string[];metrics:string[];exportLabel?:string}
export async function studyReport(x:Experience,first:Observation,fresh:()=>Promise<Trial>){
 const entry=startURL(first.url)
 route(first,entry,x.origin)
 const samples:Sample[]=[],tabs=new Set<string>()
 for(let i=0;i<2;i++){
  x.note('报表核对','act',i?'独立打开报表，更换周期并复核指标。':'查找统计周期和可用的原站菜单，不下载文件。')
  const trial=await fresh()
  try{
   const {tab}=trial,s={x,tab,entry}
   if(!tab||tab==='current'||tabs.has(tab))return
   tabs.add(tab)
   route(trial.page,entry,x.origin)
   const menu=await showPeriods(s),prior=samples[0]
   const choices=menu.view.options!.map(o=>o.label).filter(usable)
   if(!entries(choices))return
   const candidates=choices.filter(label=>!matches(menu.page,label)&&(!prior||prior.choices.includes(label)&&prior.label!==label))
   const label=candidates.find(v=>/^\d+d$/.test(periodKey(v)!))??candidates.find(v=>periodKey(v)==='month')??candidates[0]
   if(!label)return
   const frame=await apply(s,menu,label)
   const graph=await findExport(s,frame,label)
   if(graph&&digest(graph.view.metrics)!==digest(frame.view.metrics))return
   samples.push({label,choices,metrics:frame.view.metrics,exportLabel:graph?.view.exportLabel})
  }finally{await trial.close()}
 }
 const [a,b]=samples
 if(!a||!b||a.label===b.label||digest(a.metrics)===digest(b.metrics)||digest(metricNames(a.metrics))!==digest(metricNames(b.metrics)))return
 const choices=a.choices.filter(c=>b.choices.includes(c))
 if(!choices.includes(a.label)||!choices.includes(b.label))return
 const model=manual(x.origin,entry,choices,!!a.exportLabel&&a.exportLabel===b.exportLabel)
 const now=Date.now()
 const skill:Skill={...model,format:2,steps:[],uses:0,failures:0,created:now,verified:now,businessFit:true,
  witness:{channel:'output',family:'lookup',marker,exampleHash:digest([a.metrics,b.metrics])}}
 if(!validReport(skill))return
 x.note('报表核对','verify','两个独立页面已核对不同周期的指标，未下载文件。')
 return skill
}

export async function replayReport(x:Experience,skill:Skill,label:string,download=false){
 if(!validReport(skill)||!skill.fields[0].choices?.includes(label)||x.origin!==skill.origin||
   download&&!skill.workflow?.canExport)throw stale()
 const s={x,tab:'current',entry:skill.entry}
 const menu=await showPeriods(s)
 const frame=await apply(s,menu,label)
 const fresh=await observe(x)
 route(fresh,s.entry,x.origin)
 if(fresh.settling||fresh.url!==frame.page.url||!matches(fresh,label)||digest(fresh.reportView)!==digest(frame.view))throw noResult()
 if(!download)return {proof:frame.view.metrics}
 const found=await findExport(s,{page:fresh,view:fresh.reportView!},label)
 if(!found||digest(frame.view.metrics)!==digest(found.view.metrics))throw stale()
 const receipt=await request(x,{tab:s.tab,op:'downloadReport',revision:found.page.revision,period:label})
 const file=receipt.download
 if(receipt.tab!==s.tab||!file||!['zip','csv'].includes(file.format)||!Number.isSafeInteger(file.bytes)||file.bytes<=0)
  throw new Stop('下载结果未核实，请查看 Chrome 下载记录，不要重复点击。','evidence')
 return {proof:frame.view.metrics,download:{format:file.format,bytes:file.bytes}}
}
