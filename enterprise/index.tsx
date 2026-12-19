import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, ArrowRight, ChartNoAxesColumn, CheckCheck, ChevronDown, ChevronRight, ClipboardCheck,
  Download, FileSearch, Globe, Headphones, LockKeyhole, MessageSquareText, RefreshCw, ShieldCheck,
  SlidersHorizontal, Sparkles, Trash2, X,
} from 'lucide-react'
import {
  maxRecords, retentionDays, sources, storageKey, type AdminCommand, type Dashboard,
  type ServiceRecord, type Source,
} from './events.js'
import { describe, downloadReport, intentKey, selectRange, summarize } from './report.js'

type StorageListener = (changes: Record<string, unknown>, area: string) => void
type ExtensionPage = {
  runtime: {
    sendMessage(message: AdminCommand & {event: 'enterpriseAdmin'}): Promise<{ok: boolean; state?: Dashboard}>
  }
  storage: {
    onChanged: { addListener(fn: StorageListener): void; removeListener(fn: StorageListener): void }
  }
}
const chrome = (globalThis as unknown as { chrome: ExtensionPage }).chrome
const time = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function useDashboard() {
  const [state, setState] = useState<Dashboard>()
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState(false)
  const request = useRef(0)
  const send = useCallback(async (command: AdminCommand) => {
    const revision = ++request.current
    const changing = command.op !== 'snapshot'
    if (changing) setSaving(true)
    try {
      const reply = await chrome.runtime.sendMessage({ event: 'enterpriseAdmin', ...command })
      if (!reply?.ok || !reply.state) throw Error()
      if (revision === request.current) {
        setState(reply.state)
        setError(false)
      }
    } catch {
      if (revision === request.current) {
        setError(true)
        setState(undefined)
      }
    } finally {
      if (changing) setSaving(false)
    }
  }, [])
  const refresh = useCallback(() => void send({ op: 'snapshot' }), [send])
  useEffect(() => {
    const changed: StorageListener = (values, area) => {
      if (area === 'local' && Object.hasOwn(values, storageKey)) refresh()
    }
    refresh()
    window.addEventListener('focus', refresh)
    chrome.storage.onChanged.addListener(changed)
    return () => {
      window.removeEventListener('focus', refresh)
      chrome.storage.onChanged.removeListener(changed)
    }
  }, [refresh])
  return { state, error, saving, send, refresh }
}

type ConsentProps = {
  state: Dashboard
  saving: boolean
  send: (command: AdminCommand) => Promise<void>
}

function Consent({ state, saving, send }: ConsentProps) {
  return <div className="consent">
    <p>只记录你在本机使用 Relay 时的页面类别、近期操作类型、意图、困难、处理结果和分钟时间。不会保存网址、问题原文、表单内容或账号，也不会上传。</p>
    <div className="switches">
      {(['bundled', 'learned'] as const).map(source => {
        const enabled = state.enabled[source]
        const Symbol = source === 'bundled' ? Headphones : Globe
        return <button key={source} type="button" role="switch" aria-checked={enabled}
          aria-label={sources[source] + '本机记录'} disabled={saving}
          onClick={() => void send({ op: 'consent', source, enabled: !enabled })}>
          <span className="symbol"><Symbol size={19}/></span>
          <span className="source-copy"><strong>{sources[source]}</strong>
            <small>{source === 'bundled' ? '联通业务办理与客服求助' : '通用助手的服务与已学操作'}</small>
          </span>
          <span className="switch-state">{enabled ? '记录中' : '已关闭'}</span>
          <span className="switch" aria-hidden="true"><i/></span>
        </button>
      })}
    </div>
    <small>开启后从下一次操作开始记录，关闭后保留已有记录。这里的设置独立于各网站的记忆开关。</small>
  </div>
}

function Settings(props: ConsentProps & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    const target = dialog.current!
    target.showModal()
    return () => target.close()
  }, [])
  return <dialog ref={dialog} aria-labelledby="settings-title" onCancel={props.close}>
    <div className="row">
      <h2 id="settings-title">本机记录设置</h2>
      <button type="button" className="icon" aria-label="关闭设置" onClick={props.close}><X size={19}/></button>
    </div>
    <Consent {...props}/>
    <div className="delete">
      {confirming ? <>
        <strong>清空两个来源的全部记录？</strong>
        <p>当前筛选范围以外的记录也会清空，操作无法撤销。记录开关保持原状。</p>
        <div className="end">
          <button className="button" onClick={() => setConfirming(false)}>取消</button>
          <button className="button destructive" disabled={props.saving} onClick={async () => {
            await props.send({ op: 'clear' })
            setConfirming(false)
          }}>确认清空</button>
        </div>
      </> : <>
        <p>最多保留 {maxRecords} 条记录，读取和写入时自动清理 {retentionDays} 天前的记录。</p>
        <button className="danger" disabled={!props.state.records.length || props.saving}
          onClick={() => setConfirming(true)}><Trash2 size={16}/>清空全部记录</button>
      </>}
    </div>
  </dialog>
}

