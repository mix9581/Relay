
import {replayMeter} from './meter-practice.js'
import {guardPriceInputs,pricesLoading,waitForPrices} from './estimate-loading.js'
import {helpTerm} from '../extension/help-query.js'
import {helpSearchPage} from './help-search.js'
import {checkPlans,planReady} from './plan-check.js'
import type {Observation,UiState,BrowserToHost} from '../shared/protocol.js'
import {Stop,type Skill,type Step,type Experience,type Params} from './types.js'
import {reportReady,replayReport} from './report.js'
import {initialiseWorkflow,runWorkflow,validFrame,validWorkflow} from './workflow.js'
import {readSection,waitForSection} from './section-lookup.js'
import {readTable,waitForTable} from './table-manual.js'
import {pathURL,possibleArrival,validStep} from './service-path-policy.js'
import {validateUnitValues} from './embedded.js'
import {checkQuery,checkSubmitted,newMisclick} from './query.js'
import {sameDestination} from './public-lookup.js'
import {groupMembers,landingStamp,observe,inspectChange,resolveAnchor,knownValue,request,delay,validateParams,digest,siteRoot,norm,safeText,routeId} from './observe.js'
import {isCorrect,perform,toPass,confirmFields,confirmOptions,checksValue,checkProtectedText,checkExistingConversion} from './plans.js'
import {viewPath,presentationLanding} from '../shared/policy.js'
import {capture} from './mind.js'
import {candidates,verifiedRows} from './evidence.js'

export type Change=Extract<BrowserToHost,{type:'changed'}>|{reason:'next'|'resume'}
type Guide=NonNullable<UiState['guide']>
export interface ReplayEvents{
 planNeeds?:readonly import('./plan-requirements.js').PlanNeed[]
 download?:true
 progress:(step:Guide,detail?:string)=>void
 wait:()=>Promise<Change>
}
function checkOwnership(x:Experience,s:Skill){
 if(x.origin!==s.origin||siteRoot(s.entry)!==x.origin||s.paused)throw new Stop('当前页面或操作版本不匹配。','stale')
}
function path(p:Observation){return viewPath(p.url)}
/** Public information lookup may follow a server's directory slash redirect. The
 * next step must still belong to its exact learned page. Ordinary tasks
 * keep their existing view and query matching rules. */
function arrivedVia(s:Skill,step:Step,p:Observation){
 if(!s.table&&!s.section)return step.anchor.path===path(p)
 return step.anchor.role==='link'&&validStep(step,s.origin)&&pathURL(p.url,s.origin)&&
   possibleArrival(step,routeId(p.url),s.origin)
}
export function describe(s:Step,language:'zh'|'en',value?:string){
 const label='「'+safeText(s.anchor.label,60)+'」'
 const val=value?'“'+value+'”':''
 switch(s.kind){
  case 'click':{
   if(s.anchor.embedded==='category')return language==='zh'?'在类别菜单中选择'+label:'Choose '+label+' in the category menu'
   if(s.anchor.catalogueField)return language==='zh'?'打开'+(val||label)+'并核对详情':'Open '+(val||label)+' and check its details'
   if(s.anchor.filterField)return language==='zh'?'在'+label+'勾选'+val:'In '+label+', check '+val
   if(s.anchor.inPlace)return language==='zh'?'在本标签页打开'+label:'Open '+label+' in this tab'
   if(s.anchor.firstMatch)return language==='zh'?'打开第一条标题相符的记录'+val:'Open the first matching title '+val
   if(s.anchor.recordField)return language==='zh'?'打开标题完全匹配的记录'+val:'Open the unique matching title '+val
   return language==='zh'?'点击'+label:'Click '+label
  }
  case 'select':return language==='zh'?'在'+label+'选择'+val:'In '+label+', select '+val
  case 'fill':return language==='zh'?'在'+label+'输入'+val:'Enter '+val+' in '+label
  case 'enter':return language==='zh'?'在'+label+'按回车键':'Press Enter in '+label
 }
}
export function currentInputs(s:Skill,p?:Observation):Params{
 const values:Params={}
 if(!p||p.sensitive||siteRoot(p.url)!==s.origin||startAt(s,p)<0)return values
 if(s.workflow)return initialiseWorkflow(s,p)
 for(const step of s.steps){
  if(!step.field||step.anchor.embedded||step.page!==routeId(p.url))continue
  if(step.anchor.filterField&&step.anchor.group){
   const group=groupMembers(p,step.anchor.group),selected=group.filter(c=>c.selected)
   if(selected.length===1&&resolveAnchor(p,step.anchor)?.ref===selected[0].ref)values[step.field]=selected[0].label
   continue
  }
  if(!['fill','select'].includes(step.kind))continue
  const c=resolveAnchor(p,step.anchor),v=knownValue(c)
  if(!v||/^(?:please )?(?:select|choose|pick)|请选择|^[-.]+$/i.test(v))continue
  if(c?.role==='select'&&!c.choices?.includes(v))continue
  values[step.field]=v
 }
 return values
}
/** A second conversion can start with the last direction still active.
 * Never toggle it twice. Require the entire verified, non-variable mode,
 * with the same source control. No other operation may be skipped. */
