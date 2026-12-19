import type {BrowserToHost,HostToBrowser, BrowserRequest, BrowserResult} from '../shared/protocol.js'
import {Stop} from '../core/types.js'

/** Chrome native messages use a 32-bit little-endian length on macOS. */
export function encode(value:HostToBrowser):Buffer{
 const payload=Buffer.from(JSON.stringify(value),'utf8')
 if(payload.length>980000)throw new Error('消息过大，请重新启动助手。')
 const frame=Buffer.allocUnsafe(payload.length+4)
 frame.writeUInt32LE(payload.length,0)
 payload.copy(frame,4)
 return frame
}
export class Receiver {
 private partial:Buffer=Buffer.alloc(0)
 constructor(private deliver:(v:BrowserToHost)=>void){}
 append(chunk:Buffer){
  this.partial=this.partial.length?Buffer.concat([this.partial,chunk]):chunk
  while(this.partial.length>=4){
   const n=this.partial.readUInt32LE(0)
   if(!n||n>4_000_000)throw Error('invalid native frame')
   if(this.partial.length<4+n)return
   const content=JSON.parse(this.partial.subarray(4,4+n).toString('utf8'))
   if(!content||typeof content.type!=='string')throw Error('invalid message')
   this.partial=this.partial.subarray(4+n)
   this.deliver(content)
  }
 }
}
export class Bridge {
 private calls=new Map<string,(frame?:Extract<BrowserToHost,{type:'reply'}>)=>void>()
 private serial=0
 constructor(readonly send:(v:HostToBrowser)=>void){}
 request=(request:BrowserRequest,signal?:AbortSignal):Promise<BrowserResult>=>{
  if(signal?.aborted)return Promise.reject(new Stop('已停止。','cancel'))
  const id=String(++this.serial)
  return new Promise<BrowserResult>((resolve,reject)=>{
    const done=(r?:Extract<BrowserToHost,{type:'reply'}>)=>{
     clearTimeout(timer)
     signal?.removeEventListener('abort',abort)
     this.calls.delete(id)
     if(!r)reject(new Stop('已停止。','cancel'))
     else if(!r.result||r.error)reject(new Stop((r.error||'浏览器没有完成这一步。').slice(0,160),'wait'))
     else resolve(r.result)
    }
    const abort=()=>done()
    const timer=setTimeout(()=>done({type:'reply',id,error:'网页未及时响应，操作未重试。请查看现场。'}),request.op==='close'?3400:['open','act','go','meterRun'].includes(request.op)?32_000:21_000)
    this.calls.set(id,done)
    signal?.addEventListener('abort',abort,{once:true})
    try{this.send({type:'call',id,request})}catch{done()}
  })
 }
 handle(frame:Extract<BrowserToHost,{type:'reply'}>){
  this.calls.get(frame.id)?.(frame)
 }
 cancel(){
  for(const done of this.calls.values())done()
 }
}
