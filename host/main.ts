
import {appendFileSync} from 'node:fs'
import {isAbsolute,join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {IsolatedPractice} from './isolated.js'
import {createIntelligence} from '../intelligence/index.js'
import {Store} from './store.js'
import {Bridge,encode,Receiver} from './bridge.js'
import {Controller} from './controller.js'
import type {Experience} from '../core/types.js'

process.umask(0o077)
const root=process.env.RELAY_HOME
const ext=process.env.RELAY_EXTENSION
if(!root||!isAbsolute(root)||!ext||!/^[a-p]{32}$/.test(ext)||process.argv[2]!=='chrome-extension://'+ext+'/')process.exit(64)
const trace=process.env.RELAY_DIAGNOSTICS==='1'?join(root,'audit.jsonl'):undefined
const audit:Experience['audit']=(event,data)=>{
 if(!trace)return
 try{appendFileSync(trace,JSON.stringify({event,at:Date.now(),pid:process.pid,...data})+'\n',{mode:0o600})}catch{}
}
const profile=process.env.RELAY_PROFILE||'default'
let db:Store|undefined
function openDb(installation?:string){
 const scope=profile==='daily'&&installation&&/^[a-f0-9]{24}$/.test(installation)?profile+'-'+installation:profile
 return new Store(root!,process.env.RELAY_SANDBOX==='1'?'lab:'+scope:process.env.RELAY_DEVELOPMENT==='1'?'dev:'+scope:scope)
}
const ai=createIntelligence()
let closing=false
let controller:Controller|undefined
let practice:IsolatedPractice|undefined
const bridge=new Bridge(frame=>{
 if(!closing&&!process.stdout.destroyed)process.stdout.write(encode(frame))
})
async function shutdown(code=0){
 if(closing)return
 closing=true
 controller?.close()
 process.stdin.pause()
 audit('disconnected',{code})
 try{db?.close()}catch{}
 const timer=setTimeout(()=>process.exit(code),8500)
 timer.unref()
 await Promise.allSettled([ai.close(),practice?.close()])
 process.exit(code)
}
const companionBuild=process.env.RELAY_UI_BUILD
let incompatible=false
const receiver=new Receiver(frame=>{
 if(closing||incompatible)return
 if((frame.type==='hello'||frame.type==='directory')&&companionBuild&&frame.build!==companionBuild){
  incompatible=true
  // Older clients do not recognize the new reply. Let them see a real
  // disconnect once the response has drained, even if they keep stdin open.
  process.stdout.write(encode({type:'incompatible'}),()=>void shutdown())
  return
 }
 if(frame.type==='directory'&&!controller){
  const directory=openDb()
  try{
   if(frame.manuals!==undefined)bridge.send({type:'directory',entries:[],manuals:directory.manuals(frame.manuals)})
   else bridge.send({type:'directory',entries:directory.directory()})
  }finally{directory.close()}
  return
 }
 if(frame.type==='hello'&&!controller){
  db=openDb(frame.installation)
  const kind=profile==='ego'?'ego':'chrome'
  const executable=kind==='ego'?'/Applications/ego lite.app/Contents/MacOS/ego lite':'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  practice=new IsolatedPractice({origin:new URL(frame.url).origin,extension:ext,dir:dirname(fileURLToPath(import.meta.url)),kind,executable,audit})
  // Only an explicitly isolated development profile may exercise the extension's own
  // background tab adapter. Personal profiles keep their separate anonymous browser.
  const training:Experience['browser']=process.env.RELAY_SANDBOX==='1'&&profile==='chrome'&&trace?
   (req,signal)=>bridge.request(req,signal):practice.request
  controller=new Controller(frame,bridge,db,ai,audit,training)
  return
 }
 if(!controller)throw Error('handshake')
 switch(frame.type){
  case 'activate':controller.activate();return
  case 'memorySync':controller.syncMemory(frame.memoryId);return
  case 'behavior':case 'changed':case 'permission':controller.event(frame);return
  case 'reply':bridge.handle(frame);return
  case 'command':void controller.handle(frame.command,frame.memoryId);return
  default:throw Error('unsupported')
 }
})
process.stdin.on('data',(chunk:Buffer)=>{
 try{receiver.append(chunk)}catch{void shutdown(65)}
})
for(const stream of [process.stdin,process.stdout])stream.on('error',()=>void shutdown(66))
process.stdin.once('end',()=>void shutdown())
process.on('uncaughtException',()=>void shutdown(70))
process.on('unhandledRejection',()=>void shutdown(71))
for(const s of ['SIGINT','SIGHUP','SIGTERM'] as const)process.once(s,()=>void shutdown())
