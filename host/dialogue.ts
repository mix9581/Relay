
import type {UiState,UiCommand,Settings,SkillView,Observation} from '../shared/protocol.js'
import type {Skill,Params} from '../core/types.js'
import {describe,currentInputs,startAt} from '../core/replay.js'
import {privateRoute,viewPath} from '../shared/policy.js'
import {validWorkflow} from '../core/workflow.js'
import {catalogueTarget,publicLookup} from '../core/public-lookup.js'
import {pathTarget} from '../core/service-path-policy.js'
import {passagesFor} from '../core/page-facts.js'
import {checkSectionWitness} from '../core/section-lookup.js'
import {safeText,norm,resolveAnchor,routeId} from '../core/observe.js'
import {taskCommand,pointerIntent,fieldsIntent} from '../shared/task-commands.js'
import {health} from './store.js'

const configure=(settings:Partial<Settings>):UiCommand=>({kind:'configure',settings})
const numerals:Record<string,number>={'一':1,'二':2,'两':2,'三':3,'四':4}
export function command(text:string,v:UiState):UiCommand|undefined{
 const s=norm(text).replace(/[。?！!.？]+$/u,'').replace(/^(?:请|麻烦|please\s+)/u,'').trim()
 const local=taskCommand(text)
 if(local&&(local.kind!=='next'||v.phase==='guiding'))return local
 const fields=fieldsIntent(text)
 if(fields==='start'&&
   v.connected&&v.settings.remote&&!v.selected&&!v.receipt&&!v.handoff&&(['ready','idle'].includes(v.phase)||v.learningInteractive)){
  const offers=v.locator?[v.locator]:(v.siteHelp?.services??[]).filter(o=>o.level==='point'&&o.fieldsGuide)
  const offer=offers.length===1?offers[0]:undefined
  if(offer?.fieldsGuide)return {kind:'fieldsGuide',key:offer.key,stamp:offer.fieldsGuide.stamp}
 }
 if(v.phase==='guiding'&&v.guide?.pointOnly&&v.guide.total>1&&fields==='next')return {kind:'next'}
 const pointer=pointerIntent(text)
 if(v.locator&&v.settings.remote&&!v.selected&&pointer==='locate')return {kind:'locate',key:v.locator.key}
 if(v.phase==='guiding'&&v.guide?.pointOnly&&pointer==='found')return {kind:'next'}
 if(/^(?:(?:打开|显示|查看|进入)?(?:本机)?(?:企业视角|服务分析|求助记录|企业分析)|(?:(?:open|show|view) )?(?:local |service |enterprise )?insights)$/u.test(s))return {kind:'insights',action:'open'}
 if(/^(?:转人工|找客服|人工求助|人工帮助|找人工|联系人工|客服摘要|生成求助摘要|求助摘要|help summary|human support|contact support)$/.test(s))return {kind:'help'}
 if(/^(?:刷新|刷新模型|检查连接|重新连接|刷新服务|重连|refresh|refresh models|reconnect|check connection)$/.test(s))return {kind:'refresh'}
 if(/^(?:回到首页|显示服务|本站服务|操作列表|展示本站服务|回到列表|all tasks|site tasks|back|reset)$/.test(s))return {kind:'reset'}
 if(/^(?:只学这一项|就学这个|只学这个|补学这一项|学习这项操作|learn this task|learn this one)$/.test(s))return {kind:'learn',focused:true}
 if(/^(?:开始学习|自主学习|继续学习|学习本站|熟悉一下这里|学习这个网站|学习网站|learn|start learning|learn (?:this )?site|learn more)$/.test(s))return {kind:'learn'}
 if(/^(?:复验|重新检查|开始复验|重新验证|recheck|check again|verify again)$/.test(s)&&v.selected)return {kind:'learn',skill:v.selected}
 if(/^(?:使用|切换到|切换为|改为)?(?:视觉定位|视觉操作|视觉模式|visual|visual targeting)$/.test(s))return configure({mode:'visual'})
 if(/^(?:使用|切换到|切换为|改为)?(?:识别页面控件|控件定位|控件操作|控件模式|页面控件|语义模式|semantic|page controls|control targeting)$/.test(s))return configure({mode:'semantic'})
 if(/^(?:使用|切换到|切换为|改为)?(?:队列|动态队列|工作队列|自动领取任务|queue|dynamic queue|shared queue)(?:模式|调度)?$/.test(s))return configure({scheduler:'queue'})
 if(/^(?:使用|切换到|切换为|改为)?(?:分区|独立分区|分区探索|按区域分工|partition|split|split areas|assigned areas)(?:模式|调度)?$/.test(s))return configure({scheduler:'partition'})
 if(/^(?:开启|打开|允许)(?:主动|卡住时|轻)?(?:提示|提醒)$|^hints on$/.test(s))return configure({hints:true})
 if(/^(?:关闭|禁用|停用)(?:主动|卡住时|轻)?(?:提示|提醒)$|^hints off$/.test(s))return configure({hints:false})
 const n=s.match(/^(?:设置|切换到|改成|改为|开启|用)?(?:并行|并发|同时|agents? |parallel |开)?\s*([1-4一二两三四])\s*(?:个)?(?:助手|agents?|路|位助手|个并行|路并行|个助手|并行|并发)?$/)
 if(n&&s.length>1)return configure({parallel:numerals[n[1]]??Number(n[1])})
 if(/^(?:切换到|恢复|使用)?自动选择(?:模型)?$|^automatic(?: model)?$/.test(s))return configure({model:''})
 const model=s.match(/^(?:模型|切换模型|换模型|使用模型|切换到|模型切到|用|model|switch to|use model)\s*(?:改成|为|到|成)?\s*(gpt[-\w.]+)$/)
 if(model)return configure({model:model[1]})
 const number=s.match(/^(?:选择|打开|查看|选|open |choose )(?:第)?([一二两三四]|\d+)(?:个|项|条)?(?:服务|操作)?$/)
 if(number){
   const item=v.skills[(numerals[number[1]]??Number(number[1]))-1]
   if(item)return {kind:'select',id:item.id}
 }
 const title=v.skills.find(t=>s===norm(t.title)||s==='打开'+norm(t.title))
 if(title)return {kind:'select',id:title.id}
 const selection=v.skills.find(t=>t.id===v.selected)
 if(selection){
  if(/^(?:取消收藏|移除收藏|unfavorite|remove favorite)$/.test(s)&&selection.favorite||
     /^(?:收藏|收藏这项操作|加入收藏|favorite|add favorite)$/.test(s)&&!selection.favorite)
    return {kind:'favorite',id:selection.id}
  if(/^(?:确认移除这项操作|确认移除|confirm removal|confirm remove task)$/.test(s))return {kind:'forget',id:selection.id}
 }
}
function workflowInstructions(s:Skill,en:boolean){
 const labels=s.fields.map(f=>f.label).join(en?', ':'、')
 if(s.workflow?.kind==='meter')return [
  en?'Check the verified public configuration. Enter 1 to 8760 whole hours.':'核对练习时验证的公开配置，输入 1 至 8760 的整数小时。',
  en?'After confirmation Relay opens the calculator and switches to usage billing.':'确认后打开本站计算器，切到按量计价。配置有变化会停止。',
  en?'Check compute and system disk amounts against the total. No orders.':'按时长核对实例和系统盘费用。只查看明细，不会加入清单或下单。'
 ]
 if(s.workflow?.kind==='plan')return [
  en?'Choose a verified plan or select all verified plans to compare them.':'选择一个套餐版本，或选择「全部已核对版本」逐一对照。',
  en?'Choose “Run once”, review the selection and choose “Confirm check”.':'点击「帮我办一次」，检查所选版本，再点「确认核对」。',
  en?'Read the prices and quantity limits currently listed on the site. Relay does not buy anything, contact sales or submit forms.':
   '查看原站当前明示的价格和数量限制。Relay 不会购买、发起咨询或提交表单。'
 ]
 if(s.workflow?.kind==='report')return [
  en?'Choose the reporting period and review it.':'选择并核对统计周期。',
  en?'Confirm to check the site’s summary metrics. This does not download a file.':'默认确认只会核对原站汇总指标，不会下载文件。',
  s.workflow.canExport?
   (en?'To save a file, choose “Confirm and download site report”. Chrome must verify this download.':
    '需要文件时，单独选择「确认并下载原站报表」，再由 Chrome 核对下载结果。'):
   (en?'Only metric viewing is available. No export control was verified.':'目前只支持查看指标，尚未核对到原站导出入口。')
 ]
 const estimate=s.workflow?.kind==='estimate'
 return [
  en?'Check the selected values for '+labels+'.':'核对'+labels+'。',
  estimate?(en?'After confirmation, Relay applies the choices in order and waits for dependent options to refresh.':
   '确认代办后，按顺序选择配置，等关联选项刷新。'):
   (en?'After confirmation, Relay opens the filters and applies both choices.':'确认代办后，打开筛选面板，按两项条件筛选。'),
  estimate?(en?'Compare the configuration and estimated cost on the site. No purchase is made.':
   '复核原站配置摘要与预估费用，不会购买。'):
   (en?'Check up to three matching titles, statuses, formats and dates. No registration is submitted.':
    '核对最多三项结果的标题、状态、形式和日期，不会提交报名。')
 ]
}
export function isArticleSearch(s:Pick<Skill,'steps'>){
 return s.steps.length===2&&s.steps.every(step=>step.helpQuery===true)
}
// Reports and plans also use a lookup witness. The verified workflow takes precedence.
function taskKind(s:Skill):SkillView['taskKind']{
 return !s.workflow&&(s.section||s.table||isArticleSearch(s)||s.steps.at(-1)?.anchor.catalogueField||s.witness.family==='lookup')?'reference':'action'
}
export function canChooseReference(s:Skill){
 if(s.workflow||s.table||health(s)!=='ready'||s.witness.family!=='lookup'||s.witness.channel!=='output')return false
 if(s.section)return checkSectionWitness(s,s.witness)
 return s.fields[0]?.id==='p1'&&!!publicLookup(s)
}
/** Check only the public controls needed for a preview. A later execution
 * separately revalidates the selected route and the site's actual answer. */
