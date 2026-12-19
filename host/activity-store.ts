import {helpJourneys} from './help-journeys.js'
import {createHmac} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {privateRoute,webURL} from '../shared/policy.js'
import {activities,facets,signals,type Activity,type ActivityEvent,type ActivityReport,type Actor,
 type ActivityHistory,type HelpRow,type Behavior,type Bottleneck,type Facet,type FlowRow,type Frequency,type LinkCount,type LocalRatingRow,type MemoryAction} from '../shared/activity.js'

const days=120,minute=60_000,retention=days*1440*minute,limit=3000
const localPath='/local-support'
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const alias=/^[a-f0-9]{32}$/
const starts=new Set(['select','fill','attempt','invalid','retry'])
const delegated=new Set(['attempt','verified','failed','unconfirmed','review'])

function allowed({activity,facet,kind}:Behavior,actor:Actor){
 return typeof activity==='string'&&Object.hasOwn(activities,activity)&&
  typeof facet==='string'&&Object.hasOwn(facets,facet)&&signals.includes(kind)&&
  (actor==='person'&&kind!=='verified'||actor==='assistant'&&delegated.has(kind))
}
type StoredEvent=ActivityEvent&{case_key:string|null}
function valid(row:unknown,now:number):row is StoredEvent{
 const e=row as StoredEvent
 return Number.isSafeInteger(e.at)&&e.at>now-retention&&e.at<=now&&e.at%minute===0&&
  (e.case_key===null||typeof e.case_key==='string'&&alias.test(e.case_key))&&
  typeof e.page==='string'&&alias.test(e.page)&&typeof e.session==='string'&&alias.test(e.session)&&allowed(e,e.actor)
}
function needsAttempt(actor:Actor,kind:Behavior['kind']){
 return actor==='assistant'?kind!=='attempt':kind==='complete'
}

type Journey={
 activity:Activity
 personPages:Set<string>
 assistantAttempt?:boolean
 start?:number
 success?:number
 helped:boolean
 events:ActivityEvent[]
 last:number
 status:'verified'|'review'|'left'|'unknown'
 exit?:Facet
 steps:Map<Facet,Set<Behavior['kind']>>
}
type Visit={tasks:Map<string|null,Journey>;previous:Journey[];requested:boolean;credited:boolean;completed:boolean}
type ActivitySnapshot={report:ActivityReport;habits:Frequency[]}

// The period picker alone does not distinguish filtering from exporting. Only a later
// attempt in the same case can clarify that request. The original stored rows never change.
function attributePeriodHelp(events:StoredEvent[]){
 const pending=new Map<string,StoredEvent[]>()
 const edits=new Map<string,StoredEvent[]>()
 for(const event of events){
  const {session,case_key:caseKey,activity,facet,kind}=event
  const period=activity==='data'&&facet==='period'
  const previous=edits.get(session)
  const samePage=previous?.at(-1)?.page===event.page?previous:undefined
  if(!caseKey&&period&&event.actor==='person'&&['open','select','invalid','retry','dwell'].includes(kind)){
   const group=samePage??[]
   group.push(event)
   edits.set(session,group)
   continue
  }
  // A question can only claim the immediately preceding edits on this page.
  // Do not borrow an earlier attempt, a different task or a second case.
  edits.delete(session)
  if(!caseKey)continue
  const key=session+'/'+caseKey
  if(kind==='attempt'){
   if(activity==='report')for(const prior of pending.get(key)??[]){
    prior.activity='report'
    prior.case_key=caseKey
   }
   pending.delete(key)
  }else if(kind==='help'&&event.actor==='person'&&(period||activity==='report'&&facet==='format')){
   if(!pending.has(key))pending.set(key,samePage??[])
   if(period)pending.get(key)!.push(event)
  }else if(period&&kind==='handoff')pending.get(key)?.push(event)
 }
}

