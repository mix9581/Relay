import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {privateRoute,webURL} from '../shared/policy.js'
import {difficulties,methods,results,topics,type InsightAction,type InsightInput,type InsightRank,
 type LocalEvent,type LocalInsights} from '../shared/insights.js'

const days=30,minute=60_000,retention=days*1440*minute
const previewLifetime=30*minute
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const kinds=new Set(['open','interact','filled','selected','invalid','back','ask'])
type Action=Exclude<InsightAction,'close'>
type Details=Omit<LocalEvent,'page'|'context'|'at'>

// Reports keep minute precision. Only a holder of the unsaved case ID can
// recover the fraction of the minute while a preview is still open.
function sealOffset(key:Buffer,at:number){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
 const offset=Buffer.alloc(2)
 offset.writeUInt16BE(at%minute)
 return Buffer.concat([iv,cipher.update(offset),cipher.final(),cipher.getAuthTag()]).toString('base64')
}
function previewTime(key:Buffer,first:LocalEvent,data:string){
 try{
  const {offset}=JSON.parse(data)
  if(offset===undefined)return first.at // Older records only have the minute.
  if(typeof offset!=='string')return
  const bytes=Buffer.from(offset,'base64')
  if(bytes.length!==30)return
  const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
  cipher.setAuthTag(bytes.subarray(14))
  const ms=Buffer.concat([cipher.update(bytes.subarray(12,14)),cipher.final()]).readUInt16BE()
  if(ms<minute)return first.at+ms
 }catch{return}
}

/** Reconstruct from a fixed vocabulary both before writing and after reading.
 * Never serialize the request object, labels, model replies, or field values. */
function details({intent,difficulty,method,outcome,tag,corrections}:Details):Details|undefined{
 if(!topics.includes(intent)||!difficulties.includes(difficulty)||!methods.includes(method)||!results.includes(outcome))return
 if(method==='shortcut'&&(intent!=='document'||outcome!=='preview'||tag?.kind!=='skill'||corrections!==undefined))return
 if(outcome==='entryOnly'&&method!=='question')return
 if(outcome==='verified'&&method!=='run'&&method!=='guide')return
 const result:Details={intent,difficulty,method,outcome}
 if(tag!==undefined){
  if(!tag||typeof tag.id!=='string'||!(
    tag.kind==='skill'&&/^[a-f0-9]{20}$/.test(tag.id)||
    tag.kind==='service'&&/^[a-f0-9]{24}$/.test(tag.id)))return
  result.tag={kind:tag.kind,id:tag.id}
 }
 if(corrections!==undefined){
  if(!Number.isSafeInteger(corrections)||corrections<0||corrections>999)return
  result.corrections=corrections
 }
 return result
}
function decode(data:unknown,at:unknown,now:number):LocalEvent|undefined{
 if(typeof data!=='string'||data.length>600||typeof at!=='number'||at%minute!==0||at<=now-retention||at>now)return
 try{
  const record:LocalEvent=JSON.parse(data)
  const {context,page}=record
  if(!Array.isArray(context)||context.length>5||!context.every(k=>kinds.has(k))||
    typeof page!=='string'||!/^(?:home|page-[a-f0-9]{8})$/.test(page))return
  const fields=details(record)
  if(fields)return {...fields,at,page,context}
 }catch{return}
}
function ranks(events:LocalEvent[],shortcuts:boolean){
 const groups=new Map<string,InsightRank>()
 for(const {intent,difficulty,outcome,tag} of events){
  if(shortcuts&&!tag)continue
  const action=intent==='metrics'||intent==='export'?intent:''
  const key=shortcuts?tag!.kind+tag!.id+'|'+action:intent+'|'+difficulty
  let rank=groups.get(key)
  if(!rank){
   rank={intent,difficulty,count:0,verified:0,...(shortcuts?{tag}:{})}
   groups.set(key,rank)
  }
  rank.count++
  if(outcome==='verified')rank.verified++
 }
 // Newest event breaks ties, so recent issues surface first.
 return [...groups.values()].sort((a,b)=>b.count-a.count)
}

