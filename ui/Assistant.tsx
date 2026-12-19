import {openEnterprise} from './open-enterprise.js'
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ArrowLeft, ArrowUp, ArrowUpRight, CircleAlert, Globe2, Headphones, Languages, LoaderCircle, Minus, RefreshCw, Settings2, X, Compass, FileCheck2, ChevronRight } from 'lucide-react'
import type { UiCommand, UiState } from '../shared/protocol.js'
import { Brand, busy, copyText, Feedback, fieldsCommand, Handoff, IconButton, TaskActions, type Translate, type View, practiceCommand, temporaryPractice } from './Common.js'
import { Metered, meterDraft, meterIntent } from './Metered.js'
import { ContextHelp, contextIntent, contextReady, copyContext, habitOrdinal, monthExportPreview, usualTask, type ContextAction, type contextOpening } from './ContextHelp.js'
import { activityIntent } from './Activity.js'
import { Insights, type InsightControls } from './Insights.js'
import { SiteHelp, RecentSteps, BackgroundLearning, type ServiceControls } from './SiteHelp.js'
import { placement, type Target } from './position.js'
import { LocalHelp } from './LocalHelp.js'
import { confirmationQuestion, consentIntent, displayIntent, formIntent, onceIntent, pointerIntent } from './commands.js'
import { referenceIntent, referenceShortcuts } from './reference-shortcuts.js'
import { Library, reportIntent, detailsKey, type FormCommand, SkillForm, visibleSkills, Questions, suggestedTask, SuggestedTask, taskBadge } from './Library.js'
import { GettingStarted, LearningLog, Receipt, receiptTask, Working, type ReceiptControls } from './Learning.js'
import { Preferences, visionAccessHint } from './Preferences.js'
import { fieldsIntent, keptMenuChoice, menuReply, taskCommand } from '../shared/task-commands.js'
import { calendarQuestion, hasSecret } from '../extension/policy.js'

