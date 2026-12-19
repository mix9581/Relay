import {differentAmount,validMeterQuote,verifyMeterRows,type MeterQuote,type MeterReceipt} from '../shared/metered.js'
import {publicMeterRoute} from './meter-route.js'
import {hasPersonalData,visible} from './dom-guard.js'
import {hasSecret,sensitiveField} from './policy.js'

const stopped='页面、配置或费用明细无法核对，本次试算已停止。'
const forbidden='form,[form],a,button,label,summary,[role=link],[role=button],[contenteditable],[formaction],[formmethod],[formtarget],[href],[onclick],[oninput],[onchange],[onblur],[onmousedown],[onpointerdown],[aria-disabled=true],[data-user],[data-account],[data-private],[data-profile]'
const privateFields='input[type=password],input[type=email],input[type=tel],input[autocomplete^="cc-"],input[autocomplete="username"],input[autocomplete="one-time-code"],input[autocomplete$="-password"]'
const numeric='input:is([type=text],:not([type]))[aria-label="number picker"]'
const dialogs='[role=dialog],dialog[open],[role=alertdialog]'
const rowNames=['地域','实例规格','系统盘','系统盘性能等级','数据盘','公网带宽','计划购买/使用时长','购买数量']
// Only fixed, local reasons can cross back to the panel. Do not propagate
// arbitrary strings produced by the document or a DOM exception.
class MeterStop extends Error {}
const fail=(reason=stopped):never=>{throw new MeterStop(reason)}
const changedSite='原站条件已改变，已停止。请确认最新配置后重新预览。'
const interruptedSite='已停止试算。请回到原网页，核对当前条件后重新预览。'
const blockedSite='费用明细入口被遮挡或尚未就绪，已停止。请查看原站后重新预览。'
const stalePrice='原站分项与价格未能及时核对，已停止。请查看原站费用明细。'

