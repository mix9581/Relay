import {resourceSignpost} from '../shared/resource-signpost.js'
import {menuSignpost,signpost,allowedClick,harmful,hasSecret,permitURL,privateHeading,sensitiveField} from '../shared/policy.js'
import type {Control,Observation} from '../shared/protocol.js'
import {redactPage,reflectionGuard} from '../shared/public-context.js'
import {checkPicture} from './mind.js'
import {digest,makeAnchor,norm,observe,readOnly,resolveAnchor,safePage,safeText,siteRoot} from './observe.js'
import type {Change} from './replay.js'
import {Stop,stopped,type Anchor,type Experience} from './types.js'

/** Only the original in-memory proposal can be used once. A copied label has no authority. */
export type Locator=Readonly<{label:string}>
type Target={anchor:Anchor;outside?:string;menu?:string;source:string;destination:string;expires:number}
type Events={guard?:(p:Observation,c:Control)=>boolean;wait:()=>Promise<Change>;show:(instruction:string,detail?:string)=>void;corrected?:(count:number)=>void}
const pending=new WeakMap<Locator,Target>()
const source=(p:Observation)=>digest([p.url,p.title,p.heading])
// A lookup can keep its button caption and change its entire form in place.
// Compare the visible fields, never their values, coordinates or transient refs.
function destination(p:Observation,c:Control){
 const peers=c.guideInputs?.map(ref=>{
  const hits=p.controls.filter(q=>q.ref===ref)
  if(hits.length!==1)return null
  const {role,label,group,hint,scope,disabled,risky}=hits[0]
  return [role,label,group,hint,scope,!!disabled,!!risky]
 })
 return digest([c.href,c.outbound,c.signpost,c.menuHint,c.searchPath,!!c.submit,!!c.searchSubmit,peers,c.scope,c.recordTitle])
}

