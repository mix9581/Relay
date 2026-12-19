import {useImperativeHandle,useLayoutEffect,useRef,useState,type Ref} from 'react'
import {Check,ChevronDown,Copy,RefreshCw,ShieldCheck,Trash2} from 'lucide-react'
import {ActivityPanel,activityIntent} from './Activity.js'
import type {HelpTag,InsightAction,InsightRank,LocalEvent,LocalInsights} from '../shared/insights.js'
import type {UiCommand,UiState} from '../shared/protocol.js'
import {explicitRequest} from '../shared/task-commands.js'
import {busy,copyText,IconButton,type Translate} from './Common.js'

export type InsightControls={request:(input:string)=>boolean}

type Labels<K extends string>=Record<K,[string,string]>
const topics:Labels<LocalEvent['intent']>={
 iteration:['安排项目迭代','Plan a sprint'],testing:['执行测试与跟进缺陷','Run tests and track defects'],
 invoice:['办理发票','Invoicing'],billing:['查询账单与对账','Check and reconcile bills'],
 hiring:['安排招聘与面试','Recruitment and interviews'],signing:['办理签署与用印','Sign and seal documents'],
 metrics:['查看访问指标','View metrics'],export:['导出报表','Export a report'],
 product:['了解产品','Explore products'],cost:['查看费用','Check pricing'],document:['查阅文档','Read documentation'],
 service:['获取服务','Access a service'],lookup:['查询信息','Look up information'],filter:['筛选结果','Filter results'],
 start:['开始使用','Get started'],function:['使用功能','Use a feature'],other:['其他需求','Other request']
}
const problems:Labels<LocalEvent['difficulty']>={
 find:['找不到入口','Cannot find entry'],use:['不清楚操作方法','How to use it'],validation:['填写遇阻','Input issue'],
 repeat:['重复操作','Repeated steps'],accessible:['需要辅助','Needs assistance'],next:['不清楚下一步','Next step unclear'],other:['卡点待确认','Issue unclear']
}
const methods:Labels<LocalEvent['method']>={
 question:['问答','Answer'],shortcut:['快捷查阅','Reference shortcut'],point:['定位入口','Highlight'],guide:['逐步指引','Guide'],navigate:['打开页面','Navigate'],
 run:['代办','Run task'],handoff:['人工求助','Ask support']
}
const results:Labels<LocalEvent['outcome']>={
 entryOnly:['只找到入口','Entry identified only'],explained:['已提供说明','Explanation shown'],preview:['待核对条件','Preview shown'],pointed:['已标出入口','Entry shown'],
 arrived:['已到达页面','Page reached'],verified:['结果已核对','Result verified'],stopped:['已停止','Stopped'],
 unconfirmed:['结果未确认','Unconfirmed'],prepared:['已备好摘要','Summary ready']
}
const steps:Labels<LocalEvent['context'][number]>={
 open:['打开入口','Opened'],interact:['查看','Viewed'],filled:['填写','Filled'],selected:['选择','Selected'],
 invalid:['填写遇阻','Input issue'],back:['返回','Back'],ask:['提问','Asked']
}
function shortcut(state:UiState,tag?:HelpTag):{title:string;command:UiCommand}|undefined{
 if(!tag||!state.settings.remote)return
 if(tag.kind==='skill'){
  const match=state.skills.find(s=>s.id===tag.id&&s.status==='ready')
  if(match)return {title:match.title,command:{kind:'select',id:match.id}}
 }else if(tag.kind==='service'){
  const item=state.siteHelp?.services.find(s=>s.key===tag.id)
  if(item)return {title:item.title,command:{kind:'service',key:item.key,mode:'explain'}}
 }
}
function EventRow({row,t,time,topic}:{row:LocalEvent;t:Translate;time:Intl.DateTimeFormat;topic?:string}){
 const page=row.page==='home'?t('首页','Home'):/^page-[a-f0-9]{8}$/.test(row.page)?
  t('内页 ','Page ')+row.page.slice(5):t('页面已隐藏','Page hidden')
 const context=row.context.map(kind=>t(...steps[kind])).join(' › ')
 return <li className="ins-event">
  <small className="row"><span>{page}</span><time dateTime={new Date(row.at).toISOString()}>{time.format(row.at)}</time></small>
  <b><bdi>{row.intent==='export'||row.intent==='metrics'||row.intent==='document'?t(...topics[row.intent]):topic||t(...topics[row.intent])}</bdi> · {t(...problems[row.difficulty])}</b>
  <small>{context||t('没有近期操作','No recent steps')}</small>
  <span className="ins-result">{t(...methods[row.method])} → <span className={row.outcome==='verified'?'ins-verified':''}>{row.intent==='document'&&row.outcome==='verified'?t('已查阅资料','Reference checked'):t(...results[row.outcome])}</span>
   {!!row.corrections&&t(' · 纠偏 '+row.corrections+' 次',' · Corrections '+row.corrections)}
  </span>
 </li>
}