/** Local consent and retention are independent of both website and model access. */
export class SupportLog{
 private key?:Uint8Array
 constructor(private db:DatabaseSync,private profile:string){
  try{
   db.exec(`
    CREATE TABLE IF NOT EXISTS support_key (id INTEGER PRIMARY KEY CHECK(id=1),secret BLOB NOT NULL);
    INSERT OR IGNORE INTO support_key VALUES(1,randomblob(32));
    CREATE TABLE IF NOT EXISTS support_consent (ticket INTEGER PRIMARY KEY AUTOINCREMENT,scope TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS support_events (id INTEGER PRIMARY KEY,scope TEXT NOT NULL,at INTEGER NOT NULL,data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS support_recent ON support_events(scope,at DESC,id DESC);
    CREATE INDEX IF NOT EXISTS support_expiry ON support_events(at);
   `)
   const value=db.prepare('SELECT secret FROM support_key WHERE id=1').get()?.secret
   if(value instanceof Uint8Array&&value.length===32)this.key=value
   this.prune(Date.now())
  }catch{/* Service assistance must also work without metrics. */}
 }
 private hash(...parts:(number|string)[]){
  return createHmac('sha256',this.key!).update(JSON.stringify(parts)).digest('hex')
 }
 private scope(origin:string){
  if(!this.key||typeof origin!=='string'||webURL(origin).origin!==origin)throw new Error()
  return this.hash('site',this.profile,origin)
 }
 private prune(now:number){
  this.db.prepare('DELETE FROM support_events WHERE at<=?').run(now-retention)
 }
 private current(scope:string){
  const value=this.db.prepare('SELECT ticket FROM support_consent WHERE scope=?').get(scope)?.ticket
  if(typeof value==='number'&&Number.isSafeInteger(value)&&value>0)return value
 }
 ticket(origin:string){
  try{return this.current(this.scope(origin))}catch{return}
 }
 private transaction<T>(work:()=>T):T{
  this.db.exec('BEGIN IMMEDIATE')
  try{
   const result=work()
   this.db.exec('COMMIT')
   return result
  }catch(e){this.db.exec('ROLLBACK');throw e}
 }
 record(origin:string,ticket:number,input:InsightInput,caseId?:string,confirmedAt?:number){
  try{
   if(!Number.isSafeInteger(ticket)||ticket<1)return
   const scope=this.scope(origin),fields=details(input)
   if(!fields||typeof input.page!=='string'||!Array.isArray(input.context))return
   const path=input.page
   if(!path||path.startsWith('//')||/[\p{Cc}\\]/u.test(path))return
   const url=webURL(path.startsWith('/')?origin+path:path)
   if(url.origin!==origin||privateRoute(url.href))return
   const page=url.pathname==='/'?'home':'page-'+this.hash('path',scope,ticket,url.pathname).slice(0,8)
   const context=Array.from(input.context.slice(-5),item=>item.kind)
   if(!context.every(k=>kinds.has(k)))return
   const preview=(fields.method==='question'||fields.method==='shortcut')&&fields.outcome==='preview'
   const final=(fields.method==='run'||fields.method==='guide')&&['verified','stopped','unconfirmed'].includes(fields.outcome)
   const pending=(preview||final)&&fields.tag?.kind==='skill'&&typeof caseId==='string'&&uuid.test(caseId)?
    this.hash('preview',scope,ticket,fields.tag.id,caseId.toLowerCase()).slice(0,32):undefined
   this.transaction(()=>{
    // Consent, matching and the write are serialized even across native hosts.
    if(ticket!==this.current(scope))return
    const now=Date.now()
    this.prune(now)
    let offset:string|undefined
    if(pending){
     const gesture=final?confirmedAt??now:now
     if(!Number.isSafeInteger(gesture)||gesture>now)return
     const key=Buffer.from(this.hash('preview-time',pending,caseId!.toLowerCase()),'hex')
     // Only open previews carry the private lookup key. Repeated previews
     // keep the first gesture and never extend its lifetime.
     const row=this.db.prepare(`SELECT id,at,data FROM support_events WHERE scope=? AND at>=? AND at<=?
       AND CASE WHEN json_valid(data) THEN json_extract(data,'$.pending') END=?
       ORDER BY at DESC,id DESC LIMIT 1`).get(scope,Math.floor(gesture/minute)*minute-previewLifetime,gesture,pending)
     const first=row&&decode(row.data,row.at,now)
     const at=row&&first&&previewTime(key,first,String(row.data))
     if(row&&at!==undefined&&gesture>=at&&gesture-at<previewLifetime&&
        (first?.method==='question'||first?.method==='shortcut')&&first.outcome==='preview'&&first.tag?.kind==='skill'&&first.tag.id===fields.tag?.id){
      if(preview)return
      const {difficulty,page,context}=first
      const intent=first.intent==='metrics'&&fields.intent==='export'&&fields.method==='run'?'export':first.intent
      this.db.prepare('UPDATE support_events SET data=? WHERE id=? AND scope=?')
       .run(JSON.stringify({...fields,intent,difficulty,page,context}),row.id,scope)
      return
     }
     if(preview)offset=sealOffset(key,now)
    }
    const data=JSON.stringify({...fields,page,context,pending:preview?pending:undefined,offset})
    this.db.prepare('INSERT INTO support_events(scope,at,data) VALUES(?,?,?)')
     .run(scope,Math.floor(now/minute)*minute,data)
    this.db.prepare(`DELETE FROM support_events WHERE id IN (
      SELECT id FROM support_events WHERE scope=? ORDER BY at DESC,id DESC LIMIT -1 OFFSET 300)`).run(scope)
   })
  }catch{/* Never interrupt a user's task for an analytics failure. */}
 }
 report(origin:string,action:Action='open'):LocalInsights{
  try{
   const scope=this.scope(origin)
   return this.transaction(()=>{
    const now=Date.now()
    this.prune(now)
    const wasEnabled=this.current(scope)!==undefined
    if(action==='clear')this.db.prepare('DELETE FROM support_events WHERE scope=?').run(scope)
    if(action==='disable'||action==='clear')this.db.prepare('DELETE FROM support_consent WHERE scope=?').run(scope)
    // AUTOINCREMENT never reuses a deleted ticket. Clearing while enabled
    // keeps consent but discards any requests that began before the clear.
    if(action==='enable'&&!wasEnabled||action==='clear'&&wasEnabled)
     this.db.prepare('INSERT INTO support_consent(scope) VALUES(?)').run(scope)
    const rows=this.db.prepare('SELECT at,data FROM support_events WHERE scope=? ORDER BY at DESC,id DESC LIMIT 300').all(scope)
    const events=rows.map(row=>decode(row.data,row.at,now)).filter((v):v is LocalEvent=>!!v)
    return {schema:1,source:'local',enabled:this.current(scope)!==undefined,total:events.length,days,
     events:events.slice(0,24),frequent:ranks(events,false),recommendations:ranks(events,true).slice(0,3)}
   })
  }catch{throw new Error('本机服务记录暂时不可用，请稍后重试。')}
 }
}
