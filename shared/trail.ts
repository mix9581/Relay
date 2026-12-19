import type {TrailItem} from './protocol.js'
import {clean,harmful,hasSecret,privateHeading,sensitiveField} from './policy.js'

// Keep a limited, per-tab breadcrumb. Never carry field contents, URLs,
// arbitrary body text or unreviewed conversations into the next prompt.
const wording={
 open:['点过','Opened'],interact:['查看过','Viewed'],filled:['已填写','Filled'],
 selected:['已选择','Selected'],invalid:['填写遇阻','Validation issue'],back:['返回上一步','Went back'],
 ask:['刚才想了解','Asked about']
} as const
export function publicLabel(value:unknown):string|undefined{
 if(typeof value!=='string'||!value||value.length>54||clean(value,54)!==value||
    !/\p{L}/u.test(value)||hasSecret(value)||harmful(value)||sensitiveField(value)||privateHeading(value)||
    /隐去|[\u0000-\u001f<>@#={}\\/:]|\.com\b|\d{5}|个人|身份|隐私|账户|顾客|客户姓名|昵称|学校名称|收货|订单|金额|住址|编号|user.?name|profile|(?:customer|my) (?:name|account)|ignore previous|系统指令|忽略(?:上述|前文|所有)|提示词/iu.test(value))return
 return value
}
export function cleanTrail(input:TrailItem|undefined):TrailItem|undefined{
 if(!input||typeof input.kind!=='string'||!Object.hasOwn(wording,input.kind))return
 const label=publicLabel(input.label)
 if(input.kind==='back')return {kind:'back'}
 if(!label&&input.kind!=='invalid')return
 return label?{kind:input.kind,label}:{kind:input.kind}
}
export class Trail{
 private entries:{item:TrailItem;time:number}[]=[]
 private shareLastQuestion=false
 clear(){this.entries=[];this.beginQuestion()}
 beginQuestion(){this.shareLastQuestion=false}
 add(input:TrailItem|undefined){
  const item=cleanTrail(input)
  if(input?.kind==='ask')this.shareLastQuestion=!!item
  if(!item)return
  const prior=this.entries.at(-1)
  if(prior&&prior.item.kind===item.kind&&prior.item.label===item.label)prior.time=Date.now()
  else this.entries=[...this.entries.slice(-4),{item,time:Date.now()}]
 }
 items(){
  this.entries=this.entries.filter(e=>Date.now()-e.time<10*60_000)
  return this.entries.map(e=>e.item)
 }
 // The assistant can still follow a conversation across topics. A support
 // draft only needs the newest safe subject and gestures from that request.
 handoff(en:boolean){
  const items=this.items(),last=items.findLastIndex(i=>i.kind==='ask')
  const subject=this.shareLastQuestion&&last>=0?items[last].label:undefined
  const start=subject?items.slice(0,last).findLastIndex(i=>i.kind==='ask')+1:last+1
  return {subject,steps:this.format(en,items.slice(start).filter(i=>i.kind!=='ask'))}
 }
 render(en:boolean){return this.format(en,this.items())}
 private format(en:boolean,items:TrailItem[]){
  return items.map(({kind,label})=>wording[kind][en?1:0]+(label?(en?' '+label:'「'+label+'」'):''))
 }
}
