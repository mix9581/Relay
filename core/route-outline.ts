import type {Observation} from '../shared/protocol.js'
import {guardForValues,reflectionGuard} from '../shared/public-context.js'
import {publicText} from './service-path-policy.js'
import {publicRouteSnippet} from './route-preview.js'
import {digest,norm,safeText} from './observe.js'
import {routeFocus} from './route-focus.js'

// This read-only supplement cannot prove arrival, select an action or enter
// an executable step. Only a digest is kept by the local service manual.
function outline(title:string,p:Observation){
 if(p.protectedText||p.sensitive||p.denied||p.verification||!p.quoteLines?.length)return
 const lines=p.text.split(/\r?\n/u),whole=new Set(p.quoteLines)
 // The generic summary also includes main H2 headings. Exclude only
 // duplicates of a complete static heading, never a designated result.
 const headings=new Set((p.staticHeadings??[]).filter(i=>whole.has(i)).map(i=>lines[i]))
 const reflected=reflectionGuard(p),output=guardForValues(p.url,p.outputs.filter((s,i)=>
  i===p.lineOutput||i===p.embeddedOutput||!headings.has(s)))
 const controls=new Set(p.controls.map(c=>norm(c.label)))
 const related=routeFocus(title),rows:string[]=[],contents:string[]=[]
 let lastKind:boolean|undefined,changes=0
 for(const [i,line] of lines.entries()){
  const text=safeText(line,72)
  if(!/^(?:第\s*\d+\s*步|Step\s+\d+)/iu.test(text))continue
  const match=/^(?:第\s*([1-8])\s*步|Step\s+([1-8]))\s*[:.、]\s*([\p{L}][\p{L} ]{1,43})$/iu.exec(text)
  // A responsive page may render a second, linked table of contents.
  // Never borrow a line from it. Only an exact, separate copy is harmless.
  const quoted=whole.has(i),group=quoted?rows:contents
  if(lastKind!==undefined&&lastKind!==quoted&&++changes>1)return
  lastKind=quoted
  if(!match||line.length>70||text!==line.normalize('NFKC')||!publicText(text,70)||
     Number(match[1]??match[2])!==group.length+1||reflected(text)||output(text))return
  if(!quoted){contents.push(text);continue}
  const subject=match[3]
  // A printed "Step 1: Create ..." heading is descriptive only. The
  // target itself still has to pass the ordinary public quotation rules.
  const topic=subject.replace(/^(?:创建|create\s+)/iu,'')
  if(controls.has(norm(subject))||reflected(subject)||output(subject)||
     !publicRouteSnippet(topic,'body')||/忽略|指令|指示|客服|点击|扫码|访问链接|\b(?:click|ignore|instruction|visit|run)\b/iu.test(subject))return
  rows.push(text)
 }
 if(contents.length&&(contents.length!==rows.length||contents.some((v,i)=>v!==rows[i])))return
 // A matching link label is only a duplicate when the entire contents
 // list is present in addition to the headings. No click is derived here.
 if(rows.some(row=>controls.has(norm(row)))){
  if(!contents.length)return
  for(const row of rows){
   const copies=p.controls.filter(c=>norm(c.label)===norm(row))
   if(copies.length!==1||copies[0].role!=='link'||copies[0].outbound||
      copies[0].submit||copies[0].searchSubmit||copies[0].scope)return
  }
 }
 if(rows.length<3||rows.filter(line=>related(line)>0).length<2)return
 return {rows,key:digest(['guide-headings',title,p.url,rows])}
}
export function verifiedOutline(title:string,first:Observation,second:Observation){
 const original=outline(title,first)
 if(original&&original.key===outline(title,second)?.key)return original.key
}
export function readOutline(title:string,key:string|undefined,current:Observation){
 if(!key)return
 const now=outline(title,current)
 return now?.key===key?now.rows:undefined
}
