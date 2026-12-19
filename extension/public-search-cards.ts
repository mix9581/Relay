import {clean,permitURL,titleMatches} from './policy.js'
import {legible,publicArea,publicSearch,publicWords,scripted,type PublicSearch,type Visible} from './public-search.js'

const excluded='header,nav,aside,footer,form,dialog,[role=banner],[role=menu],[role=navigation],[role=button],[role=tab],'+
 '[aria-expanded],[aria-controls],[aria-labelledby],[disabled],[contenteditable],[download],[ping],[rel~=sponsored i]'
const actions='a,button,input,textarea,select,iframe,object,script,[role=link],[tabindex],[contenteditable]'
const norm=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/gu,' ')

function printed(el:Element,visible:Visible,limit:number,allowTooltip=false){
 if(!visible(el)||!legible(el,visible)||!publicArea(el)||el.childElementCount||el.hasAttribute('aria-label'))return
 if(['::before','::after'].some(side=>!['none','normal','""',"''"].includes(getComputedStyle(el,side).content)))return
 const s=norm(el.innerText)
 if(s.length<2||s.length>limit||!publicWords(s)||clean(s,limit)!==s||el.title&&norm(el.title)!==s)return
 // A native hover title can expose the same complete text as a clamped book title.
 // Never supply additional characters from an attribute or a hidden descendant.
 if((el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1)&&
    !(allowTooltip&&el.title&&norm(el.title)===s&&getComputedStyle(el).webkitLineClamp==='1'))return
 return s
}

function card(el:HTMLAnchorElement,visible:Visible,book=false){
 const row=el.parentElement
 if(!row||row.tagName!=='DIV'||row.childElementCount!==1||!visible(row)||!visible(el)||
    el.closest(excluded)||!publicArea(el)||!['','_self','_blank'].includes(el.target.toLowerCase())||
    el.querySelector(actions+','+excluded)||el.children.length<2||el.children.length>3||
    el.querySelectorAll('*').length>6||[row,el,...el.querySelectorAll('*')].some(scripted)||
    getComputedStyle(el).pointerEvents==='none'||norm(row.innerText)!==norm(el.innerText))return
 const [cover,title,credit]=el.children.length===3?[...el.children]:[undefined,...el.children]
 if(!title?.matches('p,div,h2,h3,h4,[role=heading]')||!credit?.matches('p,div,span,small'))return
 if(cover||book){
  const image=cover?.matches('img')?cover:cover?.matches('div,picture')&&cover.childElementCount===1?cover.firstElementChild:null
  if(!(image instanceof HTMLImageElement)||!visible(image))return
 }
 const name=printed(title,visible,110,book),by=printed(credit,visible,66)
 if(!name||!by||name===by||norm(el.innerText)!==name+' '+by||
    [el.title,el.getAttribute('aria-label')].some(s=>s&&norm(s)!==name))return
 if(!URL.canParse(el.href)||/[?#\\\s]/u.test(el.getAttribute('href')??''))return
 const url=new URL(el.href)
 if(url.origin!==location.origin||url.username||url.password||url.search||url.hash||
    url.pathname===location.pathname||!/^https?:$/i.test(url.protocol))return
 return {name,by,url}
}

/** Plain divs only count as records inside a repeated, public result collection.
 * Both the observed title and the last check before clicking use this predicate. */
export function cardTitle(el:HTMLElement,visible:Visible,expected?:string){
 if(!(el instanceof HTMLAnchorElement))return
 const grid=el.parentElement?.parentElement
 if(!grid?.matches('div,section,[role=list]')||!visible(grid)||grid.childElementCount<2||
    grid.childElementCount>256||scripted(grid))return
 const item=card(el,visible)
 if(!item)return
 const field=grid.previousElementSibling?.querySelector('input')
 const pair=field&&visible(field)&&publicSearch(field,visible)
 if(!pair&&!grid.matches('[role=list],[data-results],.results,.search-results'))return
 if(pair&&expected!==undefined&&!titleMatches(pair.input.value,expected,false))return
 const prefix=item.url.pathname.slice(0,item.url.pathname.lastIndexOf('/')+1)
 for(const row of grid.children){
  const other=row.firstElementChild
  if(!(other instanceof HTMLAnchorElement)||other===el||!other.hasAttribute('href'))continue
  const second=card(other,visible)
  if(!second||second.url.pathname.slice(0,second.url.pathname.lastIndexOf('/')+1)!==prefix)continue
  try{permitURL(second.url.href,location.origin)}catch{continue}
  return item.name
 }
}

/** Single-hit book catalogues may have opaque links. Read the printed title
 * with its credit only. Never return a URL, target, title anchor or new grant. */
export function printedBook(pair:PublicSearch,visible:Visible){
 const section=location.pathname.replace(/\/$/,'')
 if(!/\/(?:books?|ebooks?|publications?|volumes?)$/i.test(section)||!pair.input.value.trim())return
 let area=pair.area
 if(!area.nextElementSibling&&area.parentElement?.childElementCount===1)area=area.parentElement
 const grid=area.nextElementSibling,total=grid?.nextElementSibling
 if(!grid||!visible(grid)||!grid.matches('div,section')||grid.childElementCount>6||
    !total||!visible(total)||total.childElementCount>30||!publicArea(total)||
    grid.querySelectorAll('a[href]').length!==1||scripted(grid))return
 const link=grid.querySelector('a[href]')
 if(!(link instanceof HTMLAnchorElement)||link.parentElement?.parentElement!==grid||
    norm(grid.innerText)!==norm(link.innerText))return
 const item=card(link,visible,true)
 if(!item||!titleMatches(item.name,pair.input.value,false)||!item.url.pathname.startsWith(section+'/')||
    !/^(?:作者\s*:\s*|by )?[\p{L}\p{M}][\p{L}\p{M} .、·-]{1,45}$/iu.test(item.by))return
 const slug=item.url.pathname.slice(section.length+1)
 if(!/^[\w-]{1,80}$/.test(slug))return
 // An opaque catalogue id is never an action target. For other paths also
 // reject private routes, scripts and action names before reading a credit.
 if(!/^(?=.*[a-f])(?=.*\d)[a-f\d]{32,64}$/i.test(slug)){
  try{permitURL(item.url.href,location.origin)}catch{return}
 }
 const counts=[total,...total.querySelectorAll('span,p,div,small')]
 if(counts.length>64||!counts.some(n=>visible(n)&&legible(n,visible)&&!n.childElementCount&&
    /^(?:共\s*1\s*(?:条|本|项)(?:记录|结果)?|1\s+(?:book|result|item)(?: found)?)$/i.test(norm(n.innerText))))return
 return item.name+' '+item.by
}
