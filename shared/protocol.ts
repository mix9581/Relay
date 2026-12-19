/** Data-only boundary. Observations are ephemeral. Every target belongs to one observation. */
export const deniedNotice='网站暂不允许访问，Relay 已停止读取和操作。请查看原网页的访问提示。'
export const verificationNotice='网站要求本人验证，已停止自动操作。请在原网站自行处理。'
export type LocalTopic='invoice'|'billing'|'report'
export type LocalPage=LocalTopic|'private'|'protected'
export type PreviousEntry={activity:'invoice'|'billing'|'data'|'report';at:number}
export type LocalIssue='entry'|'tax'|'period'|'format'|'cost'|'result'|'type'
export type Mode = 'semantic' | 'visual'
export interface Rect { x:number; y:number; width:number; height:number }
export type Role = 'link'|'button'|'textbox'|'number'|'search'|'select'|'checkbox'|'radio'|'tab'|'option'|'other'
export interface Control {
  helpArticle?:true
  ref:string; role:Role; label:string; hint?:string; multiline?:true; inPlace?:true
  embedded?:'category'|'from'|'to'|'input'
  /** A visible external signpost. Never a destination for browser execution. */
  outbound?:string;signpost?:string
  /** Visible menu caption only. A pointer cannot act on it or assert a route. */
  menuHint?:string
  /** An informational resource directory. No URL or action metadata. */
  resourceCaption?:true
  sectionText?:true; grid?:true; unstableURL?:true
  /** A bounded, immediate text conversion with no submit action. */
  autoText?:true; maxBytes?:21|76
  value?:string; choices?:string[]; min?:number; max?:number; step?:number
  href?:string; searchPath?:string; recordTitle?:string; scope?:string; disabled?:boolean; selected?:boolean; risky?:boolean
  /** Public option fingerprints stay local. An explicit choice may change several radio peers. */
  optionState?:string[]; optionSlots?:number[]; formats?:string[]
  /** A previously paired text result already corresponds to the current source. No fresh receipt. */
  unchangedPair?:true
  /** Visible choices of a read-only filter, grouped by a public heading. */
  filterGroup?:true; filterSize?:number; expandable?:true
  /** Local check of the whole search form, including folded controls. No raw query is added. */
  selectionStamp?:string; unseenChoices?:true
  // Ephemeral sibling inputs for visible hints. Never a form or a submit grant.
  guideInputs?:string[]
  rect?:Rect; group?:string; submit?:boolean; searchSubmit?:true
}
export interface AmountRow {key:string;label:string;value:string;heading:string;item:string}
export interface Observation {
  meterLanding?:true
  meterRevision?:string
  publicMenus?:('pricing'|'reports'|'products')[]
  workflow?:import('./workflow.js').WorkflowSnapshot
  workflowOpener?:string
  reportView?:import('./report.js').ReportSnapshot
  businessEntries?:{url:string;label:string;kind:'product'|'workspace'}[]
  /** The observed browser address contained data omitted by URL filtering. */
  unstableURL?:true
  /** Initial content is still mounting. Never treated as a verified empty page. */
  settling?:true
  /** Transient results paired with their actual calculation area. Keys never leave this session. */
  tables?:import('./public-table.js').PublicTable[]
  sections?:import('./public-sections.js').PublicSection[]
  calculations?:{scope:string;rows:AmountRow[]}[]
  editionRows?:{ref:string;line:string;kind:'outline'|'disclosure'}[]
  revision:string; url:string; title:string; heading:string; lang:string
  controls:Control[]; text:string; outputs:string[]
  /** Complete lines eligible to be cited as public destination text. */
  quoteLines?:number[]
  /** Whole static headings that also appear in the browser's general H2 summary. */
  staticHeadings?:number[]
  /** Index of a fresh, authorized public tool result in outputs. */
  lineOutput?:number
  /** A verified numeric result from the same visible embedded converter. */
  embeddedOutput?:number
  /** Presence only. A previous input or result was excluded from a public text tool. */
  protectedText?:true
  filterView?:{total:number;ref:string;items:{label:string;line:string}[]}
  /** Metadata with a literal matching link title. No filtered title is copied here. */
  listingMatches?:{key:string;details:string}[]
  width:number; height:number; sensitive?:boolean; verification?:true; denied?:true
}
export type RecordMatch={text:string;first:boolean}
export type BrowserStep = {record?:RecordMatch;kind:'click'|'select'|'fill'|'enter'; ref:string; value?:string; point?:{x:number;y:number}}
export type BrowserOp =
 | {op:'open';url:string}
 | {op:'close'}
 | {op:'observe';advance?:true}
 | {op:'capture'}
 | {op:'study';step:'pricing'|'reports'|'products'|'meter';revision:string;hours?:2|24}
 | {op:'meterRun';id:string;hours:number;preset:string;revision?:string}
 | {op:'meter';quote:import('./metered.js').MeterQuote;key:string;hours:number}
 | {op:'downloadReport';revision:string;period:string}
 | {op:'go';url:string}
 | {op:'act';revision:string;step:BrowserStep;mode:Mode}
 | {op:'point';revision:string;ref:string;message:string;pointOnly?:true;watchRoute?:true;record?:RecordMatch}
 | {op:'clear'}
