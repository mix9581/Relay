import {sensitiveSectionContext,type PublicSection} from '../shared/public-sections.js'
import {permitURL} from './policy.js'

export type CardReader=(el:Element,limit:number,mode?:'caption'|'rows')=>string
type Binding={pair:PublicSection;element:HTMLElement}
const normalize=(s:string)=>s.normalize('NFKC').replace(/\s+/gu,' ').trim()
const headings='h1,h2,h3,h4,h5,h6,[role=heading]'
const context=/客户信息|个人资料|联系人|电话|通讯录|个人中心|配送地址|身份证|收货人|签名|仅本人|以下价格|页面仅供|备注[:：]|[†‡※*]|\b(?:customer records?|phone number|member details|my bookings|logged in)\b/iu

/** Check only rendered text fragments currently in the viewport. Text below
 * the fold still has to pass all clipping checks in the shared reader. */
function uncovered(el:HTMLElement){
 const range=document.createRange()
 range.selectNodeContents(el)
 const rects=Array.from(range.getClientRects()).filter(r=>r.width>1&&r.height>1)
 if(!rects.length||rects.length>48)return false
 for(const r of rects){
  if(r.bottom<=0||r.top>=document.documentElement.clientHeight)continue
  const y=(Math.max(r.top,0)+Math.min(r.bottom,document.documentElement.clientHeight))/2
  for(const ratio of [0.1,0.5,0.9]){
   const hit=document.elementFromPoint(r.left+r.width*ratio,y)
   if(!hit||!el.contains(hit))return false
  }
 }
 return true
}

