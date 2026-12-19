import {literalScope,literalStyle,readableInk} from './literal.js'
import {lossyTableText,type PublicTable} from '../shared/public-table.js'
import {guardForValues} from '../shared/public-context.js'
import {sectionIdentity,sensitiveSectionContext,validPublicSection,type PublicSection} from '../shared/public-sections.js'
import {permitURL} from './policy.js'

type Visible=(el:Element)=>boolean
type Read=(el:HTMLElement)=>string|undefined
type Slot={element:HTMLTableCellElement;text:string;x:number;y:number;width:number;height:number}
type Candidate={pair:PublicSection;element:HTMLTableCellElement;priority:number}
const norm=(s:string)=>s.normalize('NFKC').replace(/\s+/gu,' ').trim()
const headings='h1,h2,h3,h4,h5,h6,[role=heading]'
const blocked='header,footer,nav,aside,dialog,form,fieldset,output,button,input,a,textarea,select,script,svg,iframe,template,[data-relay-ui],#relay-desktop-host,[onclick],[onpointerdown],[onmousedown],[contenteditable],[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[aria-busy=true],[aria-live]:not([aria-live=off]),[role=alert],[role=status],[role=dialog],[role=form],[role=button],[role=link],[role=navigation],[role=textbox],[role=combobox]'
const axis=/^(?:产品(?:名称|类别|类型|型号)?|项目(?:名称|类型)?|业务(?:项目|类型)?|服务(?:类别|类型|名称|区域)?|计费(?:项|项目|类型|类别|内容|方式)|收费(?:项|项目|类别)|费用(?:项|类型|类别)|资费(?:项|类型|名称)|类型|类别|分类|区域|地区|型号|规格|配置|套餐|方案|功能|参数(?:名称)?|适用范围|计量|分级|级别|阶梯|用量|时长|条件|范围|category|type|model|item|metric|product|plan|package|region|level|tier|service|feature|condition|range|usage|duration)$/iu
const optional=/^(?:计量|阶梯|用量|条件|范围|tier|condition|range|usage)$/iu
const unit=/(?:\d(?:\.\d+)?\s*(?:元|人民币|美元|港元|欧元|件|个|次|分钟|小时|毫秒|秒|天|月|年|度|立方米|平方米|公里|千米|米|厘米|毫米|千克|克|吨|毫升|升|%|(?:[kmgtp]i?b|[km]?[bw]|kwh|[mkc]?m|kg|mg|ml|gbps|mbps|ghz|mhz|ms|hours?|days?|months?|years?|usd|cny|eur)\b)|[¥€$£]\s*\d)/iu
const each=/^(?:计费单位|计量单位|计价单位|收费单位|单位|unit|price unit)$/iu
const noEvidence=/[†‡*※]|限时|优惠|折扣|起价|原价|另计|详见|参见|以.+为准|^\s*(?:N\/A|无|免费|不涉及|面议|按需|起|待定|[-/]+)\s*$|(?:\d|元)\s*起|see note|from\s*[$€£]|starts? at/iu

const conditionColumn=/条件|限额|配额|阈值|用户|分区|地区|区域|范围|时段|用量|门槛|限制|阶梯|生效|到期|时长|地域|上下限|起止|备[注註]|附[注註]|说明|须知|适用|优惠|折扣|\b(?:tier|region|condition[s]?|threshold|limits?|quota|duration|remarks?|notes?|restrictions?|eligibility|terms?|exceptions?)\b/iu
const note=/^(?:注[意释]?|備註|备注|附注|说明|提示|小贴士)[:：\s\d]/u
const caveat=/[†‡*※]|只(?:对|在|适用)|仅(?:对|在|限|供|适用)|限时|首月|首年|适用于|以.+为准|另计|不含税|限.+(?:地区|区域|用户)|\b(?:only|notes?|except|excluding|subject to|limited to|first month|new users?)\b/iu
const money=/计价|收费|计费|价格|价目|票价|费率|单价|标价|资费|费用|报价|售价|定价|折扣|人民币|[¥€£$]|(?:^|[\d( /])(?:元|美元|港元|欧元)(?:$|[) /])|\b(?:pricing|prices?|fares?|tariffs?|costs?|fees?|charges?|billing|usd|eur|gbp|hkd|cny|rmb|dollars?|cents?)\b/iu
const tariff=/计价|收费|计费|计量|价格|价目|费率|单价|标价|资费|费用|报价|售价|定价|折扣|单位|人民币|[¥€£$]|\d\s*(?:[万亿千百]?[美港澳新欧日加韩英]?元|块钱|美金|卢布|英镑|圆[整起])|\b(?:pricing|prices?|tariffs?|costs?|fees?|rates?|charges?|units?|billing|usd|eur|gbp|hkd|cny|rmb|dollars?|cents?)\b/iu