// A new edit after completion starts a separate unlinked journey. A confirmed case
// can include preceding page edits, but cannot inherit another request or result.
function summarize(events:StoredEvent[],enabled:boolean):ActivitySnapshot{
 attributePeriodHelp(events)
 const sessions=new Map<string,Map<Activity,Visit>>()
 const outcomes=new Map<Activity,FlowRow>()
 const requests=new Map<Activity,HelpRow>(),helpSessions=new Set<string>()
 const history=new Map<number,ActivityHistory>()
 const obstacles=new Map<string,Bottleneck>()
 const completions=new Map<Activity,ActivityEvent[]>()
 const pairs=new Map<string,LinkCount>()
 const retained:ActivityEvent[]=[],related:StoredEvent[]=[]
 for(const {case_key:caseKey,...event} of events){
  const {session,actor,activity,facet,kind,page}=event
  let visits=sessions.get(session)
  if(!visits)sessions.set(session,visits=new Map())
  let visit=visits.get(activity)
  if(!visit)visits.set(activity,visit={tasks:new Map(),previous:[],requested:false,credited:false,completed:false})
  const {tasks}=visit
  let task=tasks.get(caseKey)
  // Every edit invalidates prior personal attempts, including inside a help case.
  if(actor==='person'&&(kind==='select'||kind==='fill')){
   if(!caseKey&&task?.success!==undefined){
    visit.previous.push(task)
    task=undefined
   }else task?.personPages.clear()
  }
  // A result needs a surviving attempt for this journey and, for a person, this page.
  if(needsAttempt(actor,kind)&&!(actor==='person'?task?.personPages.has(page):task?.assistantAttempt))continue
  const index=retained.push(event)-1
  related.push({...event,case_key:caseKey})
  if(!task&&caseKey&&(kind==='help'||kind==='attempt')){
   const prior=tasks.get(null)
   if(prior?.events.at(-1)?.page===page&&prior.events.every(e=>e.actor==='person'&&
    !['help','handoff','attempt','leave','cancel','review'].includes(e.kind))){
    tasks.delete(null)
    tasks.set(caseKey,task=prior)
   }
  }
  if(!task)tasks.set(caseKey,task={activity,personPages:new Set(),steps:new Map(),helped:false,status:'unknown',events:[],last:index})
  if(kind==='attempt'){
   if(actor==='person')task.personPages.add(page)
   else task.assistantAttempt=true
  }
  // Help remains countable even without an attempt or after an earlier completed task.
  if(kind==='help'||kind==='handoff'){
   let row=requests.get(activity)
   if(!row)requests.set(activity,row={activity,requests:0,handoffs:0,sessions:0,afterHelp:0,afterHelpPerson:0,afterHelpAssistant:0})
   if(kind==='help'){
    row.requests++
    helpSessions.add(session)
    if(!visit.requested){row.sessions++;visit.requested=true}
   }else row.handoffs++
  }
  if(task.success!==undefined)continue
  if(kind==='help')task.helped=true
  task.last=index
  task.events.push(event)
  let step=task.steps.get(facet)
  if(!step)task.steps.set(facet,step=new Set())
  step.add(kind)
  if(starts.has(kind)){
   task.start??=index
   task.status='unknown'
   task.exit=undefined
  }
  if(kind==='complete'||kind==='verified'){
   task.status='verified'
   task.success=index
   // First completion order, including concurrent cases in the same minute.
   if(!visit.completed){
    visit.completed=true
    let done=completions.get(activity)
    if(!done)completions.set(activity,done=[])
    done.push(event)
   }
   if(task.helped&&!visit.credited){
    visit.credited=true
    const row=requests.get(activity)!
    row.afterHelp++
    row[actor==='person'?'afterHelpPerson':'afterHelpAssistant']++
   }
  }else if(kind==='review')task.status='review'
  else if(kind==='failed'||kind==='unconfirmed')task.status='unknown'
  else if(kind==='cancel'||kind==='leave'){
   task.status='left'
   task.exit=facet
  }
 }
 for(const visits of sessions.values()){
  const attempts=[...visits.values()].flatMap(v=>[...v.previous,...v.tasks.values()]).filter(t=>t.start!==undefined).sort((a,b)=>a.start!-b.start!)
  for(const {activity,success,status,helped,steps,exit,events,last} of attempts){
   let flow=outcomes.get(activity)
   if(!flow)outcomes.set(activity,flow={activity,started:0,helped:0,verified:0,review:0,unknown:0,left:0,
    person:0,assistant:0,afterHelp:0,afterHelpPerson:0,afterHelpAssistant:0})
   flow.started++
   flow[status]++
   if(helped)flow.helped++
   const issues:Facet[]=[]
   for(const [facet,kinds] of steps){
    const key=activity+'/'+facet
    let row=obstacles.get(key)
    if(!row)obstacles.set(key,row={activity,facet,reached:0,invalid:0,stalled:0,helped:0,left:0})
    row.reached++
    if(kinds.has('help'))row.helped++
    if(kinds.has('invalid')||kinds.has('failed')||kinds.has('dwell')||kinds.has('back')||kinds.has('retry'))issues.push(facet)
    if(kinds.has('invalid')||kinds.has('failed'))row.invalid++
    if(kinds.has('dwell')||kinds.has('back')||kinds.has('retry'))row.stalled++
    if(status==='left'&&exit===facet)row.left++
   }
   const source=success===undefined?undefined:retained[success].actor
   const sample=events.length<=24?events:[events[0],...events.slice(-23)]
   history.set(last,{activity,status,by:source,helped,count:events.length,issues,
    events:sample.map(({actor,facet,kind,at,page})=>({actor,facet,kind,at,page:page.slice(0,8)}))})
   if(success===undefined||!source)continue
   flow[source]++
   if(helped){
    flow.afterHelp++
    flow[source==='person'?'afterHelpPerson':'afterHelpAssistant']++
   }
   const at=retained[success].at
   const next=attempts.find(t=>t.start!>success)
   if(!next||next.activity===activity||retained[next.start!].at-at>30*minute)continue
   const key=activity+'/'+next.activity
   let pair=pairs.get(key)
   if(!pair)pairs.set(key,pair={first:activity,next:next.activity,count:0,total:0})
   pair.count++
  }
 }
 const frequent:Frequency[]=[]
 for(const [activity,done] of completions){
  const times=done.map(e=>e.at)
  const dates=times.map(at=>new Date(at))
  const dayCount=new Set(dates.map(d=>d.toDateString())).size
  if(times.length<3||dayCount<2)continue
  const months=new Set(dates.map(d=>d.getFullYear()*12+d.getMonth()))
  const periodic=[...months].some(m=>months.has(m-1)&&months.has(m-2))
  const assistant=done.filter(e=>e.actor==='assistant').length,person=done.length-assistant
  frequent.push({activity,person,assistant,count:times.length,days:dayCount,last:Math.max(...times),months:months.size,periodic})
 }
 for(const pair of pairs.values())pair.total=outcomes.get(pair.first)!.verified
 const byActivity=[...requests.values()].sort((a,b)=>b.requests-a.requests||b.handoffs-a.handoffs)
 const help={sessions:helpSessions.size,requests:byActivity.reduce((n,r)=>n+r.requests,0),
  handoffs:byActivity.reduce((n,r)=>n+r.handoffs,0),byActivity}
 frequent.sort((a,b)=>b.count-a.count||b.last-a.last)
 const journeys=helpJourneys(related)
 const report:ActivityReport={enabled,days,count:retained.length,help,...(journeys.length?{journeys}:{}),frequent:frequent.slice(0,3),
  history:[...history.keys()].sort((a,b)=>b-a).slice(0,12).map(index=>history.get(index)!),
  flows:[...outcomes.values()].sort((a,b)=>b.started-a.started),
  bottlenecks:[...obstacles.values()].filter(r=>r.invalid||r.stalled||r.helped||r.left)
   .sort((a,b)=>b.helped-a.helped||b.left-a.left||b.invalid-a.invalid||b.stalled-a.stalled),
  links:[...pairs.values()].sort((a,b)=>b.count-a.count),recent:retained.slice(-24).reverse()}
 // Keep the full ranking on the host for matching against the currently available tasks.
 return {report,habits:enabled?frequent:[]}
}

