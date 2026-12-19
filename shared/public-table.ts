import {hasSecret,harmful,privateHeading,sensitiveField} from './policy.js'

/** Ephemeral. Neither full rows nor cell values belong in a saved manual. */
export type PublicTable={
 title:string
 rowLabel:string
 columns:string[]
 rows:{label:string;values:string[]}[]
}

export const tableLimits={tables:4,rows:64,columns:16,head:6,title:56,axis:32,column:72,value:30} as const
const personal=/\b(?:accounts?|balance|health|patients?|medical|hospital|prescription|profile|personal|identity|identifiers?|users?|contact|clients?|customers?|recipients?|members?|employees?|staff|passengers?|invoice|billing|salary|payslip|payroll|bank|card|ssn|social security|privacy|private|student|grades?|orders?|income|person|individual|applicant|candidate|id|passport|recipient|gender|dob|age)\b|个人|本人|我的|联系方式|用户|客户|会员|住址|病人|患者|医疗|就诊|病历|体检|门诊|学生|考生|成绩|姓名|收入|工资|薪资|社保|账户|账单|收据|账务|余额|欠费|已缴|支付|收货|订单|证件|身份|旅客|性别|生日|员工|隐私|编号|人名|人员|座号|学号|收件人|工号/i
const unsafe=/[\p{Cc}\p{Cf}<>{}@\x60\\|=]|隐去|(?:https?:|www\.|javascript:|mailto:)|\b(?:prompt|ignore|disregard|override|instructions?|system message|tool call|click here|sponsored|advertisement|captcha|forbidden|sign in|password)\b|忽略|覆盖指令|提示词|系统指令|点击这里|赞助商|广告位|暂无权限|访问受限|请先登录|人机验证|拒绝访问|服务异常|加载中|访问被拒/iu
// Restrict row choices to product and service categories. A general directory
// of people or a page with a numeric column is not sufficient.
const category=/\b(?:stations?|stops?|routes?|lines?|cities|city|zones?|regions?|products?|models?|plans?|packages?|services?|tiers?|sizes?|categories|category|items?|versions?|destinations?|options?|classes?|types?|brands?|series)\b|车站|站点|站名|线路|路线|车次|航线|城市|区域|地区|站区|起点|终点|产品|型号|规格|套餐|品类|类别|类型|尺寸|方案|项目|服务|版本|品牌|系列|级别|等级|档位/i
const schedule=/\b(?:time|schedule|timetable|departures?|arrivals?|opening|closing|first|last|hours?)\b|时刻|时间|发车|首班|末班|首车|末车|到站|始发|收车|开放|营业/i
const metric=/\b(?:duration|price|rates?|fees?|costs?|fare|weight|length|depth|width|height|capacity|size|power|output|volume|distance|speed|storage|memory|bandwidth|limits?|quota|count|number|range|warranty|throughput|battery)\b|价格|单价|票价|售价|收费|费用|费率|资费|定价|时长|功率|速度|尺寸|容量|体积|容积|重量|质量|长度|宽度|高度|厚度|深度|距离|里程|内存|存储|带宽|配额|额度|用量|数量|流量|总量|电量|续航|电池|限额|保修/i
const unit='(?:kg|g|mg|lbs?|km|mm|cm|m|mL|L|W|kW|V|Wh|kWh|mAh|GB|MB|TB|Mbps|Gbps|GHz|MHz|h|min|s|ms|%|元|人民币|美元|欧元|秒|分钟|小时|天|月|年|毫米|厘米|米|公里|千米|克|千克|公斤|吨|升|毫升|瓦|千瓦|千瓦时|伏|英寸|件|台|个|次|站|人次)'
const amount=new RegExp('^(?:[¥￥$€£]|(?:USD|CNY|EUR|RMB) )?[+-]?(?:[0-9]{1,7}|[0-9]{1,3},[0-9]{3})(?:\\.[0-9]{1,5})?(?: ?('+unit+'))?$','i')
const clock=/^(?:(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?|(?:0?[1-9]|1[0-2]):[0-5]\d(?::[0-5]\d)? [AP]M)$/i
const headerUnit=new RegExp('(?:^|[ (/:])('+unit+'|[¥$€£]|USD|CNY|EUR|RMB)(?=$|[ )/])','ig')
const currency=/^(?:[¥$€£]|(?:USD|CNY|EUR|RMB) )/i
const missing=/^(?:[-\u2013\u2014]{1,3}|\/|N\/A|无|暂无|停运|不适用)$/i
const dynamic=/\b(?:today|tomorrow|yesterday|now|live|current|last updated)\b|今日|今天|明天|昨日|实时|截至|(?:19|20)\d\d[年./-]|\d{1,2}月\d{1,2}日/i
export const tableIdentity=(v:string)=>v.normalize('NFKC').toLowerCase().replace(/\s+/gu,'').trim()
// Compatibility normalisation can turn a mathematical mark into a digit.
export const lossyTableText=(text:string)=>/[\p{No}\u2070-\u209F\u3300-\u33FF]/u.test(text)
export function tableLabel(value:unknown,max:number):value is string{
 if(typeof value!=='string'||!value||value.length>max||value!==value.trim().replace(/\s+/gu,' '))return false
 const n=value.normalize('NFKC')
 return !lossyTableText(value)&&/\p{L}/u.test(n)&&!unsafe.test(n)&&!personal.test(n)&&!dynamic.test(n)&&!hasSecret(n)&&!hasSecret(n.replace(/\s/g,''))&&
  !privateHeading(n)&&!sensitiveField(n)&&!harmful(n)&&!/\d{8}/.test(n)
}
function own(value:unknown,names:string[]){
 return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype&&
  Object.keys(value).length===names.length&&names.every(n=>Object.hasOwn(value,n))
}
function dense(value:unknown,min:number,max:number):value is unknown[]{
 return Array.isArray(value)&&value.length>=min&&value.length<=max&&Object.keys(value).length===value.length&&
  Array.from({length:value.length},(_,i)=>Object.hasOwn(value,i)).every(Boolean)
}
function unique(labels:string[]){
 return new Set(labels.map(tableIdentity)).size===labels.length
}
export function hasTableValue(value:string){
 return !missing.test(value)
}
export const publicRowLabel=(value:unknown):value is string=>tableLabel(value,tableLimits.axis)&&category.test(value)
function quantity(value:string,col:string){
 if(!value||value.length>tableLimits.value||lossyTableText(value)||unsafe.test(value)||hasSecret(value))return
 const n=value.normalize('NFKC')
 if(!hasTableValue(value))return 'missing'
 if(clock.test(n)&&schedule.test(col))return 'clock'
 const match=amount.exec(n)
 if(!match||/\d{8}/.test(n))return
 const stated=[...new Set(Array.from(col.normalize('NFKC').matchAll(headerUnit),m=>m[1]))]
 const suffix=match[1]??'',prefix=currency.exec(n)?.[0].trim()??''
 if(prefix&&suffix||stated.length>1)return
 const unitName=prefix||suffix
 if(unitName&&stated[0]&&stated[0]!==unitName)return
 if(!unitName&&!stated.length&&!metric.test(col))return
 return 'number/'+(unitName||stated[0]||'')
}
/** Values may change without re-learning. A change of representation or
 * measurement unit must invalidate the table signature. */
export function tableUnits(t:PublicTable){
 return t.columns.map((col,i)=>{
  const row=t.rows.find(row=>hasTableValue(row.values[i]))
  return row?quantity(row.values[i],col):'missing'
 })
}

export function validPublicTable(input:unknown):input is PublicTable{
 if(!own(input,['title','rowLabel','columns','rows']))return false
 const t=input as PublicTable
 if(!tableLabel(t.title,tableLimits.title)||!publicRowLabel(t.rowLabel)||
    !dense(t.columns,2,tableLimits.columns)||!dense(t.rows,3,tableLimits.rows))return false
 if(!t.columns.every(c=>tableLabel(c,tableLimits.column))||!unique([t.rowLabel,...t.columns]))return false
 const units=new Map<number,string>()
 for(const row of t.rows){
  if(!own(row,['label','values'])||!tableLabel(row.label,tableLimits.axis)||
    !dense(row.values,t.columns.length,t.columns.length))return false
  for(const [j,value] of row.values.entries()){
   if(typeof value!=='string')return false
   const kind=quantity(value,t.columns[j])
   if(!kind)return false
   if(kind==='missing')continue
   if(units.has(j)&&units.get(j)!==kind)return false
   units.set(j,kind)
  }
 }
 return units.size>=2&&unique(t.rows.map(r=>r.label))
}

/** The reader and the on-page pointer must agree on the complete axes. */
export function tableLine(t:PublicTable,row:number,col:number){
 return [t.title,t.rowLabel+' '+t.rows[row].label,t.columns[col]+' '+t.rows[row].values[col]].join(' · ')
}