function one<T>(items:T[]):T{
 if(items.length!==1)fail()
 return items[0]
}
function shown(root:ParentNode,selector:string){
 return [...root.querySelectorAll(selector)].filter(visible)
}
function leaf(root:ParentNode,tag:string,name:string){
 return one([...root.querySelectorAll(tag)].filter((el):el is HTMLElement=>
  !el.childElementCount&&el.textContent?.trim()===name&&visible(el)&&el.innerText.trim()===name&&!el.closest(dialogs)))
}
function publicScreen(){
 if(window.top!==window||!document.body||document.visibilityState!=='visible'||
    !publicMeterRoute(location.href)||hasPersonalData()||hasSecret(document.title)||sensitiveField(document.title)||
    shown(document,privateFields).length)return false
 for(const field of document.querySelectorAll('input:not([type=hidden]),textarea,select,[role=textbox]')){
  if(visible(field)&&sensitiveField(['id','name','placeholder','autocomplete','aria-label'].map(k=>field.getAttribute(k)).join(' ')))return false
 }
 return !shown(document,'[data-user],[data-account],[data-profile],[data-private]').length&&
  !shown(document,'a,button,[role=menuitem]').some(el=>/^(?:退出登录|退出账号|我的账户|我的账号|注销登录|sign out|log out)$/i.test(el.innerText.trim()))
}
function row(label:HTMLElement){
 const container=label.parentElement?.parentElement
 if(!container||!visible(container)||container.closest(forbidden))return fail()
 return container
}
function combo(container:HTMLElement){
 const field=one([...container.querySelectorAll<HTMLInputElement>('input[role=combobox]')])
 const display=field.parentElement?.parentElement
 if(field.form||field.hasAttribute('form')||!display||!container.contains(display)||!visible(display)||
    field.getAttribute('aria-expanded')==='true')return fail()
 return display.innerText.trim()
}
function picker(container:HTMLElement,min:number,max?:number){
 const el=one([...container.querySelectorAll<HTMLInputElement>(numeric)])
 if(!visible(el)||el.form||el.closest(forbidden)||el.matches(':disabled,[readonly]')||
    el.min!==String(min)||!/^\d{1,16}$/.test(el.max)||!Number.isSafeInteger(Number(el.max))||
    max!==undefined&&el.max!==String(max)||!/^(?:0|[1-9]\d{0,6})$/.test(el.value)||
    Number(el.value)<min||Number(el.value)>Number(el.max))return fail()
 return el
}
function specification(container:HTMLElement){
 const tr=one([...container.querySelectorAll('tr')].filter(tr=>visible(tr)&&tr.querySelector('input[type=radio]:checked')))
 const cells=[...tr.cells].map(c=>c.innerText.trim())
 const cpu=/^([1-9]\d*) *vCPU$/.exec(cells[3]),memory=/^([1-9]\d*) *GiB$/.exec(cells[4])
 if(cells.length!==6||cells[0]||cells[5]!=='-'||!cpu||!memory||cells[1]!==cells[2].slice(0,cells[2].lastIndexOf('.')))return fail()
 return {model:cells[2],cpu:Number(cpu[1]),memory:Number(memory[1])}
}
function summary(){
 const title=leaf(document,'div','预估费用')
 const amount=title.parentElement,block=amount?.parentElement
 if(!amount||!block||block.closest(forbidden))return fail()
 const parts=amount.innerText.trim().split(/\r?\n/).map(s=>s.trim())
 if(parts.length!==2||parts[0]!=='预估费用')return fail()
 const detail=leaf(block,'div','费用明细')
 if(detail.closest(forbidden+', [disabled],[aria-busy=true],[data-action],[role=menuitem]')||
    ['aria-label','title'].some(k=>detail.hasAttribute(k)&&detail.getAttribute(k)?.trim()!=='费用明细'))return fail()
 return {detail,total:parts[1]}
}
function current(){
 one(shown(document,'[role=tab][aria-selected=true]').filter(t=>t.innerText.trim()==='价格计算器'))
 const labels=new Map<string,HTMLElement>()
 for(const el of document.querySelectorAll('span')){
  if(el.childElementCount)continue
  const name=el.textContent?.trim()??''
  if(!rowNames.includes(name)||!visible(el)||el.closest(dialogs))continue
  if(labels.has(name))return fail()
  labels.set(name,row(el))
 }
 if(labels.size!==rowNames.length||new Set(labels.values()).size!==rowNames.length)return fail()
 const [region,spec,disk,performance,data,network,time,count]=rowNames.map(name=>labels.get(name)!)
 if(!document.body.innerText.includes('按量付费')||!time.innerText.includes('小时')||
    /个月|月|周|年|天|分钟/.test(time.innerText)||!/您已选择\s*0\s*块盘/.test(data.innerText)||
    !network.innerText.includes('Mbps')||picker(network,0).value!=='0')return fail()
 const level=/^([A-Za-z]+\d+)(?:[（(]单盘 *IOPS *性能上限 *\d{1,7}(?:\.\d{1,3})?万?[）)])?$/.exec(combo(performance))
 if(!level)return fail()
 const input=picker(time,1),quantity=picker(count,1)
 if(!disk.innerText.includes('GiB'))return fail()
 const {total,detail}=summary()
 const diskInput=picker(disk,20)
 const quote={region:combo(region),...specification(spec),diskType:combo(disk),diskSize:Number(diskInput.value),
  level:level[1],quantity:Number(quantity.value),hours:Number(input.value),total}
 if(!validMeterQuote(quote))return fail()
 return {quote,input,diskInput,time,detail}
}

// Only identify a trusted change on a control of a recognized calculator.
// Never include that control's text or value in the activity stream.
export function meterField(node:Element):'hours'|'disk'|undefined{
 try{
  if(!node.matches(numeric)||!publicScreen()||shown(document,dialogs).length)return
  const view=current()
  if(node===view.input)return 'hours'
  if(node===view.diskInput)return 'disk'
 }catch{return}
}

export function readMeter():MeterQuote|undefined{
 try{
  if(publicScreen()&&!shown(document,dialogs).length)return current().quote
 }catch{return}
}

function receiptFor(quote:MeterQuote){
 const dialog=one(shown(document,dialogs))
 if(!dialog.matches('[role=dialog]')||dialog.innerText.trim().split(/\r?\n/)[0].trim()!=='费用明细'||
    dialog.querySelector('form,input,textarea,select,[contenteditable],[aria-busy=true]'))return
 const rows=[...dialog.querySelectorAll('tr')]
 if(rows.length!==3||rows.some(tr=>!visible(tr)||tr.cells.length!==6||
    [...tr.cells].some(c=>!visible(c)||c.colSpan!==1||c.rowSpan!==1||c.querySelector('a,button,del,s,[role=button]'))))return
 return verifyMeterRows(quote,rows.map(tr=>[...tr.cells].map(c=>c.innerText.trim())))
}
function sameConfig(a:MeterQuote,b:MeterQuote){
 return a.region===b.region&&a.model===b.model&&a.cpu===b.cpu&&a.memory===b.memory&&a.diskType===b.diskType&&
  a.diskSize===b.diskSize&&a.level===b.level&&a.quantity===b.quantity
}
function unobstructed(el:HTMLElement){
 const box=el.getBoundingClientRect()
 const top=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)
 return top===el&&getComputedStyle(el).pointerEvents!=='none'
}