/** One native connection per foreground task. 'current' means its attached tab. open returns opaque isolated handle. */
export type BrowserRequest = BrowserOp & {tab:string}
/** Only the worker handle and a fixed downward step may cross this boundary. */
export function practiceAdvance(request:BrowserOp){
 return request.op==='observe'&&request.advance===true&&'tab' in request&&typeof request.tab==='string'&&
  !!request.tab&&request.tab!=='current'&&Reflect.ownKeys(request).length===3&&
  ['op','tab','advance'].every(key=>Object.hasOwn(request,key))
}
/** Only the isolated, disposable practice frame may receive this operation. */
export function studyStep(req:unknown):req is Extract<BrowserRequest,{op:'study'}>{
 if(!req||typeof req!=='object')return false
 const r=req as Extract<BrowserRequest,{op:'study'}>
 const keys=['tab','op','step','revision']
 if(r.step==='meter'){
  if(r.hours!==2&&r.hours!==24)return false
  keys.push('hours')
 }else if(!['pricing','reports','products'].includes(r.step))return false
 return r.op==='study'&&typeof r.tab==='string'&&!!r.tab&&r.tab!=='current'&&
  typeof r.revision==='string'&&/^[a-f0-9]{24}$/.test(r.revision)&&
  keys.length===Reflect.ownKeys(r).length&&keys.every(k=>Object.hasOwn(r,k))
}
export interface BrowserResult {meter?:{quote:import('./metered.js').MeterQuote;receipt:import('./metered.js').MeterReceipt};download?:{format:'zip'|'csv';bytes:number};tab:string; page?:Observation; image?:string}
/** Shortcuts use the same order as items. A null slot is an ambiguous title. */
export interface DirectoryItem {serviceCount?:number;entry:string;host:string;items:string[];shortcuts?:(string|null)[];uses:number;updated:number;ready:number}
/** Separate from preview shortcuts. The opaque key identifies one complete saved record. */
export interface ManualItem {
  entry:string;title:string;summary:string;key:string;uses:number;verified:number
  health:'ready'|'check'|'paused';code:string
}
export interface ManualRequest {page:number;forget?:Pick<ManualItem,'entry'|'key'>}
export interface ManualPage {page:number;pages:number;total:number;items:ManualItem[];forgotten?:boolean}
export type HostToBrowser =
 | {type:'skillEvent';event:import('../enterprise/events.js').ServiceEvent}
 | {type:'incompatible'}
 | {type:'directory'; entries:DirectoryItem[];manuals?:ManualPage}
 | {type:'view';state:UiState;memoryId?:string}
 | {type:'call';id:string;request:BrowserRequest}
 | {type:'cancel'}
