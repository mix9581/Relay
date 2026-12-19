import type {Params,Skill} from '../core/types.js'
import {estimateAxis} from '../extension/estimate-form.js'
import {harmful,hasSecret} from '../shared/policy.js'
import {eventFilterTitle,eventTerms as event,menuKey as key,regionWords} from '../shared/workflow.js'
import {hasExclusion} from './request.js'

type Axis='region'|'family'|'spec'|'period'|'status'|'format'
type Result={values:Params;reselect:string[]}
type Menu={axis:Axis;id:string;options:string[]}
const model=/^([a-z][a-z\d._-]*)\((\d+)\s*核\s*(\d+(?:\.\d+)?)\s*gi?b\)$/
const period=/^(\d+)\s*(个月|月|年|months?|years?)$/
const amount=/^(\d+(?:\.\d+)?)\s*(核|vcpu|c|gib|gb|g|个月|月|年|months?|years?)(?![a-z])/
const duration=(n:string,unit:string)=>n+(/年|year/.test(unit)?'y':'m')
const server=/服务器|云主机|虚拟机|实例|\d+\s*核|\b(?:servers?|instances?|vcpu)\b/
const cost=/多少钱|价格|报价|费用|成本|估价|预估|估算|试算|测算|\b(?:price|cost|estimate|quote)\b/

function menus(s:Skill,estimate:boolean){
 const result:Menu[]=[]
 for(const field of s.fields){
  if(field.kind!=='select'||!field.choices?.length)return
  const title=key(field.label)
  const axis=estimate?
   (/^(?:实例规格|规格型号|规格名称|实例型号|instance\s*specification)$/.test(title)?'spec':estimateAxis(title,field.choices)):
   /状态|阶段|进度|\b(?:status|stage|phase)\b/.test(title)?'status':
   /形式|方式|模式|\b(?:mode|format|attendance)\b/.test(title)?'format':undefined
  if(!axis||result.some(m=>m.axis===axis))return
  result.push({axis,id:field.id,options:field.choices})
 }
 if((estimate?['region','spec']:['status','format']).every(a=>result.some(m=>m.axis===a)))return result
}

// An alias can have several owners. Keep all of them until the user
// identifies a unique menu item. A complete region name wins over its city.
function vocabulary(groups:Menu[]){
 const names=new Map<string,Map<Axis,string[]>>()
 for(const {axis,options} of groups)for(const option of options){
  const label=key(option)
  function add(word:string){
   if(!word)return
   const owners=names.get(word)??new Map<Axis,string[]>()
   owners.set(axis,[...owners.get(axis)??[],option])
   names.set(word,owners)
  }
  if(axis==='period')continue
  if(axis==='spec'){
   const parts=model.exec(label)
   if(parts)add(parts[1])
   continue
  }
  if(axis==='region')for(const word of regionWords(label))add(word)
  else add(label)
 }
 return [...names].sort(([a],[b])=>b.length-a.length)
}

function quantity(s:string){
 const digit=(n:string)=>'零一二三四五六七八九'.indexOf(n.replace('两','二'))
 const [a,b]=s.split('十')
 return String(b===undefined?digit(a):(a?digit(a):1)*10+(b?digit(b):0))
}
function request(text:string,estimate:boolean){
 let q=key(text)
 if(!q||q.length>320||hasSecret(q)||/什么|包括哪些|怎么|如何|在哪|支持哪些|有什么区别/.test(q))return
 if(estimate?event.test(q):server.test(q)||cost.test(q))return
 if(estimate){
  q=q.replace(/(?<![一二三四五六七八九十两])(?:[一二三四五六七八九两]?十[一二三四五六七八九]?|[一二三四五六七八九两])(?=\s*(?:核|g|个月|月|年))/g,quantity)
   .replace(/购买(?:时长|周期)/g,'时长')
  // Only the duration inside a price question may carry a purchase verb.
  if(!/(?:帮我|替我|给我|请|立即|现在|直接|我要)\s*购?买/.test(q))
   q=q.replace(/购?买(?=\s*\d+\s*(?:个月|月|年)\s*的?\s*(?:大概|大约)?(?:要|需|需要)?(?:多少钱|价格|费用|报价))/,'')
 }
 if(/(?:请|帮我|替我|给我|立即|现在|直接|我要|顺便|并)\s*报名/.test(q))return
 if(harmful(q)||/买|采购|加购|部署|续费|开通|参赛|参加|加入|报名(?!中|已截止|截止|开放|状态)|\b(?:enroll|enter|deploy)\b/.test(q))return
 return q
}