type Cover=(hidden:boolean)=>void
function exposed(guard:()=>void,cover:Cover|undefined,action:()=>void){
 guard()
 try{
  cover?.(true)
  guard()
  if(shown(document,dialogs).length)fail()
  action()
 }finally{cover?.(false)}
 guard()
}

export async function checkMeter(original:MeterQuote,hours:number,live:()=>boolean,cover?:Cover):Promise<{quote:MeterQuote;receipt:MeterReceipt}>{
 const deadline=performance.now()+7700,href=location.href
 const control=new AbortController(),options={capture:true,signal:control.signal}
 let interrupted=false
 const guard=()=>{
  if(!live()||interrupted||location.href!==href)fail(interruptedSite)
  if(performance.now()>=deadline)fail(stalePrice)
  if(!publicScreen())fail()
 }
 const wait=async()=>{
  await new Promise(resolve=>window.setTimeout(resolve,Math.max(0,Math.min(180,deadline-performance.now()))))
  guard()
 }
 try{
  if(!validMeterQuote(original)||!Number.isSafeInteger(hours)||hours<1||hours>8760)fail()
  guard()
  if(shown(document,dialogs).length)fail()
  const start=current()
  if(!sameConfig(start.quote,original)||start.quote.hours!==original.hours||start.quote.total!==original.total)fail(changedSite)
  for(const name of ['pointerdown','keydown','wheel','input','change','pagehide','hashchange','visibilitychange']){
   window.addEventListener(name,e=>{if(e.isTrusted)interrupted=true},options)
  }
  window.addEventListener('submit',e=>{
   if(!interrupted){e.preventDefault();e.stopImmediatePropagation()}
   interrupted=true
  },options)
  const changed=hours!==original.hours
  if(changed){
   exposed(guard,cover,()=>{
    if(summary().detail!==start.detail||!unobstructed(start.detail))fail(blockedSite)
   })
   const edit=(effect:()=>void)=>{
    guard()
    if(shown(document,dialogs).length||picker(start.time,1)!==start.input||hours>Number(start.input.max)||
       row(leaf(document,'span','计划购买/使用时长'))!==start.time)fail()
    effect()
    guard()
   }
   const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set
   if(!setter)return fail()
   edit(()=>setter.call(start.input,String(hours)))
   edit(()=>start.input.dispatchEvent(new Event('input',{bubbles:true})))
   edit(()=>start.input.dispatchEvent(new Event('change',{bubbles:true})))
   edit(()=>start.input.dispatchEvent(new FocusEvent('blur',{bubbles:true})))
  }
  // Ignore incomplete rerenders and the old total while the site recalculates.
  let previous='',stable=0
  for(;;){
   await wait()
   if(shown(document,dialogs).length)fail()
   let view:ReturnType<typeof current>
   try{view=current()}catch{stable=0;continue}
   const {quote,detail}=view
   if(!sameConfig(quote,original)||quote.hours!==hours||!changed&&quote.total!==original.total)fail(changedSite)
   if(changed&&!differentAmount(original.total,quote.total)){stable=0;continue}
   stable=quote.total===previous?stable+1:1
   previous=quote.total
   if(stable<(changed?4:2))continue
   exposed(guard,cover,()=>{
    if(summary().detail!==detail||!unobstructed(detail))fail(blockedSite)
    detail.click()
   })
   let prior:MeterReceipt|undefined
   for(;;){
    await wait()
    const now=current().quote
    if(!sameConfig(now,quote)||now.hours!==hours||now.total!==quote.total)fail()
    if(!shown(document,dialogs).length){prior=undefined;continue}
    const receipt=receiptFor(quote)
    if(receipt&&prior&&receipt.compute===prior.compute&&receipt.storage===prior.storage){
     guard()
     return {quote,receipt}
    }
    prior=receipt
   }
  }
 }catch(e){if(e instanceof MeterStop)throw e;return fail()}finally{control.abort()}
}

