import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { UiCommand, UiState } from '../shared/protocol.js'
import { Assistant } from './Assistant.js'
import { contextOpening } from './ContextHelp.js'
import { css } from './style.js'
import type { Target } from './position.js'

export const fallbackState: UiState = {
  site: '', title: '', connected:false, canLearn:false, phase:'idle', message:'',
  modelStatus:'', models:[], skills:[], questions:[],
  settings: { language:'zh', large:false, model:'', mode:'semantic', parallel:2,
    scheduler:'queue', hints:true, remote:false, vision:false },
}

export interface RelayUI {
  update(state: UiState): void
  show(explicit?:boolean): void
  hide(): void
  toggle(): void
  destroy(): void
  avoid(rect: Target | null): void
  capture(hidden: boolean): void
  element: HTMLElement
}

export function mount(send: (command: UiCommand) => void, onOpenChange?: (open:boolean) => void): RelayUI {
  const host = document.createElement('div')
  host.id = 'relay-desktop-host'
  host.dataset.relayUi = 'assistant'
  for (const [key, value] of Object.entries({
    all:'initial', display:'block', position:'fixed', top:'0', left:'0',
    width:'0', height:'0', margin:'0', padding:'0', border:'none', overflow:'visible',
    transform:'none', filter:'none', 'z-index':'2147483646', 'pointer-events':'none',
    direction:'ltr', 'unicode-bidi':'isolate', 'color-scheme':'light',
  })) host.style.setProperty(key, value, 'important')

  const shadow = host.attachShadow({mode:'closed'})
  try {
    const stylesheet = new CSSStyleSheet()
    stylesheet.replaceSync(css)
    shadow.adoptedStyleSheets = [stylesheet]
  } catch {
    const style = document.createElement('style')
    style.textContent = css
    shadow.appendChild(style)
  }
  const container = shadow.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const events = ['click','dblclick','mousedown','mouseup','pointerdown','pointerup','keydown','keyup',
    'keypress','input','beforeinput','change','submit','paste','copy','cut','compositionstart','compositionend']
  const rejectSynthetic = (event: Event) => {
    if (!event.isTrusted) {
      if (event.cancelable) event.preventDefault()
      event.stopImmediatePropagation()
    }
  }
  const stayLocal = (event: Event) => event.stopPropagation()
  for (const name of events) {
    shadow.addEventListener(name, rejectSynthetic, true)
    shadow.addEventListener(name, stayLocal)
  }
  document.documentElement.appendChild(host)
  let state = fallbackState
  let open = true
  let preview: ReturnType<typeof contextOpening>
  let focusRequest = 0
  let target: Target | null = null
  let alive = true
  const render = () => {
    if (!alive) return
    if(state.localOnly)preview=undefined
    root.render(createElement(Assistant, {state, open, setOpen, target, send: dispatch, focusRequest, preview}))
  }
  const setOpen = (value: boolean, explicit=true) => {
    preview=contextOpening(value&&explicit)
    if (open !== value) onOpenChange?.(value)
    open = value
    render()
  }
  function dispatch(command: UiCommand) {
    if (alive && host.isConnected && host.style.display !== 'none') send(command)
  }
  render()
  return {
    element: host,
    update(next) { state = next; render() },
    show(explicit=!open) {
      if (!open || (!state.connected && document.activeElement===document.body)) focusRequest++
      setOpen(true,explicit)
    },
    hide() { setOpen(false) },
    toggle() { focusRequest++; setOpen(!open) },
    avoid(rect) {
      target = rect && { x:rect.x, y:rect.y, width:rect.width, height:rect.height }
      render()
    },
    capture(hidden) { host.style.setProperty('display', hidden ? 'none' : 'block', 'important') },
    destroy() {
      if (!alive) return
      alive = false
      root.unmount()
      for (const name of events) {
        shadow.removeEventListener(name, rejectSynthetic, true)
        shadow.removeEventListener(name, stayLocal)
      }
      host.remove()
    },
  }
}
