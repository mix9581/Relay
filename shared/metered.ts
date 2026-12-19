import {explicitRequest} from './task-commands.js'
import {lossyTableText,tableLabel} from './public-table.js'

export type MeterQuote={
 region:string;model:string;cpu:number;memory:number;diskType:string;diskSize:number;level:string
 quantity:number;hours:number;total:string
}
export type MeterReceipt={compute:string;storage:string}

export const meterLabel=/^(?:(?:立即使用|立即|前往|进入|在线|使用|打开|查看)\s*)?(?:(?:产品|云产品|服务|云服务|资源|云资源|配置|实例|云服务器|项目|套餐|成本|使用|计费)?(?:报价器|(?:价格|费用|成本|资源|报价|资费|计费|定价)(?:计算器|估算器|预估器|试算器|测算器|模拟器))|(?:pricing|price|cost|resource|cloud cost) (?:calculator|estimator))$/iu

const fields=['region','model','cpu','memory','diskType','diskSize','level','quantity','hours','total']
const headers=['计费项','配置','购买数量','时长','官网折扣价','优惠后价格']
const model=/^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9][A-Za-z0-9_-]*)+$/
const region=/^[\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z0-9 -]*(?:\([\p{Script=Han}A-Za-z0-9 -]+\))?$/u
const disk=/^[\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z0-9 -]*$/u
const level=/^[A-Za-z]{1,8}\d{1,3}$/
const instance=/^([A-Za-z0-9_.-]+) *[,，] *(\d+) *vCPU *(\d+) *GiB *\(([A-Za-z0-9_.-]+)\)$/
const storage=/^ *(\d+) *GiB *([A-Za-z]+\d+)(?: *\(单盘 *IOPS *性能上限 *\d{1,7}(?:\.\d{1,3})?万?\))?$/
const parentheses=(s:string)=>s.replace(/（([^（）()]*)）/gu,'($1)')

function dataField(value:object,key:string|number){
 const descriptor=Object.getOwnPropertyDescriptor(value,key)
 return !!descriptor?.enumerable&&'value' in descriptor
}
function exact(value:unknown,keys:string[]){
 return !!value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype&&
  Reflect.ownKeys(value).length===keys.length&&keys.every(key=>dataField(value,key))
}
function dense(value:unknown,size:number){
 if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||
    value.length!==size||Reflect.ownKeys(value).length!==size+1)return false
 for(let i=0;i<size;i++)if(!dataField(value,i))return false
 return true
}
const positive=(n:number,max:number)=>Number.isSafeInteger(n)&&n>0&&n<=max

// Seven whole digits and six fractional digits keep even a two-row sum below 2^53.
function micros(value:unknown){
 if(typeof value!=='string'||value.length>16)return
 const match=/^[¥￥] ?(0|[1-9]\d{0,6})(?:\.(\d{1,6}))?$/.exec(value)
 if(match)return Number(match[1])*1_000_000+Number((match[2]??'').padEnd(6,'0'))
}

// Formatting changes alone never demonstrate a fresh quote.
export function differentAmount(previous:string,next:string){
 const a=micros(previous),b=micros(next)
 return a!==undefined&&b!==undefined&&a!==b
}

export function validMeterQuote(q:unknown):q is MeterQuote{
 if(!exact(q,fields))return false
 const v=q as MeterQuote
 return tableLabel(v.region,48)&&region.test(parentheses(v.region))&&tableLabel(v.model,64)&&model.test(v.model)&&
  tableLabel(v.diskType,24)&&disk.test(v.diskType)&&tableLabel(v.level,12)&&level.test(v.level)&&
  positive(v.cpu,1024)&&positive(v.memory,65536)&&positive(v.diskSize,1048576)&&
  positive(v.quantity,10000)&&positive(v.hours,8760)&&micros(v.total)!==undefined
}

export function meterAxes(q:MeterQuote){
 return [q.region,q.model,String(q.cpu),String(q.memory),q.diskType,String(q.diskSize),q.level,String(q.quantity)]
}
export function meterPreset(q:MeterQuote){
 return q.region+' · '+q.model+' × '+q.quantity+' · '+q.cpu+' vCPU / '+q.memory+' GiB · '+q.diskType+' '+q.diskSize+' GiB '+q.level
}
export function meterDuration(text:string){
 if(lossyTableText(text))return
 const q=explicitRequest(text).replace(/^(?:麻烦(?:帮我)?|帮我)\s*/u,'')
 const match=/^(?:(?:按|改成|改为)\s*(\d+)\s*小时(?:(?:试算|估算)(?:费用)?|核对费用(?:明细)?|预览费用明细)?|(?:估算|试算|核对)(?:按量)?\s*(\d+)\s*小时(?:的)?(?:费用|费用明细)?|estimate(?: costs?)?(?: for)? (\d+) *(?:hours?|hrs?|h))$/u.exec(q)
 const n=match&&meterHours(match[1]??match[2]??match[3])
 return n?String(n):undefined
}

export function meterHours(text:unknown){
 if(typeof text!=='string'||!/^([1-9]\d{0,3})$/.test(text)||Number(text)>8760)return
 return Number(text)
}

/** A quote can change only in duration and the site's corresponding total. */
export function sameMeter(a:MeterQuote,b:MeterQuote,repriced=false){
 return validMeterQuote(a)&&validMeterQuote(b)&&a.region===b.region&&a.model===b.model&&
  a.cpu===b.cpu&&a.memory===b.memory&&a.diskType===b.diskType&&a.diskSize===b.diskSize&&
  a.level===b.level&&a.quantity===b.quantity&&(repriced||a.hours===b.hours&&a.total===b.total)
}

export function validMeterReceipt(q:MeterQuote,r:unknown):r is MeterReceipt{
 if(!validMeterQuote(q)||!exact(r,['compute','storage']))return false
 const v=r as MeterReceipt
 const compute=micros(v.compute),storage=micros(v.storage)
 return compute!==undefined&&storage!==undefined&&compute+storage===micros(q.total)
}

/** The caller establishes a public hourly calculator and region. This table
 * contains only the two line totals, already extended for quantity and time. */
export function verifyMeterRows(q:MeterQuote,rows:string[][]):MeterReceipt|undefined{
 if(!validMeterQuote(q)||!dense(rows,3))return
 for(const row of rows){
  if(!dense(row,headers.length)||row.some(cell=>typeof cell!=='string'||cell.length>192))return
 }
 const [header,compute,drive]=rows
 if(!headers.every((name,i)=>name===header[i])||compute[0]!=='实例规格'||drive[0]!=='系统盘')return
 for(const row of [compute,drive]){
  if(row[2]!==String(q.quantity)||/^([1-9]\d*) *小时$/.exec(row[3])?.[1]!==String(q.hours)||micros(row[4])===undefined)return
 }
 const spec=instance.exec(parentheses(compute[1]))
 if(!spec||spec[1]!==q.model.slice(0,q.model.lastIndexOf('.'))||spec[2]!==String(q.cpu)||
    spec[3]!==String(q.memory)||spec[4]!==q.model)return
 // A disk label ending in a digit needs a separator before the capacity.
 if(!drive[1].startsWith(q.diskType)||(/\d$/.test(q.diskType)&&drive[1][q.diskType.length]!==' '))return
 const volume=storage.exec(parentheses(drive[1].slice(q.diskType.length)))
 if(!volume||volume[1]!==String(q.diskSize)||volume[2]!==q.level)return
 const receipt={compute:compute[5],storage:drive[5]}
 if(validMeterReceipt(q,receipt))return receipt
}
