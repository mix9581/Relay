import type {Control} from '../shared/protocol.js'
import {formInfo} from './numeric-form.js'
import {permitURL} from './policy.js'
import {helpTitle,helpEndpoint,helpCaption,safeHelpHeading,helpTerm,queryName} from './help-query.js'
import {publicArea,scripted,type Visible} from './public-search.js'

type IconQuery={origin:string;action:string;method:string;target:string;searchPath:string;field:string;caption:string;term:string;heading:string}

// This only qualifies the existing Enter action on a verified public search
// field. An icon alone never creates a button action or a new permission.
export function validIconQuery(q:IconQuery){
 if(q.method!=='get'||q.target!==''&&q.target!=='_self'||!helpEndpoint.test(q.searchPath)||
  q.action!==q.origin+q.searchPath||!/^https:\/\//.test(q.origin)||
  !queryName.test(q.field)||!helpCaption.test(q.caption.trim())||
  !helpTitle.test(q.heading)||!safeHelpHeading(q.heading)||!helpTerm(q.term))return false
 try{return permitURL(q.action,q.origin)===q.action}catch{return false}
}
const excluded='a,iframe,form,object,[contenteditable],[form],[formaction],[formmethod],[formtarget],[formenctype],[formnovalidate],'+
 '[command],[commandfor],[popovertarget],[aria-haspopup],[aria-controls],[data-private],[role=link],[role=button],[role=menuitem],'+
 '[aria-disabled=true],[list],[onclick],[onmousedown],[onpointerdown],[onsubmit],[ping],[download]'
export function iconQuery(input:HTMLInputElement,button:HTMLElement,c:Control,visible:Visible){
 const form=input.form
 if(!form||!(button instanceof HTMLButtonElement)||button.type!=='submit'||button.form!==form||button.disabled||
    c.role!=='search'||!c.searchPath||c.risky||c.disabled||!visible(input)||!visible(button)||
    !form.contains(input)||!form.contains(button)||form.querySelector(excluded)||scripted(form)||scripted(button)||
    form.onsubmit||form.hasAttribute('onsubmit')||!publicArea(form)||!publicArea(input)||!publicArea(button))return false
 const {action,method,target,elements}=formInfo(form)
 if(elements.length!==2||!Array.from(elements).every(e=>e===input||e===button)||
    form.innerText.trim()||button.name||button.value||button.textContent?.trim()||
    button.matches('[title],[aria-label],[aria-labelledby],[aria-describedby],[role]')||
    !button.querySelector('svg')||button.querySelector('svg title,svg image,svg a,svg script,foreignObject'))return false
 const a=input.getBoundingClientRect(),b=button.getBoundingClientRect()
 if(a.width<50||b.width<12||b.width>100||b.height>100||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<6||
    Math.max(b.left-a.right,a.left-b.right)>64)return false
 return validIconQuery({origin:location.origin,action,method,target,searchPath:c.searchPath,field:input.name,
   caption:c.label,term:input.value,heading:document.title})
}
