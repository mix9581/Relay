import {createHash} from 'node:crypto'
import {allowControl,clean,harmful,hasSecret,permitURL,privateHeading,sensitiveField,webURL} from '../shared/policy.js'
import {reflectionGuard} from '../shared/public-context.js'
import type {Control,Observation} from '../shared/protocol.js'
import {pathURL,readOnly,siteRoot} from './public-path.js'
import type {Anchor,Params} from './types.js'

export type Catalogue={key:string;section:string;items:{choice:string;control:Control}[]}

const hidden=/[\p{Cc}\p{Cf}<>{}@]|隐去|(?:https?:|www\.|javascript:|mailto:)/iu
const instructions=/\b(?:ignore|disregard|prompt|developer message|system (?:message|instructions?)|tool call|click here|sponsored|advertisement)\b|忽略|提示词|系统(?:指令|消息|提示)|点击这里|赞助商|广告位/i
const identity=/\b(?:signed in as|welcome back|my account)\b|你好[,，]|欢迎您|用户资料|我的账号|用户名|帐户中心|帐号中心/i
const blocked=/^(?:HTTP\s*)?(?:40[134]|50[0234])\b|\b(?:access denied|page not found|service unavailable|forbidden|captcha|sign in required|please log in|verify you are human|just a moment|server error)\b|拒绝访问|请先登录|暂无权限|网页不存在|无法访问|页面(?:错误|丢失|不存在)|访问受限|人机验证|请完成验证|系统维护中/i
const actions=/\b(?:accounts?|contact|checkout|sales|chat|support ticket|report|cart|basket|billing|book (?:now|demo|a demo)|try (?:it|now|free)|start (?:for free|free)|get started|trial|signup|signin|auth|subscribe|privacy|copyright|terms|cookies?|downloads?|cancel|payment|invoice|profile|credentials?|messages|personal|wallet|shipping)\b|我的(?:钱包|消息|私信|资料|卡包|地址)|个人中心|会员中心|用户中心|私信|订单|账单|收货|购物车|购买|联系我们|联络|客服热线|咨询|举报|反馈|立即|马上|免费体验|试用|点击领取|隐私|条款|协议|备案|版权/i
const navigation=/^(?:首页|主页|上一页|下一页|末页|尾页|翻页|分页|更多|了解更多|查看更多|详情|查看详情|进入|返回|导航|菜单|全部|搜索|查询|home|first|last|previous|prev|next|back|menu|more|view all|learn more|read more|details|search|skip to .{1,40})[ >.…]*$/i
const numbered=/^(?:第?[一二三四五六七八九十百\d]+(?:页|章|节|期)|(?:[vp]|pages?|part|版本|第)[\d.]+(?:(?:of|\/)\d+)?|(?:\d{2,4}年)?(?:\d{1,2}月)?(?:\d{1,2}[日号])?|(?:\d{1,2})?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z.]*[\d,]{1,7})$/i
const badSegment=/^(?:api|ajax|redirect|external|out|go|tracking|track|auth|switch-account|pages?|page[-_]?\d+|pagination|\d{4}[-_]\d{1,2}(?:[-_]\d{1,2})?)(?:\.|$)/i
const indexPage=/\/index\.(?:html?|xhtml|php|aspx?|jsp)$/i

function protectedText(s:string){
 return hidden.test(s)||identity.test(s)||hasSecret(s)||privateHeading(s)||sensitiveField(s)||blocked.test(s)||instructions.test(s)
}
function unsafeAction(s:string){
 const words=s.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]+/g,' ')
 return harmful(s)||harmful(words)||actions.test(words)||instructions.test(words)
}
function publicLabel(s:string,limit:number){
 return !!s&&s.length<=limit&&s===clean(s,limit)&&/\p{L}/u.test(s)&&!protectedText(s)&&!unsafeAction(s)&&
   !navigation.test(s)&&!numbered.test(s.replaceAll(' ',''))&&!/(?:\.{3}|…)$/.test(s)
}

