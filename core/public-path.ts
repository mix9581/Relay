import type {Control} from '../shared/protocol.js'
import {allowControl,permitURL,privateHeading,sensitiveField} from '../shared/policy.js'
import {Stop} from './types.js'

const hidden=/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|[<>{}]|隐去|(?:https?:|www\.|@|javascript:)|\b(?:from|site|utm_source)=/i
export const hasHiddenText=(value:string)=>hidden.test(value)
export const privateSection=(s:string)=>privateHeading(s)||/我的(?:账[户号]|帐[户号]|钱包|消息|私信|资料|支付|卡包|绑定|地址)|用户资料|帐户中心|帐号中心|账号中心|账户中心/.test(s)

export function siteRoot(raw:string){
 const u=new URL(raw)
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw new Stop('请在普通网页里打开助手。','policy')
 return u.origin
}

export function readOnly(c:Control,origin:string){
 try{
  allowControl(c)
  if(sensitiveField([c.label,c.hint].join(' '))||c.label.includes('隐去'))return false
  if(c.href)permitURL(c.href,origin)
  return true
 }catch{return false}
}

/** An action always resolves an existing link. These checks also apply to
 * stored entries, so URL parameters can never become actions by replay. */
export function pathURL(url:string,origin:string){
 try{
  if(url.length>410||siteRoot(origin)!==origin||permitURL(url,origin)!==url)return false
  const u=new URL(url)
  if(url!==origin+u.pathname||/\/\/|[%](?:00|23|25|2e|2f|3a|3f|5c)|[;=]/i.test(u.pathname))return false
  const decoded=decodeURIComponent(u.pathname)
  return !hasHiddenText(decoded)&&!sensitiveField(decoded)&&!privateSection(decoded)&&
   !/\.(?:png|jpe?g|svg|gif|webp|avif|css|m?js|json|xml|rss|ics|txt|log|rtf|woff2?|apk|ipa|mov|mpg|avi|wav|tar|bz2|xz|7z|pptx?|dotx?|odt|ods|csv|iso|bin|msix?|dylib|sh|bat|cmd|ps1)$/i.test(decoded)&&
   !/(?:^|\/)(?:api|ajax|redirect|external|out|go|tracking|auth|logout|delete|signup|unsubscribe|switch-account|cart|purchase)(?:\/|\.|$)/i.test(decoded)
 }catch{return false}
}
