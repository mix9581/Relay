import type {Observation} from '../shared/protocol.js'
import {type Experience, type Pass, type Witness, Stop} from './types.js'
import {digest,norm,asLines,safeText,titleOf} from './observe.js'
import {bool,choice,jsonString,list,num,object,think} from './mind.js'
import {hasSecret,sensitiveField,publicQueryTitle,viewPath,assertPublicText} from '../shared/policy.js'

type Line={type:Witness['channel'];body:string}
function lines(p:Observation,params:Pass['params']){
 const result:Line[]=[],seen=new Set<string>()
 function put(type:Line['type'],raw:string,paragraphs=false){
  // The original characters are the result of a text operation. Normalizing
  // them here could change the output while still passing a second read.
  if(paragraphs){
   try{assertPublicText(raw,230)}catch{return}
  }
  const body=paragraphs?raw:safeText(raw,230)
  const key=norm(body)
  if(!key||seen.has(key)||hasSecret(body)||sensitiveField(body)||key.includes('隐去'))return
  if(!/[\p{L}\d]/u.test(body))return
  seen.add(key)
  result.push({type,body})
 }
 for(const row of p.listingMatches??[]){
  const terms=new URL(p.url).searchParams.getAll(row.key)
  const term=terms[0],details=safeText(row.details,124)
  if(terms.length!==1||!publicQueryTitle(term)||!Object.values(params).includes(term)||
     !details||sensitiveField(details)||hasSecret(details)||details.includes('隐去'))continue
  const body=term+' '+details
  if(!seen.has(norm(body)))result.push({type:'output',body})
  seen.add(norm(body))
 }
 for(const [i,text] of p.outputs.entries())put('output',text,i===p.lineOutput)
 put('heading',p.heading)
 for(const text of asLines(p))put('text',text)
 return result
}
const error=/\b(?:access denied|something went wrong|not found|no results|no records|invalid (?:number|value|input)|please verify|permission denied|temporarily unavailable|request failed|forbidden|service unavailable|captcha|unexpected error|no matches)\b|查询失败|操作失败|验证失败|请登录|无权限|查无结果|暂无结果|无匹配|没有找到|出错了/i
const busy=/^(?:loading|please wait|searching|processing|working|正在(?:加载|搜索|查询|转换)|[轉转][換换]中|converting|请稍候)[… .!]*$/i
const noise=/^(?:search|result|results|home|back|next|previous|page \d+|skip to .{1,50}|cookie|copyright|sign in|sign up|log in|share|donate|language|反馈|返回|查询|下一页|首页|搜索结果|登录)\s*$/i
function withoutValues(body:string,values:string[]){
 let v=' '+norm(body)+' '
 for(const raw of values){
  const text=norm(raw)
  if(!text)continue
  if(/^\d+(?:[.]\d+)?$/.test(text))
   v=v.replace(new RegExp('(?<![\\d.])'+text.replace('.','\\.')+'(?![\\d.])','g'),' ')
  else v=v.split(text).join(' ')
 }
 return v.replace(/[^\p{L}\p{N}]+/gu,'')
}
const numericToken=/(?<![\p{L}\d.])[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?![\d.])/gu
const plainNumeric=/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/
const compact=(s:string)=>norm(s).replace(/[^\p{L}\p{N}]/gu,'')
function echoOnly(body:string,params:Pass['params']){
 const text=norm(body)
 const numbers=Object.values(params).map(norm).filter(s=>plainNumeric.test(s)).map(s=>Number(s.replaceAll(',','')))
 const rest=text.replace(numericToken,match=>numbers.includes(Number(match.replaceAll(',','')))?' ':match)
 const label=withoutValues(rest,Object.values(params))
 if(!label)return true
 if(Object.keys(params).some(name=>compact(name)===label))return true
 return /^(?:yourinput|yourquery|input|value|keyword|query|search|searchfor|searchterm|youentered|amount|parameter|输入|输入值|输入内容|关键词|查询条件|查询词|已输入|搜索词|参数)$/.test(label)
}
/** An explicit filter may reveal an existing row without changing its text.
 * Require a narrower tree and one exact leaf with independent context. */
