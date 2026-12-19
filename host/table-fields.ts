import type {Interpretation} from '../core/mind.js'
import type {Params,Skill} from '../core/types.js'
import {norm} from '../core/observe.js'
import {hasExclusion,readChoice} from './request.js'

const short=(s:string)=>norm(s).replace(/\s+/gu,'')
const first=/首班车?|首车|首趟|头班车?|第一(?:班|趟)车?/u
const last=/末班车?|末车|末趟|尾班车?|最后一(?:班|趟)车?/u
const direction=/^(?:(?:开|驶|前)?往|驶向|开向|上行至|下行至)(.{2,24}?)(?:站?方向)?$/u
const separator=/^(?:$|[,.。?!？！、/]|的|出发|上车|首(?:班|车)|末(?:班|车)|最后一|第一(?:班|趟)|早班|晚班|几点|时间|时刻|怎么|在哪|多少|班车|发车|最[早晚])/u
const change=/修改为|改成|更换为?|换成|改为|换到|换个|另外|再查|改查|换一|重新选|换为|换做|切换[到为至]|变成|换作|调整[为到]|设置为|设为|改选|\b(?:replace|change|instead|switch)\b/iu
const pathPart=(name:string)=>short(name).replace(/站$/u,'')
function destinationHit(text:string,destination:string){
 const key=pathPart(destination)
 if(!key)return
 for(let at=text.indexOf(key);at!==-1;at=text.indexOf(key,at+1)){
  const left=text.slice(0,at),tail=text.slice(at+key.length)
  const suffix=/^站?(?:方向)?/u.exec(tail)![0]
  if(!separator.test(tail.slice(suffix.length)))continue
  const pre=/(?:(?:开|驶|前)?往|驶向|开向|到|去|至|向)$/u.exec(left)?.[0]
  if(!pre&&(!suffix.endsWith('方向')||!/(?:^|[,.。?!？！、/]|查|是|看|换成|改成|改为)$/u.test(left)))continue
  return {start:at-(pre?.length??0),end:at+key.length+suffix.length}
 }
}
function completeLabel(q:string,item:string){
 const pos=q.indexOf(item)
 if(pos<0)return false
 const left=q.slice(0,pos),right=q.slice(pos+item.length)
 if(!(left===''||/(?:[,.。?!？！、/“「（(]|选|择|查|看|问|查下|看下|一下|为|是|的|关于|了解|产品|型号|套餐|项目)$/u.test(left)))return false
 return separator.test(right)||/^(?:[”」）)]|售价|价格|容量|费用|功率|有多少|是多少|为多少|怎么样|如何|为|是)/u.test(right)
}
function contains(q:string,item:string){
 if(!item)return false
 const destination=direction.exec(item)?.[1]
 if(destination)return !!destinationHit(q,destination)
 if(/^(?:首车|首班车?|第一班车?)(?:时间|时刻|发车时间)?$/u.test(item))return first.test(q)&&!last.test(q)
 if(/^(?:末车|末班车?|最后一班车?)(?:时间|时刻|发车时间)?$/u.test(item))return last.test(q)&&!first.test(q)
 return completeLabel(q,item)
}
function chooseColumn(q:string,options:string[]){
 const text=short(q)
 if(first.test(text)&&last.test(text))return null
 const whole=options.find(s=>norm(s)===norm(q))
 if(whole)return whole
 const exact=readChoice(q,options)
 if(exact===null)return null
 const hits=options.filter(s=>norm(s).split(/\s+\/\s+/u).map(short).every(v=>contains(text,v)))
 if(hits.length===1&&(!exact||exact===hits[0]))return hits[0]
 return hits.length||exact||first.test(text)||last.test(text)||/(?:方向|开往|时刻)/u.test(text)?null:undefined
}
function chooseRow(q:string,options:string[],destinations:Set<string>){
 const whole=options.find(s=>norm(s)===norm(q))
 if(whole)return whole
 if(!destinations.size){
  const choice=readChoice(q,options)
  return choice&&!completeLabel(short(q),short(choice))?null:choice
 }
 let phrase=short(q).replace(/到(?:达)?(?:我|我们)?这(?:一)?站/gu,',')
 // Remove the destination clause before considering an origin. A partial
 // station name and a second possible origin must never enter the preview.
 const hits=[...destinations].flatMap(dest=>destinationHit(phrase,dest)??[])
 if(hits.length===1)phrase=phrase.slice(0,hits[0].start)+','+phrase.slice(hits[0].end)
 else if(hits.length>1)return null
 else phrase=phrase.replace(/(?:开往|驶往|往|驶向|开向|去|到|至)[^,.。?!？！、/]{1,28}?(?:方向|(?=[,.。?!？！、/]|$))/gu,',')
 const choice=readChoice(phrase,options)
 if(!choice)return choice===null||/(?:从|出发|上车|站(?:点|名)?(?:$|[,。?]))/u.test(phrase)?null:undefined
 const key=short(choice),i=phrase.indexOf(key)
 const left=phrase.slice(0,i),right=phrase.slice(i+key.length).replace(/^站/u,'')
 if(!/(?:^|[,.。?!？！、/]|从|由|查|在|是|改成|换成|改为|换到|看看|查询|查一下|号线)$/u.test(left)||!separator.test(right))return null
 return choice
}

