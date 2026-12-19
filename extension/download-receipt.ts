import {isPreviousMonthDate,isPreviousMonthName,matchesPeriodQuery,periodKey} from '../shared/report.js'

type Receipt={format:'zip'|'csv';bytes:number}
type AmbiguousHandler=(candidate:Receipt&{id:number})=>void
type Hook<T>={addListener(fn:(value:T)=>void):void;removeListener(fn:(value:T)=>void):void}
type Download={
 id:number;startTime:string;url:string;finalUrl?:string;referrer?:string;byExtensionId?:string;incognito?:boolean
 state:string;danger:string;exists:boolean;filename:string;fileSize:number;bytesReceived:number
 mime?:string;error?:string;paused?:boolean
}
type Change={id:number;state?:{current?:string};exists?:{current?:boolean};error?:{current?:string}}
type ChromeReceipts={
 permissions:{contains(request:{permissions:['downloads']}):Promise<boolean>;onRemoved?:Hook<{permissions?:string[]}>}
 downloads?:{onCreated:Hook<Download>;onChanged:Hook<Change>;onErased:Hook<number>;search(query:{id:number}):Promise<Download[]>}
}
const missing='未获下载核验权限，本次未启动导出。'
const uncertain='未能唯一核验本次导出，请先查看浏览器下载记录，避免重复导出。'
const busy='另一次导出仍在核验，请稍后查看。'
let active=false

function sameSite(raw:string,origin:string,allowBlob:boolean){
 try{
  const url=new URL(raw)
  if(url.origin!==origin||url.username||url.password)return false
  if(url.protocol==='blob:'){
   if(!allowBlob)return false
   const inner=new URL(url.pathname)
   return inner.origin===origin&&!inner.username&&!inner.password&&inner.pathname.length>1
  }
  return /^https?:$/.test(url.protocol)
 }catch{return false}
}
function candidate(item:Download,origin:string,since:number){
 if(!Number.isSafeInteger(item.id)||item.id<0||item.byExtensionId||item.incognito)return
 const time=Date.parse(item.startTime)
 if(!Number.isFinite(time)||time<since||time>Date.now()||!sameSite(item.url,origin,true)||
    item.finalUrl&&!sameSite(item.finalUrl,origin,true)||item.referrer&&!sameSite(item.referrer,origin,false))return
 const url=new URL(item.url)
 if(url.protocol!=='blob:'&&!/(?:^|[./_-])(?:exports?|downloads?|stats|statistics|analytics|reports?|csv|zip)(?:[./_-]|$)/i.test(url.pathname))return
 return time
}

function requestedPeriod(label:string){
 const compact=/^(\d{1,3})(d|mo)$/i.exec(label)
 const key=compact?periodKey('Last '+compact[1]+(compact[2].toLowerCase()==='d'?' days':' months')):periodKey(label)
 if(!key)throw Error(uncertain)
 return key
}

function filenamePeriod(raw:string,now:number){
 const value=raw.toLowerCase().replace(/[._-]+/g,' ')
 let unparsed=value
 const found=new Set<string>()
 for(const m of raw.matchAll(/(?:^|[^a-z0-9])(\d{4}(?:[._-]\d+)+)(?![a-z0-9])/gi)){
  const date=m[1].replace(/[._]/g,'-')
  if(!isPreviousMonthDate(date.length===7?date+'-01':date,now))return
  unparsed=unparsed.replace(date.replaceAll('-',' '),' ')
  found.add('previous')
 }
 for(const m of value.matchAll(/(?<!\d)(\d{4})年(\d+)月(?:(\d+)日)?/g)){
  const date=[m[1],m[2].padStart(2,'0'),(m[3]??'1').padStart(2,'0')].join('-')
  if(!isPreviousMonthDate(date,now))return
  unparsed=unparsed.replace(m[0],' ')
  found.add('previous')
 }
 for(const m of value.matchAll(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{4}\b/g)){
  if(!isPreviousMonthName(m[0],now))return
  unparsed=unparsed.replace(m[0],' ')
  found.add('previous')
 }
 if(/(?:下|后|前|再过)\s*\d+\s*(?:天|个月)|\d+\s*(?:天|个月)\s*(?:之?[前后]|以[前后])/u.test(value))return
 const rolling=/(?<![a-z0-9])(?:(?:last|past)\s+)?([1-9]\d{0,2})\s*(days?|d|months?|mo|天|个月)(?![a-z0-9])/g
 for(const m of value.matchAll(rolling))
  found.add(m[1]+(/^(?:d|天)/.test(m[2])?'d':'mo'))
 const labels=/\b(last month|previous month|this month|month to date|this year|year to date|yesterday|today|day|month|year)\b|今天|今日|昨天|昨日|上个月|上月|本月|今年|本年/g
 for(const m of value.matchAll(labels)){
  const word=m[0]
  if((word==='month'||word==='day')&&/\d\s*$/.test(value.slice(0,m.index)))continue
  if(word==='month'&&found.has('previous')&&/^\s+\d{4} \d{2}\b/.test(value.slice(m.index+word.length)))continue
  found.add(/^(?:yesterday|昨天|昨日)$/.test(word)?'yesterday':/^(?:today|day|今天|今日)$/.test(word)?'today':
   /^(?:上个月|上月|last month|previous month)$/.test(word)?'previous':/year|今年|本年/.test(word)?'year':'month')
 }
 if(found.size!==1)return
 const [key]=found
 // A recognized label cannot override an extra date or qualifier.
 const rest=unparsed.replace(rolling,' ').replace(labels,' ')
 if(/[\p{N}年月日周季]|未来|将来|接下来|今后|随后|即将|以后|之后|下个|后续|预测|预计|往后|明天|后天|以前|之前|天前|天后|起算|倒数/u.test(rest)||rest.split(/[^a-z]+/).some(timeMarker))return
 return key
}

