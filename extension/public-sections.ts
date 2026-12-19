import {businessCard,groupedHours,type CardReader} from './public-cards.js'
import {literalScope} from './literal.js'
import {guardForValues} from '../shared/public-context.js'
import {type PublicSection,sectionIdentity,validPublicSection,sensitiveSectionContext} from '../shared/public-sections.js'
import {lossyNotation,tariffTable} from './public-tariffs.js'
import {permitURL} from './policy.js'

type Visible=(element:Element)=>boolean
type Reader=CardReader
type Binding={pair:PublicSection;element:HTMLElement}
const restricted='header,footer,nav,aside,dialog,form,fieldset,output,pre,code,button,textarea,input,select,template,script,style,iframe,object,canvas,svg,[hidden],[inert],[contenteditable],[data-relay-ui],#relay-desktop-host,[onclick],[onpointerdown],[onmousedown],[aria-hidden=true],[aria-disabled=true],[aria-busy=true],[aria-live]:not([aria-live=off]),[data-ad],.ad,[role=banner],[role=alert],[role=dialog],[role=status],[role=timer],[role=form],[role=menu],[role=tablist],[role=button],[role=link],[role=navigation],[role=complementary],[role=textbox],[role=combobox],[role=search]'
const blocked=restricted+',a'
const inline='b,strong,span,small,i,em,mark,abbr'
const title='h2,h3,h4,[role=heading]:is([aria-level="2"],[aria-level="3"],[aria-level="4"])'
const cards=':is(article,li,section,div) > :is(p,div,b,span,strong):first-child:nth-last-child(2)'
const candidates=title+',dt,details[open] > summary,table,'+cards
const normalize=(value:string)=>value.normalize('NFKC').replace(/\s+/gu,' ').trim()
const subject=/产品|规格|型号|服务|功能|项目|计费项|费用项|资费|参数|配置|方案|套餐|类别|类型|课[程目]|主题|问题|内容|模块|活动|事项|车站|区域|城市|\b(?:model|product|service|feature|item|metric|topic|class|course|region|package|plan|specification|question|parameter|type)\b/iu
const numberOnly=/^[+\-]?[\d.,\s:/()~]+$/u
const qualifier=/^(?:计费方式|计费项|计量方式|计价方式|费用项|规格|级别|服务区域|地区|区域|型号|服务类型|类别|分类|单位|范围|type|region|mode|model|tier|service level|unit)$/iu
function generated(el:Element){
 return ['::before','::after'].some(p=>!['none','normal','""',"''"].includes(getComputedStyle(el,p).content))
}

function clipped(el:HTMLElement){
 const rect=el.getBoundingClientRect()
 if(rect.right<=0||rect.bottom+scrollY<=0)return true
 for(let p:HTMLElement|null=el;p&&p!==document.body;p=p.parentElement){
  const s=getComputedStyle(p)
  if(s.clip!=='auto'||s.clipPath!=='none'||s.maskImage!=='none'||s.filter!=='none'||Number(s.opacity)<0.05||
     s.webkitLineClamp!=='none'||s.animationName!=='none')return true
  if(s.overflowX==='visible'&&s.overflowY==='visible')continue
  const r=p.getBoundingClientRect()
  if(/hidden|clip/.test(s.overflowX)&&(rect.left<r.left-1||rect.right>r.right+1||p===el&&el.scrollWidth>el.clientWidth+1))return true
  if(/hidden|clip/.test(s.overflowY)&&(rect.top<r.top-1||rect.bottom>r.bottom+1||p===el&&el.scrollHeight>el.clientHeight+1))return true
 }
 return false
}

/** Read a complete passage or nothing. The raw text check prevents a hidden
 * qualifying word from changing the meaning of the visible part. */
