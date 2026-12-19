import {spawn,type ChildProcess} from 'node:child_process'
import {accessSync,constants,mkdtempSync,realpathSync,rmdirSync} from 'node:fs'
import {isAbsolute,join} from 'node:path'
import {tmpdir} from 'node:os'
import {IntelligenceError,record,type Packet} from './contract.js'

interface Pending {
  resolve:(data:Packet)=>void
  reject:(error:Error)=>void
  deadline:ReturnType<typeof setTimeout>
}
interface Observer {
  receive:(method:string,data:Packet)=>void
  stop:(error:IntelligenceError)=>void
}

function executable(override?:string){
  const candidates=override?[override]:[
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
    '/Applications/Codex.app/Contents/Resources/codex-cli/bin/codex',
    '/Applications/Codex.app/Contents/Resources/codex',
    '/opt/homebrew/bin/codex','/usr/local/bin/codex',
  ]
  for(const path of candidates){
    if(!isAbsolute(path))continue
    try{accessSync(path,constants.X_OK);return path}catch{continue}
  }
  throw new IntelligenceError('unavailable')
}

// Use native Codex authentication. Never forward the host's API keys, browser state,
// debugger, proxy credentials, workspace roots, or arbitrary environment variables.
function environment(){
  return Object.fromEntries(['HOME','PATH','USER','LOGNAME','LANG','LC_ALL','TMPDIR','SHELL']
    .flatMap(k=>process.env[k]?[[k,process.env[k]!]]:[]))
}

/** Each ephemeral thread gets its own listener. The only shared resource is stdio. */
export class Connection {
  readonly cwd:string
  readonly #child:ChildProcess
  readonly #pending=new Map<number,Pending>()
  readonly #observers=new Map<string,Observer>()
  readonly #ended:Promise<void>
  #sequence=0
  #closed=false
  #partial=''
  #cleanup?:ReturnType<typeof setTimeout>
  get closed(){return this.#closed}

  constructor(path?:string){
    const bin=executable(path)
    this.cwd=realpathSync(mkdtempSync(join(tmpdir(),'relay-codex-')))
    let child:ChildProcess
    try{
      child=spawn(bin,['app-server','--listen','stdio://'],{
        cwd:this.cwd,env:environment(),stdio:['pipe','pipe','ignore'],windowsHide:true,
      })
    }catch{
      this.#removeEmpty()
      throw new IntelligenceError('unavailable')
    }
    this.#child=child
    this.#ended=new Promise<void>(resolve=>{
      child.once('close',()=>{
        this.#finish(new IntelligenceError('transport'))
        clearTimeout(this.#cleanup)
        this.#removeEmpty()
        resolve()
      })
    })
    child.once('error',()=>this.#finish(new IntelligenceError('unavailable')))
    child.stdin!.once('error',()=>this.#finish(new IntelligenceError('transport')))
    child.stdout!.once('error',()=>this.#finish(new IntelligenceError('transport')))
    child.stdout!.setEncoding('utf8').on('data',(chunk:string)=>this.#process(chunk))
  }
  #removeEmpty(){
    try{rmdirSync(this.cwd)}catch{/* Never recursively remove files created by someone else. */}
  }
  #process(chunk:string){
    if(this.#closed)return
    this.#partial+=chunk
    if(this.#partial.length>8_000_000)return this.#finish(new IntelligenceError('protocol'))
    let at=-1
    while(!this.#closed&&(at=this.#partial.indexOf('\n'))!==-1){
      const line=this.#partial.slice(0,at)
      this.#partial=this.#partial.slice(at+1)
      if(!line.trim())continue
      try{this.#dispatch(record(JSON.parse(line)))}catch{this.#finish(new IntelligenceError('protocol'))}
    }
  }
  #dispatch(message:Packet){
    const {id,method}=message
    if(id!==undefined&&typeof method==='string'){
      // No server-to-client operation, approval, command or dynamic tool can be granted.
      this.#write({id,error:{code:-32601,message:'Unsupported'}})
      this.#finish(new IntelligenceError('isolated'))
      return
    }
    if(typeof id==='number'){
      const slot=this.#pending.get(id)
      if(!slot)return
      this.#pending.delete(id)
      clearTimeout(slot.deadline)
      if(message.error){
        const code=record(message.error).code
        slot.reject(new IntelligenceError(code===-32602||code===-32601?'protocol':'inference'))
      }else slot.resolve(record(message.result))
      return
    }
    const params=record(message.params)
    if(typeof method==='string'&&typeof params.threadId==='string'){
      this.#observers.get(params.threadId)?.receive(method,params)
    }
  }
  #write(message:Packet){
    if(this.#closed||!this.#child.stdin?.writable)throw new IntelligenceError('transport')
    this.#child.stdin.write(JSON.stringify(message)+'\n')
  }
  #finish(error:IntelligenceError){
    if(this.#closed)return
    this.#closed=true
    this.#partial=''
    for(const slot of this.#pending.values()){
      clearTimeout(slot.deadline)
      slot.reject(error)
    }
    this.#pending.clear()
    for(const observer of this.#observers.values())observer.stop(error)
    this.#observers.clear()
    const child=this.#child
    child.stdin?.end()
    if(child.pid&&child.exitCode===null&&child.signalCode===null){
      child.kill('SIGTERM')
      this.#cleanup=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL')},1_500)
      this.#cleanup.unref()
    }
  }
  request(method:string,params:Packet={},timeoutMs=20_000):Promise<Packet>{
    return new Promise((resolve,reject)=>{
      if(this.#closed){reject(new IntelligenceError('closed'));return}
      const id=++this.#sequence
      const deadline=setTimeout(()=>{
        // A lost response to thread/start would leave a thread without an owner.
        this.#finish(new IntelligenceError('timeout'))
      },timeoutMs)
      this.#pending.set(id,{resolve,reject,deadline})
      try{this.#write({id,method,params})}catch{this.#finish(new IntelligenceError('transport'))}
    })
  }
  async initialize(){
    await this.request('initialize',{
      clientInfo:{name:'relay_single_user',title:'Relay',version:'0.2.0'},
      capabilities:{experimentalApi:true},
    })
    this.#write({method:'initialized'})
    const auth=await this.request('getAuthStatus',{includeToken:false,refreshToken:false})
    if(auth.authMethod!=='chatgpt')throw new IntelligenceError('auth')
  }
  watch(threadId:string,observer:Observer){
    if(this.#closed)throw new IntelligenceError('closed')
    if(this.#observers.has(threadId))throw new IntelligenceError('isolated')
    this.#observers.set(threadId,observer)
  }
  async release(threadId:string,interruptTurn?:string){
    this.#observers.delete(threadId)
    if(this.#closed)return
    if(interruptTurn){
      await this.request('turn/interrupt',{threadId,turnId:interruptTurn},4_000).catch(()=>{})
    }
    await this.request('thread/unsubscribe',{threadId},4_000).catch(()=>{})
  }
  close(){
    this.#finish(new IntelligenceError('closed'))
    return this.#ended
  }
}
