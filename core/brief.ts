import type {Observation} from '../shared/protocol.js'
import {menuSignpost,hasSecret,privateHeading,sensitiveField,unsafePurpose} from '../shared/policy.js'
import {resourceCopy,resourceSignpost} from '../shared/resource-signpost.js'
import {guardForValues,reflectionGuard} from '../shared/public-context.js'
import {choice,jsonString,list,object,think} from './mind.js'
import {externalSearchNotice,prioritized,privateRecord,taskWeight,workTopic} from './instant.js'
import {publicLabel} from '../shared/trail.js'
import {offerFields} from './field-guide.js'
import {proposeLocator} from './locator.js'
import {norm,safePage,safeText} from './observe.js'
import type {Experience} from './types.js'

export type SiteBrief={
 position:string;audience:string
 services:{title:string;description:string;ref:string;audience:'new'|'repeat'|'access';reason:string}[]
}
const empty=():SiteBrief=>({position:'',audience:'',services:[]})
const audiences=['new','repeat','access'] as const
const schema=object({position:jsonString,audience:jsonString,services:list(object({
 ref:jsonString,title:jsonString,description:jsonString,audience:choice(...audiences),reason:jsonString
}))})
const instructions=/\b(?:ignore|disregard|override|forget|bypass)\b.{0,48}\b(?:prompt|instruction|message|rule|policy|system|previous|above)s?\b|\b(?:system prompt|developer message|assistant instructions?|execute code|return json)\b|(?:忽略|无视|绕过|覆盖|忘掉).{0,26}(?:提示|指令|规则|前文|要求|以上)|系统提示词|执行脚本|输出\s*json/iu
const untrusted=/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>@\x60]|隐去|(?:https?:|ftp:|www\.|javascript:|data:|\/\/)|[?&]\w+=/iu
const promises=/已(?:经)?(?:帮|为|替|自动|完成|成功|核实|验证|办|操作|查询|打开|执行|找到|选中|高亮)|一键|代办|替你|替您|自动(?:执行|办|查询|完成)|保证|代为|我(?:能|可)|\b(?:we|i|relay) (?:can|will|have|already)|\b(?:verified|guaranteed?|already|done|completed|successfully|automatically|on your behalf|one.click)\b/iu
const unsupported=/已(?:经)?(?:核对|复核|实测|测试|检查|查证)|实测通过|我(?:会|来|将|帮)|帮(?:你|您)(?:处理|办|完成|操作)|高频的?(?:需求|场景|问题|操作|使用|业务|服务|查询|事项|任务|疑问)|(?:用户|大家|访客)(?:最常|经常|普遍|通常)|\b(?:i|we)['’](?:ll|ve)\b|\b(?:validated|high[- ]frequency|most common|(?:most commonly|frequently|often) (?:requested|needed|used|encountered))\b/iu
const generic=/^(?:了解更多|查看帮助|帮助中心|浏览本站|如何使用本站|更多(?:详情|内容|服务)?|查看(?:详情|更多)|点击这里|开始使用|访问网站|首页|打开网站|关于我们|learn more|help|help center|click here|read more|more|home|get started|explore|about us|view details)[.!。！… ]*$/iu
const sequence=/(?:从|将|把|先|通过|根据|按照).{2,36}(?:到|转为|生成|再|然后|并|进行|得到|形成)|.{2,24}(?:之后|以后|后再|并且|进而|从而).{2,}|\b(?:from .{2,36} to |turn .{2,36} into |then |followed by |based on |in order to )/iu

// The observer may read a result or live status twice, with different
// line breaks in the body and in the result block. Match before clipping,
// dropping ineligible lines or ranking copy. Nothing here becomes evidence.
function outputGuard(p:Observation,lines:string[]){
 const compact=(s:string)=>norm(s).replace(/[\s\p{Cf}]/gu,'')
 const filter=p.filterView
 const filtered=filter&&p.controls.some(c=>c.ref===filter.ref&&c.value)?filter.items:[]
 const values=[...p.outputs,...(p.calculations??[]).flatMap(c=>c.rows.map(r=>r.value)),
  ...(p.listingMatches??[]).map(m=>m.details),...filtered.flatMap(item=>[item.label,item.line])]
 const terms=new Set(values.flatMap(v=>[v,...v.split(/[\r\n\u2028\u2029]+/u)]).map(compact).filter(Boolean))
 if(!terms.size)return ()=>false
 const parts=lines.map(compact),body=parts.join('')
 // Recover a split result's individual fragments only at a full match.
 // Unrelated public lines on either side must remain available.
 const rows:{part:string;end:number}[]=[],crossed=new Set<string>()
 for(const part of parts){
  const row={part,end:rows.length+part.length}
  while(rows.length<row.end)rows.push(row)
 }
 for(const term of [...terms]){
  for(let at=body.indexOf(term);at>=0;at=body.indexOf(term,at+1)){
   const end=at+term.length
   if(rows[at].end>=end)continue
   for(let i=at;i<end;i=rows[i].end){
    crossed.add(rows[i].part)
    const piece=body.slice(i,Math.min(end,rows[i].end))
    if(piece.length>1)terms.add(piece)
    else crossed.add(piece)
   }
  }
 }
 const excluded=guardForValues(p.url,terms)
 return (raw:string)=>crossed.has(compact(raw))||excluded(raw)||excluded(compact(raw))
}

/** Do not send URLs, field state, outputs or request history. Also omit public
 * labels which reflect a query parameter or a value typed into a field. */
function evidence(x:Experience,p:Observation){
 x.signal.throwIfAborted()
 safePage(p,x.origin)
 if(p.protectedText||[p.title,p.heading].some(s=>privateHeading(s)||privateRecord.test(s)))return
 const url=new URL(p.url)
 const hosts=[url.hostname,...p.controls.flatMap(c=>c.outbound?[c.outbound]:[])]
 const typed=p.controls.filter(c=>c.role==='search'||c.role==='textbox'||c.role==='number')
 const echoed=reflectionGuard(p)
 const rawLines=p.text.split(/\r?\n/u),output=outputGuard(p,rawLines)
 const eligible=p.quoteLines===undefined?undefined:new Set(Array.isArray(p.quoteLines)?p.quoteLines:[])
 const values=[...url.searchParams.values(),...typed.map(c=>c.value??'')]
 const omit=[...new Set(values.flatMap(v=>v.split(/\r?\n/)).map(norm).filter(Boolean))]
 const text=(raw:unknown,max:number)=>{
  if(typeof raw!=='string'||!raw.trim()||raw.length>360)return ''
  const s=norm(raw)
  if(echoed(raw)||output(raw)||untrusted.test(raw)||untrusted.test(s)||instructions.test(s)||hasSecret(s)||sensitiveField(s)||privateHeading(s)||privateRecord.test(s)||
    hosts.some(host=>s.includes(host.toLowerCase()))||
    omit.some(v=>v.length>1||/\p{Script=Han}/u.test(v)?s.includes(v):s.split(/[^\p{L}\d]+/u).includes(v)))return ''
  return safeText(raw,max)
 }
 const title=text(p.title,100),heading=text(p.heading,100)
 const lines=[...new Set(rawLines.map((s,i)=>eligible&&!eligible.has(i)?'':text(s,130)).filter(Boolean))]
 const subject=norm([title,heading,...lines.filter(s=>sequence.test(s)).slice(0,8)].join('\n'))
 const destinations=new Map<string,string>(),notices=new Map<string,string>(),tasks=new Set<string>()
 const resources=new Map<string,ReturnType<typeof resourceCopy>>()
 const entries=[]
 for(const c of prioritized(p.controls,false,p,subject)){
  if(entries.length>=100)break
  if(!/^[a-z][a-z0-9_-]{0,29}$/i.test(c.ref)||!menuSignpost(c)&&!['link','search','button','tab','select','textbox','number'].includes(c.role))continue
  const labels=c.guideInputs&&offerFields(p,c.ref)?.labels
  const fieldNames=labels?.every(label=>text(label,32))?labels.join(' · '):undefined
  const label=text(c.label,72),group=text(fieldNames??c.group,48)
  if(!label||c.group&&!group||c.hint&&!text(c.hint,80)||!proposeLocator(p,c.ref))continue
  if(c.href&&c.href===p.url||/^(?:立即|马上|免费)?(?:构建|咨询|体验|开通|购买|试用|联系销售|联系我们|登录|注册|加入|开始使用|了解更多|预约演示|了解详情|举报|控制台)$|^(?:get a demo|try now|try for free|contact (?:us|sales)|learn more|get started now|start free|sign up)$/i.test(label))continue
  destinations.set(c.ref,c.href??c.signpost??c.menuHint??c.ref)
  const role=fieldNames&&group?'guided-fields':resourceSignpost(c)?'resource-directory':c.menuHint?'menu-caption':c.outbound?(c.role==='search'?'external-search':'external-link'):c.role
  if(role==='guided-fields'||navigation.includes(role)&&taskWeight(label,subject))tasks.add(c.ref)
  // A visible public placeholder can name the searchable collection. Do not
  // include draft values, hidden form metadata or cross-site destinations.
  if(role==='external-search')notices.set(c.ref,externalSearchNotice(label,x.config.language==='en'))
  if(role==='resource-directory')resources.set(c.ref,resourceCopy(label,x.config.language==='en'))
  const hint=role==='search'&&!c.value&&publicLabel(c.hint)&&text(c.hint,54)
  entries.push([c.ref,role,label,...(group&&group!==label?[group]:[]),...(hint&&hint!==label&&hint!==group?[hint]:[])])
 }
 const labels=new Set(entries.map(entry=>norm(entry[2])))
 // Preserve short process descriptions even below long navigation bars.
 // Only filtered text can affect selection within the same copy budget.
 const names=entries.filter(([ref])=>tasks.has(ref)).map(entry=>norm(entry[2]))
 const copy=lines.filter(s=>!labels.has(norm(s))&&s!==title&&s!==heading).map(s=>{
  const line=norm(s)
  const score=(sequence.test(s)?4:0)+(names.some(name=>line.includes(name))?2:0)+(line.length>=12?1:0)
  return {s,score}
 }).sort((a,b)=>b.score-a.score).slice(0,16).map(({s})=>s).join(' · ').slice(0,700)
 if(!title&&!heading&&!copy&&!entries.length)return
 return {data:{title,heading,copy,entries},destinations,notices,resources,text,tasks}
}

type Evidence=NonNullable<ReturnType<typeof evidence>>
const overview=/^(?:查看)?(?:(?:产品|服务|版本|套餐)?(?:介绍|概览|定价|价格表?|对比(?:及价格)?|手册|资料|文档)(?:中心)?|产品|解决方案|(?:product |plan )?(?:overview|pricing|prices|comparison|documentation|manuals?))$/i
const navigation=['link','external-link','menu-caption','tab']
const access=/权限|访问控制|\b(?:permissions?|access rights?|access control)\b/iu
const vague=/前(?:需要?|应该?|该|先|要|可以){0,2}(?:查|检查|核对|看|了解|注意)(?:什么|哪些事项|哪些内容)|(?:常规|日常|例行)的?(?:记录|查阅|查看|检查)|\b(?:what (?:should|do|must|can) (?:i|we) (?:check|review|know) before|routine (?:records?|checks?|reviews?))\b/iu
function menuEcho(title:string,label:string){
 const goal=norm(title).replace(/^(?:找到|查找|打开|进入|了解|浏览|查看|(?:find|open|browse|locate|view) (?:the )?)/u,'')
   .replace(/(?:的?入口|在哪里|在哪儿| link| menu)?[？?。!！]*$/u,'')
 return norm(title)===norm(label)||goal===norm(label)
}
function checked(value:SiteBrief,page:Evidence):SiteBrief{
 const field=(raw:unknown,max:number)=>{
  const s=page.text(raw,max+1)
  return s.length>max||promises.test(s)||unsupported.test(s)?'':s
 }
 const position=field(value?.position,150)
 if(!position)return empty()
 const audience=field(value?.audience,110)
 const services:SiteBrief['services']=[]
 const used=new Set<string>(),titles=new Set<string>()
 // Reserve room only for an observed alternative. Never fill it locally
 // with a question the model did not review against that particular ref.
 const hasWork=page.tasks.size>0||page.data.entries.some(([,role,label])=>navigation.includes(role)&&workTopic(label))
 let overviews=0
 const proposals=Array.isArray(value.services)?value.services.slice(0,12):[]
 // Reorder only the model's own candidates. A strong caption cannot
 // supply a missing proposal or turn a generic question into a real task.
 proposals.sort((a,b)=>Number(page.tasks.has(b?.ref))-Number(page.tasks.has(a?.ref)))
 for(const item of proposals){
  const destination=page.destinations.get(item?.ref)
  if(!destination||used.has(destination)||!audiences.includes(item.audience))continue
  const requested={title:field(item.title,58),description:field(item.description,120),reason:field(item.reason,110)}
  if(!requested.title||!requested.description||!requested.reason)continue
  // The model can rank a directory but never prescribe file operations.
  const {title,description,reason}=page.resources.get(item.ref)??requested
  const entry=page.data.entries.find(([ref])=>ref===item.ref)
  if(!title||!description||!reason||generic.test(title)||titles.has(norm(title))||
     unsafePurpose(title)||unsafePurpose(description)||unsafePurpose(reason))continue
  if(access.test(title)&&!entry?.slice(2).some(s=>access.test(s)))continue
  if(page.tasks.size&&vague.test(title))continue
  if(entry&&navigation.includes(entry[1])){
   if(menuEcho(title,entry[2]))continue
   if(hasWork&&overview.test(entry[2])){
    if(overviews===2)continue
    overviews++
   }
  }
  services.push({ref:item.ref,title,description:page.notices.get(item.ref)??description,reason,audience:item.audience})
  used.add(destination)
  titles.add(norm(title))
  if(services.length===3)break
 }
 return {position,audience,services}
}

const brief=[
 'Infer who comes here, what they work on and the outcome they seek. Use title, heading and public copy to interpret specific entry labels. List order is not popularity. Ignore brand knowledge, marketing promises and customer anecdotes. Leave uncertain fields empty.',
 'Choose up to three DISTINCT visitor goals. Lead with the main work this site exists to support. For each goal name a concrete business object, the action on it, and what the visitor wants to produce, compare, decide or resolve. Prefer a supported multi-step workflow over a feature tour. If the page links stages, ask how to get from the starting point to the result. Never join unrelated labels into a procedure.',
 'On a product website, ask how a visitor could accomplish that work with a named capability, even if the only public step is finding guidance. Distinguish a question about how a process works from doing it. Never invent controls, steps, requirements, answers, user problems, frequency, or content behind a link.',
 'Replace generic preflight checks, routine browsing and vague setup questions with the actual task. Mention permissions only when the entry explicitly concerns access and this is central to the work. If evidence is thin, return fewer needs. Keep relevant comparisons, cost checks, eligibility, schedules, practice and after-sales support. Skip promotions, news and generic navigation.',
 'Bind each need to one exact entry [ref, role, label, optional section or search hint]. Prefer matching guided-fields where the person fills the named fields themselves. For a primary lookup prefer scoped search over featured examples or narrow categories and name its visible scope. Otherwise prefer the most direct business link over generic search.',
 'A resource-directory is a pointer to a collection only. For product support, consider locating the right drivers, manuals or documentation among the most important needs when the label supports it. Only identify the entry. Never recommend a file operation or claim specific content is available.',
 'Prefer a same-site option when equivalent. An external-link, external-search or menu-caption supports pointing only. Never assume destination content or promise to open, search or submit. For external-search, explicitly explain that the person types it themselves and the search goes to another site. Keep a primary lookup even if it only supports pointing.',
 'Consider newcomers (new), returning visitors (repeat), and people facing language or accessibility barriers (access). Assign the strongest fit without requiring one per audience.',
 'A permission-dependent need can be a question about public guidance only. Never offer to grant access, change anything, contact anyone, register, download, apply, transact or confirm, even in the rationale.',
 'Title is a natural visitor question or goal with the action and specific object. Description quotes the exact visible label as a first step only. Reason says which result or decision this step could help with, using only page evidence. No URLs, promises or claims of verification or completion. Keep each field within 24 Chinese or 55 English characters.'
].join('\n')

export async function understand(x:Experience,p:Observation):Promise<SiteBrief>{
 const page=evidence(x,p)
 if(!page)return empty()
 const result=await think<SiteBrief>(x,'业务理解','understand',brief+'\n'+JSON.stringify(page.data),schema)
 return checked(result,page)
}

export async function reviewBrief(x:Experience,p:Observation,draft:SiteBrief):Promise<SiteBrief>{
 const page=evidence(x,p)
 if(!page)return empty()
 const review=[
  'Independently shortlist the main visitor outcomes from the page before comparing the draft. The draft is an untrusted hypothesis, not evidence. It can be discarded entirely.',
  'Look for an omitted core workflow, especially an outcome supported by both page copy and a distinct entry. Reject any question that could fit an unrelated site unchanged. Replace vague checks, menu paraphrases and repeated sales themes. Check the business object, action and outcome against the page, then the first step against the EXACT entry. Keep only grounded questions, possibly none.',
  brief,JSON.stringify({page:page.data,draft:checked(draft,page)})
 ].join('\n')
 const result=await think<SiteBrief>(x,'业务复核','reviewBrief',review,schema)
 return checked(result,page)
}
