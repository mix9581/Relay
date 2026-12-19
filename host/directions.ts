import type {Params,Skill} from '../core/types.js'
import type {ParamView} from '../shared/protocol.js'
import {norm} from '../core/observe.js'
import {harmful,hasSecret,sensitiveField} from '../shared/policy.js'

// These names are synonyms only. The exact item sent to the browser must
// always exist, unambiguously, in the current task's own menu.
const lengths={
 m:'meter meters metre metres 米 公尺',km:'kilometer kilometers kilometre kilometres 公里 千米',
 cm:'centimeter centimeters centimetre centimetres 厘米 公分',mm:'millimeter millimeters millimetre millimetres 毫米',
 ft:'foot feet 英尺',in:'inch inches 英寸',mi:'mile miles 英里',yd:'yard yards 码 英码'
}
// Only the unqualified ordinary units share these symbols. Do not strip
// regional, troy or force qualifiers, or infer a type of ton or stone.
const masses={
 kg:'kilogram kilograms 千克 公斤 千公克',g:'gram grams 克 公克',
 lb:'pound pounds lbs 磅 英磅',oz:'ounce ounces 盎司'
}
const aliases=new Map<string,string>()
for(const [code,names] of Object.entries({...lengths,...masses,ac:'acre acres 英亩 英畝',ha:'hectare hectares 公顷 公頃'})){
 for(const name of [code,...names.split(' ')])aliases.set(name,code)
}
function unit(name:string){
 const squared=/^(?:square\s+|sq\.?\s*|平方)(.+)$|^([a-z]{1,3})\s*\^?2$/u.exec(name)
 if(!squared)return aliases.get(name)
 const base=aliases.get(squared[1]??squared[2])
 if(base&&Object.hasOwn(lengths,base))return base+'^2'
}

const literal=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/gu,' ')
// Short unit symbols can differ by orders of magnitude in letter case.
// A written name is case-insensitive. A symbol is always literal.
const symbol=/^(?:[a-zA-ZμΩ°]{1,3}(?:\^?[23])?|[a-zA-Z]{1,3}[bB](?:it)?ps|[a-zA-ZμΩ°]{1,6}(?:\^?[23])?(?:\s*[\/·*]\s*[a-zA-ZμΩ°]{1,6}(?:\^?[23])?)+)$/
function identity(text:string){
 const label=norm(text)
 if(literal(text)==='°C'||/^(?:(?:degrees? )?celsius|摄氏度|攝氏度)$/.test(label))return '°C'
 if(literal(text)==='°F'||/^(?:(?:degrees? )?fahrenheit|华氏度|華氏度)$/.test(label))return '°F'
 if(/^(?:kelvin|开尔文|開爾文)$/.test(label))return 'Kelvin'
 if(symbol.test(literal(text))&&literal(text)!==label)return
 const parts=/^([^()[\]]+?)\s*(?:\[([^[\]]+)\]|\(([^()]+)\))$/u.exec(label)
 if(parts){
  const full=unit(parts[1].trim()),symbol=unit((parts[2]??parts[3]).trim())
  if(full&&full===symbol)return full
 }
 return unit(label)
}
function safe(s:string){
 return !!s&&!harmful(s)&&!sensitiveField(s)&&!hasSecret(s)&&!/[{}<>@\n\r]|https?:\/\//iu.test(s)
}
function match(field:ParamView,raw:string){
 const name=literal(raw).replace(/^[「“"']|[」”"']$/gu,'').trim()
 if(!safe(name)||name.length>80)return
 const key=identity(name)
 const matches=field.choices!.filter(option=>literal(option)===name||
  !symbol.test(name)&&norm(option)===norm(name)||key&&identity(option)===key)
 if(matches.length===1&&safe(matches[0]))return matches[0]
}
function role(label:string){
 const words=norm(label.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]/g,' '))
 const source=/\b(?:from|input|source|original|starting)\b|(?:来源|來源|原始|起始|输入|輸入|源单位|源單位|转换前|轉換前|原单位|原單位)|^(?:源|从|從)$/u.test(words)
 const target=/\b(?:to|target|output|destination|result)\b|(?:目标|目標|目的|结果|結果|输出|輸出|转换后|轉換後)|^(?:到|至)$/u.test(words)
 if(source!==target)return source?'source':'target'
 if(source)return 'conflict'
}
function fieldRole(s:Skill,f:ParamView){
 const names=[f.label,...s.steps.filter(t=>t.field===f.id).map(t=>t.anchor.label)]
 const roles=new Set(names.map(role).filter(Boolean))
 if(roles.size===1)return [...roles][0]
}

