import type {LocalPage,LocalTopic,LocalIssue,UiCommand,PreviousEntry} from './protocol.js'

const issues:Record<LocalTopic,readonly LocalIssue[]>={
 invoice:['entry','type','tax','result'],billing:['entry','period','cost','result'],report:['entry','period','format','result']
}
export function localTopic(topic:unknown):LocalPage{
 if(topic==='protected')return 'protected'
 return typeof topic==='string'&&Object.hasOwn(issues,topic)?topic as LocalTopic:'private'
}

/** Restricted screens send only fixed choices or display preferences, never text. */
export function localCommand(cmd:UiCommand){
 if(!cmd||typeof cmd!=='object')return false
 if(['refresh','dismiss','stop'].includes(cmd.kind))return Object.keys(cmd).length===1
 if(cmd.kind==='memory')return Object.keys(cmd).length===2&&(cmd.action==='clear'||cmd.action==='disable')
 if(cmd.kind==='configure')return !!cmd.settings&&Object.keys(cmd).length===2&&
  Object.entries(cmd.settings).every(([k,v])=>k==='large'&&typeof v==='boolean'||
   k==='language'&&(v==='zh'||v==='en')||(k==='remote'||k==='vision')&&v===false||k==='mode'&&v==='semantic')
 if(cmd.kind!=='localHelp'||typeof cmd.topic!=='string'||!Object.hasOwn(issues,cmd.topic)||!issues[cmd.topic].includes(cmd.issue))return false
 if(cmd.action==='request'||cmd.action==='handoff')return Object.keys(cmd).length===4
 return (cmd.action==='solved'||cmd.action==='stuck')&&Object.keys(cmd).length===5&&
  typeof cmd.feedbackId==='string'&&/^[0-9a-f]{24}$/.test(cmd.feedbackId)
}

/** A one-tab, one-navigation bookmark has no labels, URLs or field values. */
export function matchesEntry(page:LocalPage|undefined,entry?:PreviousEntry,now=Date.now()){
 if(!entry||typeof entry!=='object'||Object.keys(entry).length!==2||!Number.isSafeInteger(entry.at)||
    now<entry.at||now-entry.at>=600_000||!['invoice','billing','data','report'].includes(entry.activity))return false
 return page==='private'||page===(entry.activity==='data'?'report':entry.activity)
}
