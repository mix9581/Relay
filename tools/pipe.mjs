
import {spawn} from 'node:child_process'
import {Buffer} from 'node:buffer'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'

/** The launcher owns a private browser pipe. Attach only to the worker of our
 * verified extension, never to a website or a user-supplied address. No listener
 * on the network, no profile cookies, and no command strings in this transport. */
function channelMessage(raw){
 if(typeof raw!=='string'||raw.length>4_400_000)return
 let frame
 try{frame=JSON.parse(raw)}catch{return}
 if(typeof frame?.channel!=='string'||!/^[\da-f]{24}$/.test(frame.channel))return
 if(!['open','message','close'].includes(frame.kind))return
 if(frame.kind==='message'&&!['hello','command','changed','permission','reply','directory','behavior','activate','memorySync'].includes(frame.message?.type))return
 return frame
}
function framed(v){
 const payload=Buffer.from(JSON.stringify(v),'utf8')
 if(payload.length>4_000_000)throw Error('连接消息过大。')
 const header=Buffer.alloc(4)
 header.writeUInt32LE(payload.length)
 return Buffer.concat([header,payload])
}
function linkedHost(install,deliver,disconnected){
 const child=spawn(install.host,['chrome-extension://'+install.id+'/'],{stdio:['pipe','pipe','ignore'],shell:false})
 let closed=false,remainder=Buffer.alloc(0)
 const close=()=>{
  if(closed)return
  closed=true
  child.stdin.end()
  const grace=setTimeout(()=>{if(child.exitCode==null&&!child.killed)child.kill('SIGTERM')},2500)
  grace.unref()
  disconnected()
 }
 child.on('error',close)
 child.once('exit',close)
 child.stdin.on('error',close)
 child.stdout.on('error',close)
 child.stdout.on('data',chunk=>{
  if(closed)return
  try{
   remainder=remainder.length?Buffer.concat([remainder,chunk]):chunk
   while(remainder.length>=4){
    const n=remainder.readUInt32LE(0)
    if(n===0||n>980000)return close()
    if(remainder.length<n+4)break
    const frame=JSON.parse(remainder.subarray(4,n+4).toString('utf8'))
    remainder=remainder.subarray(n+4)
    if(!['call','view','skillEvent','cancel','directory','incompatible'].includes(frame?.type))return close()
    deliver(frame)
   }
  }catch{close()}
 })
 return {send(v){
  if(closed||child.stdin.writableLength>8_000_000)return close()
  try{child.stdin.write(framed(v))}catch{close()}
 },close}
}

function workerAddress(install){
 if(!/^[a-p]{32}$/.test(install.id)||!/^[a-f0-9]{64}$/.test(install.workerRevision))throw Error('缺少扩展版本。')
 return 'chrome-extension://'+install.id+'/background.js?rev='+install.workerRevision
}
async function link(target,install){
 const expected=workerAddress(install)
 if(target.type()!=='service_worker'||target.url()!==expected)throw Error('扩展与工作进程不匹配。')
 const session=await target.createCDPSession()
 const channels=new Map()
 let closing=false,serial=Promise.resolve()
 const close=()=>{
  if(closing)return
  closing=true
  for(const host of channels.values())host.close()
  channels.clear()
  void session.detach().catch(()=>{})
 }
 try{
  await session.send('Runtime.enable')
  const group='relay-'+randomUUID()
  // Bind the extension's statically defined message entry point. All data is
  // carried as structured arguments, never interpolated as JavaScript.
  const attach=()=>session.send('Runtime.evaluate',{expression:'globalThis.relayDesktopDeliver',objectGroup:group})
  let receiver=await attach()
  for(let i=0;receiver.result.type==='undefined'&&i<20;i++){
   await delay(80)
   receiver=await attach()
  }
  if(receiver.result.type!=='function'||!receiver.result.objectId)throw Error('当前扩展尚未就绪。')
  const deliver=frame=>{
   if(closing)return
   serial=serial.then(async()=>{
    if(closing)return
    const answer=await session.send('Runtime.callFunctionOn',{
     objectId:receiver.result.objectId,functionDeclaration:'function(frame){this(frame)}',
     arguments:[{value:frame}],returnByValue:true,silent:true,
    })
    if(answer.exceptionDetails)throw Error('独立窗口连接中断。')
   }).catch(close)
  }
  session.on('Runtime.bindingCalled',evt=>{
   if(closing||evt.name!=='relayDesktopWrite')return
   const frame=channelMessage(evt.payload)
   if(!frame)return
   const {channel,kind}=frame
   const current=channels.get(channel)
   if(kind==='close')return current?.close()
   if(kind==='message')return current?current.send(frame.message):deliver({channel,kind:'close'})
   if(current)return
   if(channels.size>=14)return deliver({channel,kind:'close'})
   try{
    const child=linkedHost(install,message=>deliver({channel,kind:'message',message}),()=>{
     channels.delete(channel);deliver({channel,kind:'close'})
    })
    channels.set(channel,child)
   }catch{deliver({channel,kind:'close'})}
  })
  await session.send('Runtime.addBinding',{name:'relayDesktopWrite'})
  return close
 }catch(e){close();throw e}
}
export async function linkWorker(browser,initial,install){
 const workers=new Map()
 let closed=false
 const connect=async t=>{
  if(closed||t.type()!=='service_worker'||t.url()!==workerAddress(install)||workers.has(t))return
  const ready=link(t,install)
  workers.set(t,ready)
  try{await ready}catch(e){workers.delete(t);throw e}
 }
 const terminate=t=>{
  const pending=workers.get(t)
  workers.delete(t)
  void pending?.then(stop=>stop()).catch(()=>{})
 }
 const revive=t=>{void connect(t).catch(()=>{})}
 browser.on('targetcreated',revive)
 browser.on('targetdestroyed',terminate)
 const disconnect=()=>{
  if(closed)return
  closed=true
  browser.off('disconnected',disconnect)
  browser.off('targetcreated',revive)
  browser.off('targetdestroyed',terminate)
  for(const t of workers.keys())terminate(t)
 }
 browser.once('disconnected',disconnect)
 try{
  if(initial.type()!=='service_worker'||initial.url()!==workerAddress(install))throw Error('扩展版本与当前连接不符。')
  await connect(initial)
  return disconnect
 }catch(error){disconnect();throw error}
}