function matchesDownloadQuery(query:URLSearchParams,key:string,now:number){
 // A separate range may override the period, even when that period matches.
 for(const name of query.keys()){
  const field=name.replace(/[-_\[\]]/g,'')
  if(/^(?:date|time|range)?(?:from|to|start|end|range|since|until)(?:date|time|at)?$/i.test(field))return false
 }
 return matchesPeriodQuery(query,key,now)
}

function matchingLinks(item:Download,key:string,source:URL|undefined,now:number){
 for(const raw of [item.url,item.finalUrl]){
  if(raw&&!matchesDownloadQuery(new URL(raw).searchParams,key,now))return false
 }
 if(!item.referrer)return true
 const ref=new URL(item.referrer)
 // Origin-only referrers give no page evidence. A more specific referrer
 // must agree with the current tab, ignoring only unrelated shortcut hints.
 if(ref.href===ref.origin+'/')return true
 if(!matchesDownloadQuery(ref.searchParams,key,now))return false
 return !source||ref.pathname===source.pathname&&!ref.hash&&
  ['period','date'].every(field=>ref.searchParams.get(field)===source.searchParams.get(field))
}

// The regular parser groups "this month" and "month" together. For a
// location hint, require a bare trailing month after a recognizable label.
const timeWord=/^(?:last|previous|past|prior|this|current|next|following|upcoming|earlier|later|ago|before|after|future|forthcoming|ahead|forecast|today|yesterday|tomorrow|now|all|to|date|time|period|daily|weekly|monthly|quarterly|yearly|annual|wtd|mtd|qtd|ytd|(?:hour|day|week|weekend|month|quarter|year)s?)$/
const weekdayWord=/^(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)$/
const monthWord=/^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/
function timeMarker(part:string){return timeWord.test(part)||monthWord.test(part)||weekdayWord.test(part)}
function bareMonth(stem:string){
 const words=stem.trim().toLowerCase().split(/\s+/)
 if(words.pop()!=='month')return false
 const site=words.at(-1)??''
 if(/^[a-z]+(?:[-.][a-z]+)*\.[a-z]+$/.test(site)){
  if(site.split(/[.-]/).some(timeMarker))return false
  words.pop()
  // Some providers use "Brand export brand.example month".
  if(words.length===2&&words[1]==='export'&&words[0]===site.split('.')[0])return true
 }
 return words.length>0&&words.every(word=>/^(?:exports?|stats|statistics|analytics|reports?|导出|统计|报表|统计导出|报表导出)$/.test(word))
}

function receipt(item:Download,requested:string,now:number,onAmbiguous?:AmbiguousHandler):Receipt|undefined{
 if(item.state!=='complete'||item.danger!=='safe'||item.exists!==true||item.error||item.paused)return
 const bytes=item.fileSize===-1?item.bytesReceived:item.fileSize
 if(!Number.isSafeInteger(bytes)||bytes<=0||!Number.isSafeInteger(item.bytesReceived)||item.bytesReceived<=0)return
 const name=item.filename.split(/[\\/]/).at(-1)??''
 if(!name||name.length>255||/[\p{Cc}\p{Cf}]/u.test(name)||!/(?:^|[^a-z])(?:exports?|stats|statistics|analytics|reports?)(?![a-z])|导出|统计|报表/i.test(name))return
 const format=/\.zip$/i.test(name)?'zip':/\.csv$/i.test(name)?'csv':undefined
 if(!format)return
 const mime=item.mime?.split(';')[0].trim().toLowerCase()
 if(mime&&mime!=='application/octet-stream'&&!(format==='zip'?
   /^(?:application\/(?:zip|x-zip-compressed|x-zip|x-compressed))$/.test(mime):
   /^(?:text\/(?:csv|plain)|application\/(?:csv|vnd.ms-excel))$/.test(mime)))return
 const stem=name.slice(0,-4),period=filenamePeriod(stem,now)
 if(period===requested)return {format,bytes}
 if(onAmbiguous&&requested==='previous'){
  // Ignore Chrome's duplicate number only when locating an unverified file.
  const hint=stem.replace(/ \([1-9]\d{0,2}\)$/,'')
  if(bareMonth(hint)&&filenamePeriod(hint,now)==='month')onAmbiguous({id:item.id,format,bytes})
 }
}

