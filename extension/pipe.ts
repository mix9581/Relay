import type {BrowserToHost,HostToBrowser} from '../shared/protocol.js'
import {isRecord,type Native} from './platform.js'
import {nonce} from './policy.js'

/** Installed by the extension service worker only. No page messaging or network transport. */
export interface WorkerChannel {
 relayDesktopWrite?:(payload:string)=>void
 relayDesktopDeliver?:(frame:unknown)=>void
}

function listeners<T extends unknown[]>(){
 type Handler=(...args:T)=>void
 const handlers=new Set<Handler>()
 return {
  on:{
   addListener:(handler:Handler)=>{handlers.add(handler)},
   removeListener:(handler:Handler)=>{handlers.delete(handler)}
  },
  emit:(...args:T)=>{for(const handler of [...handlers])handler(...args)},
  clear:()=>handlers.clear()
 }
}
function validMessage(data:unknown):data is HostToBrowser{
 if(!isRecord(data))return false
 if(data.type==='cancel'||data.type==='incompatible')return true
 if(data.type==='skillEvent')return isRecord(data.event)&&data.event.source==='learned'
 if(data.type==='directory')return Array.isArray(data.entries)
 if(data.type==='view'){
  const state=data.state
  return isRecord(state)&&isRecord(state.settings)&&typeof state.settings.remote==='boolean'&&
   typeof state.settings.vision==='boolean'&&Array.isArray(state.skills)&&Array.isArray(state.questions)
 }
 if(data.type!=='call'||typeof data.id!=='string'||!isRecord(data.request))return false
 const {op,tab}=data.request
 return typeof tab==='string'&&typeof op==='string'&&['observe','point','act','clear','open','go','close','capture','downloadReport','meter','meterRun'].includes(op)
}

/** Resolve the binding on each connection because the launcher can attach after worker startup. */
export function desktopConnector(
 native:()=>Native,scope:WorkerChannel=globalThis as WorkerChannel,readyTimeout=12000
):()=>Native{
 const ports=new Map<string,(frame:Record<string,unknown>)=>void>()
 scope.relayDesktopDeliver=frame=>{
  if(!isRecord(frame)||typeof frame.channel!=='string')return
  ports.get(frame.channel)?.(frame)
 }
 return ()=>{
  const write=scope.relayDesktopWrite
  if(typeof write!=='function')return native()
  const channel=nonce()
  const incoming=listeners<[HostToBrowser]>()
  const disconnected=listeners<[]>()
  const expired=()=>finish(true,true)
  const timer=setTimeout(expired,readyTimeout)
  let closed=false
  const send=(kind:'open'|'message'|'close',message?:BrowserToHost)=>{
   if(scope.relayDesktopWrite!==write)throw Error('本机连接已断开。')
   write.call(scope,JSON.stringify({channel,kind,message}))
  }
  function finish(notifyHost:boolean,offline:boolean){
   if(closed)return
   closed=true
   clearTimeout(timer)
   ports.delete(channel)
   incoming.clear()
   if(notifyHost)try{send('close')}catch{}
   // An opening failure can happen before the caller has attached its listener.
   if(offline)queueMicrotask(()=>{disconnected.emit();disconnected.clear()})
   else disconnected.clear()
  }
  ports.set(channel,frame=>{
   if(frame.kind==='close'){finish(false,true);return}
   if(frame.kind!=='message'||!validMessage(frame.message)){finish(true,true);return}
   clearTimeout(timer)
   incoming.emit(frame.message)
  })
  try{send('open')}catch{finish(false,true)}
  return {
   onMessage:incoming.on,
   onDisconnect:disconnected.on,
   postMessage(message){
    if(closed)throw Error('本机连接已关闭。')
    try{send('message',message)}
    catch{finish(true,true);throw Error('本机连接已断开。')}
   },
   disconnect(){finish(true,false)}
  }
 }
}