type Props={state:UiState;send:(c:UiCommand)=>void;controller?:Ref<InsightControls>}
export function Insights({state,send,controller}:Props){
 const data=state.insights
 if(!data||data.schema!==1||data.source!=='local')return null
 if(!state.activityReport)return <Support key={state.site} state={state} send={send} data={data} controller={controller}/>
 return <Reports key={state.site} state={state} send={send} data={data} controller={controller}/>
}
function Reports({state,send,data,controller}:Props&{data:LocalInsights}){
 const t:Translate=(zh,en)=>state.settings.language==='en'?en:zh
 const [business,show]=useState(!data.total||!!state.activityReport?.count)
 const child=useRef<InsightControls>(null),waiting=useRef('')
 useLayoutEffect(()=>{
  const input=waiting.current
  waiting.current=''
  if(input)child.current?.request(input)
 },[business])
 useImperativeHandle(controller,()=>({request(input){
  const q=explicitRequest(input)
  if(/^(?:返回助手|关闭企业视角|退出企业视角|close insights|back to assistant)$/.test(q)){
   send({kind:'insights',action:'close'});return true
  }
  if(/^(?:刷新|刷新企业视角|刷新记录|refresh(?: insights)?)$/.test(q)){
   send({kind:'insights',action:'refresh'});return true
  }
  if(/^(?:查看求助记录|求助记录|show help history|help history)$/.test(q)){show(false);return true}
  if(child.current?.request(input))return true
  if(Boolean(activityIntent(input))===business)return false
  if(business&&!/(?:求助|记录|快捷建议|高频问题|json|脱敏数据|history|insights|shortcut|issues|requests|recording)/.test(q))return false
  waiting.current=input
  show(!business)
  return true
 }}))
 return <>
  <div className="segment report-tabs" role="group" aria-label={t('统计范围','Report type')}>
   <button aria-pressed={business} onClick={()=>show(true)}>{t('业务行为','Business activity')}</button>
   <button aria-pressed={!business} onClick={()=>show(false)}>{t('求助记录','Help history')}</button>
  </div>
  {business?<ActivityPanel s={state} t={t} send={send} data={state.activityReport!} controller={child}/>:
   <Support state={state} send={send} data={data} controller={child}/>}
 </>
}
function Support({state,send,data,controller}:Props&{data:LocalInsights}){
 const en=state.settings.language==='en',t:Translate=(zh,english)=>en?english:zh
 const [pending,confirm]=useState<LocalInsights>()
 const [copied,setCopied]=useState<boolean>()
 const [message,report]=useState('')
 const cancel=useRef<HTMLButtonElement>(null)
 const history=useRef<HTMLDetailsElement>(null),ranking=useRef<HTMLElement>(null)
 const output=useRef<HTMLTextAreaElement>(null),notice=useRef<HTMLElement>(null)
 const submitted=useRef(false)
 const clearing=pending===data&&data.total>0
 const entries=data.events.slice(0,24),recommendations=data.recommendations.slice(0,3)
 const time=new Intl.DateTimeFormat(en?'en-US':'zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
 const allowed=state.connected&&!busy(state)
 const json=JSON.stringify(state.activitySandbox?{...data,source:'local-sandbox'}:state.activityDevelopment?{...data,source:'local-development'}:data,null,2)
 const copyToken=useRef(0)
 useLayoutEffect(()=>{
  setCopied(undefined)
  confirm(undefined)
  return ()=>{copyToken.current++}
 },[data])
 useLayoutEffect(()=>{
  if(clearing)cancel.current?.focus()
  if(copied===false){output.current?.focus();output.current?.select()}
  if(message||copied!==undefined)notice.current?.scrollIntoView({block:'nearest'})
 },[clearing,copied,message])
 function reset(){
  copyToken.current++
  setCopied(undefined);report('');confirm(undefined)
 }
 function action(action:InsightAction){
  reset()
  if(!allowed||action==='clear'&&(!clearing||submitted.current))return
  if(action==='clear')submitted.current=true
  send({kind:'insights',action})
 }
 function prepare(){
  reset()
  if(!data.total||!allowed){report(t('没有可清空的记录。','No records to clear.'));return}
  submitted.current=false
  confirm(data)
 }
 function preview(row?:InsightRank){
  reset()
  const item=shortcut(state,row?.tag)
  if(allowed&&item)send(item.command)
  else report(t('此建议在当前页面不可用。','This suggestion is unavailable on this page.'))
 }
 async function copy(){
  reset()
  const id=copyToken.current
  const success=await copyText(json)
  if(copyToken.current===id)setCopied(success)
 }
 useImperativeHandle(controller,()=>({request:(input:string)=>{
  const q=explicitRequest(input)
  if(/^(?:退出企业视角|关闭企业视角|返回助手|back to assistant|close insights)$/.test(q))action('close')
  else if(/^(?:开启(?:本站)?(?:求助记录|本机分析)|enable (?:local )?(?:insights|help history))$/.test(q))action('enable')
  else if(/^(?:关闭(?:本站)?(?:求助记录|本机分析)|停止记录|停止记录求助|disable (?:local )?(?:insights|help history)|stop recording)$/.test(q))action('disable')
  else if(/^(?:刷新|刷新企业视角|刷新记录|refresh(?: insights)?)$/.test(q))action('refresh')
  else if(/^(?:清空(?:本站)?求助记录|清空记录|clear (?:help )?history)$/.test(q))prepare()
  else if(/^(?:确认清空(?:求助记录)?|confirm clear)$/.test(q)){
   if(clearing)action('clear')
   else report(t('请先选择清空求助记录。','Choose Clear history first.'))
  }
  else if(clearing&&/^(?:取消|算了|cancel|never mind)$/.test(q))reset()
  else if(/^(?:复制(?:脱敏)?\s*json|复制脱敏数据|copy (?:redacted )?json)$/.test(q))void copy()
  else if(/^(?:查看|展开|收起)(?:最近求助|求助明细)$|^(?:show|hide) recent requests$/.test(q)){
   reset()
   if(history.current){
    history.current.open=!/^(?:收起|hide)/.test(q)
    history.current.scrollIntoView({block:'nearest'})
   }else report(t('还没有求助记录。','No requests yet.'))
  }else if(/^(?:查看快捷建议|查看高频问题|查看求助分布|show (?:shortcuts|common issues|request breakdown))$/.test(q)){
   reset()
   if(ranking.current)ranking.current.scrollIntoView({block:'start'})
   else report(t('还没有求助记录。','No requests yet.'))
  }else{
   const match=/^(?:(?:预览|查看)第?([一二两三123])(?:个|项)?快捷建议|preview shortcut ([123]))$/.exec(q)
   if(!match){reset();return false}
   const n=match[1]||match[2]
   preview(recommendations[(Number(n)||'零一二三'.indexOf(n.replace('两','二')))-1])
  }
  return true
 }}))
 return <section className="insights stack" aria-label={t('本机企业视角','Local support insights')}>
  <div className="ins-summary">
   <div className="row ins-tools">
    <span className="ins-local"><ShieldCheck/>{state.activitySandbox?t('本机隔离开发数据','Local sandbox data'):state.activityDevelopment?t('本机开发实测 · 非客户数据','Development run · No customer data'):t('本机真实记录','Local requests')}</span>
    <IconButton label={t('刷新企业视角','Refresh insights')} disabled={!allowed} action={()=>action('refresh')}><RefreshCw/></IconButton>
   </div>
   <h2 className="ins-total"><b>{data.total}</b><span>{t('次求助 · 近 '+data.days+' 天',(data.total===1?'request':'requests')+' in '+data.days+' days')}</span></h2>
   <small>{t('仅统计你在本机对本站的主动求助。记录分类和操作类型，省略原话、网址和输入值。','Only your requests here on this device. Stores categories and step types. Omits messages, URLs and input values.')}</small>
   <small>{t('最多保留 300 条。停止记录后仍可清空。','Up to 300 records. You can clear them after stopping.')}</small>
   <button className={'button mini'+(data.enabled?'':' primary')} disabled={!allowed} onClick={()=>action(data.enabled?'disable':'enable')}>
    {data.enabled?t('停止记录','Stop recording'):t('开启本站求助记录','Enable help history')}
   </button>
  </div>
  {!data.total?<section className="ins-empty">
   <h3>{t('还没有求助记录','No requests yet')}</h3>
   <p>{data.enabled?t('返回助手，试着提问或请我指路。再次打开这里，就能查看求助经过。','Return to the assistant and ask a question or request directions. Reopen here to see the steps.'):
    t('开启后，从下一次求助开始统计。记录只在本机保存。','Enable history to include future requests. Records stay on this device.')}</p>
  </section>:<>
   <section ref={ranking}>
    <h3>{t('求助分布','Request breakdown')}</h3>
    <small>{t('按用户求助次数排序。找到入口不代表业务已办完。','Ranked by request count. Finding an entry does not complete the task.')}</small>
    <ol className="ins-ranked">{data.frequent.map((r,i)=><li key={i}>
     <div className="ins-question"><b>{t(...topics[r.intent])}</b> · {t(...problems[r.difficulty])}</div>
     <b>{t(r.count+' 次',String(r.count))}</b>
    </li>)}</ol>
    <h3>{t('快捷操作建议','Suggested shortcuts')}</h3>
    {!recommendations.length?<small>{t('还没有可关联到具体入口或操作的求助。','No requests linked to a specific entry or task yet.')}</small>:
     <ol className="ins-ranked ins-shortcuts">{recommendations.map((r,i)=>{
      const item=shortcut(state,r.tag),label=r.tag?.kind==='skill'?t('预览','Preview'):t('看说明','Explain')
      return <li key={i}>
       <div><b dir="auto">{r.intent==='export'||r.intent==='metrics'?t(...topics[r.intent]):item?.title??t(...topics[r.intent])}</b>
        <small>{t('求助 '+r.count+' 次 · 结果已核对 '+r.verified+' 次','Requests '+r.count+' · Verified results '+r.verified)}</small>
        {!item&&<small>{t('当前页面不可用','Unavailable on this page')}</small>}
       </div>
       {item&&<button className="button mini" aria-label={label+' · '+item.title} disabled={!allowed} onClick={()=>preview(r)}>{label}</button>}
      </li>
     })}</ol>}
   </section>
   <details ref={history} className="ins-history" open>
    <summary>{t('最近求助','Recent requests')} · {entries.length}<ChevronDown/></summary>
    <ol>{entries.map((row,i)=><EventRow key={i} row={row} time={time} t={t} topic={shortcut(state,row.tag)?.title}/>)}</ol>
   </details>
  </>}
  <section className="ins-export">
   <h3>{t('本机数据接口','Local data export')}</h3>
   <small>{t('JSON 包含本站汇总和最近 24 条脱敏记录。复制后由你决定如何使用。','JSON includes site totals and up to 24 recent redacted records. You control where you share it.')}</small>
   <div className="row">
    <button className="button mini" onClick={()=>void copy()}>{copied?<Check/>:<Copy/>}{t('复制脱敏 JSON','Copy redacted JSON')}</button>
    {data.total>0&&<button className="link muted" disabled={!allowed||clearing} onClick={prepare}><Trash2/>{t('清空求助记录','Clear history')}</button>}
   </div>
   {clearing&&<div className="box" role="group" aria-label={t('确认清空范围','Review removal')}>
    <b>{t('清空本站 '+data.total+' 条求助记录？','Clear all '+data.total+' requests for this site?')}</b>
    <small>{t('清空后无法恢复。学习成果和记录开关保持不变。','This cannot be undone. Saved tasks and recording preferences stay unchanged.')}</small>
    <div className="actions">
     <button className="button" ref={cancel} onClick={reset}>{t('取消','Cancel')}</button>
     <button className="button danger" onClick={()=>action('clear')}>{t('确认清空','Confirm clear')}</button>
    </div>
   </div>}
   <small role="status" ref={notice}>{message||(copied===true?t('脱敏数据已复制。','Redacted data copied.'):copied===false?t('无法直接复制，请手动复制下方内容。','Select the content below and copy it manually.'):'')}</small>
   {copied===false&&<textarea className="ins-output" ref={output} readOnly aria-label={t('脱敏 JSON','Redacted JSON')} value={json}/>}
  </section>
 </section>
}
