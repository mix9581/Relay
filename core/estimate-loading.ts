import type {Observation} from '../shared/protocol.js'
import {delay,digest,norm,observe} from './observe.js'
import {Stop,type Experience} from './types.js'

const title=/^(?:(?:产品|服务|资源|云资源|实例)?(?:价格|费用|成本|资源|报价|资费|计费|定价)(?:计算器|估算器?|预估|试算|测算|模拟器)|(?:pricing|price|cost|resource|cloud cost) (?:calculator|estimator))$/i

/** A selected public pricing tab can be visible long before the data
 * arrives. A link, a search suggestion or an inactive tab proves nothing. */
export function pricePanel(p:Observation){
 if(p.sensitive||p.protectedText||p.unstableURL||p.denied||p.verification||p.reportView||p.workflowOpener)return
 const active=p.controls.filter(c=>c.role==='tab'&&c.selected===true&&title.test(norm(c.label)))
 if(active.length!==1||active[0].disabled||active[0].risky||active[0].href||active[0].outbound)return
 return norm(active[0].label)
}
export function pricesLoading(p:Observation){return !p.workflow&&!!pricePanel(p)}

// Ref and form numbers are assigned again on every observation. Keep only
// local digests for the visible inputs, independent of newly mounted menus.
function inputStamps(page:Observation,known?:Map<string,string[]>){
 const stamps=new Map<string,string[]>()
 for(const c of page.controls){
  if(!['textbox','number','search','select','checkbox','radio'].includes(c.role))continue
  const key=digest([c.role,norm(c.group),norm(c.label),norm(c.hint)])
  if((c.disabled||c.risky)&&!known?.has(key))continue
  const values=stamps.get(key)??[]
  values.push(digest([c.value??'',!!c.selected,!!c.risky]))
  stamps.set(key,values)
 }
 return stamps
}
export function guardPriceInputs(first:Observation){
 const known=inputStamps(first)
 return (page:Observation)=>{
  // Some radios move into the dedicated workflow as it mounts. Compare
  // matching groups as multisets, then remember newly mounted defaults.
  for(const [key,values] of inputStamps(page,known)){
   const previous=known.get(key)??[]
   for(const prior of previous){
    const match=values.indexOf(prior)
    if(match<0)throw new Stop('等待报价时输入条件已变化，请重新核对。','conflict')
    values.splice(match,1)
   }
   if(values.length)known.set(key,[...previous,...values])
  }
 }
}

/** Observe only. Even on the same origin a new page, an edit or another
 * panel invalidates the wait. This helper cannot click or reopen a page. */
export async function waitForPrices(x:Experience,tab:string,first:Observation,checkInputs=guardPriceInputs(first)){
 const selected=pricePanel(first)
 if(!selected||first.workflow)return first
 const start=Date.now()
 x.note('业务核对','observe','原站的价格计算器已打开，正在等规格和价格加载。')
 let page=first,reads=0
 for(const ms of [800,1200,1600,2100,2600,3000,3200,3600,3900,4000,4000,4000,4000]){
  if(Date.now()-start>40_000)break
  await delay(ms,x.signal)
  page=await observe(x,tab)
  reads++
  if(page.url!==first.url||page.protectedText||page.unstableURL||page.reportView||page.workflowOpener||
     page.workflow&&page.workflow.kind!=='estimate'||pricePanel(page)!==selected)
   throw new Stop('等待报价时页面或选项卡已变化，请重新核对。','conflict')
  checkInputs(page)
  if(page.workflow)break
 }
 x.audit('workflow.mounted',{ms:Date.now()-start,reads,ready:!!page.workflow})
 return page
}
