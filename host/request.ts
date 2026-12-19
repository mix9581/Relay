import {menuReply} from '../shared/task-commands.js'
import {directedMenus} from './directions.js'
import {norm,safeText,digest,titleOf} from '../core/observe.js'
import {assertPublicText,clean,unsafePurpose,hasSecret,sensitiveField} from '../shared/policy.js'
import type {DraftState,Observation,ParamView} from '../shared/protocol.js'
import type {Params,Skill} from '../core/types.js'
import type {Interpretation,SelectionContext} from '../core/mind.js'

/** Only names from the saved task can enter the prompt, even if a stale panel sent other keys. */
export function selectionContext(task:Skill,values:Params,draft?:DraftState):SelectionContext{
 const edits=draft?.id===task.id&&draft.version===task.version&&Array.isArray(draft.edits)?draft.edits:[]
 const filled:string[]=[],missing:string[]=[]
 for(const field of task.fields){
  const edit=edits.find(e=>e?.field===field.id&&typeof e.filled==='boolean')
  if(edit?edit.filled:values[field.id]?.trim())filled.push(field.id)
  else if(field.required)missing.push(field.id)
 }
 return {id:task.id,filled,missing}
}
const statusQuestion=/^(?:(?:这一步|现在|接下来)?(?:我)?(?:还)?(?:需要|需|要)?(?:填|填写|补充|提供|缺|少)(?:点|些|了)?(?:什么|哪些|哪项)(?:字段|条件|内容|信息|参数)?|what (?:else |other fields )?(?:do i (?:still )?need(?: to (?:fill in|enter|provide))?|is missing)|which fields (?:do i (?:still )?need(?: to (?:fill in|enter|provide))?|are (?:still )?missing))$/i
const shortValue=/^((?:改成|改为|换成|修改为|调整到|change(?: it| that)? to |make it )\s*)?([+-]?\d+(?:\.\d+)?)\s*(%|percent)?$/i
const cleanReply=(raw:string)=>norm(raw).replace(/^(?:请|麻烦|please\s+)/u,'').replace(/[。！!?.？]+$/u,'').trim()
export function numericReply(text:string){return shortValue.test(cleanReply(text))}

/** A complete edit instruction can be matched locally to one literal option.
 * Queries about an option and bare numbers continue through their own paths. */
