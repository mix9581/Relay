import type { Control, BrowserStep, Observation, BrowserRequest, BrowserResult, Settings, Intelligence, ParamView, LearningLogEntry, Progress } from '../shared/protocol.js'

export type Browser = (request:BrowserRequest,signal?:AbortSignal)=>Promise<BrowserResult>
export type Params=Record<string,string>
export type Anchor={referral?:string;role:Control['role'];grid?:true;embedded?:Control['embedded'];sectionText?:true;label:string;group?:string;hint?:string;path?:string;multiline?:true;autoText?:true;inPlace?:true;searchKey?:string;filterField?:string;catalogueField?:string;expandable?:true;recordField?:string;firstMatch?:true}
export type Step={helpQuery?:true;sourceReferral?:string;arrival?:string;anchor:Anchor;kind:BrowserStep['kind'];page:string;field?:string;fixed?:{stamp:string;except:number[];foldable?:number[]}}
export interface Witness {
  channel:'output'|'text'|'heading'
  family:'listing'|'calculation'|'lookup'|'interpretation'
  marker:string
  exampleHash:string
  /** Minimum distinct rows proved in both trials. Older manuals did not record this. */
  minLines?:number
}
export type PauseReason = 'page-changed' | 'unverified-results'
export interface Skill {
  workflow?:{kind:import('../shared/workflow.js').WorkflowKind;axes:string[];canExport?:true}
  /** Digest of the checked public table axes. No cells are persisted. */
  table?:string
  /** Fingerprint of the public page and its verified choice labels. */
  section?:string
  format:2;id:string;version:string;origin:string;entry:string;landing?:string;outcome?:string
  title:string;summary:string;fields:ParamView[];steps:Step[]
  witness:Witness;created:number;verified:number;lastUse?:number;uses:number
  businessFit?:boolean;failures:number;paused?:PauseReason;favorite?:boolean
}
export interface Experience {
  browser:Browser; source:string; origin:string; config:Settings; ai:Intelligence
  signal:AbortSignal; checkpoint:()=>Promise<void>
  note:(agent:string,kind:LearningLogEntry['kind'],text:string)=>void
  audit:(event:string,data:Record<string,string|number|boolean>)=>void
}
export interface Pass {
  before:Observation;after:Observation;params:Params;articles?:true;ownedTextOnly?:true;ownedRows?:string[]
  /** Public headings only. Never add unrelated rows or cell values. */
  table?:{title:string;columns:string[]}
}
export type ActionIdea={ref:string;kind:BrowserStep['kind'];sample:string;alternative:string;name:string}
export type Idea={title:string;summary:string;steps:ActionIdea[];end:boolean;openRecord?:boolean}
export type Attempt={table?:string;section?:string;agent:string;origin:string;entry:string;landing?:string;outcome?:string;title:string;summary:string;steps:Step[];fields:ParamView[];examples:[Params,Params]}
/** Discovery assesses business relevance even when no presentation UI is attached.
 * Practice skips the site review. A follow-up has a specific user goal. */
export type LearningPurpose =
  | {kind:'discovery'}
  | {kind:'practice'}
  | {kind:'followUp'; focus:string; originalRequest:string; firstMatch:boolean}

export type LearningEvents = {
  progress:(p:Progress)=>void
  accept:(s:Skill)=>void
  known:Skill[]
  present?:import('./services.js').Present
  interactive?:()=>void
  detached?:()=>boolean
}
export type BranchSkipReason = 'no-detail'|'site-message'|'unverified'|'no-match'|'no-operation'|'missing-entry'
export class Stop extends Error {
  constructor(
    message:string,
    readonly code:'policy'|'evidence'|'stale'|'cancel'|'model'|'verification'|'invalid'|'wait'|'conflict'='invalid',
    readonly affectsHealth=false,
    readonly reason?:BranchSkipReason,
  ){super(message)}
}
export const message=(e:unknown)=>e instanceof Error?e.message:'操作没有完成。'
export function stopped(e:unknown){return e instanceof Stop&&e.code==='cancel'||(e as Error)?.name==='AbortError'}