function eligible(p:Observation,c:Control){
 if(c.resourceCaption!==undefined&&!resourceSignpost(c))return false
 if(c.embedded||p.protectedText||!c.ref||p.controls.filter(item=>item.ref===c.ref).length!==1||
    privateHeading(p.title)||privateHeading(p.heading)||!readOnly(c,siteRoot(p.url))&&!signpost(c)&&!menuSignpost(c))return false
 // pointOnly never intercepts a human click, including a standard new-tab link.
 if(c.inPlace&&(!c.href||/[?#]/.test(c.href)||c.unstableURL)||c.autoText||c.multiline||c.role==='other'&&!menuSignpost(c)||c.role==='link'&&!c.href&&!signpost(c)||
    c.role==='button'&&!c.expandable&&!allowedClick(c.label))return false
 const labels=[c.label,c.group||'',c.hint||'']
 const metadata=labels.join(' ')
 if(reflectionGuard(p)(metadata))return false
 if(!safeText(c.label,120)||/隐去|[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(metadata)||
    harmful(metadata)&&!resourceSignpost(c)||sensitiveField(metadata)||hasSecret(metadata)||labels.some(privateHeading))return false
 if(c.searchPath)permitURL(new URL(c.searchPath,p.url).href,siteRoot(p.url))
 // A dynamic field label may echo text the user typed.
 const value=norm(c.value)
 if(value&&['textbox','search','number'].includes(c.role)&&labels.some(l=>norm(l)===value||
    value.length>=4&&norm(l).includes(value)))return false
 const r=c.rect
 return !r||[r.x,r.y,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0
}

function pointerAnchor(p:Observation,c:Control):Anchor{
 if(menuSignpost(c)){
  if(p.controls.filter(t=>(c.resourceCaption||t.menuHint===c.menuHint)&&t.label===c.label).length!==1)throw Error('Ambiguous')
  return {role:'other',label:c.label}
 }
 if(!signpost(c))return makeAnchor(c,p,true)
 if(p.controls.filter(t=>t.signpost===c.signpost&&t.label===c.label).length!==1)throw Error('Ambiguous')
 return {role:c.role,label:c.label}
}
export function proposeLocator(p:Observation,ref:unknown):Locator|undefined{
 if(typeof ref!=='string'||!ref.trim())return
 try{
  safePage(p,siteRoot(p.url))
  const c=p.controls.find(item=>item.ref===ref)
  if(!c||!eligible(p,c))return
  const anchor=pointerAnchor(p,c)
  const locator=Object.freeze({label:anchor.label})
  pending.set(locator,{anchor,outside:c.signpost,menu:c.menuHint,source:source(p),destination:destination(p,c),expires:Date.now()+300000})
  return locator
 }catch{return}
}

/** Referring to the last hint is allowed only while its original binding
 * is live on this page. No control text is recovered from conversation. */
export function stillPointable(p:Observation,proposal:Locator){
 const t=pending.get(proposal)
 if(!t||t.expires<=Date.now()||t.source!==source(p))return
 const hits=p.controls.filter(c=>c.label===proposal.label&&destination(p,c)===t.destination)
 if(hits.length!==1||!proposeLocator(p,hits[0].ref))return
 try{
  if(digest(pointerAnchor(p,hits[0]))===digest(t.anchor))return hits[0].ref
 }catch{return}
}

function failure(zh:boolean,code:Stop['code']){
 switch(code){
  case 'cancel':return new Stop(zh?'已停止指引。':'Hint stopped.',code)
  case 'policy':return new Stop(zh?'此页面或控件不再允许指引，请检查页面和授权。':'Check the page and permissions before requesting another hint.',code)
  case 'conflict':return new Stop(zh?'已重新指引三次。请检查页面或重新提问。':'Three hints did not resolve this. Check the page or ask again.',code)
  case 'stale':return new Stop(zh?'指引已过期、页面有变化或无法唯一识别目标。请重新提问。':'This hint expired or the page no longer has one matching target. Ask again.',code)
  default:return new Stop(zh?'目标可能已变化或被遮挡，已结束指路。请查看原网页。':'The target may have changed or been covered. Check the original page.',code)
 }
}

async function waitForChange(events:Events,remaining:number,zh:boolean){
 let timer:ReturnType<typeof setTimeout>|undefined
 try{
  const expiry=new Promise<never>((_,reject)=>{
   timer=setTimeout(()=>reject(failure(zh,'stale')),remaining)
  })
  return await Promise.race([events.wait(),expiry])
 }finally{clearTimeout(timer)}
}

/** A hint ends on the person's gesture. It never checks or claims a business outcome. */
export async function pointOnly(x:Experience,proposal:Locator,events:Events):Promise<void>{
 const target=pending.get(proposal),zh=x.config.language==='zh'
 pending.delete(proposal)
 if(!target)throw failure(zh,'stale')
 const check=()=>{
  x.signal.throwIfAborted()
  if(!x.config.remote)throw failure(zh,'policy')
  if(Date.now()>=target.expires)throw failure(zh,'stale')
 }
 let pointed=false,repair=false,refreshed=false,index=0
 try{
  while(true){
   check()
   const p=await observe(x)
   if(source(p)!==target.source)throw failure(zh,'stale')
   const c=target.menu?p.controls.find(t=>t.menuHint===target.menu&&t.label===target.anchor.label):target.outside?p.controls.find(t=>t.signpost===target.outside&&t.label===target.anchor.label):resolveAnchor(p,target.anchor,undefined,true)
   if(!c||!eligible(p,c)||events.guard&&!events.guard(p,c)||destination(p,c)!==target.destination||
      digest(pointerAnchor(p,c))!==digest(target.anchor))throw failure(zh,'stale')
   if(x.config.mode==='visual'){
    // Redact while the original values are still available to the reflection guard.
    const safe=redactPage(p)
    const controls=safe.controls.map(({value,...control})=>control)
    await checkPicture(x,{...safe,controls,text:'',outputs:[],filterView:undefined,tables:undefined},c)
   }
   const instruction=c.outbound&&c.role==='search'?(zh?'蓝框是搜索框。内容将交给 '+c.outbound+'，请自行输入和确认。':'The highlighted box searches on '+c.outbound+'. Enter the query and review it yourself.'):c.outbound?(zh?'蓝框指向其他站点 '+c.outbound+'，请自行确认。':'External link to '+c.outbound+'. Review before opening.'):zh?'请看蓝框里的「'+proposal.label+'」。':'Look for “'+proposal.label+'” in the blue box.'
   await x.checkpoint()
   check()
   pointed=true
   await x.browser({op:'point',tab:'current',pointOnly:true,ref:c.ref,revision:p.revision,message:instruction},x.signal)
   check()
   events.show(instruction,repair?(zh?'刚才没有点中目标，已重新标出。':'Look for the highlighted target again.'):undefined)
   x.audit(repair?'locator.repair':'locator.point',{role:c.role,index})
   if(repair)events.corrected?.(index)
   const change=await waitForChange(events,target.expires-Date.now(),zh)
   check()
   if(change.reason==='next'||change.reason==='navigation'||change.reason==='return')return
   if(change.reason==='interaction'&&change.ref===c.ref&&change.revision===p.revision)return
   if(change.reason==='error'){
    // A lost target or obstruction is not a request to retry a click.
    if(change.revision||refreshed)throw failure(zh,'wait')
    refreshed=true
   }
   repair=change.reason==='interaction'
   if(repair&&++index>3)throw failure(zh,'conflict')
  }
 }catch(e){
  throw failure(zh,x.signal.aborted||stopped(e)?'cancel':e instanceof Stop?e.code:'wait')
 }finally{
  // Cancellation already clears the frame in the extension. A late request could clear a newer job.
  if(pointed&&!x.signal.aborted)await x.browser({op:'clear',tab:'current'},x.signal).catch(()=>{})
 }
}
