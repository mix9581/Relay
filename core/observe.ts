import {catalogueTarget} from './public-catalogue.js'
import {readOnly,siteRoot} from './public-path.js'
import {createHash} from 'node:crypto'
import type {BrowserRequest,BrowserStep,Control,Observation,ParamView} from '../shared/protocol.js'
import {deniedNotice,verificationNotice} from '../shared/protocol.js'
import {guidedOnly,assertPublicText,assertPublicValue,clean,hasSecret,harmful,permitURL,privateRoute,sensitiveField,titleMatches,viewPath,presentationLanding} from '../shared/policy.js'
import {Stop,type Anchor,type Experience,type Params,type Skill,type Step} from './types.js'
import {publicReferral,validReferralKey} from '../extension/public-referral.js'

export {readOnly,siteRoot} from './public-path.js'

export function referralKey(raw:string,origin:string){
 return publicReferral(raw,origin)?digest(['public-referral',raw]):undefined
}
export function digest(data:unknown):string{return createHash('sha256').update(JSON.stringify(data)).digest('hex')}
export const norm=(s?:string)=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
export function titleOf(o:Observation){return clean(o.heading||o.title||new URL(o.url).hostname,72)}
export const delay=(ms:number,s?:AbortSignal)=>new Promise<void>((resolve,reject)=>{
  s?.throwIfAborted()
  const done=()=>{s?.removeEventListener('abort',abort);resolve()}
  const handle=setTimeout(done,ms)
  function abort(){clearTimeout(handle);reject(new Stop('已停止。','cancel'))}
  s?.addEventListener('abort',abort,{once:true})
})
export function safeText(text:string,n=96){
  return clean(text,n).replace(/https?:\/\/\S+/gi,'').replace(/(?:signed in as|welcome back|my account|邮箱|你好[,，]|欢迎您|我的账号|用户名).*/gi,'').trim()
}
export function startURL(raw:string){
 const u=new URL(raw)
 permitURL(u.href,u.origin)
 return u.origin+viewPath(u.href)
}
export function landingStamp(entry:string,actual:string){
 return presentationLanding(entry,actual)?digest(['presentation',entry,actual]):undefined
}
export function safePage(p:Observation,origin:string){
 if(p.denied)throw new Stop(deniedNotice,'verification')
 if(p.verification)throw new Stop(verificationNotice,'verification')
 if(siteRoot(p.url)!==origin||privateRoute(p.url)||p.sensitive)
   throw new Stop('此页包含敏感信息或已离开当前网站。请返回公开页面。','policy')
}
export function makeAnchor(c:Control,page:Observation,pointerOnly=false,allowReferral=false):Anchor{
 const label=clean(c.label,120), group=safeText(c.group??'',70),hint=safeText(c.hint??'',80)
 const path=c.href?viewPath(new URL(c.href,page.url).href):undefined
 const referral=allowReferral&&c.role==='link'&&c.href&&!c.unstableURL&&!pointerOnly?referralKey(c.href,siteRoot(page.url)):undefined
 const base:Anchor={role:c.role,label,...(referral?{referral}:{}),...(c.grid?{grid:true}:{}),...(c.embedded?{embedded:c.embedded}:{}),...(c.sectionText?{sectionText:true}:{}),...(c.expandable?{expandable:true}:{}),...(c.multiline?{multiline:true}:{}),...(c.autoText?{autoText:true}:{}),...(c.inPlace?{inPlace:true}:{}),...(c.searchPath?{searchKey:digest(c.searchPath).slice(0,16)}:{}),...(group?{group}:{}),...(hint?{hint}:{}),...(path?{path}:{})}
 if(!readOnly(c,siteRoot(page.url))||resolveAnchor(page,base,undefined,pointerOnly)?.ref!==c.ref)throw new Stop('这个控件无法唯一定位。','stale')
 return base
}
function targetPath(c:Control,page:Observation,pointerOnly:boolean,referral?:string){
 try{
  if(referral!==undefined){
   if(pointerOnly||!c.href||c.unstableURL||c.role!=='link'||c.inPlace||referralKey(c.href,siteRoot(page.url))!==referral)return ''
   return new URL(c.href).pathname
  }
  if(pointerOnly&&c.href)return viewPath(new URL(c.href,page.url).href)
  if(!c.href||c.unstableURL)return ''
  const u=new URL(c.href,page.url),path=viewPath(u.href)
  return u.href===siteRoot(page.url)+path?path:''
 }catch{return ''}
}
/** A group with more than one matching form, missing choices or a changed
 * option is not interchangeable with its learned version. */