export type TrailItem={kind:'open'|'interact'|'filled'|'selected'|'invalid'|'back'|'ask';label?:string}
export type BrowserToHost =
 | {type:'directory';build?:string;manuals?:ManualRequest}
 | {type:'hello';localOnly?:LocalPage;recentEntry?:PreviousEntry;build?:string;url:string;canLearn:boolean;canLearnOnce?:boolean;client?:string;installation?:string;consentRevoked?:boolean;memoryRevoked?:boolean;memoryOnly?:boolean;memoryPath?:string;display?:Pick<Settings,'language'|'large'>;previewKey?:string}
 | {type:'command';command:UiCommand;memoryId?:string}
 | {type:'reply';id:string;result?:BrowserResult;error?:string}
 | {type:'changed';localOnly?:LocalPage;reason:'navigation'|'interaction'|'error'|'return';ref?:string;revision?:string;path?:string;trace?:TrailItem;behavior?:import('./activity.js').Behavior;activityScope?:string}
 | {type:'activate'}
 | {type:'memorySync';memoryId?:string}
 | {type:'behavior';behavior:import('./activity.js').Behavior;activityScope:string}
 | {type:'permission';canLearn:boolean;scope?:'site'}
 | {type:'permission';scope:'page';canLearn:false;canLearnOnce:boolean}

