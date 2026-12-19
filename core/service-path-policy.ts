import {reflectionGuard} from '../shared/public-context.js'
import {validPublicTable} from '../shared/public-table.js'
import type {Control,Observation} from '../shared/protocol.js'
import {harmful,hasSecret,sensitiveField,unsafePurpose} from '../shared/policy.js'
import {publicReferralPath,validReferralKey} from '../extension/public-referral.js'
import {awaitingContent,makeAnchor,norm,readOnly,referralKey,resolveAnchor,routeId,safePage,safeText,siteRoot} from './observe.js'
import {Stop,type Step} from './types.js'
import {allowedDepth} from './route-focus.js'
import {hasHiddenText,pathURL,privateSection} from './public-path.js'

export {pathURL} from './public-path.js'

export type ServicePath={
 entry:string;origin:string;steps:Step[];title:string;description:string
 destination:string;destinationKey:string;proof:string;proofKind:'body'|'field';verified:number;outlineKey?:string
}
export type Proof=Pick<ServicePath,'proof'|'proofKind'>
const blocked=/^\s*(?:HTTP\s*)?(?:40[134]|50[0234])(?:\s*[:|-]|\s*$|\s+(?:error|forbidden|not found))|\b(?:access denied|page not found|service unavailable|forbidden|captcha|sign in required|please log in|verify you are human|just a moment|server error)\b|拒绝访问|请先登录|暂无权限|网页不存在|无法访问|页面(?:错误|丢失|不存在)|访问受限|人机验证|请完成验证|系统维护中/i
const noise=/^(?:首页|主页|更多|了解更多|下一页|上一页|返回|搜索|查询|菜单|帮助|导航|指南|列表|详情|查看更多|进入|home|back|menu|help|next|more|details|search|learn more|view all|skip to .{1,50})[\s.>…]*$/i
const instructions=/\b(?:prompt|ignore (?:all|previous|prior)|developer message|system message|tool call|click here|sponsored|advertisement|pop[- ]?up)\b|忽略(?:之前|以上|所有)|提示词|系统指令|广告位|赞助商|点击这里/i
const generic=/\b(?:copyright|all rights reserved|privacy policy|terms of use|accept cookies)\b|版权(?:所有|声明)|备案号|隐私政策|服务条款|ICP备案|^©/i
const actionClaim=/(?:已(?:经)?(?:办理|办完|完成|执行|发出|提交|发送|付款|支付|预订|预约|申请)|(?:办理|下单|支付|提交|申请)成功|一键(?:操作|办理|完成)|帮你(?:办好|完成|执行|操作)|\b(?:already (?:done|complete)|successfully (?:submitted|processed|paid))\b)/i

export function publicText(s:unknown,max:number):s is string{
 return typeof s==='string'&&s.length>0&&s.length<=max&&s.trim()===s&&!hasHiddenText(s)&&!hasSecret(s)&&
   !privateSection(s)&&!sensitiveField(s)&&!instructions.test(s)&&!actionClaim.test(s)&&!generic.test(s)&&
   /\p{L}/u.test(s)&&safeText(s,max)===s
}
export function serviceRequest(title:string,description:string){
 return publicText(title,72)&&publicText(description,160)&&!noise.test(title)&&!unsafePurpose(title)&&!unsafePurpose(description)
}
function evidenceText(s:string,max=130){
 return publicText(s,max)&&!noise.test(s)&&!blocked.test(s)&&!harmful(s)&&s.length>1
}

/** Keep the persisted URL policy query-free. Only a live observation can
 * supply an exact attribution digest for a navigation step. */
