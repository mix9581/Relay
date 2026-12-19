import type {Control} from '../shared/protocol.js'
import {signpost} from './policy.js'

export const controlLimit=125

// A closed set of standalone captions. Repeated footer columns share one
// place per topic, even when the site uses several names for the same link.
const helpTopics=[
 /^(?:用户手册|使用手册|操作手册|用户指南|使用指南|user (?:manual|guide))$/iu,
 /^(?:帮助中心|帮助与支持|help (?:cent(?:er|re)|and support))$/iu,
 /^(?:客服支持|客服中心|客户服务中心|支持中心|customer (?:support|service)(?: cent(?:er|re))?|support cent(?:er|re))$/iu,
 /^(?:阅读文档|查看文档|文档中心|产品文档|开发者?文档|技术文档|docs|documentation|read (?:the )?(?:docs|documentation))$/iu,
 /^(?:常见问题(?:解答)?|FAQs?|frequently asked questions)$/iu
]
export function isHelpCaption(label:string){
 return helpTopics.some(pattern=>pattern.test(label))
}

// Check names across the page before sampling. Even two copies of the same
// destination are different visible pointers. Never retain arbitrary captions.
const canonical=(name:string)=>name.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()
export function helpLinks<T extends object>(links:Iterable<T>,captions:(item:T)=>string[]){
 const owner=new Map<string,T|null>()
 for(const link of links){
  for(const text of captions(link)){
   const name=canonical(text)
   if(isHelpCaption(name))owner.set(name,!owner.has(name)||owner.get(name)===link?link:null)
  }
 }
 function unique(link:T,text:string){
  const name=canonical(text)
  return !isHelpCaption(name)||owner.get(name)===link
 }
 function admit(link:T,control:Control){
  if(control.role!=='link'||!control.outbound||!isHelpCaption(canonical(control.label)))return true
  return signpost(control)&&unique(link,control.label)
 }
 return {unique,admit}
}

const topics=[...helpTopics,
 /^(?:(?:业务|商家|商户|店铺|管理|运营|演示)后台|后台预览|控制台预览|(?:business|merchant|seller) console|console preview|demo dashboard)$/iu
]

/** Reorder candidates only. Keep all displaced links in their original
 * order so ordinary observation can fill gaps after filtering. */
export function prioritizeHelp<T>(ranked:T[],caption:(item:T)=>string|undefined,
 eligible:(item:T,label:string)=>boolean,business:readonly {label:string}[]=[]){
 if(ranked.length<=controlLimit)return ranked
 const seen=new Set<number>(),replaceable:number[]=[],promoted:number[]=[]
 for(const [index,item] of ranked.entries()){
  const text=caption(item)
  if(!text)continue
  const topic=topics.findIndex(pattern=>pattern.test(text))
  if(topic>=0&&!seen.has(topic)&&eligible(item,text)){
   seen.add(topic)
   if(index>=controlLimit)promoted.push(index)
  }else if(index<controlLimit&&!business.some(b=>text===b.label||text.startsWith(b.label+' '))){
   replaceable.push(index)
  }
  if(seen.size===topics.length)break
 }
 if(!promoted.length)return ranked
 // Extra candidates can fill vacancies left by hidden or rejected controls.
 const dropped=replaceable.slice(-promoted.length)
 const skip=new Set([...promoted,...dropped])
 return [...ranked.slice(0,controlLimit).filter((_,index)=>!skip.has(index)),
  ...promoted.map(index=>ranked[index]),...dropped.map(index=>ranked[index]),
  ...ranked.slice(controlLimit).filter((_,index)=>!skip.has(index+controlLimit))]
}
