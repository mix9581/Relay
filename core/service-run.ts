import {delay,inspectChange,observe,request,routeId} from './observe.js'
import {checkPicture} from './mind.js'
import {perform} from './plans.js'
import type {Observation} from '../shared/protocol.js'
import {pathTarget,reached,validPath,type ServicePath} from './service-path.js'
import {matchesArrivalURL} from './service-path-policy.js'
import {Stop,type Experience} from './types.js'
import type {ReplayEvents} from './replay.js'

/** The verified capability is navigation. It never submits, enters text,
 * guesses another destination, or treats the arrival as a business receipt. */
export async function followService(x:Experience,path:ServicePath,kind:'guide'|'open',events:ReplayEvents,initial:Observation){
 const zh=x.config.language==='zh',steps=path.steps,total=steps.length
 const changed=()=>new Stop(zh?'这条入口已经变化，请重新学习。':'The route changed. Learn the site again.','stale')
 if(!x.config.remote||!validPath(path,x.origin)||Date.now()-path.verified>=28*86400_000)throw changed()
 let p=initial,misses=0,returnAttempts=0,stepIndex=0
 if(!pathTarget(steps[0],p,x.origin))throw changed()
 const start=Date.now()
 x.audit('route.reuse',{kind,steps:total})
 try{
  while(stepIndex<total){
   await x.checkpoint()
   const step=steps[stepIndex],target=pathTarget(step,p,x.origin),next=steps[stepIndex+1]
   const show=(instruction:string,detail?:string)=>events.progress({index:stepIndex+1,total,instruction},detail)
   if(!target){
    // Asking the visitor to go back is part of the existing repair.
    if(kind==='open'||++returnAttempts>4)throw changed()
    await request(x,{op:'clear',tab:'current'})
    show(zh?'请返回上一步所在的页面':'Go back to the previous page',zh?'回到原入口后我会继续指引。':'I’ll resume at the original entry.')
    const event=await events.wait()
    if(event.reason==='navigation')await delay(220,x.signal)
    p=await observe(x)
    const resume=steps.findIndex(t=>!!pathTarget(t,p,x.origin))
    if(resume>=0&&resume<=stepIndex)stepIndex=resume
    continue
   }
   returnAttempts=0
   const instruction=kind==='guide'?(zh?'请点蓝框内的「'+target.label+'」':'Select “'+target.label+'”'):(zh?'打开「'+target.label+'」':'Open “'+target.label+'”')
   if(kind==='open'){
    show(instruction)
    p=await perform(x,'current',p,step,{},true,true,undefined,next,true)
   }else{
    if(x.config.mode==='visual')await checkPicture(x,p,target)
    await request(x,{op:'point',watchRoute:true,tab:'current',revision:p.revision,ref:target.ref,message:instruction})
    show(instruction,misses?(zh?'已按当前位置重新指引。':'The target was located again.'):undefined)
    x.audit('route.point',{index:stepIndex+1})
    let event
    for(;;){
     event=await events.wait()
     if('revision' in event&&event.revision&&event.revision!==p.revision)continue
     if(event.reason==='navigation'||event.reason==='return'){
      await delay(120,x.signal)
      const fresh=await observe(x)
      if(pathTarget(step,fresh,x.origin)&&fresh.url===p.url){
       // Delayed notifications for the preceding link must not consume
       // the next step or make a slow reader appear to have clicked it.
       p=fresh
       event={reason:'resume' as const}
      }
     }
     break
    }
    if(event.reason==='error'&&event.revision===p.revision)throw changed()
    const wrong=event.reason==='interaction'&&event.revision===p.revision&&event.ref!==target.ref
    if(event.reason!=='resume')await delay(event.reason==='navigation'?230:110,x.signal)
    if(wrong||event.reason==='resume'||event.reason==='next'){
     p=await observe(x)
     if(event.reason==='resume')continue
    }else p=await inspectChange(x,'current',p,true,target,'click',next,{})
   }
   const destination=next?.page??path.destinationKey
   const confirmed=()=>{
    if(routeId(p.url)!==destination)return false
    if(!matchesArrivalURL(step,p,x.origin))throw changed()
    return next?!!pathTarget(next,p,x.origin):reached(path,p)
   }
   // The page can finish navigation while the content that proves this
   // service is still loading. Recheck the same page without clicking again.
   if(step.anchor.role==='link'&&routeId(p.url)===destination&&!confirmed()){
    const arrivedURL=p.url
    for(const ms of [180,320,530,860,1250,1850]){
     if(p.protectedText||p.url!==arrivedURL)break
     await delay(ms,x.signal)
     p=await observe(x)
     if(confirmed())break
    }
    if(!confirmed()&&routeId(p.url)===destination)
     throw new Stop(zh?'已打开页面，但还没有核对到目标内容。请查看原网页。':'The page opened, but the expected content could not be verified. Check the site.','evidence')
   }
   if(confirmed()){
    stepIndex++
    continue
   }
   if(kind==='open'||++misses>4)throw changed()
   x.audit('route.repair',{index:stepIndex+1,misses})
  }
  await x.checkpoint()
  const final=await observe(x)
  if(!reached(path,final))throw changed()
  x.audit('route.arrived',{steps:total,kind,ms:Date.now()-start,misses})
  return final
 }finally{
  if(kind==='guide'&&!x.signal.aborted)await x.browser({op:'clear',tab:'current'},x.signal).catch(()=>{})
 }
}
