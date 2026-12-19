import {guardForValues} from '../shared/public-context.js'
import {clean,harmful,hasSecret,privateHeading,protectedName,sensitiveField} from './policy.js'
import {literalScope,readableInk} from './literal.js'

type Visible=(el:Element)=>el is HTMLElement
type Caption={owner:HTMLElement;name:string}
const otherField='input:not([type=hidden]),textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox]'
const dynamic='[onclick],[onmousedown],[tabindex],[aria-live],[data-user],[aria-hidden=true],[role],[contenteditable],a,button,output,svg,img,label'
const region='form,article,section,header,footer,main,nav,aside,fieldset,dialog,table,[role=group],[role=dialog],[role=region]'
const decoration=/(?:^|[-_\s])(?:value|data|choice|selected|option|result|error|validation|hint|example|placeholder|suggestion|status|profile|username|action)(?:$|[-_\s])/iu
const privateText=/个人|账户|账号|地址|用户|客户|联系人|收件|收货|生日|出生|性别|证件|昵称|单位名称|姓名|会员|订单|学号|工号|隐私|隐去|\b(?:birthday|birth|dob|contact|recipient|nickname|gender|customer|account|billing|email|profile|personal|order|postcode|postal|identity|private|password|passport|user)\b/iu
const generic=/^(?:请)?(?:填写|输入|选择|搜索|查找|检索)(?:或(?:选择|输入|搜索|查找))?(?:内容|关键字|关键词|选项)?[.…]*$|^(?:please )?(?:choose|enter|select|type|search|pick)(?: or (?:select|type|choose|enter))?(?: here| an option| a value)?[.…]*$/iu

// Recognize short field nouns. Ambiguous titles are still usable as visible
// page text, but must not replace a control name or bind its value.
const direction=/^(?:起点|终点|起始|结束|开始|出发|到达|目的|始发|发车|抵达|离开|往返|去程|返程|来源|目标|原始|起运|到货|发货|出境|入境)(?:站点?|地|地点|城市|位置|机场|港口?|日期|时间|语言|单位|币种|区域|国家|国家或地区)?$/u
const qualifier=/^(?:产品|商品|设备|服务|资源|文件|图书|书籍|课程|文献|材料|业务|项目|企业|软件|内容|作品|商家|店铺|学校|专业|交通|版本|规格|操作系统|搜索|查询|检索|所在|所属|计费|运输|寄送|参观|入住|退房|游览|使用|适用)/u
const noun=/^(?:名称|型号|款式|类型|类别|规格|分类|版本|地区|区域|位置|时间|日期|城市|国家|关键字|关键词|单位|数量|币种|重量|长度|价格|年级|学科|专业|品牌|语言|容量|时长|方式|书名|出版社|作者|操作系统|站点|站名)$/u
const english=/^(?:departure|arrival|start|end|return|source|target|origin|destination|product|item|book|course|service|device|software|check[ -]?(?:in|out))(?: (?:station|city|place|country|port|airport|time|date|type|model|unit|language|title|category|brand|version|currency))?$/iu
const single=/^(?:from|to|keywords?|title|author|publisher|category|model|version|language|quantity|brand|location|region|country|city|date|time|currency)$/iu
const fieldName=(name:string)=>direction.test(name)||noun.test(name)||noun.test(name.replace(qualifier,''))||english.test(name)||single.test(name)
const norm=(text:string)=>text.normalize('NFKC').trim().replace(/\s+/gu,' ')

function unlabelled(field:HTMLInputElement){
 const placeholder=norm(field.placeholder)
 return ['text','search'].includes(field.type)&&(!placeholder||generic.test(placeholder))&&
  !field.labels?.length&&!field.title&&!field.hasAttribute('aria-label')&&!field.hasAttribute('aria-labelledby')&&
  !field.closest('label,[role=listbox],[role=option],[role=dialog],[contenteditable]')&&
  !protectedName(field.name+' '+field.id+' '+field.autocomplete)&&!privateText.test(field.autocomplete)
}
function legible(node:Node,field:HTMLInputElement,visible:Visible){
 const host=node instanceof HTMLElement?node:node.parentElement
 const valid=literalScope()
 const readable=(el:Element)=>{
  if(!visible(el)||!valid(el)||decoration.test(el.className))return false
  const style=getComputedStyle(el)
  if(!readableInk(style)||style.clip!=='auto'||style.clipPath!=='none'||style.maskImage!=='none'||
   style.filter!=='none'||Number.parseFloat(style.fontSize)<6)return false
  return ['::before','::after'].every(side=>['none','normal','""',"''"].includes(getComputedStyle(el,side).content))
 }
 if(!host||!readable(host))return false
 if(node instanceof HTMLElement){
  if(!node.matches('div,span,p,b,em,strong,dt,h1,h2,h3,h4,h5,h6')||node.matches(dynamic)||
     node.querySelector(dynamic)||node.childElementCount>6||norm(node.innerText)!==norm(node.textContent??''))return false
  const inner=node.querySelectorAll('*')
  if(inner.length>8)return false
  for(const child of inner){
   if(!child.matches('span,em,b,strong')||!readable(child))return false
  }
 }
 const range=document.createRange()
 range.selectNodeContents(node)
 const r=range.getBoundingClientRect(),t=field.getBoundingClientRect()
 return r.width>2&&r.height>2&&r.right>0&&r.bottom>=t.top-92&&r.top<t.bottom&&r.right>=t.left-150&&r.left<=t.right
}

