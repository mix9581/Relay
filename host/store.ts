
import {ActivityStore} from './activity-store.js'
import {SupportLog} from './local-insights.js'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,chmodSync} from 'node:fs'
import {join} from 'node:path'
import type {DirectoryItem,ManualItem,ManualPage,ManualRequest,Settings} from '../shared/protocol.js'
import {Stop,type Skill} from '../core/types.js'
import {validWorkflow} from '../core/workflow.js'
import {validServices,type Services} from '../core/services.js'
import {completeUnitPlan} from '../core/embedded.js'
import {checkSectionWitness} from '../core/section-lookup.js'
import {checkTableWitness} from '../core/table-manual.js'
import {publicLookup} from '../core/public-lookup.js'
import {identifier,directConversion} from '../core/plans.js'
import {startURL,siteRoot,digest,taskKey,filterIdentity} from '../core/observe.js'
import {hasSecret} from '../shared/policy.js'

const week=7*86400_000
/** Rechecking or replacing a manual invalidates its old welcome-page shortcut. */
export function directoryKey(s:Skill){
 return digest(['directory',s.origin,s.entry,s.title,s.id,s.version,s.verified,...(s.landing?[s.landing]:[])])
}
export function health(skill:Skill,now=Date.now()){
 if(skill.paused)return 'paused'
 if(Math.max(skill.lastUse||0,skill.verified)<now-4*week)return 'check'
 return 'ready'
}
export const baseSettings:Settings={language:'zh',large:false,model:'',mode:'semantic',parallel:2,scheduler:'queue',hints:true,remote:false,vision:false}
export function changeSettings(old:Settings,patch:Partial<Settings>,models:string[]):Settings{
 if(!patch||typeof patch!=='object')throw new Stop('没有收到设置。')
 const v={...old}
 for(const k of ['large','hints','remote','vision'] as const)if(typeof patch[k]==='boolean')v[k]=patch[k]!
 if(patch.parallel!=null&&Number.isInteger(patch.parallel)&&patch.parallel>=1&&patch.parallel<=4)v.parallel=patch.parallel
 if(patch.language==='zh'||patch.language==='en')v.language=patch.language
 if(patch.scheduler==='queue'||patch.scheduler==='partition')v.scheduler=patch.scheduler
 if(patch.mode==='visual'||patch.mode==='semantic')v.mode=patch.mode
 if(patch.model!==undefined&&patch.model!==v.model){
  if(patch.model!==''&&!models.includes(patch.model))throw new Stop('当前 Codex 里没有这个模型。请先刷新模型列表。','model')
  v.model=patch.model
 }
 if(!v.remote)v.vision=false
 if(v.mode==='visual'&&!v.vision){
  if(patch.mode==='visual')throw new Stop('请在设置中先允许本次视觉理解。','policy')
  v.mode='semantic'
 }
 return v
}
/** Public interface structure is the only persistent skill content. Refuse to store drafts or observations. */
export function validateSkill(s:Skill,origin:string){
 const error=()=>new Stop('这份本机操作记录不能通过检查，请重新学习。','stale')
 if(!s||s.format!==2||origin!==s.origin||siteRoot(s.entry)!==origin||startURL(s.entry)!==s.entry||
    !Array.isArray(s.steps)||!s.steps.length&&!s.workflow&&(!s.section||s.landing!==undefined)||s.steps.length>10||!s.fields?.length||s.fields.length>8||
    s.id!==identifier(s.origin,s.entry,s.steps,s.outcome)||!/^[a-f0-9]{16}$/.test(s.version)||
    !Number.isFinite(s.verified)||!Number.isSafeInteger(s.uses)||s.uses<0)throw error()
 const only=(obj:object,fields:string)=>{
  if(!obj||Object.keys(obj).some(k=>!fields.split(' ').includes(k)))throw error()
 }
 if(s.outcome!==undefined&&(typeof s.outcome!=='string'||!/^[a-f0-9]{16}$/.test(s.outcome)))throw error()
 if(s.landing!==undefined&&(typeof s.landing!=='string'||!/^[a-f0-9]{64}$/.test(s.landing)))throw error()
 const common='format id version origin entry outcome title summary fields steps witness created verified lastUse uses failures paused favorite businessFit'
 if(s.workflow!==undefined){
  only(s,common+' workflow')
  if(!validWorkflow(s)||!Number.isSafeInteger(s.created)||s.created<0||!Number.isSafeInteger(s.verified)||s.verified<0||
    !Number.isSafeInteger(s.failures)||s.failures<0||s.favorite!==undefined&&typeof s.favorite!=='boolean'||
    s.lastUse!==undefined&&(!Number.isSafeInteger(s.lastUse)||s.lastUse<0))throw error()
 }else only(s,common+' table section landing')
 if(s.paused!==undefined&&s.paused!=='page-changed'&&s.paused!=='unverified-results')throw error()
 if(s.businessFit!==undefined&&typeof s.businessFit!=='boolean')throw error()
 only(s.witness,'channel family marker exampleHash minLines')
 if(s.table!==undefined&&!checkTableWitness(s,s.witness))throw error()
 if(s.section!==undefined&&!checkSectionWitness(s,s.witness))throw error()
 if(!s.table&&!s.section&&s.steps.length===1&&!publicLookup(s)&&(!directConversion(s)||s.witness.channel!=='output'||(s.witness.minLines??1)!==1))throw error()
 const minLines=s.witness.minLines
 if(minLines!==undefined&&(!Number.isInteger(minLines)||minLines<1||minLines>4))throw error()
 for(const f of s.fields){
  only(f,'id label kind choices required hint multiline maxBytes'+(s.table&&f===s.fields[1]?' missingByRow practiced':''))
  if(f.maxBytes!==undefined&&(!f.multiline||![21,76].includes(f.maxBytes)||
   !s.steps.some(t=>t.field===f.id&&t.anchor.autoText)))throw error()
 }
 if(s.steps.some(t=>t.helpQuery!==undefined)){
  const [a,b]=s.steps
  if(s.steps.length!==2||s.fields.length!==1||s.fields[0].kind!=='text'||s.witness.channel!=='output'||
     a.kind!=='fill'||b.kind!=='enter'||a.page!==b.page||!a.anchor.searchKey||a.anchor.searchKey!==b.anchor.searchKey||
     s.steps.some(t=>t.helpQuery!==true||t.anchor.role!=='search'||t.field!==s.fields[0].id))throw error()
 }
 for(const t of s.steps){
  only(t,'anchor kind page field fixed helpQuery')
  if(t.fixed!==undefined){
   only(t.fixed,'stamp except foldable')
   const {stamp,except,foldable}=t.fixed
   if(t.anchor.role==='link'||typeof stamp!=='string'||!/^[a-f0-9]{16}$/.test(stamp)||
      !Array.isArray(except)||except.length>160||except.some((q,i)=>!Number.isInteger(q)||q<0||q>=160||i>0&&q<=except[i-1]))throw error()
   if(foldable!==undefined&&(!Array.isArray(foldable)||foldable.length>except.length||
     foldable.some((slot,i)=>!except.includes(slot)||i>0&&slot<=foldable[i-1])||!s.steps.some(step=>step.anchor.filterField)))throw error()
  }
  only(t.anchor,'role label group hint path searchKey filterField catalogueField recordField firstMatch multiline autoText sectionText embedded inPlace expandable grid')
  if(t.anchor.grid!==undefined){
   only(t.anchor,'role label group hint grid')
   if(t.anchor.grid!==true||t.kind!=='click'||t.anchor.role!=='button'||t.field||t!==s.steps.at(-1)||
      s.witness.channel!=='output'||s.fields.some(f=>f.kind!=='number'))throw error()
  }
  if(t.anchor.embedded!==undefined){
   only(t.anchor,'role label group embedded')
   if(t.fixed||!completeUnitPlan(s.steps)||s.fields.length!==3||s.witness.channel!=='output'||
      t.field&&s.fields.find(f=>f.id===t.field)?.kind!==(t.anchor.embedded==='input'?'number':'select'))throw error()
  }
  if(t.anchor.sectionText!==undefined&&(t.anchor.sectionText!==true||!t.anchor.multiline||t.anchor.autoText||
    s.steps.at(-1)?.anchor.role!=='button'||s.witness.channel!=='output'))throw error()
  if(t.anchor.autoText!==undefined&&(t.anchor.autoText!==true||!t.anchor.multiline||!t.fixed))throw error()
  if(t.anchor.expandable!==undefined&&(t.anchor.expandable!==true||t.kind!=='click'||t.anchor.role!=='button'||t.field))throw error()
  if(t.anchor.inPlace!==undefined&&(t.anchor.inPlace!==true||t.kind!=='click'||t.anchor.role!=='link'||!t.anchor.path))throw error()
  if(t.anchor.multiline!==undefined&&(t.anchor.multiline!==true||t.kind!=='fill'||t.anchor.role!=='textbox'||
    !s.fields.some(f=>f.id===t.field&&f.multiline===true)))throw error()
  if(t.anchor.firstMatch!==undefined&&(t.anchor.firstMatch!==true||!t.anchor.recordField))throw error()
  if(t.anchor.catalogueField!==undefined){
   only(t.anchor,'role label searchKey catalogueField')
   if(t!==s.steps.at(-1)||!publicLookup(s)||s.witness.channel!=='output')throw error()
  }else if(t.anchor.filterField!==undefined){
   only(t.anchor,'role label group searchKey filterField')
   const field=s.fields.find(f=>f.id===t.field)
   if(t.kind!=='click'||!t.field||t.field!==t.anchor.filterField||t.anchor.role!=='checkbox'||
      !t.anchor.group||t.anchor.group!==t.anchor.label||field?.kind!=='select'||!field.choices||
      field.choices.length<2||field.choices.length>32||filterIdentity(field.choices)!==t.anchor.searchKey)throw error()
  }else if(t.kind==='click'&&t.field)throw error()
  if(t.anchor.recordField!==undefined){
   only(t.anchor,'role label recordField firstMatch')
   const query=s.steps.at(-3),submit=s.steps.at(-2)
   if(t!==s.steps.at(-1)||t.kind!=='click'||t.field||t.anchor.role!=='link'||s.fields.length!==1||
     !t.anchor.recordField||query?.kind!=='fill'||query.anchor.role!=='search'||query.field!==t.anchor.recordField||
     !(submit?.kind==='enter'||submit?.kind==='click'&&submit.anchor.role==='button'))throw error()
  }
  if(t.anchor.searchKey&&!/^[0-9a-f]{16}$/.test(t.anchor.searchKey))throw error()
 }
 if(s.fields.length>5){
  const fields=s.steps.filter(t=>t.field)
  const last=s.steps.at(-1)!
  if(s.fields.some(f=>!['number','select'].includes(f.kind))||s.fields.filter(f=>f.kind==='select').length>1||
     fields.length!==s.fields.length||new Set(fields.map(t=>t.field)).size!==s.fields.length||
     last.kind!=='click'||last.anchor.role!=='button'||fields.some(t=>t.page!==last.page||!['fill','select'].includes(t.kind)))throw error()
 }
 const fields=new Set(s.fields.map(f=>f.id))
 if(fields.size!==s.fields.length)throw error()
 for(const f of s.fields)if(f.value!==undefined||f.multiline!==undefined&&(f.multiline!==true||f.kind!=='text'||!s.steps.some(t=>t.field===f.id&&t.anchor.multiline))||(!/^p[1-8]$/.test(f.id)||Number(f.id[1])>Math.max(5,s.fields.length))||!['text','number','select'].includes(f.kind)||
    !f.label||hasSecret(f.label)||f.choices?.some(v=>hasSecret(v)))throw error()
 for(const step of s.steps){
  if(!/^[0-9a-f]{24}$/.test(step.page))throw error()
  if(!['fill','click','select','enter'].includes(step.kind)||!step.anchor.label||hasSecret(step.anchor.label))throw error()
  if(step.kind!=='click'&&(!step.field||!fields.has(step.field)))throw error()
 }
 const meta=[s.summary,...s.fields.map(f=>f.hint),...s.steps.flatMap(t=>[t.anchor.hint,t.anchor.group,t.anchor.path])]
 if(meta.some(v=>v&&(typeof v!=='string'||hasSecret(v)||v.includes('隐去'))))throw error()
 if(!s.witness||!['output','text','heading'].includes(s.witness.channel)||!s.witness.marker||
    hasSecret(s.witness.marker)||!s.title||hasSecret(s.title))throw error()
 if(Buffer.byteLength(JSON.stringify(s))>44_000)throw error()
}
function read(s:string,checksum:string,origin:string){
 if(digest(s)!==checksum)throw new Stop('本机记录已改变，请重新学习。','stale')
 const skill=JSON.parse(s) as Skill
 // Earlier format 2 records stored a display string. Verify the original
 // bytes first and migrate only the two values that Relay actually wrote.
 const reason:unknown=skill?.paused
 if(reason==='页面上的操作位置已变化，请先复验。')skill.paused='page-changed'
 if(reason==='连续两次未能核对结果，请先复验。')skill.paused='unverified-results'
 validateSkill(skill,origin)
 return skill
}
/** Database transactions span a single record update. No network or browser wait while locked. */
export class Store{
 readonly support:SupportLog
 readonly activity:ActivityStore
 private readonly db:DatabaseSync
 constructor(root:string,private profile='default'){
  mkdirSync(root,{mode:0o700,recursive:true})
  const path=join(root,'relay.sqlite')
  this.db=new DatabaseSync(path)
  chmodSync(path,0o600)
  this.db.exec('PRAGMA busy_timeout=4000; PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS service_generation(site TEXT PRIMARY KEY,generation INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS service_rejected(site TEXT,entry TEXT,language TEXT,at INTEGER NOT NULL,PRIMARY KEY(site,entry,language)); CREATE TABLE IF NOT EXISTS service_books(site TEXT,entry TEXT,language TEXT,data TEXT NOT NULL,checksum TEXT NOT NULL,PRIMARY KEY(site,entry,language)); CREATE TABLE IF NOT EXISTS preferences(site TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS skills(site TEXT, id TEXT, data TEXT NOT NULL, checksum TEXT NOT NULL, PRIMARY KEY(site,id));')
  this.support=new SupportLog(this.db,profile)
  this.activity=new ActivityStore(this.db,profile)
 }
 close(){this.db.close()}
 services(entry:string,language:'zh'|'en'):Services|undefined{
  try{
   const site=siteRoot(entry)
   const row=this.db.prepare('SELECT data,checksum FROM service_books WHERE site=? AND entry=? AND language=?').get(site,entry,language)
   if(!row||typeof row.data!=='string'||row.data.length>32_000||digest(row.data)!==row.checksum)return
   const s=JSON.parse(row.data) as Services
   if(s.entry===entry&&s.language===language&&Date.now()-s.at<4*week&&validServices(s,site))return s
  }catch{return}
 }
 serviceGeneration(site:string){
  return Number(this.db.prepare('SELECT generation FROM service_generation WHERE site=?').get(site)?.generation??0)
 }
 retiredAt(site:string,entry:string,language:string){
  return Number(this.db.prepare('SELECT at FROM service_rejected WHERE site=? AND entry=? AND language=?').get(site,digest(entry),language)?.at??0)
 }
 saveServices(site:string,s:Services,expected=this.serviceGeneration(site)){
  if(!validServices(s,site))return false
  const data=JSON.stringify(s)
  if(data.length>32_000)return false
  return this.change(()=>{
   if(expected!==this.serviceGeneration(site)||this.retiredAt(site,s.entry,s.language)>=s.at)return false
   const prior=this.services(s.entry,s.language)
   if(prior&&prior.at>s.at)return false
   this.db.prepare('INSERT OR REPLACE INTO service_books (site,entry,language,data,checksum) VALUES (?,?,?,?,?)')
    .run(site,s.entry,s.language,data,digest(data))
   return true
  })
 }
 retireServices(site:string,entry:string,language:string,expected:number,at:number){
  return this.change(()=>{
   if(expected!==this.serviceGeneration(site))return false
   const existing=this.services(entry,language==='en'?'en':'zh')
   if(existing&&existing.at>at||this.retiredAt(site,entry,language)>at)return false
   this.db.prepare('INSERT OR REPLACE INTO service_rejected VALUES (?,?,?,?)').run(site,digest(entry),language,at)
   this.db.prepare('DELETE FROM service_books WHERE site=? AND entry=? AND language=?').run(site,entry,language)
   return true
  })
 }
 clearServices(site:string){
  this.change(()=>{
   this.db.prepare('DELETE FROM service_books WHERE site=?').run(site)
   this.db.prepare('DELETE FROM service_rejected WHERE site=?').run(site)
   this.db.prepare('INSERT INTO service_generation(site,generation) VALUES (?,1) ON CONFLICT(site) DO UPDATE SET generation=generation+1').run(site)
  })
 }
 directory(limit=90):DirectoryItem[]{
  const sites=this.db.prepare('SELECT DISTINCT site FROM skills').all()
  const entries=new Map<string,DirectoryItem>()
  for(const record of sites){
   for(const s of this.list(String(record.site))){
    const group:DirectoryItem=entries.get(s.entry)??{entry:s.entry,host:new URL(s.entry).host,items:[],shortcuts:[],updated:0,uses:0,ready:0}
    const index=group.items.indexOf(s.title)
    if(index<0){
     group.items.push(s.title)
     group.shortcuts!.push(directoryKey(s))
    }else group.shortcuts![index]=null
    group.uses+=s.uses
    group.updated=Math.max(group.updated,s.lastUse??0,s.verified)
    if(health(s)==='ready')group.ready++
    entries.set(s.entry,group)
   }
  }
  const seen=new Set<string>()
  for(const row of this.db.prepare('SELECT entry,language FROM service_books').all()){
   if(typeof row.entry!=='string'||seen.has(row.entry)||entries.has(row.entry))continue
   const s=this.services(row.entry,row.language==='en'?'en':'zh')
   if(!s)continue
   seen.add(s.entry)
   entries.set(s.entry,{entry:s.entry,host:new URL(s.entry).host,items:[],serviceCount:s.items.length,shortcuts:[],updated:s.at,uses:0,ready:0})
  }
  return Array.from(entries.values()).sort((a,b)=>b.updated-a.updated).slice(0,Math.max(0,Math.min(90,limit)))
 }
 /** Management lists individual records, including older and paused entries
  * that the compact directory may group or omit. */
 manuals(request:ManualRequest):ManualPage{
  if(!request||!Number.isSafeInteger(request.page)||request.page<0)throw new Stop('请选择手册页。')
  const {forget}=request
  const snapshot=(s:Skill)=>digest(['manual',s])
  const perform=():ManualPage=>{
   let forgotten:boolean|undefined
   if(forget!==undefined){
    forgotten=false
    if(forget&&typeof forget.entry==='string'&&typeof forget.key==='string'&&/^[a-f0-9]{64}$/.test(forget.key)){
     // A recheck can keep the same version. Compare the entire snapshot while locked.
     const origin=URL.canParse(forget.entry)?new URL(forget.entry).origin:undefined
     const found=origin&&this.records(origin).find(s=>s.entry===forget.entry&&snapshot(s)===forget.key)
     if(found)forgotten=this.db.prepare('DELETE FROM skills WHERE site=? AND id=?').run(found.origin,found.id).changes===1
    }
   }
   const size=12
   const records=this.db.prepare('SELECT DISTINCT site FROM skills').all()
      .flatMap(row=>this.records(String(row.site))).sort((a,b)=>
       Math.max(b.lastUse??0,b.verified)-Math.max(a.lastUse??0,a.verified)||a.entry.localeCompare(b.entry)||a.id.localeCompare(b.id))
   const total=records.length,pages=Math.max(1,Math.ceil(total/size)),page=Math.min(request.page,pages-1)
   const items=records.slice(page*size,(page+1)*size).map<ManualItem>(s=>({
    title:s.title.slice(0,180),entry:s.entry,summary:s.summary?.slice(0,240)??'',
    verified:s.verified,uses:s.uses,key:snapshot(s),
    health:health(s),code:directoryKey(s).slice(0,8)
   }))
   return {total,page,pages,items,...(forgotten!==undefined?{forgotten}:{})}
  }
  return forget===undefined?perform():this.change(perform)
 }
 private preferenceKey(origin:string){return this.profile+'|'+origin}
 seedDisplay(origin:string,display:Pick<Settings,'language'|'large'>){
  if(!display||!['en','zh'].includes(display.language)||typeof display.large!=='boolean')return
  // A welcome preference is only a default. Existing site choices always take priority.
  const data={...baseSettings,language:display.language,large:display.large}
  this.db.prepare('INSERT OR IGNORE INTO preferences VALUES(?,?)').run(this.preferenceKey(origin),JSON.stringify(data))
 }
 settings(origin:string){
  const record=this.db.prepare('SELECT value FROM preferences WHERE site=?').get(this.preferenceKey(origin))
  try{
   if(!record)return {...baseSettings}
   const s=JSON.parse(String(record.value))
   return changeSettings(baseSettings,{...s,mode:'semantic',vision:false},[s.model])
  }catch{return {...baseSettings}}
 }
 save(origin:string,s:Settings){
  this.db.prepare('INSERT OR REPLACE INTO preferences VALUES(?,?)').run(this.preferenceKey(origin),JSON.stringify({...s,mode:'semantic',vision:false}))
 }
 configure(origin:string,session:Settings,patch:Partial<Settings>,models:string[]){
  return this.change(()=>{
   const saved=this.settings(origin)
   const current={...saved,remote:session.remote&&saved.remote,vision:session.vision,mode:session.mode}
   const next=changeSettings(current,patch,models)
   this.save(origin,{...next,remote:patch.remote??saved.remote})
   return next
  })
 }
 private records(origin:string):Skill[]{
  const rows=this.db.prepare('SELECT data,checksum FROM skills WHERE site=?').all(origin)
  const list:Skill[]=[]
  for(const record of rows){
   try{list.push(read(String(record.data),String(record.checksum),origin))}catch{continue}
  }
  return list
 }
 list(origin:string):Skill[]{
  const keys=new Set<string>()
  return this.records(origin).sort((a,b)=>Number(health(a)!=='ready')-Number(health(b)!=='ready')||
   Number(!!b.favorite)-Number(!!a.favorite)||b.uses-a.uses||Math.max(b.lastUse??0,b.verified)-Math.max(a.lastUse??0,a.verified)).filter(s=>{
   const k=taskKey(s.entry,s.steps,s.outcome)
   if(keys.has(k))return false
   keys.add(k);return true
  })
 }
 get(site:string,id:string,version?:string){
  const row=this.db.prepare('SELECT data,checksum FROM skills WHERE site=? AND id=?').get(site,id)
  if(!row)throw new Stop('本机没有这项操作，请重新打开本站服务。','stale')
  const s=read(String(row.data),String(row.checksum),site)
  if(version&&s.version!==version)throw new Stop('操作版本已更新，请重新选择。','stale')
  return s
 }
 /** Rechecking the same path can keep its version hash. Treat its new verification as a new generation. */
 requireReady(s:Skill){
  const cur=this.get(s.origin,s.id,s.version)
  if(cur.verified!==s.verified||health(cur)!=='ready')throw new Stop('本机操作已更新或暂停，请重新检查。','conflict')
  return cur
 }
 private change<T>(f:()=>T):T{
  this.db.exec('BEGIN IMMEDIATE')
  try{
   const result=f()
   this.db.exec('COMMIT')
   return result
  }catch(e){this.db.exec('ROLLBACK');throw e}
 }
 private put(s:Skill){
  validateSkill(s,s.origin)
  const data=JSON.stringify(s)
  this.db.prepare('INSERT OR REPLACE INTO skills VALUES(?,?,?,?)').run(s.origin,s.id,data,digest(data))
 }
 store(s:Skill,previous?:Skill){
  return this.change(()=>{
   const old=previous?this.get(s.origin,previous.id,previous.version):this.list(s.origin).find(a=>a.id===s.id)
   if(previous&&previous.id!==s.id)throw new Stop('复验路径已改变。请用学习网站重新发现。','stale')
   if(previous&&old){
    if(previous.verified!==old.verified)throw new Stop('本机操作已复验，请重新选择。','stale')
    s.verified=Math.max(s.verified,old.verified+1)
   }
   if(old){
    if(old.businessFit!==undefined&&s.businessFit===undefined)s.businessFit=old.businessFit
    s.created=old.created;s.uses=old.uses;s.favorite=old.favorite;s.lastUse=old.lastUse
   }else if(this.list(s.origin).length>=24)throw new Stop('本站保存的操作已达 24 项，请先移除不再使用的操作。')
   this.put(s)
   return s
  })
 }
 update(s:Skill,op:'use'|'stale'|'favorite'|'fail'|'forget'){
  return this.change(()=>{
   const cur=op==='forget'||op==='favorite'?this.get(s.origin,s.id,s.version):this.requireReady(s)
   if(op==='forget'){
    const remove=this.db.prepare('DELETE FROM skills WHERE site=? AND id=?')
    const key=taskKey(cur.entry,cur.steps,cur.outcome)
    for(const item of this.records(cur.origin))if(taskKey(item.entry,item.steps,item.outcome)===key)remove.run(cur.origin,item.id)
    return
   }
   if(op==='use'){cur.uses++;cur.lastUse=Date.now();cur.failures=0}
   if(op==='stale')cur.paused='page-changed'
   if(op==='fail'&&++cur.failures>=2)cur.paused='unverified-results'
   if(op==='favorite')cur.favorite=!cur.favorite
   this.put(cur)
   return cur
  })
 }
}
