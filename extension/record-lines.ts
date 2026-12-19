import {clean,hasSecret,privateHeading,sensitiveField} from './policy.js'

type Visible=(el:Element)=>el is HTMLElement
type Read=(el:HTMLElement,limit:number)=>string
const body=':is(main,article,[role=main])'
const exclude='aside,nav,footer,form,dialog,fieldset,[role=navigation],[role=complementary],[role=dialog],[role=menu],[role=search],[role=banner],[role=form],.ad,[data-ad]'
const controls='input,select,textarea,button,output,[role=button],[role=textbox],[role=combobox],[contenteditable]'
const list=':is(ul,ol)'
const max=217

function safe(value:string){
 const normalized=clean(value,max+1)
 return value.length<=max&&!/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(value)&&
   /[\p{L}\p{N}]/u.test(normalized)&&!normalized.includes('[隐去]')&&
   !hasSecret(normalized)&&!sensitiveField(normalized)&&!privateHeading(normalized)
}

// The page reader is the authority for visible text. Restore inline spacing
// only if no characters were omitted by its privacy and visibility checks.
function reader(visible:Visible,read:Read){
 return (el:Element|null,limit=max)=>{
  if(!el||!visible(el)||el.closest(exclude+','+controls)||el.querySelector(exclude+','+controls))return ''
  const text=el.innerText.replace(/\s+/g,' ').trim()
  if(text.length>limit||!safe(text))return ''
  const checked=read(el,max+40)
  if(clean(text,max+1).replace(/\s/g,'')!==clean(checked,max+40).replace(/\s/g,''))return ''
  return text
 }
}

export function recordLines(visible:Visible,read:Read):string[]{
 const literal=reader(visible,read)
 const heading=Array.from(document.querySelectorAll(body+' h1')).find(h=>visible(h)&&!h.closest(exclude))
 const title=literal(heading??null)
 if(!heading||!title)return []
 const result=new Set<string>()
 let group=heading.nextElementSibling
 // Only nearby siblings inside the title's own container can describe the record.
 for(let n=0;group&&n<9&&result.size<6;n++,group=group.nextElementSibling){
  if(!visible(group)||group.matches(exclude))continue
  if(group.matches('h1,h2,h3,article,pre,hr')||group.querySelector(':scope > :is(h1,h2,h3,pre)'))break
  if(group.matches(list)&&group.children.length<=6&&!group.querySelector(list)&&
     Array.from(group.querySelectorAll(':scope > li time')).some(el=>literal(el,65))){
   const fields=Array.from(group.children).filter(visible).map(el=>el.matches('li')?literal(el,115):'')
   if(fields.length&&fields.every(Boolean)){
    const info=fields.join(' ')
    if(safe(info)){
     if(safe(title+' '+info))result.add(title+' '+info)
     else {result.add(title);result.add(info)}
    }
   }
  }
  // A short caption and its immediately adjacent links form one statement.
  for(const links of group.querySelectorAll(':scope > :is(b,strong) + '+list+',:scope > :is(div,section,p) > :is(b,strong) + '+list)){
   if(result.size>=6)break
   if(!visible(links)||links.children.length>6||links.querySelector(list))continue
   const caption=literal(links.previousElementSibling,110)
   if(!caption)continue
   const items=Array.from(links.children).filter(visible).map(item=>{
    const target=item.querySelector(':scope > a[href]')
    return item.matches('li')&&literal(target,100)&&item.querySelectorAll('a').length===1?literal(item,100):''
   })
   const line=[caption,...items].join(' ')
   if(items.length&&items.every(Boolean)&&safe(line))result.add(line)
  }
 }
 return Array.from(result).slice(0,6)
}

export function filteredRecords(visible:Visible,read:Read):{label:string;line:string}[]{
 const literal=reader(visible,read)
 const records:{label:string;line:string}[]=[]
 const rows=document.querySelectorAll(body+' '+list+' > li')
 for(const row of rows){
  if(records.length>=10)break
  if(!visible(row)||row.closest(exclude+',header')||row.querySelector(list+','+controls+','+exclude))continue
  const root=row.closest(body)!
  if(!row.closest('dl,[role=tree]')&&!row.parentElement?.closest('li'))continue
  const label=literal(row.querySelector(':scope > a[href]'),96)
  if(!label)continue
  const count=Array.from(row.querySelectorAll(':scope > span')).map(el=>literal(el,36)).find(s=>/^[\s([（]*\d/.test(s))
  const description=literal(row.querySelector(':scope > p'),160)
  if(!count||!description)continue
  const parts=[label,count,description]
  let parent=row.parentElement?.closest('li')
  while(parent&&root.contains(parent)&&visible(parent)&&parts.length<10){
   const name=literal(parent.querySelector(':scope > a[href]'),80)
   if(!name)break
   parts.unshift(name)
   parent=parent.parentElement?.closest('li')
  }
  const line=parts.join(' ')
  if(!parent&&safe(line))records.push({label,line})
 }
 return records
}
