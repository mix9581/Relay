import {regionHeading,type WorkflowGroup,type WorkflowView} from '../shared/workflow.js'
import {hasPersonalData,visible} from './dom-guard.js'
import {harmful,hasSecret,privateHeading,privateRoute,sensitiveField} from './policy.js'

type Axis='region'|'family'|'period'|'spec'
type Option={label:string;selected:boolean;element:HTMLLabelElement}
type Choices={axis:Axis;label:string;options:Option[]}
const text=(s:string)=>s.trim().replace(/\s+/gu,' ')
const key=(s:string)=>s.replace(/（/g,'(').replace(/）/g,')').replace(/\s+/gu,'')
const restricted='[inert],[hidden],[aria-hidden=true],[aria-disabled=true],[contenteditable],[data-relay-ui],#relay-desktop-host,[data-user],[data-account],[data-profile],a,[role=link],[onclick],[formaction],script,style,template,textarea,select'
const blocked=restricted+',button,[role=button]'
const action=/下单|立即购买|加入|购物|清单|支付|结算|开通|提交|领取|续费|协议|订购|联系|咨询|订单|账户|客户|账号|余额|验证码|加载中|计算中|估算中|更新中|失败|错误|优惠券|折扣|原价|访问受限|忽略|指令|\b(?:checkout|purchase|order|error|pending|loading|buy|submit)\b/i
function safe(s:string){
 return !!s&&s.length<=180&&!action.test(s)&&!hasSecret(s)&&!privateHeading(s)&&!sensitiveField(s)&&!harmful(s)&&
  !/[\p{Cf}\p{No}@<>{}=\\]|https?:|www\.|\d{8}/iu.test(s)
}
const model=/^([a-z][a-z\d]*(?:[._-][a-z\d]+){1,9})\(([1-9]\d{0,3})核((?:[1-9]\d{0,4}|0)(?:\.\d{1,2})?)(GiB|GB)\)$/i
export function matchSpec(name:string,cpu:string,memory:string){
 const spec=model.exec(key(name))
 if(!spec||!safe(name)||name.length>88||Number(spec[3])<=0)return false
 return key(cpu)===spec[2]+'核'&&key(memory)===spec[3]+spec[4]
}

const period=/^[1-9]\d?\s*(?:个月|月|年|months?|years?)$/i
const durationTitle=/^(?:购买时长|购买周期|使用时长|合约时长|purchaseduration|purchaseperiod|usageduration|contractduration)$/i
export function durationHeading(names:string[]){
 const labels=names.map(name=>text(name).replace(/^\*\s*|\s*[:：*]$/g,''))
 if(!labels.length||labels.some(label=>!durationTitle.test(key(label))))return ''
 const unique=new Set(labels.map(label=>key(label).toLowerCase()))
 return unique.size===1?labels[0]:''
}
export function estimateAxis(heading:string,options:string[]):Axis|undefined{
 if(!options.length||options.length>64||options.some(s=>!safe(s)||s.length>40||!/^[-\p{L}\d .()（）·+_/]+$/u.test(s)))return
 const title=key(heading).replace(/[:：]$/,'')
 if(options.some(s=>period.test(s))){
  if(options.length>=2&&options.every(s=>period.test(s))&&durationHeading([heading]))return 'period'
  return
 }
 if(regionHeading(title))return 'region'
 if(/^(?:实例类型|实例系列|规格族|实例规格族|产品系列|instancefamily|instancetype)$/i.test(title))return 'family'
}

