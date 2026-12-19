import {meterEntry} from '../extension/meter-route.js'
import {differentAmount,meterAxes,meterHours,meterPreset,validMeterQuote,validMeterReceipt,sameMeter,type MeterQuote} from '../shared/metered.js'
import type {BrowserResult,UiState} from '../shared/protocol.js'
import {closeTrial,delay,digest,observe,openTrial,request,siteRoot} from './observe.js'
import {identifier} from './plans.js'
import {Stop,type Experience,type Params,type Skill} from './types.js'

function descriptor(entry:string,q:MeterQuote){
 const origin=siteRoot(entry)
 const workflow={kind:'meter' as const,axes:meterAxes(q)}
 const title='核对按量费用明细'
 const summary='核对公开计算器的实例、系统盘及合计费用。只改时长，不加入清单或下单。'
 const fields=[
  {id:'p1',label:'使用时长（小时）',kind:'number' as const,required:true,hint:'1 至 8760'},
  {id:'p2',label:'已核对的公开配置',kind:'select' as const,required:true,choices:[meterPreset(q)]}
 ]
 const outcome=digest(['workflow','hourly-cost']).slice(0,16)
 const id=identifier(origin,entry,[],outcome)
 const version=digest([id,title,summary,fields,workflow]).slice(0,16)
 const witness={family:'calculation' as const,channel:'output' as const,marker:'费用明细',exampleHash:digest([version,'compute','storage'])}
 return {entry,origin,id,title,summary,fields,workflow,outcome,version,witness}
}

/** Reconstruct only the bounded, public choices verified in two clean browsers.
 * Neither a price nor a personal calculator selection belongs to the manual. */
export function validMeterSkill(s:Skill){
 try{
  const w=s.workflow,a=w?.axes
  if(!meterEntry(s.entry)||!Array.isArray(a)||a.length!==8||s.format!==2||!Array.isArray(s.steps)||s.steps.length||
     s.section!==undefined||s.table!==undefined||s.landing!==undefined)return false
  const q={region:a[0],model:a[1],cpu:Number(a[2]),memory:Number(a[3]),diskType:a[4],diskSize:Number(a[5]),
    level:a[6],quantity:Number(a[7]),total:'¥0',hours:1}
  if(!validMeterQuote(q))return false
  const d=descriptor(s.entry,q)
  return (Object.keys(d) as (keyof typeof d)[]).every(k=>JSON.stringify(s[k])===JSON.stringify(d[k]))
 }catch{return false}
}

export async function learnMeter(x:Experience,entry:string){
 if(!meterEntry(entry)||siteRoot(entry)!==x.origin)return
 async function sample(hours:2|24){
  const tab=await openTrial(x,entry)
  const start=Date.now()
  try{
   for(const ms of [0,240,450,900,1500,2300,3000,3200]){
    if(ms)await delay(ms,x.signal)
    const page=await observe(x,tab)
    if(page.url!==entry||page.protectedText)return
    // The browser checks the live, unretained category fragment and rechecks
    // the exact product tab before an isolated trial can change a duration.
    if(!page.meterLanding)continue
    const result=await request(x,{op:'study',tab,step:'meter',revision:page.revision,hours})
    const m=result.meter
    if(result.tab!==tab||!m||!validMeterReceipt(m.quote,m.receipt)||m.quote.hours!==hours)return
    x.audit('workflow.hourly',{pass:hours===2?1:2,ms:Date.now()-start})
    return m
   }
  }finally{await closeTrial(x,tab)}
 }
 x.note('业务探索','act','打开公开计价工具，检查按量价格和费用明细。')
 const a=await sample(2)
 if(!a)return
 x.note('独立复核','verify','另开一次匿名练习，更换使用时长并复核两项费用。')
 const b=await sample(24)
 if(!b||!sameMeter(a.quote,b.quote,true)||!differentAmount(a.quote.total,b.quote.total)||
    !differentAmount(a.receipt.compute,b.receipt.compute)||!differentAmount(a.receipt.storage,b.receipt.storage))return
 const now=Date.now()
 const skill:Skill={...descriptor(entry,a.quote),steps:[],format:2,created:now,verified:now,failures:0,uses:0}
 if(validMeterSkill(skill))return skill
}

export function costReceipt(m:NonNullable<BrowserResult['meter']>,start:number,en:boolean):NonNullable<UiState['receipt']>{
 const t=(zh:string,eng:string)=>en?eng:zh
 const {quote:q,receipt:r}=m
 return {
  metered:true,title:t('按量费用已核对','Usage estimate verified')+' · '+q.total,
  content:t('实例 ','Compute ')+r.compute+' + '+t('系统盘 ','System disk ')+r.storage+' = '+q.total+'\n'+
    t('只核对这两项估算，不含流量费和其他产品。未加入清单，未下单。','Estimate for these two items only. Excludes data transfer and other products. Nothing was added or ordered.'),
  conditions:[
   {label:t('地域','Region'),value:q.region},
   {label:t('实例','Instance'),value:q.model+' · '+q.cpu+' vCPU / '+q.memory+' GiB'},
   {label:t('系统盘','System disk'),value:q.diskType+' '+q.diskSize+' GiB '+q.level},
   {label:t('数量和时长','Quantity and hours'),value:q.quantity+' × '+q.hours+t(' 小时',' hours')}
  ],durationMs:Date.now()-start
 }
}
export async function replayMeter(x:Experience,s:Skill,params:Params){
 const start=Date.now()
 const hours=meterHours(params?.p1)
 if(!hours||typeof params!=='object'||Reflect.ownKeys(params).length!==2||!Object.hasOwn(params,'p1')||!Object.hasOwn(params,'p2')||
    !validMeterSkill(s)||s.origin!==x.origin||s.fields[1].choices?.[0]!==params.p2)
  throw new Stop('请核对公开配置，时长只支持 1 至 8760 的整数。','invalid')
 const current=await observe(x)
 if(current.protectedText||current.unstableURL&&current.url!==s.entry)
  throw new Stop('请先保存页面上的输入，回到本站公开入口。','conflict')
 const alreadyHere=current.url===s.entry
 const revision=alreadyHere?current.meterRevision:undefined
 if(alreadyHere&&(!current.meterLanding||!revision))
  throw new Stop('请等按量价格显示后按当前配置预览，或从首页开始。原网页没有改动。','conflict')
 if(!alreadyHere){
  if(current.controls.some(c=>['number','textbox','search'].includes(c.role)&&c.value?.trim()&&!c.disabled))
   throw new Stop('当前页已有输入，请先保存。','conflict')
  await request(x,{op:'go',tab:'current',url:s.entry})
 }
 let landing=false
 for(const ms of [0,240,450,900,1600,2200,2900,3600]){
  if(ms)await delay(ms,x.signal)
  const p=await observe(x)
  if(p.url!==s.entry||p.protectedText)break
  if(revision&&revision!==p.meterRevision)
   throw new Stop('原站配置已变化，请重新核对时长和配置。','conflict')
  if(p.meterLanding){landing=true;break}
 }
 if(!landing)throw new Stop('暂时无法确认计价工具。请查看原站。','wait')
 const result=await request(x,{op:'meterRun',tab:'current',id:s.id,preset:params.p2,hours,...(revision?{revision}:{})})
 await x.checkpoint()
 const m=result.meter
 if(result.tab!=='current'||!m||!validMeterReceipt(m.quote,m.receipt)||m.quote.hours!==hours||meterPreset(m.quote)!==params.p2)
  throw new Stop('未核对到相同配置的原站明细。','evidence')
 return {...costReceipt(m,start,x.config.language==='en'),version:s.version,corrections:0}
}
