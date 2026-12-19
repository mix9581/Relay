// The caller selects the verified Unicom route and frame. Only a period or
// a fixed local status may leave this document.
export type ReadAction='bill'|'download'|'voice'|'data'|'sms'|'plan'|'subscribed'|'extras'|'features'|'packages'
type Result={ok:boolean;message:string}
type Step=Result|{switchTo:HTMLElement}|{open:HTMLElement}|undefined
const ok=(message:string):Result=>({ok:true,message})
const stop=(message:string):Result=>({ok:false,message})
const hidden='[hidden],[inert],[aria-hidden=true],dialog:not([open]),[data-relay-ui],#relay-desktop-host,input,textarea,select,option,[contenteditable],[role=textbox],script,style,template,noscript'
const forbidden='form,[form],label,a,button,summary,[href],[download],[formaction],[role=link],[disabled],[aria-disabled=true],[aria-busy=true],[onclick],[onmousedown],[onpointerdown],[data-action],dialog,[role=dialog],[aria-modal=true]'
const unsafe=forbidden+',[role=button]'
const fields='input,textarea,select,[contenteditable],[role=textbox]'
const usage={voice:'语音',data:'流量',sms:'短信'}
const categories={packages:'套餐产品',extras:'增值业务',features:'功能产品'}

function shown(el:HTMLElement){
 return el.isConnected&&!el.closest(hidden)&&el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
}
function unique<T>(items:T[]){return items.length===1?items[0]:undefined}
function matches(root:ParentNode,selector:string,name:string){
 return [...root.querySelectorAll<HTMLElement>(selector)].filter(el=>shown(el)&&!el.querySelector(fields)&&el.innerText.trim()===name)
}

// Ask the DOM for fixed labels. Do not collect body text or read account rows.
function label(doc:Document,name:string){
 const nodes=doc.evaluate(`.//*[text()[contains(., "${name}")]]`,doc.body,null,7,null)
 for(let i=0;i<nodes.snapshotLength;i++){
  const el=nodes.snapshotItem(i) as HTMLElement
  if(shown(el))return el
 }
}
function near(doc:Document,name:string,test:RegExp){
 const el=label(doc,name)
 if(!el)return false
 // The value and unit may be siblings of the caption. Keep the check local.
 for(const node of [el,el.parentElement,el.parentElement?.parentElement]){
  if(!node||node===doc.body||node.childElementCount>10||node.querySelector(fields))break
  const text=node.innerText.replace(/\s+/g,'')
  if(text.length>150)break
  if(test.test(text))return true
 }
 return false
}

function months(doc:Document){
 const rows:{period:string;selected:boolean;target:HTMLElement}[]=[]
 for(const box of doc.querySelectorAll<HTMLElement>('.item-box')){
  if(!shown(box)||box.querySelector(fields))continue
  const target=unique([...box.querySelectorAll<HTMLElement>('.item-monthed')].filter(shown))
  const month=target&&/^(0?[1-9]|1[0-2])\s*月$/.exec(target.innerText.trim())?.[1]
  const year=target&&unique(box.innerText.replace(target.innerText.trim(),'').match(/(?<!\d)20\d{2}(?!\d)/g)??[])
  if(target&&year&&month)rows.push({period:year+'-'+month.padStart(2,'0'),selected:box.classList.contains('choice-item-box'),target})
 }
 return rows
}
export function billPeriods(doc:Document):string[]{
 return [...new Set(months(doc).map(row=>row.period))]
}
export function chosenPeriod(doc:Document):string|undefined{
 return unique(months(doc).filter(row=>row.selected))?.period
}

