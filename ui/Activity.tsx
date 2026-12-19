import {useImperativeHandle,useLayoutEffect,useRef,useState,type Ref} from 'react'
import {ChevronDown,ChevronRight,Copy,RefreshCw,ShieldCheck,Trash2} from 'lucide-react'
import {activities,facets,activityNames,facetNames,actionNames,type Activity,type ActivityReport} from '../shared/activity.js'
import {explicitRequest} from '../shared/task-commands.js'
import {busy,copyText,IconButton,type Common} from './Common.js'
import type {InsightControls} from './Insights.js'

export function activityIntent(input:string){
 const q=explicitRequest(input)
 if(/^(?:(?:查看|管理|打开|显示)?(?:本站记忆|业务分析|业务行为)|(?:show |open |manage )?(?:site memory|activity insights|business activity))$/.test(q))return 'open'
 if(/^(?:(?:开启|启用|允许)(?:本站)?记忆|enable (?:site )?memory)$/.test(q))return 'enable'
 if(/^(?:(?:关闭|停用|停止)(?:本站)?记忆|disable (?:site )?memory)$/.test(q))return 'disable'
 if(/^(?:(?:清除|清空)(?:本站)?记忆|clear (?:site )?memory)$/.test(q))return 'clear'
 if(/^(?:确认清除本站记忆|confirm clear site memory)$/.test(q))return 'confirm'
 if(/^(?:(?:复制|导出)(?:脱敏)?业务汇总|(?:copy|export) activity summary)$/.test(q))return 'copy'
 if(/^(?:(?:查看|展开)?(?:求助分析|用户反馈|问题反馈)|show (?:help analysis|user feedback))$/.test(q))return 'help'
 if(/^(?:(?:查看|展开)?(?:求助经过|求助上下文|求助前后|用户卡点经过)|show help journeys)$/.test(q))return 'journeys'
 if(/^(?:(?:查看|展开)?(?:办理|尝试)详情|show attempt details)$/.test(q))return 'history'
 if(/^(?:(?:查看|展开)?业务流程|按类型查看|show workflows|by activity)$/.test(q))return 'flows'
 if(/^(?:(?:查看|展开)?业务卡点|show bottlenecks)$/.test(q))return 'bottlenecks'
 if(/^(?:(?:查看|展开)?业务关联|show connections)$/.test(q))return 'links'
 if(/^(?:(?:查看|展开)?常办事项|show usual tasks)$/.test(q))return 'frequent'
}

// A session may include several attempts or none. Only the per-task help totals use this denominator.
function helpPriorities(rows:ActivityReport['help']['byActivity']){
 return rows.filter(r=>r.sessions>r.afterHelp)
  .map(({activity,sessions,afterHelp})=>({activity,unconfirmedSessions:sessions-afterHelp,helpSessions:sessions}))
  .sort((a,b)=>b.unconfirmedSessions-a.unconfirmedSessions||a.helpSessions-b.helpSessions||a.activity.localeCompare(b.activity))
  .slice(0,3)
}

// Recent attempts have no session key. Use a direct request as an example, never as a cause or count.
function helpExample(data:ActivityReport,activity:Activity){
 for(const [index,row] of data.history.entries()){
  if(row.activity!==activity||row.status==='verified'||!row.helped)continue
  const request=row.events.findLast(e=>e.actor==='person'&&e.kind==='help')
  if(request)return {index,facet:request.facet}
 }
}

const isLookup=(activity:Activity)=>activity==='articleSearch'||activity==='referenceLookup'
function groupedTotals(flows:ActivityReport['flows']){
 const totals={business:{started:0,verified:0},lookups:{started:0,verified:0}}
 for(const {activity,started,verified} of flows){
  const group=isLookup(activity)?totals.lookups:totals.business
  group.started+=started
  group.verified+=verified
 }
 return totals
}

