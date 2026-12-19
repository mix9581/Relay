import type {Observation,ParamView} from '../shared/protocol.js'
import {publicLabel} from '../shared/trail.js'
import {absent,helpTerm,queryName,unrelated} from '../extension/help-query.js'
import {helpSearchPage} from './help-search.js'
import {norm,readOnly,siteRoot} from './observe.js'
import {pathURL,publicText} from './service-path-policy.js'
import {Stop,type Params,type Pass,type Step} from './types.js'

const resultsLine=/(?:^|\n)\s*(?:搜索结果|查找结果|检索结果|查询结果|(?:search )?results(?: for [^\n]+)?)\s*(?:[·:：|(（]|$|\n)/iu
const extra=/[^\p{L}]/gu
const recycled=/已(?:办理|执行|完成|提交)|操作成功|已支付|已购买|导航|站点地图|搜索(?:结果|历史|建议|记录)|相关(?:搜索|结果|热门)|推荐(?:词|搜索)|更多结果|关键词|广告|赞助|为你推荐|\b(?:search(?:es)?|suggestions?|results?|sponsored|advertisements?|trending)\b/iu
const compact=(text:string)=>norm(text).replace(/\s/g,'')

// A title is evidence of a matched article, never of the operation described
// in the article. Reject menus, counts, old links and query echoes. Do not
// send links, result body text or highlighted snippets to the result judge.
export function helpHits(before:Observation,after:Observation,term:string){
 const origin=siteRoot(before.url),url=new URL(after.url)
 const input=before.controls.find(c=>c.role==='search')
 const params=Array.from(url.searchParams)
 if(!input?.searchPath||!helpSearchPage(after)||after.settling||after.unstableURL||
    url.origin!==origin||url.hash||url.pathname!==input.searchPath||url.href===before.url||
    params.length!==1||!queryName.test(params[0][0])||params[0][1]!==term||
    !helpTerm(term)||absent.test(after.heading)||absent.test(after.text.split('\n').slice(0,5).join('\n'))||
    !resultsLine.test(after.heading+'\n'+after.text.slice(0,620)))return []
 const retained=after.controls.find(c=>c.role==='search')
 if(retained?.searchPath!==input.searchPath||retained.value!==term||
    retained.selectionStamp!==input.selectionStamp)return []
 const seen=new Set(before.controls.filter(c=>c.role==='link'&&c.href).map(c=>c.href))
 const old=new Set(before.controls.map(c=>norm(c.label)))
 const text=compact(after.text),match=compact(term),rows=new Map<string,string>()
 for(const c of after.controls){
  if(!c.helpArticle||c.role!=='link'||!c.href||c.href===before.url||seen.has(c.href)||!pathURL(c.href,origin)||
     c.scope||c.submit||c.outbound||c.disabled||c.unstableURL||!readOnly(c,origin))continue
  const name=publicLabel(c.label)
  if(!publicText(name,54)||old.has(norm(name))||recycled.test(name)||unrelated.test(name))continue
  const title=compact(name)
  if(!title.includes(match)||!text.includes(title)||title.replaceAll(match,'').replace(extra,'').length<2)continue
  if(after.controls.some(other=>other!==c&&norm(other.label)===norm(name)))continue
  rows.set(name,c.href)
  seen.add(c.href)
  if(rows.size>=8)break
 }
 return [...rows.keys()]
}

export function helpResults(before:Observation,after:Observation,fields:ParamView[],values:Params,steps:Step[]):Pass|undefined{
 const last=steps.at(-1),fill=steps.at(-2)
 if(!steps.some(s=>s.helpQuery))return
 if(steps.length!==2||!fill?.helpQuery||!last?.helpQuery||last?.kind!=='enter'||last.anchor.role!=='search'||!last.anchor.searchKey||
    fill?.kind!=='fill'||fill.anchor.searchKey!==last.anchor.searchKey||!last.field||fill.field!==last.field||
    fields.length!==1||fields[0].id!==last.field||!helpSearchPage(before)){
   throw new Stop('帮助中心的搜索表单已变化，未核对结果。','conflict')
 }
 const term=values[last.field],hits=helpHits(before,after,term)
 if(!hits.length)throw new Stop('没有核对到与关键词匹配的新文章。请在原站检查检索结果，或换一个关键词。','evidence')
 return {before,articles:true,after:{...after,outputs:[...after.outputs,...hits]},params:{[fields[0].label]:term},ownedRows:hits}
}
