import {createHash} from 'node:crypto'
import type {Control,Observation} from '../shared/protocol.js'
import {allowControl,clean,harmful,hasSecret,permitURL,privateHeading,sensitiveField,viewPath,webURL} from '../shared/policy.js'

export type Edition={
 key:string;role:'link'|'button';label:string
 items:{choice:string;control:Control}[]
}

const numeric=/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){0,2}$/
const documentation=/\b(?:docs?|documentation|manuals?|handbooks?|archives?|references?|changelogs?|release notes|versions?|editions?)\b|文档|文檔|手册|手冊|归档|歸檔|版本|发行说明|發行說明/iu
const versionList=/\b(?:versions?|releases?|editions?|changelogs?)\b|版本|发行说明|發行說明/iu
const ordinary=/\b(?:pages?|items?|parts?|lessons?|chapters?|sections?|books?|steps?|results?|issues?|orders?|messages?|tickets?|levels?|rows?|posts?|articles?|questions?|records?|users?|examples?|builds?|files?)\b|分页|分頁|章节|章節|订单|訂單|记录|紀錄|项目|項目|客户|用戶|用户|^第$/iu
const unsafeText=(s:string)=>hasSecret(s)||privateHeading(s)||sensitiveField(s)||s.includes('隐去')||/[<>{}\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(s)

function publicPath(raw:string){
 try{
  const url=webURL(raw)
  if(url.href!==raw||/[?#;\\]|%(?:0[0-9a-f]|1[0-9a-f]|23|25|2e|2f|3[0-9]|3b|3f|5c|7b|7d|7f)/i.test(raw)||url.pathname.includes('//'))return
  permitURL(raw,url.origin)
  return url
 }catch{return}
}

/** Equality key only. A browser action must always resolve a current visible
 * member of editions(), never interpolate a choice into this string. */
export function editionPath(url:string,choice:string):string|undefined{
 if(typeof choice!=='string'||!numeric.test(choice)||!publicPath(url))return
 const parts=viewPath(url).split('/')
 const i=parts.indexOf(choice)
 if(i<1||parts.lastIndexOf(choice)!==i)return
 parts[i]='{edition}'
 return parts.join('/')
}

function readLabel(c:Control){
 const raw=clean(c.label)
 const match=/^(?:(\p{L}[\p{L}\p{M}\d .+_-]{0,47}?) +|(版本))?([vV]?)(\d+(?:\.\d+)*)$/u.exec(raw)
 if(!match)return
 const product=match[1]??match[2]??''
 return {product,choice:match[4],marker:!!match[3],control:c}
}
type Member=NonNullable<ReturnType<typeof readLabel>>

function usable(c:Control,p:Observation){
 if(unsafeText(c.label)||c.label!==clean(c.label)||!/^[\w-]{1,32}$/.test(c.ref)||p.controls.filter(item=>item.ref===c.ref).length!==1||
   c.unstableURL||c.scope||c.inPlace||c.submit||c.searchSubmit||c.searchPath||c.embedded||c.multiline||c.filterGroup||
   [c.hint,c.group].some(s=>s&&(unsafeText(s)||harmful(s))))return false
 const rect=c.rect
 if(rect&&(![rect.x,rect.y,rect.width,rect.height].every(Number.isFinite)||rect.width<2||rect.height<2))return false
 try{allowControl(c)}catch{return false}
 if(c.role==='button')return c.expandable===true&&!c.href
 return c.role==='link'&&!c.expandable&&!!c.href&&c.href!==p.url
}

function menu(p:Observation,source:URL,role:Edition['role'],members:Member[]):Edition|undefined{
 if(members.length<2||members.length>64)return
 const {product,marker,control:first}=members[0]
 if(ordinary.test(product)||ordinary.test(first.group??'')||ordinary.test(source.pathname)||
    new Set(members.map(m=>m.choice)).size!==members.length||
    members.some(m=>!numeric.test(m.choice)||m.product!==product||m.marker!==marker||m.control.group!==first.group||!usable(m.control,p)))return
 const context=[p.heading,p.title,source.pathname,first.group].join(' ')
 if(!documentation.test(context))return
 const explicit=marker||versionList.test(context)||versionList.test(product)
 if(role==='button'){
  // A plain row of numbered disclosures is commonly a table of contents.
  if(!explicit&&!product)return
 }else{
  const patterns=members.map(({control:c,choice})=>{
   const path=editionPath(c.href!,choice)
   if(path&&new URL(c.href!).origin===source.origin)return path
  })
  const pattern=patterns[0]
  if(!pattern||patterns.some(s=>s!==pattern))return
  const parent=pattern.split('/{edition}')[0]
  if(ordinary.test(pattern)||!documentation.test(parent)&&!explicit)return
  // Bare integer links to arbitrary numbered files are not version menus.
  if(!explicit&&!product&&!members.some(m=>m.choice.includes('.'))&&
     !/\/\{edition\}\/index\.(?:html?|xhtml|php)$/i.test(pattern))return
 }
 const noun=/^zh\b/i.test(p.lang)?'版本':'Version'
 const label=product&&!/^(?:versions?|editions?|版本)$/i.test(product)?product+' '+noun:noun
 // The order, public text and actual destinations matter. A rerender or an
 // opened disclosure can change temporary references and geometry.
 const signature=['edition-1',p.url,role,label,...members.map(({choice,control:c})=>
  [choice,c.label,c.group??'',c.hint??'',c.href??''])]
 const key=createHash('sha256').update(JSON.stringify(signature)).digest('hex').slice(0,16)
 return {key,role,label,items:members.map(({choice,control})=>({choice,control}))}
}

export function editions(p:Observation):Edition[]{
 const source=publicPath(p.url)
 if(!source||p.sensitive||p.verification||p.protectedText||unsafeText(p.title)||unsafeText(p.heading))return []
 const result:Edition[]=[]
 for(const role of ['link','button'] as const){
  const rows=p.controls.filter(c=>c.role===role).map(readLabel).filter((row):row is Member=>!!row)
  const group=menu(p,source,role,rows)
  if(group)result.push(group)
 }
 return result
}
