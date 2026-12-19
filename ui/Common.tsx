import type { ReactNode } from 'react'
import type { UiState, UiCommand } from '../shared/protocol.js'
import { Check, CircleAlert, CirclePause, Copy, LoaderCircle, Play, Square, X } from 'lucide-react'
import { Fragment, useState } from 'react'

export type Send = (command: UiCommand)=>void
export type Translate = (zh:string, en:string)=>string
export type Common = { s:UiState; send:Send; t:Translate }
export type View = 'home' | 'settings' | 'setup'
export function busy(s: UiState) {
  return s.phase==='asking' || s.phase==='learning' || s.phase==='running' || s.phase==='guiding' || s.phase==='paused'
}
export function temporaryPractice(s:UiState){
  return !s.canLearn&&s.canLearnOnce===true
}
export function practiceCommand(s:UiState,target:{skill?:string;focused?:true}={}):UiCommand|undefined{
  if(!s.connected||busy(s)||s.background||!s.settings.remote)return
  if(s.canLearn)return {kind:'learn',...target}
  if(temporaryPractice(s))return {kind:'learn',...target,once:true}
}
/** Both typed and clicked requests must refer to a visible, current offer. */
export function fieldsCommand(s:UiState,key:string,source:'locator'|'service'):Extract<UiCommand,{kind:'fieldsGuide'}>|undefined{
  if(!key.trim()||!s.connected||!s.settings.remote||s.handoff||s.selected||s.receipt||s.insights)return
  const early=source==='service'&&s.phase==='learning'&&s.learningInteractive
  if(!early&&s.phase!=='idle'&&s.phase!=='ready')return
  const visible=s.siteHelp?.services.slice(0,3).find(item=>item.key===key)
  const unique=s.siteHelp?.services.filter(item=>item.key===key).length===1&&s.locator?.key!==key
  const offer=source==='locator'?
    s.locator?.key===key&&s.locator.label.trim()&&s.locator.fieldsGuide:
    unique&&visible?.entry?.trim()&&visible.level==='point'&&visible.fieldsGuide
  if(!offer||!offer.stamp.trim()||offer.labels.length<2||offer.labels.length>6)return
  const labels=offer.labels.map(label=>label.normalize('NFKC').trim().toLowerCase())
  if(labels.includes('')||new Set(labels).size!==labels.length)return
  return {kind:'fieldsGuide',key,stamp:offer.stamp}
}
export function fieldsHint(t:Translate){
  return t('按顺序填写，核对后自己点查询。','Fill in order, review, then click Search yourself.')
}
export function markTime(ms: number) {
  const seconds = Math.max(0, Math.floor(ms/1000))
  return Math.floor(seconds/60).toString().padStart(2,'0') + ':' + (seconds%60).toString().padStart(2,'0')
}
export function Brand() {
  return <svg width="29" height="29" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <rect x="1" y="1" width="38" height="38" rx="12" fill="#1753D5"/>
    <path d="M9.5 30V15.5C9.5 11.91 12.41 9 16 9H23C28.25 9 31 12.85 31 17C31 22 27.75 25 23 25H19.5L15.5 19H23A2.5 2.5 0 0 0 23 14H17.5A2 2 0 0 0 15.5 16V30Z" fill="white"/>
    <path d="M19 23H25.8L31 31H24.2Z" fill="#65F6E3"/>
  </svg>
}
export function IconButton({label,children,action,pressed,className='',disabled}:{
  label:string; children:ReactNode; action:()=>void; pressed?:boolean; className?:string; disabled?:boolean
}) {
  return <button type="button" className={'icon '+className} onClick={action} disabled={disabled} aria-pressed={pressed}
    aria-label={label} title={label}>{children}</button>
}
export function Toggle({label,body,value,toggle,disabled}:{
  label:string;body?:string;value:boolean;toggle:(value:boolean)=>void;disabled?:boolean
}) {
  return <label className="toggle">
    <span><b>{label}</b>{body && <small>{body}</small>}</span>
    <input type="checkbox" role="switch" checked={value} aria-label={label} disabled={disabled}
      onChange={event=>toggle(event.currentTarget.checked)}/>
  </label>
}
export function TaskActions({s,send,t,compact=false}:Common&{compact?:boolean}) {
  const paused = s.phase==='paused'||(!busy(s)&&!!s.background?.paused)
  const pause = paused ? t('继续','Resume') : t('暂停','Pause')
  const stop = t('停止','Stop')
  const resume = ()=>send({kind:paused?'resume':'pause'})
  const cancel = ()=>send({kind:'stop'})
  const actions = (busy(s)||!!s.background)&&s.phase!=='asking'
  if (compact) return <>
    {actions && <IconButton label={pause} action={resume}>{paused?<Play/>:<CirclePause/>}</IconButton>}
    <IconButton label={stop} className="danger" action={cancel}><Square size={15} fill="currentColor"/></IconButton>
  </>
  return <div className="actions live-actions">
    {actions && <button className={paused?'button primary':'button'} onClick={resume}>
      {paused?<Play/>:<CirclePause/>}{pause}
    </button>}
    <button className="button danger" onClick={cancel}><Square size={14} fill="currentColor"/>{s.phase==='learning'?t('停止学习','Stop learning'):stop}</button>
  </div>
}
export async function copyText(text:string) {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}
export function Handoff({s,t,send}:Common) {
  const [result,show] = useState<boolean>()
  if (!s.handoff) return null
  return <section className="box handoff">
    <div className="row"><h3>{t('求助摘要','Help summary')}</h3><IconButton label={t('关闭摘要','Close summary')} action={()=>send({kind:'reset'})}><X/></IconButton></div>
    <p>{t('检查后自行发给客服。Relay 没有转发。','Check it before sharing. Relay hasn’t sent it.')}</p>
    <pre dir="auto">{s.handoff}</pre>
    <button className="button" onClick={async()=>show(await copyText(s.handoff!))}>{result?<Check/>:<Copy/>}
      {result?t('已复制','Copied'):t('复制求助摘要','Copy summary')}</button>
    {result===false&&<p role="alert">{t('未能复制，请选中上面的文字手动复制。','Select the text above to copy it manually.')}</p>}
  </section>
}
export function Feedback({s,t,send,locate,related}:Common&{locate?:()=>void;related?:(key:string,mode:'guide'|'open')=>void}) {
  if (!locate&&!s.backgroundNotice&&![s.message, s.detail, s.answer, s.prompt, s.focus].some(Boolean) && s.phase!=='error') return null
  const error = s.phase==='error'
  const file=error&&s.downloadVerification==='enabled'&&s.downloadToCheck&&s.settings.remote&&
    !s.localOnly&&s.connected&&s.skills.some(k=>k.id===s.selected&&k.workflow==='report'&&k.canExport&&k.status==='ready')?
    s.downloadToCheck:undefined
  const pending = s.phase==='asking'&&!s.prompt&&!s.answer
  const fields=locate&&s.locator&&fieldsCommand(s,s.locator.key,'locator')
  const route=related&&s.canLearn&&s.siteHelp?.reviewed&&s.siteHelp.source!=='instant'&&s.locator?.related?
    s.siteHelp.services.find(item=>item.key===s.locator?.related&&item.entry===s.locator.label&&item.level==='route'&&item.steps?.length):undefined
  const preview=!!s.selected||!!s.focus
  const practice=practiceCommand(s,{focused:true})
  const rows = [...new Set([s.message,s.detail,preview&&!s.cited?undefined:s.answer,s.prompt].filter(Boolean))]
  const arrival=s.phase==='ready'&&!preview&&s.answer&&/^(?:已到达「.+」，请在原页继续。|Reached “.+”\. Continue on the website\.)$/u.test(s.message)
  return <section role={error?'alert':'status'} className={'response '+(error?'warning':'')}>
    {error?<CircleAlert/>:pending?<LoaderCircle className="spin"/>:null}
    <div>{file?<div className="focus-offer">
       <b>{t('文件已下载，月份仍需核对','File downloaded, month unclear')}</b>
       <small>Chrome · {file.format.toUpperCase()} · {file.bytes.toLocaleString(s.settings.language==='en'?'en-US':'zh-CN')}{t(' 字节',' bytes')}</small>
       <p>{t('文件名没有标明是否为上月。请先核对日期，避免重复下载。','The filename does not identify last month. Check the dates before downloading again.')}</p>
       <button className="button" onClick={()=>send({kind:'showDownload'})}>{t('在文件夹中显示','Show in folder')}</button>
       <small>{t('也可以查看 Chrome 下载记录。','You can also check Chrome downloads.')}</small>
      </div>:rows.map((text,i)=><Fragment key={i}>
       {arrival&&text===s.answer&&<small className="route-quote">{t('目标页原文','Text on the destination page')}</small>}
       <p dir="auto">{text}</p>
      </Fragment>)}
      {preview&&s.answer&&!rows.includes(s.answer)&&!error&&<details className="explanation" key={s.answer}>
        <summary>{t('AI 说明（尚未执行）','AI explanation (not run yet)')}</summary>
        <p dir="auto">{s.answer}</p>
      </details>}
      {locate&&s.locator&&<div className="focus-offer">
        <b dir="auto">{s.locator.label}</b>
        <small>{fields?fieldsHint(t):t('只在本页标出位置，不会替你点击。','I’ll highlight it on this page without clicking it.')}</small>
        <button className="button primary" onClick={locate}>{t('在网页上指给我看','Show me on the page')}</button>
        {fields&&<button className="button mini" key={fields.stamp} onClick={()=>send(fields)}>{t('陪我填','Guide fields')}</button>}
        {route&&related&&<>
          <small>{t('已核对路径 · ','Checked route · ')}<bdi dir="auto">{route.title}</bdi></small>
          <div className="row">
           <button className="button mini" onClick={()=>related(route.key,'guide')}>{t('带我过去','Guide me there')}</button>
           <button className="link" onClick={()=>related(route.key,'open')}>{t('打开这个入口','Open this entry')}</button>
          </div>
        </>}
      </div>}
      {s.focus&&s.settings.remote&&!error&&!pending&&!s.handoff&&<div className="focus-offer">
        <b dir="auto">{s.focus}</b>
        <small>{t('本机还没有这项操作。先在练习页验证，办之前由你确认。','No saved steps yet. I can practice in other tabs and ask you before running.')}</small>
        {temporaryPractice(s)&&<small>{t('本次用临时浏览器练习，不保留网站访问权限。','Practice in a fresh browser without saving site access.')}</small>}
        {s.background?<small>{t('本站学习结束后，可以单独验证这项操作。','When site practice ends, you can check this task separately.')}</small>:practice?<button className="button" onClick={()=>send(practice)}>{temporaryPractice(s)?t('仅本次补学','Learn this task once'):t('只学这一项','Learn this task')}</button>:
          <button className="button" onClick={()=>send({kind:'permission'})}>{t('允许在本站练习','Allow site practice')}</button>}
      </div>}
      {s.backgroundNotice&&!pending&&<small className="notice" role="status">{s.backgroundNotice}</small>}
      {pending&&<button className="link" onClick={()=>send({kind:s.background?'stopQuestion':'stop'})}>{t('停止本次提问','Stop question')}</button>}
      {error&&<button className="link" onClick={()=>send({kind:'refresh'})}>{t('重新查看当前页面','Check this page again')}</button>}
    </div>
  </section>
}