// An explicit projection keeps new event fields, page keys and timestamps out of the clipboard.
export function activitySummary(data:ActivityReport,sandbox=false,development=false){
 return {
  schema:1,source:sandbox?'local-sandbox':development?'local-development':'local',days:data.days,count:data.count,
  totals:groupedTotals(data.flows),
  helpPriorities:helpPriorities(data.help.byActivity),
  ...(data.localRatings?.length?{localRatings:data.localRatings.map(({activity,facet,requests,solved,stuck})=>
   ({activity,facet,requests,solved,stuck}))}:{}),
  help:{requests:data.help.requests,sessions:data.help.sessions,handoffs:data.help.handoffs,
   byActivity:data.help.byActivity.map(({activity,requests,sessions,handoffs,afterHelp,afterHelpPerson,afterHelpAssistant})=>
    ({activity,requests,sessions,handoffs,afterHelp,afterHelpPerson,afterHelpAssistant}))},
  flows:data.flows.map(({activity,started,verified,person,assistant,review,left,unknown,helped,afterHelp,afterHelpPerson,afterHelpAssistant})=>
   ({activity,started,verified,person,assistant,review,left,unknown,helped,afterHelp,afterHelpPerson,afterHelpAssistant})),
  bottlenecks:data.bottlenecks.map(({activity,facet,reached,invalid,stalled,helped,left})=>
   ({activity,facet,reached,invalid,stalled,helped,left})),
  links:data.links.map(({first,next,count,total})=>({first,next,count,total})),
  frequent:data.frequent.map(({activity,count,person,assistant,days,months,periodic})=>({activity,count,person,assistant,days,months,periodic}))
 }
}

export function ActivityRemovalNotice({t,count}:Pick<Common,'t'>&{count:number}){
 return <>
  <b>{t('清除本站 '+count+' 条操作？','Clear '+count+' events for this site?')}</b>
  <small>{t('本页的求助和交接记录也会删除，无法恢复。独立的「求助记录」、本站记忆开关和已学操作不受影响。',
   'This permanently deletes the requests and handoffs shown here too. The separate Help history, site memory setting and saved tasks stay unchanged.')}</small>
 </>
}