// Only the two plain sibling labels of the same server product are eligible.
function hourlyPair(){
 const selected=shown(document,'[role=tab][aria-selected=true]').filter(t=>t.innerText.trim()==='价格计算器')
 if(!selected.length)return
 const tab=one(selected)
 const labels=[...document.querySelectorAll('div')].filter(el=>el.firstElementChild?.tagName==='I'&&
  /^云服务器[^（）]{0,24}（(?:包年包月|按量付费)）$/.test(el.textContent?.trim()??'')&&visible(el))
 if(labels.length<2)return
 const [monthly,hourly]=labels
 const group=monthly.parentElement
 if(labels.length!==2||!group||group!==hourly.parentElement||group.childElementCount!==2||
    group.closest(forbidden+', [aria-busy=true],[disabled],[data-action]'))return fail()
 const prefix=/^(云服务器(?: *[A-Za-z][A-Za-z0-9-]{0,15})?) *（包年包月）$/.exec(monthly.innerText.trim())?.[1]
 if(!prefix||hourly.innerText.trim().replace(/ +（/,'（')!==prefix+'（按量付费）')return fail()
 for(const el of labels){
  const icon=el.firstElementChild
  if(!icon||icon.tagName!=='I'||icon.childElementCount||icon.textContent?.trim()||
     el.innerText.trim()!==el.textContent?.trim()||
     icon.closest(forbidden+', [disabled],[aria-busy=true],[data-action]')||
     el.matches('[role],[aria-labelledby]')||
     ['aria-label','title'].some(key=>el.hasAttribute(key)&&el.getAttribute(key)?.trim()!==el.innerText.trim())||
     icon.matches('[role],[tabindex],[title],[aria-label]'))return fail()
 }
 return {monthly,hourly,tab}
}

export async function prepareHourly(live:()=>boolean,cover?:Cover):Promise<MeterQuote>{
 const base=location.origin+location.pathname
 const monthly=base+'#/commodity/vm',hourly=base+'#/commodity/ecs'
 const deadline=performance.now()+10800
 const control=new AbortController(),options={capture:true,signal:control.signal}
 let interrupted=false,clicked=false,arrived=location.href===hourly
 const guard=()=>{
  if(interrupted||!live())fail(interruptedSite)
  if(performance.now()>=deadline)fail(arrived?blockedSite:'尚未确认按量计费入口，已停止。请检查原站是否已加载。')
  if(!publicScreen()||shown(document,dialogs).length)fail()
  if(location.href===hourly&&(arrived||clicked))arrived=true
  else if(location.href!==monthly||arrived)fail()
 }
 try{
  if(!publicMeterRoute(location.href)||location.href!==monthly&&!arrived)fail()
  for(const name of ['pointerdown','keydown','wheel','input','change','click','pagehide','visibilitychange']){
   window.addEventListener(name,e=>{if(e.isTrusted)interrupted=true},options)
  }
  window.addEventListener('blur',()=>{interrupted=true},{signal:control.signal})
  window.addEventListener('hashchange',e=>{
   if(!clicked||e.oldURL!==monthly||e.newURL!==hourly)interrupted=true
  },options)
  window.addEventListener('submit',e=>{
   if(clicked&&!interrupted){e.preventDefault();e.stopImmediatePropagation()}
   interrupted=true
  },options)
  let prior:MeterQuote|undefined
  let readyDetail:HTMLElement|undefined
  let candidate:HTMLElement|undefined
  for(;;){
   if(!document.body&&document.readyState==='loading'){
    if(interrupted||!live()||performance.now()>=deadline||window.top!==window||
       document.visibilityState!=='visible'||location.href!==(arrived?hourly:monthly))fail()
    await new Promise(resolve=>window.setTimeout(resolve,100))
    continue
   }
   guard()
   if(arrived){
    // An initial price may appear behind a loading layer. Require two
    // matching, actionable reads before editing anything in the calculator.
    let view:ReturnType<typeof current>|undefined
    try{view=current()}catch{}
    const {quote,detail}=view??{}
    let ready=false
    if(detail)exposed(guard,cover,()=>{ready=unobstructed(detail)})
    if(ready&&detail===readyDetail&&quote&&prior&&sameConfig(quote,prior)&&quote.total===prior.total&&quote.hours===prior.hours){
     guard()
     return quote
    }
    readyDetail=ready?detail:undefined
    prior=ready?quote:undefined
   }else if(!clicked){
    const pair=hourlyPair()
    if(pair&&candidate===pair.hourly){
     exposed(guard,cover,()=>{
      const fresh=hourlyPair()
      const box=pair.tab.getBoundingClientRect()
      const hit=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)
      if(!fresh||fresh.hourly!==candidate||fresh.monthly!==pair.monthly||fresh.tab!==pair.tab||
         !hit||!pair.tab.contains(hit)||!unobstructed(pair.monthly)||!unobstructed(pair.hourly)||location.href!==monthly)fail()
      clicked=true
      pair.hourly.click()
     })
    }
    candidate=pair?.hourly
   }
   await new Promise(resolve=>window.setTimeout(resolve,Math.max(0,Math.min(180,deadline-performance.now()))))
  }
 }catch(e){if(e instanceof MeterStop)throw e;return fail()}finally{control.abort()}
}
