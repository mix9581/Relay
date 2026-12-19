import {helpTitle as help,helpCaption as keyword,helpEndpoint as endpoint,safeHelpHeading,helpTerm} from '../extension/help-query.js'
import {fingerprint} from '../extension/form-options.js'
import {permitURL} from '../shared/policy.js'
import {publicTerm} from '../extension/public-search.js'
import type {Control,Observation,Settings} from '../shared/protocol.js'
import {redactPage} from '../shared/public-context.js'
import {publicLabel} from '../shared/trail.js'
import {awaitingContent,makeAnchor,norm,readOnly,siteRoot} from './observe.js'
import {pathStep,pathURL,publicText} from './service-path-policy.js'
import type {Idea} from './types.js'

// queryState emits a stamp only for a GET query. Even a collapsed, unchecked
// filter changes this stamp, so a visible empty field alone is insufficient.
const noOptions=fingerprint([])
function usableBox({rect:r}:Control){
 return !r||[r.x,r.y,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0&&r.x+r.width>0
}
function otherInput(c:Control){
 return ['textbox','number','select','checkbox','radio','option'].includes(c.role)||c.unseenChoices||
  c.filterGroup||c.optionState?.length||c.optionSlots?.length||c.choices?.length
}

function helpForm(p:Observation){
 if(![p.title,p.heading].some(s=>help.test(s))||p.sensitive||p.denied||p.verification||p.protectedText||
    p.unstableURL||p.settling||p.filterView||p.workflow||p.reportView||awaitingContent(p))return
 const origin=siteRoot(p.url)
 if(!origin.startsWith('https://')||permitURL(p.url,origin)!==p.url)return
 const fields=p.controls.filter(c=>c.role==='search')
 const q=fields[0]
 if(fields.length!==1||!q.scope?.trim()||!q.searchPath||!endpoint.test(q.searchPath)||q.selectionStamp!==noOptions||
    !/^[\w-]{1,32}$/.test(q.ref)||p.controls.filter(c=>c.ref===q.ref).length!==1||
    typeof q.value!=='string'||q.value&&!helpTerm(q.value)||!keyword.test(q.label)||
    q.href||q.submit||q.searchSubmit||q.unstableURL||q.autoText||q.multiline||q.embedded||q.guideInputs||
    !readOnly(q,origin)||!usableBox(q)||p.controls.some(otherInput))return
 const peers=p.controls.filter(c=>c!==q&&c.scope===q.scope)
 if(peers.length>1||peers.some(c=>c.role!=='button'||!c.submit||!readOnly(c,origin)||c.expandable||
    !/^(?:搜索|查询|检索|查找|search|find|submit (?:search|query))$/i.test(c.label)))return
 const clean=redactPage(p)
 if(clean.sensitive||![clean.title,clean.heading].some(s=>help.test(s))||!clean.controls.some(c=>c.ref===q.ref)||
    !q.value&&(clean.heading!==p.heading||clean.title!==p.title)||
    [q.group,q.hint,p.title,p.heading].some(s=>s&&(!publicText(s,160)||!safeHelpHeading(s))))return
 permitURL(origin+q.searchPath,origin)
 makeAnchor(q,p)
 return {q,clean,origin}
}

/** Result verification may inspect the submitted public term. Discovery
 * additionally requires a genuinely empty field in the original observation. */
export function helpSearchPage(p:Observation):boolean{
 try{return !!helpForm(p)}catch{return false}
}

function topics(p:Observation,clean:Observation){
 const seen:{stem:string;label:string;path:string}[]=[]
 for(const c of clean.controls){
  if(c.role!=='link'||!c.href||c.unstableURL||c.selected||!usableBox(c)||!publicLabel(c.label)||!publicTerm(c.label)||
     /我的|隐私|私信|账单|钱包|成员|通讯录|\b(?:my|your|members?|contacts?|privacy)\b/iu.test(c.label))continue
  // Match a short section noun, never compose a query from a stem or a URL.
  const stem=/^(\p{Script=Han}{2,8})(?:管理|运营|分析|报表|流程|协作|自动化)$/u.exec(c.label)?.[1]??
   /^([a-z]{2,16}(?: [a-z]{2,12})?) (?:management|operations|analytics|reports?|workflows?|automation)$/i.exec(c.label)?.[1]
  if(!stem||!pathStep(p,c))continue
  const key=norm(stem),path=norm(c.href).replace(/\/$/,'')
  const peer=seen.find(t=>t.path!==path&&!key.includes(t.stem)&&!t.stem.includes(key))
  if(peer)return [peer.label,c.label]
  seen.push({stem:key,label:c.label,path})
 }
}

export function helpSearchIdea(p:Observation,origin:string,language:Settings['language']):Idea|undefined{
 try{
  if(!pathURL(p.url,origin))return
  const form=helpForm(p)
  if(!form||form.q.value!==''||form.origin!==origin)return
  const pair=topics(p,form.clean)
  if(!pair)return
  const [sample,alternative]=pair,ref=form.q.ref,en=language==='en'
  return {title:en?'Search help articles':'搜索帮助文档',
   summary:en?'Find public help articles matching a keyword.':'按关键词查找相关的公开帮助文档。',end:true,openRecord:false,
   steps:[{ref,kind:'fill',sample,alternative,name:en?'Keyword':'关键词'},
    {ref,kind:'enter',sample:'',alternative:'',name:''}]}
 }catch{return}
}