export function passageReader(visible:Visible,echoed:(text:string)=>boolean):Reader{
 const intact=literalScope()
 return (el,max,mode)=>{
  const linked=mode==='caption'&&el.childElementCount===1&&el.firstElementChild instanceof HTMLAnchorElement?el.firstElementChild:null
  if(!(el instanceof HTMLElement)||el.closest(blocked)||!visible(el)||!intact(el)||el.querySelector(linked?restricted:blocked)||
     (el.textContent?.length??0)>720||el.querySelectorAll('*').length>16||clipped(el))return ''
  const text=normalize(el.innerText)
  // Only the business-card reader treats a direct line break as a word boundary.
  const raw=mode==='rows'?Array.from(el.childNodes,n=>n instanceof HTMLBRElement?' ':n.textContent).join(''):el.textContent??''
  if(!text||text.length>max||normalize(raw)!==text||echoed(text))return ''
  for(const node of [el,...el.querySelectorAll('*')]){
   if(mode==='rows'&&node instanceof HTMLBRElement&&node.parentElement===el){
    if(node.attributes.length||!node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||generated(node))return ''
    continue
   }
   if(!(node instanceof HTMLElement)||node!==el&&((node!==linked&&!node.matches(inline))||!visible(node)||clipped(node))||
      node.matches('[aria-labelledby],[aria-describedby],[headers],[tabindex]')||
      node.ariaLabel&&normalize(node.ariaLabel)!==normalize(node.innerText))return ''
   const style=getComputedStyle(node)
   if(Number.parseFloat(style.fontSize)<5||Number.parseFloat(style.textIndent)<-1||Number.parseFloat(style.textIndent)>=node.getBoundingClientRect().width||
     /^(?:absolute|fixed|sticky)$/.test(style.position))return ''
   if(lossyNotation(node)||generated(node))return ''
  }
  return text
 }
}

// Never skip intervening prose, nested containers or unlabelled paragraphs.
function adjacent(el:Element){
 let n=el.nextSibling
 while(n&&(n.nodeType===Node.COMMENT_NODE||n.nodeType===Node.TEXT_NODE&&!n.textContent?.trim()))n=n.nextSibling
 return n
}
function passage(el:Element){
 if(el.tagName==='DT'&&el.previousElementSibling?.tagName==='DT')return
 const next=adjacent(el)
 if(!(next instanceof HTMLElement)||!next.matches(el.tagName==='DT'?'dd':'p,div,span'))return
 const tail=adjacent(next)
 if(tail&&(!(tail instanceof HTMLElement)||!tail.matches(title+',dt,article,section,details,dl,table,hr')))return
 // One wrapper around a paragraph is fine. Do not join multiple paragraphs.
 if(next.childElementCount===1&&next.firstElementChild instanceof HTMLParagraphElement&&
  normalize(next.textContent??'')===normalize(next.firstElementChild.textContent??'')&&
  !next.matches(blocked)&&!generated(next)&&!next.matches('[aria-label],[aria-labelledby]'))return next.firstElementChild
 return next
}
function card(el:Element,label:string){
 if(/[?？]$/u.test(label))return true
 const parent=el.parentElement!
 if(Array.from(parent.childNodes).some(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.trim()))return false
 const same=(s:Element|null)=>s?.tagName===parent.tagName&&s.childElementCount===2&&
   s.firstElementChild?.tagName===el.tagName&&s.lastElementChild?.tagName===el.nextElementSibling?.tagName
 return same(parent.previousElementSibling)||same(parent.nextElementSibling)
}

/** Rows retain the printed name and units verbatim. Do not manufacture facts
 * by guessing a unit from a header or pairing a value with a different row. */
