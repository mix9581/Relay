import type {Observation} from '../shared/protocol.js'
import {safePage} from './observe.js'
import type {Params,Skill} from './types.js'
import {validFrame,validWorkflow,workflowEvidence} from './workflow.js'

/** A preview of the current page needs every actual selection and its result.
 * A single learned option can be a useful suggestion even when it is inactive. */
export function currentChoices(skill:Skill,page:Observation):Params|undefined{
 try{
  const view=page.workflow,kind=skill.workflow?.kind
  if(!view||kind!=='estimate'&&kind!=='filter'||skill.paused||!Number.isSafeInteger(skill.verified)||
     skill.verified<0||!validWorkflow(skill))return
  safePage(page,skill.origin)
  if(page.url!==skill.entry||page.unstableURL||page.protectedText||page.settling||page.workflowOpener||page.reportView||
     view.kind!==kind||view.title!==skill.title||view.groups.length!==skill.fields.length||!validFrame(view))return
  if(view.resultKey!==undefined&&(kind!=='filter'||typeof view.resultKey!=='string'||!/^[a-f0-9]{16}$/.test(view.resultKey)))return
  const values:Params={}
  for(const [i,field] of skill.fields.entries()){
   const group=view.groups[i]
   const selected=group.options.find(option=>option.selected)
   if(group.label!==field.label||!selected||!field.choices!.includes(selected.label))return
   values[field.id]=selected.label
  }
  if(workflowEvidence(view))return values
 }catch{return}
}
