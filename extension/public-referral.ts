import {permitURL,sensitiveField} from './policy.js'

// A referral is only a label for a public navigation surface. Inspect the
// original spelling and order, without decoding, normalizing or rebuilding it.
const source=/^(?:from|utm_source)=(?:home|homepage|header|footer|menu|brandsite|officialsite)$/
const staticPath=/^\/(?:[a-z0-9][a-z0-9_-]{0,47}\/){0,9}(?:[a-z0-9][a-z0-9_-]{0,47}(?:\.s?html?)?)?$/i
const indirect=/(?:^|[\/_-])(?:api|ajax|redirect(?:or)?|redir|jump|external|out|go|return|forward|target|next|url|tracking|track|click|downloads?|auth|signup|unsubscribe|cart|purchase|visitor|uid|id|query|search|[0-9a-f]{12,})(?:[\/._-]|$)/i

export function publicReferralPath(path:string){
 return staticPath.test(path)&&!indirect.test(path)&&!/\/\d+(?:[\/.]|$)/.test(path)&&!sensitiveField(path)
}

export function publicReferral(raw:string,origin:string):boolean{
 try{
  if(typeof raw!=='string'||raw.length>410||!raw.includes('?')||/[#%\\\s]/u.test(raw)||permitURL(raw,origin)!==raw)return false
  const url=new URL(raw)
  if(raw!==origin+url.pathname+url.search||!publicReferralPath(url.pathname))return false
  const pairs=url.search.slice(1).split('&')
  if(pairs.length>4)return false
  // A site can append the same attribution twice. Neither a conflicting
  // value nor an additional source channel is another copy of that pair.
  const contexts=pairs.filter(v=>v!=='site=brandsite')
  return contexts.length>=1&&contexts.length<=2&&pairs.length-contexts.length<=2&&
   source.test(contexts[0])&&contexts.every(v=>v===contexts[0])
 }catch{return false}
}

export function validReferralKey(value:unknown):value is string{
 return typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
}
