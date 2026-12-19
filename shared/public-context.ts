import type {Control,Observation} from './protocol.js'
import {hasSecret,permitURL,privateHeading,privateRoute,sensitiveField,webURL} from './policy.js'

const invisible=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu
const normalize=(text:string)=>text.normalize('NFKC').replace(invisible,'').toLowerCase().trim().replace(/\s+/gu,' ')
const joined=(text:string)=>text.replace(/[\s+_-]+/gu,'')
const deny=()=>true
function decoded(text:string){
 // Decode valid runs individually. A literal percent sign elsewhere on a
 // result page should not prevent us from detecting an encoded search.
 for(let i=0;i<2&&text.includes('%');i++){
  text=text.replace(/(?:%[0-9a-f]{2})+/gi,run=>{try{return decodeURIComponent(run)}catch{return run}})
 }
 return text
}

/** Build once per public observation or trusted gesture. The matcher remains
 * local and short-lived, and never returns the actual sensitive terms. */
export function guardForValues(address:string,values:Iterable<string>){
 let url:URL
 try{url=webURL(address)}catch{return deny}
 const terms=new Set<string>(),long=new Set<string>(),short=new Set<string>(),numeric=new Set<string>()
 let length=0
 const add=(raw:string)=>{
  length+=raw.length
  if(length>16384)return false
  for(const line of decoded(raw).split(/[\r\n]+/u)){
   const word=normalize(line)
   if(!word)continue
   if(/^\d+$/.test(word))numeric.add(word)
   else if(/^[a-z]{1,2}$/.test(word)||word.length===1&&!/\p{Script=Han}/u.test(word))short.add(word)
   else{
    terms.add(word)
    const compact=joined(word)
    if(compact!==word||/\p{Script=Han}/u.test(word))if(compact.length>=2)long.add(compact)
   }
  }
  return terms.size+short.size+numeric.size<=320
 }
 for(const v of url.searchParams.values())if(!add(v))return deny
 const hash=url.hash.slice(1)
 if(hash.includes('=')){
  const params=new URLSearchParams(hash.slice(hash.indexOf('?')+1))
  for(const v of params.values())if(!add(v))return deny
 }
 for(const raw of values)if(!add(raw))return deny
 return (raw:string)=>{
  if(!raw)return false
  const text=normalize(decoded(raw))
  if(numeric.size&&text.match(/\d+/g)?.some(n=>numeric.has(n)))return true
  if(short.size&&text.split(/(?:[^\p{L}\d]|\p{Script=Han})+/u).some(t=>short.has(t)))return true
  for(const word of terms)if(text.includes(word))return true
  if(long.size){
   const compact=joined(text)
   for(const word of long)if(compact.includes(word))return true
  }
  return false
 }
}
export function reflectionGuard(p:Pick<Observation,'url'|'controls'>){
 const inputs=p.controls.filter(c=>['search','textbox','number'].includes(c.role))
 return guardForValues(p.url,inputs.map(c=>c.value??''))
}

const blank=(p:Observation,url='https://unavailable.invalid/'):Observation=>({
 revision:p.revision,width:p.width,height:p.height,url,title:'',heading:'',lang:'',
 text:'',controls:[],outputs:[],sensitive:true,...(p.denied?{denied:true}:{}),...(p.verification?{verification:true}:{})
})

/** Projection for reasoning, not an execution snapshot. Redact a copy so
 * verification can still inspect the original result and exact field values. */
export function redactPage(p:Observation):Observation{
 let source:URL
 try{
  source=webURL(p.url)
  if(p.sensitive||p.denied||p.verification||privateRoute(p.url)||privateHeading(p.title)||privateHeading(p.heading))return blank(p,source.origin+'/')
 }catch{return blank(p)}
 const echoed=reflectionGuard(p)
 const safe=(s:string)=>!echoed(s)&&!hasSecret(s)&&!s.includes('隐去')&&!privateHeading(s)&&
  !/(?:signed in as|welcome back|你好[,，]|欢迎您|我的账号|用户名)/iu.test(s)
 const visible=(s:string)=>safe(s)?s:''
 const copy=structuredClone(p)
 delete copy.workflow
 delete copy.reportView
 delete copy.workflowOpener
 delete copy.businessEntries
 delete copy.tables
 delete copy.sections
 delete copy.staticHeadings
 copy.url=source.origin+(safe(source.pathname)?source.pathname:'/')
 copy.title=visible(p.title)
 copy.heading=visible(p.heading)
 copy.lang=visible(p.lang)
 // Line ordinals belong to the original copy. Dropping earlier text must
 // never promote an unrelated fragment to a quotable fact.
 const allowed=p.quoteLines!==undefined?new Set(Array.isArray(p.quoteLines)?p.quoteLines:[]):undefined
 const lines:string[]=[],quotes:number[]=[]
 for(const [i,line] of p.text.split(/\r?\n/u).entries()){
  if(!safe(line))continue
  if(allowed?.has(i))quotes.push(lines.length)
  lines.push(line)
 }
 copy.text=lines.join('\n')
 if(echoed(copy.text))copy.text=''
 if(allowed)copy.quoteLines=copy.text?quotes:[]
 copy.controls=copy.controls.filter((c:Control)=>{
  if(!safe(c.label)||sensitiveField(c.label)||c.group&&!safe(c.group)||c.hint&&!safe(c.hint))return false
  if(c.href){
   try{
    const u=webURL(c.href)
    if(!safe(u.pathname)||!safe(u.hostname))return false
    permitURL(c.href,source.origin)
    if(u.search||u.hash)c.unstableURL=true
    c.href=u.origin+u.pathname
   }catch{return false}
  }
  if(c.searchPath&&!safe(c.searchPath)||c.outbound&&!safe(c.outbound))return false
  if(c.recordTitle&&!safe(c.recordTitle))delete c.recordTitle
  if(c.choices)c.choices=c.choices.filter(safe)
  if(c.formats)c.formats=c.formats.filter(safe)
  if(c.role!=='select'||!c.value||!c.choices?.includes(c.value))delete c.value
  return true
 })
 if(copy.filterView)copy.filterView.items=copy.filterView.items.filter(t=>safe(t.label)&&safe(t.line))
 if(copy.calculations)for(const section of copy.calculations){
  section.rows=section.rows.filter(r=>safe(r.label)&&safe(r.heading)&&safe(r.item))
  for(const row of section.rows)row.value=''
 }
 if(copy.editionRows)copy.editionRows=copy.editionRows.filter(r=>safe(r.line))
 delete copy.listingMatches
 // The model may use a public count or summary for planning. Neither an
 // earlier text conversion nor a numeric tool result is a new request.
 copy.outputs=p.outputs.filter((s,i)=>i!==p.lineOutput&&i!==p.embeddedOutput&&safe(s))
 delete copy.lineOutput
 delete copy.embeddedOutput
 return copy
}
