import {literalScope,literalStyle} from './literal.js'
import {lossyNotation,matrixTitle} from './public-tariffs.js'
import {permitURL,privateHeading} from './policy.js'
import {guardForValues} from '../shared/public-context.js'
import {tableLine,tableIdentity,tableLabel,tableLimits,validPublicTable,type PublicTable} from '../shared/public-table.js'

const unavailable='[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[aria-busy=true],[contenteditable]:not([contenteditable=false]),dialog,form,[role=dialog],[data-relay-ui],#relay-desktop-host'
const inline='span,b,strong,small,em,i,br'
const trim=(s:string)=>s.replace(/\s+/gu,' ').trim()
function shown(el:HTMLElement){
 const rect=el.getBoundingClientRect()
 const style=getComputedStyle(el)
 return rect.width>1&&rect.height>1&&rect.right>0&&rect.bottom+scrollY>0&&
  !el.closest(unavailable)&&literalStyle(el,style)&&el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
  style.clipPath==='none'&&style.maskImage==='none'&&style.transform==='none'&&style.translate==='none'&&
  style.filter==='none'&&style.clip==='auto'&&Number.parseFloat(style.fontSize)>=4&&
  !['absolute','fixed'].includes(style.position)&&Number.parseFloat(style.textIndent)>=-1&&Number.parseFloat(style.textIndent)<rect.width
}
function literal(el:HTMLElement){
 if(!shown(el)||el.querySelectorAll('*').length>12||(el.textContent?.length??0)>512)return
 if(el.matches('[headers],[aria-labelledby],[aria-describedby],[role],[onclick],[tabindex]'))return
 if(el instanceof HTMLTableCellElement&&getComputedStyle(el).display!=='table-cell')return
 const text=trim(el.innerText)
 if(!text||text.length>tableLimits.column||el.ariaLabel&&trim(el.ariaLabel)!==text)return
 for(const node of [el,...el.querySelectorAll('*')]){
  if(node!==el&&(!(node instanceof HTMLElement)||!node.matches(inline)||node.tagName!=='BR'&&!shown(node)))return
  if(!(node instanceof HTMLElement)||lossyNotation(node))return
  for(const pseudo of ['::before','::after']){
   if(!['none','normal','""',"''"].includes(getComputedStyle(node,pseudo).content))return
  }
 }
 if(trim(el.textContent??'').replace(/\s/g,'')!==text.replace(/\s/g,''))return
 return text
}

function previousTitle(table:HTMLTableElement){
 let node=table.previousSibling
 while(node&&node.nodeType===Node.TEXT_NODE&&!node.textContent?.trim())node=node.previousSibling
 if(!(node instanceof HTMLElement)||!node.matches('h1,h2,h3,h4,h5,h6'))return
 return literal(node)
}
function clipped(table:HTMLTableElement){
 const intact=literalScope()
 if(!intact(table)||table.tHead&&!intact(table.tHead)||table.tBodies[0]&&!intact(table.tBodies[0]))return true
 const r=table.getBoundingClientRect()
 for(let n=table.parentElement;n&&n!==document.body;n=n.parentElement){
  const style=getComputedStyle(n),box=n.getBoundingClientRect()
  if(style.clipPath!=='none'||style.maskImage!=='none'||style.clip!=='auto')return true
  if(['clip','hidden'].includes(style.overflowX)&&(r.left<box.left-1||r.right>box.right+1))return true
  if(['clip','hidden'].includes(style.overflowY)&&(r.top<box.top-1||r.bottom>box.bottom+1))return true
 }
 return false
}

type Header={text:string;left:number;right:number}
/** Traverse physical header bands in paint order. Each child must be
 * completely enclosed by a single parent, including under mixed spans. */