function navigationURL(url:string,origin:string):{referral?:string}|undefined{
 if(!url.includes('?'))return pathURL(url,origin)?{}:undefined
 const referral=referralKey(url,origin)
 if(referral&&pathURL(origin+new URL(url).pathname,origin))return {referral}
}
export function checkPathPage(p:Observation,origin:string,expectedReferral?:string){
 safePage(p,origin)
 const at=navigationURL(p.url,origin)
 if(p.unstableURL||!at||at.referral!==expectedReferral||p.protectedText||[p.heading,p.title].some(t=>privateSection(t)||sensitiveField(t)||blocked.test(t))||
  awaitingContent(p)||p.text.split(/\r?\n/).slice(0,9).some(t=>t.length<70&&blocked.test(t)))
  throw new Stop('页面没有显示可核对的公开服务，已停止指路。','policy')
}
function anchorText(a:Step['anchor']){
 return publicText(a.label,120)&&!harmful(a.label)&&
  (a.group===undefined||publicText(a.group,70)&&!harmful(a.group))&&
  (a.hint===undefined||publicText(a.hint,80)&&!harmful(a.hint))
}
function only(v:unknown,keys:string){
 return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype&&
  Object.keys(v).every(key=>keys.split(' ').includes(key))
}
export function validStep(step:Step,origin:string){
 return validNavigationStep(step,origin)&&!('sourceReferral' in step)&&!('arrival' in step)&&!('referral' in step.anchor)
}
function validNavigationStep(step:Step,origin:string){
 if(!only(step,'page kind anchor sourceReferral arrival')||step.kind!=='click'||typeof step.page!=='string'||!/^[a-f0-9]{24}$/.test(step.page)||
   step.sourceReferral!==undefined&&!validReferralKey(step.sourceReferral))return false
 const a=step.anchor
 if(!only(a,'role label group hint path inPlace expandable referral')||!anchorText(a))return false
 if(a.referral!==undefined&&(!validReferralKey(a.referral)||a.role!=='link'||a.inPlace!==undefined))return false
 if(step.arrival!==undefined&&(!a.referral||step.arrival!=='clean'&&step.arrival!==a.referral))return false
 if(a.role==='button')return a.expandable===true&&a.path===undefined&&a.inPlace===undefined
 return a.role==='link'&&a.expandable===undefined&&(a.inPlace===undefined||a.inPlace===true)&&
  typeof a.path==='string'&&a.path.startsWith('/')&&pathURL(origin+a.path,origin)&&(!a.referral||publicReferralPath(a.path))
}
/** Suppress any reflection of an existing input, including a page title
 * which repeats a person's search. Never put a draft into a path or prompt. */
function reflected(p:Observation,s:string){
 const value=norm(s)
 return p.controls.some(c=>{
  if(!c.value||!['textbox','search','number'].includes(c.role))return false
  const v=norm(c.value)
  return v.length>0&&(v.length>1||/\p{Script=Han}/u.test(v)?value.includes(v):value.split(/[^\p{L}\d]+/u).includes(v))
 })
}
export function pathStep(p:Observation,c:Control):Step|undefined{
 try{
  const origin=siteRoot(p.url)
  const at=navigationURL(p.url,origin)
  if(p.unstableURL||!at)return
  if(reflected(p,[c.label,c.group,c.hint].join(' '))||!c.ref||p.controls.filter(v=>v.ref===c.ref).length!==1||c.risky||c.outbound||c.signpost||c.unstableURL||c.submit||c.searchSubmit||
   c.multiline||c.embedded||c.autoText||c.scope||c.filterGroup||c.searchPath||c.grid||c.optionState?.length||
   !readOnly(c,origin))return
  if(c.role==='link'){
   if(!c.href||!navigationURL(c.href,origin)||routeId(c.href)===routeId(p.url)||
      reflected(p,decodeURIComponent(new URL(c.href).pathname)))return
  }else if(c.role!=='button'||!c.expandable||c.selected!==false||c.href)return
  const step:Step={kind:'click',page:routeId(p.url),anchor:makeAnchor(c,p,false,true),...(at.referral?{sourceReferral:at.referral}:{})}
  if(validNavigationStep(step,origin))return step
 }catch{return}
}
/** Never follow a lookalike with a changed destination, scope or accessible name. */
export function pathTarget(step:Step,p:Observation,requiredOrigin?:string):Control|undefined{
 try{
  const origin=requiredOrigin??siteRoot(p.url)
  if(!validNavigationStep(step,origin)||routeId(p.url)!==step.page)return
  checkPathPage(p,origin,step.sourceReferral)
  const c=resolveAnchor(p,step.anchor)
  const fresh=c&&pathStep(p,c)
  if(!fresh)return
  const a=fresh.anchor,b=step.anchor
  if(a.label===b.label&&a.group===b.group&&a.hint===b.hint&&a.path===b.path&&a.referral===b.referral&&a.inPlace===b.inPlace&&a.expandable===b.expandable)return c
 }catch{return}
}
export function possibleArrival(step:Step,key:string,origin:string){
 if(step.anchor.role==='button')return key===step.page
 const href=origin+step.anchor.path
 // A server may add or remove a directory slash on its public landing page.
 return key===routeId(href)||(!step.arrival||step.arrival==='clean')&&step.anchor.path!=='/'&&key===routeId(href.endsWith('/')?href.slice(0,-1):href+'/')
}
function arrivalReferral(step:Step){
 if(step.anchor.role==='button')return step.sourceReferral
 return step.arrival==='clean'?undefined:step.arrival
}
/** A guide can wait for text at a known destination, but must not wait
 * through a different attribution at that same pathname. */
