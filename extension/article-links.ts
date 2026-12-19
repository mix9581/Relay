import {absent,helpEndpoint,helpTerm,helpTitle,queryName,unrelated} from './help-query.js'
import {permitURL} from './policy.js'
import {publicArea,scripted} from './public-search.js'

const results=/搜索结果|查找结果|检索结果|查询结果|(?:相关|匹配)的?结果|\b(?:search results?|results? for)\b/iu
const blocked='[aria-busy=true],[aria-hidden=true],[data-private],nav,header,footer,aside,form,[role=navigation],[role=complementary],[role=menu],[role=dialog],[hidden],[inert],[data-ad],[data-sponsored]'
const busy=/正在加载|加载中|正在搜索|\b(?:loading|searching)\b/iu
const caption=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/gu,' ')
const compact=(value:string)=>value.normalize('NFKC').replace(/\s/g,'').toLowerCase()
const excluded=(s:string)=>absent.test(s)||busy.test(s)||s.split('\n').some(line=>unrelated.test(line.trim()))
const shown=(el:HTMLElement)=>el.getClientRects().length>0&&el.checkVisibility({checkVisibilityCSS:true,checkOpacity:true})

// Each heading must belong to the first link itself. An extra heading or
// navigation row ends the group, even if it uses the same wrapper tag.
function cardKind(row:HTMLElement,link:HTMLAnchorElement){
 const text=link.innerText,title=caption(text)
 if(!title||text.length>90||excluded(title)||/[\r\n\u2028\u2029]/u.test(text)||link.title&&caption(link.title)!==title||
    link.closest(blocked)||link.matches('[download],[ping],[target]:not([target="_self"])')||
    scripted(link)||!shown(link)||!publicArea(link)||row.innerText.length>3200||
    row.querySelector('input,button,[contenteditable],iframe,form,nav,[role=navigation],[role=menu]')||
    row.closest('[class*="recommend" i],[class*="suggest" i],[class*="popular" i]')||
    excluded(row.getAttribute('aria-label')??'')||excluded(row.innerText.split('\n').slice(0,2).join('\n')))return
 const summary=Array.from(row.querySelectorAll('p')).find(p=>!p.contains(link)&&!link.contains(p))
 if(!summary||!shown(summary)||summary.innerText.trim().length<8)return
 const headings=row.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6,[role=heading]')
 if(headings.length){
  const heading=headings[0]
  if(headings.length===1&&heading.matches('h2,h3,h4')&&shown(heading)&&caption(heading.innerText)===title&&
     (heading.contains(link)||link.contains(heading)))return heading.tagName
  return
 }
 if(Array.from(row.querySelectorAll<HTMLAnchorElement>('a[href]')).some(a=>a!==link&&a.href===link.href&&shown(a)&&
    (summary.contains(a)||a.contains(summary)||caption(a.innerText)===caption(summary.innerText))))return 'summary'
}

// Only the visible title of a result card qualifies. The site must connect
// this list to the current query. A footer, breadcrumb, suggested link or a
// second action inside a matching card cannot stand in for a result.
export function isHelpArticle(el:HTMLAnchorElement,label:string){
 try{
  if(!helpEndpoint.test(location.pathname)||!helpTitle.test(document.title)||!el.isConnected||
     caption(el.innerText)!==label)return false
  const params=Array.from(new URL(location.href).searchParams)
  if(params.length!==1||!queryName.test(params[0][0]))return false
  const term=params[0][1]
  if(!helpTerm(term)||!compact(label).includes(compact(term)))return false
  const url=new URL(permitURL(el.href,location.origin))
  if(url.search||url.hash||url.pathname===location.pathname)return false
  const row=el.closest<HTMLElement>('article,li,[role=listitem]')??(el.closest('h2,h3,h4')??el).parentElement
  const list=row?.parentElement
  if(!row||!list||!list.closest('main,[role=main]')||list.childElementCount>240||row.querySelector('a[href]')!==el)return false
  const prior=list.previousElementSibling
  const lead=prior instanceof HTMLElement&&shown(prior)?prior.innerText.trim():''
  if(lead.length>400||!results.test(lead)||!compact(lead).includes(compact(term))||excluded(lead))return false
  const kind=cardKind(row,el)
  if(!kind)return false
  for(let s=row.previousElementSibling;s;s=s.previousElementSibling){
   if(s.tagName==='HR')continue
   if(!(s instanceof HTMLElement)||s.tagName!==row.tagName)return false
   const first=s.querySelector('a[href]')
   if(!(first instanceof HTMLAnchorElement)||cardKind(s,first)!==kind)return false
  }
  return true
 }catch{return false}
}
