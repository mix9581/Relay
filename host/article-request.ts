import {workflowTopic} from './workflow-intent.js'
import {helpTerm} from '../extension/help-query.js'

export const mentionsArticles=(text:string)=>/帮助中心|帮助文档|帮助文章|帮助站|文档中心|(?:用户|使用|操作)手册|\b(?:help cent[er]{2}|help articles?|documentation|user manual|docs)\b/i.test(text)
const leading=/^(?:(?:麻烦你?|请)(?:你)?)?(?:再)?(?:帮我|替我|给我)?\s*/u
const zh=/^(?:(?:从|在|到|去)?(?:帮助中心|帮助文档|用户手册|使用手册|文档中心|帮助站)(?:中|里面|里|上)?(?:帮我)?(?:查找|搜索|检索|查询|查|搜)(?:一下)?|(?:查找|搜索|检索|查询|查|搜)(?:一下)?(?:帮助中心|帮助文档|用户手册|使用手册|文档中心|帮助站)(?:里|中|上)?(?:的|关于|有关|里)?)(?:关键词)?[ :]*(.+)$/u
const en=/^(?:please )?(?:search|find|look up) (?:the )?(?:help center|help centre|help articles|user manual|documentation|docs) for (.+)$/i
const change=/^(?:(?:那就|那|再)?(?:改搜|换成|换为|改查|换个关键词搜|搜一下|查一下)|(?:instead )?(?:search|look up)(?: for)?)\s*(.+)$/iu
const uncertain=/[?？!！；;,，。]|不[要是用]|别再|然后|之后|同时|以及|还有|或者|和|或|并(?:且|导|查|发|把|将|搜)|再帮|发给|发到|删除|开通|购买|支付|下单|下载|提交|写入|明细|帮我|操作一下|如何|怎么|为什么|哪里|[吗呢吧么]$|\b(?:not|instead|how|why|where|what|then|download|submit|pay|buy|email|send|or|and)\b/iu
// A local shortcut only prepares the known help form. The single public
// keyword is reviewed in Relay before the user triggers the site search.
export function articleRequest(raw:string,active=false){
 const q=raw.normalize('NFKC').trim().replace(leading,'').replace(/[。.]$/,'').trim()
 const explicit=zh.exec(q)??en.exec(q)
 const found=explicit??(active?change.exec(q):null)
 if(!found)return
 const term=found[1].trim().replace(/^(?:「([^」]+)」|“([^”]+)”|"([^"]+)")$/u,'$1$2$3').trim()
 if(!explicit&&(workflowTopic(q)||workflowTopic(term)||/导出|查看|报表|报价|订阅|费用|筛选|\b(?:export|quote|metrics|price|cost|report)\b/i.test(term)))return
 if(!helpTerm(term)||uncertain.test(term)||!/^[\p{L}\p{M}][\p{L}\p{M} -]{1,39}$/u.test(term))return
 return term
}