export interface Settings {
  language:'zh'|'en';large:boolean; model:string; mode:Mode; parallel:number
  scheduler:'queue'|'partition'; hints:boolean; remote:boolean; vision:boolean
}
export interface ParamView {
  /** Table column selector only. Bit j means column j had no value when learned. */
  missingByRow?:number[]
  /** Positions of the two public practice examples in the public table. */
  practiced?:[number,number]
  id:string;label:string;kind:'text'|'number'|'select';value?:string;choices?:string[];required:boolean;hint?:string;multiline?:true;maxBytes?:21|76
}
export interface SkillView {
  offPage?:true
  articles?:true
  taskKind?:'reference'|'action'
  referenceChoices?:true
  canExport?:true
  workflow?:import('./workflow.js').WorkflowKind
  scope?:string
  id:string; title:string; description:string; version:string; updated:string; uses:number
  status:'ready'|'check'|'paused'; fields:ParamView[]; instructions:string[]
  favorite?:boolean; reason?:string; recordRule?:'first'|'unique'
}
export interface LearningLogEntry {at:number;agent:string;text:string;kind:'observe'|'plan'|'act'|'verify'|'success'|'skip'|'error'}
export interface Progress {
  actions:number;agents:number;verified:number;started:number;elapsedMs:number;log:LearningLogEntry[]
}
/** Visible field labels and an ephemeral page binding. No entered values. */
export type FieldsGuide={labels:string[];stamp:string}
export type ServiceView={
  fieldsGuide?:FieldsGuide
  key:string;title:string;description:string;reason:string;entry?:string;steps?:string[];destination?:string
  /** Literal public text from the two practice visits, never an action result. */
  preview?:{kind:'body'|'field';text:string}
  audience:'new'|'repeat'|'access';level:'understood'|'point'|'route'
}
export type SiteHelpView={
  position:string;audience:string;reviewed:boolean;services:ServiceView[]
  source:'instant'|'live'|'saved'
}
export type HabitPreview={title:string;basis:string;id?:string;monthExport?:true}
export interface UiState {
  meter?:{quote:import('./metered.js').MeterQuote;key:string;review?:true;targetHours?:number}
  /** Supplied by the extension for the current report preview. Never an export authorization. */
  downloadToCheck?:{format:'zip'|'csv';bytes:number}
  downloadVerification?:'enabled'|'disabled'|'unavailable'
  localOnly?:LocalPage
  localHistory?:LocalTopic
  localRecording?:true
  /** Feedback IDs correlate a single click with its reply and never become stored case IDs. */
  localAck?:{topic:LocalTopic;issue:LocalIssue;state:'pending'|'solved'|'stuck'|'expired';feedbackId?:string}
  activityEnabled?:boolean
  activityScope?:string
  activitySandbox?:boolean
  activityDevelopment?:true
  activityReport?:import('./activity.js').ActivityReport
  contextHelp?:{activity?:import('./activity.js').Activity;step?:import('./activity.js').Signal;currentMeter?:true;reuseSelection?:'estimate'|'filter';selectedPeriod?:'metrics'|'export';finished?:true;question:string;summary:string;reason:string;confidence:'observed'|'likely';task?:{id:string;title:string};alternative?:string}
  habit?:HabitPreview&{others?:HabitPreview[]}
  insights?:import('./insights.js').LocalInsights
  siteHelp?:SiteHelpView
  /** A different job remains active in an isolated browser while the person asks about this page. */
  background?:{verified:number;agents:number;paused?:boolean}
  learningInteractive?:true
  backgroundNotice?:string
  /** Short descriptions of earlier actions on this public site in the current tab. */
  trail?:string[]
  site:string; title:string; connected:boolean; canLearn:boolean; canLearnOnce?:boolean; canCapture?:boolean
  phase:'idle'|'learning'|'ready'|'asking'|'running'|'guiding'|'paused'|'success'|'error'|'stopped'
  message:string; detail?:string; modelStatus:string; models:string[]; imageModels?:string[]; settings:Settings
  skills:SkillView[]; selected?:string; questions:string[]; suggestion?:string
  progress?:Progress; guide?:{index:number;total:number;instruction:string;content?:string;pointOnly?:true}
  locator?:{label:string;key:string;related?:string;fieldsGuide?:FieldsGuide}
  receipt?:{metered?:true;articles?:true;download?:{format:'zip'|'csv';bytes:number};title:string;content:string;source?:{revision:string;kind:'section'|'table'}|{revision:string;kind:'article';ref:string};sourceUnavailable?:true;conditions?:{label:string;value:string}[];durationMs:number;version?:string;corrections?:number}
  answer?:string; cited?:true; prompt?:string; focus?:string; handoff?:string; hint?:boolean
  inputUpdate?:{revision:number;fields:string[]}
  /** A verified match can open the review form. It never confirms an action. */
  reviewRequest?:{id:string;revision:number;export:boolean}
  /** Only needed when an earlier selection was explicitly ruled out. */
  choiceRevision?:number
}
/** The panel conveys only edited field identifiers and presence, never unconfirmed text. */
export type DraftState={id:string;version:string;edits:{field:string;filled:boolean;kept?:true}[]}
export type UiCommand =
 | {kind:'meterOffer';quote?:import('./metered.js').MeterQuote}
 | {kind:'meter';action:'preview'|'check'|'cancel';key:string;hours?:number}
 | {kind:'localHelp';action:'request'|'handoff';topic:LocalTopic;issue:LocalIssue;feedbackId?:never}
 | {kind:'localHelp';action:'solved'|'stuck';topic:LocalTopic;issue:LocalIssue;feedbackId:string}
 | {kind:'memory';action:import('./activity.js').MemoryAction}
 | {kind:'contextHelp';pageHint?:import('./activity.js').Behavior;action:'preview'|'request'|'continue'|'handoff'|'dismiss'|'monthExport'|'selectedExport'|'selectedMetrics'|'selectedConditions'|'selectedFilter'|'selectedEstimate'}
 | {kind:'revealResult'}
 | {kind:'showDownload'}
 | {kind:'insights';action:import('./insights.js').InsightAction}
 | {kind:'clearServices'}
 | {kind:'fieldsGuide';key:string;stamp:string}
 | {kind:'service';key:string;mode:'point'|'explain'|'guide'|'open'}
 | {kind:'locate';key:string}
 | {kind:'learn';skill?:string;focused?:boolean;once?:boolean}
 | {kind:'permission';scope?:'downloads'}
 | {kind:'directory'}
 | {kind:'ask';text:string;draft?:DraftState}
 | {kind:'question';text:string;draft?:DraftState}
 | {kind:'select';id:string;option?:{version:string;index:number}}
 | {kind:'favorite'|'forget';id:string}
 | {kind:'run'|'guide';download?:true;id:string;params:Record<string,string>;choiceRevision?:number}
 | {kind:'stop'|'pause'|'resume'|'next'|'refresh'|'dismiss'|'help'|'reset'|'stopQuestion'}
 | {kind:'configure';settings:Partial<Settings>}

export interface ThinkInput {
  prompt:string; schema:Record<string,unknown>; model?:string; image?:string
  signal?:AbortSignal; timeoutMs?:number; effort?:'low'|'medium'|'high'
}
export interface Thinking {data:unknown;model:string;elapsedMs:number;tokens?:number;thread?:string}
export interface Intelligence {
  models(refresh?:boolean):Promise<string[]>
  capabilities?(refresh?:boolean):Promise<{name:string;image:boolean}[]>
  think(input:ThinkInput):Promise<Thinking>
  close():Promise<void>
}
