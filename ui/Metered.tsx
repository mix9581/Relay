import {useState,type Ref} from 'react'
import {meterDuration,validMeterQuote} from '../shared/metered.js'
import type {UiCommand,UiState} from '../shared/protocol.js'
import {lossyTableText} from '../shared/public-table.js'
import {explicitRequest} from '../shared/task-commands.js'
import type {Common} from './Common.js'

type MeterCommand=Extract<UiCommand,{kind:'meter'}>
type Meter=NonNullable<UiState['meter']>
type Editor={hourInput?:Ref<HTMLInputElement>}

export function meterDraft(field:{value:string;validity:{valid:boolean}}|null){
 return field&&!field.validity.valid?null:field?.value??''
}

function validHours(hours:number){
 return Number.isInteger(hours)&&hours>=1&&hours<=8760
}

export function currentMeter(s:UiState){
 const offer=s.meter
 if(!s.canLearn||!s.settings.remote)return
 if(typeof offer?.key!=='string'||!offer.key.trim()||!s.connected||s.localOnly||s.selected||s.receipt||s.handoff||s.insights||s.background||
    (s.phase!=='idle'&&s.phase!=='ready')||!validMeterQuote(offer.quote))return
 if(offer.review&&!validHours(offer.targetHours??offer.quote.hours))return
 return offer
}

/** A number field can expose an empty value for invalid input. Only a real blank keeps the current hours. */
export function meterPreview(offer:Meter,value:string|null):MeterCommand|null{
 if(value===null||!/^\d*$/.test(value))return null
 const hours=value===''?offer.quote.hours:Number(value)
 return validHours(hours)?{kind:'meter',action:'preview',key:offer.key,hours}:null
}

export function meterIntent(s:UiState,text:string,draft:string|null=''):MeterCommand|null|undefined{
 if(!s.meter)return
 const offer=currentMeter(s)
 const q=explicitRequest(text).replace(/^(?:麻烦(?:帮我)?|帮我)\s*/u,'')
 if(/^(?:确认(?:并)?核对费用(?:明细)?|confirm (?:the )?(?:cost|fee) check|confirm (?:and )?check (?:costs|fees))$/u.test(q)){
  return offer?.review?{kind:'meter',action:'check',key:offer.key}:null
 }
 if(/^(?:取消(?:费用核对|核对费用|预览)?|cancel(?: (?:cost check|preview))?)$/u.test(q)){
  if(!s.meter.review&&(q==='取消'||q==='cancel'))return
  return offer?.review?{kind:'meter',action:'cancel',key:offer.key}:null
 }
 if(/^(?:预览(?:当前)?费用(?:明细)?|preview (?:the )?(?:(?:current )?(?:cost|fee) (?:details|breakdown)|current cost))$/u.test(q)){
  return offer?meterPreview(offer,draft):null
 }
 // Prefer the page's own configuration over a saved default, even when
 // the phrasing would also match a learned hourly task.
 const specified=meterDuration(text)
 if(specified)return offer?meterPreview(offer,specified):null
 const duration=q.match(/^(?:(?:把|将)?时长)?改(?:为|成)\s*(\d+)\s*小时$/u)
  ??q.match(/^(?:estimate(?: (?:costs?|fees?))?(?: for)?|preview cost details for|(?:change|set)(?: (?:the )?duration)? to) (\d+)\s*(?:hours?|hrs?|h)$/u)
 if(duration)return offer&&!lossyTableText(text)?meterPreview(offer,duration[1]):null
 // Keep malformed or compound commands out of the general task dispatcher.
 if(s.meter.review&&/取消(?:预览|核对|并|后|吗|[?,。]|$)|\bcancel(?: preview| and\b|[?,.]|$)/u.test(q))return null
 if(/预览(?:当前)?费用|核对费用|取消费用核对|(?:按|改为|改成|试算|估算|核对).*小时/u.test(q))return null
 if(/\b(?:(?:preview|confirm) .*?\b(?:costs?|fees?)\b|(?:estimate|change|set) .*?(?:\b|\d)(?:hours?|hrs?|h)\b|cancel cost check)/u.test(q))return null
}

function Hours({offer,send,t,hourInput}:Pick<Common,'send'|'t'>&Editor&{offer:Meter}){
 const [draft,edit]=useState<string|null>('')
 const command=meterPreview(offer,draft)
 return <>
  <label className="row">
   <span>{t('时长（小时，可选）','Hours (optional)')}</span>
   <span className="fields">
    <input type="number" inputMode="numeric" min={1} max={8760} step={1} placeholder={String(offer.quote.hours)}
     ref={hourInput} aria-invalid={!command} onInput={event=>edit(meterDraft(event.currentTarget))}/>
   </span>
  </label>
  {command?<small>{t('留空沿用当前时长，其他条件保持不变。','Leave blank to keep the current hours. All other settings stay the same.')}</small>:
   <small role="alert">{t('请输入 1 到 8760 之间的整数。','Enter a whole number from 1 to 8760.')}</small>}
  <div className="actions">
   <button type="button" className="button primary" disabled={!command} onClick={()=>{if(command)send(command)}}>
    {t('预览费用明细','Preview cost details')}
   </button>
  </div>
 </>
}

export function Metered({s,send,t,hourInput}:Common&Editor){
 const offer=currentMeter(s)
 if(!offer||s.contextHelp?.currentMeter&&!s.contextHelp.finished&&!offer.review)return null
 const {quote:q,key,review,targetHours=q.hours}=offer
 const duration=(n:number)=>n+t(' 小时',n===1?' hour':' hours')
 return <section className="continuation" aria-label={t('按量费用核对','Usage cost check')}>
  <div className="next-help">
   <h3>{t('原站当前价格','Current site price')} · {duration(q.hours)} · <bdi>{q.total}</bdi></h3>
   {review?<>
    <div>
     <bdi>{q.region}</bdi> · <bdi>{q.model}</bdi> × {q.quantity}
     <small>{q.cpu} {t('核','vCPU')} · {q.memory} GiB {t('内存','RAM')} · <bdi>{q.diskType}</bdi> {q.diskSize} GiB · <bdi>{q.level}</bdi></small>
    </div>
    <b>{t('本次核对','Check for')} {duration(targetHours)}</b>
    <small>{t('尚未修改网页。确认后只在原站价格计算器中按上述时长查看费用明细，其他条件不变。不会加入清单或下单。',
     'The page is unchanged. After confirmation, only the hours above will be used in the site calculator to view cost details. Nothing will be added to a list or ordered.')}</small>
    <div className="actions">
     <button type="button" className="button primary" onClick={()=>send({kind:'meter',action:'check',key})}>{t('确认核对费用','Confirm cost check')}</button>
     <button type="button" className="button" onClick={()=>send({kind:'meter',action:'cancel',key})}>{t('取消','Cancel')}</button>
    </div>
   </>:<Hours key={key} hourInput={hourInput} offer={offer} send={send} t={t}/>}
  </div>
 </section>
}