/** Both table adapters use this same decision. A tariff that fails the
 * stricter scope checks must never reappear as an unqualified text row. */
export function tariffTable(table:HTMLTableElement){
 if(table.caption&&tariff.test(norm(table.caption.textContent??'')))return true
 for(const row of table.rows){
  for(const cell of row.cells){
   const text=norm(cell.textContent??'')
   if(tariff.test(text)||/^[+\-]?\d/.test(text)&&unit.test(text))return true
  }
 }
 return false
}
/** NFKC and innerText can silently change 10³ or styled exponents into 103.
 * Do not present such an observation as an exact quotation. */
export function lossyNotation(el:HTMLElement){
 const style=getComputedStyle(el)
 return !literalStyle(el,style)||!readableInk(style)||lossyTableText(el.textContent??'')
}

function obscured(el:HTMLElement){
 const r=el.getBoundingClientRect(),s=getComputedStyle(el)
 if(r.right<=0||r.bottom+scrollY<=0||s.clipPath!=='none'||s.clip!=='auto'||s.maskImage!=='none'||s.filter!=='none'||
   s.transform!=='none'||s.translate!=='none'||s.webkitLineClamp!=='none'||Number(s.opacity)<0.1||
   /^(?:absolute|fixed)$/.test(s.position)||s.textDecorationLine.includes('line-through')||s.animationName!=='none')return true
 if(/hidden|clip/.test(s.overflowX)&&el.scrollWidth>el.clientWidth+1||
   /hidden|clip/.test(s.overflowY)&&el.scrollHeight>el.clientHeight+1)return true
 return ['::before','::after'].some(p=>!/^(?:none|normal|"\s*"|'\s*')$/.test(getComputedStyle(el,p).content))
}
function clipped(table:HTMLTableElement){
 const rect=table.getBoundingClientRect()
 for(let p=table.parentElement;p&&p!==document.body;p=p.parentElement){
  const s=getComputedStyle(p),box=p.getBoundingClientRect()
  if(s.clipPath!=='none'||s.maskImage!=='none'||s.clip!=='auto'||s.filter!=='none'||Number(s.opacity)<0.1||
    /hidden|clip/.test(s.overflowX)&&(rect.left<box.left-1||rect.right>box.right+1)||
    /hidden|clip/.test(s.overflowY)&&(rect.top<box.top-1||rect.bottom>box.bottom+1))return true
 }
 return false
}
function reader(visible:Visible,echoed:(s:string)=>boolean):Read{
 const intact=literalScope()
 return el=>{
  if(el.closest(blocked)||!intact(el)||el.matches('[headers],[aria-labelledby],[aria-describedby],[tabindex]')||
     (el.textContent?.length??0)>320||el.querySelectorAll('*').length>10)return
  const text=norm(el.innerText)
  if(text!==norm(el.textContent??'')||text.length>96||el.tagName!=='TD'&&echoed(text)||sensitiveSectionContext(text)||
    el.ariaLabel&&norm(el.ariaLabel)!==text)return
  for(const node of [el,...el.querySelectorAll('*')]){
   if(node!==el&&node.matches('br:last-child')&&!node.nextSibling)continue
   if(!(node instanceof HTMLElement)||node!==el&&!node.matches('b,em,strong,i,span,small,abbr')||!visible(node)||obscured(node)||lossyNotation(node))return
   const s=getComputedStyle(node),indent=parseFloat(s.textIndent)
   if(node!==el&&node.matches('[title],[aria-label],[role],[aria-describedby]')||
     parseFloat(s.fontSize)<5||indent<-1||indent>=node.getBoundingClientRect().width)return
  }
  return text
 }
}

/** Never detach an immediately adjacent qualification from the price.
 * A neighbouring table or another titled block has its own scope. */
