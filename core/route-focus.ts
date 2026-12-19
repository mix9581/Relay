import type {Step} from './types.js'

export const ordinaryRouteDepth=3
export const maxRouteDepth=5

// Use only the reviewed service title and visible anchor names. Boilerplate
// such as "how to configure" must not justify two more pages of exploration.
const general=/如何|怎么|怎样|是否|可以|操作|步骤|配置|设置|查看|查阅|查找|办理|开始|管理|使用|说明|了解|介绍|更多|功能|目录|中心|文档|指南|详情|页面|方法|教程|服务|产品|查询|流程|问题|帮助|支持|企业|系统|平台|相关|常见|解决|方案|(?:^|\b)(?:the|and|for|with|how|can|this|from|that|where|our|your|use|using|view|open|learn|more|start|get|help|guide|support|settings?|setup|configur(?:e|ation)|manag(?:e|ement)|manuals?|docs?|documentation|services?|products?|overview|features?|details?|instructions?|information|about|pages?)(?=\b|$)/giu
function terms(s:string){
 const keys=new Set<string>()
 const text=s.normalize('NFKC').toLowerCase().replace(general,' ')
 for(const segment of text.match(/[\p{Script=Han}]+|(?:(?!\p{Script=Han})\p{L})+/gu)??[]){
  if(/^\p{Script=Han}/u.test(segment)){
   const chars=[...segment]
   for(let i=1;i<chars.length;i++)keys.add(chars[i-1]+chars[i])
  }else if(segment.length>=3)keys.add(segment)
 }
 return keys
}
export function routeFocus(title:string){
 const target=terms(title)
 return (label:string)=>{
  let score=0
  // A complete short subject (e.g. 开票) is stronger than matching just
  // one pair in a longer, unrelated phrase.
  for(const key of terms(label))if(target.has(key))score+=target.size===1||key.length>=5?2:1
  return score
 }
}

// A table or chapter manual can inherit a verified link prefix. It has its
// own field and result checks and need not preserve the service's wording.
export function plainRouteLink(step:Step){
 return step.kind==='click'&&step.anchor.role==='link'&&!!step.anchor.path&&
  !step.sourceReferral&&!step.arrival&&!step.anchor.referral
}
export function allowedDepth(steps:Step[],title?:string){
 if(!Array.isArray(steps)||!steps.length||steps.length>maxRouteDepth||steps.at(-1)?.anchor.role!=='link')return false
 if(steps.length<=ordinaryRouteDepth)return true
 if(!steps.every(plainRouteLink))return false
 if(!title)return true
 const relevance=routeFocus(title)
 return steps.slice(ordinaryRouteDepth).every(step=>relevance(step.anchor.label)>=2)
}
