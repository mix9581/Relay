import {matchesPeriodQuery,monthName,periodKey,type ReportSnapshot} from '../shared/report.js'
import {hasPersonalData,visible} from './dom-guard.js'
import {harmful,hasSecret,privateHeading,privateRoute,reportQuery,sensitiveField,summaryRoute,webURL} from './policy.js'

export type ReportView={snapshot:ReportSnapshot;targets:Map<string,HTMLElement>}

const toggles='button[type=button][aria-expanded]'
const excluded='form,[contenteditable],[aria-disabled=true],[aria-busy=true],[data-user],[data-account],[data-profile],[data-private],[data-personal]'
const unsafe='[onclick],[onmousedown],[onpointerdown],[onkeydown],[form],[formaction],[formmethod],[formtarget],[commandfor],[popovertarget],[download],[ping],[target]'
const fields='input,textarea,select,[contenteditable],[role=textbox],[role=combobox]'
const clean=(s:string)=>s.trim().replace(/\s+/gu,' ')
const lines=(s:string)=>s.split(/\r?\n/).map(clean).filter(Boolean)
const captions=(el:HTMLElement)=>['aria-label','title'].map(k=>clean(el.getAttribute(k)??'')).filter(Boolean)
function ordinary(el:HTMLElement){
 return visible(el)&&!el.closest(excluded+','+unsafe)&&!el.matches(':disabled,[role=link]')&&
  !el.querySelector(fields+','+unsafe+',a,button,[role=button],[role=link]')&&
  !captions(el).some(s=>s.length>72||hasSecret(s)||sensitiveField(s)||privateHeading(s)||harmful(s))
}
function button(el:HTMLElement,allowUnboundDefault=false):el is HTMLButtonElement{
 return el instanceof HTMLButtonElement&&!el.form&&!el.hasAttribute('form')&&
  (el.type==='button'&&el.getAttribute('type')==='button'||allowUnboundDefault&&!el.hasAttribute('type'))&&
  !el.closest('a,label,[role=link]')&&!el.disabled&&ordinary(el)
}

const totals=/^(?:unique visitors|total visits|total pageviews|total page views|独立访客|访客数|总访问次数|总浏览量)$/iu
const perVisit=/^(?:views per visit|每次访问浏览量)$/iu
const bounce=/^(?:bounce rate|跳出率)$/iu
const duration=/^(?:visit duration|访问时长|平均访问时长)$/iu
const count=/^(?:0|[1-9]\d{0,6}|[1-9]\d{0,2}(?:,\d{3}){1,2})(?:\.\d{1,3})?\s*(?:[kmb]|万|亿)?$/iu
const percent=/^(?:100(?:\.0{1,2})?|\d{1,2}(?:\.\d{1,2})?)\s*%$/
const elapsed=/^(?:(?:\d{1,2}:)?\d{1,2}:[0-5]\d|(?:\d{1,2}\s*(?:h|小时)\s*)?(?:\d{1,3}\s*(?:m|分)\s*)?\d{1,2}\s*(?:s|秒)|\d{1,3}\s*(?:m|分))$/i
const delta=/^(?:[+−↓↑-]?\s*\d{1,4}(?:\.\d{1,2})?\s*%|[–-])$/u