export function groupMembers(p:Observation,group:string){
 const items=p.controls.filter(c=>c.filterGroup&&c.role==='checkbox'&&c.group===group)
 if(items.length<2||items.length>32||new Set(items.map(c=>norm(c.label))).size!==items.length||
  items.some(c=>!c.scope||c.scope!==items[0].scope||!c.optionSlots?.length||c.filterSize!==items.length||
   !readOnly(c,siteRoot(p.url))||c.label.length>64||sensitiveField(c.label)))return []
 return items
}
export function filterIdentity(choices:string[]){return digest(choices.map(norm)).slice(0,16)}
export function resolveAnchor(p:Observation,a:Anchor,params?:Params,pointerOnly=false):Control|undefined{
 if(a.referral!==undefined&&(!validReferralKey(a.referral)||!a.path||a.role!=='link'||a.inPlace||
    pointerOnly||a.recordField||a.catalogueField||a.filterField||a.searchKey))return
 if(a.catalogueField)return catalogueTarget(p,a,params)
 if(a.filterField){
  if(a.role!=='checkbox'||!a.group||!a.searchKey||a.recordField)return
  const options=groupMembers(p,a.group)
  if(!options.length||filterIdentity(options.map(c=>c.label))!==a.searchKey)return
  if(!params)return options.find(c=>c.selected)??options[0]
  const desired=options.find(c=>c.label===params[a.filterField!])
  if(!desired)return
  if(options.some(c=>c!==desired&&c.selected))
   throw new Stop('「'+a.group+'」里已有其他筛选条件。请先检查并自行取消其他选项。','conflict')
  return desired
 }
 if(a.recordField){
  const value=norm(params?.[a.recordField])
  if(!value||a.role!=='link'||a.path||a.group||a.hint||a.searchKey||hasSecret(value)||sensitiveField(value))return
  const results=p.controls.filter(c=>{
   if(c.role!=='link'||!c.recordTitle)return false
   return titleMatches(c.recordTitle,value,!!a.firstMatch)
  })
  if(!results.length||results.length!==1&&!a.firstMatch)return
  const c=results[0]
  if(!c.href||!readOnly(c,siteRoot(p.url)))return
  const url=new URL(c.href)
  if(url.hash||url.search||url.pathname===new URL(p.url).pathname)return
  return c
 }
 const options=p.controls.filter(c=>c.role===a.role&&!!c.grid===!!a.grid&&c.embedded===a.embedded&&!!c.sectionText===!!a.sectionText&&(!a.expandable||c.expandable)&&!!c.multiline===!!a.multiline&&!!a.autoText===!!c.autoText&&!!c.inPlace===!!a.inPlace&&norm(clean(c.label,120))===norm(a.label)&&(!a.path||targetPath(c,p,pointerOnly,a.referral)===a.path)&&(!a.searchKey||!!c.searchPath&&digest(c.searchPath).slice(0,16)===a.searchKey))
 if(!options.length)return
 let hits=options
 if(a.group)hits=hits.filter(c=>norm(safeText(c.group||'',70))===norm(a.group))
 if(a.hint)hits=hits.filter(c=>norm(safeText(c.hint||'',80))===norm(a.hint))
 if(hits.length===1&&readOnly(hits[0],siteRoot(p.url))&&(pointerOnly||!guidedOnly(p,hits[0].ref)))return hits[0]
}
export const routeId=(url:string)=>digest(viewPath(url)).slice(0,24)
export function stepKey(a:Step){return [a.kind,a.anchor.role,norm(a.anchor.label),a.anchor.path||'',norm(a.anchor.group),norm(a.anchor.hint),a.anchor.searchKey||'',a.field??'',...(a.anchor.referral?['source',a.anchor.referral]:[]),...(a.helpQuery?['help-articles']:[]),...(a.sourceReferral?['at',a.sourceReferral]:[]),...(a.arrival?['arrival',a.arrival]:[]),...(a.anchor.grid?['grid']:[]),...(a.anchor.embedded?['embedded',a.anchor.embedded]:[]),...(a.anchor.sectionText?['section-text']:[]),...(a.anchor.multiline?['multiline']:[]),...(a.anchor.autoText?['live-text']:[]),...(a.anchor.inPlace?['in-place']:[]),...(a.anchor.expandable?['expandable']:[]),...(a.anchor.catalogueField?['catalogue',a.anchor.catalogueField]:[]),...(a.anchor.filterField?['filter',a.anchor.filterField]:[]),...(a.anchor.recordField?['record',a.anchor.recordField,!!a.anchor.firstMatch]:[])]}
/** Upper and lower copies of one form may differ in position but not in purpose. */
export function taskKey(entry:string,steps:Step[],outcome?:string):string{
 if(outcome)return digest(['outcome',taskKey(entry,steps),outcome])
 if(steps.at(-1)?.anchor.catalogueField)return digest(['catalogue',entry,steps.at(-1)?.anchor.searchKey])
 const lastRecord=steps.at(-1)?.anchor.recordField
 if(lastRecord)return digest(['detail',taskKey(entry,steps.slice(0,-1)),lastRecord,!!steps.at(-1)?.anchor.firstMatch])
 const rows=steps.map(s=>{
  const anchor={...s.anchor,group:s.anchor.group?.replace(/^(?:Upper|Lower|Left|Right) · /,'')}
  return stepKey({...s,anchor,field:undefined})
 })
 const last=steps.at(-1)
 const query=steps.at(-2)
 if(query?.anchor.role==='search'&&query.kind==='fill'&&query.anchor.searchKey&&
   steps.slice(0,-2).every(t=>t.anchor.role==='link')&&
   (last?.kind==='enter'||last?.kind==='click'&&last.anchor.role==='button'&&/^(?:go|search|find|查询|搜索|检索)$/i.test(last.anchor.label))){
   return digest([new URL(entry).origin,query.anchor.searchKey,norm(query.anchor.label)])
 }
 if(last&&steps.length===2&&steps[0].anchor.role==='search'&&steps[0].kind==='fill'&&
   (last.kind==='enter'||last.kind==='click'&&last.anchor.role==='button'&&/^(?:go|search|find|查询|搜索|检索)$/i.test(last.anchor.label)))
   return digest(['search',entry,rows[0]])
 // Independent inputs may be filled in either order. Preserve the action
 // boundary and the recorded execution order, normalize only for comparison.
 const groups:unknown[]=[]
 let fields:string[]=[]
 function flush(){if(fields.length){groups.push(fields.sort());fields=[]}}
 for(const [i,step] of steps.entries()){
  const row=JSON.stringify([step.page,rows[i]])
  if(step.kind==='fill'||step.kind==='select')fields.push(row)
  else{flush();groups.push(row)}
 }
 flush()
 return digest([entry,groups])
}
function choiceControl(c:Control){
 return c.role==='select'||c.role==='tab'||c.role==='option'||c.role==='radio'||c.role==='checkbox'||c.role==='button'&&c.expandable
}
// A new public menu can reuse the same label and position. Ignore transient
// refs, geometry and typed values when deciding whether discovery has looped.
function choiceState(p:Observation,c:Control){
 if(!choiceControl(c)||c.risky||guidedOnly(p,c.ref))return []
 return [c.group,c.selected,c.choices,c.role==='select'?c.choices?.indexOf(c.value??''):undefined]
}
export const stateKey=(p:Observation)=>digest([viewPath(p.url),titleOf(p),p.controls.map(c=>[c.role,c.label,c.disabled,...(c.embedded?[c.embedded]:[]),...choiceState(p,c)])]).slice(0,16)
export function fieldKind(c:Control):ParamView['kind']{
 return c.role==='select'?'select':c.role==='number'?'number':'text'
}
export function validateValue(raw:string,c:Control):string{
 if(c.multiline){
  if(c.role!=='textbox'||typeof raw!=='string')throw new Stop('无法确认多行文本字段。')
  const value=raw.replace(/\r\n?/g,'\n')
  assertPublicText(value)
  if(c.maxBytes&&new TextEncoder().encode(value).length>c.maxBytes)
   throw new Stop('本次只支持 '+c.maxBytes+' 字节以内的公开短文。请缩短后再试。','invalid')
  return value
 }
 assertPublicValue(raw,120)
 const text=raw.trim()
 if(!text||/^https?:\/\//i.test(text)||/[\u202a-\u202e\u2066-\u2069<>]/.test(text))throw new Stop('请使用正常的查询条件。')
 if(c.role==='number'){
  const n=Number(text)
  if(!Number.isFinite(n)||!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)||(c.min!=null&&n<c.min)||(c.max!=null&&n>c.max))
    throw new Stop('「'+safeText(c.label)+'」的数值超出页面允许范围。')
 }
 if(c.role==='select'){
  const options=c.choices?.filter(item=>norm(item)===norm(text))??[]
  if(options.length!==1||harmful(options[0]))throw new Stop('页面的选项已变化，请重新选择。','stale')
  return options[0]
 }
 return text
}
export function validateParams(s:Skill,raw:Params):Params{
 const out:Params={}
 for(const f of s.fields){
  const text=Object.hasOwn(raw,f.id)?raw[f.id]:''
  if(typeof text!=='string'||!text.trim())throw new Stop('请补充「'+f.label+'」。')
  const role=f.kind==='text'?'textbox':f.kind
  out[f.id]=validateValue(text,{ref:'',role,label:f.label,choices:f.choices,multiline:f.multiline,maxBytes:f.maxBytes})
 }
 return out
}
export function checkStep(c:Control,s:Step,value:string|undefined,origin:string):BrowserStep{
 if(!readOnly(c,origin))throw new Stop('目标不再是可操作的公开控件。','policy')
 const kind=s.kind,field=['textbox','number','search'].includes(c.role)
 if(kind==='select'&&c.role!=='select'||(kind==='fill'||kind==='enter')&&!field||kind==='click'&&(field||c.role==='select'))
   throw new Stop('页面控件类型与操作不一致。','stale')
 return {ref:c.ref,kind,...(kind==='fill'||kind==='select'?{value:validateValue(value||'',c)}:{})}
}
export async function request(x:Experience,req:BrowserRequest){
 await x.checkpoint()
 x.signal.throwIfAborted()
 return x.browser(req,x.signal)
}
export async function observe(x:Experience,tab='current',advance=false){
 if(advance&&tab==='current')throw new Stop('只允许在独立练习页翻阅业务入口。','policy')
 const p=(await request(x,{op:'observe',tab,...(advance?{advance:true as const}:{})})).page
 if(!p)throw new Stop('暂时无法读取页面，请重新打开助手。','wait')
 safePage(p,x.origin)
 return p
}
/** An interactive text converter can render its controls twice while a
 * language pack mounts. Only act on a still-present source and mode. */
