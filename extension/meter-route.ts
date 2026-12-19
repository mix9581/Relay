import {harmful,hasSecret,protectedName,webURL} from './policy.js'

const pricingPath=/^\/(?:price|pricing|cost)\/(?:product|calculator|estimate)$/
const category=/^#\/(?:commodity|product)\/(?:ecs|vm|compute|storage|network|database)$/
const publicHost=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
const personal=/(?:^|[.-])(?:accounts?|profile|users?|personal|members?|orders?|checkout|wallet|dashboard|internal|local|localhost)(?:[.-]|$)/

export function meterEntry(raw:string):boolean{
 try{
  const u=webURL(raw)
  return raw===u.origin+u.pathname&&pricingPath.test(u.pathname)&&publicMeterRoute(raw+'#/commodity/vm')
 }catch{return false}
}

export function meterArrival(before:string,after:string){
 if(!publicMeterRoute(after))return false
 const u=webURL(before),base=u.origin+u.pathname
 return before===after||after===base+'#/commodity/ecs'&&before===base+'#/commodity/vm'
}

// This describes the current page only. No fragment is kept or made navigable.
export function publicMeterRoute(raw:string):boolean{
 try{
  const url=webURL(raw)
  if(url.protocol!=='https:'||url.port||url.origin+url.pathname+url.hash!==raw)return false
  const host=url.hostname
  return pricingPath.test(url.pathname)&&category.test(url.hash)&&host.length<=253&&publicHost.test(host)&&
   !personal.test(host)&&!protectedName(host)&&!hasSecret(host)&&!harmful(host)
 }catch{return false}
}
