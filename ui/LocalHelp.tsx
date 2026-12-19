import {useEffect,useLayoutEffect,useMemo,useRef,useState,type Ref} from 'react'
import {ArrowLeft,Check,ChevronRight,Copy,Languages,Minus,ShieldCheck} from 'lucide-react'
import type {LocalIssue,LocalPage,LocalTopic,UiState} from '../shared/protocol.js'
import {nonce} from '../extension/policy.js'
import {Brand,copyText,IconButton,type Send,type Translate} from './Common.js'
import {placement} from './position.js'

type Props={
  page:LocalPage; history?:LocalTopic; recording:boolean; language:'zh'|'en'; large:boolean
  ack?:UiState['localAck']
  open:boolean; setOpen:(value:boolean)=>void; send:Send; focusRequest:number
}
const topics=['invoice','billing','report'] as const
const names=(t:Translate)=>({invoice:t('发票','Invoices'),billing:t('账单','Bills'),report:t('报表','Reports')})

/** A general question has no selected issue and never generates a localHelp event. */
export function localDraft(topic:LocalTopic,recent:boolean,t:Translate){
  const summary={
    invoice:recent?t('您好，我刚点了开票入口。接下来怎么选订单，需要准备哪些开票资料？',
      'Hello, I just opened Invoices. How do I select an order and what billing details do I need?'):
      t('您好，请问怎么申请发票，需要准备哪些资料？','Hello, how do I request an invoice and what details do I need?'),
    billing:recent?t('您好，我刚打开了账单。请问怎么选择账期、核对每笔费用？',
      'Hello, I just opened Bills. How do I choose a billing period and review each charge?'):
      t('您好，请问怎么按账期查看费用明细？','Hello, how do I review itemized charges for a billing period?'),
    report:recent?t('您好，我刚点进了数据页面。请问怎么选择时间范围并导出报表？',
      'Hello, I just opened the data section. How do I set a date range and export a report?'):
      t('您好，请问怎么按时间范围导出报表？','Hello, how do I export a report for a specific date range?')
  }[topic]
  return {summary,copy:()=>copyText(summary)}
}