// Inspect a bounded numeric card only after an exact, direct metric caption.
// Never walk table cells, list rows or an entire dashboard for its text.
function metrics(){
 const labels=document.querySelectorAll<HTMLElement>('div:first-child,span:first-child,dt,h2,h3,h4')
 const found=new Map<string,string>()
 let traffic=0
 for(const el of labels){
  if(el.childNodes.length>5||!el.nextElementSibling||
    el.closest(excluded+',table,li,article [role=row],[role=table],[role=listitem],nav,aside,footer,header'))continue
  const literal=Array.from(el.childNodes).find(n=>n instanceof Text&&n.data.trim())?.textContent
  if(!literal||literal.length>36)continue
  const label=clean(literal)
  const pattern=totals.test(label)?count:perVisit.test(label)?/^\d{1,4}(?:\.\d{1,3})?$/:bounce.test(label)?percent:duration.test(label)?elapsed:undefined
  if(!pattern||!visible(el)||!visible(el.nextElementSibling))continue
  const box=el.parentElement
  if(!box||box===document.body||box.children.length>4||box.querySelector(fields+',table,ul,ol,a,[data-user],[data-private],[aria-busy=true]')||
    box.querySelectorAll('*').length>36)continue
  const parts=lines(box.innerText)
  if(parts.length<2||parts.length>3||parts[0].toLowerCase()!==label.toLowerCase()||
     !pattern.test(parts[1])||hasSecret(parts[1])||parts.length===3&&!delta.test(parts[2]))continue
  const name=label.toLowerCase().replace('page views','pageviews')
  if(found.has(name))return
  found.set(name,parts[0]+' '+parts[1])
  if(totals.test(label))traffic++
 }
 if(traffic>=2&&found.size>=3)return [...found.values()]
}