function qualification(node:HTMLElement,before:boolean,transfers?:string[]){
 let next=before?node.previousSibling:node.nextSibling
 while(next&&(next.nodeType===Node.COMMENT_NODE||next.nodeType===Node.TEXT_NODE&&!next.textContent?.trim()||
    next instanceof HTMLParagraphElement&&!next.textContent?.trim()&&!next.children.length))
  next=before?next.previousSibling:next.nextSibling
 if(!next)return false
 if(next.nodeType===Node.TEXT_NODE)return true
 if(!(next instanceof HTMLElement)||next.matches(headings+',table,script,style,nav,header,footer')||
    next.querySelector('table,'+headings))return false
 const text=norm(next.textContent??'')
 if(caveat.test(text))return true
 if(!note.test(text))return false
 // A clearly named transfer between two usage counters invalidates both
 // counters, not unrelated charges. Reject additional clauses and ranges.
 if(before||!transfers||transfers.length||text.length>260||!next.matches('p,small')||
   norm(next.innerText)!==text||next.querySelector('br,s,del,sup,sub')||
   /除外|其余|其他|所有|优惠|折扣|单价|价格|\d\s*[%元]|[;；]/u.test(text))return true
 const sentence=text.replace(/。(?:点击)?(?:查看)?详情$/u,'').replace(/。$/u,'')
 if(/[。!?！？]/u.test(sentence))return true
 const names=[...sentence.matchAll(/[「“]([^「」“”]{2,48})[」”]/gu)]
 if(names.length<2||names.length>3||new Set(names.map(m=>m[1])).size!==2||
    !names.every(m=>/(?:次数|数量|时长|流量|条数|用量|请求数|容量|额度)$/u.test(m[1]))||
    !/^(?:合并)?(?:记入|计入|并入|纳入)[^,，。]{0,40}$/u.test(sentence.slice(names[0].index!+names[0][0].length,names[1].index))||
    !/^(?:中|内)?(?:[,，]不再单独[^，,。]{1,60})?$/u.test(sentence.slice(names[1].index!+names[1][0].length)))return true
 transfers.push(...new Set(names.map(m=>sectionIdentity(m[1]))))
 return false
}

/** A row in a region switcher is valid only when exactly one selected tab
 * maps to the only visible panel at the same position. No switch is clicked. */
function context(table:HTMLTableElement,read:Read,visible:Visible,transfers?:string[]){
 const parts:string[]=[]
 if(table.caption){
  const text=read(table.caption)
  if(!text)return
  parts.push(text)
 }
 let selected:Element|undefined
 for(let n:HTMLElement|null=table,depth=0;n&&n!==document.body&&depth<9;n=n.parentElement,depth++){
  if(obscured(n)||n.matches('[aria-labelledby],[aria-describedby]')||qualification(n,true)||qualification(n,false,transfers))return
  let prev=n.previousElementSibling
  if(prev?.matches('p')&&!prev.textContent?.trim()&&!prev.querySelector('[href],input,button,img'))prev=prev.previousElementSibling
  if(prev?.matches('p')&&prev.textContent?.trim())return
  const switcher='[role=tablist],[role=tab],[role=radiogroup],select,input[type=radio]'
  if(!selected&&(prev?.matches('ul,ol,'+switcher)||prev?.querySelector(switcher)))return
  if(prev?.matches(headings)&&prev instanceof HTMLElement){
   const text=read(prev)
   if(!text)return
   parts.unshift(text)
   break
  }
  const panels=n.parentElement
  if(!panels||panels.children.length<2||panels.children.length>36)continue
  const bar=panels.previousElementSibling
  const tabs=bar?.matches('[role=tablist],ul,ol')?bar:bar?.querySelector(':scope > :is([role=tablist],ul,ol):only-child')
  if(!tabs)continue
  const names=Array.from(tabs.children)
  const active=names.filter(el=>el.getAttribute('aria-selected')==='true'||el.getAttribute('aria-current')==='true'||
   Array.from(el.classList).some(k=>/(?:^|[-_])(?:active|selected|current)(?:[-_]|$)/i.test(k)))
  const i=Array.from(panels.children).indexOf(n)
  if(selected||active.length!==1||names.length!==panels.children.length||names[i]!==active[0]||
    Array.from(panels.children).some(el=>visible(el)!==(el===n))||!names.every(visible)||
    active[0].getAttribute('aria-selected')==='false'||!visible(tabs))return
  const labels=names.map(el=>el instanceof HTMLElement?read(el):undefined)
  if(labels.some(v=>!v)||new Set(labels.map(v=>sectionIdentity(v!))).size!==labels.length)return
  parts.unshift(labels[i]!)
  selected=n
  const heading=bar?.previousElementSibling
  if(heading instanceof HTMLElement&&heading.matches(headings)){
   const name=read(heading)
   if(!name)return
   parts.unshift(name)
   break
  }
 }
 const explicit=table.closest('[role=tabpanel]')
 if(explicit&&selected!==explicit)return
 return parts
}