const priceTitle=/^(?:预估费用|预计费用|费用预估|预估价格|估算费用|estimated cost)$/i
export function estimateRecalculating(price:string){
 if(!price||price.length>64||/[\u2028\u2029]|\r(?!\n)/u.test(price))return false
 const lines=price.split(/\r?\n/).map(s=>s.trim())
 return lines.length===2&&priceTitle.test(lines[0])&&
  /^(?:(?:重新)?(?:计算|估算|预估)中|正在(?:重新)?(?:计算|估算|预估)(?:费用)?|(?:re)?calculating|estimating)(?:…|\.\.\.)?$/i.test(lines[1])
}
const selectedTitle=/^(?:已选配置|所选配置|当前配置|selected configuration)[:：]?$/i
const currency=/^(?:[¥￥$€£]|CNY|USD|EUR)\s*(?:0|[1-9]\d{0,6}|[1-9]\d{0,2}(?:,\d{3}){1,2})(?:\.\d{1,6})?$/i
const compact=(s:string)=>key(s.normalize('NFKC')).toLowerCase()
const months=(s:string)=>parseInt(s,10)*(/(?:年|years?)$/i.test(s)?12:1)
function agreesWithChoices(detail:string,groups:WorkflowGroup[]){
 const full=compact(detail)
 const words=detail.normalize('NFKC').toLowerCase().split(/[\s,、:]+/)
 for(const group of groups){
  if(group.axis!=='region'&&group.axis!=='family')continue
  const choice=group.options.find(o=>o.selected)
  if(!choice)return false
  const selected=compact(choice.label)
  const field=group.axis==='region'?/(?:地域|地区|区域|region):/g:
   /(?:实例类型|实例系列|规格族|产品系列|instancefamily|instancetype):/g
  for(const match of full.matchAll(field)){
   if(!full.startsWith(selected,match.index+match[0].length))return false
  }
  // Resolve overlapping names longest first. An instance-family adjective
  // can also qualify a disk, so only compare it as a field or a full value.
  let rest=full
  const labels=group.options.map(o=>compact(o.label)).sort((a,b)=>b.length-a.length)
  for(const label of labels){
   if(label===selected)rest=rest.replaceAll(label,' ')
   else if(rest.includes(label)){
    // Short codes such as B must not match the unit GiB.
    if(words.includes(label)||rest.split(/[,、:]/).includes(label))return false
    if(!/^[a-z\d]$/.test(label)&&(group.axis==='region'||rest.endsWith(label)))return false
   }
  }
 }
 const duration=groups.find(g=>g.axis==='period')
 if(duration){
  const value=duration.options.find(o=>o.selected)?.label
  if(!value||!period.test(value))return false
  const region=groups.find(g=>g.axis==='region')?.options.find(o=>o.selected)?.label
  const rest=region&&/\D\d+$/.test(region)?full.replaceAll(compact(region),' '):full
  for(const [shown] of rest.matchAll(/\d+(?:个月|月|年|months?|years?)/g)){
   if(months(shown)!==months(value))return false
  }
  if(/(?:时长|周期|duration|period):(?!(?:\d+)(?:个月|月|年|months?|years?))/.test(rest))return false
 }
 return true
}
export function estimateProof(selection:string,summary:string,price:string,groups:WorkflowGroup[]=[]):string[]|undefined{
 const cost=price.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
 const lines=summary.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
 // A literal duration heading can contain a purchase verb. Exempt only the
 // heading immediately before a duration, keeping action text blocked.
 const checked=summary.replace(/(?:(?<!立即)购买(?:时长|周期)|\bpurchase\s+(?:duration|period))(?=\s*[:：]?\s*[1-9]\d?\s*(?:个月|月|年|months?|years?))/gi,'时长')
 if(cost.length!==2||!priceTitle.test(cost[0])||!currency.test(cost[1])||
    !lines.length||lines.length>12||summary.length>180||!safe(checked)||!safe(selection)||!model.test(key(selection)))return
 const label=/^(?:已选配置|所选配置|当前配置|selected configuration)[:：]?/i.exec(lines[0])?.[0]
 if(!label)return
 const source=lines.join(' ').slice(label.length)
 const detail=key(source)
 const spec=key(selection)
 if(!detail.startsWith(spec)||detail.match(/\d+核/gi)?.length!==1)return
 // A compact summary may end immediately after the instance count.
 const tail=detail.slice(spec.length)
 if(!/^[1-9]\d{0,3}台/.test(tail)||
    !/^[1-9]\d{0,3}台$/.test(tail)&&!/[1-9]\d*(?:\.\d+)?(?:GiB|GB|MiB|TB|Mbps|Gbps)/i.test(tail)||
    !/^[-\p{L}\d.()+_/、,，:：%×*]+$/u.test(tail)||tail.includes('..')||tail.includes('//')||
    !agreesWithChoices(source.slice(source.search(/[)）]/)+1),groups))return
 return [...lines,...cost]
}