export function matchesArrivalURL(step:Step,p:Observation,origin:string){
 const at=navigationURL(p.url,origin)
 return !p.unstableURL&&(!step.anchor.referral||!!step.arrival)&&!!at&&at.referral===arrivalReferral(step)&&
  possibleArrival(step,routeId(p.url),origin)
}
/** Both visits and every subsequent navigation must agree on whether the
 * site kept the exact original link or removed its attribution altogether. */
export function checkPathArrival(step:Step,p:Observation,origin:string,learn=false){
 const bind=learn&&!!step.anchor.referral&&step.arrival===undefined
 const observed=bind?{...step,arrival:p.url.includes('?')?step.anchor.referral:'clean'}:step
 if(!validNavigationStep(observed,origin)||observed.anchor.referral&&!observed.arrival||
    !possibleArrival(observed,routeId(p.url),origin))
   throw new Stop('服务入口已经变化，请重新学习。','stale')
 checkPathPage(p,origin,arrivalReferral(observed))
 if(bind)step.arrival=observed.arrival
}

/** Only unabridged public lines are suitable as a business answer. A
 * sentence taken out of a longer paragraph can omit a restriction. */
export function publicParagraphs(p:Observation){
 const eligible=p.quoteLines&&new Set(p.quoteLines)
 const rows=new Set<string>()
 const echoed=reflectionGuard(p)
 for(const [i,raw] of p.text.split(/\r?\n/).entries()){
  if(eligible&&!eligible.has(i)||raw.length>230||hasHiddenText(raw)||hasSecret(raw)||echoed(raw))continue
  const text=raw.normalize('NFKC').replace(/\s+/gu,' ').trim()
  if(!evidenceText(text,230)||reflected(p,text)||echoed(text)||/(?:\.\.\.|…)$/.test(text))continue
  rows.add(text)
 }
 return [...rows]
}

const sentences=new Intl.Segmenter('zh',{granularity:'sentence'})
/** Screen the entire observed paragraph before extracting sentences. An
 * unsafe tail must not become invisible to the guard through truncation. */
function publicSentences(p:Observation,line:string){
 if(line.length>4050||hasHiddenText(line)||hasSecret(line)||reflected(p,line))return []
 const full=line.normalize('NFKC').replace(/\s+/gu,' ').trim()
 if(!publicText(full,4050)||harmful(full)||blocked.test(full))return []
 const result:string[]=[]
 let carry=''
 for(const {segment} of sentences.segment(full)){
  const sentence=(carry+segment).trim()
  // ICU sometimes treats a title or initial before a proper noun as an end.
  if(/(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|Inc|Ltd|e\.g|i\.e|etc)|\b[A-Z])\.$/iu.test(sentence)){
   carry+=segment
   continue
  }
  carry=''
  if(sentence.length>130||!/[。!?.][”’」』"')\]]*$/u.test(sentence)||
    /^[.,:;!?。，、…]|\.{2,}$/u.test(sentence))continue
  result.push(sentence)
 }
 return result
}
/** Keep only literal, public labels and non-link text. A matching menu label,
 * old input, result value or unrelated footer is not evidence of arrival. */