export function ActivityPanel({s,t,send,data,controller}:Common&{data:ActivityReport;controller:Ref<InsightControls>}){
 const [pending,prepare]=useState<ActivityReport>()
 const [message,report]=useState('')
 const [manual,show]=useState(false)
 const area=useRef<HTMLElement>(null),notice=useRef<HTMLElement>(null)
 const cancel=useRef<HTMLButtonElement>(null),output=useRef<HTMLTextAreaElement>(null)
 const revision=useRef(0),submitted=useRef(false)
 const allowed=s.connected&&!busy(s)&&s.activityEnabled!==undefined
 const clearing=allowed&&pending===data&&data.count>0
 const summary=activitySummary(data,s.activitySandbox,s.activityDevelopment)
 const json=JSON.stringify(summary,null,2)
 const name=(id:Activity)=>t(activities[id],activityNames[id])
 const referenceResult=t('已核对公开资料','Public reference checked')
 const rate=(n:number,total:number)=>n+' / '+total
 const split=(person:number,assistant:number,total:number)=>t('本人 ','You ')+rate(person,total)+' · '+t('代办 ','Assistant ')+rate(assistant,total)
 const stamp=new Intl.DateTimeFormat(t('zh-CN','en-GB'),{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
 function reset(){revision.current++;prepare(undefined);report('');show(false)}
 useLayoutEffect(()=>{reset();return ()=>{revision.current++}},[data])
 useLayoutEffect(()=>{
  if(clearing)cancel.current?.focus()
  if(manual){output.current?.focus();output.current?.select()}
  if(message)notice.current?.scrollIntoView({block:'nearest'})
 },[clearing,manual,message])
 function change(action:'enable'|'disable'|'clear'){
  if(!allowed||action==='clear'&&(!clearing||submitted.current))return
  submitted.current=true
  reset()
  send({kind:'memory',action})
 }
 async function copy(){
  reset()
  const token=revision.current
  const ok=await copyText(json)
  if(token!==revision.current)return
  show(!ok)
  report(ok?t('已复制脱敏业务汇总。','Activity summary copied.'):t('请选中下方内容手动复制。','Select the summary below and copy it.'))
 }
 function remove(){
  reset()
  if(!data.count||!allowed){report(t('没有可清除的本站记忆。','No site memory to clear.'));return}
  submitted.current=false
  prepare(data)
 }
 function inspect(activity:Activity,example?:number){
  const selector=example===undefined?'[data-help-activity="'+activity+'"]':'[data-help-example="'+example+'"]'
  const row=area.current?.querySelector<HTMLElement>(selector)
  const section=row?.closest<HTMLDetailsElement>('details.ins-history')
  if(!row||!section)return
  section.open=true
  if(row instanceof HTMLDetailsElement)row.open=true
  const target=row.querySelector('summary')??row
  target.focus({preventScroll:true})
  target.scrollIntoView({block:'start'})
 }
 useImperativeHandle(controller,()=>({request(input){
  const intent=activityIntent(input)
  if(clearing&&/^(?:取消|算了|cancel|never mind)$/.test(explicitRequest(input))){reset();return true}
  if(!intent)return false
  if(intent==='copy'){void copy();return true}
  if(intent==='clear'){remove();return true}
  if(intent==='confirm'){
   if(clearing)change('clear')
   else report(t('请先选择清除本站记忆。','Choose Clear site memory first.'))
   return true
  }
  reset()
  if(intent==='disable'&&data.enabled&&allowed)change('disable')
  else if(intent==='enable'||intent==='disable'||intent==='open'){
   area.current?.scrollIntoView({block:'start'})
   area.current?.querySelector<HTMLButtonElement>('.memory-choice')?.focus({preventScroll:true})
  }else{
   const detail=area.current?.querySelector<HTMLDetailsElement>('[data-section="'+intent+'"]')
   if(detail){detail.open=true;detail.scrollIntoView({block:'start'})}
  }
  return true
 }}))
 const {business,lookups}=summary.totals
 const hasLookups=lookups.started>0
 return <section ref={area} className="insights stack" aria-label={t('业务行为','Business activity')}>
  <div className="ins-summary">
   <div className="row ins-tools">
    <span className="ins-local"><ShieldCheck/>{s.activitySandbox?t('本机隔离开发数据','Local sandbox data'):s.activityDevelopment?t('本机开发实测 · 非客户数据','Development run · No customer data'):t('本机真实记录 · 本站','Local records for this site')}</span>
    <IconButton label={t('刷新企业视角','Refresh insights')} action={()=>send({kind:'insights',action:'refresh'})}><RefreshCw/></IconButton>
   </div>
   {hasLookups?<>
    <small>{t('近 '+data.days+' 天 · 按尝试次数统计','Attempts in the last '+data.days+' days')}</small>
    {business.started>0&&<h2 className="ins-total"><b>{business.started}</b><span>{t(
     '次业务办理 · 已核实 '+business.verified+' 次',
     (business.started===1?'business task':'business tasks')+' · '+business.verified+' verified')}</span></h2>}
    <h2 className="ins-total"><b>{lookups.started}</b><span>{t(
     '次资料检索 · 已核实 '+lookups.verified+' 次',
     (lookups.started===1?'reference lookup':'reference lookups')+' · '+lookups.verified+' verified')}</span></h2>
    <small>{t('资料检索单独统计，核实资料不代表相关业务已办成。','Verifying a reference does not confirm completion of the task it describes.')}</small>
   </>:<h2 className="ins-total"><b>{business.started}</b><span>{t('次办理 · 近 '+data.days+' 天','attempts in '+data.days+' days')}</span></h2>}
   <b>{t('求助 '+data.help.requests+' 次 · '+data.help.sessions+' 个会话 · 交接 '+data.help.handoffs+' 次',
    data.help.requests+' requests in '+data.help.sessions+' sessions · '+data.help.handoffs+' handoffs')}</b>
   {summary.helpPriorities.length>0&&<section>
    <h3>{t('优先排查 · 求助后未确认完成','Review first · Completion unconfirmed after help')}</h3>
    <small>{t('按未确认数从多到少排列，分母为该业务的求助会话数。未确认不等于失败。',
     'Ranked by unconfirmed sessions out of all help sessions for each task. Unconfirmed does not mean failed.')}</small>
    <ol className="ins-ranked">{summary.helpPriorities.map(r=>{
     const example=helpExample(data,r.activity)
     const label=example?t('查看办理详情','View attempt'):t('查看求助分析','View help analysis')
     return <li key={r.activity}>
      <div>
       <button className="link" aria-label={name(r.activity)+' · '+label} onClick={()=>inspect(r.activity,example?.index)}>
        {name(r.activity)}<ChevronRight/>
       </button>
       {example&&<small>{t('近期办理示例 · 在「'+facets[example.facet]+'」求助','Recent attempt · Help requested at '+facetNames[example.facet])}</small>}
      </div>
      <b>{rate(r.unconfirmedSessions,r.helpSessions)}</b>
     </li>
    })}</ol>
   </section>}
   <small>{t('不同求助发起的办理分别统计。本人完成后重新选择或填写另算一次。常办业务按成功会话计数。仅浏览、求助或准备摘要不算办理。','Separate requests and new selections or inputs after completion count as separate attempts. Habits count successful sessions. Browsing, asking for help or drafting a summary alone do not count.')}</small>
   <small>{t('本站记忆在本机保存操作类型、步骤、时间、匿名页面标识及你主动选择的问题和反馈，用于续办、常办建议和统计。省略输入值和网址。','Site memory stores actions, steps, times, page keys and optional help topics and feedback on this device. Input values and URLs are omitted.')}</small>
   <small>{t('授权 120 天，最多保留近 120 天的 3000 条操作。停用后可单独清除。','Permission lasts 120 days. Up to 3,000 events from the last 120 days. Turning off keeps existing data until cleared or expired.')}</small>
   <div className="row">
    <button className="button mini memory-choice" disabled={!allowed||clearing} onClick={()=>change(data.enabled?'disable':'enable')}>
     {data.enabled?t('停用本站记忆','Disable site memory'):t('开启本站记忆','Enable site memory')}
    </button>
    {!!data.count&&<button className="link muted" disabled={!allowed||clearing} onClick={remove}><Trash2/>{t('清除本站记忆','Clear site memory')}</button>}
   </div>
   {clearing&&<div className="box" role="group" aria-label={t('确认清除范围','Review removal')}>
    <ActivityRemovalNotice t={t} count={data.count}/>
    <div className="actions">
     <button className="button" ref={cancel} onClick={reset}>{t('取消','Cancel')}</button>
     <button className="button danger" onClick={()=>change('clear')}>{t('确认清除本站记忆','Confirm clear site memory')}</button>
    </div>
   </div>}
  </div>
  <details className="ins-history" data-section="flows" open>
   <summary>{hasLookups?t('按类型查看','By activity'):t('业务流程','Workflows')}<ChevronDown/></summary>
   {!business.started&&!hasLookups?<small>{data.enabled?t('还没有可统计的办理记录。','No attempts recorded yet.'):t('记忆已关闭，开启后才会记录新的操作。','Memory is off. Enable it to record new activity.')}</small>:
    <small>{t('完成需有结果证据。未确认含进行中和未能核实的结果。','Completion requires evidence. Unknown includes ongoing and unverified outcomes.')}</small>}
   {data.flows.map(f=><div className="ins-event" key={f.activity}>
    <div className="row"><b>{name(f.activity)}</b><span className="ins-verified">{(isLookup(f.activity)?t('已核实 ','Verified '):t('已完成 ','Completed '))+rate(f.verified,f.started)}</span></div>
    {f.activity==='articleSearch'&&<small>{t('完成仅表示已核对到匹配的帮助文章。文中业务仍需另行办理。',
     'Completion confirms a matching article. Any task described in the article is separate.')}</small>}
    {f.activity==='referenceLookup'&&<small>{t('完成仅表示已核对原站公开资料。资料中描述的业务仍需另行办理。',
     'Completion confirms only that the site’s public reference was checked. Any task it describes is separate.')}</small>}
    <small>{split(f.person,f.assistant,f.started)}</small>
    <small>{t('待核对 ','Review ')+f.review} · {t('已离开 ','Left ')+f.left} · {t('未确认 ','Unknown ')+f.unknown}</small>
    <small>{t('曾求助 ','Asked for help ')+rate(f.helped,f.started)}{f.helped>0&&' · '+t('求助后完成 ','Completed after help ')+rate(f.afterHelp,f.helped)}</small>
    {f.helped>0&&<small>{t('求助后 · ','After help · ')+split(f.afterHelpPerson,f.afterHelpAssistant,f.helped)}</small>}
   </div>)}
  </details>
  <details className="ins-history" data-section="journeys">
   <summary>{t('求助经过','Help journeys')} · {data.journeys?.length??0}<ChevronDown/></summary>
   <small>{t('最近 12 次求助。前文取同一会话中临近的操作，之后只展示同一个问题的进展。','Last 12 requests. Prior steps are from the same session. Later steps must belong to that request.')}</small>
   {!data.journeys?.length&&<small>{t('还没有主动求助记录。','No requests yet.')}</small>}
   {data.journeys?.map((row,i)=>{
    const result=row.outcome==='verified'&&row.activity==='referenceLookup'?referenceResult:
     row.outcome==='verified'?(row.by==='assistant'?t('代办完成','Completed by assistant'):t('本人完成','Completed by user')):
     row.outcome==='review'?t('待核对','Review'):row.outcome==='noAttempt'?t('未观察到办理','No attempt seen'):
     row.outcome==='stopped'?t('未办完','Not completed'):t('结果未确认','Unconfirmed')
    const entry=t(facets[row.facet],facetNames[row.facet])
    const subsequent=row.after.filter(e=>e.kind!=='handoff')
    return <details className="ins-event" key={i}>
     <summary><span>{name(row.activity)} · {result}</span><time>{stamp.format(row.at)}</time></summary>
     <b>{t('求助时','At request')} · {entry}{/^[a-f0-9]{8}$/.test(row.page)&&' · '+t('页面 ','Page ')+row.page}</b>
     {row.before.length>0?<small>{t('求助前','Before')} · {row.before.map(step=>t(...actionNames[step.kind])+' '+t(facets[step.facet],facetNames[step.facet])).join(' → ')}</small>:
      <small>{t('没有可关联的前置操作','No related prior steps')}</small>}
     {row.handoff&&<small>{t('用户已准备交接摘要，未自动发送。','Handoff prepared. No automatic sending.')}</small>}
     {subsequent.length>0&&<ol>{subsequent.map((step,index)=><li key={index}><small>
      {step.actor==='assistant'?t('代办','Assistant'):t('本人','User')} · {t(...actionNames[step.kind])} · {t(facets[step.facet],facetNames[step.facet])}
     </small></li>)}</ol>}
     {row.activity==='articleSearch'&&row.outcome==='verified'&&<small>{t('已找到相关原文，文档描述的操作尚未核验。','Article found. The task it describes is unverified.')}</small>}
    </details>
   })}
  </details>
  <details className="ins-history" data-section="help">
   <summary>{t('求助分析','Help analysis')} · {data.help.requests}<ChevronDown/></summary>
   <small>{t('含只求助、未办理的会话。每项按该业务的求助会话计，跨业务的同一会话在顶部只计一次。','Includes help without an attempt. Each task uses its own help sessions. The total counts each session once across tasks.')}</small>
   <small>{t('同一会话和业务中，同页连续相同操作每分钟只计一次。交接单列，完成后再求助不算求助后完成。','Identical consecutive events on one page count once per minute per task and session. Handoffs are separate. Later requests cannot earn credit for earlier completions.')}</small>
   {!!data.localRatings?.length&&<section>
    <h3>{t('本机求助 · 用户反馈','Local help · User feedback')}</h3>
    <small>{t('按所选问题统计。用户说问题已解决，不能证明原站业务已办成。未反馈单列。','Counted per question. A self-reported resolution does not verify a task. Missing feedback is shown separately.')}</small>
    {data.localRatings.map(r=><div className="ins-event" key={r.activity+'-'+r.facet}>
     <b>{name(r.activity)} · {t(facets[r.facet],facetNames[r.facet])}</b>
     <small>{t('主动选题 ','Selected questions ')+r.requests} · {t('仍需帮助 ','Still stuck ')+r.stuck}</small>
     <small>{t('自述已解决 ','Reported solved ')+r.solved} · {t('未反馈 ','No feedback ')+(r.requests-r.solved-r.stuck)}</small>
    </div>)}
   </section>}
   {data.help.byActivity.map(r=><div className="ins-event" key={r.activity} data-help-activity={r.activity} tabIndex={-1}>
    <b>{name(r.activity)}</b>
    <small>{t('求助 '+r.requests+' 次 · '+r.sessions+' 个会话 · 交接 '+r.handoffs+' 次',
     r.requests+' requests in '+r.sessions+' sessions · '+r.handoffs+' handoffs')}</small>
    {r.sessions>0&&<><small>{t('求助后完成 ','Completed after help ')+rate(r.afterHelp,r.sessions)}</small>
     <small>{split(r.afterHelpPerson,r.afterHelpAssistant,r.sessions)}</small></>}
   </div>)}
  </details>
  <details className="ins-history" data-section="bottlenecks">
   <summary>{t('业务卡点','Bottlenecks')} · {data.bottlenecks.length}<ChevronDown/></summary>
   <small>{t('按到达该步骤的办理次数统计，各项可重叠。停留、回退或重试不等于失败。','Counts can overlap among attempts reaching each step. Pauses, backtracking and retries do not imply failure.')}</small>
   {data.bottlenecks.map(f=><div className="ins-event" key={f.activity+f.facet}>
    <b>{name(f.activity)} · {t(facets[f.facet],facetNames[f.facet])}</b>
    <small>{t('报错 ','Errors ')+rate(f.invalid,f.reached)} · {t('求助 ','Help ')+rate(f.helped,f.reached)}</small>
    <small>{t('停留、回退或重试 ','Paused, backtracked or retried ')+rate(f.stalled,f.reached)} · {t('离开 ','Left ')+rate(f.left,f.reached)}</small>
   </div>)}
  </details>
  <details className="ins-history" data-section="links">
   <summary>{t('业务关联','Connections')} · {data.links.length}<ChevronDown/></summary>
   <small>{t('前项完成后，同一会话 30 分钟内开始下一项的次数，占前项完成总次数。仅表示先后。','Next task started within 30 minutes in the same session, divided by all first-task completions. Sequence alone cannot establish cause.')}</small>
   {data.links.map(r=><div className="ins-event" key={r.first+r.next}><div className="row"><b>{name(r.first)} → {name(r.next)}</b><span>{rate(r.count,r.total)}</span></div></div>)}
  </details>
  <details className="ins-history" data-section="frequent">
   <summary>{t('常办事项','Usual tasks')} · {data.frequent.length}<ChevronDown/></summary>
   <small>{t('至少 3 个独立会话完成，覆盖至少 2 天。每个会话按首次核实的完成者归类，最多展示 3 项。','Three or more verified sessions across at least two days. The first verified completion determines who finished each session. Up to three tasks.')}</small>
   {!data.frequent.length&&<small>{t('尚无达到门槛的业务。','No task meets the threshold yet.')}</small>}
   {data.frequent.map(r=><div className="ins-event" key={r.activity}>
    <b>{name(r.activity)}</b><small>{t(r.count+' 个成功会话，分布在 '+r.days+' 天',r.count+' completions on '+r.days+' days')}{r.periodic&&t(' · 连续至少三个月',' · At least three consecutive months')}</small>
    <small>{split(r.person,r.assistant,r.count)}</small>
   </div>)}
  </details>
  {!!data.history.length&&<details className="ins-history" data-section="history">
   <summary>{hasLookups?t('尝试详情','Attempt details'):t('办理详情','Attempt details')} · {data.history.length}<ChevronDown/></summary>
   <small>{t(hasLookups?'最近 12 次尝试。展开查看到首次完成为止的步骤。页面代号只在本机显示。':
    '最近 12 次办理。展开查看每次办理到首次完成的步骤。页面代号只在本机显示。','Up to 12 recent attempts. Expand for events through the first completion. Page codes stay local.')}</small>
   {data.history.map((row,i)=>{
    const result=row.status==='verified'&&row.activity==='referenceLookup'?referenceResult:
     row.by==='person'?t('本人完成','Completed by you'):row.by==='assistant'?t('代办完成','Completed by assistant'):
     row.status==='review'?t('待核对','Review'):row.status==='left'?t('已离开','Left'):t('未确认','Unknown')
    return <details key={i} className="ins-event" data-help-example={i}>
     <summary><span>{name(row.activity)} · {result}</span><time>{stamp.format(row.events[0].at)}</time></summary>
     <small>{row.helped?t('曾求助','Help requested'):t('没有求助记录','No help recorded')}
      {!!row.issues.length&&t(' · 可能的卡点 ',' · Possible friction ')+row.issues.map(f=>t(facets[f],facetNames[f])).join(' / ')}</small>
     <ol>{row.events.map((e,index)=><li key={index}>
      {index===1&&row.count>row.events.length&&<small>{t('中间省略 '+(row.count-row.events.length)+' 条操作',
        (row.count-row.events.length)+' intervening events omitted')}</small>}
      <small><time>{stamp.format(e.at)}</time> · {e.actor==='person'?t('本人','You'):t('代办','Assistant')} · {t(facets[e.facet],facetNames[e.facet])} · {t(...actionNames[e.kind])}
       {/^[a-f0-9]{8}$/.test(e.page)&&' · '+t('页面 ','Page ')+e.page}</small>
     </li>)}</ol>
    </details>
   })}
  </details>}
  <div className="ins-export">
   <small>{t('仅含分类和计数，省略站点、页面、会话和逐条记录。','Categories and totals only. Site, pages, sessions and individual events are omitted.')}</small>
   <button className="button mini" onClick={()=>void copy()}><Copy/>{t('复制业务汇总','Copy activity summary')}</button>
   <small role="status" ref={notice}>{message}</small>
   {manual&&<textarea ref={output} readOnly className="ins-output" aria-label={t('脱敏业务汇总','Redacted activity summary')} value={json}/>}
  </div>
 </section>
}