function modeFrame(p:Observation,control:Control){
 const source=control.multiline?control:p.controls.find(c=>c.scope&&c.scope===control.scope&&c.multiline&&!c.risky)
 if(!source?.optionState?.length)return
 return digest([p.url,source.label,source.optionState,control.label,control.selected,control.disabled])
}
/** Independent tabs can paint before tools and navigation finish mounting. */
export async function trialEntry(x:Experience,tab:string,step:Step){
 let frame:string|undefined,observingMode=false,elapsed=0
 for(const ms of [0,270,280,470,680,1020,1500,2100]){
  if(ms)await delay(ms,x.signal)
  elapsed+=ms
  const p=await observe(x,tab)
  if(step.page!==routeId(p.url))throw new Stop('独立标签已离开原入口，请核对站点跳转。','conflict')
  const target=resolveAnchor(p,step.anchor)
  if(!target||awaitingContent(p)||step.helpQuery&&p.settling){frame=undefined;continue}
  // Automatic text tools often attach their input listener after first paint.
  if(target.autoText&&elapsed<1000)continue
  const now=modeFrame(p,target)
  if(!now&&!observingMode||now&&frame===now)return p
  observingMode=true
  frame=now
 }
 throw new Stop('独立标签没有相同的功能入口。','stale',false,'missing-entry')
}
function contentState(p:Observation){
 // A router may update the address immediately while keeping the old DOM.
 return digest([p.heading,p.outputs,p.text,p.filterView?.total,p.calculations,p.editionRows,...(p.tables?[p.tables]:[]),
  p.controls.map(c=>[c.role,c.label,c.recordTitle,c.disabled])])
}
export function awaitingContent(p:Observation){
 return [...p.outputs,p.heading,...p.text.split('\n')].some(raw=>{
  const t=raw.trim()
  return /^(?:[\s:…⋯.]*)(?:searching|please wait|loading(?: (?:results|data))?|still processing|正在(?:加载|搜索|查询|转换)|[轉转][換换]中|converting|请稍候)[\s.:…⋯!]*$/i.test(t)||
    /^(?:searching for |正在(?:搜索|查询)).{1,96}(?:[.]{3}|…|⋯)$/i.test(t)
 })
}
function queryAction(p:Observation,c:Control|undefined,k:BrowserStep['kind']|undefined){
 if(k==='enter')return true
 if(k!=='click'||c?.role!=='button'||c.expandable)return false
 return !!c.searchSubmit||p.controls.some(other=>other.role==='search'&&
   (other.scope?other.scope===c.scope:/^(?:go|find|search|查询|检索|搜索)$/i.test(c.label)))
}
type ChoiceIntent={value?:string;guide?:true;articles?:true}
function guideMismatch(active?:Control,intent?:ChoiceIntent){
 return intent?.guide&&active&&(active.role==='select'?active.value!==intent.value:active.selected===false)
}
function childMenus(p:Observation,c:Control){
 return p.controls.filter(t=>t.ref!==c.ref&&t.role==='select'&&(!c.scope||t.scope===c.scope)&&!t.risky&&!guidedOnly(p,t.ref))
}
/** A selected tab can precede its panel. Rebind both controls on every read.
 * The expected option must actually be available before the next action.
 * An independent selection before another action needs only a second read. */