/** Questions, steps and clipboard text come exclusively from the local phrase list. */
export function localQuestions(topic:LocalTopic,t:Translate){
  const lists:Record<LocalTopic,[issue:LocalIssue,question:string,first:string,second:string,step?:string][]>={
    invoice:[
      ['entry',t('怎么找到能开票的订单？','How do I find eligible orders?'),
        t('在订单详情或费用中心找开票入口，按付款日期和金额选订单。','Look in order details or billing. Match the payment date and amount.'),
        t('找不到订单？试着扩大日期范围，再核对付款状态和开票记录。','Missing an order? Try a wider date range and check past payments and invoices.'),
        t('选订单','Choose an order')],
      ['type',t('票种和抬头怎么选？','Which invoice type and name should I use?'),
        t('如果要报销，先问清需要普票还是专票，抬头用个人还是单位。','For reimbursement, confirm the invoice type and whose name to use.'),
        t('单位抬头用财务提供的全称。原站没有所需票种时，先向客服确认。','Use the full company name for business invoices. If the type is missing, ask support.'),
        t('选票种和抬头','Type and name')],
      ['tax',t('税号或抬头校验不通过怎么办？','What if the tax ID or name fails validation?'),
        t('对照资料核对抬头和所需的税号，留意多余空格和容易混淆的 0、O。','Check the name and any required tax ID. Watch for extra spaces and mix-ups like 0 and O.'),
        t('仍有提示就先请财务核实。确认无误后，由你在原站决定是否提交。','If the warning persists, ask your finance team. Review the details before you decide to submit.'),
        t('核对开票资料','Check details')],
      ['result',t('在哪查开票记录、下载发票？','Where can I track or download my invoice?'),
        t('申请后，在原站找开票记录或订单详情，按申请日期查看状态。','After you apply, check invoice history or order details by request date.'),
        t('处理中先别重复申请。若已开具，查看是否有下载入口或收件提示。','If pending, avoid applying again. Once issued, look for a download link or delivery notice.'),
        t('查开票记录','Invoice history')]
    ],
    billing:[
      ['entry',t('在哪里查看账单明细？','Where can I see an itemized bill?'),
        t('在费用中心找「账单」或「消费明细」。','Look for Bills or Usage details under Billing.'),
        t('选择对应月份，再按产品或项目展开费用。','Choose a month and expand the charges by product or project.')],
      ['period',t('账单周期怎么选？','How do I choose a billing period?'),
        t('先看账单按自然月还是结算周期划分。','Check whether bills use calendar months or billing cycles.'),
        t('对照起止日和时区。比较费用时用相同长度的周期。','Check dates and time zone. Compare periods of equal length.')],
      ['cost',t('费用比预期高，怎么核对？','How can I check a higher bill?'),
        t('按产品展开明细，对比相邻账期的用量和单价。','Expand each product and compare usage and unit prices with the prior period.'),
        t('再核对折扣到期、一次性费用和退款是否入账。','Check for expired discounts, one-time charges and pending refunds.')],
      ['result',t('为什么还看不到账单？','Why is the bill missing?'),
        t('核对账期并清除产品筛选，再看是否已经出账。','Check the period, clear product filters and look for the issue date.'),
        t('若已过出账时间，请管理员确认你有账单查看权限。','If the bill is overdue, ask an administrator to check your billing access.')]
    ],
    report:[
      ['entry',t('报表和导出入口在哪里？','Where can I find reports and export options?'),
        t('打开数据分析或统计页，选择要查看的报表。','Choose the report under Analytics or Statistics.'),
        t('在图表工具栏或「更多」中找导出。没有入口时核对角色权限。','Look for Export in the chart toolbar or More menu. Check role permissions if it is missing.')],
      ['period',t('如何核对报表统计周期？','How do I check the reporting period?'),
        t('查看日期选择器的起止日和时区，留意是否包含今天。','Check dates and time zone in the date picker, including whether today is counted.'),
        t('等图表更新，再核对标题中的日期和筛选条件。','Wait for the chart to refresh, then check its date range and filters.')],
      ['format',t('导出报表时怎么选文件格式？','Which report format should I export?'),
        t('查看原站提供的格式。单张明细表可选 CSV，多张表可能打包为 ZIP。','Check available formats. CSV works for one table. Multiple tables may come in a ZIP.'),
        t('如需保留表格样式，查看是否提供 Excel 格式。','For formatted spreadsheets, check whether Excel is available.')],
      ['result',t('导出后找不到文件怎么办？','Where is my exported report?'),
        t('先查原站的导出任务或下载中心，确认是否仍在生成。','Check the export queue or download center for pending jobs.'),
        t('再查浏览器下载记录。确认失败前避免重复导出。','Check browser downloads. Avoid retrying until you know the export failed.')]
    ]
  }
  return lists[topic].map(([issue,question,first,second,step])=>{
    const summary=topic==='invoice'?t('您好，我想咨询开票。','Hello, I need help with an invoice. ')+question:
      t('您好，我想咨询'+names(t)[topic]+'。','Hello, I need help with '+names(t)[topic].toLowerCase()+'. ')+
      question+t('请告知本站的具体操作步骤和所需权限。',' Please share the steps and permissions needed on your site.')
    return {topic,issue,question,first,second,step,summary,
      request:(send:Send)=>send({kind:'localHelp',action:'request',topic,issue}),
      copy:async(send:Send)=>{
        if(!await copyText(summary))return false
        send({kind:'localHelp',action:'handoff',topic,issue})
        return true
      }}
  })
}

type Question=ReturnType<typeof localQuestions>[number]
type SelfReport='solved'|'stuck'
export type LocalSelection={
  topic:LocalTopic;issue:LocalIssue;step:LocalIssue;response?:SelfReport;feedbackId?:string;timedOut?:boolean
  claim?:(event:'handoff'|'feedback')=>boolean
}

function feedbackStatus(selection:LocalSelection,ack:Props['ack']){
  if(!selection.response)return
  if(selection.feedbackId&&ack?.feedbackId===selection.feedbackId&&ack.topic===selection.topic&&ack.issue===selection.issue){
    if(ack.state===selection.response)return 'saved'
    if(ack.state==='expired')return 'unconfirmed'
  }
  return selection.timedOut?'unconfirmed':'waiting'
}

/** The same claim follows a question through its reading steps, never a new request. */
export function waitForFeedback(claim:NonNullable<LocalSelection['claim']>,
  update:(apply:(current?:LocalSelection)=>LocalSelection|undefined)=>void){
  const timer=setTimeout(()=>update(current=>current?.claim===claim?{...current,timedOut:true}:current),3000)
  return ()=>clearTimeout(timer)
}

