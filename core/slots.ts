import {Stop,type Browser} from './types.js'

/** Share anonymous practice capacity. While a concrete workflow is being
 * explored, leave a slot for its next page. Model calls and observation of
 * the current page need no slot. Never displace an existing page. */
export function practiceWindows(browser:Browser,maximum:number,signal:AbortSignal){
 const tabs=new Map<string,boolean>()
 const operations:(()=>void)[]=[],general:(()=>void)[]=[]
 let active=0,regular=0,reserved=false
 const pump=()=>{
  while(!signal.aborted&&active<maximum){
   const next=operations.shift()??(regular<maximum-Number(reserved)?general.shift():undefined)
   if(!next)break
   next()
  }
 }
 const free=(priority:boolean)=>{
  active--
  if(!priority)regular--
  pump()
 }
 const acquire=(priority:boolean)=>{
  signal.throwIfAborted()
  const queue=priority?operations:general
  return new Promise<void>((resolve,reject)=>{
   const abort=()=>{
    const index=queue.indexOf(ready)
    if(index>=0)queue.splice(index,1)
    reject(new Stop('练习已停止。','cancel'))
   }
   const ready=()=>{
    signal.removeEventListener('abort',abort)
    active++
    if(!priority)regular++
    resolve()
   }
   queue.push(ready)
   signal.addEventListener('abort',abort,{once:true})
   pump()
  })
 }
 const channel=(priority:boolean):Browser=>async(req,s)=>{
  if(req.op==='open'){
   await acquire(priority)
   try{
    signal.throwIfAborted()
    const reply=await browser(req,s)
    if(!reply.tab||reply.tab==='current'||tabs.has(reply.tab))throw new Stop('练习窗口不独立。','wait')
    tabs.set(reply.tab,priority)
    return reply
   }catch(e){free(priority);throw e}
  }
  if(req.op==='close'){
   try{return await browser(req,s)}
   finally{
    const owner=tabs.get(req.tab)
    if(owner!==undefined&&tabs.delete(req.tab))free(owner)
   }
  }
  return browser(req,s)
 }
 return {regular:channel(false),business:channel(true),
  reserve(){reserved=true},
  release(){reserved=false;pump()}}
}