function alreadyConverted(steps:Step[],i:number,p:Observation){
 const first=steps[i],fill=steps[i+1]
 if(first?.kind!=='click'||first.anchor.expandable||first.field||!first.fixed?.except.length||
    !['button','radio'].includes(first.anchor.role)||first.page!==routeId(p.url)||
    fill?.kind!=='fill'||fill.page!==first.page||!fill.anchor.multiline||!fill.fixed||fill.fixed.except.length)return false
 const target=resolveAnchor(p,first.anchor)
 if(first.anchor.role==='button'?!!target:!target?.selected)return false
 const source=resolveAnchor(p,fill.anchor)
 if(!source?.optionState?.length||!source.multiline)return false
 try{confirmOptions(fill,source);return true}catch{return false}
}
function differentMode(s:Skill,p:Observation){
 if(!s.landing||path(p)!==viewPath(s.entry))return false
 return !presentationLanding(s.entry,p.url)||landingStamp(s.entry,p.url)!==s.landing
}
/** Only proven navigation or a fully verified active conversion mode may be skipped. */
export function startAt(s:Skill,p:Observation):number{
 if(siteRoot(p.url)!==s.origin||p.sensitive)return -1
 if(s.workflow!==undefined){
  if(s.workflow.kind==='meter')return validWorkflow(s)&&p.meterLanding&&p.url===s.entry&&!p.protectedText?0:-1
  if(s.workflow.kind==='report')return validWorkflow(s)&&reportReady(p,s)?0:-1
  if(s.workflow.kind==='plan')return validWorkflow(s)&&planReady(p,s)?0:-1
  if(!validWorkflow(s)||p.url!==s.entry||p.protectedText||p.unstableURL||p.verification||p.denied)return -1
  const v=p.workflow
  if(!v)return s.workflow.kind==='filter'&&p.workflowOpener==='wk-expand'?0:-1
  return validFrame(v)&&v.kind===s.workflow.kind&&v.title===s.title&&v.groups.length===s.fields.length&&
   v.groups.every((g,i)=>g.label===s.fields[i].label)?0:-1
 }
 if((s.table||s.section)&&!pathURL(p.url,s.origin))return -1
 if(!s.steps.length)return s.section&&s.entry===p.url&&!p.unstableURL?0:-1
 if(path(p)===viewPath(s.entry)&&alreadyConverted(s.steps,0,p))return 1
 if(differentMode(s,p))return -1
 // Skip a proven prefix of ordinary navigation only. Disclosures, options
 // and record selections are always checked on the page where they belong.
 for(let i=0;i<s.steps.length-1;i++){
  const step=s.steps[i],next=s.steps[i+1]
  if(step.kind!=='click'||step.anchor.role!=='link'||step.anchor.recordField||step.field)break
  if(next.page===routeId(p.url)&&arrivedVia(s,step,p)){
   if(alreadyConverted(s.steps,i+1,p))return i+2
   if(resolveAnchor(p,next.anchor))return i+1
  }
 }
 if(viewPath(s.entry)===path(p)&&resolveAnchor(p,s.steps[0].anchor))return 0
 return -1
}
/** Only wait where the saved entry or a proven navigation prefix can start.
 * Never issue another go, click or form change while the document is mounting. */