/** A support request stays tied to the selected question while the user browses. */
export function localSelection(options:Question[],selection:LocalSelection|undefined,change:(value:LocalSelection)=>void,record?:Send,ack?:Props['ack']){
  const question=options.find(option=>option.topic===selection?.topic&&option.issue===selection.issue)
  const answer=question&&options.find(option=>option.issue===selection?.step)
  function ask(option:Question){
    const {topic,issue}=option
    // An async clipboard write can finish after feedback. Each gets one independent event.
    const available=new Set(['handoff','feedback'])
    change({topic,issue,step:issue,claim:record?event=>available.delete(event):undefined})
    if(record)option.request(record)
  }
  function read(step:LocalIssue){
    if(selection)change({...selection,step})
  }
  const card=question&&selection?{
    summary:question.summary,
    copy:()=>question.copy(cmd=>{
      if(record&&selection.claim?.('handoff'))record(cmd)
    })
  }:undefined
  const feedback=record&&question&&selection?.claim?{
    original:selection.step!==selection.issue?question.question:undefined,
    response:selection.response,
    status:feedbackStatus(selection,ack),
    choose:(action:SelfReport)=>{
      if((action!=='solved'&&action!=='stuck')||!selection.claim?.('feedback'))return
      const feedbackId=nonce()
      change({...selection,response:action,feedbackId})
      record({kind:'localHelp',topic:selection.topic,issue:selection.issue,action,feedbackId})
    }
  }:undefined
  return {answer,card,ask,read,feedback}
}

export function LocalFeedback({feedback,t}:{feedback:ReturnType<typeof localSelection>['feedback'];t:Translate}){
  if(!feedback)return null
  const {original,response,choose,status}=feedback
  const solved=t('已解决','Resolved'),stuck=t('仍需帮助','Still need help')
  const prompt=t('这个问题解决了吗？','Is this issue resolved?')
  return <section className="guide-text" aria-label={response?t('你的反馈','Your feedback'):prompt}>
    {original&&<small>{t('你选的问题是「'+original+'」','You chose “'+original+'”')}</small>}
    {response?<small role="status">
      {t('你的选择（自述）','Your response (self-reported)')} · {response==='solved'?solved:stuck}
      {status==='saved'&&t('。反馈已保存在本机。','. Feedback saved on this device.')}
      {status==='unconfirmed'&&<><br/>{t('未确认保存，请重新选择原问题。','Save not confirmed. Select your original question again.')}</>}
    </small>:<>
      <div><h3>{prompt}</h3>
        <small>{t('反馈可选，仅在本机保存你的自述。','Optional self-report, stored only on this device.')}</small>
      </div>
      <div className="actions">
        <button type="button" className="button mini" onClick={()=>choose('solved')}>{solved}</button>
        <button type="button" className="button mini" onClick={()=>choose('stuck')}>{stuck}</button>
      </div>
    </>}
  </section>
}

/** This is a position in the guide, never a report of progress on the site. */
export function InvoiceGuide({options,answer,t,heading,pending,read,back}:{
  options:Question[];answer:Question;t:Translate;heading?:Ref<HTMLHeadingElement>
  pending:boolean;read:(step:LocalIssue)=>void;back:()=>void
}){
  const index=options.findIndex(option=>option.issue===answer.issue)
  const previous=options[index-1],next=options[index+1]
  return <>
    <section className="step">
      <div className="row">
        <b>{t('开票指引','Invoice guide')}</b>
        <span>{index+1} / {options.length}</span>
      </div>
      <progress aria-label={t('指引进度','Guide progress')} value={index+1} max={options.length}/>
      <h2 ref={heading} tabIndex={-1}>{answer.step}</h2>
      <div className="guide-text"><p>1. {answer.first}</p><p>2. {answer.second}</p></div>
    </section>
    {next&&<button className="button primary" type="button" disabled={pending} onClick={()=>read(next.issue)}>
      {t('下一步','Next')} · {next.step}<ChevronRight/>
    </button>}
    <div className="row">
      {previous&&<button className="link" type="button" disabled={pending} onClick={()=>read(previous.issue)}>
        <ArrowLeft/>{t('回上一步','Previous step')}
      </button>}
      <button className="link" type="button" disabled={pending} onClick={back}>{t('换个问题','All invoice steps')}</button>
    </div>
  </>
}

