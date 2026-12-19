import type {Observation} from '../shared/protocol.js'
import {closeTrial,delay,observe,openTrial,startURL} from './observe.js'
import {passagesFor} from './page-facts.js'
import type {Experience} from './types.js'

// Validate in separate, short-lived practice tabs. A repeated snapshot in the
// visitor's own tab cannot count as a new visit. Only an exact, public URL
// may be reopened and the two tabs never hold two practice slots at once.
export async function visitEntry(x:Experience,first:Observation,room:()=>boolean){
 const initial=passagesFor(first)
 if(initial.length<2||startURL(first.url)!==first.url||!room())return
 async function visit(){
  await x.checkpoint()
  const tab=await openTrial(x,first.url)
  try{
   for(const ms of [0,240,490,860,1380]){
    if(!room())return
    if(ms)await delay(ms,x.signal)
    const p=await observe(x,tab)
    if(p.url!==first.url||p.protectedText||p.unstableURL||p.revision===first.revision)return
    const common=passagesFor(p).filter(v=>initial.some(item=>v.label===item.label&&v.body===item.body))
    if(common.length>=2)return p
   }
  }finally{await closeTrial(x,tab)}
 }
 const a=await visit()
 if(!a||!room())return
 const b=await visit()
 if(!b||a.revision===b.revision)return
 const observations:[Observation,Observation]=[a,b]
 return observations
}