export class ActivityStore{
 private key?:Uint8Array
 constructor(private db:DatabaseSync,private profile:string){
  try{
   db.exec(`
    CREATE TABLE IF NOT EXISTS activity_key(id INTEGER PRIMARY KEY CHECK(id=1),secret BLOB NOT NULL);
    INSERT OR IGNORE INTO activity_key VALUES(1,randomblob(32));
    CREATE TABLE IF NOT EXISTS activity_consent(ticket INTEGER PRIMARY KEY AUTOINCREMENT,scope TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS activity_events(id INTEGER PRIMARY KEY,scope TEXT NOT NULL,at INTEGER NOT NULL,
     page TEXT NOT NULL,session TEXT NOT NULL,actor TEXT NOT NULL,activity TEXT NOT NULL,facet TEXT NOT NULL,kind TEXT NOT NULL,case_key TEXT,local_rating TEXT);
    CREATE INDEX IF NOT EXISTS activity_expiry ON activity_events(at);
    CREATE INDEX IF NOT EXISTS activity_recent ON activity_events(scope,id);
    CREATE INDEX IF NOT EXISTS activity_session ON activity_events(scope,session,activity,id);
   `)
   this.transaction(()=>{
    if(!db.prepare("SELECT 1 FROM pragma_table_info('activity_events') WHERE name='case_key'").get())
     db.exec('ALTER TABLE activity_events ADD COLUMN case_key TEXT')
    if(!db.prepare("SELECT 1 FROM pragma_table_info('activity_events') WHERE name='local_rating'").get())
     db.exec('ALTER TABLE activity_events ADD COLUMN local_rating TEXT')
   })
   const secret=db.prepare('SELECT secret FROM activity_key WHERE id=1').get()?.secret
   if(secret instanceof Uint8Array&&secret.length===32)this.key=secret
   this.prune(Date.now())
  }catch{/* Recording is optional. */}
 }
 private hash(...parts:(number|string)[]){
  return createHmac('sha256',this.key!).update(JSON.stringify(parts)).digest('hex')
 }
 private scope(origin:string){
  if(!this.key||!this.profile||typeof origin!=='string'||webURL(origin).origin!==origin)throw new Error()
  return this.hash('site',this.profile,origin)
 }
 private aliases(scope:string,ticket:number,path:string,session:string,caseId?:string){
  const page=this.hash('page',scope,ticket,path).slice(0,32)
  const visit=this.hash('session',scope,ticket,session.toLowerCase()).slice(0,32)
  const caseKey=caseId===undefined?null:this.hash('case',scope,ticket,visit,caseId.toLowerCase()).slice(0,32)
  return {page,visit,caseKey}
 }
 private prune(now:number){
  this.db.prepare('DELETE FROM activity_consent WHERE expires<=?').run(now)
  this.db.prepare('DELETE FROM activity_events WHERE at<=?').run(now-retention)
 }
 private current(scope:string,now:number){
  const row=this.db.prepare('SELECT ticket,expires FROM activity_consent WHERE scope=? AND expires>?').get(scope,now)
  if(row&&typeof row.ticket==='number'&&Number.isSafeInteger(row.ticket)&&row.ticket>0&&typeof row.expires==='number')
   return {ticket:row.ticket,expires:row.expires}
 }
 ticket(origin:string):number|undefined{
  try{return this.current(this.scope(origin),Date.now())?.ticket}catch{return}
 }
 private transaction<T>(work:()=>T):T{
  this.db.exec('BEGIN IMMEDIATE')
  try{
   const result=work()
   this.db.exec('COMMIT')
   return result
  }catch(error){this.db.exec('ROLLBACK');throw error}
 }
 record(origin:string,ticket:number,path:string,session:string,actor:Actor,behavior:Behavior,entryTime?:number,caseId?:string,local?:true):boolean{
  try{
   if(!Number.isSafeInteger(ticket)||ticket<1||typeof session!=='string'||!uuid.test(session)||
    caseId!==undefined&&(typeof caseId!=='string'||!uuid.test(caseId))||
    typeof path!=='string'||!path||path.startsWith('//')||/[\p{Cc}\\]/u.test(path))return false
   const {activity,facet,kind}=behavior
   if(!allowed({activity,facet,kind},actor))return false
   if(local!==undefined&&(local!==true||path!==localPath||kind!=='help'||actor!=='person'||!caseId))return false
   const scope=this.scope(origin)
   const url=webURL(path.startsWith('/')?origin+path:path)
   if(url.origin!==origin||privateRoute(url.href))return false
   const {page,visit,caseKey}=this.aliases(scope,ticket,url.pathname,session,caseId)
   return this.transaction(()=>{
    const now=Date.now()
    if(entryTime!==undefined&&(actor!=='person'||kind!=='open'||path!=='/business-entry'||
       !Number.isSafeInteger(entryTime)||entryTime>now||now-entryTime>=10*minute))return false
    const at=Math.floor((entryTime??now)/minute)*minute
    this.prune(now)
    if(this.current(scope,now)?.ticket!==ticket)return false
    if(local&&this.db.prepare(`SELECT 1 FROM activity_events WHERE scope=? AND session=? AND case_key=?
      AND local_rating IS NOT NULL LIMIT 1`).get(scope,visit,caseKey))return false
    if(needsAttempt(actor,kind)&&this.db.prepare(`SELECT kind FROM activity_events WHERE scope=? AND session=?
      AND activity=? AND case_key IS ? AND actor=? AND ((kind='attempt' AND (actor='assistant' OR page=?))
       OR (actor='person' AND kind IN ('select','fill'))) ORDER BY id DESC LIMIT 1`)
     .get(scope,visit,activity,caseKey,actor,page)?.kind!=='attempt')return false
    // Collapse consecutive identical events within the same case and minute.
    const last=this.db.prepare(`SELECT at,page,actor,kind,facet FROM activity_events
     WHERE scope=? AND session=? AND activity=? AND case_key IS ? ORDER BY id DESC LIMIT 1`).get(scope,visit,activity,caseKey)
    if(last?.at===at&&last.page===page&&last.actor===actor&&last.kind===kind&&last.facet===facet)return false
    this.db.prepare(`INSERT INTO activity_events(scope,at,page,session,actor,activity,facet,kind,case_key,local_rating)
     VALUES(?,?,?,?,?,?,?,?,?,?)`).run(scope,at,page,visit,actor,activity,facet,kind,caseKey,local?'pending':null)
    this.db.prepare(`DELETE FROM activity_events WHERE id IN (
     SELECT id FROM activity_events WHERE scope=? ORDER BY id DESC LIMIT -1 OFFSET ?)`).run(scope,limit)
    return true
   })
  }catch{return false}
 }
 feedback(origin:string,ticket:number,session:string,caseId:string,activity:Activity,facet:Facet,outcome:'solved'|'stuck'):boolean{
  try{
   if(!Number.isSafeInteger(ticket)||ticket<1||typeof session!=='string'||!uuid.test(session)||
    typeof caseId!=='string'||!uuid.test(caseId)||!allowed({activity,facet,kind:'help'},'person')||
    outcome!=='solved'&&outcome!=='stuck')return false
   const scope=this.scope(origin)
   const {page,visit,caseKey}=this.aliases(scope,ticket,localPath,session,caseId)
   return this.transaction(()=>{
    const now=Date.now()
    this.prune(now)
    if(this.current(scope,now)?.ticket!==ticket)return false
    const {changes}=this.db.prepare(`UPDATE activity_events SET local_rating=?
     WHERE scope=? AND session=? AND case_key=? AND page=? AND actor='person' AND kind='help'
      AND activity=? AND facet=? AND local_rating='pending' AND at<=? AND at%?=0`)
     .run(outcome,scope,visit,caseKey,page,activity,facet,now,minute)
    if(changes>1)throw new Error('Ambiguous local question')
    return changes===1
   })
  }catch{return false}
 }
 report(origin:string,action:Exclude<MemoryAction,'close'>='open'):ActivityReport{
  return this.snapshot(origin,action).report
 }
 snapshot(origin:string,action:Exclude<MemoryAction,'close'>='open'):ActivitySnapshot{
  try{
   const scope=this.scope(origin)
   const {rows,enabled,now}=this.transaction(()=>{
    const now=Date.now()
    this.prune(now)
    const previous=this.current(scope,now)
    if(action==='clear')this.db.prepare('DELETE FROM activity_events WHERE scope=?').run(scope)
    if(action==='clear'||action==='disable')this.db.prepare('DELETE FROM activity_consent WHERE scope=?').run(scope)
    // Revoking and clearing rotate aliases and invalidate all in-flight work across hosts.
    if(action==='enable'&&!previous||action==='clear'&&previous)
     this.db.prepare('INSERT INTO activity_consent(scope,expires) VALUES(?,?)').run(scope,previous?.expires??now+retention)
    const rows=this.db.prepare(`SELECT at,page,session,actor,activity,facet,kind,case_key,local_rating FROM activity_events
     WHERE scope=? ORDER BY id DESC LIMIT ?`).all(scope,limit)
    return {rows,enabled:!!this.current(scope,now),now}
   })
   const events:StoredEvent[]=[]
   const ratings=new Map<string,LocalRatingRow>()
   // Keep self-reports separate from business evidence and the later attribution of period edits.
   for(const {local_rating:rating,...event} of rows.reverse()){
    if(!valid(event,now))continue
    events.push(event)
    if(!event.case_key||event.actor!=='person'||event.kind!=='help'||
     rating!=='pending'&&rating!=='solved'&&rating!=='stuck')continue
    const {activity,facet}=event,key=activity+'/'+facet
    let row=ratings.get(key)
    if(!row)ratings.set(key,row={activity,facet,requests:0,solved:0,stuck:0})
    row.requests++
    if(rating!=='pending')row[rating]++
   }
   const snapshot=summarize(events,enabled)
   if(ratings.size)snapshot.report.localRatings=[...ratings.values()].sort((a,b)=>b.stuck-a.stuck||b.requests-a.requests)
   return snapshot
  }catch{throw new Error('本机业务记录暂时不可用，请稍后重试。')}
 }
}
