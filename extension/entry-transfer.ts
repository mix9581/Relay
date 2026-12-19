import type {LocalPage,PreviousEntry} from '../shared/protocol.js'
import type {Behavior} from '../shared/activity.js'
import {matchesEntry} from '../shared/local-assistance.js'

/** Per Session only. A committed click keeps its live host. A cold start
 * can instead carry exactly one source event into a matching local view. */
export class EntryTransfer{
 private record?:PreviousEntry
 private posted=false
 private landed=false
 clear(){this.record=undefined;this.posted=this.landed=false}
 capture(b:Behavior,now=Date.now()){
  if(b.kind==='leave'||b.kind==='dwell')return
  this.clear()
  const {activity,facet,kind}=b
  if(kind!=='open'||(activity==='data'?facet!=='period':facet!=='entry'))return
  if(activity==='invoice'||activity==='billing'||activity==='report'||activity==='data')this.record={activity,at:now}
 }
 delivered(b:Behavior){
  if(this.record&&this.record.activity===b.activity&&b.kind==='open')this.posted=true
 }
 get retainHost(){return !!this.record&&this.posted}
 departing(now=Date.now()){
  if(!this.record||this.landed||now<this.record.at||now-this.record.at>=12_000)this.clear()
  return !!this.record
 }
 land(page:LocalPage|undefined,now=Date.now()){
  if(!this.landed&&!this.departing(now)||!matchesEntry(page,this.record,now))this.clear()
  else this.landed=true
  return !!this.record
 }
 take(page:LocalPage|undefined,now=Date.now()){
  const value=this.land(page,now)&&!this.posted?this.record:undefined
  this.clear()
  return value
 }
}