/** Only inspect a field's own branch. The first non-empty preceding node is
 * a boundary, including when it is hidden, unrelated or ambiguous. */
function caption(field:HTMLInputElement,visible:Visible,echoed:(s:string)=>boolean):Caption|null|undefined{
 if(!unlabelled(field)||!visible(field))return
 let branch:HTMLElement=field
 for(let depth=0;depth<6;depth++){
  const box:HTMLElement|null=branch.parentElement
  if(!box||box.matches(region)||!box.matches('li,div,p,span,dd,[role=listitem]')||
     box.childNodes.length>28||box.querySelectorAll(otherField).length!==1)return
  const candidates:Node[]=[]
  for(const node of box.childNodes){
   if(node===branch)break
   if(node.nodeType===Node.COMMENT_NODE)continue
   if((node.textContent?.length??0)>120)return
   if(node.textContent?.trim())candidates.push(node)
   else if(node instanceof HTMLElement&&!node.matches('i,span,br'))return
  }
  if(candidates.length){
   const raw=norm(candidates.map(n=>n.textContent).join(' '))
   if(hasSecret(raw)||sensitiveField(raw)||privateHeading(raw)||privateText.test(raw))return null
   const name=raw.replace(/\s*:$/u,'')
   if(candidates.length!==1||!name||name.length>32||!fieldName(name)||clean(name)!==name||
      harmful(name)||echoed(name)||!legible(candidates[0],field,visible))return
   return {owner:box,name}
  }
  if(box.matches('li,[role=listitem]'))return
  branch=box
 }
}

function family(item:Caption,field:HTMLInputElement,visible:Visible,echoed:(s:string)=>boolean){
 const panel=item.owner.parentElement
 if(!panel||!panel.matches('ul,ol,div,fieldset,form,[role=list],[role=group]')||
    panel.children.length<2||panel.children.length>6)return
 const names:string[]=[]
 for(const row of panel.children){
  if(row.tagName!==item.owner.tagName||row.querySelector('button,a[href],form,[role=button],[role=link]'))return
  const peer=row.querySelector(otherField)
  if(!(peer instanceof HTMLInputElement)||peer.form!==field.form)return
  const part=peer===field?item:caption(peer,visible,echoed)
  if(!part||part.owner!==row||names.some(s=>s.toLowerCase()===part.name.toLowerCase()))return
  names.push(part.name)
 }
 // The member set describes a cluster, never an order or a submit authority.
 const group=names.sort((a,b)=>a.localeCompare(b,'zh-CN')).join(' · ')
 if(group.length<=44)return group
}

/** Do not derive a role, submit action or form scope from a nearby title. */
export function fieldCaption(field:HTMLInputElement,visible:Visible){
 if(!unlabelled(field))return
 const inputs=document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input[type=text],input[type=search],input:not([type]),textarea')
 if(inputs.length>128)return
 const echoed=guardForValues(location.href,Array.from(inputs,f=>f.value))
 const item=caption(field,visible,echoed)
 if(!item)return item
 return {name:item.name,group:family(item,field,visible,echoed)}
}

/** A grouped caption describes a list of inputs. Bind a hint to the immediately
 * adjacent native button only. Never use a shared ancestor or guessed form. */
export function adjacentFields(button:HTMLElement,visible:Visible){
 if(!(button instanceof HTMLButtonElement)||button.disabled||button.closest('a,dialog,[role=dialog]')||
    button.hasAttribute('form')||!visible(button))return
 const owner=button.parentElement
 const list=button.previousElementSibling
 if(!owner||owner.matches('body,main,article,nav,header,footer,[role=main]')||
    !list||!list.matches('ul,ol,div,fieldset,[role=list],[role=group]')||
    list.children.length<2||list.children.length>6||
    list.closest('[aria-hidden=true], [inert]')||list.querySelector('button,a[href],form,[role=button],[role=link]'))return
 for(let n=button.previousSibling;n&&n!==list;n=n.previousSibling){
  if(n.nodeType!==Node.COMMENT_NODE&&n.textContent?.trim())return
 }
 if(button.nextElementSibling?.matches('button,input[type=submit],[role=button]'))return
 const fields:HTMLInputElement[]=[]
 for(const row of list.children){
  const nodes=row.querySelectorAll(otherField)
  const peer=nodes[0]
  if(nodes.length!==1||!(peer instanceof HTMLInputElement)||peer.form!==button.form||
     !unlabelled(peer)||!visible(peer)||peer.readOnly||peer.disabled)return
  fields.push(peer)
 }
 return fields
}