function publicCaption(root:HTMLElement,heading:HTMLElement,label:string){
 const caption=heading.firstElementChild
 const links=root.querySelectorAll('a')
 if(!links.length)return true
 if(!(caption instanceof HTMLAnchorElement)||heading.childElementCount!==1||normalize(caption.innerText)!==label||links.length>2)return false
 try{
  for(const a of links){
   const raw=a.getAttribute('href')
   if(!raw||/[\s?#\\]/u.test(raw)||a.hasAttribute('download')||a.href!==caption.href||permitURL(a.href,location.origin)!==a.href)return false
   if(a!==caption&&(a.childElementCount!==1||!(a.firstElementChild instanceof HTMLImageElement)||a.textContent?.trim()))return false
  }
 }catch{return false}
 return true
}

function contained(inner:HTMLElement,root:HTMLElement){
 const a=inner.getBoundingClientRect(),b=root.getBoundingClientRect()
 return a.top>=b.top-1&&a.bottom<=b.bottom+1&&a.left>=b.left-1&&a.right<=b.right+1
}

/** Read a complete visible repeated card, never the destination of its link.
 * The original plain heading/paragraph reader handles simpler article text. */
export function businessCard(heading:HTMLElement,read:CardReader,echoed:(s:string)=>boolean,restricted:string,generated:(el:Element)=>boolean):Binding|undefined{
 const root=heading.closest<HTMLElement>('article,li')
 if(!root||!root.parentElement||root.parentElement.childElementCount>160||root.parentElement.closest('li,article'))return
 const area=heading.parentElement!,next=heading.nextElementSibling
 if(!heading.querySelector('a')&&!next?.querySelector('br')&&(!next||!next.nextElementSibling&&next.childElementCount<2))return
 const sibling=(el:Element|null)=>el?.tagName===root.tagName
 if(!sibling(root.previousElementSibling)&&!sibling(root.nextElementSibling))return
 const label=read(heading,48,'caption')
 if(!label)return
 // A rejected second body still makes a repeated visible name ambiguous.
 const omit={pair:{label,body:''},element:heading}
 if(root.querySelectorAll('*').length>32||(root.textContent?.length??0)>1600||root.querySelector(restricted)||
   root.querySelector('li,article,table,details,[aria-labelledby],[aria-describedby],[role=tab],[role=tabpanel][hidden]')||
   root.querySelectorAll(headings).length!==1||root.querySelector(headings)!==heading||
   !publicCaption(root,heading,label)||area.firstElementChild!==heading||!next||!uncovered(heading))return omit
 const wrapped=area.childElementCount===2&&next instanceof HTMLDivElement
 const rows=wrapped?Array.from(next.children):Array.from(area.children).slice(1)
 if(!rows.length||rows.length>3)return omit
 for(const el of [root,...root.querySelectorAll('*')]){
  if(generated(el)||el.matches('[hidden],[aria-hidden=true],[inert]')||el.hasAttribute('aria-label')&&
    normalize(el.getAttribute('aria-label')!)!==normalize(el.textContent??''))return omit
  if(el instanceof HTMLImageElement&&el.alt&&normalize(el.alt)!==label)return omit
 }
 const facts:string[]=[]
 let bottom=heading.getBoundingClientRect().bottom
 for(const el of rows){
  if(!(el instanceof HTMLParagraphElement)||el.querySelectorAll('br').length>3||!contained(el,root)||
     el.getBoundingClientRect().top<bottom-1)return omit
  const line=read(el,180,'rows')
  if(!line||!uncovered(el))return omit
  facts.push(line)
  bottom=el.getBoundingClientRect().bottom
 }
 const body=facts.join(' '),text=normalize(root.innerText)
 if(text!==label+' '+body||normalize(root.textContent??'').replaceAll(' ','')!==text.replaceAll(' ','')||
   context.test(text)||sensitiveSectionContext(text)||echoed(body)||echoed(text))return omit
 const element=rows.length===1?rows[0] as HTMLElement:wrapped?next:area
 return {pair:{label,body},element}
}

const schedule=/^(?:(?:(?:场馆|中心|本馆|园区|门店|服务|咨询|营业|开放|工作|接待|参观|售票|办公)){1,2}时间|(?:opening|working|service|office|visiting|business|store) hours)$/iu
const moment=/^(?:(?:最早|最迟|最晚|最末|停止|最后|开始|结束)?(?:开馆|闭馆|开园|闭园|开放|开门|关门|售票|入园|入馆|入场|进场|入内|检票|进馆|进园|营业|打烊|午休|离场|退场|接待)(?:时间|时刻|时段)?|(?:周|星期)[一二三四五六天日]|开场|散场|(?:last |first )?(?:entry|admission|opens?|closes?|opening|closing|access|entrance|check-in)(?: time)?)$/iu
const time=/^(?:[01]?\d|2[0-3])\s*:\s*[0-5]\d$/u

/** A timetable is one quote, not individual unqualified times. Adjacent
 * navigation is omitted only when all of its visible text is link labels. */
export function groupedHours(node:HTMLElement,label:string,read:CardReader,echoed:(s:string)=>boolean,blocked:string,generated:(el:Element)=>boolean):Binding|undefined{
 const layout=node.nextElementSibling
 if(!schedule.test(label)||!(layout instanceof HTMLDivElement)||node.parentElement?.childElementCount!==2||
    !layout.querySelector(':scope > div')||!layout.querySelector('p')||!uncovered(node))return
 const omit={pair:{label,body:''},element:node}
 if(layout.querySelectorAll('*').length>56||(layout.textContent?.length??0)>1600)return omit
 let main=layout
 const nav=layout.lastElementChild
 if(nav?.querySelector('a')){
  const first=layout.firstElementChild,links=Array.from(nav.querySelectorAll('a'))
  if(layout.childElementCount!==2||!(first instanceof HTMLDivElement)||links.length<2||links.length>12||
     normalize(nav.textContent??'').replaceAll(' ','')!==normalize(links.map(a=>a.textContent).join('')).replaceAll(' ','')||
     links.some(a=>!a.innerText.trim()||a.innerText.length>16||/[\d:：]|除外|不同|另行|时段|注意|通知|例外|仅限|条件|except|notice|note|only/iu.test(a.innerText)))return omit
  main=first
 }
 if(main.closest(blocked)||main.querySelector(blocked)||main.childElementCount!==2||
   !(main.lastElementChild instanceof HTMLParagraphElement)||!main.firstElementChild||
   Array.from(node.parentElement.childNodes).concat(Array.from(layout.childNodes)).some(n=>n.nodeType===3&&n.textContent?.trim())||
   [node.parentElement,layout,main,...main.querySelectorAll('*')].some(el=>generated(el)||el.matches('[aria-labelledby],[aria-describedby],[aria-label]')))return omit
 let grid=main.firstElementChild
 if(grid.childElementCount===1&&grid.firstElementChild)grid=grid.firstElementChild
 const note=main.lastElementChild,tail=read(note,100)
 if(!tail||!uncovered(note)||!contained(note,main))return omit
 const values:string[]=[],seen=new Set<string>()
 for(const cell of grid.children){
  if(cell.matches('i:empty,hr'))continue
  const title=cell.firstElementChild,clock=cell.lastElementChild
  if(!(cell instanceof HTMLElement)||cell.childElementCount!==2||!(title instanceof HTMLElement)||!(clock instanceof HTMLElement)||
    !contained(title,main)||!contained(clock,main)||!uncovered(title)||!uncovered(clock))return omit
  const name=read(title,32),value=read(clock,12)
  if(!moment.test(name)||!time.test(value)||seen.has(name.toLowerCase()))return omit
  seen.add(name.toLowerCase())
  values.push(name,value)
 }
 const body=normalize(main.innerText)
 if(seen.size<2||seen.size>8||body!==[...values,tail].join(' ')||body.replaceAll(' ','')!==normalize(main.textContent??'').replaceAll(' ','')||
   sensitiveSectionContext(body)||context.test(body)||echoed(body)||echoed(label+' '+body))return omit
 return {pair:{label,body},element:main}
}
