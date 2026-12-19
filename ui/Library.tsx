import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import {meterDuration,meterHours} from '../shared/metered.js'
import {currentMeter} from './Metered.js'
import type { FormIntent } from './commands.js'
import { assertPublicText, hasSecret } from '../extension/policy.js'
import type { SkillView, UiCommand, UiState } from '../shared/protocol.js'
import { ArrowRight, BookOpen, Download, ChevronRight, Compass, FileCheck2, HelpCircle, MousePointer2, RefreshCw, Search, Star, Trash2, WandSparkles } from 'lucide-react'
import { type Common, IconButton } from './Common.js'
import { referenceShortcuts } from './reference-shortcuts.js'
import { LearningLog } from './Learning.js'

export function Questions({s,t,send}: Common) {
  const live=currentMeter(s)
  const items = s.questions.filter(item=>item&&(!live||meterDuration(item)!=='24')).slice(0,2)
  if(!items.length) return null
  return <div className="questions" aria-label={t('你可能想问','Related questions')}>
    {items.map((item,i)=><button key={i} onClick={()=>send({kind:'question',text:item})}>
      <HelpCircle/><span dir="auto">{item}</span><ChevronRight/>
    </button>)}
  </div>
}
function Favorite({item,t,send}:{item:SkillView}&Pick<Common,'t'|'send'>) {
  return <IconButton action={()=>send({kind:'favorite',id:item.id})} pressed={!!item.favorite} className="star"
    label={(item.favorite?t('取消收藏 ','Remove favorite '):t('收藏 ','Favorite '))+item.title}>
    <Star size={17} fill={item.favorite?'currentColor':'none'}/>
  </IconButton>
}
export function taskBadge(item:SkillView,t:Common['t'],canRun:boolean){
  if(item.status==='check')return t('需要复验','Check required')
  if(item.status==='paused')return t('已暂停使用','Not active')
  if(item.workflow==='plan')return t('已验证 · 只读查询','Verified · Read-only lookup')
  if(item.taskKind==='reference')return canRun?t('可查资料','Reference lookup'):t('资料查询','Reference')
  if(!canRun)return t('已验证','Verified')
  const verified=t('已验证可代办','Verified for Run')
  if(item.workflow!=='report')return verified
  return verified+(item.canExport?t(' · 已找到导出入口',' · Export control found'):t(' · 仅看指标',' · Metrics only'))
}
export function suggestedTask(s:UiState,filter:string){
  return filter||s.focus?undefined:s.skills.find(k=>k.id===s.suggestion&&k.status==='ready')
}
function priority(item:SkillView){
  if(item.workflow)return item.workflow==='plan'?2:3
  return item.taskKind==='reference'?0:1
}
function supersededByCurrentPrice(s:UiState,item?:SkillView){
  return item?.workflow==='meter'&&!!currentMeter(s)
}
export function visibleSkills(s:UiState,filter:string) {
  const suggestion=suggestedTask(s,filter)
  const list=s.skills.filter(k=>k!==suggestion)
    .sort((a,b)=>Number(b.status==='ready')-Number(a.status==='ready')||
      Number(!!b.favorite)-Number(!!a.favorite)||priority(b)-priority(a)||b.uses-a.uses)
    .filter(k=>[k.title,k.description].some(v=>v.toLowerCase().includes(filter.trim().toLowerCase())))
  // Ordinal commands must skip the same hidden default as the recommendation card.
  return {suggestion:supersededByCurrentPrice(s,suggestion)?undefined:suggestion,list}
}
export function SuggestedTask({s,t,send,item}:Common&{item:SkillView}){
  if(supersededByCurrentPrice(s,item))return null
  const options=item.id===s.suggestion?referenceShortcuts(s,''):[]
  if(options.length){
    const count=item.fields[0].choices!.length
    return <section className="reference-list" aria-label={t('资料预览','Reference previews')}>
      <div className="row">
        <b><BookOpen/>{t('原站资料','Site reference')}</b>
        <button className="link" onClick={()=>send({kind:'select',id:item.id})}
          aria-label={t('查看全部资料 · ','Show all topics · ')+item.title}>
          {t('全部 '+count+' 项','All '+count+' topics')}<ArrowRight/>
        </button>
      </div>
      <small dir="auto">{item.scope||t('选择要查的内容，确认后查阅原站','Choose a topic and confirm to check the site')}</small>
      {options.map(({command,label})=><button className="reference-item" key={label} onClick={()=>send(command)}>
        <span dir="auto">{label}</span><ChevronRight/>
      </button>)}
    </section>
  }
  return <button className="suggestion" onClick={()=>send({kind:'select',id:item.id})}>
    <span className="sub">{item.taskKind==='reference'?<BookOpen/>:<WandSparkles/>}
      {t('推荐操作','Suggested task')} · {taskBadge(item,t,s.settings.remote)}</span>
    <span className="row"><strong dir="auto">{item.title}</strong><ArrowRight/></span>
    <span dir="auto">{item.description}</span>
  </button>
}
export function Library({s,t,send,learn,filter,setFilter,featured}:Common&{
  learn:()=>void;filter:string;setFilter:(value:string)=>void;featured?:SkillView
}) {
  const {suggestion,list}=visibleSkills(s,filter)
  const shortcuts=referenceShortcuts(s,filter)
  const saved=useRef<HTMLDetailsElement>(null)
  useEffect(()=>{
    if(filter&&saved.current)saved.current.open=true
  },[filter])
  const contents=<div className="stack library">
    {suggestion&&suggestion!==featured&&<SuggestedTask s={s} t={t} send={send} item={suggestion}/>}
    {!shortcuts.length&&<Questions s={s} send={send} t={t}/>}
    <section>
      <div className="row">
        {(suggestion||list.length>0||filter)&&<h3 className="eyebrow">{suggestion&&list.length?t('其他服务','Other tasks'):t('本站服务','Site tasks')} <span>{list.length||(suggestion?1:0)}</span></h3>}
        {!s.background&&<button className="link" onClick={learn}><Compass/>{t('继续学习','Learn more')}</button>}
      </div>
      {(s.skills.length>5||filter)&&<label className="search">
        <Search/><input type="search" value={filter} onChange={e=>setFilter(e.currentTarget.value)}
          placeholder={t('查找已学操作','Find a saved task')} aria-label={t('查找已学操作','Find a saved task')}/>
      </label>}
      {list.map(item=><div className="skill-row" key={item.id}>
        <button className="pick" onClick={()=>send({kind:'select',id:item.id})}>
          <span className={'pick-icon '+item.status}>{item.status!=='ready'?<RefreshCw/>:item.taskKind==='reference'?<BookOpen/>:<FileCheck2/>}</span>
          <span><b dir="auto">{item.title}</b>
            <small>{[taskBadge(item,t,s.settings.remote),
              item.status==='ready'&&item.instructions.length?t(item.instructions.length+' 步',item.instructions.length+' steps'):'',
              item.status==='ready'&&item.uses?t('已用 '+item.uses+' 次',item.uses+' uses'):''].filter(Boolean).join(' · ')}</small>
          </span>
        </button>
        <Favorite item={item} t={t} send={send}/>
      </div>)}
      {!list.length&&filter&&<div className="empty"><p>{t('没有找到这个操作。','No matching tasks.')}</p>
        <button className="link" onClick={()=>setFilter('')}>{t('清空搜索','Clear search')}</button></div>}
    </section>
    <LearningLog s={s} t={t} send={send}/>
  </div>
  return s.focus ? <details key={s.focus} ref={saved} className="other-skills">
    <summary>{t('已学操作','Saved tasks')} · {s.skills.length}</summary>
    {contents}
  </details>:contents
}
type TaskIntent=FormIntent|'confirmDownload'|'confirmMetrics'|'verification'
export type FormCommand = { request:(intent:TaskIntent)=>boolean }
export function reportIntent(input:string):'confirmDownload'|'confirmMetrics'|'verification'|undefined{
  const text=input.normalize('NFKC').trim().replace(/[。!.]+$/u,'').trim().replace(/^(?:请|please\s+)/iu,'').toLowerCase()
  if(/^(?:开启下载核对|enable download verification)$/u.test(text))return 'verification'
  if(/^(?:确认(?:并)?下载原站报表|confirm and download (?:the )?site report)$/u.test(text))return 'confirmDownload'
  if(/^(?:确认只看指标|确认查看指标|confirm metrics only|confirm and view metrics only)$/u.test(text))return 'confirmMetrics'
}
export function ReportActions({t,item,disabled,cancel,run,verification,requestAccess,exportRequested}:Pick<Common,'t'>&{
  item:SkillView;disabled:boolean;cancel:()=>void;run:(download?:true)=>void
  verification?:UiState['downloadVerification'];requestAccess?:()=>void;exportRequested?:boolean
}){
  const available=item.workflow==='report'&&item.canExport===true
  const priority=available&&exportRequested===true&&verification!=='unavailable'
  const metrics=<div className="actions">
    <button className="button" onClick={cancel}>{t('取消','Cancel')}</button>
    <button className={priority?'button':'button primary'} disabled={disabled} onClick={()=>run()}>{t('确认只看指标','Confirm metrics only')}</button>
  </div>
  const downloadClass=priority?'button primary':'button'
  const file=available&&(verification==='disabled'?<>
    <button className={downloadClass} disabled={disabled||!requestAccess} onClick={requestAccess}>
      <Download/>{t('开启下载核对','Enable download verification')}
    </button>
    <small>{t('Chrome 下载核对未开启。授权后请返回这里，单独确认下载。','Chrome download verification is off. After granting access, return here to confirm the download.')}</small>
  </>:verification!==undefined&&verification!=='enabled'?
    <small>{t('暂时无法核对下载权限。可以只看指标，或重新打开报表再试。','Cannot check download access. View metrics or reopen the report to try again.')}</small>:<>
    <button className={downloadClass} disabled={disabled} onClick={()=>run(true)}>
      <Download/>{t('确认并下载原站报表','Confirm and download site report')}
    </button>
    <small>{priority?t('请明确选择下载或只看指标。','Choose whether to download or only view metrics.'):
      t('说“确认”只看指标。下载需另行确认并核对结果。','“Confirm” only checks metrics. Downloads require separate confirmation and verification.')}</small>
  </>)
  return <>
    {available&&exportRequested&&<b>{t('本次要导出报表','Report export requested')}</b>}
    {available&&verification==='enabled'&&<small>{t('Chrome 下载核对已开启','Chrome download verification is on')}</small>}
    {priority?file:metrics}
    {priority?metrics:file}
  </>
}
export function formValues(item:SkillView,draft:Record<string,string>){
  return Object.fromEntries(item.fields.map(field=>{
    const current=Object.hasOwn(draft,field.id)?draft[field.id]:field.value??''
    const valid=field.kind!=='select'||field.choices?.includes(current)
    return [field.id,valid?current:'']
  }))
}
function reviewable(item:SkillView,field:SkillView['fields'][number],value:string){
  if(item.workflow==='meter'&&field.id==='p1'&&field.kind==='number')return meterHours(value)!==undefined
  return field.choices?.includes(value)===true
}
export function taskRequest(item:SkillView,kind:'guide'|'run',params:Record<string,string>,reviewed?:'guide'|'run',choiceRevision?:number,download?:true,verification?:UiState['downloadVerification']):UiCommand|undefined{
  if(download!==undefined&&(download!==true||item.workflow!=='report'||item.canExport!==true||item.status!=='ready'||
    verification!==undefined&&verification!=='enabled'))return
  if((item.workflow||item.referenceChoices)&&(kind!=='run'||reviewed!=='run'||Object.keys(params).length!==item.fields.length||
    item.fields.some(f=>!Object.hasOwn(params,f.id)||!reviewable(item,f,params[f.id]))))return
  return {kind,id:item.id,params,...(download===true?{download:true as const}:{}),...(choiceRevision!==undefined?{choiceRevision}:{})}
}
export function detailsKey(item:SkillView) {
  return JSON.stringify([item.id,item.version,item.status,item.workflow,item.canExport,item.fields.map(f=>[f.id,f.value,f.choices,f.missingByRow])])
}