const originNames=['出发站','出发地','起点站','起点','起始站','始发站','上车站','乘车站']
const destinationNames=['目的地','目的站','终点站','终点','到达站','下车站','行驶方向','方向']
const assignment=new RegExp(change.source+'|是|为|:|=','gu')
const outgoing=/^(?:(?:开|驶|前)?往|驶向|开向|去|到|至|向)/u

// Read the field name before a correction verb. Rewriting just the verb
// would turn “方向改成云港” into a bare row answer. Keep both named edits.
function parseRequest(text:string,labels:string[],travel:boolean){
 const keys=labels.flatMap((label,i)=>[norm(label),...(travel?(i?destinationNames:originNames):[])]
  .filter(Boolean).map(name=>({i,name}))).sort((a,b)=>b.name.length-a.name.length)
 const query=norm(text)
 const edits=[...query.matchAll(assignment)].flatMap(token=>{
  const before=query.slice(0,token.index).trimEnd()
  const key=keys.find(k=>before.endsWith(k.name))
  return key?[{i:key.i,start:before.length-key.name.length,end:token.index+token[0].length}]:[]
 })
 const scoped=new Map<number,string>()
 const latest=(q:string)=>q.split(change).at(-1)!.trim()
 const parts=[latest(query.slice(0,edits[0]?.start))]
 for(const [n,edit] of edits.entries()){
  const value=latest(query.slice(edit.end,edits[n+1]?.start))
  const alreadyMarked=edit.i?outgoing.test(value):/^(?:从|由|在)/u.test(value)
  const part=(!travel||alreadyMarked?'':edit.i?'往':'从')+value
  scoped.set(edit.i,[scoped.get(edit.i),part].filter(Boolean).join(','))
  parts.push(part)
 }
 return {request:parts.filter(Boolean).join(','),scoped}
}

/** The model selects the manual. The two axis labels still need separate
 * literal or unambiguous semantic support before they can enter a preview. */
export function tableFields(s:Skill,text:string,proposals:Interpretation['params']){
 const values:Params={},translations:string[]=[],reselect:string[]=[]
 const [a,b]=s.fields,rows=a.choices??[],columns=b.choices??[]
 if(hasExclusion(text))return {values,translations,reselect:[a.id,b.id]}
 const destinations=new Set(columns.flatMap(col=>norm(col).split(/\s+\/\s+/u)
  .map(v=>direction.exec(short(v))?.[1]).filter((v):v is string=>!!v)))
 const travel=destinations.size>0
 const {request,scoped}=parseRequest(text,[a.label,b.label],travel)
 const q=short(request)
 const competing=travel&&(q.match(/(?:开往|驶往|前往|往|驶向|开向|去|到(?!站|我)|至)(?=[\p{L}\d])/gu)?.length??0)>1
 const choices=[chooseRow(scoped.get(0)??request,rows,destinations),
  competing?null:chooseColumn(scoped.get(1)??request,columns)]
 if(choices[0]&&choices[1]&&short(choices[0])===short(choices[1])){
  if(!scoped.size)return {values,translations,reselect:[a.id,b.id]}
  if(scoped.size===1)choices[scoped.has(0)?1:0]=undefined
 }
 // Only a named or evidenced field is edited. A proposal that contradicts
 // the addressed axis must not overwrite a different, previously chosen row.
 const mentioned=new Set(scoped.keys())
 if(travel){
  const directed=/往|去|到|至|方向/u.test(q)||first.test(q)||last.test(q)
  const destinationOnly=scoped.has(1)||outgoing.test(q)||[...destinations].some(dest=>q.startsWith(pathPart(dest)+'方向'))
  if(/从|出发|上车/u.test(q)||directed&&!destinationOnly)mentioned.add(0)
  if(directed)mentioned.add(1)
 }
 if(!scoped.size||[...scoped.keys()].every(i=>choices[i])){
  choices.forEach((v,i)=>{if(v!==undefined)mentioned.add(i)})
 }
 if(!mentioned.size&&(change.test(text)||proposals.some(p=>p.value)))mentioned.add(0).add(1)
 for(const [i,field] of s.fields.entries()){
  const choice=choices[i]
  const guesses=proposals.filter(p=>p.field===field.id&&p.value)
  if(!mentioned.has(i))continue
  if(choice&&guesses.every(p=>norm(p.value)===norm(choice)))values[field.id]=choice
  else reselect.push(field.id)
 }
 return {values,translations,reselect}
}
