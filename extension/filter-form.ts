import type {WorkflowGroup,WorkflowTarget,WorkflowView} from '../shared/workflow.js'
import {fingerprint} from './form-options.js'
import {harmful,hasSecret,privateHeading,sensitiveField} from './policy.js'

const excluded='[data-relay-ui],[hidden],[inert],[aria-hidden=true],[contenteditable],[data-account],[data-user],[data-profile],form,dialog:not([open])'
const fields='input,textarea,select,[contenteditable],[role=textbox],[role=combobox]'
const blocked=/订单|付费|费用|支付|付款|价格|账单|发票|账户|账号|我的|个人资料|私密|客户|联系人|收货|金额|余额|结算|充值|下单|交易|财务|隐私|权限|验证码|凭据|微信号|联系微信|加微信|QQ号|微信[:：]|wechat\s*(?:id|:)|(?:https?:\/\/|www\.|@)|[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|\b(?:orders?|checkout|billing|payments?|fees?|price|cost|charges?|invoice|account|profile|private|credentials?|personal|wallet|customer|balance|my)\b/iu
const filter=/^(?:[\p{L} ]{0,15}(?:筛选|过滤)[\p{L} ]{0,15}|(?:[\p{L} ]+ )?filters?(?: [\p{L} ]+)?)$/iu
const status=/状态|阶段|进度|\b(?:status|stage|phase)\b/i
const format=/形式|方式|模式|\b(?:mode|format|attendance)\b/i
const category=/分类|类型|类别|地区|城市|主题|领域|语言|区域|地点|\b(?:location|region|type|category|city|language|topic)\b/i
const all=/^(?:全部|所有|不限|all\b|any\b)/iu
const lines=(raw:string)=>raw.split(/\r?\n/u).map(s=>s.trim()).filter(Boolean)
function safe(text:string,limit:number){
 return !!text&&text.length<=limit&&!blocked.test(text.normalize('NFKC'))&&!hasSecret(text)&&!sensitiveField(text)&&!privateHeading(text)
}
// Prize pools are public event metadata. Allow a monetary unit in that
// description only, still excluding contacts, balances and billing details.
// These lines are never included in proof or in the result fingerprint.
function safeAnnotation(line:string){
 const award=/奖(?:金|项|励|池)|\b(?:prize|award)s?\b/i.test(line)&&!/(?:个人|实付|收入|支出|可用|已付|退款|到账|提现|奖励记录|我的)/u.test(line)
 return safe(award?line.replaceAll('金额','数额'):line,1500)
}
function shown(node:HTMLElement){
 if(!node.isConnected||node.closest(excluded)||!node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return false
 const box=node.getBoundingClientRect()
 return box.width>=2&&box.height>=2&&box.right>0
}
function ordinary(el:HTMLButtonElement){
 if(el.form||el.getAttribute('type')!=='button'||el.matches(':disabled,[aria-disabled=true],[form],[formaction],[popovertarget],[onclick],[onpointerdown],[onmousedown]')||
    el.closest('a,[role=link],[aria-disabled=true]')||el.querySelector(fields+',a,button,[role=link]'))return false
 return ['aria-label','title'].every(k=>{
  const label=el.getAttribute(k)?.trim()
  return !label||safe(label,64)&&!harmful(label)
 })
}
function trigger(open:boolean){
 if(document.querySelector('input[type=password],input[autocomplete^="cc-"],input[autocomplete="one-time-code"]')||
   privateHeading(document.title)||blocked.test(document.title))return
 for(const h of document.querySelectorAll<HTMLElement>('h1,[role=heading][aria-level="1"]')){
  if(shown(h)&&(h.querySelector(fields)||!safe(h.innerText.trim().replace(/\s+/gu,' '),160)))return
 }
 const candidates=Array.from(document.querySelectorAll<HTMLButtonElement>('button[type=button][aria-label][aria-haspopup=dialog][aria-expanded]'))
   .filter(el=>shown(el)&&filter.test(el.getAttribute('aria-label')!.trim()))
 if(candidates.length!==1)return
 const button=candidates[0]
 if(!ordinary(button)||button.getAttribute('aria-expanded')!==String(open))return
 const caption=button.innerText.trim()
 if(caption&&(!safe(caption.replace(/\s+/g,' '),48)||harmful(caption)))return
 return button
}
export function filterOpener():HTMLButtonElement|undefined{return trigger(false)}

function selected(button:HTMLButtonElement){
 const states=['aria-pressed','aria-checked','aria-selected'].map(k=>button.getAttribute(k)).filter(s=>s!==null)
 const on=Array.from(button.classList).some(c=>/(?:^|[-_])(?:on|active|selected|checked)$/i.test(c)&&!/(?:^|[-_])(?:not|un)[-_]/i.test(c))
 if(states.some(s=>s!=='true'&&s!=='false')||new Set(states).size>1||on&&states[0]==='false')return
 return states.length?states[0]==='true':on
}

function collect(panel:HTMLElement){
 if(panel.querySelector(fields)||panel.closest('form,[aria-busy=true]'))return
 const buttons=Array.from(panel.querySelectorAll<HTMLButtonElement>('button')).filter(shown)
 if(buttons.length<2||buttons.length>64)return
 const groups:WorkflowGroup[]=[],targets=new Map<string,WorkflowTarget>(),parents=new Map<string,HTMLElement>()
 for(const el of buttons){
  const parts=lines(el.innerText),label=parts[0]
  if(/^(?:重置|清除筛选|关闭|reset|clear filters|close)$/i.test(label||el.getAttribute('aria-label')||''))continue
  if(!ordinary(el)||parts.length>2||parts.length===2&&!/^\d{1,6}$/.test(parts[1])||
     !label||!safe(label,32)||harmful(label)||el.hasAttribute('aria-haspopup'))return
  const row=el.parentElement,block=row?.parentElement
  if(!row||!block||!panel.contains(block))return
  const group=lines(block.innerText)[0]
  if(!group||group===label||!safe(group,28)||harmful(group)||!(status.test(group)||format.test(group)||category.test(group)))return
  let target=groups.find(g=>g.label===group)
  if(!target){
   target={label:group,axis:'filter',options:[]}
   groups.push(target)
   parents.set(group,row)
  }
  const active=selected(el)
  if(active===undefined||parents.get(group)!==row||target.options.some(o=>o.label===label))return
  const ref='wk-filter-'+(targets.size+1)
  target.options.push({ref,label,selected:active})
  targets.set(ref,{element:el,group,option:label,selected:active})
 }
 if(!groups.length||groups.length>6||groups.some(g=>g.options.length<2||g.options.length>24||
   g.options.filter(o=>o.selected).length!==1||g.options.filter(o=>all.test(o.label)).length!==1))return
 return {groups,targets}
}

function findPanel(button:HTMLButtonElement){
 const controlled=button.getAttribute('aria-controls')
 if(controlled){
  const area=document.getElementById(controlled)
  if(area&&shown(area))return collect(area)
  return
 }
 const roots=new Set<HTMLElement>()
 for(const el of document.querySelectorAll<HTMLButtonElement>('button[type=button]')){
  if(!shown(el)||el===button)continue
  let node=el.parentElement?.parentElement?.parentElement
  for(let i=0;node&&node!==document.body&&i<4;i++,node=node.parentElement){
   if(node.contains(button)||node.querySelector(fields))break
   if(!shown(node))continue
   const first=lines(node.innerText)[0]??''
   if(/^(?:筛选(?:条件|选项)?|过滤条件|filters?|filter (?:options|by))(?:\s*(?:重置|reset))?$/i.test(first)||
     node.matches('[role=dialog],dialog')&&filter.test(node.getAttribute('aria-label')||'')){
    roots.add(node)
    break
   }
  }
 }
 if(roots.size===1)return collect([...roots][0])
}

// Require a complete dated line. Preserve ranges verbatim instead of calculating dates.
const month='(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)'
const day='(?:0?[1-9]|[12][0-9]|3[01])'
const englishDate=new RegExp('^'+month+'[.]? '+day+'(?:,? 20[0-9]{2})?(?: *[–\u2014~-] *(?:'+month+'[.]? )?'+day+')?,? 20[0-9]{2}$','i')
const numericDate=/^20\d{2}[年./-]\d{1,2}[月./-]\d{1,2}日?(?:\s*(?:至|到|[–\u2014~-])\s*(?:20\d{2}[年./-])?(?:\d{1,2}[月./-])?\d{1,2}日?)?$/
const dated=(line:string)=>line.length<64&&(englishDate.test(line)||numericDate.test(line))
type PublicRow=[title:string,state:string,mode:string,date:string]
type ProtectedRow=[title:undefined,state:string,mode:string]
const unrelated='nav,aside,footer,[role=navigation],[role=dialog],[role=complementary]'
const boundary='ul,ol,[role=list],[role=region],section,main,[role=main]'
const restricted='[data-private],[data-contact],[data-account],[data-profile],[data-user],[aria-busy=true],form'
const unavailable=/身份|联系|微信|正在加载|加载中|\b(?:identity|contacts?|loading)\b/iu

// Identify the list by its public card layout and vocabulary. No selection state
// is used here. A partially loaded or ambiguous list cannot establish a result.
function readList(button:HTMLButtonElement,states:Set<string>,modes:Set<string>){
 const main=button.closest('main,[role=main]')
 const headings=document.querySelectorAll<HTMLElement>('a h2,a h3,a h4')
 if(!headings.length||headings.length>320)return
 const cards=new Map<HTMLAnchorElement,PublicRow|ProtectedRow>(),titles=new Set<string>()
 let region:Element|null=null
 for(const heading of headings){
  const card=heading.closest('a')
  if(!card||!shown(card)||!shown(heading)||card.closest(unrelated)||main&&!main.contains(card)||card.querySelector(fields))continue
  const title=heading.innerText.trim(),body=card.innerText
  // The heading owns the title. Organizers, repeated titles and editorial
  // badges may appear on either side of it. None are evidence fields.
  const rows=lines(body).filter(line=>line!==title)
  const phases=rows.filter(line=>states.has(line))
  // A separate recruitment or news section may share a format or a date.
  // Establish the event area by status, then check all its siblings below.
  if(!phases.length)continue
  const formats=rows.filter(line=>modes.has(line))
  const dates=rows.filter(dated)
  const area=card.closest(boundary)??card.parentElement
  if(!area||region&&region!==area||card.closest(restricted)||card.querySelector(restricted)||body.length>1500||
     /正在加载|加载中|\bloading\b/iu.test(body.normalize('NFKC'))||
     card.querySelectorAll('h2,h3,h4').length!==1||!title||titles.has(title)||
     phases.length!==1||formats.length!==1||dates.length!==1)return
  region=area
  // A protected title still vetoes full proof. Keep its tags only to reject
  // stale selections. It cannot contribute either value to a mixed axis.
  if(!safe(title,128)){
   cards.set(card,[undefined,phases[0],formats[0]])
   continue
  }
  // Descriptions of a discarded card never contribute to the baseline.
  if(rows.some(line=>line!==dates[0]&&!safeAnnotation(line)))return
  titles.add(title)
  cards.set(card,[title,phases[0],formats[0],dates[0]])
 }
 if(!region||!cards.size)return
 // A sibling can be missing a heading or its tags during a rerender. Do not
 // silently drop a member of the same repeated list when collecting proof.
 const parents=new Set([...cards.keys()].map(card=>card.parentElement))
 const links=region.querySelectorAll('a')
 if(links.length>640)return
 for(const link of links){
  if(cards.has(link)||!shown(link)||link.closest(unrelated))continue
  if(parents.has(link.parentElement)&&(link.querySelector('h2,h3,h4')||link.querySelector(fields)))return
  if(!link.querySelector(fields)&&lines(link.innerText).some(line=>states.has(line)||modes.has(line)))return
 }
 const rows=[...cards.values()]
 if(rows.some(row=>row[0]===undefined)){
  for(const [card,row] of cards){
   if(row[0]!==undefined&&unavailable.test(card.innerText.normalize('NFKC')))return
  }
 }
 return rows
}

function results(button:HTMLButtonElement,groups:WorkflowGroup[]){
 const phases=groups.filter(g=>status.test(g.label)),modes=groups.filter(g=>format.test(g.label))
 if(groups.length!==2||phases.length!==1||modes.length!==1||phases[0]===modes[0])return
 const values=(g:WorkflowGroup)=>new Set(g.options.filter(o=>!all.test(o.label)).map(o=>o.label))
 const states=values(phases[0]),forms=values(modes[0])
 if([...states].some(s=>forms.has(s)))return
 const list=readList(button,states,forms)
 if(!list)return
 const match=(g:WorkflowGroup,v:string)=>g.options.some(o=>o.selected&&(all.test(o.label)||o.label===v))
 const current=list.every(([,state,mode])=>match(phases[0],state)&&match(modes[0],mode))
 const rows=list.filter((row):row is PublicRow=>row[0]!==undefined)
 if(rows.length!==list.length){
  if(!current||rows.length<2)return
  const mixedFilters:('status'|'format')[]=[]
  if(rows.some(row=>row[1]!==rows[0][1]))mixedFilters.push('status')
  if(rows.some(row=>row[2]!==rows[0][2]))mixedFilters.push('format')
  return mixedFilters.length?{mixedFilters}:undefined
 }
 const resultKey=fingerprint(rows)
 if(!current)return {resultKey}
 return {resultKey,proof:rows.slice(0,3).map(row=>row.join(' · '))}
}

export function filterView():WorkflowView|undefined{
 const button=trigger(true)
 if(!button)return
 const panel=findPanel(button)
 if(!panel)return
 const {groups,targets}=panel
 return {snapshot:{kind:'filter',title:button.getAttribute('aria-label')!.trim(),groups,...results(button,groups)},targets}
}
