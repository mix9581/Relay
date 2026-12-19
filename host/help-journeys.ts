import type {ActivityEvent,Behavior,HelpJourney} from '../shared/activity.js'

type StoredEvent=ActivityEvent&{case_key:string|null}
const windowMs=10*60_000

function context(events:readonly StoredEvent[],index:number){
 const question=events[index]
 const before:Behavior[]=[]
 for(let i=index-1;i>=0&&before.length<4;i--){
  const {session,at,page,actor,activity,facet,kind,case_key}=events[i]
  if(session!==question.session)continue
  const age=question.at-at
  if(age<0||age>=windowMs||actor!=='person')break
  if(kind==='help'||kind==='handoff'||case_key&&case_key!==question.case_key)break
  // An export can follow the period picker, but cannot inherit a metrics run.
  const period=question.activity==='report'&&activity==='data'&&facet==='period'&&
   ['open','select','invalid','retry','dwell','leave'].includes(kind)
  if(activity!==question.activity&&!period)break
  // Navigating from a public entry to local support can emit a final leave.
  if(page!==question.page&&!['open','leave','dwell'].includes(kind))break
  if(before.length&&['complete','cancel','leave'].includes(kind))break
  if(kind==='attempt'&&before.some(b=>b.kind==='select'||b.kind==='fill'))break
  before.push({activity,facet,kind})
  if(kind==='open'&&(facet==='entry'||page!==question.page))break
 }
 return before.reverse()
}

function follow(events:readonly StoredEvent[],index:number,journey:HelpJourney){
 const question=events[index]
 let assistantAttempt=false
 let personalPage:string|undefined
 for(let i=index+1;i<events.length;i++){
  const {session,case_key,activity,actor,kind,facet,page}=events[i]
  if(session!==question.session||case_key!==question.case_key)continue
  if(kind==='help')break
  if(activity!==question.activity)continue
  if(actor==='person'&&(kind==='select'||kind==='fill')){
   personalPage=undefined
  }else if(kind==='handoff'){
   if(journey.handoff)continue
   journey.handoff=true
  }else if(kind==='attempt'){
   if(actor==='assistant')assistantAttempt=true
   else personalPage=page
   journey.outcome='unconfirmed'
  }else if(kind==='cancel'||kind==='leave'){
   journey.outcome='stopped'
  }else if(kind==='complete'||kind==='verified'||kind==='review'||kind==='failed'||kind==='unconfirmed'){
   // Retention may remove a receipt's attempt. A pre-question attempt cannot replace it.
   const attempted=actor==='assistant'?assistantAttempt:personalPage===page
   if(!attempted)continue
   if(actor==='assistant')assistantAttempt=false
   else personalPage=undefined
   if(kind==='verified'||kind==='complete'){
    journey.by=actor
    journey.outcome='verified'
   }else journey.outcome=kind==='failed'?'stopped':kind
  }
  journey.after.push({kind,actor,facet})
  if(journey.outcome==='verified'||kind==='cancel'||kind==='leave')break
 }
}

/** Use insertion order even when multiple requests share a rounded timestamp. */
export function helpJourneys(events:readonly StoredEvent[]):HelpJourney[]{
 const journeys:HelpJourney[]=[]
 for(let i=events.length-1;i>=0&&journeys.length<12;i--){
  const {actor,kind,activity,facet,page,at,case_key}=events[i]
  if(kind!=='help'||actor!=='person')continue
  const journey:HelpJourney={activity,facet,page:page.slice(0,8),at,before:[],after:[],outcome:'noAttempt',handoff:false}
  if(case_key){
   journey.before=context(events,i)
   follow(events,i,journey)
  }
  journeys.push(journey)
 }
 return journeys
}