export function referenceBinding(task:Skill,page:Observation,index:number){
 if(!canChooseReference(task)||page.protectedText||page.unstableURL||page.denied||page.verification||page.sensitive)return
 const field=task.fields[0],p1=field.choices?.[index]
 if(!p1)return
 const start=startAt(task,page)
 if(start<0)return
 if(task.steps.length){
  const step=task.steps[start]
  if(!step)return
  const target=step.anchor.catalogueField?catalogueTarget(page,step.anchor,{p1}):pathTarget(step,page,task.origin)
  if(!target)return
 }else{
  const labels=new Set(passagesFor(page).map(item=>item.label))
  if(!field.choices?.every(value=>labels.has(field.hint?field.hint+'·'+value:value)))return
 }
 return {p1,start,url:page.url}
}
export function skillView(s:Skill,config:Settings,fields:Params={}):SkillView{
 const status=health(s),en=config.language==='en'
 const canExport=s.workflow?.kind==='report'&&s.workflow.canExport===true
 const description=!s.workflow?s.summary:s.workflow.kind==='meter'?
  (en?'Check hourly compute and disk charges using the verified public configuration. No purchase.':s.summary):s.workflow.kind==='report'?
  (canExport?(en?'Check the site’s summary for a selected period. File download requires separate confirmation.':
    '按统计周期核对原站汇总指标。下载报表需另行确认。'):
   (en?'Check summary metrics for a selected period. File download is unavailable.':'按统计周期核对原站汇总指标，当前仅支持查看。')):
  s.workflow.kind==='plan'?
  (en?'Check the prices and quantity limits currently listed for the selected plans.':'按所选套餐版本核对原站当前明示的价格和数量限制。'):
  s.workflow.kind==='estimate'?
  (en?'Review the site’s live cost estimate. Relay will not purchase anything.':'按所选配置核对原站预估费用，不会购买。'):
  (en?'Check matching results on the site. Relay will not register you.':'按所选条件核对原站结果，不会提交报名。')
 return {id:s.id,title:s.title,description,taskKind:taskKind(s),...(isArticleSearch(s)?{articles:true as const}:{}),...(s.workflow?{workflow:s.workflow.kind}:{}),...(canExport?{canExport:true as const}:{}),...(s.section&&s.fields[0]?.hint?{scope:s.fields[0].hint}:{}),status,favorite:s.favorite,uses:s.uses,
    ...(canChooseReference(s)?{referenceChoices:true as const}:{}),
    version:s.version,updated:new Date(Math.max(s.lastUse??0,s.verified)).toISOString().slice(0,10),
    fields:s.fields.map(f=>{
      const value=s.workflow&&!Object.hasOwn(fields,f.id)&&f.choices?.length===1?f.choices[0]:fields[f.id]
      return {...f,...(value?{value}:{})}
    }),
    recordRule:s.steps.at(-1)?.anchor.recordField?s.steps.at(-1)?.anchor.firstMatch?'first':'unique':undefined,
    instructions:s.workflow?workflowInstructions(s,en):s.section&&!s.steps.length?
      [en?'Choose an item. Relay will read its live entry twice without clicking or submitting.':'选择要查的项目，Relay 会在原页两次核对对应原文，全程无需点击或提交。']:
      s.steps.map(step=>describe(step,config.language,step.field?s.fields.find(f=>f.id===step.field)?.label:undefined)),
    reason:status==='ready'?undefined:en?'Check this task before running it again.':
      s.paused==='page-changed'?'页面上的操作位置已变化，请先复验。':
      s.paused==='unverified-results'?'连续两次未能核对结果，请先复验。':'近期没有完成记录，需要先检查原来的步骤。'}
}
export function suggest(skills:Skill[],page?:Observation,viewedPath?:string){
 if(page&&(page.sensitive||page.verification||page.denied||privateRoute(page.url)))return
 const ready=skills.filter(s=>health(s)==='ready'&&(s.businessFit!==false||s.favorite))
 const path=page?viewPath(page.url):viewedPath
 const current=page&&routeId(page.url)
 const origin=page&&new URL(page.url).origin
 // A saved workflow can be opened from a public home page. A failed match at
 // its own entry, a dedicated subpage, or a page with drafts must stay local.
 const home=!!path&&/^\/(?:home\/?|index\.html?|(?:en|zh)(?:[-_][a-z]{2})?\/?)?$/i.test(path)&&
   !page?.protectedText&&!page?.unstableURL&&!page?.settling
 return ready.flatMap(s=>{
   if(origin&&s.origin!==origin)return []
   const same=path===undefined||viewPath(s.entry)===path
   const start=page?startAt(s,page):same?0:-1
   const favorite=Number(!!s.favorite)
   const plan=s.workflow?.kind==='plan'
   if(start<0){
    if(!home||same||!s.workflow||!validWorkflow(s))return []
    return [{s,rank:plan?1:2,score:favorite}]
   }
   // Keep interactive tasks ahead of plan lookups on the homepage.
   if(s.workflow)return [{s,rank:plan?(home?1:4):5,score:favorite}]
   const reference=taskKind(s)==='reference'
   if(!page)return [{s,rank:reference?0:3,score:favorite}]
   if(reference&&page.protectedText)return []
   // An in-page handbook has no link to re-resolve. Recheck its actual
   // section headings before offering shortcuts for an older revision.
   if(s.section&&!s.steps.length&&canChooseReference(s)&&!referenceBinding(s,page,0))return []
   let selected=0
   for(const t of s.steps.slice(start)){
    if(t.page!==current||t.kind!=='click'||!['radio','tab'].includes(t.anchor.role))continue
    const target=resolveAnchor(page,t.anchor)
    if(!target)continue
    if(target.selected)selected+=6
    else if(target.selected===false)selected-=2
   }
   const filled=Object.keys(currentInputs(s,page)).length
   const score=filled*8+(start>0?12:0)+(same?3:0)+favorite+selected
   const rank=reference&&!filled&&!start&&selected<=0?0:3
   return [{s,rank,score}]
 }).sort((a,b)=>b.rank-a.rank||b.score-a.score||b.s.uses-a.s.uses)[0]?.s
}
export function questions(s:Skill|undefined,en:boolean){
 if(!s)return en?['What can I do on this page?','Where should I start?']:['这个页面能做什么？','我应该从哪里开始？']
 if(s.workflow?.kind==='report')return [en?'Which reporting periods can I check?':'我能查看哪些统计周期？']
 if(s.workflow?.kind==='meter')return [en?'Estimate for 24 hours':'按24小时估算']
 if(s.workflow?.kind==='plan')return [en?'Which plans can I compare?':'我能对比哪些套餐版本？']
 if(s.workflow)return s.workflow.kind==='estimate'?
  [en?'What does this estimate include?':'预估费用包括哪些配置？']:
  [en?'Which filters can I combine?':'可以同时使用哪些筛选条件？']
 const title=safeText(s.title,32)
 return en?['How can I use “'+title+'”?','Which fields do I still need?']:['怎么'+title+'？','这一步我还需要填什么？']
}