const pendingBill=new WeakMap<Document,{period:string;revision:string}>()
export function needsFreshStatement(doc:Document){
 const pending=pendingBill.get(doc)
 return !!pending&&pending.period===chosenPeriod(doc)&&pending.revision===billRevision(doc)
}
function billRevision(doc:Document){
 const clock=unique([...doc.querySelectorAll<HTMLElement>('.amount-top .amount-time')].filter(shown))
 const stamp=clock?.innerText.trim().match(/^查询时间[：:]\s*(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)$/)?.[1]
 if(!stamp)return
 // The clock belongs to the result, not to the month chooser. When two
 // requests land in one second the current and settled headings differ.
 if(label(doc,'本月已消费'))return stamp+'-current'
 if(label(doc,'实际应付'))return stamp+'-settled'
}
function monthControl(el:HTMLElement){
 const slide=el.closest<HTMLElement>('.swiper-slide')
 if(!slide)return
 const index=slide.getAttribute('attrindex')
 const link=unique([...slide.querySelectorAll<HTMLElement>(':scope > a')].filter(shown))
 if(!link||!index||!/^\d{1,2}$/.test(index)||link.getAttribute('attrindex')!==index||
  link.getAttribute('href')!=='javascript:;'||link.childNodes.length||link.parentElement!==slide||
  el.parentElement?.parentElement!==slide||slide.closest(unsafe)||
  [...link.attributes].some(a=>!/^data-v-[a-f0-9]+$/.test(a.name)&&!['href','attrindex','style','class'].includes(a.name)))return
 return link
}
function bill(doc:Document,period:string|undefined,download:boolean):Step{
 const rows=months(doc),active=unique(rows.filter(row=>row.selected))
 const target=period===undefined?active:unique(rows.filter(row=>row.period===period))
 if(!active||!target)return
 const picker=label(doc,'请选择下载方式')
 if(picker){
  if(!download||target!==active)return stop('请先在联通页面关闭下载方式窗口，再查询账单。')
  if(label(doc,'保存至本地')&&label(doc,'发送邮箱'))return ok('已打开账单下载方式，请自行选择。未保存文件或发送邮件。')
  return
 }
 if(target!==active)return {switchTo:target.target}
 const current=label(doc,'本月已消费')
 if(current&&download)return stop('本月账单尚未出账，暂不能下载。请选择已出账的月份。')
 const ready=near(doc,current?'本月已消费':'实际应付',/(?:本月已消费|实际应付)(?:[：:¥￥]|[（(]元[）)])*[-+]?\d/)||
  (label(doc,'费用项')&&['实际消费','当月应付'].some(name=>near(doc,name,/(?:实际消费|当月应付)(?:[：:¥￥]|[（(]元[）)])*[-+]?\d/)))
 if(!ready)return
 if(!download)return ok(current?'已核对本月消费，金额请在联通页面查看。':'已核对所选月份的账单，金额请在联通页面查看。')
 const open=unique(matches(doc,'div.printCount','下载账单'))
 if(open&&label(doc,'实际应付'))return {open}
}

function balance(doc:Document,action:keyof typeof usage):Step{
 const name=usage[action]
 const target=unique(matches(doc,'.van-tab span.van-tab__text',name))
 const tab=target?.closest('.van-tab')
 if(!target||!tab)return
 const selected=tab.getAttribute('aria-selected')
 // On the live Vant tabs the inactive siblings omit aria-selected.
 if(selected==='false'||(selected===null&&tab.getAttribute('role')==='tab'&&
    tab.parentElement?.querySelectorAll(':scope > .van-tab[aria-selected=true]').length===1))return {switchTo:target}
 if(tab.getAttribute('aria-selected')!=='true')return
 const ready=action==='voice'?near(doc,'剩余语音',/剩余语音(?:[：:]?\d+(?:\.\d+)?分钟|[（(]分钟[）)]\d+)/):
  action==='sms'?near(doc,'剩余短信',/剩余短信(?:[：:]?\d+条|[（(]条[）)]\d+)/):
  (label(doc,'通用流量')||label(doc,'剩余流量'))&&near(doc,'剩余',/剩余(?:通用)?(?:流量)?[：:]?\d+(?:\.\d+)?[KMGT]B?/i)
 if(ready)return ok('已核对'+name+'余量，具体数值请在联通页面查看。')
}

function subscriptions(doc:Document,action:keyof typeof categories|'subscribed'):Step{
 const selected=unique([...doc.querySelectorAll<HTMLElement>('li.tabActive')].filter(shown))
 const group=selected?.parentElement
 if(!group)return
 const tabs=Object.values(categories).map(name=>unique(matches(group,':scope > li',name)))
 if(!tabs.includes(selected)||tabs.some(tab=>!tab))return
 if(action!=='subscribed'){
  const target=tabs.find(tab=>tab?.innerText.trim()===categories[action])
  if(!target)return
  if(target!==selected)return {switchTo:target}
 }
 if(action!=='subscribed')return ok('已选中「'+categories[action]+'」，具体订购记录请在联通页面核对。')
 if(label(doc,'生效时间')&&label(doc,'更多套餐内容'))
  return ok('已打开已订业务，详情请在联通页面查看。')
}

