import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight, ChartNoAxesCombined, CalendarDays, ChevronDown, ChevronRight, CircleAlert, CircleCheck,
  Clock3, Copy, Headset, LoaderCircle, Minus, MousePointerClick, X,
} from 'lucide-react'
import { serviceDockStyle } from './service-dock-style.js'

export interface DockAction { parameter?: string; id: string; label: string; detail?: string }
export interface DockState {
  title: string
  context: string
  actions: DockAction[]
  more: DockAction[]
  support?: DockAction
  picker?: { label: string; value: string; options: { value: string; label: string }[] }
  busy?: boolean
  draft?: string
  notice?: string
  tone?: 'ok' | 'wait' | 'error'
}
interface Hooks {
  run: (id: string) => void
  pick: (value: string) => void
  opened: () => void
  enterprise: () => void
  hide: () => void
  position?: (x: number, y: number) => void
}
type Point = { x: number; y: number }
type Options = Partial<Point> & { open?: boolean }
type View = 'open' | 'folded' | 'hidden'

const diameter = 52
const gap = 10
function viewport() {
  const v = window.visualViewport
  const left = (v?.offsetLeft ?? 0) + gap
  const top = (v?.offsetTop ?? 0) + gap
  const width = Math.max(diameter, (v?.width ?? window.innerWidth) - gap * 2)
  const height = Math.max(diameter, (v?.height ?? window.innerHeight) - gap * 2)
  return { left, top, width, height, right: left + width, bottom: top + height }
}
type Bounds = ReturnType<typeof viewport>
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(Math.round(n), max))
function fit(p: Partial<Point>, v: Bounds): Point {
  return {
    x: clamp(p.x ?? v.left + 12, v.left, v.right - diameter),
    y: clamp(p.y ?? v.bottom - diameter - 22, v.top, v.bottom - diameter),
  }
}

function menuPosition({ x, y }: Point, v: Bounds, height: number): CSSProperties {
  const leftSpace = x - gap - v.left
  const rightSpace = v.right - x - diameter - gap
  const side = Math.max(leftSpace, rightSpace)
  if (side >= 284) {
    const width = Math.min(324, side)
    return {
      width, left: leftSpace > rightSpace ? x - gap - width : x + diameter + gap,
      top: clamp(y + diameter / 2 - height / 2, v.top, v.bottom - height),
      maxHeight: v.height,
    }
  }
  const width = Math.min(324, v.width)
  const above = y - gap - v.top
  const below = v.bottom - y - diameter - gap
  return {
    width, left: clamp(x + diameter / 2 - width / 2, v.left, v.right - width),
    top: above > below ? Math.max(v.top, y - gap - height) : y + diameter + gap,
    maxHeight: Math.max(above, below),
  }
}

function Action({ action, kind, run, disabled }: {
  action: DockAction; kind?: 'primary' | 'support'; run: Hooks['run']; disabled?: boolean
}) {
  const Arrow = kind === 'primary' ? ArrowRight : ChevronRight
  return <button type="button" className={`action ${kind ?? ''}`} disabled={disabled} onClick={() => run(action.id)}>
    {kind === 'support' && <Headset size={18} />}
    <span>{action.label}{action.detail && <small>{action.detail}</small>}</span>
    <Arrow size={17} />
  </button>
}

function Draft({ text }: { text: string }) {
  const [hint, setHint] = useState('复制问题')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setHint('已复制，可粘贴给客服')
    } catch {
      setHint('请选中文字复制')
    }
  }
  return <aside className="draft" aria-label="求助草稿">
    <strong>求助草稿 · 仅你可见</strong>
    <p>{text}</p>
    <button type="button" onClick={copy}><Copy size={14} />{hint}</button>
  </aside>
}