export function SkillForm({s,t,send,item,recheck,draft,change,manual,showManual,controller,reviewed,markReviewed}:Common & {
  item:SkillView; recheck:()=>void;draft:Record<string,string>;controller:Ref<FormCommand>
  reviewed?:UiState['reviewRequest'];markReviewed?:(request:NonNullable<UiState['reviewRequest']>)=>void
  change:(field:string,value:string)=>void;manual:boolean;showManual:(v:boolean)=>void
}) {
  const [forget,confirm] = useState(false)
  const [lock,hold] = useState(false)
  const [warning,explain] = useState('')
  const lookup=item.referenceChoices&&item.taskKind==='reference'&&!item.workflow
  const request=(item.workflow||lookup)&&s.settings.remote&&item.status==='ready'&&s.selected===item.id&&s.reviewRequest?.id===item.id&&
    s.choiceRevision!==undefined&&s.reviewRequest.revision===s.choiceRevision&&
    !(reviewed?.id===item.id&&reviewed.revision===s.choiceRevision)&&
    (!s.reviewRequest.export||item.workflow==='report'&&item.canExport===true)&&
    item.fields.length>0&&item.fields.every(f=>f.value&&reviewable(item,f,f.value))?s.reviewRequest:undefined
  const [preview,review]=useState<'run'|'guide'|undefined>(request?'run':undefined)
  const exportRequested=item.workflow==='report'&&item.canExport===true&&s.selected===item.id&&
    s.reviewRequest?.id===item.id&&s.reviewRequest.revision===s.choiceRevision&&s.reviewRequest.export
  // Consume the automatic preview only after it mounts. The panel survives form remounts.
  useLayoutEffect(()=>{
    if(request&&preview==='run')markReviewed?.(request)
  },[request,preview,markReviewed])
  const reviewBox=useRef<HTMLDivElement>(null)
  const pending=s.phase==='asking'
  const locked=lock||pending||!s.settings.remote
  function update(field:string,next:string){
    review(undefined)
    change(field,next)
  }
  useEffect(()=>{
    if (preview||warning)reviewBox.current?.scrollIntoView({block:'nearest',inline:'nearest'})
  },[preview,warning])
  useEffect(()=>{
    if (!lock) return
    const timer=window.setTimeout(()=>{
      explain(t('没有收到操作回执。请先查看原页面，再决定下一步。','No action receipt yet. Check the original page before continuing.'))
    },8000)
    return ()=>window.clearTimeout(timer)
  },[lock,t])
  const params=formValues(item,draft)
  // These flags describe the practice session. Keep every original option
  // selectable because the source may have published a new value since then.
  const [rows,columns]=item.fields
  const masks=columns?.missingByRow
  const row=rows?.choices?.indexOf(params[rows.id])??-1
  const column=columns?.choices?.indexOf(params[columns.id])??-1
  const emptyRow=(i:number)=>i>=0&&!!masks&&masks[i]===(1<<(columns.choices?.length??0))-1
  const emptyColumn=(i:number)=>i>=0&&!!masks&&(row>=0?!!(masks[row]&(1<<i)):masks.every(m=>!!(m&(1<<i))))
  const noValue=emptyRow(row)?t('学习时，这一行没有列出数值。可换一项，或继续核对原网页。','No values were listed in this row during practice. Choose another row or check the live page.'):
   emptyColumn(column)?t('学习时，这组条件下没有列出数值。可换条件，或继续核对原网页。','This selection had no value during practice. Change the selection or check the live page.'):''
  const gaps=item.fields.filter(field=>field.required&&!params[field.id].trim())
  const missing=gaps[0]
  const workflow=item.workflow
  const need=t('还需选择'+gaps.map(f=>'「'+f.label+'」').join('、'),'Choose '+gaps.map(f=>f.label).join(', '))
  const invalid=item.fields.find(field=>{
    const value=params[field.id]
    if(item.workflow==='meter'&&field.id==='p1'&&value&&!reviewable(item,field,value))return true
    if(field.maxBytes&&new TextEncoder().encode(value).length>field.maxBytes)return true
    if(field.multiline&&value.trim())try{assertPublicText(value)}catch{return true}
    return value.length>120||hasSecret(value)
  })
  const block=!!missing||!!invalid
  const explanation=item.workflow==='meter'&&invalid?.id==='p1'?t('使用时长需要填写 1 到 8760 的整数。','Enter 1 to 8760 whole hours.'):invalid?.maxBytes&&new TextEncoder().encode(params[invalid.id]).length>invalid.maxBytes?
    t('超过 '+invalid.maxBytes+' 字节，请缩短后再试。','Too long. Use up to '+invalid.maxBytes+' UTF-8 bytes.'):invalid?.multiline?t('请使用 120 字、24 行以内的公开文本，不含链接或个人信息。','Use public text up to 120 characters and 24 lines, without links or personal data.'):invalid?t('「'+invalid.label+'」仅接受 120 字以内的公开内容。','Use up to 120 characters of public text for '+invalid.label+'.'):''
  const ask=(kind:'run'|'guide',download?:true)=>{
    if(locked||block||item.status!=='ready')return
    const command=taskRequest(item,kind,params,preview,s.choiceRevision,download,s.downloadVerification)
    if(!command)return
    hold(true)
    review(undefined)
    explain('')
    send(command)
  }
  useImperativeHandle(controller,()=>({request:(action:TaskIntent)=>{
    if(action==='verification'){
      if(workflow!=='report'||preview!=='run'||!item.canExport||locked||block||item.status!=='ready')return false
      if(s.downloadVerification==='disabled')send({kind:'permission',scope:'downloads'})
      else explain(s.downloadVerification==='enabled'?
        t('下载核对已开启。请单独确认下载。','Verification is on. Confirm the download separately.'):
        t('暂时无法核对下载权限。','Cannot check download access.'))
      return true
    }
    if(exportRequested&&preview==='run'&&(action==='confirmRun'||action==='confirm')){
      explain(t('请选择「确认并下载原站报表」或「确认只看指标」。未开启下载核对时，请先开启。','Choose “Confirm and download site report” or “Confirm metrics only”. Enable verification first to download.'))
      return true
    }
    if(action==='confirmDownload'||action==='confirmMetrics'){
      if(workflow!=='report'||locked||item.status!=='ready')return false
      if(action==='confirmDownload'&&!item.canExport){
        explain(t('当前仅支持查看指标，未核对到导出入口。','Viewing only. No export control was verified.'))
      }else if(block)explain(invalid?explanation:need)
      else if(preview!=='run'){
        review('run')
        explain(t('请先核对统计周期，再确认本次操作。','Review the period before confirming this action.'))
      }else if(action==='confirmDownload'&&s.downloadVerification!==undefined&&s.downloadVerification!=='enabled'){
        explain(s.downloadVerification==='disabled'?
          t('请先开启下载核对，再单独确认下载。','Enable verification first, then confirm the download.'):
          t('无法核对下载权限，本次未开始导出。','Cannot verify download access. No export was started.'))
      }else ask('run',action==='confirmDownload'?true:undefined)
      return true
    }
    if(lookup&&(action==='guide'||action==='confirmGuide')){
      review(undefined)
      explain(t('请先预览资料，再确认查阅。','Preview the reference before confirming.'))
      return true
    }
    if(workflow&&(action==='guide'||action==='confirmGuide')){
      review(undefined)
      explain(t('这项操作仅支持代办。先核对条件，再确认本次代办。','This task supports Run only. Review the choices before confirming.'))
      return true
    }
    if(action!=='run'&&action!=='guide'){
      if(!preview||(action==='confirmRun'&&preview!=='run')||(action==='confirmGuide'&&preview!=='guide')) return false
      if(action==='cancel')review(undefined)
      else ask(preview)
      return true
    }
    if (locked||item.status!=='ready')return false
    if(invalid){explain(explanation);return true}
    if(missing){
      explain(workflow?need:t('先填写「'+missing.label+'」，再选择指引或代办。','Fill in '+missing.label+' before continuing.'))
      return true
    }
    explain('')
    review(action)
    return true
  }}))
  useEffect(()=>{ if(!lock)explain('') },[draft,lock,s.downloadVerification])
  useEffect(()=>{
    if(s.phase==='error'||s.phase==='stopped'||s.phase==='asking')hold(false)
  },[s.phase,s.message])
  return <section className="detail stack">
    <div className="row">
      <h2 dir="auto">{item.title}</h2><Favorite item={item} t={t} send={send}/>
    </div>
    {item.description&&<p dir="auto">{item.description}</p>}
    {item.scope&&<p className="fine" dir="auto">{t('适用条件 · ','Applies to · ')}{item.scope}</p>}
    {item.recordRule&&<p className="fine">{item.recordRule==='first'?
      t('按网站排序打开第一条标题相符的记录，包括带副标题的结果。','Opens the first matching title in site order, including results with a subtitle.'):
      t('仅打开唯一、完整匹配的标题。遇到同名记录会停下。','Opens a unique exact title. Stops if several records match.')}</p>}
    {item.status!=='ready'?<div className="box warning">
      <b>{t('这项操作需要再检查','This task needs checking')}</b>
      {item.reason&&<p dir="auto">{item.reason}</p>}
      <button className="button" disabled={!!s.background} onClick={recheck}><RefreshCw/>{t('重新检查','Recheck task')}</button>
    </div>:<>
      {item.fields.length>0&&<div className="stack fields">
        {item.fields.map(field=><label key={field.id}>
          <b dir="auto">{field.label}{!field.required&&<span>{t('（选填）',' (optional)')}</span>}</b>
          {field.kind==='select'?<select aria-label={field.label} value={params[field.id]} disabled={locked||!!workflow&&field.choices?.length===1&&!!params[field.id]}
            required={field.required} onChange={e=>update(field.id,e.currentTarget.value)}>
            <option value="">{t('请选择','Choose')}</option>
            {field.choices?.map((v,i)=><option key={i} value={v}>{v}{(field===rows?emptyRow(i):field===columns&&emptyColumn(i))?t('（学习时未列出）',' (not listed during practice)'):''}</option>)}
          </select>:field.multiline?<textarea aria-label={field.label} rows={4} disabled={locked} autoComplete="off" spellCheck={false}
             required={field.required} value={params[field.id]} onChange={e=>update(field.id,e.currentTarget.value)}/>:<input aria-label={field.label} type={field.kind==='number'?'number':'text'} disabled={locked}
            required={field.required} autoComplete="off" maxLength={256} value={params[field.id]}
            onChange={e=>update(field.id,e.currentTarget.value)} />}
          {field.maxBytes&&<small>{t('只填公开短文，网站可能联网转换。','Use public text only. The site may process it online.')} {new TextEncoder().encode(params[field.id]).length} / {field.maxBytes} {t('字节','bytes')}</small>}
          {!field.maxBytes&&field.hint&&field.kind!=='select'&&!params[field.id]&&<small dir="auto">{t('网页提示 · ','Page hint · ')}{field.hint}</small>}
        </label>)}
      </div>}
      <div className="task-choice" ref={reviewBox}>
        {noValue&&<p className="box warning" role="status">{noValue}</p>}
        {!s.settings.remote&&<p className="fine">{workflow?t('代办前需在设置中允许 Codex 理解页面。','Enable Codex in Settings to run this task.'):t('操作手册可离线查看。指引或代办需要先在设置中允许 Codex 理解页面。','The manual is available offline. To use Guide or Run, enable Codex in Settings.')}</p>}
        {preview?<section className="box confirm" role="status">
          <b>{workflow==='report'?t('核对本次报表','Review this report'):workflow==='plan'?t('核对所选套餐？','Check the selected plans?'):
            lookup&&preview==='run'?t('核对要查的内容','Review the reference'):preview==='run'?t('确认代办这一次？','Run this task once?'):t('开始逐步指引？','Start the guide?')}</b>
          <p dir="auto">{item.title}</p>
          {workflow==='plan'&&<small>{t('只读查询。不会购买、发起咨询或提交表单。','Read-only. Relay does not buy anything, contact sales or submit forms.')}</small>}
          {lookup&&preview==='run'&&<small>{t('只查阅原站公开说明，不办理文中业务。','Reads the public description only. No business request will be made.')}</small>}
          {workflow==='meter'&&<small>{t('将使用下方的固定配置，只调整小时数，核对原站实例和系统盘费用。不会购买。','Only the hours change. Verify compute and disk amounts, without purchasing.')}</small>}
          {workflow==='estimate'&&<small>{t('仅核对原站估算，不会购买。','Estimate only. No purchase.')}</small>}
          {workflow==='filter'&&<small>{t('仅筛选原站结果，不会报名。','Filter only. No registration.')}</small>}
          {item.scope&&<p dir="auto">{t('适用条件 · ','Applies to · ')}{item.scope}</p>}
          {item.fields.filter(f=>params[f.id]).map(f=><p dir="auto" key={f.id} className={f.multiline?'lines':undefined}>{f.label} · {params[f.id]}</p>)}
          {workflow==='report'?<ReportActions item={item} t={t} disabled={locked||block}
            verification={s.downloadVerification} exportRequested={exportRequested} requestAccess={()=>send({kind:'permission',scope:'downloads'})}
            cancel={()=>{review(undefined);explain('')}} run={download=>ask('run',download)}/>:<>
          <div className="actions">
            <button className="button" onClick={()=>review(undefined)}>{t('取消','Cancel')}</button>
            <button className="button primary" disabled={locked||block} onClick={()=>ask(preview)}>
              {workflow==='plan'?t('确认核对','Confirm check'):lookup&&preview==='run'?t('确认查阅','Confirm lookup'):preview==='run'?t('确认代办','Confirm run'):t('确认指引','Start guide')}</button>
          </div>
          <small>{t('也可以直接说“确认”或“取消”。','You can also type “confirm” or “cancel”.')}</small>
          </>}
        </section>:<div className="actions">
          <button className="button primary" onClick={()=>{explain('');if(workflow||lookup)review('run');else ask('run')}} disabled={locked||block}>
            <WandSparkles/>{item.articles?t('查询原站文章','Search site articles'):lookup?t('预览查阅内容','Preview lookup'):t('帮我办一次','Run once')}</button>
          {!workflow&&!lookup&&<button className="button" onClick={()=>ask('guide')} disabled={locked||block}>
            <MousePointer2/>{t('指给我看','Guide me')}</button>}
        </div>}
        {!preview&&<small>{invalid?explanation:workflow||lookup?(missing?need:t('下一步核对条件，确认后才会操作。','Review your choices next. Relay waits for confirmation.')):missing?t('还需填写「'+missing.label+'」','Still needed: '+missing.label):
          item.articles?t('仅向当前网站提交公开关键词，不会执行文章中的业务。','Only the keyword goes to this site. No business action from an article will run.'):
          t('仅本次操作。Codex 会核对条件和结果，随时可停止。','Codex will check your inputs and the result for this task. Stop at any time.')}</small>}
        {warning&&warning!==explanation&&(!workflow||warning!==need)&&<div role="alert"><p>{warning}</p>{lock&&<button className="link" onClick={()=>send({kind:'refresh'})}>{t('查看进度','Check progress')}</button>}</div>}
      </div>
    </>}
    <section className="manual">
      <button className="row" aria-expanded={manual} onClick={()=>showManual(!manual)}>
        <span><BookOpen/>{t('操作手册','Instructions')}</span><span>{item.instructions.length} {t('步','steps')}<ChevronRight/></span>
      </button>
      {manual&&<ol>{item.instructions.map((step,i)=><li key={i}><span>{i+1}</span><p dir="auto">{step}</p></li>)}</ol>}
      <small>{[item.version?'v'+item.version.slice(0,10):'',item.updated].filter(Boolean).join(' · ')}</small>
    </section>
    {!workflow&&<Questions s={s} t={t} send={send}/>}
    {forget?<section className="box confirm">
      <p>{t('从本机移除这项操作？','Remove this saved task from this device?')}</p>
      <div className="actions">
        <button className="button" onClick={()=>confirm(false)}>{t('取消','Cancel')}</button>
        <button className="button danger" onClick={()=>send({kind:'forget',id:item.id})}>{t('确认移除','Remove task')}</button>
      </div>
    </section>:<button className="link muted" onClick={()=>confirm(true)}><Trash2/>{t('从本机移除','Remove from this device')}</button>}
  </section>
}
