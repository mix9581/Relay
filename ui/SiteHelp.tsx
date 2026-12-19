import {useId,useImperativeHandle,useLayoutEffect,useRef,useState,type Ref} from 'react'
import {ArrowRight,BookOpen,Check,ChevronDown,Compass,Ellipsis,History,MessageCircleQuestion,MousePointer2,Pause,Play,Route,Square,Trash2} from 'lucide-react'
import type {ServiceView,SiteHelpView,UiCommand} from '../shared/protocol.js'
import {explicitRequest,fieldsIntent} from '../shared/task-commands.js'
import {busy,fieldsCommand,fieldsHint,IconButton,type Common,type Translate} from './Common.js'

type Mode=Extract<UiCommand,{kind:'service'}>['mode']
type Selection={mode:Mode|'show'|'fields';index:number}
type Confirmation={kind:'open';key:string;request:string}|{kind:'clear'}
export type ServiceControls={request:(text:string)=>boolean;related:(key:string,mode:'guide'|'open')=>void}

function entryRequest(text:string):Selection|undefined{
 const zh=/^(指给我看|标出|打开|带我去|介绍|解释|看看|查看|陪我填)(?:第)?([一二两三123])(?:个|项)?(?:入口|服务入口|服务建议)$/u.exec(text)
 const en=/^(show me|highlight|open|guide me to|explain|view|guide fields for) (?:entry|suggestion) ([123])$/u.exec(text)
 const match=zh??en
 if(!match)return
 const [,verb,ordinal]=match
 const index=(Number(ordinal)||'零一二三'.indexOf(ordinal.replace('两','二')))-1
 const mode=/^(?:陪我填|guide fields for)$/.test(verb)?'fields':/^(?:指给我看|标出|show me|highlight)$/.test(verb)?'point':
  /^(?:打开|open)$/.test(verb)?'open':/^(?:带我去|guide me to)$/.test(verb)?'guide':
  /^(?:介绍|解释|explain)$/.test(verb)?'explain':'show'
 return {mode,index}
}
/** Match a complete displayed title or entry. Ambiguous shorthand goes
 * through normal Q&A, and asking to open still needs a separate click. */
export function namedEntry(query:string,list:ServiceView[]):Selection|undefined{
 const exact=explicitRequest(query).replace(/[?？]$/u,'').trim()
 const evidence=/^(?:查看|看看)(.{2,75})的(?:依据|推荐理由|原文)$/u.exec(exact)??
  /^(?:为什么推荐|why (?:suggest|recommend) |(?:show|view) evidence for )(.{2,75})$/u.exec(exact)
 if(evidence){
  const numbered=entryRequest('查看'+evidence[1])??entryRequest('view '+evidence[1])
  if(numbered)return numbered
 }
 const zh=/^(?:帮我|麻烦)?(带我去|带我到|打开|进入|指给我看|标出|指出|介绍|解释)\s*(.{2,75})$/u.exec(exact)
 const en=/^(guide me to|open|show me|highlight|explain) (.{2,75})$/u.exec(exact)
 const where=/^(.{2,75}?)(?:在哪(?:里|儿)?|怎么找到|入口在哪|怎么用)$/u.exec(exact)
 if(!zh&&!en&&!where&&!evidence)return
 const verb=zh?.[1]??en?.[1]??(exact.endsWith('怎么用')?'解释':'标出')
 const subject=(evidence?.[1]??zh?.[2]??en?.[2]??where![1]).trim().replace(/^[「“](.+)[」”]$/u,'$1')
 const matches=list.map((item,index)=>({item,index})).filter(({item})=>
  [item.title,item.entry].some(name=>name&&explicitRequest(name)===subject))
 if(matches.length!==1)return
 // A grouped query needs both choices after a question: show the entry
 // or walk through the fields. An explicit pointing command still points.
 if(where&&matches[0].item.fieldsGuide)return
 if(evidence)return {mode:'show',index:matches[0].index}
 const mode=/^(?:打开|进入|open)$/.test(verb)?'open':/^(?:带我去|带我到|guide me to)$/.test(verb)?'guide':
  /^(?:介绍|解释|explain)$/.test(verb)?'explain':'point'
 return {mode,index:matches[0].index}
}
function capability(item:ServiceView,reviewed:boolean){
 if(reviewed&&item.level==='route'&&item.steps?.length&&item.steps.every(step=>step.trim()))return 'route'
 return item.level==='point'||item.level==='route'?'point':'understood'
}
function RouteSteps({item,t}:{item:ServiceView;t:Translate}){
 return <ol className="route-steps" aria-label={t('已核对的打开路径','Checked navigation path')}>
   {item.steps?.map((step,i)=><li key={i}><span>{i+1}</span><p dir="auto">{step}</p></li>)}
 </ol>
}
function ConfirmService({pending,target,t,cancel,confirm}:{
 pending:Confirmation;target?:ServiceView;t:Translate;cancel:()=>void;confirm:()=>void
}){
 const box=useRef<HTMLElement>(null)
 useLayoutEffect(()=>{box.current?.scrollIntoView({block:'nearest'})},[])
 const open=pending.kind==='open'
 return <section ref={box} className="box service-confirm" role="group" aria-label={open?t('核对打开路径','Review path'):t('确认清除范围','Review removal')}>
  <b>{open?t('按以下步骤打开页面？','Open the page using these steps?'):t('清除本站的服务建议？','Clear suggestions for this site?')}</b>
  {open&&target&&<><p dir="auto">{target.title}</p><RouteSteps item={target} t={t}/>
   {target.destination&&<small>{t('目标页','Destination')} · <span dir="auto">{target.destination}</span></small>}
  </>}
  <small>{open?t('只打开网页，后续业务由你操作。','Only opens the page. You complete any further steps.'):
   t('将清除本机的服务建议、指引路径和最近操作，保留已验证的代办操作。','Clears local suggestions, paths and recent steps. Saved tasks will stay available.')}</small>
  <div className="actions">
   <button className="button" onClick={cancel}>{t('取消','Cancel')}</button>
   <button className={'button '+(open?'primary':'danger')} onClick={confirm}>
     {open?t('确认打开','Confirm open'):t('确认清除','Confirm clear')}
   </button>
  </div>
 </section>
}