// Some radio groups render their caption as a non-submitting button. The
// enclosing label stays the sole target. No sibling action is exposed.
export function radioCaption(label:HTMLLabelElement,input:HTMLInputElement,button:HTMLButtonElement){
 if(label.childElementCount!==2||label.firstElementChild!==input||input.nextElementSibling!==button||
   button.getAttribute('type')?.toLowerCase()!=='button'||button.matches(restricted+
    ',:disabled,[form],[formmethod],[formenctype],[formtarget],[formnovalidate],[popovertarget],[commandfor],[onpointerdown],[onmousedown],[onkeydown]'))return false
 const caption=text(button.innerText)
 return caption===text(label.innerText)&&safe(caption)&&caption.length<=40&&
  ['aria-label','title'].every(name=>!button.hasAttribute(name)||text(button.getAttribute(name)!)===caption)
}
function radio(label:HTMLLabelElement){
 if(!visible(label)||label.closest(blocked))return
 const controls=label.querySelectorAll<HTMLInputElement>('input[type=radio]')
 const input=controls[0]
 if(controls.length!==1||label.control!==input||input.matches(':disabled,[aria-disabled=true]')||
   input.form?.matches('[onsubmit],[onchange],[onclick]')||input.closest('[onchange],[onclick]'))return
 const nested=label.querySelectorAll(blocked+',input:not([type=radio])')
 if(nested.length){
  const button=nested[0]
  if(nested.length!==1||!(button instanceof HTMLButtonElement)||!label.closest('[role=radiogroup]')||
    !visible(button)||!radioCaption(label,input,button))return
 }
 return input
}
function marker(node:HTMLElement,pattern:RegExp){
 if(node.closest(blocked)||node.childNodes.length>6)return false
 return Array.from(node.childNodes).some(n=>n instanceof Text&&pattern.test(text(n.data)))&&visible(node)
}
function heading(group:HTMLElement){
 const name=group.getAttribute('aria-label')
 if(name&&name.length<=20)return text(name)
 const shell=group.parentElement?.parentElement
 if(!shell||shell===document.body||shell.querySelector('textarea,select,input:not([type=radio])'))return ''
 return text(shell.innerText.split('\n',1)[0])
}
function staticTitle(node:HTMLElement){
 if(!visible(node)||node.closest(blocked)||node.querySelector(blocked+',input,[role=radiogroup],[role=slider]')||
    node.childElementCount>6)return ''
 return text(node.innerText)
}
// Month/year controls also occur in backup retention and renewal sections.
// Do not borrow another field's heading, cross a second group, or skip a
// nearer conflicting caption to get to a more convenient title.
function periodHeading(group:HTMLElement){
 const names:string[]=[]
 const aria=group.getAttribute('aria-label')
 if(aria!==null)names.push(aria)
 const ref=group.getAttribute('aria-labelledby')
 if(ref!==null){
  if(!ref||/\s/.test(ref)||document.querySelectorAll('#'+CSS.escape(ref)).length!==1)return ''
  const label=document.getElementById(ref)
  if(!label||label.contains(group))return ''
  names.push(staticTitle(label))
 }
 const legend=group.querySelector<HTMLElement>(':scope > legend,:scope > [role=heading]')
 if(legend)names.push(staticTitle(legend))
 let branch=group
 for(let depth=0;depth<6;depth++){
  const scope=branch.parentElement
  if(!scope||scope===document.body||scope.matches('main,form,[role=main],[role=dialog]')||
     scope.querySelectorAll('[role=radiogroup]').length!==1)break
  const before:HTMLElement[]=[]
  for(const child of scope.childNodes){
   if(child===branch)break
   if(child instanceof Text&&child.data.trim())return ''
   if(child instanceof HTMLElement&&visible(child))before.push(child)
  }
  if(before.length){
   if(before.length!==1)return ''
   names.push(staticTitle(before[0]))
   break
  }
  if(Array.from(scope.childNodes).some(n=>n instanceof Text&&n.data.trim()))return ''
  branch=scope
 }
 return durationHeading(names)
}

function choices(group:HTMLElement):Choices|undefined{
 if(!visible(group)||group.closest(blocked)||group.querySelector('[role=radiogroup]'))return
 const options:Option[]=[]
 for(const label of group.querySelectorAll('label')){
  const input=radio(label)
  if(!input)continue
  options.push({label:text(label.innerText),element:label,selected:input.checked})
 }
 const title=options.some(o=>period.test(o.label))?periodHeading(group):heading(group)
 const axis=estimateAxis(title,options.map(o=>o.label))
 if(!axis||options.filter(o=>o.selected).length!==1)return
 return {axis,label:title.replace(/[:：]$/,''),options}
}