function viewport(){
  return typeof window==='undefined'?{width:374,height:728}:{width:window.innerWidth,height:window.innerHeight}
}
export function LocalHelp({page,history,recording,ack,language,large,open,setOpen,send,focusRequest}:Props){
  const english=language==='en'
  const t:Translate=(z,e)=>english?e:z
  const labels=names(t)
  const [size,resize]=useState(viewport)
  const [picked,choose]=useState<LocalTopic|null>()
  const canRecord=recording&&page!=='protected'
  const recent=canRecord&&(page==='private'||page===history)?history:undefined
  const topic=picked===undefined?recent??(page==='private'||page==='protected'?undefined:page):picked
  const invoice=topic==='invoice'
  const [selection,select]=useState<LocalSelection>()
  const step=selection?.step
  const options=topic?localQuestions(topic,t):[]
  const [copyStatus,status]=useState<'pending'|'failed'|Props['language']>()
  const launcher=useRef<HTMLButtonElement>(null)
  const heading=useRef<HTMLHeadingElement>(null)
  const handoff=useRef<HTMLHeadingElement>(null)
  const scroll=useRef<HTMLDivElement>(null)
  const lastFocus=useRef(0),focus=useRef(false),mounted=useRef(true)
  const authorization=useMemo(()=>({active:canRecord}),[canRecord])
  useLayoutEffect(()=>{
    authorization.active=canRecord
    if(!canRecord)select(current=>current?.claim?{...current,claim:undefined,response:undefined,feedbackId:undefined}:current)
    return ()=>{authorization.active=false}
  },[authorization,canRecord])
  useEffect(()=>{
    const update=()=>resize(viewport())
    window.addEventListener('resize',update)
    return ()=>window.removeEventListener('resize',update)
  },[])
  useLayoutEffect(()=>{
    mounted.current=true
    return ()=>{mounted.current=false}
  },[])
  useLayoutEffect(()=>{
    if(scroll.current)scroll.current.scrollTop=0
    if(focus.current||lastFocus.current!==focusRequest){
      focus.current=false
      lastFocus.current=focusRequest
      const target=open?heading:launcher
      target.current?.focus({preventScroll:true})
    }
  },[open,topic,step,focusRequest])
  function toggle(value:boolean){
    focus.current=true
    setOpen(value)
  }
  function back(){
    focus.current=true
    status(undefined)
    if(selection)select(undefined)
    else choose(null)
  }
  const record:Send|undefined=canRecord?cmd=>{if(authorization.active&&mounted.current)send(cmd)}:undefined
  const {answer,card:summary,ask,read,feedback}=localSelection(options,selection,next=>{
    if(!mounted.current)return
    if(next.step!==step){
      focus.current=true
      status(undefined)
    }
    select(next)
  },record,ack)
  const claim=selection?.claim
  useEffect(()=>{
    if(claim&&feedback?.status==='waiting')return waitForFeedback(claim,select)
  },[claim,feedback?.status])
  const card=summary??(topic&&(picked===undefined||invoice)?localDraft(topic,topic===recent,t):undefined)
  const stuck=feedback?.response==='stuck'
  useLayoutEffect(()=>{if(stuck)handoff.current?.focus()},[stuck])
  const position=placement({...size,left:false,large,folded:!open})
  const style={right:position.gap,bottom:position.gap,width:open?position.width:undefined,
    maxWidth:position.width,maxHeight:position.height}
  const title=t('本机求助','Local help')
  const pending=copyStatus==='pending'
  const copied=copyStatus===language
  const backLabel=selection?t('换个问题','Another question'):t('换个业务','Choose another topic')
  const hint=topic&&picked===undefined?(recent?t('刚才进入了「'+labels[topic]+'」','You just opened '+labels[topic]):
    t('你可能想问「'+labels[topic]+'」','You might have a question about '+labels[topic].toLowerCase())):undefined
  const privacy=invoice?t('不读取表单或账号。填写和提交由你在原站操作。','No form or account details are read. You fill in and submit on the site.'):
    t('仅在本机提供提示，不读取表单或账号。','On-device tips only. No form or account details are read.')
  const memory=canRecord?t('本站记忆只记录你主动选择的求助类别、是否复制摘要和自愿反馈。','Site memory keeps your chosen help category, whether you copied a summary and any optional feedback.'):
    t('本站记忆不记录本次求助。','This request is not saved to site memory.')
  const menu=!answer&&<div className="questions">{topic?options.map(o=>
    <button type="button" key={o.issue} disabled={pending} onClick={()=>ask(o)}>
      <span>{o.question}</span><ChevronRight/>
    </button>):topics.map(key=>
    <button type="button" key={key} onClick={()=>{focus.current=true;choose(key)}}>
      <span>{labels[key]}</span><ChevronRight/>
    </button>)}</div>
  return <div className={'relay'+(large?' large':'')+(open?' open':' folded')} style={style} lang={english?'en':'zh-CN'} dir="ltr">
    {!open?<div className="launcher">
      <button ref={launcher} type="button" aria-label={t('打开 Relay 本机求助','Open Relay local help')} aria-expanded={false}
        onClick={()=>toggle(true)}><Brand/><span>{title}</span></button>
    </div>:<section className="panel" role="region" aria-label={title} onKeyDown={e=>{
      if(e.key==='Escape'){e.preventDefault();toggle(false)}
    }}>
      <header>
        {topic?<IconButton disabled={pending} label={t('返回','Back')} action={back}><ArrowLeft/></IconButton>:<Brand/>}
        <strong>{title}</strong>
        <div className="tools">
          <IconButton label={english?'切换到中文':'Switch to English'} action={()=>send({kind:'configure',settings:{language:english?'zh':'en'}})}><Languages/></IconButton>
          <IconButton label={large?t('恢复默认字号','Default text size'):t('大字显示','Large text')} pressed={large}
            action={()=>send({kind:'configure',settings:{large:!large}})}><span className="aa">Aa</span></IconButton>
          <IconButton label={t('收起助手','Minimize')} action={()=>toggle(false)}><Minus/></IconButton>
        </div>
      </header>
      <div className="scroll" ref={scroll}><div className="stack content">
        <div className="eyebrow"><ShieldCheck/><span>{privacy} {memory}</span></div>
        {invoice&&answer&&<InvoiceGuide {...{options,answer,t,heading,pending,read,back}}/>}
        {invoice&&!answer&&<>
          <div>
            {hint&&<small>{hint}</small>}
            <h2 ref={heading} tabIndex={-1}>{t('开票时，哪一步需要帮忙？','Which invoice step do you need help with?')}</h2>
            <small>{t('直接选一步，不用提供订单号或税号。','Pick a step. No order number or tax ID needed.')}</small>
          </div>
          {menu}
        </>}
        {!invoice&&<>
          <h2 ref={heading} tabIndex={-1}>{answer?.question??hint??(topic?
            t(labels[topic]+'有什么问题？','Questions about '+labels[topic].toLowerCase()):
            t('你想咨询哪一项？','What do you need help with?'))}</h2>
          {answer&&<><p>1. {answer.first}</p><p>2. {answer.second}</p></>}
        </>}
        <LocalFeedback {...{feedback,t}}/>
        {card&&<section className={stuck?'box handoff step':'box handoff'}>
            <h3 ref={handoff} tabIndex={-1}>{answer?t('交给客服的摘要','Summary for support'):t('给客服的问题草稿','Draft for support')}</h3>
            {invoice&&selection&&selection.issue!==step&&!feedback&&<small>{t('摘要对应你选的问题。要改内容，请点「换个问题」。','This summary follows your chosen question. Use “All invoice steps” to change it.')}</small>}
            <pre>{card.summary}</pre>
            <small>{t('仅复制到剪贴板。核对后请自行发给客服。','Copy only. Review and share it yourself.')}</small>
            <button type="button" className={invoice&&!stuck?'button':'button primary'} disabled={pending} aria-live="polite" onClick={async()=>{
              status('pending')
              const ok=await card.copy()
              if(mounted.current)status(ok?language:'failed')
            }}>{copied?<Check/>:<Copy/>}{copied?t('已复制','Copied'):answer?t('复制求助摘要','Copy summary'):t('复制客服问题','Copy question')}</button>
            {copyStatus==='failed'&&<small role="alert">{t('未能复制，请手动选择上面的文字。','Copy failed. Select the text above to copy it manually.')}</small>}
          </section>}
        {!invoice&&menu}
        {topic&&!(invoice&&answer)&&<button className="link" type="button" disabled={pending} onClick={back}><ArrowLeft/>
          {backLabel}</button>}
      </div></div>
    </section>}
  </div>
}