// Inspection only. Never return an address built from an option or a model response.
function route(raw:string,origin:string){
 try{
  if(raw.length>410||permitURL(raw,origin)!==raw)return
  const u=webURL(raw)
  if(raw!==origin+u.pathname||/\/\/|%[0-7]/i.test(u.pathname))return
  const path=decodeURIComponent(u.pathname)
  if(path!==path.normalize('NFKC')||!/^[/\p{L}\p{M}\p{N}._~-]+$/u.test(path)||
     protectedText(path)||unsafeAction(path))return
  const parts=path.split('/')
  if(parts.some(part=>badSegment.test(part)||part.includes('.')&&!/^[^.]+\.(?:html?|xhtml|php|aspx?|jsp)$/i.test(part)))return
  return path.replace(indexPage,'').replace(/\/$/,'')||'/'
 }catch{return}
}

// A form value, output, unstable URL, external signpost or other control
// metadata must never become part of a selectable navigation item.
const linkKeys=new Set(['ref','role','label','hint','href','group','rect','inPlace','disabled','risky'])
function navigationLink(c:Control):c is Control&{href:string}{
 if(c.role!=='link'||!c.href||!/^[\w-]{1,32}$/.test(c.ref)||Object.keys(c).some(k=>!linkKeys.has(k)&&!(k==='recordTitle'&&c.recordTitle===c.label))||
    c.inPlace!==undefined&&c.inPlace!==true)return false
 const r=c.rect
 if(r&&(![r.x,r.y,r.width,r.height].every(Number.isFinite)||r.width<2||r.height<2||r.x+r.width<=0))return false
 try{allowControl(c)}catch{return false}
 return publicLabel(c.label,56)&&(c.group===undefined||publicLabel(c.group,56))&&
   (c.hint===undefined||publicLabel(c.hint,80))
}

type Member={control:Control;path:string}
function catalogue(source:string,parent:string,members:Member[]):Catalogue|undefined{
 if(members.length<3||members.length>32)return
 const section=members[0].control.group??parent.split('/').reverse().find(s=>publicLabel(s,56))
 if(!section||new Set(members.map(m=>m.control.label.toLowerCase())).size!==members.length||
   new Set(members.map(m=>m.path.toLowerCase())).size!==members.length)return
 const items=members.map(({control})=>({choice:control.label,control}))
 const signatures=members.map(({control:c})=>JSON.stringify([c.label,c.group??'',c.hint??'',c.href,!!c.inPlace])).sort()
 const key=createHash('sha256').update(JSON.stringify(['catalogue-1',source,parent,section,signatures])).digest('hex').slice(0,16)
 return {key,section,items}
}

/** Match only same-directory links observed on this public page. On reuse,
 * require the same catalogue key and exact choice from a fresh observation. */
export function catalogues(p:Observation):Catalogue[]{
 if(p.sensitive||p.verification||p.protectedText||[p.heading,p.title].some(protectedText)||
    p.text.split(/\r?\n/,9).some(line=>line.length<70&&blocked.test(line)))return []
 let origin:string
 try{origin=webURL(p.url).origin}catch{return []}
 const source=route(p.url,origin)
 const reflected=reflectionGuard(p)
 if(!source||[source,p.heading,p.title].some(reflected))return []
 const groups=new Map<string,{parent:string;members:Member[]}>()
 const refs=new Set<string>(),ambiguous=new Set<string>()
 for(const c of p.controls){
  if(refs.has(c.ref))ambiguous.add(c.ref)
  refs.add(c.ref)
 }
 for(const c of p.controls){
  if(!navigationLink(c)||ambiguous.has(c.ref))continue
  const path=route(c.href,origin)
  if(!path||path==='/'||path===source||[path,c.label,c.group??'',c.hint??''].some(reflected))continue
  const parent=path.slice(0,path.lastIndexOf('/'))
  if(!parent&&!c.group)continue
  const id=JSON.stringify([parent,c.group??''])
  const group=groups.get(id)??{parent,members:[]}
  group.members.push({control:c,path})
  groups.set(id,group)
 }
 const results:Catalogue[]=[]
 for(const {parent,members} of groups.values()){
  const result=catalogue(p.url,parent,members)
  if(result)results.push(result)
 }
 return results
}

/** Match only a choice on the actual page. No URL is built from a parameter. */
export function catalogueTarget(p:Observation,a:Anchor,params?:Params){
 if(a.role!=='link'||!a.searchKey||!a.catalogueField)return
 const menu=catalogues(p).find(g=>g.key===a.searchKey)
 const item=params?menu?.items.find(v=>v.choice===params[a.catalogueField!]):menu?.items[0]
 const c=item?.control
 if(c&&c.href&&pathURL(c.href,siteRoot(p.url))&&readOnly(c,siteRoot(p.url)))return c
}