function click(doc:Document,el:HTMLElement,signal:AbortSignal,kind:'tab'|'month'|'picker'){
 // The download-method link lives in an expandable bill heading. Allow
 // only its exact child, never the row, other buttons or a download link.
 const accordion=kind==='picker'&&el.closest('[role=button]')
 if(kind==='picker'&&(!accordion||!el.matches('.van-collapse-item__title[role=button] .currentUserphone > .titleRight > div.printCount')||
    !accordion.matches('.van-collapse-item__title[aria-expanded=true]')||accordion.parentElement?.closest('[role=button]')||
    el.innerText.trim()!=='下载账单'))return false
 if(signal.aborted||!shown(el)||el.closest(accordion?forbidden:unsafe)||el.querySelector(unsafe+','+hidden)||
   [...doc.querySelectorAll<HTMLElement>('dialog[open],[role=dialog],[aria-modal=true],[role=alertdialog]')].some(shown)||
   ['title','aria-label'].some(key=>el.hasAttribute(key)&&el.getAttribute(key)?.trim()!==el.innerText.trim()))return false
 const control=kind==='month'?monthControl(el):el
 if(!control)return false
 let submitted=false
 const prevent=(e:Event)=>{submitted=true;e.preventDefault();e.stopImmediatePropagation()}
 doc.addEventListener('submit',prevent,true)
 try{
  // A blank overlay and the month caption are siblings. Prevent the
  // overlay's default navigation and only notify its selection listener.
  if(control!==el){
   const win=doc.defaultView
   if(!win)return false
   // The swipe view reads the slide index from the tap target on release.
   // Only press the matched, inert month overlay. No screen coordinates
   // are used to resolve another element or to control the system pointer.
   const rect=control.getBoundingClientRect()
   const point={bubbles:true,cancelable:true,view:win,clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2}
   for(const type of ['pointerdown','mousedown','pointerup','mouseup']){
    if(signal.aborted||submitted||monthControl(el)!==control)return false
    const options={...point,buttons:type.endsWith('down')?1:0}
    control.dispatchEvent(type.startsWith('pointer')?
     new win.PointerEvent(type,{...options,pointerId:1,isPrimary:true,pointerType:'mouse'}):new win.MouseEvent(type,options))
   }
   if(el.closest('.choice-item-box'))return !submitted
   if(signal.aborted||submitted||monthControl(el)!==control)return false
   control.addEventListener('click',e=>e.preventDefault(),{capture:true,once:true})
  }
  control.click()
 }finally{doc.removeEventListener('submit',prevent,true)}
 return !submitted
}

export async function readService(action:ReadAction,period:string|undefined,signal:AbortSignal,doc:Document=document):Promise<Result>{
 const interrupted=stop('查询已停止，请在联通页面核对当前状态。')
 const timeout=stop('暂未核实所选内容，请等待联通页面加载完成后重试。')
 if(period!==undefined&&!/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(period))return stop('请选择页面中列出的账单月份。')
 const deadline=Date.now()+7900
 const billing=action==='bill'||action==='download'
 let previous:string|HTMLElement|undefined
 let switched=false,opened=false,stable=0
 try{
  const source=doc.URL
  while(Date.now()<deadline){
   if(signal.aborted||doc.URL!==source)return interrupted
   let step:Step
   const busy=!doc.body||label(doc,'加载中')||[...doc.querySelectorAll<HTMLElement>('[aria-busy=true],.van-loading')].some(shown)
   if(!busy){
    if(billing){
     period??=chosenPeriod(doc)
     // A highlight or an unrelated loading indicator is not a new bill.
     const revision=billRevision(doc)
     const pending=pendingBill.get(doc)
     if(pending&&revision&&revision!==pending.revision)pendingBill.delete(doc)
     const waiting=pending&&pending.period===chosenPeriod(doc)&&pending.revision===revision
     if((revision&&!waiting)||opened)step=bill(doc,period,action==='download')
    }
    else if(action==='plan'){
     if(label(doc,'生效时间')&&label(doc,'我的合约'))step=ok('已核对我的套餐和合约入口，详情请在联通页面查看。')
    }else if(action==='voice'||action==='data'||action==='sms')step=balance(doc,action)
    else if(action==='subscribed'||action==='extras'||action==='features'||action==='packages')step=subscriptions(doc,action)
    else return interrupted
   }
   const key=step&&('ok' in step?step.message:'open' in step?step.open:step.switchTo)
   stable=key&&key===previous?stable+1:1
   previous=key
   if(step&&'switchTo' in step){
    if(!switched&&!opened&&stable>=2){
     switched=true
     const revision=billing?billRevision(doc):undefined
     if(!click(doc,step.switchTo,signal,billing?'month':'tab'))return interrupted
     if(period&&revision)pendingBill.set(doc,{period,revision})
     continue
    }
   }else if(step&&stable>=(switched?4:2)){
    if('ok' in step)return step
    if(!opened){
     opened=true
     stable=0
     if(!click(doc,step.open,signal,'picker'))return interrupted
    }
   }
   await new Promise(resolve=>setTimeout(resolve,120))
  }
  if(opened)return stop('尚未核实下载方式窗口。请在联通页面查看，未重复点击下载。')
  if(billing&&period){
   if(!billPeriods(doc).includes(period))return stop('在联通当前账期列表中没有找到这个月份，请重新选月。')
   if(!switched&&chosenPeriod(doc)!==period)return stop('还没读到完整的查询时间和账单，暂未切月。')
   if(chosenPeriod(doc)!==period)return stop('原站还没有切到所选月份，请在账单页核对月份。')
   return stop('已选中月份，费用明细尚未核实。请在联通账单页核对。')
  }
  return timeout
 }catch{return interrupted}
}