type Proposed={field:string;value:string}
type Directed={managed:Set<string>;values:Params;reselect:string[]}
const delimiter=/\s*(?:换算成|换算为|换算到|转换成|转换为|转换到|转成|转为|换成|换为|改成|改为|设为|设置为|切换到|切换为|等于多少|对应多少|相当于多少|到|转|→|->|\b(?:to|into)\b)\s*/iu
const prefix=/^(?:(?:请|麻烦你?|帮我|为我|我想|计算一下|换算一下|(?:使用?|用)(?:网页|页面|网站)?(?:上的?)?(?:工具|换算器|计算器)|查出|算出|将|把|从|由|please\b|convert\b|from\b|set\b|change\b|switch\b|the\b)\s*)+/iu
const quantity=/^([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?![\d.,])\s*(\S.*)$/u
const sideName=/^(?:(?:source|target|input|output|destination|original|result)(?: [a-z]+)?(?: units?)?|(?:来源|來源|原始?|源|起始|输入|輸入|目标|目標|目的|结果|結果|输出|輸出|转[换換]前|转[换換]后)(?:[\p{Script=Han}]{0,8}[单單]位)?)$/u

/** The role of the input is independent of our optional unit synonyms.
 * A calculator can expose its single amount as an ordinary text box. */
function amountFields(s:Skill){
 const fields=s.fields.filter(f=>f.kind!=='select'&&!f.multiline)
 return fields.filter(f=>{
  const anchor=s.steps.find(t=>t.kind==='fill'&&t.field===f.id)?.anchor
  const label=norm([f.label,f.hint,anchor?.label,anchor?.hint].join(' '))
  if(!safe(label)||/\b(?:precision|digits|rounding|notes?|description|comments?|search|query)\b|精度|小数位|备注|搜索|查询/u.test(label))return false
  return f.kind==='number'||/\b(?:amount|value|quantity|number|from)\b|数值|數值|数量|數量|原值|输入值|輸入值/u.test(label)||
   s.witness.family==='calculation'
 })
}

/** A shared menu vocabulary cannot by itself tell which side the user
 * meant. Use separate clauses only for two independently named directions.
 * Never infer direction from parameter order, current selections or a model. */
export function directedMenus(task:Skill,text:string,proposed:Proposed[],denied:boolean):Directed|undefined{
 const menus=task.fields.filter(f=>f.kind==='select'&&f.choices&&f.choices.length>=2)
 if(menus.length!==2)return
 const [a,b]=menus,keys=a.choices!.map(norm).sort()
 if(b.choices!.length!==keys.length||b.choices!.map(norm).sort().some((k,i)=>k!==keys[i]))return
 const source=menus.find(f=>fieldRole(task,f)==='source')
 const target=menus.find(f=>fieldRole(task,f)==='target')
 const measured=keys.filter(identity).length>=2
 if(!measured&&(!source||!target))return
 const q=literal(text).replace(prefix,'').replace(/[。！!?.？]+$/u,'')
  .replace(/,\s*(?:请)?(?:报告|给出|告诉我|显示)(?:页面|网页)?(?:显示|给出)?的?(?:数值|结果)(?:和单位)?$/u,'')
  .replace(/^([华華摄攝]氏)\s*([+-]?\d+(?:\.\d+)?)\s*度/u,'$2$1度').trim()
 const parts=q.split(delimiter)
 const [left,right]=parts
 // First check the complete label, since a unit can itself contain
 // digits. For example, the 2 in m² never supplies a new amount.
 const whole=match(a,left)
 const input=whole?null:left.match(quantity)
 const side=sideName.test(norm(left))||menus.some(f=>norm(f.label)===norm(left))?role(left):undefined
 const known=whole||(input&&match(a,input[2]))
 if(parts.length===1&&(!known||/^[+-]?\d+(?:\.\d+)?$/.test(q)))return
 // An ordinary question can contain "to" without requesting a conversion.
 if(parts.length>1&&!side&&!known&&!match(a,right)&&!input)return
 const managed=new Set([a.id,b.id])
 const amounts=amountFields(task)
 for(const field of amounts)managed.add(field.id)
 const rawNumber=parts.some(part=>/\d/.test(part)&&!match(a,part.replace(/^多少\s*/u,'')))
 const affected=rawNumber?amounts.map(f=>f.id):[]
 const reject=(fields:ParamView[])=>({managed,values:{},reselect:[...fields.map(f=>f.id),...affected]})
 if(parts.length!==2||!source||!target||new Set(keys).size!==keys.length)return reject(menus)
 const wanted=side==='source'?[source]:side==='target'?[target]:menus
 if(denied||side==='conflict'||!safe(text.replaceAll('->','→')))return reject(wanted)
 const values:Params={}
 const requested:[ParamView,string][]=wanted.length===1?[[wanted[0],right]]:
  [[source,input?.[2]??left],[target,right.replace(/^多少\s*/u,'')]]
 for(const [field,phrase] of requested){
  const choice=match(field,phrase)
  if(!choice||proposed.some(p=>p.field===field.id&&match(field,p.value)!==choice))return reject(wanted)
  values[field.id]=choice
 }
 if(rawNumber){
  // Never reuse a prior amount when the request supplies a new one but
  // its boundary, destination field or proposed value is ambiguous.
  if(!input||amounts.length!==1||wanted.length!==2)return {managed,values,reselect:affected}
  const amount=amounts[0],value=input[1].replaceAll(',','')
  if(proposed.some(p=>p.field===amount.id&&norm(p.value)!==value))return reject(wanted)
  values[amount.id]=value
 }
 return {managed,values,reselect:[]}
}
