import type {BrowserToHost,HostToBrowser,UiState,UiCommand,BrowserOp,Observation,Rect} from '../shared/protocol.js'

export type Tab={id?:number;incognito?:boolean;windowId:number;url?:string;pendingUrl?:string;status?:string;active:boolean;discarded?:boolean}
export interface Sender {id?:string;tab?:Tab;frameId?:number;documentId?:string;url?:string;origin?:string}
type Hook<T>={addListener(listener:T):void;removeListener(listener:T):void}
type MessageListener=(data:unknown,sender:Sender,reply:(value:unknown)=>void)=>boolean|void
export interface Native {
 postMessage(message:BrowserToHost):void
 disconnect():void
 onMessage:Hook<(message:HostToBrowser)=>void>
 onDisconnect:Hook<()=>void>
}
export type Input =
 | {event:'openEnterprise'}
 | {event:'siteSkill';siteId:string;op:string;[field:string]:unknown}
 | {event:'command';command:UiCommand}
 | {event:'visibility';open:boolean}
 | {event:'localHint'}
 | {event:'memoryBoundary';scope:string}
 | {event:'localBehavior';behavior:import('../shared/activity.js').Behavior;scope:string}
 | {event:'changed';reason:'interaction'|'error'|'return'|'navigation';ref?:string;revision?:string;trace?:import('../shared/protocol.js').TrailItem;behavior?:import('../shared/activity.js').Behavior;activityScope?:string}
 | {event:'behavior';behavior:import('../shared/activity.js').Behavior;activityScope?:string}
 | {event:'permissionInfo';code:string}
 | {event:'permissionFinish';code:string;enable:boolean;remember:boolean}
export type HintStyle={language:'zh'|'en';large:boolean}
export type PageCall =
 | {task:'attach';open:boolean;explicit?:boolean;state?:UiState;canLearn:boolean;dormant?:HintStyle;display?:HintStyle;remembered?:boolean;localScope?:string}
 | {task:'memory';origin:string;localScope?:string}
 | {task:'memoryCheck';scope:string}
 | {task:'quiet'}
 | {task:'hints';enabled:boolean}
 | {task:'view';state:UiState}
 | {task:'toggle'}
 | {task:'destroy'}
 | {task:'offline';message:string;canLearn:boolean}
 | {task:'do';request:BrowserOp}
 | {task:'screenshot';hidden:boolean}
 | {task:'cancel'}
 | {task:'status'}
export interface PageAnswer {
 meter?:import('../shared/protocol.js').BrowserResult['meter']
 ok:boolean
 error?:string
 url?:string
 page?:Observation
 ready?:boolean
 masks?:Rect[]
 width?:number
 height?:number
}
type PermissionQuery={origins:string[]}|{permissions:['downloads']}
export interface Ext {
 downloads?:{show(id:number):void}
 runtime:{
  id:string
  getURL(path:string):string
  getManifest():{host_permissions?:string[];version_name?:string}
  lastError?:{message?:string}
  connectNative(name:string):Native
  sendMessage<T=unknown>(message:Input):Promise<T>
  onMessage:Hook<MessageListener>
 }
 action:{
  onClicked:Hook<(tab:Tab)=>void>
  setBadgeText(options:{tabId:number;text:string}):Promise<void>
  setTitle(options:{tabId:number;title:string}):Promise<void>
 }
 permissions:{
  contains(options:PermissionQuery):Promise<boolean>
  request(options:PermissionQuery):Promise<boolean>
  remove(options:PermissionQuery):Promise<boolean>
  onAdded?:Hook<(permission:{origins?:string[];permissions?:string[]})=>void>
  onRemoved:Hook<(permission:{origins?:string[];permissions?:string[]})=>void>
 }
 scripting:{
  executeScript(options:{target:{tabId:number};files:string[];injectImmediately?:boolean}):Promise<Array<{frameId:number;documentId:string}>>
 }
 tabs:{
  onUpdated:Hook<(id:number,change:{status?:string;url?:string},tab:Tab)=>void>
  onActivated:Hook<(info:{tabId:number;windowId:number})=>void>
  onRemoved:Hook<(id:number)=>void>
  create(options:{url:string;active:boolean;windowId?:number}):Promise<Tab>
  query(filter:{url:string|string[]}):Promise<Tab[]>
  get(id:number):Promise<Tab>
  update(id:number,options:{url?:string;active?:boolean}):Promise<Tab>
  remove(id:number|number[]):Promise<void>
  sendMessage(id:number,data:PageCall,options:{frameId:0;documentId?:string}):Promise<PageAnswer>
  captureVisibleTab(windowId:number,options:{format:'png'}):Promise<string>
 }
 storage:{
  session?:{
   get(keys:string):Promise<Record<string,unknown>>
   set(data:Record<string,unknown>):Promise<void>
   remove(keys:string):Promise<void>
  }
  local:{
   get(keys:string|string[]|null):Promise<Record<string,unknown>>
   set(data:Record<string,unknown>):Promise<void>
   remove(keys:string|string[]):Promise<void>
   setAccessLevel(options:{accessLevel:'TRUSTED_CONTEXTS'}):Promise<void>
  }
 }
 windows:{
  create(options:{url:string;type:'popup';focused:true;width:number;height:number}):Promise<unknown>
  create(options:{url:'about:blank';type:'normal';focused:false;width?:number;height?:number}):Promise<{tabs?:Tab[]}>
 }
}
export const browser=(globalThis as unknown as {chrome:Ext}).chrome
export interface PermissionInfo extends Partial<HintStyle> {origin:string;allowed:boolean;remember:boolean;pattern:string;downloadOnly?:true}
export function isRecord(v:unknown):v is Record<string,unknown> {return typeof v==='object'&&v!==null}
export function rejectText(error:unknown){
 return error instanceof Error&&/[\u4e00-\u9fff]/.test(error.message)?error.message.slice(0,156):'页面暂时无法连接。请确认仍在原网站后重试。'
}