/** A separate numeric matrix can carry a unit in its column heading.
 * For prices, retain the same verified region and heading as the tariff reader.
 * Unrelated lengths, weights and timetables do not require a price scope. */
export function matrixTitle(table:HTMLTableElement,values:PublicTable,visible:Visible,echoed:(s:string)=>boolean){
 const {title,rowLabel,columns,rows}=values
 const labels=[title,rowLabel,...columns,...rows.flatMap(row=>[row.label,...row.values])]
 if(!labels.some(text=>money.test(norm(text))))return title
 if(table.closest(blocked)||table.querySelector(blocked)||clipped(table)||columns.some(c=>conditionColumn.test(c))||
    labels.some(text=>caveat.test(text)))return
 const scope=context(table,reader(visible,echoed),visible)
 if(!scope)return
 return [...new Set([...scope,title])].join('·')
}

/** Resolve row and column spans against explicit table sections. Never
 * recover a missing cell by shifting the remainder of a row. */
function grid(rows:HTMLTableRowElement[],width:number,axisCount:number,read:Read,visible:Visible){
 const header=axisCount===0
 const slots=rows.map(()=>Array<Slot|undefined>(width).fill(undefined))
 for(const [y,row] of rows.entries()){
  if(!visible(row)||getComputedStyle(row).display!=='table-row'||obscured(row)||!row.cells.length||row.cells.length>width)return
  let x=0
  for(const cell of row.cells){
   while(slots[y][x])x++
   const w=cell.colSpan,h=cell.rowSpan
   if(w<1||h<1||x+w>width||y+h>rows.length||getComputedStyle(cell).display!=='table-cell'||
     cell.matches('[role]')||header&&(cell.tagName!=='TH'||!['','col','colgroup'].includes(cell.scope))||
     !header&&(!['','row','rowgroup'].includes(cell.scope)||x>=axisCount&&cell.tagName!=='TD'||!!cell.scope&&cell.tagName!=='TH')||
     ['colspan','rowspan'].some(k=>cell.hasAttribute(k)&&!/^[1-9]\d*$/u.test(cell.getAttribute(k)!)))return
   const parent=header?slots[y-1]?.[x]:undefined
   if(parent&&parent.x+parent.width<x+w)return
   const text=read(cell)
   if(text===undefined||header&&!text)return
   const item={element:cell,text,x,y,width:w,height:h}
   for(let r=y;r<y+h;r++)for(let c=x;c<x+w;c++){
    if(slots[r][c])return
    slots[r][c]=item
   }
   x+=w
  }
  if(slots[y].includes(undefined))return
 }
 return slots as Slot[][]
}
function extract(table:HTMLTableElement,read:Read,visible:Visible,echoed:(s:string)=>boolean):Candidate[]{
 if(!visible(table)||table.closest(blocked)||table.parentElement?.closest('table')||table.querySelector('table,'+blocked)||
   table.tBodies.length!==1||table.tFoot||table.matches('[role],[aria-label]')||table.rows.length>70||
   table.querySelectorAll('thead').length>1||getComputedStyle(table).display!=='table')return []
 const head=Array.from(table.tHead?.rows??[]),body=Array.from(table.tBodies[0].rows)
 if(!head.length)while(body[0]?.cells.length&&Array.from(body[0].cells).every(c=>c.tagName==='TH'))head.push(body.shift()!)
 if(!head.length||head.length>4||!body.length||!axis.test(norm(head[0].cells[0]?.innerText??'')))return []
 const width=Array.from(head[0].cells).reduce((n,c)=>n+c.colSpan,0)
 if(width<2||width>16||!tariffTable(table))return []
 const transfers:string[]=[]
 const prefix=context(table,read,visible,transfers)
 if(!prefix||clipped(table)||[table.tHead,table.tBodies[0]].some(el=>el&&getComputedStyle(el).textDecorationLine.includes('line-through')))return []
 const headers=grid(head,width,0,read,visible)
 if(!headers)return []
 const columns=headers[0].map((_,j)=>[...new Set(headers.map(row=>row[j]))].map(c=>c.text))
 const first=columns.findIndex(c=>c.length>1||!axis.test(c[0]))
 if(first<1||first>5||new Set(columns.map(c=>sectionIdentity(c.join('·')))).size!==width||
    columns.slice(first).flat().some(c=>conditionColumn.test(c))||
    columns.flat().some(c=>/人员|人名|身份|年龄|性别|名单|分数|成绩|联系人|客户|员工|私有|personal|client|customer|patient|email|address/iu.test(c)))return []
 const rows=grid(body,width,first,read,visible)
 if(!rows)return []
 if(transfers.length&&!rows.some(row=>row.slice(0,first).some(cell=>transfers.includes(sectionIdentity(cell.text)))))return []
 const result:Candidate[]=[]
 for(const [y,row] of rows.entries()){
  if(row.slice(first).some(cell=>caveat.test(cell.text)))return []
  const axes=row.slice(0,first)
  // A reflected key could affect many rows. A reflected value removes only
  // its own lookup and still participates in duplicate detection.
  if(axes.some((cell,j)=>cell.width!==1||echoed(cell.text)||!cell.text&&!optional.test(columns[j][0])||
    j>0&&(cell.y<axes[j-1].y||cell.y+cell.height>axes[j-1].y+axes[j-1].height)))return []
  const keys=axes.filter(cell=>cell.text)
  if(keys.some(cell=>transfers.some(term=>sectionIdentity(cell.text).includes(term)||term.includes(sectionIdentity(cell.text)))))continue
  if(!keys.length||!keys.some(c=>/\p{L}/u.test(c.text)))continue
  const fields=keys.map(k=>columns[k.x][0]+' '+k.text)
  for(let j=first;j<width;j++){
   const cell=row[j],col=columns[j],text=cell.text
   // Merged amounts may be explanatory notes or exceptions. Do not clone
   // an amount across plans or borrow the unit of a different charge.
   const label=[...prefix,...keys.map(k=>k.text),...col].join('·')
   const explicitUnit=each.test(col.at(-1)!)&&/^(?:[kmgtp]i?b|[kmg]?wh|元|次|万次|天|小时|分钟|秒)(?:\/(?:[kmgtp]i?b|天|月|年|小时|分钟|秒|万次|次)){0,3}$/iu.test(text)
   const body=(cell.width!==1||cell.height!==1||echoed(text)||!unit.test(text)&&!explicitUnit||noEvidence.test(text))?'':[...fields,col.join(' · ')+' '+text].join(' · ')
   result.push({pair:{label,body},element:cell.element,priority:(j-first)*100+y})
  }
 }
 return result
}