const phrasing=/麻烦你?|请问?|帮我|给我|替我|我想(?:知道)?|我要|查找|查看|查询|查查|看看|看下|只看|查|看|找|一下|核对|显示|选择|改为|改成|换为|换成|换到|切换到|设为|设置为|选|将|把|使用|用|按|的|和|与|以及|\b(?:please|show|me|find|search|for|the|and|a|change|to)\b/g
const estimateWords=/云服务器|服务器|云主机|虚拟机|云实例|实例|规格|配置|地域|区域|地区|时长|周期|内存|预估|估算|报价|价格|费用|成本|估价|测算|试算|计算|算算|算|需要|要|多少钱|多少|是|在|大约|大概|\b(?:cloud|servers?|instances?|price|cost|estimate|quote|memory|ram|region)\b/g
const filterWords=/筛选|筛|过滤|搜索|检索|找到|黑客松|赛事|竞赛|比赛|大赛|活动|举办|形式|方式|状态|正在|目前|当前|有哪些|\b(?:filters?|hackathons?|events?|contests?|competitions?)\b/g
const headings:[Axis,RegExp][]=[
 ['region',/(?:地域|地区|区域)$/],['family',/(?:类型|系列|规格族)$/],['spec',/(?:规格|型号|内存|核数)$/],
 ['period',/(?:时长|周期)$/],['status',/(?:状态|阶段|进度)$/],['format',/(?:形式|方式|模式)$/]
]
function editTarget(text:string){
 const index=text.search(/改为|改成|设为|换成|换为|切换到|换到|:|设置为/)
 if(index<0)return
 const prefix=text.slice(0,index).trimEnd()
 return headings.find(([,pattern])=>pattern.test(prefix))?.[0]
}

/** Parse only explicit conditions of a learned menu. Unresolved fields
 * must override page defaults and pending edits with a fresh selection. */
