import {reportChoice} from './report-request.js'
import {planChoice} from './plan-choice.js'
import {workflowChoices} from './workflow-choices.js'
import {tableFields} from './table-fields.js'
import {hasExclusion,menuChange,catalogueChoice,readChoice,suppliedFields} from './request.js'
import {menuReply} from '../shared/task-commands.js'
import {directedMenus} from './directions.js'
import {norm} from '../core/observe.js'
import {jsonString,list,num,object,think,type Interpretation} from '../core/mind.js'
import {stopped,type Experience,type Skill} from '../core/types.js'
import {harmful,hasSecret,sensitiveField} from '../shared/policy.js'

type Labels={field:string;names:{index:number;literal:string;alternative:string}[]}
const han=/\p{Script=Han}/u
const latin=/\p{Script=Latin}/u
const safe=(s:string)=>!!s&&s.length<=64&&!hasSecret(s)&&!sensitiveField(s)&&!harmful(s)&&
 !/[\n\r<>@{}]|https?:/i.test(s)

/** Translation is an extra check, never authorization. The translator sees
 * the public menu in its original order, not the requested choice or message. */
export async function bindRequest(x:Experience,s:Skill,text:string,proposals:Interpretation['params'],localOnly=false){
 if(s.table)return tableFields(s,text,proposals)
 const bound=reportChoice(s,text)??workflowChoices(s,text)??planChoice(s,text,true)
 if(bound)return {...bound,translations:[]}
 const label=menuChange(text)
 const edit=label&&menuReply(label,s.fields)
 const pair=directedMenus(s,text,proposals,hasExclusion(text))
 const values=suppliedFields(s,text,edit&&!proposals.some(p=>p.field===edit.field)?[...proposals,edit]:proposals,pair)
 const translations:string[]=[]
 const reset=new Set<string>(pair?.reselect),uncertain=new Set<string>()
 // A whole label such as "Not started" owns the negative words it contains.
 const denied=hasExclusion(text)&&!s.fields.some(f=>f.kind==='select'&&readChoice(text,f.choices??[]))
 // A model may correctly return no value for a negative instruction. The
 // old page value or an unsubmitted menu edit must not win in its place.
 const groups=s.fields.flatMap(f=>{
  const options=f.choices
  if(f.kind!=='select'||!options||Object.hasOwn(values,f.id)||pair?.managed.has(f.id))return []
  const candidates=proposals.filter(p=>p.field===f.id)
  const catalogue=s.steps.at(-1)?.anchor.catalogueField===f.id
  const direct=catalogue?catalogueChoice(text,options):readChoice(text,options)
  if(direct!==undefined){
   if(direct===null||candidates.length||label===norm(direct))reset.add(f.id)
   return []
  }
  const requested=candidates.length===1?options.find(o=>norm(o)===norm(candidates[0].value)):undefined
  const names=requested?[requested]:options
  const language=han.test(text)&&names.some(v=>!han.test(v)&&latin.test(v))?'zh':
    latin.test(text)&&names.some(v=>han.test(v))?'en':undefined
  if(candidates.length)reset.add(f.id)
  else if(denied&&language)uncertain.add(f.id)
  if(!language||options.length<2||options.length>32||!options.every(safe))return []
  if(!denied&&(!requested||requested.length<2||/\d/.test(requested)||norm(text).includes(norm(requested))))return []
  return [{field:f.id,options,language,requested}]
 })
 // Resolve each menu independently. An unrelated literal match or a
 // successful translation elsewhere cannot clear an unverified denial.
 const pending=()=>({values,translations,reselect:s.fields.filter(f=>reset.has(f.id)||uncertain.has(f.id)).map(f=>f.id)})
 if(localOnly||!groups.length)return pending()
 try{
  const result=await think<{groups:Labels[]}>(x,'翻译','localize',[
   'Translate each public menu to its indicated language (zh is Simplified Chinese and en is English). Match every item by its zero-based index. This is a dictionary task only.',
   'For each provide a short, exact UI translation, and optionally one equally specific, standard alternative in that language. Retain distinctions between similar statuses. No vague terms, guessed mappings, examples, abbreviations for longer labels, or instructions. Leave ambiguous translations empty. Use only the menu, never assume any intended choice.',
   JSON.stringify(groups.map(({field,options,language})=>({field,options,language})))
  ].join('\n'),object({groups:list(object({field:jsonString,names:list(object({index:num,literal:jsonString,alternative:jsonString}))}))}))
  for(const {field,options,requested,language} of groups){
   const matching=result.groups.filter(m=>m.field===field)
   const names=matching[0]?.names
   if(matching.length!==1||names?.length!==options.length||names.some((m,i)=>m.index!==i))continue
   const aliases=new Map<string,Set<string>>()
   for(const {index,literal,alternative} of names){
    for(const word of [literal,alternative,options[index]]){
     const key=norm(word)
     if(!safe(key))continue
     const set=aliases.get(key)??new Set<string>()
     set.add(options[index])
     aliases.set(key,set)
    }
   }
   const mention=readChoice(text,[...aliases.keys()])
   const script=language==='zh'?han:latin
   if(mention===undefined){
    // Absence is informative only when every entry has a distinct,
    // usable translation. Partial dictionaries cannot rule out a match.
    const complete=names.every(({literal,alternative})=>[literal,alternative].some(word=>{
     const key=norm(word)
     return key.length>=2&&script.test(key)&&aliases.get(key)?.size===1
    }))
    if(complete)uncertain.delete(field)
    continue
   }
   if(mention===null){reset.add(field);continue}
   if(mention.length<2||!script.test(mention))continue
   const optionsFor=aliases.get(mention)
   // A dictionary must not turn the user's rejection into a positive label.
   const swallowedDenial=denied&&hasExclusion(mention)&&requested&&!hasExclusion(requested)&&!/^未|^非|^无/.test(requested)
   if(!requested||swallowedDenial||requested.length<2||/\d/.test(requested)||optionsFor?.size!==1||!optionsFor.has(requested)){
    reset.add(field)
    continue
   }
   reset.delete(field)
   uncertain.delete(field)
   values[field]=requested
   translations.push('「'+mention+'」 → '+requested)
  }
 }catch(e){
  if(stopped(e)||x.signal.aborted)throw e
  // If the translator is unavailable the original menu remains user-selectable.
 }
 return pending()
}
