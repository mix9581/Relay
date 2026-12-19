import type {LocalPage,LocalTopic} from '../shared/protocol.js'
import {hasSecret,privateRoute,webURL} from './policy.js'

// These screens have no business-specific assistance, even with consent.
// Check the resource only. A hostname is never evidence of a topic.
const restricted=/(?:^|[/?#&=;!])(?:log[-_]?(?:in|out)|sign[-_]?(?:in|out|up)|register|auth(?:enticate|entication|ori[sz](?:e|ation))?|oauth2?|sso|saml|oidc|pass(?:words?|wd|code|key)|(?:reset|forgot|change)[-_]?password|verify|verification|captcha|otp|mfa|2fa|credentials?|session|secret|(?:access[-_]?)?token|pay(?:ments?)?|check[-_]?out|wallet|banking|登录|登陆|注册|认证|身份验证|安全验证|验证|验证码|密码|支付|付款|结算)(?=$|[/?#&=;._:-])/iu
const invoices=/(?:^|[/?#&=;])invoices(?=$|[/?#&=;])/i
const identity=/^(?:users?|members?|accounts|profiles?|customers?|tenants?|organizations?|teams?|people|id|uid)$/i
const topics=new Map<string,LocalTopic>([['invoice','invoice'],['invoices','invoice'],['billing','billing'],['report','report'],['reports','report']])

function decoded(resource:string){
 for(let n=0;n<3&&/%[\da-f]{2}/i.test(resource);n++)resource=decodeURIComponent(resource)
 return resource.normalize('NFKC')
}

/** Fail closed on malformed or mixed routes. Only a literal path segment on
 * an independently private route may select a topic. Parameters, arbitrary
 * fragments, redirects and account names never supply one. */
export function localPage(raw:string,allowTopic:boolean):LocalPage|undefined{
 try{
  const url=webURL(raw)
  const resource=decoded(url.pathname+url.search+url.hash)
  if(restricted.test(resource))return 'protected'
  const spa=/^#!?(\/[^/].*)$/.exec(url.hash)?.[1]
  const path=spa?.split(/[?#]/,1)[0]??url.pathname
  const privatePath=privateRoute(url.origin+url.pathname+(spa?'#'+path:''))||
   invoices.test(decoded(url.pathname))||invoices.test(decoded(path))
  if(!privatePath)return privateRoute(url.href)||invoices.test(resource)?'protected':undefined
  const extra=url.search+(spa?spa.slice(path.length):url.hash)
  if(privateRoute(url.origin+'/'+extra)||invoices.test(decoded(extra))||hasSecret(resource))return 'protected'
  if(allowTopic!==true)return 'private'
  if(/[?#&=;\\]|\/\/+|(?:^|\/)\.{1,2}(?:\/|$)/.test(path)||/%(?:25|2f|3f|23|5c)/i.test(path))return 'protected'
  const parts=path.split('/')
  const found=new Set<LocalTopic>()
  for(const [i,part] of parts.entries()){
   const topic=topics.get(part.toLowerCase())
   if(!topic)continue
   if(identity.test(decoded(parts[i-1])))return 'protected'
   found.add(topic)
  }
  return found.size===1?[...found][0]:'private'
 }catch{return 'protected'}
}