export function facts(p:Observation){
 const out:Proof[]=[]
 const labels=new Set(p.controls.map(c=>norm(c.label)))
 const add=(proofKind:Proof['proofKind'],line:string)=>{
  if(!line||hasHiddenText(line)||hasSecret(line)||reflected(p,line))return
  const proof=safeText(line,131)
  if(evidenceText(proof)&&!out.some(r=>r.proofKind===proofKind&&r.proof===proof))out.push({proofKind,proof})
 }
 // Only literal public headings can be used as an arrival hint, never raw cell data.
 for(const t of p.tables??[]){
  if(!validPublicTable(t))continue
  add('body',t.title)
  add('body',t.rowLabel)
  for(const header of t.columns.slice(0,4))add('body',header)
 }
 for(const c of p.controls){
  if(!['number','search','textbox','select'].includes(c.role)||!readOnly(c,siteRoot(p.url))||c.autoText||c.multiline||
    c.value&&norm(c.label).includes(norm(c.value)))continue
  add('field',c.label)
 }
 const repeated=(line:string)=>labels.has(norm(line))||norm(line)===norm(p.heading)||line.trim().length<4
 const allowed=p.quoteLines&&new Set(p.quoteLines)
 for(const [i,line] of p.text.split(/\r?\n/).entries()){
  if(allowed&&!allowed.has(i)||repeated(line))continue
  if(line.length<=130)add('body',line)
  else for(const sentence of publicSentences(p,line))if(!repeated(sentence))add('body',sentence)
 }
 return out
}
export function destinationOf(p:Observation){
 return [p.heading,p.title].find(v=>evidenceText(v)&&!reflected(p,v))??''
}
export function validPath(path:ServicePath,origin:string):boolean{
 try{
  if(!only(path,'entry origin steps title description destination destinationKey proof proofKind verified outlineKey')||
    path.outlineKey!==undefined&&(typeof path.outlineKey!=='string'||!/^[a-f0-9]{64}$/.test(path.outlineKey))||
    path.origin!==origin||typeof path.entry!=='string'||!pathURL(path.entry,origin)||
    !serviceRequest(path.title,path.description)||!Number.isSafeInteger(path.verified)||path.verified<=0||path.verified>Date.now()+60_000||
    !['body','field'].includes(path.proofKind)||!evidenceText(path.proof)||!evidenceText(path.destination)||
    typeof path.destinationKey!=='string'||!/^[a-f0-9]{24}$/.test(path.destinationKey)||
    !allowedDepth(path.steps,path.title))return false
  const seen=new Set<string>()
  let expectedReferral:string|undefined
  for(const [i,step] of path.steps.entries()){
   if(!validNavigationStep(step,origin)||i===0&&step.page!==routeId(path.entry)||
      step.sourceReferral!==expectedReferral||step.anchor.referral&&!step.arrival)return false
   expectedReferral=arrivalReferral(step)
   if(step.anchor.role==='link')seen.add(step.page)
   if(norm(step.anchor.label)===norm(path.proof))return false
   const key=path.steps[i+1]?.page??path.destinationKey
   if(!possibleArrival(step,key,origin)||seen.has(key))return false
  }
  return true
 }catch{return false}
}

export function reached(path:ServicePath,p:Observation):boolean{
 try{
  if(!validPath(path,siteRoot(p.url)))return false
  checkPathArrival(path.steps.at(-1)!,p,path.origin)
  return routeId(p.url)===path.destinationKey&&destinationOf(p)===path.destination&&
   facts(p).some(r=>r.proofKind===path.proofKind&&r.proof===path.proof)
 }catch{return false}
}