/** A read-only, short-lived projection. Only the ordered heading and row
 * labels are eligible for saved choices, never tariff values. */
export function collectPublicTariffs(visible:Visible,onRead?:(pair:PublicSection,element:HTMLElement)=>void):PublicSection[]{
 try{
  const tables=document.querySelectorAll('table')
  if(!tables.length||tables.length>64||window.top!==window||location.search||location.hash||
    permitURL(location.href,location.origin)!==location.href||sensitiveSectionContext(document.title)||
    document.designMode==='on'||document.querySelector('[contenteditable]:not([contenteditable=false])'))return []
  const inputs=document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input:not([type=hidden],[type=checkbox],[type=radio],[type=button],[type=submit]),textarea')
  if(inputs.length>128||Array.from(inputs).some(el=>el.type==='password'&&visible(el)))return []
  const echoed=guardForValues(location.href,Array.from(inputs,el=>el.value))
  const read=reader(visible,echoed)
  const privateAreas=new Set<Element>()
  for(const h of document.querySelectorAll<HTMLElement>(headings)){
   if(!visible(h)||h.closest(blocked)||!sensitiveSectionContext(h.innerText))continue
   if(h.matches('h1,[aria-level="1"]'))return []
   privateAreas.add(h.closest('article,section,details,li')??h.parentElement!)
  }
  const choices:Candidate[]=[]
  let budget=1800
  for(const table of tables){
   if(!visible(table)||Array.from(privateAreas).some(root=>root.contains(table)))continue
   budget-=table.querySelectorAll('td,th').length
   if(budget<0)return []
   choices.push(...extract(table,read,visible,echoed))
  }
  const seen=new Set<string>(),duplicate=new Set<string>()
  for(const {pair:{label,body}} of choices){
   for(const key of ['l:'+sectionIdentity(label),'b:'+sectionIdentity(body)]){
    if(seen.has(key))duplicate.add(key)
    seen.add(key)
   }
  }
  const accepted=choices.sort((a,b)=>a.priority-b.priority).filter(({pair:p})=>validPublicSection(p)&&
   !duplicate.has('l:'+sectionIdentity(p.label))&&!duplicate.has('b:'+sectionIdentity(p.body))&&
   !echoed(p.label)&&!echoed(p.body)).slice(0,24)
  for(const {pair,element} of accepted)onRead?.(pair,element)
  return accepted.map(choice=>choice.pair)
 }catch{return []}
}