function Menu({ state, hooks, style, fold, measure }: {
  state: DockState; hooks: Hooks; style: CSSProperties; fold: () => void; measure: (height: number) => void
}) {
  const panel = useRef<HTMLElement>(null)
  const [expanded, expand] = useState(false)
  const [dismissedDraft, dismiss] = useState<string>()
  const composing = !!state.draft && state.draft !== dismissedDraft
  const { actions, support, picker, busy, notice, tone } = state
  const more = actions.slice(3).concat(state.more)
  const Status = busy ? LoaderCircle : tone === 'error' ? CircleAlert : tone === 'ok' ? CircleCheck : Clock3
  useLayoutEffect(() => {
    const el = panel.current!
    const resize = () => measure(el.offsetHeight)
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => observer.disconnect()
  }, [measure])
  useEffect(() => { hooks.opened() }, [])
  return <section id="service-menu" ref={panel} style={style} aria-labelledby="service-title">
    <header>
      <div>
        <h2 id="service-title">{state.title}</h2>
        {state.context && <p>{state.context}</p>}
      </div>
      <button type="button" className="icon" aria-label="企业分析" title="企业分析与本机记录设置" disabled={busy} onClick={hooks.enterprise}><ChartNoAxesCombined size={17} /></button>
      <button type="button" className="icon" aria-label="收起助手" title="收起助手" onClick={fold}><Minus size={17} /></button>
      <button type="button" className="icon" aria-label="关闭助手" title="关闭后可从浏览器工具栏重新打开" onClick={hooks.hide}><X size={17} /></button>
    </header>
    {(busy || notice) && <div role={tone === 'error' ? 'alert' : 'status'} className={`notice ${tone ?? 'wait'}`}>
      <Status size={16} className={busy ? 'spin' : undefined} />{notice || '正在办理…'}
    </div>}
    <div className="items">
      {composing && state.draft ? <>
        <Draft key={state.draft} text={state.draft} />
        <button type="button" className="more" onClick={() => dismiss(state.draft)}>返回快捷办理</button>
      </> : <>
      {picker && picker.options.length > 0 && (expanded || actions.some(a => a.parameter === 'month')) && <label>
        <CalendarDays size={16} />{picker.label}
        <select value={picker.value} disabled={busy} onChange={e => hooks.pick(e.currentTarget.value)}>
          {picker.options.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </label>}
      {actions.slice(0, 3).map((action, index) => <Action key={action.id} action={action}
        kind={index === 0 ? 'primary' : undefined} disabled={busy} run={hooks.run} />)}
      {more.length > 0 && <>
        <button type="button" className="more" aria-expanded={expanded} aria-controls="other-actions"
          onClick={() => expand(!expanded)}>
          {expanded ? '收起更多业务' : '更多业务'}<ChevronDown size={15} />
        </button>
        <div id="other-actions" hidden={!expanded}>
          {more.map(action => <Action key={action.id} action={action} disabled={busy} run={hooks.run} />)}
        </div>
      </>}
      </>}
    </div>
    {support && !composing && <footer><Action action={support} kind="support" run={hooks.run} /></footer>}
  </section>
}

function Dock({ state, view, hooks, options, change }: {
  state: DockState; view: View; hooks: Hooks; options: Options; change: (view: View) => void
}) {
  const launcher = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ id: number; start: Point; from: Point; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const [bounds, resize] = useState(viewport)
  const [saved, save] = useState<Partial<Point>>(options)
  const [height, measure] = useState(330)
  const point = fit(saved, bounds)
  const open = view === 'open'
  useEffect(() => {
    const update = () => resize(viewport())
    const v = window.visualViewport
    window.addEventListener('resize', update)
    v?.addEventListener('resize', update)
    v?.addEventListener('scroll', update)
    return () => {
      window.removeEventListener('resize', update)
      v?.removeEventListener('resize', update)
      v?.removeEventListener('scroll', update)
    }
  }, [])
  function move(to: Point, commit: boolean) {
    const next = fit(to, bounds)
    save(next)
    if (commit) hooks.position?.(next.x, next.y)
  }
  function track(e: PointerEvent<HTMLButtonElement>, end: boolean) {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    const dx = e.clientX - d.start.x
    const dy = e.clientY - d.start.y
    if (Math.hypot(dx, dy) >= 5) d.moved = true
    if (d.moved) move({ x: d.from.x + dx, y: d.from.y + dy }, end)
    if (end) {
      suppressClick.current = d.moved
      drag.current = null
    }
  }
  function fold() {
    change('folded')
    launcher.current?.focus({ preventScroll: true })
  }
  if (view === 'hidden') return <div className="restore" role="status">已关闭助手，可从浏览器工具栏重新打开</div>
  return <div lang="zh-CN" onKeyDown={e => {
    if (e.key === 'Escape' && open) { e.preventDefault(); fold() }
  }}>
    <button type="button" ref={launcher} className="launcher" aria-expanded={open}
      aria-label={open ? '收起办事助手' : '打开办事助手'} aria-description="可拖动，或用方向键移动"
      aria-controls={open ? 'service-menu' : undefined} title="办事助手 · 可拖动或用方向键移动"
      style={{ left: point.x, top: point.y, width: diameter, height: diameter }}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return
        suppressClick.current = false
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { id: e.pointerId, start: { x: e.clientX, y: e.clientY }, from: point, moved: false }
      }}
      onPointerMove={e => track(e, false)} onPointerUp={e => track(e, true)}
      onLostPointerCapture={e => {
        if (drag.current?.id === e.pointerId) { drag.current = null; suppressClick.current = true }
      }}
      onClick={e => {
        if (e.detail && suppressClick.current) return
        change(open ? 'folded' : 'open')
      }}
      onKeyDown={e => {
        const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
        const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (dx || dy) {
          e.preventDefault()
          move({ x: point.x + dx * 16, y: point.y + dy * 16 }, true)
        }
      }}>
      <MousePointerClick size={28} strokeWidth={2.1} />
    </button>
    {open && <Menu state={state} hooks={hooks} fold={fold} measure={measure} style={menuPosition(point, bounds, height)} />}
  </div>
}