function possibleEntry(s:Skill,p:Observation){
 if((s.table||s.section)&&!pathURL(p.url,s.origin))return false
 if(path(p)===viewPath(s.entry))return true
 for(const [i,step] of s.steps.entries()){
  if(step.kind!=='click'||step.anchor.role!=='link'||step.anchor.recordField||step.field)break
  if(s.steps[i+1]?.page===routeId(p.url)&&arrivedVia(s,step,p))return true
 }
 return false
}
async function readyEntry(x:Experience,s:Skill,p:Observation){
 if(s.workflow&&p.protectedText)throw new Stop('请先保存此页的输入或结果。','conflict')
 checkProtectedText(p,s.steps)
 let start=startAt(s,p)
 if(start>=0||!possibleEntry(s,p))return {p,start}
 if(differentMode(s,p))throw new Stop('当前页面的模式与练习时不同，请回到已验证的入口。','conflict')
 // Public pricing forms fetch regional offerings after document.complete.
 // Wait only on the exact learned URL, without repeating navigation or input.
 const mounting=(q:Observation)=>s.workflow?.kind==='estimate'&&q.url===s.entry&&
  !q.unstableURL&&!q.reportView&&!q.workflowOpener&&!q.workflow
 if(!p.settling&&s.workflow?.kind!=='report'&&!mounting(p))return {p,start}
 const fields=s.steps.filter(t=>t.page===routeId(p.url)&&checksValue(t))
 const inputs=(frame:Observation)=>fields.map(step=>{
  const c=resolveAnchor(frame,step.anchor)
  return [c?.value??'',!!c?.selected]
 })
 const baseline=digest(inputs(p)),url=p.url
 const checkInputs=s.workflow?.kind==='estimate'?guardPriceInputs(p):undefined
 const waits=[120,220,380,620,920,1200]
 if(mounting(p))waits.push(1400,1750,2050,2400)
 for(const ms of waits){
  await delay(ms,x.signal)
  p=await observe(x)
  if(s.workflow&&(p.protectedText||p.unstableURL))
   throw new Stop('载入时页面或输入发生变化，请重新核对。','conflict')
  checkProtectedText(p,s.steps)
  if(p.url!==url||baseline!==digest(inputs(p)))
   throw new Stop('页面载入时网址或条件发生变化，请再次核对。','conflict')
  checkInputs?.(p)
  start=startAt(s,p)
  if(start>=0||!p.settling&&!mounting(p))return {p,start}
 }
 if(mounting(p)&&pricesLoading(p)){
  p=await waitForPrices(x,'current',p,checkInputs)
  if(p.workflow)return {p,start:startAt(s,p)}
 }
 if(mounting(p)){
  x.audit('entry.pending',{kind:'estimate',reads:waits.length})
  throw new Stop('原站还未显示可核对的规格。已保留手册，请等报价表显示后再试。','wait')
 }
 throw new Stop('入口还在加载，请等页面显示完整后再试。','wait')
}
async function prepare(x:Experience,s:Skill,initial:Observation,kind:'guide'|'run',e:ReplayEvents){
 let state=await readyEntry(x,s,initial)
 if(state.start>=0)return state
 if(path(state.p)===viewPath(s.entry))throw new Stop('原来的入口已变化，建议先复验。','stale')
 if(kind==='guide'){
  while(state.start<0){
   const instruction=x.config.language==='zh'?'请在本标签页打开 '+s.entry:'Open '+s.entry+' in this tab.'
   e.progress({index:1,total:Math.max(1,s.steps.length),instruction})
   await e.wait()
   state=await readyEntry(x,s,await observe(x))
   if(path(state.p)===viewPath(s.entry))break
  }
 }else{
  if(state.p.protectedText)throw new Stop('此页还有输入或结果，请先保存再离开。','conflict')
  x.note('Relay','act','打开已验证的本站入口')
  x.audit('entry.open',{id:s.id,version:s.version,entryHash:digest(s.entry)})
  await request(x,{op:'go',tab:'current',url:s.entry})
  state=await readyEntry(x,s,await observe(x))
 }
 if(state.start<0)throw new Stop('无法在原来的入口定位这项操作，请先复验。','stale')
 return state
}
function needsRepair(s:Skill,index:number,p:Observation,params:Params,strict=false){
 return s.steps.slice(0,index).findIndex(step=>{
  if(!checksValue(step)||step.page!==routeId(p.url))return false
  const c=resolveAnchor(p,step.anchor,params)
  return c?!isCorrect(c,step,step.field?params[step.field]:undefined):strict
 })
}
function realChange(before:Observation,after:Observation){
 return before.url!==after.url||JSON.stringify(before.calculations)!==JSON.stringify(after.calculations)||before.text!==after.text||before.heading!==after.heading||
        before.outputs.join('\n')!==after.outputs.join('\n')||
        before.controls.some((c,i)=>c.value!==after.controls[i]?.value||c.selected!==after.controls[i]?.selected||
          JSON.stringify(c.optionState)!==JSON.stringify(after.controls[i]?.optionState))
}
async function guide(x:Experience,s:Skill,params:Params,initial:Observation,start:number,e:ReplayEvents){
 const zh=x.config.language==='zh'
 let p=initial,index=start,mistakes=0,detail='',priorWrong='',form:Observation|undefined
 let baseline=-1,refreshes=0
 const miss=(reason:string)=>{
  if(reason!==priorWrong){mistakes++;x.audit('guide.repair',{index,corrections:mistakes})}
  priorWrong=reason
  detail=reason
 }
 const show=(instruction:string,content?:string)=>e.progress({index:index+1,total:s.steps.length,instruction,...(content?{content}:{})},detail)
 while(index<s.steps.length){
  await x.checkpoint()
  x.signal.throwIfAborted()
  checkQuery(p,s.steps.slice(start),params)
  const drift=needsRepair(s,index,p,params,true)
  if(drift>=0){
    index=drift
    miss(zh?'之前的条件变了，先把这一项改回来。':'An earlier value changed. Let’s correct it first.')
  }
  const step=s.steps[index],value=step.field?params[step.field]:step.anchor.recordField?params[step.anchor.recordField]:undefined
  const target=routeId(p.url)===step.page&&(!s.table&&!s.section||pathURL(p.url,s.origin))?resolveAnchor(p,step.anchor,params):undefined
  if(!target||step.anchor.role==='link'||step.anchor.expandable)checkProtectedText(p,[step])
  if(!target&&step.anchor.recordField&&routeId(p.url)===step.page)throw new Stop('没有找到唯一匹配的记录，请核对搜索结果。','conflict')
  if(!target){
   miss(zh?'这里找不到原来的控件，请返回刚才的页面。我会保留已确认的条件。':'I lost the target. Go back to the previous page to continue.')
   await request(x,{op:'clear',tab:'current'})
   const here=path(p)===path(form??initial)
   if(here)detail=zh?'原控件已改变或里面可能含隐私信息。请自行检查，修正后选择检查下一步。':'The field changed or may contain private data. Check the page and confirm when ready.'
   show(here?(zh?'请核对「'+step.anchor.label+'」':'Check '+step.anchor.label):(zh?'请返回刚才的页面':'Go back to the previous page'))
   await e.wait()
   p=await observe(x)
   const restart=startAt(s,p)
   if(!resolveAnchor(p,step.anchor,params)&&restart>=0)index=restart
   continue
  }
  if(!target.expandable||!target.selected)confirmOptions(step,target)
  checkExistingConversion(target,x)
  if(step.field)form??=p
  const final=index===s.steps.length-1
  if(isCorrect(target,step,value)){
   if(final&&target.embedded==='input')p=await inspectChange(x,'current',p,true,target,'fill')
   index++;detail='';priorWrong=''
   continue
  }
  // A slow typist can already get the final filtered list at a prefix.
  // Repainting the same hint must not replace the pre-input evidence.
  if(index!==baseline&&(step.kind==='fill'||step.kind==='select'||step.anchor.filterField||step.anchor.recordField||step.anchor.catalogueField)){
   baseline=index
   form=p
  }
  const content=step.anchor.multiline&&step.kind==='fill'?value:undefined
  const instruction=content?(zh?'把下方原文逐行填入蓝框，保留换行。':'Paste the text below in the blue box. Keep all line breaks.'):describe(step,x.config.language,value)
  const record=step.anchor.recordField?{text:params[step.anchor.recordField],first:!!step.anchor.firstMatch}:undefined
  try{
   await request(x,{op:'point',tab:'current',ref:target.ref,revision:p.revision,message:instruction,record})
  }catch(error){
   // A person can type between observing and drawing a hint. Refresh a
   // stale pointer only. Never replay an action or a policy error here.
   if(x.signal.aborted||!(error instanceof Error)||error.message!=='页面已变化，请重新读取后再继续。'||++refreshes>3)throw error
   await delay(110,x.signal)
   p=await observe(x)
   continue
  }
  refreshes=0
  show(instruction,content)
  x.audit('guide.point',{index:index+1,role:target.role})
  const change=await e.wait()
  if(change.reason==='error'&&change.revision===p.revision)
   throw new Stop(zh?'指向的控件已变化或被遮挡。请查看原网页，移开遮挡后再开始。':'The indicated control changed or is covered. Check the page before restarting the guide.','wait')
  if(change.reason!=='resume')await delay(change.reason==='navigation'?220:130,x.signal)
  const wrong='ref' in change&&change.revision===p.revision&&change.ref&&change.ref!==target.ref
  const waitForResult=!wrong&&change.reason!=='resume'&&(step.kind==='click'||step.kind==='select'||step.kind==='enter'||final)
  let after=waitForResult?await inspectChange(x,'current',p,final,target,step.kind,s.steps[index+1],params,
   {guide:true,articles:step.helpQuery,value:step.kind==='select'?value:undefined}):await observe(x)
  if(!wrong&&final)checkSubmitted(p,after,target,step,params)
  let mismatch
  while((mismatch=newMisclick(p,after,s.steps,params))){
   await x.checkpoint()
   x.signal.throwIfAborted()
   miss(zh?'刚才多选了一个条件。先取消它，再继续。':'An extra filter was checked. Uncheck it before continuing.')
   const undo=zh?'请手动取消「'+mismatch.label+'」':'Uncheck “'+mismatch.label+'”'
   show(undo)
   await request(x,{op:'point',tab:'current',ref:mismatch.ref,revision:after.revision,message:undo})
   await e.wait()
   await delay(130,x.signal)
   after=await observe(x)
  }
  const fresh=resolveAnchor(after,step.anchor,params)
  const next=s.steps[index+1]
  if(needsRepair(s,index,after,params)>=0){p=after;continue}
  let matched=false
  // A different tab can change the page while leaving the next field visible.
  const choice=step.kind==='click'&&!target.filterGroup&&(target.expandable||['tab','radio','checkbox','option'].includes(target.role))
  if(step.kind==='fill'||step.kind==='select'||choice)matched=!!fresh&&isCorrect(fresh,step,value)
  else if(step.anchor.catalogueField)matched=sameDestination(target.href,after.url)
  else if(step.anchor.recordField)matched=after.url===target.href
  else if(step.kind==='click'&&step.anchor.path){
   matched=arrivedVia(s,step,after)&&(!next||(!s.table&&!s.section||next.page===routeId(after.url))&&!!resolveAnchor(after,next.anchor,params))
  }
  else if(fresh&&isCorrect(fresh,step,value))matched=true
  else if(!wrong&&next?.anchor.recordField&&realChange(p,after)&&routeId(after.url)===next.page){
   if(!resolveAnchor(after,next.anchor,params))throw new Stop('未找到符合手册要求的匹配标题，请先核对搜索结果。','conflict')
   matched=true
  }
  else if(next?.anchor.multiline&&alreadyConverted(s.steps,index,after))matched=true
  else if(!wrong&&next)matched=!!resolveAnchor(after,next.anchor,params)&&realChange(p,after)
  else if(!wrong&&final&&realChange(p,after)){
   try{matched=!!candidates(toPass(form??initial,after,s.fields,params,s.steps)).length}catch{matched=false}
  }
  if(wrong&&!matched)miss(zh?'刚才点到了别处。继续看蓝框就好。':'That was another control. Follow the blue outline.')
  else if(matched){
   index++;detail='';priorWrong=''
   x.audit('guide.step',{index,total:s.steps.length,kind:step.kind})
  }else if(change.reason!=='resume'){
    if(fresh&&value&&step.kind==='fill'&&norm(value).startsWith(norm(fresh.value))&&change.reason!=='next'){
      detail=zh?'请继续填写。':'Keep typing.'
    }else miss(zh?'这一步还没完成，请对照蓝框再看一下。':'This step is still incomplete. Check the highlighted control.')
  }
  p=after
 }
 return {p,mistakes,form}
}
export async function replay(x:Experience,s:Skill,raw:Params,kind:'guide'|'run',e:ReplayEvents):Promise<NonNullable<UiState['receipt']>&{version:string;corrections:number}>{
 checkOwnership(x,s)
 if(e.download!==undefined&&(e.download!==true||kind!=='run'||s.workflow?.kind!=='report'||!s.workflow.canExport))
  throw new Stop('没有获得本次报表导出授权。','policy')
 if(s.workflow!==undefined){
  if(!validWorkflow(s))throw new Stop('业务手册已变化，请重新学习。','stale')
  if(kind!=='run')throw new Stop('该业务仅支持核对条件后代办。','policy')
  if(s.workflow.kind==='meter')return replayMeter(x,s,raw)
  if(!raw||typeof raw!=='object'||Reflect.ownKeys(raw).length!==s.fields.length||
    s.fields.some(f=>!Object.hasOwn(raw,f.id)||!f.choices!.includes(raw[f.id])))
   throw new Stop('请逐项选择已核对的业务选项。','invalid')
 }
 const params=validateParams(s,raw)
 const term=s.steps.some(t=>t.helpQuery)?params[s.fields[0]?.id]:undefined
 if(s.steps.some(t=>t.helpQuery)&&!helpTerm(term))
  throw new Stop('请只输入 2 至 60 字的公开帮助主题。','policy')
 if(s.steps.some(t=>t.anchor.embedded))validateUnitValues(s.steps,params)
 const started=Date.now()
 const current=await observe(x)
 if(term&&current.controls.some(c=>c.role==='search'&&c.value&&c.value!==term))
  throw new Stop('原网页上已有不同的关键词，请先确认或清空。','conflict')
 const {p:initial,start}=await prepare(x,s,current,kind,e)
 if(term){
  const input=initial.controls.find(c=>c.role==='search')
  if(!helpSearchPage(initial)||!input||input.value!==''&&input.value!==term)
   throw new Stop('帮助站的搜索框已变化，请先核对原网页的输入。','conflict')
 }
 let p=initial,mistakes=0,form:Observation|undefined
 const modeAlreadySet=start>0&&alreadyConverted(s.steps,start-1,initial)
 x.audit('replay.start',{kind,id:s.id,version:s.version,index:start,steps:s.workflow?s.fields.length:s.steps.length,mode:s.workflow?'semantic':x.config.mode,
  ...(modeAlreadySet?{modeAlreadySet:true}:{}),model:x.config.model,parameters:Object.keys(params).length})
 if(s.workflow?.kind==='plan'){
  const zh=x.config.language==='zh'
  e.progress({index:1,total:1,instruction:zh?'正在核对原站公开价格与数量限制':'Checking the live pricing and allowances'})
  const proof=await checkPlans(x,s,params.p1,e.planNeeds)
  const durationMs=Date.now()-started
  x.audit('replay.done',{id:s.id,version:s.version,durationMs,corrections:0,kind,plans:proof.length})
  return {title:s.title,content:proof.join('\n'),conditions:[{label:s.fields[0].label,value:params.p1}],
   durationMs,version:s.version,corrections:0}
 }
 if(s.workflow?.kind==='report'){
  const zh=x.config.language==='zh'
  e.progress({index:1,total:2,instruction:zh?'正在核对统计周期和访问指标':'Checking the report period and metrics'})
  const {proof,download}=await replayReport(x,s,params.p1,e.download)
  const durationMs=Date.now()-started
  x.audit('replay.done',{id:s.id,version:s.version,durationMs,corrections:0,kind,downloaded:!!download})
  return {title:s.title,content:proof.join('\n'),conditions:[{label:s.fields[0].label,value:params.p1}],
    ...(download?{download}:{}),durationMs,version:s.version,corrections:0}
 }
 if(s.workflow){
  const zh=x.config.language==='zh',filter=s.workflow.kind==='filter'
  const boundary=filter?(zh?'仅筛选，未报名。':'Filtered only. No registration was submitted.'):
   (zh?'仅估价，未购买。':'Estimate only. No purchase was made.')
  e.progress({index:1,total:2,instruction:zh?'正在原站核对所选条件':'Checking your choices on the original site'})
  const result=await runWorkflow(x,'current',s,params)
  e.progress({index:2,total:2,instruction:zh?'正在复核原站结果':'Verifying the result on the original site'})
  const live=await observe(x)
  if(live.settling||startAt(s,live)!==0||!live.workflow||live.url!==result.page.url||
     digest(live.workflow)!==digest(result.page.workflow)||digest(live.workflow.proof??[])!==digest(result.proof))
   throw new Stop('核对期间条件或结果已变化，未确认完成。','evidence')
  const proof=result.proof.join('\n'),durationMs=Date.now()-started
  x.audit('replay.done',{id:s.id,version:s.version,durationMs,corrections:0,result:digest(proof),kind})
  const conditions=s.fields.map(f=>({label:f.label,value:params[f.id]}))
  return {title:s.title,content:proof+'\n'+boundary,conditions,durationMs,version:s.version,corrections:0}
 }
 if(kind==='guide'){
   try{
    const result=await guide(x,s,params,initial,start,e)
    p=result.p;mistakes=result.mistakes;form=result.form
   }finally{
    if(!x.signal.aborted)await x.browser({op:'clear',tab:'current'},x.signal).catch(()=>{})
   }
 }else{
   for(let i=start;i<s.steps.length;i++){
    await x.checkpoint()
    if((s.table||s.section)&&!pathURL(p.url,x.origin))throw new Stop('网页已变化，无法核实来源。','conflict')
    const step=s.steps[i]
    if(step.field)form??=p
    e.progress({index:i+1,total:s.steps.length,instruction:describe(step,x.config.language,step.field?params[step.field]:step.anchor.recordField?params[step.anchor.recordField]:undefined)})
    checkQuery(p,s.steps.slice(start),params)
    confirmFields(p,s.steps.slice(start,i),params,true)
    const before=p
    p=await perform(x,'current',p,step,params,i===s.steps.length-1,true,()=>{
      if(step.kind==='fill'||step.kind==='select'||step.anchor.filterField||step.anchor.recordField||step.anchor.catalogueField)form=before
    },s.steps[i+1])
   }
 }
 e.progress({index:s.steps.length,total:s.steps.length,instruction:x.config.language==='zh'?'正在核对原网页的结果':'Checking the result on the original site'})
 // Sites may collapse their filter panel on submission. In that case the
 // all-choice stamp was checked at submission and is compared again below.
 const sameFolded=(c:Observation['controls'][number])=>!!c.selectionStamp&&!p.controls.some(t=>t.scope===c.scope&&t.filterGroup)&&
  s.steps.some(step=>step.anchor.filterField&&step.page===routeId(p.url))&&
  p.controls.some(t=>t.expandable&&t.scope===c.scope&&!t.selected)
 const fixedSteps=s.steps.slice(start).filter(t=>t.page===routeId(p.url)&&
   (t.fixed||t.anchor.role==='search'||resolveAnchor(p,t.anchor,params)?.selectionStamp))
 for(const step of fixedSteps){
  const c=resolveAnchor(p,step.anchor,params)
  if(c&&!c.expandable)confirmOptions(step,c,sameFolded(c))
 }
 if(s.table)p=await waitForTable(x,'current',p,s.table)
 if(s.section){
  if(!s.steps.length)p=await observe(x)
  p=await waitForSection(x,'current',p,s)
 }
 const derive=(after:Observation)=>s.table?readTable(s,initial,after,params):
  s.section?readSection(s,initial,after,params):toPass(form??initial,after,s.fields,params,s.steps)
 const pass=derive(p)
 const rows=await verifiedRows(x,s.title,s.witness,pass,await capture(x,x.config.mode==='visual'))
 const proof=rows.join('\n')
 // A page can change while the reasoning component is reading. Re-read the actual evidence before issuing a receipt.
 const live=await observe(x)
 if(live.url!==p.url)throw new Stop('你已切换页面，本次结果没有确认。','conflict')
 for(const step of fixedSteps){
  const prior=resolveAnchor(p,step.anchor,params),current=resolveAnchor(live,step.anchor,params)
  if(!!prior!==!!current)throw new Stop('核对期间表单已变化，未确认结果。','conflict')
  if(prior?.selectionStamp!==current?.selectionStamp)throw new Stop('原网页筛选条件已变化，未报告完成。','conflict')
  if(current&&!current.expandable)confirmOptions(step,current,sameFolded(current))
 }
 const present=new Set(candidates(derive(live))
  .filter(line=>line.type===s.witness.channel).map(line=>line.body))
 if(!rows.every(line=>present.has(line)))throw new Stop('核对期间结果已变化，未报告完成。请查看网页。','evidence')
 for(const t of s.steps.slice(start)){
  if(!checksValue(t)||t.page!==routeId(live.url))continue
  const prior=resolveAnchor(p,t.anchor,params),current=resolveAnchor(live,t.anchor,params)
  const desired=t.field?params[t.field]:undefined
  if(!!prior!==!!current||current&&(!isCorrect(current,t,desired)||!isCorrect(prior!,t,desired)))
    throw new Stop('网页里的条件已经改变，请先确认。','conflict')
 }
 const durationMs=Date.now()-started
 if(s.table||s.section)x.audit(s.table?'table.read':'section.read',{id:s.id,version:s.version,parameters:s.fields.length,hash:digest(s.fields.map(f=>params[f.id])),result:digest(proof)})
 // Display compact confirmed conditions in this tab only. Never attach them
 // to the stored task or the diagnostic event, or repeat a multiline draft.
 const conditions=s.fields.filter(f=>!f.multiline&&params[f.id]?.length<=54).map(f=>({label:f.label,value:params[f.id]}))
 let article
 if(pass.articles){
  const match=(page:Observation,title:string)=>page.controls.filter(c=>c.helpArticle&&c.role==='link'&&c.label===title)
  for(const title of rows){
   const first=match(p,title),after=match(live,title)
   if(first.length!==1||after.length!==1||!first[0].href||first[0].href!==after[0].href||first[0].group!==after[0].group)
    throw new Stop('原站文章链接已变化，请重新查看。','evidence')
   if(rows.length===1)article={kind:'article' as const,ref:after[0].ref,revision:live.revision}
  }
 }
 x.audit('replay.done',{id:s.id,version:s.version,durationMs,corrections:mistakes,result:digest(proof),kind})
 const source=s.table||s.section?{kind:s.table?'table' as const:'section' as const,revision:live.revision}:article
 return {title:s.title,content:proof,...(pass.articles?{articles:true as const}:{}),...(source?{source}:{}),conditions,durationMs,version:s.version,corrections:mistakes}
}