async function settleChoice(x:Experience,tab:string,prior:Observation,page:Observation,c:Control,
 expected?:Step,params?:Params,intent?:ChoiceIntent){
 const anchor=makeAnchor(c,prior)
 const menus=childMenus(prior,c)
 const original=JSON.stringify(menus.map(t=>t.choices))
 const baseline=expected?undefined:contentState(prior)
 const option=expected?.kind==='select'&&expected.field?params?.[expected.field]:undefined
 const panel=c.expandable||c.role==='tab'||c.role==='option'||!c.embedded&&(menus.length>0||expected?.kind==='select')
 let previous='',steady=0
 for(const ms of [0,140,240,370,570,860,1250,1540]){
  if(ms){await delay(ms,x.signal);page=await observe(x,tab)}
  x.signal.throwIfAborted()
  if(new URL(page.url).pathname!==new URL(prior.url).pathname||page.protectedText&&(c.expandable||expected?.anchor.multiline))
   throw new Stop('选择期间页面已经变化，请先核对。','conflict')
  const active=resolveAnchor(page,anchor)
  // An unconfirmed choice is still the person's turn. No action is retried.
  if(guideMismatch(active,intent))return page
  const selected=active?.role==='select'?!!active.value&&active.value!==c.value&&
   (intent?.value===undefined||active.value===intent.value)&&active.choices?.filter(v=>v===active.value).length===1:
   active?.selected===true
  if(active?.role==='select'&&!selected&&active.value&&active.value!==c.value)
   throw new Stop('页面保留的选项与目标不一致，请核对。','conflict')
  const next=expected&&routeId(page.url)===expected.page?resolveAnchor(page,expected.anchor,params):undefined
  if(!active||!selected||awaitingContent(page)||expected&&(!next||guidedOnly(page,next.ref))||
    option!==undefined&&next?.choices?.filter(v=>v===option).length!==1){
   previous='';steady=0;continue
  }
  const children=childMenus(page,active)
  const available=children.length>0&&children.every(t=>!t.disabled&&t.choices?.length)
  const repainted=available&&JSON.stringify(children.map(t=>t.choices))!==original
  if(c.embedded==='category'&&(!available||children.length!==2||children.some(t=>t.group!==active.label))){
   previous='';steady=0;continue
  }
  const content=expected?undefined:contentState(page)
  // This local comparison never enters discovery keys, logs or a manual.
  const frame=digest([page.url,stateKey(page),active.optionState,next?.optionState,next?.selectionStamp,
   next?.group,next?.hint,next?.value,next?.min,next?.max,next?.step,content])
  steady=frame===previous?steady+1:1
  previous=frame
  // When the menus still belong to the previous view, allow a late repaint.
  // Independent menus may legitimately stay identical after the choice.
  const appeared=!menus.length&&page.controls.length>prior.controls.length
  const unchanged=!repainted&&!appeared&&(panel||!expected&&content===baseline)
  if(steady>=(unchanged?4:2))return page
 }
 throw new Stop('所选条件或下一步控件尚未稳定。请检查页面，没有重复操作。','wait')
}
/** Poll observations only. Never repeat an action while waiting for page hydration or search. */
export async function inspectChange(x:Experience,tab:string,prior:Observation,final:boolean,c?:Control,kind?:BrowserStep['kind'],expected?:Step,params?:Params,intent?:ChoiceIntent){
 let page=await observe(x,tab)
 const query=queryAction(prior,c,kind)
 const articleSearch=intent?.articles&&kind==='enter'&&c?.role==='search'&&!!c.searchPath
 const searchTerm=query?norm(c?.role==='search'||kind==='enter'?c?.value:
   prior.controls.find(item=>item.role==='search'&&(!c?.scope||item.scope===c.scope))?.value):''
 const link=c?.role==='link'&&kind==='click'
 const filter=final&&prior.filterView?.ref===c?.ref&&!!prior.filterView
 if(!final&&!link&&!query&&expected?.anchor.multiline&&c?.optionSlots?.length&&modeFrame(prior,c)){
   if(intent?.guide&&choiceControl(c)&&guideMismatch(resolveAnchor(page,makeAnchor(c,prior)),intent))return page
   let previous:string|undefined
   for(const ms of [0,280,350,550,950,1400]){
    if(ms){await delay(ms,x.signal);page=await observe(x,tab)}
    if(routeId(page.url)!==expected.page||page.protectedText)break
    const source=resolveAnchor(page,expected.anchor,params)
    const frame=source&&!awaitingContent(page)?modeFrame(page,source):undefined
    if(frame&&previous===frame&&JSON.stringify(source?.optionState)!==JSON.stringify(c.optionState))return page
    previous=frame
   }
   throw new Stop('转换方向尚未稳定，请检查页面。没有重复点击或输入。','wait')
 }
 if(c&&choiceControl(c)&&!c.filterGroup&&!c.href&&!c.submit&&!query&&
   (c.role==='select'?kind==='select':kind==='click'&&!c.selected)&&
   new URL(page.url).pathname===new URL(prior.url).pathname)
  return settleChoice(x,tab,prior,page,c,expected,params,intent)
 if(!final&&!link&&!query)return page
 const convertingUnit=final&&c?.embedded==='input'&&kind==='fill'
 const converting=final&&!!c&&(c.multiline||kind==='click'&&c.role==='button'&&!!c.scope&&
  prior.controls.some(t=>t.scope===c.scope&&t.multiline&&!t.risky))
 const baseline=contentState(prior)
 let previous='',passes=0,previousText:string|undefined
 for(const ms of [160,270,440,650,850,1050,1400,1650,1900,2100,2350]){
  const state=contentState(page),changed=state!==baseline
  const navigation=link||query||page.url!==prior.url
  if(expected?.anchor.multiline&&page.protectedText&&routeId(page.url)===expected.page)break
  const pendingTarget=!!expected&&(link||query)&&(routeId(page.url)!==expected.page||!resolveAnchor(page,expected.anchor,params))
  const unchangedLink=link&&c?.href&&viewPath(c.href)!==viewPath(prior.url)&&
   (viewPath(page.url)===viewPath(prior.url)||
     !changed)
  // A translated counter or new heading often arrives well before the
  // conversion output. Wait for fresh source-owned text on these tools.
  const index=convertingUnit?page.embeddedOutput:page.lineOutput
  const candidate=index==null?undefined:page.outputs[index]
  const pendingUnit=convertingUnit&&passes<7&&(!candidate||candidate!==previousText)
  const pendingText=converting&&passes<10&&routeId(page.url)===routeId(prior.url)&&
   (!candidate||candidate!==previousText||prior.lineOutput!=null&&candidate===prior.outputs[prior.lineOutput])
  previousText=candidate
  const gridLoading=c?.grid&&passes<7&&(!changed||state!==previous)
  const pendingArticles=articleSearch&&passes<8&&(page.settling||!page.controls.some(item=>item.helpArticle))
  const busy=pendingArticles||awaitingContent(page)||gridLoading||pendingUnit||pendingText||!!unchangedLink||pendingTarget&&passes<7
  if(unchangedLink&&passes>=9)throw new Stop('目标页面还没有打开，请检查网页。未重复点击。','wait')
  if(!busy){
   if(!navigation&&!filter&&(changed||passes>=3))break
   if(changed&&state===previous){
    const possibleEmpty=query&&[page.heading,...page.outputs,...page.text.split('\n')].some(t=>
     /^(?:(?:0|no) (?:results?|records?|matches?)(?: found)?|暂无结果|没有找到|查无结果)\s*[.!。]?$/i.test(t.trim()))
    // A destination can initially contain only a long paragraph of static
    // search instructions. Give late results time to arrive without resubmitting.
    // Some public lookups replace the results form with a named record.
    // A stable, exact heading and new substantial text reduce the wait only.
    // Independent evidence checks still decide whether this is an answer.
    const recordReady=query&&passes>=3&&searchTerm.length>=2&&prior.url!==page.url&&
     (norm(page.heading)===searchTerm||norm(page.title).startsWith(searchTerm+' '))&&
     page.text.split('\n').filter(s=>s.trim().length>=14&&!prior.text.includes(s)&&!norm(s).startsWith(searchTerm)).length>=2
    const ready=recordReady||page.controls.some(row=>!!row.recordTitle&&!row.risky)||
     page.outputs.some(t=>!prior.outputs.includes(t)&&t.length>42&&(!searchTerm||norm(t).includes(searchTerm)))||
     !!searchTerm&&norm(page.text).includes(searchTerm)&&page.controls.some(row=>row.role==='search'&&norm(row.value)===searchTerm)
    const treePending=filter&&page.filterView?.total===prior.filterView?.total
    // A filtered tree can update before a debounced pushState updates the address.
    const settling=!!((link&&page.filterView||filter)&&passes<4||link&&page.settling&&passes<3)
    if(!settling&&!treePending&&(!query||!possibleEmpty&&ready))break
    if(passes>=(query?9:7))break
   }
   if(!changed&&passes>=5&&!query&&!navigation&&!filter)break
  }
  previous=busy?'':state
  passes++
  await delay(ms,x.signal)
  page=await observe(x,tab)
 }
 if(awaitingContent(page))throw new Stop('网页仍在加载，请查看原页面。没有重复提交。','wait')
 return page
}
export async function openTrial(x:Experience,url:string){
 const verified=permitURL(url,x.origin)
 const answer=await request(x,{op:'open',tab:'current',url:verified})
 if(!answer.tab||answer.tab==='current')throw new Stop('无法创建独立练习窗口。','wait')
 return answer.tab
}
export async function closeTrial(x:Experience,tab:string){
 if(tab!=='current')await x.browser({op:'close',tab}).catch(()=>undefined)
}
export function asLines(p:Observation){
 return p.text.split(/\r?\n/).map(t=>safeText(t,210)).filter(t=>t&&!hasSecret(t)&&!t.includes('隐去'))
}
export function knownValue(c:Control|undefined){
 const v=c?.multiline?c.value:c?.value?.trim()
 return v&&!hasSecret(v)&&!v.includes('隐去')&&!sensitiveField(c!.label)&&v.length<=120?v:undefined
}