export function mountServiceDock(initial: DockState, hooks: Hooks, options: Options = {}) {
  const host = document.createElement('div')
  host.id = 'relay-desktop-host'
  host.dataset.relayUi = 'assistant'
  for (const [key, value] of Object.entries({
    all: 'initial', display: 'block', position: 'fixed', top: '0', left: '0', width: '0', height: '0',
    overflow: 'visible', 'z-index': '2147483646', 'pointer-events': 'none', direction: 'ltr', 'color-scheme': 'light',
  })) host.style.setProperty(key, value, 'important')
  const shadow = host.attachShadow({ mode: 'closed' })
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(serviceDockStyle)
  shadow.adoptedStyleSheets = [sheet]
  const root = createRoot(shadow.appendChild(document.createElement('div')))
  const rejectSynthetic = (e: Event) => {
    if (e.isTrusted) return
    if (e.cancelable) e.preventDefault()
    e.stopImmediatePropagation()
  }
  const stayLocal = (e: Event) => e.stopPropagation()
  for (const type of [
    'click', 'dblclick', 'auxclick', 'mousedown', 'mouseup', 'mousemove', 'pointerdown', 'pointerup',
    'pointermove', 'pointercancel', 'gotpointercapture', 'lostpointercapture', 'touchstart', 'touchmove', 'touchend',
    'keydown', 'keyup', 'keypress', 'input', 'beforeinput', 'change', 'submit', 'wheel',
  ]) {
    shadow.addEventListener(type, rejectSynthetic, true)
    shadow.addEventListener(type, stayLocal)
  }
  document.documentElement.appendChild(host)
  let state = initial
  let view: View = options.open ? 'open' : 'folded'
  let alive = true
  function render() {
    if (!alive) return
    const current = state
    const active = () => alive && host.isConnected && view === 'open'
    const handlers: Hooks = {
      ...hooks,
      opened() { if (active()) hooks.opened() },
      hide() { if (active()) { change('hidden'); hooks.hide() } },
      run(id) { if (active() && current === state) hooks.run(id) },
      pick(value) { if (active() && current === state) hooks.pick(value) },
    }
    root.render(<Dock state={state} hooks={handlers} options={options} view={view} change={change} />)
  }
  function change(next: View) {
    if (next === view) return
    view = next
    render()
  }
  render()
  return {
    element: host,
    update(next: DockState) { state = next; render() },
    toggle() { change(view === 'open' ? 'folded' : 'open') },
    show() { change('open') },
    destroy() {
      if (!alive) return
      alive = false
      root.unmount()
      host.remove()
    },
  }
}