function specColumns(){
 const found:HTMLElement[]=[]
 for(const col of document.querySelectorAll<HTMLElement>('th,[role=columnheader]')){
  if(!visible(col)||!/^(?:实例规格|规格型号|规格名称|实例型号|instancespecification)$/i.test(key(col.innerText)))continue
  const cpu=col.nextElementSibling,memory=cpu?.nextElementSibling
  if(!cpu||!memory||!visible(cpu)||!visible(memory)||
     !/^(?:vCPU|CPU)(?:\(核\))?$/i.test(key(cpu.innerText))||
     !/^(?:内存|memory)(?:\(Gi?B\))?$/i.test(key(memory.innerText)))continue
  found.push(col)
 }
 return found.length===1?found[0]:undefined
}
function specChoices(header:HTMLElement):Choices|undefined{
 // In a virtual table the body and header can live in different containers.
 // Only expose rendered radio rows under their nearest shared ancestor.
 for(let root=header.parentElement,depth=0;root&&root!==document.body&&depth<12;root=root.parentElement,depth++){
  const options:Option[]=[]
  for(const label of root.querySelectorAll('label')){
   if(label.closest('[role=radiogroup]'))continue
   const cell=label.parentElement
   if(!cell||cell.previousElementSibling||!cell.matches('div,td,[role=cell],[role=gridcell]'))continue
   const name=cell.nextElementSibling,cpu=name?.nextElementSibling,memory=cpu?.nextElementSibling
   if(!name||!cpu||!memory||!visible(name)||!visible(cpu)||!visible(memory))continue
   const input=radio(label)
   if(!input||cell.querySelectorAll('input').length!==1||[name,cpu,memory].some(el=>el.querySelector(blocked+',input')))continue
   const value=text(name.innerText)
   if(!matchSpec(value,cpu.innerText,memory.innerText))continue
   options.push({label:value,element:label,selected:input.checked})
  }
  if(options.length)return {axis:'spec',label:text(header.innerText),options}
 }
}

function quoteFor(fee:HTMLElement,selected:string,groups:WorkflowGroup[]):{proof:string[]}|{pending:true;recalculating:true}|undefined{
 const box=fee.parentElement
 if(!box||!visible(box)||box.querySelector(blocked+',input,del,s,strike'))return
 const price=box.innerText
 if(!price||price.length>64||Array.from(box.querySelectorAll('*')).some(e=>getComputedStyle(e).textDecorationLine.includes('line-through')))return
 if(box!==document.body&&estimateRecalculating(price))return {pending:true,recalculating:true}
 if(box.closest('[aria-busy=true]')||box.querySelector('[aria-busy=true]'))return
 // Read only the sibling branch with the selected configuration, never the
 // shared container that also holds the order and checkout controls.
 for(let branch:HTMLElement|null=box,depth=0;branch?.parentElement&&branch.parentElement!==document.body&&depth<7;branch=branch.parentElement,depth++){
  const summary:string[]=[]
  for(const sibling of branch.parentElement.children){
   if(sibling===branch)break
   if(!visible(sibling)||sibling.matches(blocked)||sibling.querySelector(blocked+',input,[aria-busy=true]'))continue
   if(!summary.length&&!marker(sibling,selectedTitle)&&!Array.from(sibling.querySelectorAll<HTMLElement>('div,span,b,strong,h2,h3,h4')).some(n=>marker(n,selectedTitle)))continue
   summary.push(sibling.innerText)
  }
  if(summary.length){
   const proof=estimateProof(selected,summary.join('\n'),price,groups)
   return proof?{proof}:undefined
  }
 }
}

export function estimateView():WorkflowView|undefined{
 try{
  if(privateRoute(location.href)||hasPersonalData()||document.querySelector('input[type=password],input[autocomplete=one-time-code]'))return
  const header=specColumns()
  if(!header||header.closest('[aria-busy=true]'))return
  const fees=Array.from(document.querySelectorAll<HTMLElement>('span,b,strong')).filter(el=>marker(el,priceTitle))
  if(fees.length!==1)return
  const rows=specChoices(header)
  if(!rows)return
  const all=Array.from(document.querySelectorAll<HTMLElement>('[role=radiogroup]'),choices).filter((v):v is Choices=>!!v)
  if(!all.some(g=>g.axis==='region'||g.axis==='family'))return
  all.push(rows)
  const groups:WorkflowGroup[]=[],targets:WorkflowView['targets']=new Map()
  for(const axis of ['region','family','spec','period'] as const){
   const matches=all.filter(g=>g.axis===axis)
   if(matches.length>1)return
   if(!matches.length)continue
   const {label,options}=matches[0]
   if(options.length>100||new Set(options.map(o=>key(o.label).toLowerCase())).size!==options.length||
      options.filter(o=>o.selected).length>1)return
   groups.push({axis,label,options:options.map(option=>{
    const ref='wk-est-'+(targets.size+1)
    targets.set(ref,{group:label,option:option.label,element:option.element,selected:option.selected})
    return {label:option.label,ref,selected:option.selected}
   })})
  }
  const selection=rows.options.find(o=>o.selected)
  const quote=selection&&quoteFor(fees[0],selection.label,groups)
  return {targets,snapshot:{kind:'estimate',title:'配置费用估算',groups,...(quote??{pending:true as const})}}
 }catch{return}
}
