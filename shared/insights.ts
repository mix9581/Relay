import type {TrailItem} from './protocol.js'

export const difficulties=['find','use','validation','repeat','accessible','next','other'] as const
export const methods=['question','shortcut','point','guide','navigate','run','handoff'] as const
export const results=['explained','entryOnly','preview','pointed','arrived','verified','stopped','unconfirmed','prepared'] as const
export const topics=['product','cost','iteration','testing','invoice','billing','hiring','signing','document','service','lookup','filter','metrics','export','start','function','other'] as const
export type InsightAction='open'|'close'|'enable'|'disable'|'clear'|'refresh'
export type HelpTag={kind:'skill'|'service';id:string}
export type InsightInput={
 page:string
 context:TrailItem[]
 intent:typeof topics[number]
 difficulty:typeof difficulties[number]
 method:typeof methods[number]
 outcome:typeof results[number]
 tag?:HelpTag
 corrections?:number
}
export type LocalEvent=Omit<InsightInput,'context'|'page'>&{
 at:number;context:TrailItem['kind'][];page:string
}
export type InsightRank={intent:LocalEvent['intent'];difficulty:LocalEvent['difficulty'];count:number;verified:number;tag?:HelpTag}
export type LocalInsights={
 schema:1;source:'local';enabled:boolean;total:number;days:number
 events:LocalEvent[];frequent:InsightRank[];recommendations:InsightRank[]
}
