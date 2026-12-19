import {menuKey,regionHeading,regionWords} from './workflow.js'
import type {UiCommand} from './protocol.js'

/** These commands are valid during an active job and never contact a model. */
export function taskCommand(text:string):UiCommand|undefined{
 const normalized=text.normalize('NFKC')
 const s=normalized.trim().replace(/\s+/gu,' ').toLowerCase().replace(/[。?！!.？]+$/u,'').replace(/^(?:请|麻烦|please\s+)/u,'').trim()
 if(/^(?:停止|停止操作|停止学习|我自己来|交给我|接管|取消|不要了|stop|cancel|take over)$/.test(s))return {kind:'stop'}
 if(/^(?:暂停|暂停学习|暂停一下|pause)$/.test(s))return {kind:'pause'}
 if(/^(?:继续|继续操作|恢复|恢复操作|resume|continue)$/.test(s))return {kind:'resume'}
 if(!normalized.includes('?')&&/^(?:下一步|已完成|检查下一步|我点好了|检查进度|next|done|check my progress)$/.test(s))return {kind:'next'}
 if(/^(?:不再提醒|忽略|知道了|dismiss|ignore)$/.test(s))return {kind:'dismiss'}
}

/** An exact, unique menu value in an idle preview takes priority over an
 * overlapping display shortcut. Active jobs still own all control words. */
export function menuReply(text:string,fields?:readonly {kind:string;id:string;choices?:string[]}[]){
 const normalize=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()
 const q=normalize(text)
 if(!q||!fields)return
 const matches=fields.flatMap(f=>f.kind==='select'?(f.choices??[]).filter(t=>normalize(t)===q).map(value=>({field:f.id,value})):[])
 if(matches.length===1)return matches[0]
}

/** Only a whole request qualifies. Keep question marks, negation and extra requests. */
export function explicitRequest(input:string){
  return input.normalize('NFKC').trim().replace(/[。!.]+$/u,'').trim()
    .replace(/^(?:请(?:帮我)?|please\s+)/iu,'').trim().replace(/\s+/gu,' ').toLowerCase()
}
export function pointerIntent(input:string):'locate'|'found'|undefined{
  const value=explicitRequest(input)
  if(/^(?:(?:在网页上|在本页)?指给我看|show me(?: on the page)?)$/u.test(value))return 'locate'
  if(/^(?:我找到了|i found it)$/u.test(value))return 'found'
}
/** Specific to the field guide. Plain "next" remains a shared task command. */
export function fieldsIntent(input:string):'start'|'next'|undefined{
  const value=explicitRequest(input).replace(/^麻烦\s*/u,'')
  if(/^(?:[陪带]我填(?:一下|写)?|按顺序填|guide fields|guide me through the fields)$/u.test(value))return 'start'
  if(/^(?:填好了(?:\s*,?\s*下一步)?|filled|(?:filled|done)(?:\s*,\s*| )next)$/u.test(value))return 'next'
}

/** For an explicit keep request the panel may attest that it already
 * displays the named choice. A draft value never crosses this boundary. */
export function keptMenuChoice(text:string,choices:readonly string[]|undefined,heading=''){
 if(!choices?.length)return
 const request=explicitRequest(text)
 if(/不(?!变)|别|勿|取消|排除|去掉|或|任选|二选一|\b(?:not|never|without|except|instead|either|or)\b|n['’]t\b/u.test(request))return
 // An adjacent duration heading belongs to the edit that follows it.
 const clauses=request.split(/[,;、。]|(?:(?:把|将)?\s*(?:(?:购买|使用|合约)?时长|(?:购买)?周期)\s*)?(?=改成|改为|换成|换为|换到|切换到|设为|设置为)|\b(?:and|then)\b|并且|且/u).map(menuKey)
 const mentions=clauses.map(part=>{
  const term=part.match(/^(?:保留|保持|沿用|keep\s+)\s*(.+?)(?:不变)?$/u)?.[1]??part.match(/^(.+?)不变$/u)?.[1]
  return term?menuKey(term):''
 })
 const region=regionHeading(heading)
 const words=(label:string)=>region?regionWords(label):[menuKey(label)]
 const found=choices.filter(label=>words(label).some(w=>mentions.includes(w)))
 if(found.length!==1)return
 // An exact full label may share its city with another option. Check only
 // the other clauses for a contradictory selection in this same menu.
 const kept=words(found[0]),rest=clauses.filter((_,i)=>!kept.includes(mentions[i]))
 if(choices.some(label=>label!==found[0]&&words(label).some(w=>rest.some(part=>part.includes(w)))))return
 return found[0]
}