/** Observe only a newly created download. Keep its id and timestamp while the
 * action settles, then verify that single id once. No polling or history scan. */
export async function verifiedDownload(origin:string,period:string,action:()=>Promise<void>,signal?:AbortSignal,
 sourcePage?:string,onAmbiguous?:AmbiguousHandler):Promise<Receipt>{
 if(active)throw Error(busy)
 const chrome=(globalThis as unknown as {chrome?:ChromeReceipts}).chrome
 if(!chrome?.permissions?.contains)throw Error(missing)
 if(!sameSite(origin,origin,false)||typeof period!=='string'||!period||period.length>64)throw Error(uncertain)
 const requested=requestedPeriod(period)
 if(sourcePage!==undefined&&!sameSite(sourcePage,origin,false))throw Error(uncertain)
 const source=sourcePage?new URL(sourcePage):undefined
 active=true
 try{
  return await new Promise<Receipt>((resolve,reject)=>{
   let done=false,invoked=false,returned=false,checking=false
   let since=0,id:number|undefined,createdAt:number|undefined,complete=false
   let quiet:ReturnType<typeof setTimeout>|undefined
   const stop:Array<()=>void>=[]
   const limit=setTimeout(()=>finish(),15000)
   function finish(result?:Receipt,reason=uncertain){
    if(done)return
    done=true
    clearTimeout(limit)
    clearTimeout(quiet)
    for(const unsubscribe of stop)try{unsubscribe()}catch{/* The extension may have unloaded. */}
    if(result)resolve(result)
    else reject(Error(reason))
   }
   function listen<T>(hook:Hook<T>,fn:(event:T)=>void){
    hook.addListener(fn)
    stop.push(()=>hook.removeListener(fn))
   }
   const abort=()=>finish(undefined,'已取消下载核验，请先检查浏览器下载记录。')
   const allowed=()=>chrome!.permissions.contains({permissions:['downloads']})
   async function start(){
    if(signal?.aborted){abort();return}
    signal?.addEventListener('abort',abort,{once:true})
    stop.push(()=>signal?.removeEventListener('abort',abort))
    if(await allowed()!==true||!chrome?.downloads){finish(undefined,missing);return}
    if(done)return
    const api=chrome.downloads
    function settle(){
     if(done||checking||!returned||!complete||id===undefined)return
     checking=true
     const expected=id
     // Keep listening while checking for another same-origin candidate.
     quiet=setTimeout(()=>{
      void (async()=>{
       if(done)return
       const grant=await allowed()
       if(done)return
       if(grant!==true){finish();return}
       const rows=await api.search({id:expected})
       if(done)return
       const row=rows[0]
       if(rows.length!==1||!row||row.id!==expected||candidate(row,origin,since)!==createdAt){finish();return}
       if(!matchingLinks(row,requested,source,since)){finish();return}
       // The source query was validated at click time. A missing period
       // passes that check but provides no evidence for a location hint.
       finish(receipt(row,requested,since,source?.searchParams.has('period')?onAmbiguous:undefined))
      })().catch(()=>finish())
     },1200)
    }
    listen(api.onCreated,item=>{
     if(!invoked||done)return
     const at=candidate(item,origin,since)
     if(at===undefined)return
     if(!matchingLinks(item,requested,source,since)){finish();return}
     if(id!==undefined&&item.id!==id){finish();return}
     id=item.id
     createdAt=at
     if(item.state==='interrupted'||item.error){finish();return}
     complete=item.state==='complete'
     settle()
    })
    listen(api.onChanged,delta=>{
     if(done||id===undefined||id!==delta.id)return
     if(delta.state?.current==='interrupted'||delta.exists?.current===false||delta.error?.current){finish();return}
     if(delta.state?.current==='complete'){complete=true;settle()}
    })
    listen(api.onErased,removed=>{if(removed===id)finish()})
    if(chrome.permissions.onRemoved)listen(chrome.permissions.onRemoved,p=>{
     if(p.permissions?.includes('downloads'))finish()
    })
    if(done)return
    since=Date.now()
    if(source&&!matchesDownloadQuery(source.searchParams,requested,since)){finish();return}
    invoked=true
    await action()
    returned=true
    settle()
   }
   void start().catch(()=>finish(undefined,invoked?uncertain:missing))
  })
 }finally{active=false}
}