function Brand() {
  return <div className="brand">
    <svg width="33" height="33" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="38" height="38" rx="12" fill="#1753D5"/>
      <path d="M9.5 30V15.5C9.5 11.91 12.41 9 16 9H23C28.25 9 31 12.85 31 17C31 22 27.75 25 23 25H19.5L15.5 19H23A2.5 2.5 0 0 0 23 14H17.5A2 2 0 0 0 15.5 16V30Z" fill="#fff"/>
      <path d="M19 23H25.8L31 31H24.2Z" fill="#65F6E3"/>
    </svg> Relay <span>企业视角</span>
  </div>
}

function Metric({ icon, label, value, hint }: { icon: ReactNode; label: string; value: number; hint: string }) {
  return <div className="metric">
    <div>{icon}{label}</div>
    <strong>{value}<span>次</span></strong>
    <small>{hint}</small>
  </div>
}

function Case({ row }: { row: ServiceRecord }) {
  const info = describe(row)
  return <details className="record">
    <summary>
      <time dateTime={new Date(row.at).toISOString()}>{time.format(row.at)}</time>
      <span className="intent"><strong>{info.intent}</strong><small>{info.source} · {info.page}</small></span>
      <span>{info.action}</span>
      <span className="reason">{info.difficulty || '未记录'}</span>
      <span><span className={'status ' + row.outcome}>{info.result}</span></span>
      <ChevronDown size={16}/>
    </summary>
    <div className="detail">
      <span className="caption">操作上下文{info.difficulty && <span className="compact-reason"> · {info.difficulty}</span>}</span>
      <div className="steps">
        <span>{info.page}</span>
        {info.steps?.map((step, i) => <span key={i}><ChevronRight size={13}/>{step}</span>)}
        <span><ChevronRight size={13}/>{info.action}</span>
        <span><ArrowRight size={14}/>{info.result}</span>
      </div>
      {row.action === 'help' && <small>打开客服或准备草稿不能证明已发送消息或接通人工。</small>}
      {row.outcome === 'review' && <small>Relay 停在核对步骤，尚无业务提交或文件送达凭据。</small>}
    </div>
  </details>
}

function Report({ rows }: { rows: ServiceRecord[] }) {
  const [focus, setFocus] = useState('')
  const [limit, setLimit] = useState(10)
  const { stats, demands, suggestions } = summarize(rows)
  const chosen = demands.find(item => item.id === focus)
  const details = chosen ? rows.filter(row => intentKey(row) === chosen.id) : rows
  const select = (id: string) => {
    setLimit(10)
    setFocus(current => current === id ? '' : id)
  }
  return <>
    <section className="panel metrics" aria-label="服务汇总">
      <Metric icon={<Activity/>} label="办理操作" value={stats.runs} hint={'其中 ' + stats.stopped + ' 次已停止'}/>
      <Metric icon={<CheckCheck/>} label="已核实结果" value={stats.verified} hint="只计有结果凭据的办理"/>
      <Metric icon={<ClipboardCheck/>} label="待用户核对" value={stats.review} hint="已到核对页，未计入已核实"/>
      <Metric icon={<MessageSquareText/>} label="主动求助" value={stats.requests} hint="联系客服或主动提问"/>
    </section>
    <div className="split">
      <section className="panel inset">
        <h2><ChartNoAxesColumn/>用户在哪些业务上求助</h2>
        {!demands.length ? <p className="empty">当前范围内没有主动求助。查询和指引会单独列入记录。</p> :
        <>
          <p>按主动求助次数排序，选择一行筛选下方的操作记录。</p>
          <div className="demands">
            {demands.map(item => <button key={item.id} aria-pressed={chosen?.id === item.id} onClick={() => select(item.id)}>
              <span>{item.label}<small>{sources[item.source]}</small></span>
              <meter min={0} max={demands[0].requests} value={item.requests} aria-label="主动求助次数"/>
              <strong>{item.requests} 次</strong>
            </button>)}
          </div>
        </>}
      </section>
      <section className="panel inset">
        <h2><Sparkles/>快捷服务建议</h2>
        <p>从主动求助中选择最多三项有办理结果或到过核对页的需求，供企业评估。</p>
        {suggestions.length ? <ol className="suggestions">
          {suggestions.map((item, i) => <li key={item.id}>
            <span className="rank">{i + 1}</span>
            <div><strong>{item.label}</strong>
              <small>{sources[item.source]} · {item.verified ? '有核实记录' : '可到核对页'}</small>
            </div>
            <span>{item.requests} 次求助</span>
          </li>)}
        </ol> : <p className="empty">还没有符合条件的业务。</p>}
      </section>
    </div>
    <section className="panel history" aria-label="操作明细">
      <div className="row">
        <h2><FileSearch/>最近操作 <small>{details.length} 条</small></h2>
        {chosen && <button className="selected" onClick={() => select('')} aria-label="取消业务筛选">
          {chosen.label}<X size={14}/></button>}
      </div>
      <div className="columns" aria-hidden="true">
        <span>时间</span><span>用户意图与页面</span><span>处理方式</span><span className="reason">困难</span><span>处理结果</span>
      </div>
      {details.slice(0, limit).map((row, index) =>
        <Case key={[row.at, intentKey(row), row.action, row.outcome, details.length - index].join('-')} row={row}/>)}
      {details.length > limit && <button className="more" onClick={() => setLimit(limit + 20)}>查看更多<ChevronDown size={15}/></button>}
    </section>
  </>
}

