import type {UiCommand,UiState} from '../shared/protocol.js'
import {explicitRequest} from '../shared/task-commands.js'

type Shortcut={label:string;command:Extract<UiCommand,{kind:'select'}>}
const normalized=(s:string)=>s.normalize('NFKC').replace(/\s+/gu,' ').trim().toLowerCase()

/** These are the public headings of a checked reference. They do not imply
 * actual use, popularity or the ability to perform the underlying operation. */
export function referenceShortcuts(s:UiState,filter:string):Shortcut[]{
 if(filter||s.focus||s.selected||s.answer||s.receipt||s.locator||s.handoff||s.contextHelp||s.background||
   !s.connected||!s.settings.remote||s.phase!=='ready'&&s.phase!=='idle')return []
 const item=s.skills.find(i=>i.id===s.suggestion)
 if(!item?.referenceChoices||item.status!=='ready'||item.taskKind!=='reference'||item.workflow||item.offPage||
   !item.version||item.fields.length!==1)return []
 const field=item.fields[0],options=field.choices
 if(field.id!=='p1'||field.kind!=='select'||!field.required||!options||options.length<2||options.length>32||
   options.some(o=>!normalized(o))||new Set(options.map(normalized)).size!==options.length)return []
 return options.slice(0,3).map((label,index)=>({label,command:{kind:'select',id:item.id,option:{version:item.version,index}}}))
}

export function referenceIntent(text:string,list:Shortcut[]){
 const q=explicitRequest(text)
 const order=/^预览第?([一二两三四五六七八九十]|\d{1,2})(?:项|条|个)资料$/.exec(q)??/^preview reference (\d{1,2})$/.exec(q)
 if(order){
  const n=Number(order[1])||'零一二三'.indexOf(order[1].replace('两','二'))
  return list[n-1]?.command??null
 }
 const name=/^(?:预览|preview )\s*(.{1,90})$/u.exec(q)?.[1].replace(/^[「“](.+)[」”]$/u,'$1')
 if(!name)return
 return list.find(item=>normalized(item.label)===name)?.command
}