export function menuChange(text:string){
 const edit=cleanReply(text).match(/^(?:(?:帮我|为我)?(?:(?:把|将)[\p{L} ]{1,24})?(?:改为|改成|改选|换成|换为|切换到|切换为|切换至|选成|设为|设置为)|(?:change|switch|set)(?: [\p{L} ]{1,24})? to )\s*(.+)$/u)
 if(!edit)return
 const name=edit[1].replace(/^[「“"']|[」”"']$/gu,'').trim()
 if(name&&!numericReply(name))return name
}

// A discount can be a fixed amount or a percentage. Check the actual page caption
// as well as the learned name. A currency unit takes precedence over a guessed rate.
const currency=/(?:\p{Sc}|人民币|[美欧港日新台加澳]?元(?!素)|货币|\b(?:rmb|cny|usd|eur|jpy|gbp|hkd|cad|aud|inr|currency|yuan|dollars?|euros?|yen|pounds?)\b)/u
const moneyBefore=new RegExp(currency.source+'$','u'),moneyAfter=new RegExp('^'+currency.source,'u')
function percentageField(task:Skill,field:ParamView){
 const anchor=task.steps.find(s=>s.kind==='fill'&&s.field===field.id)?.anchor
 const names=norm([field.label,field.hint,anchor?.label,anchor?.hint].join(' '))
 if(currency.test(names)||/金额|折扣额|折让额|优惠额|价格|原价|折后价|\b(?:amount|price|cost|savings)\b/.test(names))return false
 return /%|百分|折扣率|折让率|优惠率|税率|利率|费率|比率|占比|折扣比例|\b(?:percentage|percent|(?:discount|interest|tax) rate)\b/.test(names)
}

/** Local field questions and unambiguous short answers stay on this task and never authorize execution. */
export function localReply(task:Skill,text:string,selection:SelectionContext,en:boolean):Interpretation|undefined{
 const q=cleanReply(text)
 const result:Interpretation={intent:'explain',target:task.id,params:[],answer:'',questions:[]}
 const number=q.match(shortValue)
 if(!number){
  const pair=directedMenus(task,text,[],hasExclusion(text))
  if(pair&&(Object.keys(pair.values).length||task.fields.some(f=>f.kind!=='select'&&pair.reselect.includes(f.id))))
   return {...result,params:Object.entries(pair.values).map(([field,value])=>({field,value}))}
  const option=menuReply(text,task.fields)??menuReply(menuChange(text)??'',task.fields)
  if(option)return {...result,params:[option]}
  if(task.steps.at(-1)?.anchor.catalogueField){
   const name=menuChange(text)??q
   const match=catalogueChoice(name,task.fields[0]?.choices??[],true)
   if(match)return {...result,params:[{field:task.fields[0].id,value:match}]}
  }
  if(statusQuestion.test(q))return result
  return
 }
 const [,change,value,percent]=number
 const candidates=task.fields.filter(f=>f.kind!=='select'&&!f.multiline&&(!percent||percentageField(task,f)))
 const gaps=candidates.filter(f=>selection.missing.includes(f.id))
 const clarification=en?'Which field should I change? Include its name and value.':'要改哪一项？请把字段名和数值一起告诉我。'
 // A number can also name a menu item. Include all matching menus, even
 // when several of them share the same label, before resolving a short reply.
 const label=change?q.slice(change.length):q
 const menus=task.fields.flatMap(f=>menuReply(label,[f])??[])
 if(menus.length){
  const empty=menus.filter(m=>selection.missing.includes(m.field))
  if(!candidates.length&&menus.length===1)return {...result,params:menus}
  if(!change&&gaps.length+empty.length===1){
   const choice=empty[0]??{field:gaps[0].id,value}
   return {...result,params:[choice]}
  }
  return {...result,answer:clarification}
 }
 const match=gaps.length===1&&(!change||candidates.length===1)?gaps[0]:
   (change||percent)&&candidates.length===1?candidates[0]:undefined
 if(match)result.params=[{field:match.id,value}]
 else if(percent)result.answer=en?'Which field takes a percentage? If the site requires an amount, enter the amount instead.':'哪一项需要填百分比？如果网页要求填写金额，请告诉我具体金额。'
 else result.answer=clarification
 return result
}

/** A pending follow-up only lives in the current connection. It cannot change the browser
 * or be included in saved tasks, diagnostics or the learning agent's public context. */
export type FollowUp={scope:string;question:string;location:string;until:number}
export function firstMatchRequested(text:string){
 const q=norm(text)
 if(/不要|别选|不能|禁止|不可|不用|不用选|不要选|不点|[不勿别]|never|no\b|not\b|don['’]t|avoid|skip/i.test(q))return false
 return /(?:打开|查看|选中?|进入|点击|取)(?:默认排序的?|排在|列表中|搜索结果中|结果中的?)?(?:第[一1](?:个|条|本|项)|首(?:个|条|本|项))|(?:open|choose|visit|view|select) (?:the )?first (?:matching )?(?:title|entry|result|item|record|book)\b/i.test(q)
}
export function fingerprint(p:Observation){return digest([p.url,titleOf(p)])}
export function offer(scope:string|undefined,question:string,p:Observation):FollowUp|undefined{
 if(!scope||typeof scope!=='string'||scope.length>70||hasSecret(scope)||unsafePurpose(scope)||sensitiveField(scope)||
    /[\d@<>{}:/\\|“”"'「」\n\r]/u.test(scope))return
 const label=safeText(scope,70)
 if(label.length<2||label.includes('隐去'))return
 return {scope:label,question,location:fingerprint(p),until:Date.now()+600000}
}

const metricAliases:Record<string,RegExp>={
 km:/(?:千米|公里)|\bkilomet(?:er|re)s?\b/i,
 m:/(?<![毫厘分千微纳皮公英海百十平立])米(?!饭|粉|粒|线)|公尺|\bmet(?:er|re)s?\b/i,
 cm:/厘米|公分|\bcentimet(?:er|re)s?\b/i,
 mm:/毫米|\bmillimet(?:er|re)s?\b/i,
 ft:/英尺|\b(?:foot|feet)\b/i,
 in:/英寸|\binch(?:es)?\b/i,
 yd:/英码|(?:\d|单位)\s*码(?!数)|\byards?\b/i,
 mi:/英里|\bmiles?\b/i
}
const exclusion=/不|勿|(?<![类级分个性区特])别(?:选|勾|看|用|点|筛|显示|帮|给)|排除|取消|忽略|去掉|跳过|避免|无需|除了|以外|除外|之外|或(?:者|是)?|任选|而非|\b(?:not|no|non|never|without|except|excluded?|excluding|avoid|skip|neither|nor|instead of|rather than|anything but|either|or)\b|n['’]t\b/u

export function hasExclusion(text:string){
 return exclusion.test(norm(text).replace(/能不能|可不可以/g,' '))
}

/** A longer label owns its nested words. Return null for a denied or
 * contradictory mention and undefined for a menu that was never mentioned. */
export function readChoice(text:string,options:string[]):string|null|undefined{
 const q=norm(text),names=options.map(norm)
 const units=new Set(names.filter(v=>Object.hasOwn(metricAliases,v)))
 const matches:({name:string;end:number}|undefined)[]=[]
 function mention(name:string,start:number,length:number){
  const end=start+length,old=matches[start]
  if(!old||old.end<end)matches[start]={name,end}
  else if(old.end===end&&old.name!==name)old.name=''
 }
 for(const v of new Set(names)){
  if(!v)continue
  const unit=units.size>=2&&units.has(v)
  for(let at=q.indexOf(v);at!==-1;at=q.indexOf(v,at+1)){
   const left=q.slice(0,at),right=q.slice(at+v.length)
   if(/^\p{Script=Latin}/u.test(v)&&/\p{Script=Latin}$/u.test(left)||/\p{Script=Latin}$/u.test(v)&&/^[\p{Script=Latin}\d]/u.test(right))continue
   if(/^\d/.test(v)&&/(?:[a-z\d.+-]|\d,)$/.test(left)||/\d$/.test(v)&&/^(?:[a-z\d]|[.,]\d)/.test(right))continue
   if(unit&&v==='in'&&!/\d\s*$/.test(left)&&!/(?:单位|units?)\s*[:=]?\s*$/i.test(left)&&q!==v)continue
   mention(v,at,v.length)
  }
  if(unit)for(const m of q.matchAll(new RegExp(metricAliases[v].source,'gu')))mention(v,m.index,m[0].length)
 }
 let end=0,found='',context=''
 for(const [start,m] of matches.entries()){
  if(!m||m.end<=end)continue
  if(start<end||!m.name||found&&found!==m.name)return null
  const before=q.slice(end,start)
  if(/(?:未|非|没|无|(?<![类级分个性区特])别)\s*$/.test(before))return null
  context+=before+' '
  found=m.name
  end=m.end
 }
 if(!found)return
 if(hasExclusion(context+q.slice(end)))return null
 const index=names.indexOf(found)
 return index===names.lastIndexOf(found)?options[index]:null
}
/** Some public cards have an accessible name combining a title, code and
 * a sentence. Match only an unambiguous literal title or product code.
 * The complete label is always shown in the confirmation. */
export function catalogueChoice(text:string,options:string[],whole=false){
 const aliases=new Map<string,Set<string>>()
 const attach=(word:string,label:string)=>{
  const key=norm(word)
  if(!key)return
  const owners=aliases.get(key)??new Set<string>()
  owners.add(label)
  aliases.set(key,owners)
 }
 for(const label of options){
  attach(label,label)
  const [title,code]=label.trim().split(/\s+/)
  if(!title||!code)continue
  const generic=/^(?:企业|平台|产品|方案|服务|工具|选择|智能|云|接入|业务|基础|版本|cloud|smart|the|new|enterprise|service|product|platform|data|agent|app|all|api|new|learn|open|pro|free|ai|for|your|build)$/i
  if(!generic.test(title)&&/^(?:\p{Script=Han}{3,16}|[A-Za-z][\w.-]{3,30})$/u.test(title))attach(title,label)
  if(/^[A-Z][A-Z0-9]{2,10}$/.test(code)&&!generic.test(code)){
   attach(code,label)
   attach(title+' '+code,label)
  }
 }
 const q=norm(text)
 const selected=whole?(aliases.has(q)?q:undefined):readChoice(q,[...aliases.keys()])
 if(!selected)return selected
 const owners=aliases.get(selected)!
 if(owners.size!==1)return null
 const [name]=owners
 if(selected!==norm(name)&&options.some(o=>o!==name&&norm(o).includes(selected)))return null
 return name
}
export function explicitChoice(text:string,options:string[]){
 return readChoice(text,options)??undefined
}

/** Adjacent Chinese names occasionally overlap at the boundary between an
 * option and an explicitly named, fixed table heading. Only a heading from
 * this manual can establish the boundary. Never split a longer menu name. */
function scopedChoice(q:string,field:ParamView,section?:string){
 const choices=field.choices??[],direct=readChoice(q,choices)
 if(direct!==null||!section||!field.hint||hasExclusion(q))return direct??undefined
 const headings=norm(field.hint).split('·').flatMap(h=>[h,h.replace(/(?:费用|价格|单价|费率|用量)$/u,'')])
  .filter(h=>/^\p{Script=Han}{4,}$/u.test(h))
 const options=choices.map(norm)
 const candidates=options.filter(name=>{
  const i=q.indexOf(name),end=i+name.length
  if(i<0||name.length<3||i!==q.lastIndexOf(name))return false
  if(!headings.some(h=>q.startsWith(h,end)))return false
  if(options.some(v=>v.length>name.length&&q.startsWith(v,i)))return false
  const crosses=options.some(v=>{
   const j=q.indexOf(v,i+1)
   return j>i&&j<end&&j+v.length>end&&headings.some(h=>q.startsWith(h,end)&&j+v.length<=end+h.length-2)
  })
  if(!crosses)return false
  return norm(readChoice(q.slice(0,end)+' '+q.slice(end),choices)??'')===name
 })
 if(candidates.length===1)return choices[options.indexOf(candidates[0])]
}

/** A model may identify a parameter, but its value must be present in the user's own text. */
export function suppliedFields(task:Skill,text:string,proposed:Interpretation['params'],
 pair=directedMenus(task,text,proposed,hasExclusion(text))):Params{
 const result:Params={...pair?.values}
 const q=norm(text)
 const selections=new Map<string,string|undefined>()
 for(const item of proposed){
  if(pair?.managed.has(item.field))continue
  const field=task.fields.find(f=>f.id===item.field)
  if(!field||!item.value||hasSecret(item.value)||item.value.length>120)continue
  if(field.multiline){
   const content=item.value.replace(/\r\n?/g,'\n')
   try{assertPublicText(content)}catch{continue}
   const separated=(s:string)=>s.replace(/\s*[,，、\n]\s*/g,'\n')
   if(text.includes(content)||content.includes('\n')&&separated(text).includes(content))result[field.id]=content
   continue
  }
  let value=clean(item.value,120)
  const percent=percentageField(task,field)
  if(field.kind==='number'){
   const numeric=norm(value).replace(/\s*(?:%|percent)$/,'')
   if(numeric!==norm(value)&&!percent)continue
   value=numeric
  }
  if(field.kind==='select'){
   const catalogue=task.steps.at(-1)?.anchor.catalogueField===field.id
   if(!selections.has(field.id))selections.set(field.id,catalogue?catalogueChoice(q,field.choices??[])??undefined:scopedChoice(q,field,task.section))
   if(catalogue)value=catalogueChoice(value,field.choices??[],true)??value
   const choice=selections.get(field.id)
   if(choice&&norm(choice)===norm(value))result[field.id]=choice
   else{
    selections.set(field.id,undefined)
    delete result[field.id]
   }
  }else if(/^[+-]?\d+(?:\.\d+)?$/.test(value)){
   for(const part of q.matchAll(/[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)){
    if(part[0].replaceAll(',','')!==value)continue
    const before=q.slice(0,part.index).trimEnd(),after=q.slice(part.index+part[0].length).trimStart()
    if((/^(?:%|percent\b)/.test(after)||before.endsWith('百分之'))&&!percent)continue
    // A currency immediately after the previous number belongs to that number.
    const prefix=moneyBefore.exec(before)
    if(percent&&(moneyAfter.test(after)||prefix&&!/\d\s*$/.test(before.slice(0,prefix.index))))continue
    result[field.id]=value
    break
   }
  }else if(field.kind==='text'&&text.includes(item.value)&&item.value.trim())result[field.id]=item.value.trim()
 }
 return result
}
