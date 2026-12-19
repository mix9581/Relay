
import type {UiState} from '../shared/protocol.js'
import type {Change} from '../core/replay.js'
import {Stop} from '../core/types.js'
export class Job{
 private readonly controller=new AbortController()
 readonly signal=this.controller.signal
 private gate?:Promise<void>
 private wake?:()=>void
 private waiting?:{resolve:(e:Change)=>void;reject:(err:Stop)=>void}
 private incoming:Change[]=[]
 constructor(readonly phase:UiState['phase'],readonly oneOff=false){}
 get paused(){return !!this.gate}
 /** A paused run still owns its queue. A guide, including a paused one, never owns the form. */
 handsOff(event:Change){
  return this.phase==='running'&&(event.reason==='interaction'||event.reason==='return')
 }
 pause(){
  if(!this.gate)this.gate=new Promise(done=>{this.wake=done})
 }
 resume(){
  if(!this.gate)return
  this.gate=undefined
  this.wake?.()
  if(this.phase==='guiding')this.post({reason:'resume'})
 }
 checkpoint=async()=>{
  while(this.gate)await this.gate
  if(this.signal.aborted)throw new Stop('操作已停止。','cancel')
 }
 cancel(){
  this.controller.abort()
  this.waiting?.reject(new Stop('操作已停止。','cancel'))
  this.waiting=undefined
  this.incoming=[]
  this.resume()
 }
 post(event:Change){
  if(this.phase!=='guiding'||this.signal.aborted||this.paused)return
  if(this.waiting){
   this.waiting.resolve(event)
   this.waiting=undefined
  }else{
   this.incoming.push(event)
   if(this.incoming.length>6)this.incoming.shift()
  }
 }
 next=async():Promise<Change>=>{
  await this.checkpoint()
  const event=this.incoming.shift()??await new Promise<Change>((resolve,reject)=>{this.waiting={resolve,reject}})
  await this.checkpoint()
  return event
 }
}