function Overview({ state, send, saving, manage }: ConsentProps & { manage: () => void }) {
  const [source, setSource] = useState<Source | 'all'>('all')
  const [days, setDays] = useState(7)
  const rows = selectRange(state.records, source, days)
  const enabled = source === 'all' ? Object.values(state.enabled).some(Boolean) : state.enabled[source]
  const firstUse = !state.records.length
  const generalOnly = state.enabled.learned && !state.enabled.bundled
  return <>
    <div className="headline row">
      <div><h1>服务洞察</h1><p>查看本机的业务操作、主动求助和处理结果。</p></div>
      {!firstUse && <div className="filters">
        <label>
          <select aria-label="记录来源" value={source} onChange={e => setSource(e.currentTarget.value as Source | 'all')}>
            <option value="all">全部来源</option>
            <option value="bundled">中国联通</option>
            <option value="learned">通用助手</option>
          </select>
          <ChevronDown size={15}/>
        </label>
        <div className="days" role="group" aria-label="统计时段">
          {[1, 7, retentionDays].map(n => <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>
            {n === 1 ? '今天' : '近 ' + n + ' 天'}</button>)}
        </div>
        <button className="button primary" disabled={!rows.length} onClick={() => downloadReport(rows)}
          title="按当前来源与时段导出脱敏记录"><Download size={16}/>导出 JSON</button>
      </div>}
    </div>
    {firstUse ? <section className="panel start">
      <div className="welcome">
        <span className="hero-symbol"><ShieldCheck size={28}/></span>
        <h2>{Object.values(state.enabled).some(Boolean) ? '等待第一条记录' : '选择要记录的服务'}</h2>
        <p>开启所需来源后，返回网页使用 Relay。办理或求助后，这里会自动展示经过和结果。</p>
        <ol>
          {generalOnly ? <>
            <li>打开一个已学习的网站，选择 Relay 推荐的操作。</li>
            <li>核对参数后办理，或向助手提问。</li>
          </> : <>
            <li>例如开启联通记录，在营业厅查询已出账的账单。</li>
            <li>需要帮助时，点击「打开通通客服」。</li>
          </>}
          <li>回到本页，查看求助时的页面、操作和卡点。</li>
        </ol>
      </div>
      <div className="onboarding">
        <h2><LockKeyhole/>由你决定记录范围</h2>
        <Consent state={state} saving={saving} send={send}/>
      </div>
    </section> : <>
      {!enabled && <div className="paused row">
        <span>所选来源的记录开关已关闭，历史记录仍可查看。</span>
        <button className="link" onClick={manage}>管理记录</button>
      </div>}
      {rows.length ? <Report key={source + days} rows={rows}/> :
        <section className="panel empty"><h2>当前范围内暂无记录</h2><p>尝试切换来源或选择更长的统计时段。</p></section>}
    </>}
    <footer><ShieldCheck size={16}/>仅统计本机已授权来源的操作次数，不推算用户人数。最近 {retentionDays} 天最多保留 {maxRecords} 条。</footer>
  </>
}

function App() {
  const { state, error, saving, send, refresh } = useDashboard()
  const [settings, setSettings] = useState(false)
  const active = state && Object.values(state.enabled).some(Boolean)
  return <>
    <header><div className="shell row">
      <Brand/>
      <div className="tools">
        {state && <span className={'indicator' + (active ? ' live' : '')}>
          {active ? '本机记录中' : '本机记录已关闭'}
        </span>}
        <button className="button" onClick={() => setSettings(true)} disabled={!state}><SlidersHorizontal size={16}/>记录设置</button>
      </div>
    </div></header>
    <main className="shell">
      {state ? <Overview state={state} saving={saving} send={send} manage={() => setSettings(true)}/> :
        error ? <div className="panel empty" role="alert">
          <p>暂时无法读取本机记录，请确认扩展已启用。</p>
          <button className="button" onClick={refresh}><RefreshCw size={15}/>重试</button>
        </div> : <p role="status">正在读取本机记录…</p>}
      {state && settings && <Settings state={state} saving={saving} send={send} close={() => setSettings(false)}/>}
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