type PanelProps = {
  state: UiState; open: boolean; setOpen: (value:boolean)=>void
  preview?: ReturnType<typeof contextOpening>
  send: (command: UiCommand)=>void; target: Target | null; focusRequest:number
}
function viewport(){
  return { width:window.innerWidth, height:window.innerHeight }
}
export function Assistant(props:PanelProps) {
  const {state:s,open,setOpen,send,focusRequest}=props
  if(s.connected&&s.localOnly)return <LocalHelp key={JSON.stringify([s.site,s.localOnly,s.localHistory])}
    page={s.localOnly} history={s.localHistory} recording={!!s.localRecording} ack={s.localAck}
    language={s.settings.language} large={s.settings.large} {...{open,setOpen,send,focusRequest}}/>
  return <Panel key={s.site} {...props}/>
}
function Panel({state:s,open,setOpen,send:dispatch,target,focusRequest,preview}:PanelProps) {
  const active=busy(s)
  const occupied=active||!!s.background
  const learning=s.phase==='learning'&&s.settings.remote&&s.learningInteractive===true
  const [view,change]=useState<View>('home')
  const [left,move]=useState(false)
  const [manual,showManual]=useState(false)
  const [filter,setFilter]=useState('')
  const [question,type]=useState('')
  const [notice,report]=useState('')
  const [copyState,setCopyState]=useState<'pending'|'failed'>()
  const copyId=useRef(0)
  const [draft,edit]=useState<Record<string,string>>({})
  const [reviewed,markReviewed]=useState<UiState['reviewRequest']>()
  useLayoutEffect(()=>{if(!s.connected)markReviewed(undefined)},[s.connected])
  const [instance,advance]=useReducer((n:number)=>n+1,0)
  const controller=useRef<FormCommand>(null)
  const receiptControls=useRef<ReceiptControls>(null)
  const hourInput=useRef<HTMLInputElement>(null)
  const insightControls=useRef<InsightControls>(null)
  const insight=!!s.insights&&!active&&s.connected
  const pendingReport=useRef('')
  useLayoutEffect(()=>{
    if(!s.connected||s.phase==='error'){pendingReport.current='';return}
    if(!insight||!pendingReport.current)return
    const request=pendingReport.current
    pendingReport.current=''
    insightControls.current?.request(request)
  },[insight,s.activityReport,s.connected,s.phase])
  const serviceControls=useRef<ServiceControls>(null)
  const selected=s.skills.find(skill=>skill.id===s.selected)
  const send=useCallback((cmd:UiCommand)=>{
    if(['reset','select','forget'].includes(cmd.kind))edit({})
    // A new question invalidates a pending confirmation, never an unrelated typed field.
    if(['ask','question','reset','select','forget','service','fieldsGuide','clearServices','contextHelp','memory','insights'].includes(cmd.kind))advance()
    if((cmd.kind==='ask'||cmd.kind==='question')&&selected&&s.settings.remote){
      const text=cmd.text
      const edits=selected.fields.filter(f=>Object.hasOwn(draft,f.id)).map(f=>({
        field:f.id,filled:!!draft[f.id].trim()&&(f.kind!=='select'||!!f.choices?.includes(draft[f.id])),
        ...(f.kind==='select'&&(selected.workflow==='estimate'||selected.workflow==='filter')&&
          draft[f.id]===keptMenuChoice(text,f.choices,f.label)?{kept:true as const}:{})
      }))
      if(edits.length)cmd={...cmd,draft:{id:selected.id,version:selected.version,edits}}
    }
    dispatch(cmd)
  },[dispatch,draft,selected,s.settings.remote])
  const [size,resize]=useState(viewport)
  const [recheck,review]=useState<string>()
  const [hintIgnored,silence]=useState(false)
  const input=useRef<HTMLTextAreaElement>(null)
  const scroll=useRef<HTMLDivElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const keyboard=useRef(false)
  const lastFocus=useRef(0)
  const deferred=useRef('')
  const english=s.settings.language==='en'
  const t=useMemo<Translate>(()=>(z,e)=>english?e:z,[english])
  const large=s.settings.large
  const showPrefs=view==='settings'
  const receipt=!!s.receipt&&s.phase==='success'
  const detail=!!selected&&!active&&view==='home'&&!receipt
  const offering=!!s.focus&&s.settings.remote&&s.phase!=='error'
  const candidate=s.locator
  const locate=view==='home'&&s.connected&&s.settings.remote&&(s.phase==='idle'||s.phase==='ready')&&
    !s.selected&&!s.receipt&&!s.handoff&&candidate?.label.trim()&&candidate.key.trim()
    ?()=>send({kind:'locate',key:candidate.key}):undefined
  const help=view==='home'&&s.connected&&s.settings.remote&&!s.handoff&&!selected&&!receipt&&(learning||!active)?s.siteHelp:undefined
  const showSetup=!showPrefs&&!occupied&&s.connected&&(view==='setup'||(!help&&!selected&&!s.skills.length&&!receipt&&!s.handoff&&!offering&&!locate))
  const child=insight||detail||showPrefs||view==='setup'
  const hint=s.hint&&!hintIgnored&&s.settings.hints&&!occupied
  const settingsLabel=t('助手设置','Settings')
  const title=insight?t('本站求助记录','Site insights'):showPrefs?settingsLabel:detail?t('操作详情','Task details'):view==='setup'?t('学习网站','Learn site'):'Relay'
  const currentKey=selected?instance+'-'+detailsKey(selected)+(selected.workflow||selected.referenceChoices?'-'+(s.choiceRevision??''):''):''
  const identity=selected&&s.settings.remote?JSON.stringify([selected.id,selected.version,selected.status]):''
  const fieldValues=selected?JSON.stringify(selected.fields.map(f=>[f.id,f.value])):''
  const previous=useRef<{identity:string;values:Record<string,string|undefined>;revision?:number}>({identity:'',values:{}})
  const common={s,t,send}
  const suggestion=suggestedTask(s,filter)
  const verified=learning&&!selected&&!s.handoff&&!receipt?suggestion:undefined
  const badge=verified&&taskBadge(verified,t,s.settings.remote)
  const featured=help&&!active&&!locate&&!showSetup&&(suggestion?.workflow||referenceShortcuts(s,filter).length)?suggestion:undefined
  const services=help?<SiteHelp {...common} key={JSON.stringify([instance,s.phase,s.site,s.title,s.canLearn,help.source,help.reviewed,help.services.map(item=>item.key),!!s.background])} help={help} controller={serviceControls}/>:null
  const earlyHelp=verified?<>
    <button className="available-task" onClick={()=>send({kind:'select',id:verified.id})}
      aria-label={badge+' · '+verified.title}>
      <FileCheck2/><span>{badge}<b dir="auto">{verified.title}</b></span><ChevronRight/>
    </button>
    {services}
  </>:services
  const prefsState=s.background&&!active?{...s,phase:'learning' as const}:s
  const pending=s.phase==='asking'
  const connecting=!s.connected&&/^正在连接本机/.test(s.message)
  useLayoutEffect(()=>{
    if(!open)return
    const command=preview?.(s,view)
    if(command)dispatch(command)
  },[preview,open,s,view,dispatch])
  const summary=open&&view==='home'&&contextReady(s)?s.contextHelp?.summary:undefined
  useLayoutEffect(()=>{
    setCopyState(undefined)
    return ()=>{copyId.current++}
  },[summary,preview])
  useEffect(()=>{if(s.focus)setFilter('')},[s.focus])
  useEffect(()=>{
    if(!deferred.current)return
    if(s.phase==='error'&&!s.settings.remote&&/Codex/i.test(s.message)){
      const unsent=deferred.current
      type(current=>current||unsent)
      report(t('未发送给模型。允许页面理解后，按回车重新发送。','Not sent to the model. Enable Codex, then press Enter to resend.'))
    }
    deferred.current=''
  },[s,t])
  useEffect(()=>{
    const update=()=>resize(viewport())
    window.addEventListener('resize',update)
    return ()=>window.removeEventListener('resize',update)
  },[])
  useEffect(()=>{
    if (!s.hint) { silence(false); return }
    if (open||occupied||hintIgnored) return
    const timer=window.setTimeout(()=>{ silence(true);send({kind:'dismiss'}) },8500)
    return ()=>window.clearTimeout(timer)
  },[s.hint,hintIgnored,occupied,open,send])
  useEffect(()=>{
    if(active||receipt||s.phase==='stopped'||s.phase==='error') { change('home'); review(undefined) }
  },[active,receipt,s.phase])
  useLayoutEffect(()=>{
    const prior=previous.current
    const update=s.inputUpdate
    const values=Object.fromEntries(selected?.fields.map(f=>[f.id,f.value])??[])
    if(!identity||identity!==prior.identity||receipt){
     edit({})
     showManual(false)
    }else{
     const reply=!!update&&prior.revision!==update.revision
     const changed=new Set(reply?update.fields:[])
     edit(all=>Object.fromEntries(Object.entries(all).filter(([key])=>
       Object.hasOwn(values,key)&&!changed.has(key)&&(reply||prior.values[key]===values[key]))))
    }
    previous.current={identity,values,revision:update?.revision}
  },[identity,receipt,fieldValues,s.inputUpdate?.revision])
  useLayoutEffect(()=>{
    if (scroll.current)scroll.current.scrollTop=0
  },[view,currentKey,s.phase,open,!!s.handoff,s.locator?.key,insight])
  useLayoutEffect(()=>{
    if(!keyboard.current&&focusRequest===lastFocus.current) return
    if(open&&connecting) return
    lastFocus.current=focusRequest
    keyboard.current=false
    if(open)(input.current??scroll.current?.querySelector('button'))?.focus({preventScroll:true})
    else trigger.current?.focus({preventScroll:true})
  },[open,focusRequest,connecting])
  useEffect(()=>{
    if (!notice) return
    const timer=window.setTimeout(()=>report(''),6500)
    return ()=>window.clearTimeout(timer)
  },[notice])
  function back(){
    if(insight){send({kind:'insights',action:'close'});return}
    if(view!=='home'){change('home');review(undefined);return}
    if(!active)send({kind:'reset'})
  }
  function fold(focus=false){
    keyboard.current=focus
    setOpen(false)
    pendingReport.current=''
    if(hint){silence(true);send({kind:'dismiss'})}
  }
  function reveal(focus=false){
    keyboard.current=focus
    setOpen(true)
    if(!s.connected)send({kind:'refresh'})
  }
  function togglePrefs(){
    change(showPrefs?'home':'settings')
    review(undefined)
  }
  function learn(id?:string){ review(id);change('setup') }
  function onKey(event:KeyboardEvent) {
    if(event.nativeEvent.isComposing)return
    if(event.key==='Escape'){
      if(event.target instanceof HTMLSelectElement)return
      event.preventDefault()
      if(insight||view!=='home')back()
      else fold(true)
    }else if(occupied && (event.ctrlKey||event.metaKey)&&event.key==='.'){
      event.preventDefault()
      send({kind:'stop'})
    }
  }
  function context(action:ContextAction){
    if(view!=='home'||!contextReady(s)){
      report(t('请先返回助手首页查看当前建议。','Return home to review the current suggestion.'));return
    }
    if(action==='monthExport'){
      const command=monthExportPreview(s)
      if(command)send(command)
      else report(t('当前没有可预览的本月导出建议。','No export suggestion for this month is available.'))
      return
    }
    if(action==='habit'||action==='habit2'||action==='habit3'){
      const task=usualTask(s,action==='habit'?0:action==='habit2'?1:2)
      if(task&&!s.contextHelp)send({kind:'select',id:task.id})
      else report(t('当前没有可预览的常办事项。','No usual task available to preview.'))
      return
    }
    if(action!=='request'&&!s.contextHelp){
      if(action==='continue')send({kind:'contextHelp',action:'request'})
      else report(t('当前没有待处理的建议。','No active suggestion.'))
      return
    }
    if(action==='handoff'){
      if(!summary||copyState==='pending')return
      const id=++copyId.current
      setCopyState('pending')
      void copyContext(summary,()=>id===copyId.current,send).then(ok=>{
        if(ok===undefined||id!==copyId.current)return
        setCopyState(ok?undefined:'failed')
        if(ok)report(t('交接摘要已复制，未发送。','Summary copied. Nothing sent.'))
      })
      return
    }
    copyId.current++
    setCopyState(undefined)
    send({kind:'contextHelp',action})
  }
  function manage(input:string){
    if(active||s.activityEnabled===undefined){
      report(t('当前无法查看本站记忆。','Site memory is unavailable here.'));return
    }
    pendingReport.current=input
    change('home')
    send({kind:'memory',action:'open'})
  }
  function ask(){
    const text=calendarQuestion(question.trim().replace(/\r\n?/g,'\n').replace(/\t/g,' '),selected?.fields)
    if (!text||!s.connected) return
    if(text.length>320||hasSecret(text)||text.includes('\n')&&hasSecret(text.replace(/\s+/gu,''))){
      report(t('请输入 320 字以内的公开内容，不要包含联系方式、密码或验证码。','Use up to 320 characters of public text. Leave out contact details, passwords and codes.'))
      return
    }
    if(s.downloadToCheck&&s.phase==='error'&&/^(?:请|帮我|please )?(?:在文件夹中显示|显示下载的文件|定位下载文件|show in folder|show downloaded file)[。！!.]?$/iu.test(text)){
      report('');type('');send({kind:'showDownload'});return
    }
    if(receipt&&s.receipt?.source&&/^(?:请|帮我|please )?(?:标出原文|在网页上标出原文|在原页标出|把原文标出来|给我看原文|show source|highlight source|show original)[。！!.]?$/iu.test(text)){
      report('');type('');send({kind:'revealResult'});return
    }
    if(insight){
      if(insightControls.current?.request(text)){report('');type('')}
      else report(t('这里可以说“刷新企业视角”或“返回助手”。','Try “Refresh insights” or “Back to assistant”.'))
      return
    }
    const meter=view==='home'?meterIntent(s,text,meterDraft(hourInput.current)):undefined
    if(meter!==undefined){
      if(!meter){report(t('请先预览费用明细，时长可填 1 到 8760 的整数。','Preview cost details first. Enter 1 to 8760 whole hours.'));return}
      report('');type('');send(meter);return
    }
    if(detail&&confirmationQuestion(text)){
      type('')
      report(t('还没有执行。请核对预览，确定后再点确认。','Nothing ran. Review the preview and confirm when ready.'))
      return
    }
    const reportAction=reportIntent(text)
    if(reportAction){
      type('')
      report(detail&&selected?.workflow==='report'&&controller.current?.request(reportAction)?'':
        t('请先打开可用的报表任务，核对统计周期。','Open an available report task and review the period first.'))
      return
    }
    if(activityIntent(text)){
      report('');type('');manage(text);return
    }
    const next=contextIntent(text)??(view==='home'?habitOrdinal(s,text):undefined)
    if(next){
      report('');type('');context(next);return
    }
    if(!active&&/^(?:请|麻烦|please\s+)?(?:打开|显示|查看|进入|open )?(?:本机)?(?:企业视角|服务分析|企业分析|企业后台|analytics|enterprise insights)[。！!.]?$/iu.test(text)){
      type('');openEnterprise();return
    }
    if(!active&&/^(?:请|麻烦|please\s+)?(?:(?:打开|显示|查看|进入)?(?:本机)?(?:本站记录|求助记录)|(?:(?:open|show|view) )?(?:local |service |enterprise )?insights)[。！!.]?$/iu.test(text)){
      pendingReport.current=/求助记录/.test(text)?'查看求助记录':''
      report('');type('');change('home');send({kind:'insights',action:'open'});return
    }
    if(verified&&/^(?:请|please )?(?:查看可代办操作|show verified task)[。！!.]?$/i.test(text)&&
       !(verified.taskKind==='reference'&&text.includes('可代办'))){
      type('');report('');send({kind:'select',id:verified.id})
      return
    }
    const fields=fieldsIntent(text)
    const menu=detail&&s.settings.remote&&menuReply(text,selected?.fields)
    if(fields==='start'&&!menu&&(candidate||!serviceControls.current)){
      const command=locate&&candidate&&fieldsCommand(s,candidate.key,'locator')
      type('')
      if(command){report('');send(command)}
      else report(t('当前没有可逐项指引的表单。','No field guide is available here.'))
      return
    }
    if(serviceControls.current?.request(text)){
      report('');type('')
      return
    }
    if((s.phase==='learning'||s.background)&&
        (onceIntent(text)||/^(?:请|麻烦|please\s+)?(?:开始学习|自主学习|继续学习|学习本站|熟悉一下这里|学习这个网站|学习网站|只学这一项|补学这一项|复验|开始复验|重新检查|learn|start learning|learn (?:this )?site|learn more|learn this task|recheck)[。！!.]?$/i.test(text))){
      type('')
      report(t('已经在学习，可以直接提问。','Practice is in progress. You can ask a question now.'))
      return
    }
    if(/^(?:查看|展开|打开|收起|隐藏)最近操作$|^(?:show|view|hide) recent steps$/i.test(text)){
      const recent=scroll.current?.querySelector<HTMLDetailsElement>('.recent-steps')
      if(recent){
        recent.open=!/^(?:收起|隐藏|hide)/i.test(text)
        recent.scrollIntoView({block:'nearest'})
        report('')
      }else report(t('当前没有可查看的操作记录。','No recent steps here yet.'))
      type('')
      return
    }
    if(s.background&&!active){
      const word=text.normalize('NFKC').trim().toLowerCase().replace(/[。!]+$/u,'').replace(/^(?:请|please\s+)/u,'')
      const kind=/^(?:暂停后台学习|pause background learning)$/.test(word)?'pause':
        /^(?:继续后台学习|resume background learning)$/.test(word)?'resume':
        /^(?:停止后台学习|stop learning|stop background learning)$/.test(word)?'stop':undefined
      if(kind){type('');report('');send({kind});return}
    }
    const pointer=pointerIntent(text)
    const done=s.guide?.pointOnly&&s.guide.total>1&&fields==='next'
    const control:UiCommand|undefined=(pointer==='found'||done)&&s.phase==='guiding'&&s.guide?.pointOnly
      ?{kind:'next'}:occupied&&!(detail&&formIntent(text)==='cancel')?taskCommand(text):undefined
    if(s.phase==='paused'&&control?.kind==='next'){
      type('');report(t('请先继续指引。','Resume the guide first.'));return
    }
    if(active&&!learning&&!control&&!displayIntent(text)&&!consentIntent(text)){
      report(s.phase==='learning'
        ?t('内容已保留。输入框提示可以提问后，再点发送。','Draft kept. Send it when the question box is ready.')
        :t('任务还在进行，内容已保留。完成后再发送，也可以先暂停或停止。','Your draft is saved here. Send it after the task finishes, or pause or stop the task.'))
      return
    }
    report('')
    type('')
    // A typed stop must close the same in-page gate as the button, before the host replies.
    if(control&&(control.kind!=='next'||s.phase==='guiding')){send(control);return}
    if(pointer==='locate'&&candidate&&!detail){
      if(locate)locate()
      else report(s.settings.remote?t('请先在当前页面重新提问。','Ask again on the current page.'):
        t('请先开启「允许 Codex 理解页面」，再重新提问。','Turn on “Use Codex for this site”, then ask again.'))
      return
    }
    if(menu){
      send({kind:'ask',text})
      return
    }
    const once=onceIntent(text)
    if(once){
      if(!temporaryPractice(s)){
        report(s.canLearn?t('本站已允许练习。打开学习面板即可开始。','Site practice is already enabled. Open the learning panel to start.'):
          t('请在目标页点击工具栏的 Relay 图标。','Click Relay in the toolbar on the page you want to use.'))
        return
      }
      if(!s.settings.remote){
        if(!showSetup)change('settings')
        report(t('先开启「允许 Codex 理解页面」，再重新发起。','Turn on “Use Codex for this site”, then request a lesson again.'))
        return
      }
      const skill=showSetup&&recheck&&s.skills.some(item=>item.id===recheck)?recheck:undefined
      const focused=!showPrefs&&!receipt&&!s.handoff&&offering
      if(once==='focused'&&!focused||once==='recheck'&&!skill||showSetup&&recheck&&!skill){
        report(t('请先打开要补学或复验的操作。','Open the task you want to learn or recheck first.'))
        return
      }
      const cmd=practiceCommand(s,skill?{skill}:focused?{focused:true}:{})
      if(cmd)send(cmd)
      return
    }
    const permission=consentIntent(text)
    if(permission){
      change('settings')
      if(scroll.current)scroll.current.scrollTop=0
      if(permission==='remote')requestAnimationFrame(()=>{
        scroll.current?.querySelector<HTMLInputElement>('.prefs .consent input[role=switch]')?.focus()
      })
      report(occupied&&permission==='remote'&&s.settings.remote?
        t('关闭“允许 Codex 理解页面”会立即停止本站任务。','Turn off “Use Codex for this site” to stop its tasks immediately.'):
        occupied?t('任务中仅可关闭 Codex 访问。','You can only turn off Codex access during a task.'):
        permission==='site'?t('点击本站授权按钮，在浏览器窗口中确认。','Use the site access button to confirm in the browser.'):
        permission==='vision'?(s.settings.vision||!visionAccessHint(s,t)?t('请手动切换“允许视觉理解”。','Toggle “Allow screen analysis” in Settings.'):''):
          t('请阅读数据用途，再切换“允许 Codex 理解页面”。','Review how the data is used, then toggle “Use Codex for this site”.'))
      return
    }
    if(!active&&!child&&!receipt){
      const lookup=referenceIntent(text,referenceShortcuts(s,filter))
      if(lookup===null){report(t('请按快捷区显示的序号预览，更多资料可在任务中查看。','Use a number shown in the shortcuts. Open the task for more choices.'));return}
      if(lookup){send(lookup);return}
    }
    const intent=selected?.referenceChoices&&/^(?:确认查阅|confirm lookup)[。.!！]?$/iu.test(text.trim())?'confirmRun':
      selected?.workflow==='plan'&&/^(?:确认核对|confirm check)[。.!！]?$/iu.test(text.trim())?'confirmRun':formIntent(text)
    if(intent&&detail){
      if(controller.current?.request(intent))return
      if(intent==='cancel'){back();return}
      if(intent.startsWith('confirm')){
        report(selected?.workflow?t('请先选择「帮我办一次」，核对条件后再确认。','Choose Run once and review the conditions first.'):t('请先选择代办或指引，核对本次操作后再确认。','Choose Run or Guide and review this task before confirming.'))
        return
      }
      if(!s.settings.remote){
        change('settings')
        report(selected?.workflow?t('请先允许 Codex 理解页面。','Enable Codex before running this task.'):t('指引或代办需先允许 Codex 理解页面。','Enable Codex for this site before asking for help with a task.'))
        return
      }
      if(intent==='run'||intent==='guide'){
        report(t('请等当前任务结束，或重新检查这项操作。','Wait for the current task or recheck this task first.'))
        return
      }
    }
    const ordinal=text.trim().match(/^(?:请|帮我|please )?(?:选择|打开|查看|选|open |choose )(?:第)?([一二两三四五六七八九十]|\d+)(?:个|项|条)?(?:服务|操作)?[。.!！]?$/iu)
    if(ordinal&&!active&&!child&&!receipt&&s.skills.length){
      if(scroll.current?.querySelector('.other-skills:not([open])')){
        report(t('请先展开已学操作，再选择序号。','Open saved tasks first, then choose a task number.'))
        return
      }
      const n=Number(ordinal[1])||'零一二三四五六七八九十'.indexOf(ordinal[1].replace('两','二'))
      const {suggestion,list}=visibleSkills(s,filter)
      const item=(suggestion?[suggestion,...list]:list)[n-1]
      if(item)send({kind:'select',id:item.id})
      else report(t('列表中没有这一项，请检查序号。','Check the task number in this list.'))
      return
    }
    const local=displayIntent(text)
    if(occupied&&(local?.action==='language'||local?.action==='large')){
      report(t('请在当前任务结束后切换。','Change this after the current task.'))
      return
    }
    if(!local){
      change('home')
      deferred.current=s.settings.remote?'':text
      send({kind:'ask',text})
      return
    }
    switch(local.action){
      case 'preferences': change('settings');break
      case 'directory':
        if(occupied)report(t('请先完成或停止当前任务，再换网站。','Finish or stop the current task before switching sites.'))
        else send({kind:'directory'})
        break
      case 'return': back();break
      case 'collapse': fold(true);break
      case 'left': move(local.enabled);break
      case 'language': send({kind:'configure',settings:{language:local.language}});break
      case 'large': send({kind:'configure',settings:{large:local.enabled}});break
      case 'filter': change('home');if(detail)send({kind:'reset'});setFilter(local.filter);break
      case 'saved':case 'explanation':case 'activity': {
        const selector=local.action==='saved'?'.other-skills':local.action==='explanation'?'.explanation':'.timeline'
        const log=scroll.current?.querySelector<HTMLDetailsElement>(selector)
        if(log){
          if(local.enabled){
            const parent=log.parentElement?.closest('details')
            if(parent)parent.open=true
          }
          log.open=local.enabled
          log.querySelector('summary')?.scrollIntoView({block:'nearest'})
        }else if(local.action==='saved'&&s.skills.length&&!active){
          change('home')
          if(detail||receipt)send({kind:'reset'})
          setFilter('')
        }else report(local.action==='activity'?t('当前没有可查看的学习记录。','No activity on this screen yet.'):
          local.action==='saved'?t('本站还没有已学操作。','No saved tasks for this site yet.'):
          t('当前没有可展开的 AI 说明。','No extra AI explanation is available.'))
        break
      }
      case 'manual': {
        if(!selected||active){report(t('请先选择本站的一项服务。','Choose a task first.'));break}
        change('home');showManual(local.enabled)
        break
      }
      case 'copyResult': {
        if(receiptControls.current)receiptControls.current.copy()
        else report(t('请在已核对的结果页复制。','Open a verified result before copying it.'))
        break
      }
      case 'changeInputs': {
        const item=receiptTask(s)
        if(item){
          change('home')
          send({kind:'select',id:item.id})
        }else report(t('请先选择一项已验证的操作。','First choose a verified task.'))
        break
      }
      case 'copy': {
        if(!s.handoff) {send({kind:'help'});break}
        void copyText(s.handoff).then(ok=>report(ok?t('求助摘要已复制','Summary copied'):t('请选中摘要手动复制。','Select the summary to copy it.')))
      }
    }
  }
  const position=placement({...size,left,large,folded:!open},target)
  const tight=position.height<555&&!!s.guide&&!showPrefs
  const genericPrompt=/^(还需要填写|Please fill in |核对条件后|Check these values)/i.test(s.prompt??'')
  const editing=selected&&Object.keys(draft).length>0&&genericPrompt
  const gaps=editing?selected.fields.filter(f=>f.required&&!(draft[f.id]??f.value)?.trim()).map(f=>f.label):[]
  const workflowPrompt=selected?.workflow&&(genericPrompt||/^(?:请核对条件，再选择「帮我办一次」。|Review the values before running\.)$/.test(s.prompt??''))
  const feedback=workflowPrompt?{...s,prompt:undefined}:editing?{...s,prompt:gaps.length?t('还需要填写'+gaps.join('、'),'Please fill in '+gaps.join(', ')):
    t('核对条件后，选择「指给我看」或「帮我办一次」。','Check these values, then choose Guide or Run.')}:s
  const hintText=hint?t('卡在这里了？','Need help?'):null
  const launcherText=active?(s.phase==='paused'?t('已暂停','Paused'):s.guide?t('继续指引','Guide'):s.phase==='learning'?t('学习中','Learning'):t('操作中','Working')):s.background?(s.background.paused?t('已暂停','Paused'):t('学习中','Learning')):hintText||'Relay'
  const dx=position.gap
  const style={ [position.left?'left':'right']:dx,[position.top?'top':'bottom']:dx,width:open?position.width:undefined,
    maxWidth:position.width,maxHeight:position.height }
  const sub=s.site||location.hostname
  const priority=!!s.contextHelp||!!(s.activityEnabled&&s.habit)
  const continuation=view==='home'&&!s.meter?.review&&<ContextHelp {...common} act={context} manage={()=>manage('本站记忆')}
    manualCopy={copyState==='failed'} copying={copyState==='pending'}/>
  return <div className={'relay'+(large?' large':'')+(open?' open':' folded')+(tight?' tight':'')} lang={english?'en':'zh-CN'} dir="ltr" style={style}>
    {!open?<div className="launcher">
      <button ref={trigger} onClick={e=>reveal(e.detail===0)} aria-label={t('打开 Relay 助手','Open Relay')} aria-expanded={false}>
        <Brand/><span aria-live="polite">{launcherText}</span>{occupied&&s.phase!=='paused'&&(active||!s.background?.paused)&&<LoaderCircle className="spin" size={14}/>}
      </button>
      {occupied&&<TaskActions {...common} compact/>}
      {hint&&<IconButton label={t('本次不再提示','Dismiss hint')} action={()=>{silence(true);send({kind:'dismiss'})}}><X/></IconButton>}
    </div>:<section className="panel" role="region" aria-label={t('Relay 网页助手','Relay browser assistant')} onKeyDown={onKey}>
      <header>
        {child?<IconButton label={t('返回','Back')} action={back}><ArrowLeft/></IconButton>:<Brand/>}
        <strong>{title}</strong>
        {!child&&<span className={'connection'+(s.connected?' connected':'')} title={s.connected?t('已连接本机','Connected'):t('本机未连接','Offline')}
          aria-label={s.connected?t('已连接本机','Connected'):t('本机未连接','Offline')} role="img"/>}
        <div className="tools">
          {!child&&s.connected&&<IconButton disabled={occupied} label={english?'切换到中文':'Switch to English'} action={()=>send({kind:'configure',settings:{language:english?'zh':'en'}})}><Languages/></IconButton>}
          {!child&&s.connected&&<IconButton disabled={occupied} label={large?t('恢复默认字号','Default text size'):t('大字显示','Large text')} pressed={large}
            action={()=>send({kind:'configure',settings:{large:!large}})}><span className="aa">Aa</span></IconButton>}
          {!showPrefs&&!insight&&<IconButton label={settingsLabel} action={togglePrefs}><Settings2/></IconButton>}
          <IconButton label={t('收起助手','Minimize')} action={()=>fold(true)}><Minus/></IconButton>
        </div>
      </header>
      <div className="scroll" ref={scroll}>
        <div className="stack content">
          {(!child||s.connected&&!occupied)&&<div className="domain"><Globe2/><span title={sub} dir="ltr">{sub}</span>
            {!occupied&&!insight&&<button className="link" onClick={openEnterprise}>{t('企业分析','Analytics')}<ArrowUpRight/></button>}
            {s.connected&&!occupied&&!insight&&<button className="link" onClick={()=>send({kind:'directory'})}
              title={t('在新标签页打开本机已学网站','Open saved sites in a new tab')}>
              {t('换网站','Switch sites')}<ArrowUpRight/>
            </button>}
          </div>}
          {connecting&&!showPrefs?<section role="status" className="work-head">
            <span className="work-icon"><LoaderCircle className="spin"/></span>
            <b>{t('正在连接本机助手','Connecting to Relay')}</b>
          </section>:!s.connected&&!showPrefs?<section className="offline stack" role="alert">
            <span className="work-icon"><CircleAlert/></span>
            <h2>{t('本机助手尚未连接','Local assistant offline')}</h2>
            <p>{s.message||t('启动 Relay 本机助手，再连接一次。','Start the local Relay assistant, then try again.')}</p>
            {s.detail&&<small>{s.detail}</small>}
            <button className="button primary" onClick={()=>send({kind:'refresh'})}><RefreshCw/>{t('重新连接','Reconnect')}</button>
          </section>:insight?<Insights state={s} send={send} controller={insightControls}/>:showPrefs?<Preferences {...common} s={prefsState} left={left} move={()=>move(!left)} manage={()=>manage('本站记忆')}/>:active?
          <Working {...common}>{earlyHelp}</Working>:<>
            {view==='home'&&<Metered {...common} hourInput={hourInput}/>}
            {receipt&&s.receipt?.metered===true&&<div className="next-help">
              <small>{t('收起助手后，可查看并关闭原站明细。','Minimize the assistant to view and close the cost breakdown on the page.')}</small>
              <button type="button" className="button" onClick={()=>fold(true)}>{t('收起助手，查看原站明细','Minimize to view cost details')}</button>
            </div>}
            {priority&&continuation}
            {!receipt&&<Feedback {...common} s={feedback} locate={locate} related={(key,mode)=>serviceControls.current?.related(key,mode)}/>}
            {locate&&!s.skills.length&&<Questions {...common}/>}
            <Handoff {...common}/>
            {featured&&s.contextHelp?.task?.id!==featured.id&&<SuggestedTask {...common} item={featured}/>}
            {services}
            {!receipt&&!showSetup&&!selected&&!s.handoff&&<RecentSteps {...common}/>}
            {help&&!s.skills.length&&!s.background&&<>
              {!locate&&<Questions {...common}/>}
              {!offering&&<button className="link" onClick={()=>learn()}><Compass/>{t('继续学习','Learn more')}</button>}
              <LearningLog {...common}/>
            </>}
            {receipt?<Receipt {...common} key={JSON.stringify(s.receipt)} controller={receiptControls}/>:showSetup?<>
              <GettingStarted {...common} skill={recheck}/>
              {s.settings.remote&&!recheck&&<Questions {...common}/>}
              {!s.skills.length&&s.progress&&<LearningLog {...common}/>}
            </>:selected?
              <SkillForm {...common} item={selected} key={currentKey} recheck={()=>learn(selected.id)}
                reviewed={reviewed} markReviewed={markReviewed}
                draft={draft} controller={controller} change={(field,value)=>edit(all=>({...all,[field]:value}))}
                manual={manual} showManual={showManual}/>:
              (s.skills.length>0&&<Library {...common} featured={featured} learn={()=>learn()} filter={filter} setFilter={setFilter}/>)}
            {!priority&&continuation}
          </>}
        </div>
      </div>
      {s.connected&&<footer>
        <BackgroundLearning {...common}/>
        {active&&<TaskActions {...common}/>}
        {notice&&<p role="status" className="note">{notice}</p>}
        <div className="composer">
          <textarea rows={1} aria-label={t('告诉 Relay 你想做什么','Tell Relay what you need')} value={question} ref={input} maxLength={600}
            placeholder={insight?t('可以说“刷新企业视角”','Try “Refresh insights”'):showPrefs?t('也可以直接说“打开大字”','Try “Large text”'):learning?t('现在就能问，例如“入口在哪？”','Ask now, e.g. “Where do I start?”'):
              active?t('可以说“停止”','Try “Stop”'):!s.settings.remote?t('允许 Codex 理解页面后即可提问','Enable Codex to ask about this page'):t('想做什么？直接告诉我','What can I help with?')}
            onKeyDown={e=>{
              if (e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229) {
                e.preventDefault()
                ask()
              }
            }}
            onChange={e=>type(e.currentTarget.value)}/>
          <IconButton label={t('发送','Send')} className="send" disabled={!question.trim()} action={ask}>
            {pending&&!question?<LoaderCircle className="spin"/>:<ArrowUp/>}
          </IconButton>
        </div>
        {!active&&!insight&&<div className="fine-print">
          <span>{s.settings.remote?(s.settings.vision?t('Codex · 文字与图像','Codex · Text & image'):t('Codex · 仅文字','Codex · Text only')):t('模型访问已关闭','Model access off')}</span>
          <button className="link" onClick={()=>{change('home');send({kind:'insights',action:'open'})}}>{t('本站记录','Site insights')}</button>
          <button className="link" onClick={()=>{change('home');send({kind:'help'})}}><Headphones/>{t('人工求助','Get help')}</button>
        </div>}
      </footer>}
    </section>}
  </div>
}
