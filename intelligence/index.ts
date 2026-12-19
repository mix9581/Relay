import {performance} from 'node:perf_hooks'
import type {Intelligence,ThinkInput,Thinking} from '../shared/protocol.js'
import {IntelligenceError,payload} from './contract.js'
import {catalog,decide,openThread,safeStop,type CatalogEntry,type Metrics} from './decision.js'
import {Connection} from './transport.js'

export {IntelligenceError} from './contract.js'

export interface IntelligenceOptions{
  /** Native host only. Never read executable paths or fees from web content. */
  codexPath?:string
  /** Set only with explicit opt-in. Priority may consume more plan allowance. */
  priority?:boolean
}
export interface LocalIntelligence extends Intelligence{
  capabilities(refresh?:boolean):Promise<CatalogEntry[]>
  stats():{issued:number;active:number;peak:number;succeeded:number;failed:number;tokens:number;recent:Metrics[]}
}
interface Session{connection:Connection;models:CatalogEntry[]}

function until<T>(operation:Promise<T>,signal:AbortSignal):Promise<T>{
  return new Promise((resolve,reject)=>{
    const stop=()=>reject(safeStop(signal))
    signal.addEventListener('abort',stop,{once:true})
    if(signal.aborted)stop()
    operation.then(value=>{signal.removeEventListener('abort',stop);resolve(value)},
      reason=>{signal.removeEventListener('abort',stop);reject(reason)})
  })
}

/** One owned stdio process per local client. Every decision uses a new, isolated ephemeral thread. */
export function createIntelligence(options:IntelligenceOptions={}):LocalIntelligence{
  let closed=false
  let active:Connection|undefined
  let starting:Promise<Session>|undefined
  const latest:Metrics[]=[]
  const counters={issued:0,active:0,peak:0,succeeded:0,failed:0,tokens:0}

  async function start():Promise<Session>{
    const connection=new Connection(options.codexPath)
    active=connection
    try{
      await connection.initialize()
      const models=await catalog(connection)
      // Probe the actual host policy, not its version string. No page data is attached.
      const id=await openThread(connection,models[0].name,'default')
      await connection.release(id)
      if(closed||connection.closed)throw new IntelligenceError('closed')
      return {connection,models}
    }catch(error){void connection.close();throw error}
  }
  async function session(){
    if(closed)throw new IntelligenceError('closed')
    if(!starting||active?.closed)starting=start()
    const current=starting
    try{return await current}catch(error){
      if(current===starting)starting=undefined
      throw error instanceof IntelligenceError?error:new IntelligenceError('transport')
    }
  }
  async function available(refresh=false){
    const current=await session()
    if(refresh)current.models=await catalog(current.connection)
    return current.models
  }
  async function think(input:ThinkInput):Promise<Thinking>{
    if(closed)throw new IntelligenceError('closed')
    if(input?.signal?.aborted)throw new IntelligenceError('stopped')
    const {parts,shape}=payload(input)
    const {model,effort}=input
    const timerSignal=new AbortController()
    const timer=setTimeout(()=>timerSignal.abort(new IntelligenceError('timeout')),Math.min(input.timeoutMs??32_000,180_000))
    const signal=input.signal?AbortSignal.any([input.signal,timerSignal.signal]):timerSignal.signal
    const metrics:Metrics={
      model:'',effort:'',tier:'default',image:parts.length===2,issuedAt:performance.now(),deniedCalls:0,status:'pending',
    }
    counters.issued++
    counters.active++
    counters.peak=Math.max(counters.peak,counters.active)
    try{
      const {connection,models}=await until(session(),signal)
      const choice=model?models.find(x=>x.name===model):models[0]
      if(!choice||metrics.image&&!choice.image)throw new IntelligenceError('unsupported')
      metrics.model=choice.name
      metrics.effort=effort??(['low','medium','high'].find(e=>choice.efforts.includes(e))??'low')
      if(!choice.efforts.includes(metrics.effort))throw new IntelligenceError('unsupported')
      if(options.priority&&choice.fast)metrics.tier='priority'
      if(signal.aborted)throw safeStop(signal)
      const opening=openThread(connection,metrics.model,metrics.tier)
      let threadId:string
      try{threadId=await until(opening,signal)}
      catch(cause){
        void opening.then(id=>connection.release(id),()=>{})
        throw cause
      }
      const data=await decide(connection,threadId,metrics,parts,shape,signal)
      metrics.status='completed'
      counters.succeeded++
      return {data,model:metrics.model,elapsedMs:Math.round(performance.now()-metrics.issuedAt),tokens:metrics.tokens,thread:metrics.thread}
    }catch(cause){
      counters.failed++
      const error=cause instanceof IntelligenceError?cause:new IntelligenceError('inference')
      metrics.status=error.code
      throw error
    }finally{
      clearTimeout(timer)
      counters.active--
      counters.tokens+=metrics.tokens??0
      metrics.finishedAt??=performance.now()
      latest.push(metrics)
      if(latest.length>128)latest.shift()
    }
  }
  return {
    async capabilities(refresh=false){
      return (await available(refresh)).map(model=>({...model,efforts:[...model.efforts]}))
    },
    async models(refresh=false){
      return (await available(refresh)).map(x=>x.name)
    },
    think,
    stats(){return {...counters,recent:latest.map(m=>({...m}))}},
    async close(){
      closed=true
      if(active)await active.close()
    },
  }
}
