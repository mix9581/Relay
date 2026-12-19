import { useImperativeHandle, useState, type ReactNode, type Ref } from 'react'
import type { UiState } from '../shared/protocol.js'
import { ArrowRight, Check, CircleAlert, CircleCheck, Compass, Copy, Fingerprint, LoaderCircle, MousePointer2, ShieldCheck } from 'lucide-react'
import { type Common, type Translate, copyText, markTime, practiceCommand, temporaryPractice } from './Common.js'
import { Consent } from './Preferences.js'

export function GettingStarted({s,t,send,skill}:Common&{skill?:string}) {
  const command=practiceCommand(s,skill?{skill}:{})
  const once=temporaryPractice(s)
  const item=s.skills.find(x=>x.id===skill)
  return <div className="stack start">
    <section className="hero">
      <div className="route-art" aria-hidden="true">
        <svg width="101" height="88" viewBox="0 0 101 88" fill="none">
          <circle cx="56" cy="42" r="39" stroke="currentColor" opacity=".17"/>
          <circle cx="56" cy="42" r="30" stroke="currentColor" opacity=".17"/>
          <rect x="16" y="19" width="66" height="44" rx="7" fill="#e3eeff" stroke="#94b3f0" transform="rotate(-7 16 19)"/>
          <rect x="18" y="22" width="64" height="44" rx="7" fill="white" stroke="#84a6f0" />
          <path d="M18 33H82" stroke="#bfcef4"/>
          <path d="M25 28h1m4 0h1m4 0h1" stroke="#527cdf" strokeWidth="2.5" strokeLinecap="round"/>
          <rect x="26" y="39" width="18" height="19" rx="3" fill="#dde9ff"/>
          <rect x="49" y="40" width="22" height="4" rx="2" fill="#88aefa"/>
          <rect x="49" y="48" width="15" height="3" rx="1.5" fill="#c9dcff"/>
          <circle cx="78" cy="58" r="14" fill="#d0f7f6" stroke="white" strokeWidth="3"/>
        </svg>
        <MousePointer2 size={21} strokeWidth={1.7} fill="currentColor"/>
      </div>
      <h2>{item?t('重新检查这项操作','Recheck this task'):t('先熟悉一下这里','Get to know this site')}</h2>
      <p>{item?item.title:t('我会先找出常用服务，再练习可以代办的操作。你也可以随时提问。','I’ll find useful services and check which tasks I can do. Ask a question anytime.')}</p>
    </section>
    {(!command||once)&&<Consent s={s} t={t} send={send} mini/>}
    <div className="learn-cta">
      {!command&&<p className="access-note" role="status">
        {!s.canLearn&&!once?(
          s.settings.remote?t('先点「允许访问」，确认可以在本站练习。','Choose Allow to enable practice on this site.'):
          t('先点「允许访问」，再开启「允许 Codex 理解页面」。','Choose Allow, then turn on “Use Codex for this site”.')
        ):t('先开启「允许 Codex 理解页面」，再开始练习。','Turn on “Use Codex for this site” to start practicing.')}
      </p>}
      <button className="button primary" disabled={!command} onClick={()=>command&&send(command)}>
        <Compass/>{once?item?t('仅本次复验','Recheck once'):t('仅学习这一次','Learn just this once'):
          item?t('开始复验','Verify again'):t('开始学习','Start learning')}<ArrowRight/>
      </button>
      {once?<small>{t('只在未登录的临时浏览器练习公开功能，不保留网站访问权限。','Use a fresh, signed-out browser for public tasks. Site access will not be saved.')}</small>:
        command&&<small>{t('每次练习都用临时浏览器，不带入你的登录状态。只练习公开功能。','Each trial uses a fresh browser without your sign-ins. Only public tasks are supported.')}</small>}
      <small><ShieldCheck/>{s.settings.vision?t('文字与遮挡后的截图可交给模型分析','The model may use text and masked images'):
        t('不发送截图，技能保存在本机','No screenshots sent. Skills stay on this device.')}</small>
    </div>
  </div>
}
export function LearningLog({s,t,expanded=false}:Common&{expanded?:boolean}) {
  const p=s.progress
  if(!p) return null
  const latest=[...p.log].sort((a,b)=>b.at-a.at)
  return <details className="details timeline" open={expanded}>
    <summary>{t('学习记录','Activity')}<span>{p.log.length}</span></summary>
    <ol>{latest.map((ev,i)=><li key={ev.at+'-'+i}>
      <span className={'pin '+ev.kind} aria-hidden="true">{ev.kind==='success'?<Check/>:ev.kind==='error'?<CircleAlert/>:null}</span>
      <div><b>{ev.agent}</b> <time>{markTime(ev.at-p.started)}</time>
        <p dir="auto">{ev.text}</p></div>
    </li>)}</ol>
  </details>
}
function GuideText({content,t}:{content:string;t:Translate}) {
  const [copied,mark]=useState<boolean>()
  const count=content.split('\n').length
  return <div className="guide-text">
    <div className="row">
      <span>{t('原文 · '+count+' 行','Original · '+count+(count===1?' line':' lines'))}</span>
      <button type="button" className="button mini" onClick={async()=>mark(await copyText(content))}>
        {copied?<Check/>:<Copy/>}
        {copied?t('已复制','Copied'):t('复制原文','Copy text')}
      </button>
    </div>
    <pre role="group" aria-label={t('待输入原文','Text to enter')} tabIndex={0} dir="auto">{content}</pre>
    {copied===false&&<small role="alert">{t('无法复制，请选中上方原文手动复制。','Couldn’t copy. Select the text above and copy it manually.')}</small>}
  </div>
}
export function Working({s,t,send,children}:Common&{children?:ReactNode}) {
  const p=s.progress
  const paused=s.phase==='paused'
  const asking=s.phase==='asking'
  const learning=s.phase==='learning'||(paused && !!p && !s.guide && !s.selected)
  const guide=s.guide
  const pointing=s.phase==='guiding'&&guide?.pointOnly
  const fields=guide?.pointOnly===true&&guide.total>1
  const final=fields&&guide.index===guide.total
  const help=learning&&!!children
  return <section className={help?"working stack with-services":"working stack"} aria-live="polite">
    <div className={pointing?'work-head pointing':'work-head'}>
      <span className="work-icon">{paused?<Fingerprint/>:asking||learning||s.phase==='running'?<LoaderCircle className="spin"/>:<MousePointer2/>}</span>
      <div>
        <b>{paused?t('已暂停','Paused'):asking?t('正在查看当前页','Checking this page'):learning?t('正在学习这个网站','Learning this site'):
          fields?t('陪你填','Field guide'):pointing?t('本页指路','On-page guide'):s.phase==='guiding'?t('跟着指引操作','Follow the guide'):t('正在帮你操作','Working on your request')}</b>
        {s.modelStatus&&!pointing&&!help&&<small>{s.modelStatus}</small>}
        {s.phase==='learning'&&s.learningInteractive&&!help&&<small>{t('有问题可以直接问，不用等我学完。','Ask a question now, even while I learn.')}</small>}
      </div>
    </div>
    {guide&&<div className="step">
      {(!guide.pointOnly||fields)&&<>
        <div className="row"><b>{t('当前步骤','Current step')}</b><span>{guide.index} / {guide.total}</span></div>
        <progress aria-label={t('步骤进度','Step progress')} value={guide.index} max={Math.max(1,guide.total)}/>
      </>}
      <h2 dir="auto">{guide.instruction}</h2>
      {final&&!s.detail&&<small>{t('核对后，请自己点查询。','Review your entries and click Search yourself.')}</small>}
      {!guide.pointOnly&&guide.content&&<GuideText key={guide.index+'-'+guide.content} content={guide.content} t={t}/>}
    </div>}
    {(s.message||s.detail)&&<div className="explain">
      {s.message&&s.message!==guide?.instruction&&<p dir="auto">{s.message}</p>}
      {s.detail&&<small dir="auto">{s.detail}</small>}
    </div>}
    {children}
    {learning&&p&&<>
      <div className="metrics">
        <span><b>{p.agents}</b>{t('参与探索','Agents')}</span>
        <span><b>{p.actions}</b>{t('操作次数','Actions')}</span>
        <span><b>{p.verified}</b>{t('已验证','Verified')}</span>
        <span><b>{markTime(p.elapsedMs)}</b>{t('已用时间','Elapsed')}</span>
      </div>
      <LearningLog s={s} t={t} send={send} expanded={!help}/>
    </>}
    {s.phase==='guiding'&&<button className="button primary" onClick={()=>send({kind:'next'})}>
      <CircleCheck/>{fields&&!final?t('填好了，下一步','Done, next'):pointing?t('我找到了','I found it'):t('已操作，检查下一步','Check my progress')}</button>}
  </section>
}
export function receiptTask(s:UiState){
  const r=s.receipt
  if(!r?.version||s.phase!=='success')return
  const matches=s.skills.filter(item=>item.version===r.version&&item.title===r.title)
  if(matches.length===1&&matches[0].status==='ready')return matches[0]
}
export type ReceiptControls={copy:()=>void}
export function Receipt({s,t,send,controller}:Common&{controller:Ref<ReceiptControls>}) {
  const r = s.receipt
  const [copied,mark]=useState<boolean>()
  const copy=()=>{if(r)void copyText(r.content).then(mark)}
  useImperativeHandle(controller,()=>({copy}))
  if(!r) return null
  const item=receiptTask(s)
  const report=item?.workflow==='report'
  const file=report&&r.download&&['zip','csv'].includes(r.download.format)&&Number.isSafeInteger(r.download.bytes)&&r.download.bytes>0?r.download:undefined
  // The copy includes Relay's scope note. Only the original evidence is attributed to the site.
  const evidence=item?.workflow==='estimate'?r.content.replace(/\n(?:仅估价，未购买。|Estimate only\. No purchase was made\.)$/u,''):
    item?.workflow==='filter'?r.content.replace(/\n(?:仅筛选，未报名。|Filtered only\. No registration was submitted\.)$/u,''):r.content
  return <section className="receipt box" role="status">
    <h3><CircleCheck/>{r.articles?t('已找到相关帮助文章','Matching help article found'):report?t('报表指标已核对','Report metrics verified'):item?.workflow==='plan'?t('已核对套餐 · 未购买','Plans checked · No purchase'):
      item?.workflow==='estimate'?t('预估费用已核对 · 未购买','Estimate verified · No purchase'):
      item?.workflow==='filter'?t('筛选结果已核对 · 未报名','Results verified · No registration'):t('结果已核对','Result verified')}</h3>
    <b dir="auto">{r.title}</b>
    {!!r.conditions?.length&&<div className="receipt-input" aria-label={t('本次条件','Confirmed inputs')}>
      {r.conditions.map(c=><span key={c.label}>{c.label} <strong dir="auto">{c.value}</strong></span>)}
    </div>}
    {item?.workflow&&<small>{t('原站结果','Source results')} · <bdi>{s.site}</bdi></small>}
    {item?.workflow==='filter'&&<small>{t('当前页已核对的结果，最多展示 3 项。','Verified on this page. Showing up to 3 results.')}</small>}
    {r.articles&&<small>{t('原站文章标题。尚未执行文章里的业务操作。','Titles on the original site. No action described in the article has been performed.')}</small>}
    <pre dir="auto" tabIndex={0}>{evidence}</pre>
    {report&&(file?<small>{t('原站报表已下载','Site report downloaded')} · <b>{file.format.toUpperCase()}</b> · {file.bytes.toLocaleString(s.settings.language==='en'?'en-US':'zh-CN')}{t(' 字节',' bytes')}</small>:
      <small>{r.download?t('文件下载未核实。','File download unverified.'):t('仅查看指标，未下载文件。','Metrics only. No file downloaded.')}</small>)}
    {r.source&&s.settings.remote&&<button className="link" onClick={()=>send({kind:'revealResult'})}>
      <MousePointer2/>{t('标出原文','Show source')}
    </button>}
    {r.sourceUnavailable&&<small role="status">{t('页面原文有变化或被遮挡，请在网站上核对。','The source changed or is covered. Check the website.')}</small>}
    <div className="actions">
      <button type="button" className="button" onClick={copy}>{copied?<Check/>:<Copy/>}
        {copied?t('已复制','Copied'):t('复制结果','Copy result')}
      </button>
      {item&&<button type="button" className="button" onClick={()=>send({kind:'select',id:item.id})}>
        {t('换个条件','Change inputs')}<ArrowRight/>
      </button>}
    </div>
    {copied===false&&<small role="alert">{t('未能复制，请选中上方结果手动复制。','Select the result above to copy it manually.')}</small>}
    <p>{[(r.durationMs/1000).toFixed(1)+t(' 秒',' s'),r.corrections!=null?t('纠偏 '+r.corrections+' 次',r.corrections+(r.corrections===1?' correction':' corrections')):'',
      r.version?'v'+r.version.slice(0,12):''].filter(Boolean).join(' · ')}</p>
    <button className="link" onClick={()=>send({kind:'reset'})}>{t('回到本站服务','Back to site tasks')}<ArrowRight/></button>
  </section>
}
