import {allowedClick} from '../shared/policy.js'
import type {Control,FieldsGuide,Observation,UiState} from '../shared/protocol.js'
import {publicLabel} from '../shared/trail.js'
import {pointOnly,proposeLocator} from './locator.js'
import {digest,observe} from './observe.js'
import type {Change} from './replay.js'
import {Stop,type Experience} from './types.js'

type Located=Control&{rect:NonNullable<Control['rect']>}
const field=(c:Control)=>['number','search','textbox','select'].includes(c.role)
const located=(c:Control):c is Located=>!!c.rect&&c.rect.width>=10&&c.rect.height>=10&&
  Object.values(c.rect).every(Number.isFinite)
const lookup=/(?:查询|搜索|检索|查找)$|\b(?:search|find|look up|check|lookup)\b/iu
function grouped(p:Observation,action:Control){
 if(!located(action)||action.role!=='button'||!lookup.test(action.label)||!allowedClick(action.label)||
  action.submit||action.href||action.outbound||action.expandable||action.disabled||action.risky||
  !publicLabel(action.label)||!proposeLocator(p,action.ref))return
 const {x,y,width}=action.rect
 // Bounds establish proximity only. No coordinate is ever used for input.
 const sameColumn=(c:Located)=>Math.min(c.rect.x+c.rect.width,x+width)-Math.max(c.rect.x,x)>=Math.min(c.rect.width,width)*.65
 const above=p.controls.filter(located).filter(c=>sameColumn(c)&&c.rect.y<y&&c.rect.y>=y-950)
 const nearer=above.filter(field).sort((a,b)=>b.rect.y-a.rect.y)
 const key=nearer[0]?.group
 if(!key||!key.includes(' · '))return
 const names=key.split(' · ')
 if(names.length<2||names.length>6||new Set(names).size!==names.length||
   p.controls.filter(c=>field(c)&&c.group===key).length!==names.length)return
 const entries=nearer.slice(0,names.length).reverse()
 if(entries.length!==names.length||new Set(entries.map(c=>c.label)).size!==names.length||
    action.guideInputs?.length!==entries.length||entries.some((c,i)=>action.guideInputs![i]!==c.ref))return
 for(const [i,c] of entries.entries()){
  const next=entries[i+1]??action
  const gap=next.rect.y-c.rect.y-c.rect.height
  if(c.group!==key||!names.includes(c.label)||!publicLabel(c.label)||!proposeLocator(p,c.ref)||
     c.disabled||c.risky||c.multiline||c.scope!==action.scope||c.embedded||c.autoText||gap<0||gap>155)return
 }
 if(above.some(c=>!entries.includes(c)&&c.rect.y>=entries[0].rect.y&&
   (field(c)||['button','checkbox','radio','tab'].includes(c.role))))return
 return [...entries,action]
}

function binding(p:Observation,trigger:Control){
 const controls=grouped(p,trigger)
 if(!controls)return
 const stamp=digest([p.url,p.title,p.heading,controls.map(c=>[c.role,c.label,c.hint,c.group,c.scope])]).slice(0,24)
 return {controls,stamp}
}
/** These hints are never saved as learned routes or executable actions. */
export function offerFields(p:Observation,ref:string):FieldsGuide|undefined{
 const trigger=p.controls.find(c=>c.ref===ref)
 const live=trigger&&binding(p,trigger)
 if(live)return {labels:live.controls.slice(0,-1).map(c=>c.label),stamp:live.stamp}
}
type Actions={
 wait:()=>Promise<Change>
 show:(step:NonNullable<UiState['guide']>,detail?:string)=>void
 corrected:(n:number)=>void
}

/** The user performs every change. Focusing a field, typing a partial value or
 * choosing an autocomplete item never silently advances to the next control. */
export async function followFields(x:Experience,initial:Observation,ref:string,stamp:string,events:Actions){
 const en=x.config.language==='en'
 const stop=()=>new Stop(en?'The inputs changed. Check this page again.':'输入区域已变化，请重新查看当前页面。','stale')
 const first=initial.controls.find(c=>c.ref===ref)
 if(!first||offerFields(initial,ref)?.stamp!==stamp)throw stop()
 const current=(p:Observation)=>{
  const candidates=p.controls.filter(c=>c.label===first.label&&c.role===first.role)
  if(candidates.length!==1)throw stop()
  const visit=binding(p,candidates[0])
  if(!visit||visit.stamp!==stamp)throw stop()
  return visit.controls
 }
 const deadline=Date.now()+5*60_000
 let page=initial,index=0,repairs=0,detail=''
 const corrected=()=>{
  if(++repairs>5)throw new Stop(en?'Too many missed steps. Check the page and start again.':'已多次提醒，请检查页面后重新开始。','conflict')
  events.corrected(repairs)
 }
 const wait=async()=>{
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
   const stale=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(stop()),Math.max(0,deadline-Date.now()))})
   const event=await Promise.race([events.wait(),stale])
   if(Date.now()>=deadline||event.reason==='navigation'||event.reason==='return')throw stop()
   return event
  }finally{clearTimeout(timer)}
 }
 for(;;){
  await x.checkpoint()
  if(Date.now()>=deadline)throw stop()
  const controls=current(page),target=controls[index],last=index===controls.length-1
  const proposal=proposeLocator(page,target.ref)
  if(!proposal)throw stop()
  let clicked=false
  const show=(instruction:string,extra?:string)=>events.show({index:index+1,total:controls.length,instruction,pointOnly:true},extra)
  await pointOnly(x,proposal,{
   guard:(fresh,c)=>{
    const group=current(fresh)
    return group[index]===c&&group.slice(0,index).every(previous=>!!previous.value?.trim())
   },
   wait:async()=>{
    const event=await wait()
    clicked=event.reason==='interaction'
    return event
   },
   corrected,
   show:(instruction,repair)=>{
    const hint=last?(en?'Check your entries and choose whether to run the search yourself.':'请核对条件，再自行决定是否点击查询。'):
      (en?'Fill in “'+target.label+'”, then choose Next.':'请填写「'+target.label+'」，填好后点下一步。')
    show(last?instruction:hint,repair||detail||(last?hint:en?'You enter the values. I only point.':'我只指路，内容由你填写。'))
   }
  })
  if(last)return repairs
  if(clicked){
   show(en?'Complete “'+target.label+'”, then choose Next.':'请完成「'+target.label+'」，填好后点下一步。')
   for(;;){
    const event=await wait()
    if(event.reason==='next')break
    if(event.reason==='error')throw stop()
   }
  }
  await x.checkpoint()
  page=await observe(x)
  const latest=current(page)
  const missing=latest.slice(0,index+1).findIndex(c=>!c.value?.trim())
  if(missing>=0){
   corrected()
   index=missing
   detail=en?'No value is visible here yet.':'还没看到这个字段的内容。'
  }else{
   detail=''
   index++
  }
 }
}