function tableRows(table:HTMLTableElement,read:Reader,visible:Visible):Binding[]{
 if(!visible(table)||table.parentElement?.closest('table')||table.closest(blocked)||table.querySelector('table,'+blocked)||
    table.tFoot||table.tBodies.length!==1||table.rows.length<2||table.rows.length>65||tariffTable(table))return []
 if(table.caption&&(!visible(table.caption)||sensitiveSectionContext(table.caption.innerText)))return []
 const [heading,...body]=Array.from(table.rows)
 const count=heading.cells.length
 if(count<2||count>4||table.tHead&&table.tHead.rows.length!==1)return []
 const pairs:Binding[]=[]
 for(const row of [heading,...body]){
  if(!visible(row)||getComputedStyle(row).display!=='table-row'||row.cells.length!==count)return []
  const cells=Array.from(row.cells,(cell,i)=>{
   const header=row===heading
   if(cell.colSpan!==1||cell.rowSpan!==1||getComputedStyle(cell).display!=='table-cell'||
    (header?cell.tagName!=='TH':i>0&&cell.tagName!=='TD')||
    cell.scope&&cell.scope!==(header?'col':i===0?'row':''))return ''
   return read(cell,header||i===0?48:180)
  })
  if(!cells.every(Boolean))return []
  const literal=normalize(row.innerText)
  if(literal!==cells.join(' '))return []
  if(row===heading){
   if(!subject.test(cells[0])||new Set(cells.map(sectionIdentity)).size!==count||sensitiveSectionContext(literal)||
      !cells.slice(1,-1).every(c=>qualifier.test(c))||/用户|客户|名单|病人|个人|成绩|person/i.test(literal))return []
   continue
  }
  if(cells.slice(1).some(c=>numberOnly.test(c)))return []
  pairs.push({pair:{label:cells[0],body:literal},element:row.cells[count-1]})
 }
 return pairs
}

/** This adapter never expands, clicks, fetches or saves anything. Call it
 * only after the page's sensitive data and verification checks. */
export function collectPublicSections(visible:Visible,onRead?:(pair:PublicSection,element:HTMLElement)=>void):PublicSection[]{
 try{
  if(window.top!==window||location.search||location.hash||permitURL(location.href,location.origin)!==location.href||
     sensitiveSectionContext(document.title)||document.designMode==='on'||document.querySelector('[contenteditable=true]'))return []
  const nodes=document.querySelectorAll<HTMLElement>(candidates)
  if(!nodes.length||nodes.length>600)return []
  const controls=document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input:not([type=hidden],[type=checkbox],[type=radio],[type=submit],[type=button]),textarea')
  if(controls.length>128||Array.from(controls).some(n=>n.type==='password'&&visible(n)))return []
  for(const h of document.querySelectorAll<HTMLElement>('h1,[role=heading][aria-level="1"]')){
   if(visible(h)&&!h.closest(blocked)&&sensitiveSectionContext(h.innerText))return []
  }
  const privateBlocks=new Set<Element>()
  for(const el of nodes){
   if(!el.matches(title+',dt')||!visible(el)||el.closest(blocked)||!sensitiveSectionContext(el.innerText))continue
   privateBlocks.add(el.closest('article,section,details,dl,li')??el.parentElement!)
  }
  const echoed=guardForValues(location.href,Array.from(controls,n=>n.value))
  const read=passageReader(visible,echoed)
  const pairs:Binding[]=[]
  for(const node of nodes){
   if(Array.from(privateBlocks).some(el=>el.contains(node)))continue
   if(node instanceof HTMLTableElement){pairs.push(...tableRows(node,read,visible));continue}
   if(node.closest('table,'+blocked)||node.matches('dt')&&!node.closest('dl'))continue
   if(node.matches(title)){
    const binding=businessCard(node,read,echoed,restricted,generated)
    if(binding){pairs.push(binding);continue}
   }
   const label=read(node,48)
   if(!label)continue
   const hours=groupedHours(node,label,read,echoed,blocked,generated)
   if(hours){pairs.push(hours);continue}
   if(node.matches(cards)&&!node.matches(title)&&!card(node,label))continue
   const element=passage(node)
   pairs.push({pair:{label,body:element?read(element,180):''},element:element??node})
  }
  // Count all visible labels before limiting results. A duplicate beyond
  // the display cap must still disqualify the earlier item.
  const seen=new Set<string>(),ambiguous=new Set<string>()
  for(const {pair:{label,body}} of pairs){
   for(const key of ['l:'+sectionIdentity(label),'b:'+sectionIdentity(body)]){
    if(seen.has(key))ambiguous.add(key)
    seen.add(key)
   }
  }
  const accepted=pairs.filter(({pair:p})=>validPublicSection(p)&&!ambiguous.has('l:'+sectionIdentity(p.label))&&
    !ambiguous.has('b:'+sectionIdentity(p.body))).slice(0,24)
  for(const {pair,element} of accepted)onRead?.(pair,element)
  return accepted.map(binding=>binding.pair)
 }catch{return []}
}