export function workflowChoices(s:Skill,text:string,prior?:Params):Result|undefined{
 const kind=s.workflow?.kind
 if(kind!=='estimate'&&kind!=='filter')return
 if(kind==='filter'&&event.test(text)&&!eventFilterTitle(s.title))return
 const estimate=kind==='estimate',q=request(text,estimate)
 if(!q)return
 const groups=menus(s,estimate)
 if(!groups)return
 const words=vocabulary(groups),matches=new Map<Axis,string[]>()
 const retained=new Set<Axis>()
 // A request to keep a named value is a constraint on the existing
 // review. It cannot silently replace a different choice or a local edit.
 const keep=/保留$|保持$|沿用$|\bkeep\s*$/u
 const unchanged=/^\s*不变/u
 function retainPrevious(){
  if(previous&&unchanged.test(gap)){
   retained.add(previous)
   gap=gap.replace(unchanged,' ')
  }
 }
 const fields=new Map(groups.map(g=>[g.axis,g]))
 let cpu=false,ram=false,named=false,missing=false,rest='',gap='',previous:Axis|undefined
 const reset=()=>({values:{},reselect:groups.map(m=>m.id)})
 function narrow(axis:Axis,choices:string[]){
  const prior=matches.get(axis)
  matches.set(axis,prior?prior.filter(v=>choices.includes(v)):choices)
 }
 function mention(axis:Axis,choices:string[]){
  retainPrevious()
  if(keep.test(gap.trimEnd())){
   retained.add(axis)
   gap=gap.trimEnd().replace(keep,' ')
  }
  if(previous===axis&&/^\s*(?:或(?:者|是)?|or)\s*$/.test(gap)){
   gap=''
   choices=[]
  }
  // A correction carries its own field name, independent of the new value.
  const edit=editTarget(gap)
  if(edit&&edit!==axis){
   if(!fields.has(edit))missing=true
   narrow(edit,[])
   choices=[]
  }
  narrow(axis,choices)
  previous=axis
  rest+=gap+' '
  gap=''
 }
 function measure(n:string,unit:string){
  const term=/^(?:个月|月|年|months?|years?)$/.test(unit)
  const field=fields.get(term?'period':'spec')
  if(!field){missing=true;return}
  const cores=/^(?:核|c|vcpu)$/.test(unit)
  if(!term){if(cores)cpu=true;else ram=true}
  mention(field.axis,field.options.filter(value=>{
   if(term){
    const m=period.exec(key(value))
    return m&&duration(m[1],m[2])===duration(n,unit)
   }
   const m=model.exec(key(value))
   return m&&(cores?m[2]===n:Number(m[3])===Number(n))
  }))
 }
 for(let i=0;i<q.length;){
  const tail=q.slice(i)
  const found=words.find(([word])=>tail.startsWith(word)&&
   !(/^[a-z\d]/.test(word)&&/[a-z\d._-]/.test(q[i-1]??''))&&
   !(/[a-z\d]$/.test(word)&&/^[a-z\d._-]/.test(tail.slice(word.length))))
  if(found){
   const [word,owners]=found
   for(const [axis,options] of owners){
    if(axis==='spec')named=true
    mention(axis,owners.size===1?options:[])
   }
   i+=word.length
  }else{
   const m=estimate&&amount.exec(tail)
   if(!m){gap+=q[i++];continue}
   measure(m[1],m[2])
   i+=m[0].length
  }
 }
 retainPrevious()
 rest+=gap
 const restSame=/(?:其它|其他|其余)(?:的|条件|配置|选项)?(?:保持)?不变|\bkeep (?:everything|the rest) (?:else )?unchanged\b/u
 const keepRest=restSame.test(rest)
 rest=rest.replace(restSame,' ')
 if(missing)return reset()
 if(!named&&cpu!==ram)narrow('spec',[])
 const denied=hasExclusion(rest)||/非|别|未|没|无|不要|排除/.test(rest)
 const extra=rest.replace(estimate?estimateWords:filterWords,' ').replace(/并且|且/g,' ').replace(phrasing,' ')
  .replace(/[\s,，、。!?「」“”"()：:]+/gu,'')
 if(!matches.size){
  const edit=editTarget(q)
  if(edit&&extra)return fields.has(edit)?{values:{},reselect:[fields.get(edit)!.id]}:reset()
  if(!extra||!(estimate?server.test(q)&&cost.test(q):event.test(q)&&/筛选|过滤|查找|搜索/.test(q)))return
 }
 // A city by itself can answer a menu. Its presence in an unrelated
 // question does not turn that question into a configuration request.
 if(estimate&&extra&&!denied&&matches.size===1&&matches.has('region')&&!server.test(q)&&
    !cost.test(q)&&!/选|换|改|地域|地区|区域|和|与|、/.test(q))return
 if(!estimate&&/^(?:已结束|已截止|未开始|即将开始|报名已截止|报名中|进行中)$/.test(extra))narrow('status',[])
 else if(!estimate&&/^(?:混合|现场|线上|线下|在线)$/.test(extra))narrow('format',[])
 else if(denied){
  if(!matches.size)return reset()
  for(const axis of matches.keys())narrow(axis,[])
 }else if(extra){
  // Do not silently ignore a condition absent from the learned workflow.
  if(estimate&&/^[\p{Script=Han}]{1,10}型$/u.test(extra)&&groups.some(g=>g.axis==='family'))narrow('family',[])
  else if(estimate&&!matches.has('region')&&/^[\p{Script=Han}]{2,6}$/u.test(extra)&&!/带宽|硬盘|磁盘|存储|流量|镜像|计费|小时|按量/.test(extra))narrow('region',[])
  else return reset()
 }
 const values:Params={},reselect:string[]=[]
 for(const {id,axis} of groups){
  const choices=matches.get(axis)
  if(!choices){
   if(keepRest&&prior?.[id]&&fields.get(axis)?.options.includes(prior[id]))values[id]=prior[id]
   continue
  }
  if(choices.length===1&&(!retained.has(axis)||prior?.[id]===choices[0]))values[id]=choices[0]
  else reselect.push(id)
 }
 return {values,reselect}
}