function choice(el:HTMLAnchorElement){
 if(!(el instanceof HTMLAnchorElement)||!ordinary(el)||el.closest('button')||el.hasAttribute('aria-haspopup')||document.querySelector('base[target]'))return
 const [label,shortcut,...extra]=lines(el.innerText)
 const key=periodKey(label)
 if(!key||extra.length||shortcut&&!/^[a-z0-9]$/i.test(shortcut))return
 const raw=el.getAttribute('href')
 if(!raw||/[\s#%\\]/u.test(raw)||/^\/\//.test(raw)||/\/\.{1,2}\//.test(raw))return
 const url=webURL(el.href)
 if(url.origin!==location.origin||url.pathname!==location.pathname||!reportQuery(url.href)||privateRoute(url.href))return
 const q=url.searchParams
 const period=q.get('period'),date=q.get('date'),hint=q.get('keybindHint')
 if(hint!==null&&(!/^[a-z0-9]$/i.test(hint)||shortcut&&hint.toLowerCase()!==shortcut.toLowerCase()))return
 if(key==='yesterday'){
  if(!(period==='yesterday'&&!date||period==='day'&&date))return
 }else if(!matchesPeriodQuery(q,key))return
 return {label,key}
}

/** A popup belongs only to its expanded controller, never to the nearest similar menu. */
export function reportPanel(button:HTMLElement):HTMLElement|undefined{
 const id=button.getAttribute('aria-controls')
 if(!id||!/^[^\s]{1,120}$/u.test(id)||button.getAttribute('aria-expanded')!=='true')return
 const panel=document.getElementById(id)
 if(!panel||panel===document.body||panel.contains(button)||!visible(panel)||panel.closest(excluded)||
    Array.from(document.querySelectorAll('[id]')).filter(e=>e.id===id).length!==1||
    Array.from(document.querySelectorAll(toggles)).some(el=>el!==button&&el.getAttribute('aria-controls')===id&&visible(el)))return
 return panel
}
export function reportExportLabel(el:HTMLElement):string|undefined{
 if(!button(el,true)||el.hasAttribute('aria-expanded')||el.hasAttribute('aria-haspopup'))return
 const label=clean(el.innerText)
 if(/^(?:export stats|export statistics|导出统计数据|导出统计)$/iu.test(label)&&
    captions(el).every(s=>s.toLowerCase()===label.toLowerCase()))return label
}

function adjacent(first:HTMLElement,second:HTMLElement){
 for(let branch:HTMLElement|null=first;branch?.parentElement;branch=branch.parentElement){
  if(branch.parentElement.contains(second))return !!branch.nextElementSibling&&
   (branch.nextElementSibling===second||branch.nextElementSibling.contains(second))
 }
 return false
}
function menuButtons(opener:HTMLElement){
 // A toolbar may have one wrapper per button. Stop at the shared local button
 // group so unrelated global filters can never be promoted to graph menus.
 for(let root=opener.parentElement,depth=0;root&&root!==document.body&&depth<5;root=root.parentElement,depth++){
  const items=Array.from(root.querySelectorAll<HTMLElement>(toggles)).filter(visible)
  if(items.length<2)continue
  if(items.length>3||items[0]!==opener)return
  if(!adjacent(items[0],items[1])||items.length===3&&!adjacent(items[1],items[2]))return
  const others=items.slice(1)
  if(others.every(el=>button(el)&&!clean(el.innerText)&&/^(?:true|false)$/.test(el.getAttribute('aria-expanded')??'')&&
    !el.hasAttribute('aria-pressed')&&!el.hasAttribute('aria-checked')))return others
 }
}

function exportButton(panel:HTMLElement){
 if(panel.querySelector(fields))return
 const matches=Array.from(panel.querySelectorAll<HTMLElement>('button')).filter(el=>!!reportExportLabel(el))
 if(matches.length!==1)return
 const parts=lines(panel.innerText)
 if(parts.length<4||parts.length>9||!/^(?:graph interval|chart interval|图表间隔|图表粒度)$/i.test(parts[0])||
    !parts.slice(1,-1).every(s=>/^(?:hours?|days?|weeks?|months?|years?|小时|天|周|月|年)$/i.test(s)))return
 if(reportExportLabel(matches[0])===parts.at(-1))return matches[0]
}

export function reportView():ReportView|undefined{
 try{
  const url=webURL(location.href)
  if(url.protocol!=='https:'||url.port||url.hash||!(summaryRoute(url.href)||url.pathname==='/')||
    url.search&&!reportQuery(url.href)||privateRoute(url.href)||hasSecret(document.title)||sensitiveField(document.title)||
    document.querySelector('input[type=password],input[autocomplete^="cc-"],input[autocomplete="one-time-code"]'))return
  const dates=Array.from(document.querySelectorAll<HTMLElement>(toggles)).filter(el=>{
   if(!button(el)||!/^(?:true|false)$/.test(el.getAttribute('aria-expanded')??''))return false
   const label=clean(el.innerText)
   return !!periodKey(label)||monthName.test(label)
  })
  if(dates.length!==1||hasPersonalData())return
  const opener=dates[0],adjacent=menuButtons(opener)
  if(!adjacent)return
  const values=metrics()
  if(!values)return
  const targets=new Map<string,HTMLElement>([['rp-period',opener]])
  const menus=adjacent.map((el,i)=>{
   const ref='rp-menu-'+(i+1)
   targets.set(ref,el)
   return ref
  })
  const snapshot:ReportSnapshot={period:clean(opener.innerText),opener:'rp-period',menus,metrics:values}
  const expanded=[opener,...adjacent].filter(el=>el.getAttribute('aria-expanded')==='true')
  if(expanded.length>1)return
  const trigger=expanded[0],panel=trigger&&reportPanel(trigger)
  if(panel&&trigger===opener){
   const options:NonNullable<ReportSnapshot['options']>=[],seen=new Set<string>()
   for(const el of panel.querySelectorAll<HTMLAnchorElement>('a[href]')){
    const item=choice(el)
    if(!item)continue
    if(seen.has(item.key))return
    seen.add(item.key)
    const ref='rp-choice-'+(options.length+1)
    targets.set(ref,el)
    options.push({label:item.label,ref})
   }
   if(options.length)snapshot.options=options
  }else if(panel){
   snapshot.openMenu=menus[adjacent.indexOf(trigger)]
   const el=exportButton(panel)
   if(el){
    snapshot.exportRef='rp-export'
    snapshot.exportLabel=reportExportLabel(el)
    targets.set(snapshot.exportRef,el)
   }
  }
  return {snapshot,targets}
 }catch{return}
}