function filteredRow({before,after,params}:Pass):Line|undefined{
 const a=before.filterView,b=after.filterView
 if(!a||!b||!b.total||b.total>=a.total||b.total>20||viewPath(before.url)!==viewPath(after.url))return
 const prior=before.controls.find(c=>c.ref===a.ref),now=after.controls.find(c=>c.ref===b.ref)
 if(!prior||!now||prior.risky||now.risky||now.disabled||prior.disabled||prior.role!==now.role||
    !['search','textbox'].includes(prior.role)||prior.label!==now.label||prior.hint!==now.hint||
    !now.value||norm(prior.value)===norm(now.value)||!Object.values(params).some(v=>norm(v)===norm(now.value)))return
 const matches=b.items.filter(item=>norm(item.label)===norm(now.value))
 if(matches.length!==1)return
 const body=safeText(matches[0].line,230)
 if(!body||hasSecret(body)||sensitiveField(body)||body.includes('隐去')||!norm(body).includes(norm(now.value))||
    !/\d/.test(body)||echoOnly(body,params))return
 return {type:'output',body}
}
export function candidates(pass:Pass){
 const {before,after,params}=pass
 const old=new Set(lines(before,params).map(l=>norm(l.body)))
 const result=lines(after,params)
 const filtered=filteredRow(pass)
 const fresh=(l:Line)=>pass.ownedTextOnly&&l.type==='output'&&after.lineOutput!=null&&l.body===after.outputs[after.lineOutput]
  ?before.lineOutput==null||l.body!==before.outputs[before.lineOutput]:!old.has(norm(l.body))
 const changed=result.filter(l=>fresh(l)&&(!filtered||norm(l.body)!==norm(filtered.body)))
 if(filtered)changed.unshift(filtered)
 const bad=result.some(l=>(error.test(l.body)||busy.test(l.body))&&(l.type!=='text'||l.body.length<110))
 if(bad)throw new Stop('原网页提示没有结果或操作失败，未报告成功。','evidence',false,'site-message')
 return changed.filter(l=>(!pass.ownedRows||l.type==='output'&&pass.ownedRows.includes(l.body))&&(!pass.ownedTextOnly||l.type==='output'&&after.lineOutput!=null&&l.body===after.outputs[after.lineOutput])&&
  !busy.test(l.body)&&!noise.test(l.body)&&!echoOnly(l.body,params)&&
  !error.test(l.body)).slice(0,58)
}
const guard=[
 'You are the independent result checker. Decide whether the NEW literal lines prove the requested outcome for the given inputs. Your answer selects evidence already present, never new text.',
 'If a calculation, check arithmetic when possible. For a lookup, check relevance to the actual parameter. For a search for records, insist on an actual result title, answer or matching records, not merely the search page, query echo or a count alone. For an explicit task of counting or filtering by groups, a new public result summary is the answer only if it contains BOTH counts with their units and explicitly identifies each requested filter or keyword. Check both numbers including the grouping, reject a query echo without measurable counts. For grouped counts, prefer the full labelled output line and do not require a single record title. Distinguish a search count of 404 items from a missing-page error. A number of items is not by itself an HTTP status code.',
 'For a customer-selected public product, service, or topic, insist on a new literal statement about that particular item and a concrete capability, use case, condition or requested fact. Use the page identity to disambiguate. Reject a generic site description, slogan, unrelated marketing text or heading alone.',
 'A result summary may omit zero-valued additive terms and use equivalent units (e.g. weeks and days normalized to days). For calendar arithmetic, check the starting date, nonzero offsets, operation and resulting date. Absent nonzero offsets, ambiguous ordering or an incompatible result must be rejected. Select the literal result, not a summary of input values.',
 'Reject unrelated text, headings without a specific result, errors, partial loading, a label or date that simply repeats the input, navigation, ads, identical outcomes for different trials, form defaults and unverified estimates. Reject if there is any material doubt.',
 'Use zero-based row indexes. Choose the primary required result, or -1 if missing. Include extra rows ONLY when essential to prove other explicitly requested outputs. Never include alternative search hits, duplicate representations, unrelated results, echoed inputs or the source unit. One row may prove several outputs.',
 'Use interpretation for a text transformation, transliteration or character conversion even if the source contains digits. Only arithmetic with numerical results belongs to calculation.',
 'Criteria describe the required outputs for ONE future request. Do not refer to a pair of examples, differences between runs, or any literal test values or answers. Keep it under 85 characters.'
].join('\n')
function evidenceFor(pass:Pass,lines:Line[]){
 return {inputs:pass.params,page:titleOf(pass.after),table:pass.table,newLines:lines.map((l,i)=>[i,l.type,l.body])}
}
function selected(rows:Line[],index:number){
 if(!Number.isInteger(index)||index<0||index>=rows.length)throw new Stop('没有找到可回读的实际结果。','evidence',false,'no-match')
 return rows[index]
}
function picks(primary:number,extra:number[]){
 if(!Array.isArray(extra)||extra.length>3)return
 const indices=[primary,...extra]
 if(new Set(indices).size===indices.length)return indices
}
export function different(first:string,second:string,a:Pass,b:Pass){
 const keys=Object.keys(a.params)
 return keys.length>0&&keys.some(k=>norm(a.params[k])!==norm(b.params[k]))&&
   norm(first)!==norm(second)&&withoutValues(first,Object.values(a.params))!==withoutValues(second,Object.values(b.params))
}
const rejectMessage='两次练习没有得到可相互核对的业务结果，暂不开放。'
export async function verifyPractice(x:Experience,agent:string,goal:string,a:Pass,b:Pass,focus?:string,prior?:Witness,scopeLabels?:string[],serviceTopic?:string):Promise<Witness>{
 const rejected=(code:string):never=>{
  x.audit('trial.rejected',{agent,code})
  throw new Stop(rejectMessage,'evidence',false,'unverified')
 }
 const permitted=(row:Line)=>!prior||row.type===prior.channel
 let one=candidates(a).filter(permitted),two=candidates(b).filter(permitted)
 if(a.articles||b.articles){
  if(!a.articles||!b.articles)rejected('channel')
  // "Topic A overview" and "Topic B overview" can be the same template.
  // Require distinct article evidence before the independent semantic check.
  const uniqueA=one.filter(left=>two.every(right=>different(left.body,right.body,a,b)))
  const uniqueB=two.filter(right=>one.every(left=>different(left.body,right.body,a,b)))
  if(uniqueA.length)one=uniqueA
  if(uniqueB.length)two=uniqueB
 }
 const minimum=prior?.minLines??1
 if(one.length<minimum||two.length<minimum)rejected('missing')
 if(serviceTopic&&(focus||!a.table||!b.table||digest(a.table)!==digest(b.table)))rejected('different-purpose')
 const table=a.table&&b.table?' For each table request, one cell is the result. Verify its exact table title, row, full column including all parent headings, and value. Different columns are independent user choices. A direct public cell lookup uses family=lookup. Never infer an unstated quantity, region or calculation.':''
 const topic=serviceTopic?' serviceTopic names a suggested destination category from site exploration. It is not a request for a combined answer. Set matchesFocus only when both literal results answer useful lookups within that category and the selectable columns support it. Reject unrelated facts or missing scope.':''
 const scope=focus?' The user asked to learn a specific outcome. matchesFocus is true only if BOTH actual results and fields fully support that exact outcome, including units and direction. If a requested unit is an explicit editable unit field, varying its value between examples is expected, provided the requested value is supported by that same field. A related tool or intermediate page alone is insufficient.':''
 const labels=scopeLabels?.length?' All available labels are supplied as scopeLabels. The task title and field must be accurate for the whole selection. Reject cases where two examples belong to a narrow category and the remaining menu choices do not. Do not put example facts, values or the observed answers into the reusable criteria. For direct service or product descriptions or a specific public passage, use family=lookup.':''
 const check=await think<{ok:boolean;first:number;second:number;firstAdditional:number[];secondAdditional:number[];family:Witness['family'];criteria:string;matchesFocus?:boolean}>(x,agent,'verify',
   guard+(a.articles?' This is an article lookup, not the underlying business action. Choose a real, relevant document title per query. The two titles must differ beyond substituting the keyword.':'')+'\nBoth trials must prove the same complete function. Choose corresponding primary rows first and second. Prefer a specific row linking inputs to outputs or a single matching record with useful metadata. Include the indexes of all other necessary rows in firstAdditional and secondAdditional in corresponding order (empty arrays if one row suffices). Each complete set must have the same size, from one to four rows, all of a single type across both trials. If a previous criterion or minimum row count is given, it must still hold. Reject incomplete or ambiguous sets.'+scope+labels+table+topic+'\n'+JSON.stringify({task:goal,scopeLabels,serviceTopic,requiredOutcome:focus,criterion:prior?.marker,minimumRows:minimum,one:evidenceFor(a,one),two:evidenceFor(b,two)}),
   object({ok:bool,first:num,second:num,firstAdditional:list(num),secondAdditional:list(num),family:choice('calculation','listing','lookup','interpretation'),criteria:jsonString,...(focus||serviceTopic?{matchesFocus:bool}:{})}))
 if(!check.ok)rejected('unconfirmed')
 if((focus||serviceTopic)&&check.matchesFocus!==true)rejected('different-purpose')
 const left=picks(check.first,check.firstAdditional),right=picks(check.second,check.secondAdditional)
 if(!left||!right||left.length!==right.length||left.length<minimum)return rejected('incomplete')
 const first=left.map(i=>selected(one,i)),second=right.map(i=>selected(two,i))
 const channel=first[0].type
 const all=[...first,...second]
 if(all.some(row=>row.type!==channel))rejected('channel')
 if(check.family==='calculation'&&all.some(row=>!/\d/.test(row.body)))rejected('missing-number')
 if(!different(first[0].body,second[0].body,a,b))rejected('equivalent')
 const marker=safeText(check.criteria,100)
 if(!marker||hasSecret(marker)||marker.includes('隐去'))rejected('criterion')
 const minLines=first.length
 x.audit('trial.verified',{agent,channel,kind:check.family,inputsChanged:true,outcomesDiffer:true,independentTabs:2,minLines})
 return {channel,family:check.family,marker,minLines,exampleHash:digest([first,second])}
}
export async function verifyUse(x:Experience,title:string,w:Witness,p:Pass,image?:string){
 return (await verifiedRows(x,title,w,p,image)).join('\n')
}
export async function verifiedRows(x:Experience,title:string,w:Witness,p:Pass,image?:string){
 const updated=candidates(p)
 const rows=updated.filter(row=>row.type===w.channel)
 const minimum=w.minLines??1
 if(rows.length<minimum)throw new Stop('页面没有出现足够的可核对结果，请查看当前网页。','evidence',!!updated.length)
 const result=await think<{ok:boolean;pick:number;summary:string;additional?:number[]}>(x,'核对','readback',guard+
   '\nEvaluate ONE request only. Any reference to comparing two independent examples in a saved criterion was a learning-time check, already completed. Evaluate the outputs for only the current input. For a listing, a concrete relevant document title with identifying context is enough when that is the requested output. Do not require a second query. Return pick, additional and a short summary. The receipt is built ONLY from these indexed lines. If the task names multiple explicit outputs (for example two target units or both a total and its savings), select the line for the first required result as pick and include the indexes of ALL other necessary literal result lines in additional. Select up to three distinct additional lines. If a single line proves the outcome, use an empty list. Never add unrelated results, the source unit, input echoes, repeated calculations or other search hits. Confirm all required outcomes. If incomplete or uncertain, ok=false and pick=-1.'+
   (image?' A masked screenshot is provided. Cross-check the visible outcome against the text.':'')+
   '\n'+JSON.stringify({task:title,method:w.family,criteria:w.marker,minimumRows:minimum,observed:evidenceFor(p,rows)}),object({ok:bool,pick:num,additional:list(num),summary:jsonString}),image)
 if(!result.ok)throw new Stop('尚未确认结果与本次条件相符。请核对原页面，助手不会重复提交。','evidence',true)
 const indices=picks(result.pick,result.additional??[])
 if(!indices||indices.length<minimum)throw new Stop('多项结果未能分别确认，请查看原页面。','evidence',true)
 const chosen=indices.map(index=>selected(rows,index))
 if(w.family==='calculation'&&chosen.some(line=>!/\d/.test(line.body)))throw new Stop('没有读到计算结果。','evidence')
 const proof=chosen.map(row=>row.body).join('\n')
 x.audit('verified',{channel:w.channel,hash:digest(proof),count:rows.length,total:chosen.length,visual:Boolean(image)})
 return chosen.map(row=>row.body)
}