/** A service can explain or show a real control immediately. Only a reviewed,
 * independently walked route offers limited navigation, with a separate confirmation. */
export function SiteHelp({s,t,send,help,controller}:Common&{help:SiteHelpView;controller:Ref<ServiceControls>}){
 const id=useId()
 const [expanded,expand]=useState('')
 const [managed,manage]=useState(false)
 const [pending,preview]=useState<Confirmation>()
 const [notice,report]=useState('')
 const detail=useRef<HTMLDivElement>(null)
 const sent=useRef(false)
 const list=help.services.slice(0,3)
 const instant=help.source==='instant'
 const reviewed=!instant&&help.reviewed
 const canClear=!busy(s)&&!s.background
 const target=pending?.kind==='open'?list.find(item=>item.key===pending.key):undefined
 const ready=s.canLearn&&!!target&&pending?.kind==='open'&&pending.request===JSON.stringify(target)&&capability(target,reviewed)==='route'
 const valid=pending?.kind==='clear'?canClear:ready
 // Unrelated entries can finish while a person is reading a route.
 // A change to the chosen route invalidates confirmation, even if it reverts.
 useLayoutEffect(()=>{if(pending&&!valid)preview(undefined)},[pending,valid])
 const dismiss=()=>{preview(undefined);report('');manage(false)}
 const confirm=()=>{
  if(!valid||sent.current||!pending)return
  sent.current=true
  dismiss()
  if(pending.kind==='clear')send({kind:'clearServices'})
  else send({kind:'service',key:pending.key,mode:'open'})
 }
 function act(item:ServiceView|undefined,mode:Selection['mode']){
  if(mode==='fields'){
   const command=!pending&&item&&fieldsCommand(s,item.key,'service')
   if(!command){report(t('请先选择可逐项指引的入口。','Select an available field guide first.'));return}
   dismiss()
   send(command)
   return
  }
  dismiss()
  if(!item){report(t('没有这个入口，请检查序号。','Check the entry number.'));return}
  const level=capability(item,reviewed)
  if(mode==='show'){expand(item.key);return}
  if((mode==='guide'||mode==='open')&&level==='route'&&!s.canLearn){expand(item.key);return}
  if((mode==='guide'||mode==='open')&&level!=='route'||mode==='point'&&level==='understood'){
   expand(item.key)
   report(t('这条路径还没核对完。可以先看说明。','The path is not checked yet. You can read the explanation.'))
   return
  }
  if(mode==='open'){sent.current=false;preview({kind:'open',key:item.key,request:JSON.stringify(item)});return}
  send({kind:'service',key:item.key,mode})
 }
 const remove=()=>{
  dismiss()
  if(!canClear){report(t('请先完成或停止学习。','Finish or stop practice first.'));return}
  sent.current=false
  preview({kind:'clear'})
 }
 useLayoutEffect(()=>{if(expanded&&!pending)detail.current?.scrollIntoView({block:'nearest'})},[expanded,pending])
 const relatedEntry=(key:string|undefined)=>{
  if(!key||s.locator?.related!==key||!s.canLearn)return
  return list.find(item=>item.key===key&&item.entry===s.locator?.label&&capability(item,reviewed)==='route')
 }
 useImperativeHandle(controller,()=>({related:(key,mode)=>act(relatedEntry(key),mode),request:(input:string)=>{
  const query=explicitRequest(input)
  if(fieldsIntent(input)==='start'){
   const offers=list.filter(item=>fieldsCommand(s,item.key,'service'))
   act(offers.length===1?offers[0]:undefined,'fields')
   return true
  }
  if(pending&&/^(?:取消|算了|cancel|never mind)$/.test(query)){dismiss();return true}
  if(/^(?:确认打开|确认清除|confirm open|confirm clear)$/.test(query)){
   if(pending&&valid&&(pending.kind==='open')===/打开|open/.test(query))confirm()
   else {dismiss();report(t('请先选好入口并检查确认内容。','Choose an entry and review the request first.'))}
   return true
  }
  if(/^(?:管理服务建议|manage suggestions)$/.test(query)){dismiss();manage(true);return true}
  if(/^(?:清除本站服务建议|clear site suggestions)$/.test(query)){remove();return true}
  const related=relatedEntry(s.locator?.related)
  if(!pending&&related&&/^(?:(?:帮我)?打开这个入口|打开刚才的入口|带我过去|带我去这个入口|open this entry|guide me there)$/u.test(query)){
   act(related,/^(?:带我|guide)/u.test(query)?'guide':'open')
   return true
  }
  const shown=expanded&&list.find(item=>item.key===expanded)
  if(!pending&&shown&&!s.locator&&!s.focus&&!s.selected&&/^(?:(?:帮我)?打开这个入口|open this entry)$/u.test(query)){
   act(shown,'open')
   return true
  }
  const action=entryRequest(query)??namedEntry(query,list)
  if(action){act(list[action.index],action.mode);return true}
  if(pending)dismiss()
  return false
 }}))
 return <section className="site-help" aria-label={t('网站服务建议','Site suggestions')}>
  <div className="brief">
   <div className="row">
    <span className="brief-status">{reviewed?<Check/>:<Compass/>}
      {instant?t('本页可指路','On-page help'):reviewed?help.source==='saved'?t('来自本机记录','Saved on this device'):t('已复核本站业务','Site overview reviewed'):t('初步判断','First impressions')}
    </span>
    <IconButton label={t('管理服务建议','Manage suggestions')} pressed={managed}
      action={()=>{preview(undefined);manage(!managed);report('')}}><Ellipsis/></IconButton>
   </div>
   <p dir="auto">{help.position}</p>
   {managed&&<div className="manage-services">
    {help.audience&&<small dir="auto">{help.audience}</small>}
    {canClear?<button className="link" onClick={remove}><Trash2/>{t('清除本站服务建议','Clear site suggestions')}</button>:
      <small>{t('学习结束后可以清除服务建议。','You can clear suggestions when practice ends.')}</small>}
   </div>}
  </div>
  {!list.length&&<small>{t('还没找到可靠的入口。可以直接问我当前页的内容。','No reliable entry yet. Ask about anything on this page.')}</small>}
  {notice&&<small className="notice" role="status">{notice}</small>}
  {pending&&valid?<ConfirmService pending={pending} target={target} t={t} cancel={dismiss} confirm={confirm}/>:list.map((item,index)=>{
   const level=capability(item,reviewed)
   const checked=level==='route',route=checked&&s.canLearn,point=level==='point'||checked&&!s.canLearn
   const open=expanded===item.key
   const label=id+'-'+index
   const fields=fieldsCommand(s,item.key,'service')
   const primary=route?t('带我去','Guide me'):point?t('指给我看','Show me'):t('怎么用','Explain')
   const status=route?t('已核对路径 · '+item.steps!.length+' 步','Checked path · '+item.steps!.length+' steps'):
     point?t('可标出入口','Can highlight'):t('可解释','Explanation only')
   const explain=t('怎么用','Explain')
   const show=t('指给我看','Show me')
   const openPage=t('帮我打开','Open for me')
   const Icon=route?Route:point?MousePointer2:MessageCircleQuestion
   return <section key={item.key} className={'service-row '+(point?'point':level)}>
    <div className="row">
     <button className="service-pick" aria-describedby={label} aria-expanded={open} aria-controls={open?label+'-detail':undefined} aria-label={t('查看详情 · ','View details · ')+item.title}
       onClick={()=>{dismiss();expand(open?'':item.key)}}>
      <span className="service-no" aria-hidden="true">{index+1}</span>
      <span><b dir="auto">{item.title}</b><small id={label}>{status}<ChevronDown/></small>
       {fields&&<small id={label+'-fields'}>{fieldsHint(t)}</small>}
      </span>
     </button>
     <div className="service-controls">
      <button className="button mini service-action" aria-describedby={label} aria-label={primary+' · '+item.title}
        onClick={()=>act(item,route?'guide':point?'point':'explain')}><Icon/>{primary}</button>
      {fields&&<button className="link" key={fields.stamp} aria-label={t('陪我填','Guide fields')+' · '+item.title} aria-describedby={label+'-fields'}
       onClick={()=>act(item,'fields')}>{t('陪我填','Guide fields')}<ArrowRight/></button>}
      {route&&!open&&<button className="link" aria-label={openPage+' · '+item.title} aria-describedby={label}
       onClick={()=>act(item,'open')}>{openPage}<ArrowRight/></button>}
     </div>
    </div>
    {open&&<div className="service-detail" id={label+'-detail'} ref={detail}>
     <p dir="auto">{item.description}</p>
     {item.entry&&<small>{t('入口','Entry')} · <bdi dir="auto">{item.entry}</bdi></small>}
     {item.reason&&item.reason!==item.description&&<small><span>{t('推荐理由','Why this helps')}</span> · <span dir="auto">{item.reason}</span></small>}
     {checked&&<RouteSteps item={item} t={t}/>}
     {checked&&item.destination&&<small>{t('已核对目标页','Checked destination')} · <span dir="auto">{item.destination}</span></small>}
     {checked&&item.destination&&item.preview&&<div className="route-source">
       <small>{item.preview.kind==='field'?t('学习时找到的字段','Field seen during practice'):t('学习时在目标页看到的原文','Text seen during practice')}</small>
       <p dir="auto">{item.preview.text}</p>
     </div>}
     {checked&&!route&&<>
       <small>{canClear?t('跨页导航需要你允许本站访问。','Site access is required to follow this path.'):t('本次只能指路。学习结束后可开启跨页导航。','Highlights only for now. Enable site access after practice to follow the path.')}</small>
       {canClear&&<button className="button mini" onClick={()=>send({kind:'permission'})}>{t('允许本站访问','Allow site access')}</button>}
     </>}
     {route&&<small>{t('我可以带你找到页面，后续业务由你操作。','I can guide you there. You handle the rest.')}</small>}
     {level!=='understood'&&<div className="actions">
      <button className="link" aria-label={explain+' · '+item.title} onClick={()=>act(item,'explain')}><BookOpen/>{explain}</button>
      {route&&<><button className="link" aria-label={show+' · '+item.title} onClick={()=>act(item,'point')}>{show}</button>
       <button className="button mini" onClick={()=>act(item,'open')}>{openPage}<ArrowRight/></button></>}
     </div>}
    </div>}
   </section>
  })}
 </section>
}

export function RecentSteps({s,t}:Common){
 if(!s.settings.remote||!s.trail?.length)return null
 return <details className="recent-steps">
  <summary><History/>{t('最近操作','Recent steps')}<ChevronDown/></summary>
  <ol>{s.trail.map((item,i)=><li key={i} dir="auto">{item}</li>)}</ol>
 </details>
}

export function BackgroundLearning({s,t,send}:Common){
 const bg=s.background
 if(!bg||!s.settings.remote)return null
 const foreground=busy(s)
 const label=bg.paused?t('后台学习已暂停','Practice paused'):t('后台学习中','Learning in background')
 return <div className="background-learning">
  <span>{label}{!foreground&&<small>{t('已验证 '+bg.verified+' 项',bg.verified+' verified')}</small>}</span>
  {!foreground&&<>
    <IconButton label={bg.paused?t('继续后台学习','Resume background learning'):t('暂停后台学习','Pause background learning')}
     action={()=>send({kind:bg.paused?'resume':'pause'})}>{bg.paused?<Play/>:<Pause/>}</IconButton>
    <button className="link" onClick={()=>send({kind:'stop'})}><Square fill="currentColor"/>{t('停止学习','Stop learning')}</button>
  </>}
 </div>
}