function headings(table:HTMLTableElement,head:HTMLTableRowElement[],width:number){
 let title=table.caption?literal(table.caption):undefined
 if(table.caption&&!title)return
 const first=head[0].cells
 if(first.length===1&&first[0].colSpan===width){
  const merged=literal(first[0])
  if(first[0].rowSpan!==1||!merged||title&&title!==merged)return
  title=merged
  head=head.slice(1)
 }
 if(!title)title=previousTitle(table)
 if(!title||!head.length||!tableLabel(title,tableLimits.title))return
 const bands=Array.from({length:head.length},()=>Array<Header|undefined>(width).fill(undefined))
 for(const [i,row] of head.entries()){
  let cursor=0
  if(!shown(row)||getComputedStyle(row).display!=='table-row'||!row.cells.length||row.cells.length>width)return
  for(const cell of row.cells){
   while(cursor<width&&bands[i][cursor])cursor++
   const text=literal(cell),right=cursor+cell.colSpan,end=i+cell.rowSpan
   if(!text||cell.tagName!=='TH'||cell.rowSpan<1||end>bands.length||right>width||
      (cursor===0&&cell.colSpan!==1)||!['','col','colgroup'].includes(cell.scope))return
   const parent=bands[i-1]?.[cursor]
   if(parent&&(cursor<parent.left||right>parent.right))return
   const header={text,left:cursor,right}
   for(let y=i;y<end;y++)for(let x=cursor;x<right;x++){
    if(bands[y][x])return
    bands[y][x]=header
   }
   cursor=right
  }
  if(bands[i].includes(undefined))return
 }
 const labels=Array.from({length:width},(_,j)=>{
  const path=[...new Set(bands.map(b=>b[j]!))]
  return path.map(h=>h.text).join(' / ')
 })
 const [rowLabel,...columns]=labels
 return {title,rowLabel,columns}
}
function extract(table:HTMLTableElement,echoed:(s:string)=>boolean){
 if(!shown(table)||clipped(table)||table.rows.length>tableLimits.rows+tableLimits.head||table.parentElement?.closest('table')||
    table.matches('[role],[aria-labelledby],[aria-describedby]')||table.querySelector('table,form,input,button,select,a,[contenteditable]')||
    table.tBodies.length!==1||table.tFoot||table.querySelectorAll('thead').length>1)return
 const body=Array.from(table.tBodies[0].rows)
 const head=table.tHead?Array.from(table.tHead.rows):[]
 if(!head.length)while(body[0]?.cells[0]?.tagName==='TH'&&Array.from(body[0].cells).every(c=>c.tagName==='TH'))head.push(body.shift()!)
 if(!head.length||head.length>tableLimits.head||body.length<3||body.length>tableLimits.rows)return
 const width=body[0].cells.length
 if(width<3||width>tableLimits.columns+1)return
 const header=headings(table,head,width)
 if(!header||table.ariaLabel&&trim(table.ariaLabel)!==header.title)return
 const rows:PublicTable['rows']=[]
 for(const row of body){
  if(!shown(row)||getComputedStyle(row).display!=='table-row'||row.cells.length!==width)return
  const cells:string[]=[]
  for(const [j,cell] of Array.from(row.cells).entries()){
   if(cell.rowSpan!==1||cell.colSpan!==1||j>0&&cell.tagName!=='TD'||cell.scope&&(j!==0||cell.scope!=='row'))return
   const text=literal(cell)
   if(!text||echoed(text))return
   cells.push(text)
  }
  const [label,...values]=cells
  rows.push({label,values})
 }
 if([header.title,header.rowLabel,...header.columns].some(echoed))return
 const result={...header,rows}
 const title=matrixTitle(table,result,el=>el instanceof HTMLElement&&shown(el),echoed)
 if(!title)return
 result.title=title
 if(validPublicTable(result))return result
}

/** Only call after the observation's personal-data and verification checks.
 * Inputs are used solely for rejecting reflected values in this document. */
export function publicTables(onRead?:(line:string,element:HTMLElement)=>void):PublicTable[]{
 try{
  const tables=document.querySelectorAll('table')
  if(!tables.length||tables.length>64||window.top!==window||location.search||location.hash||
     permitURL(location.href,location.origin)!==location.href||privateHeading(document.title))return []
  const controls=document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]),textarea')
  if(controls.length>128||document.querySelector('[contenteditable=true]'))return []
  const echoed=guardForValues(location.href,Array.from(controls,el=>el.value))
  const result:PublicTable[]=[],titles=new Set<string>()
  for(const table of tables){
   const data=extract(table,echoed)
   if(!data)continue
   const key=tableIdentity(data.title)
   if(titles.has(key)||result.length>=tableLimits.tables)return []
   titles.add(key)
   result.push(data)
   if(onRead){
    const rows=Array.from(table.tBodies[0].rows).slice(-data.rows.length)
    for(const [i,row] of rows.entries())for(let j=0;j<data.columns.length;j++){
     onRead(tableLine(data,i,j).normalize('NFKC'),row.cells[j+1])
    }
   }
  }
  return result
 }catch{return []}
}
