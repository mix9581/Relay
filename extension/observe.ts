import {isHelpArticle} from './article-links.js'
import {businessEntries} from './business-entries.js'
import {observeReport} from './report-action.js'
import type {ReportView} from './report-view.js'
import {observeWorkflow,reservedChoice,type WorkflowPage} from './workflow-choices.js'
import type {Control,AmountRow,Observation,Role,Rect,RecordMatch} from '../shared/protocol.js'
import {accessDenied} from './access-denied.js'
import {confidentialField,excluded,hasPersonalData,needsPerson,visible} from './dom-guard.js'
import {rotatingHeading} from './rotating-heading.js'
import {resourceCaption,resourceDirectory} from './resource-signpost.js'
import {controlLimit,helpLinks,isHelpCaption,prioritizeHelp} from './help-priority.js'
import {publicMeterRoute} from './meter-route.js'
import {publicNavOptions} from './public-nav.js'
import {menuHint,menuHints} from './menu-hints.js'
import {combineSections} from '../shared/public-sections.js'
import {collectPublicTariffs} from './public-tariffs.js'
import {collectPublicSections,passageReader} from './public-sections.js'
import {publicTables} from './public-table.js'
import {repeatedGroup,visibleTitle} from './field-group.js'
import {publicSearch,type PublicSearch} from './public-search.js'
import {cardTitle,printedBook} from './public-search-cards.js'
import {adjacentFields,fieldCaption} from './field-caption.js'
import {filterChoice} from './filter-groups.js'
import {recordLines,filteredRecords} from './record-lines.js'
import {embeddedUnits,resolveEmbedded,type EmbeddedPanel} from './embedded-units.js'
import {sectionControl,protectedSection,sectionOutputNode} from './section-text.js'
import {inlineControl,protectedInline,inlineOutputNode} from './inline-converter.js'
import {passiveControl,protectedPassive,passiveResult} from './passive-transform.js'
import {pairedControl,protectedPair} from './paired-text.js'
import {localFormula,localFormulaControl} from './local-formula.js'
import {gridResults} from './result-grid.js'
import {editionRows} from './edition-rows.js'
import {mathLabels} from './math-labels.js'
import {formInfo,safeNumericPost} from './numeric-form.js'
import {fingerprint,optionDetails,toolFormats,adjacentChoice,queryState,queryInput} from './form-options.js'
import {optionEntries,publicUnitPair,publicUnitResult} from './options.js'
import {canUseToolButton,isToolSource,publicTextForm,previousTextPresent,textResult} from './text-tools.js'
import {calculation,columnLabel,distinguish,inlineCalculation,unitRow} from './context.js'
import {dedicatedLookup,allowedClick,clean,hasSecret,harmful,nonce,permitURL,privateHeading,protectedName,sensitiveField,publicQueryTitle,trimmedURL,titleMatches} from './policy.js'

export {excluded,hasPersonalData,visible} from './dom-guard.js'

export type CurrentControl={element:HTMLElement;control:Control;rawHref?:string;formKey?:string;area?:HTMLElement;searchPair?:PublicSearch;formulaArea?:HTMLElement;grid?:AmountRow[];unitResult?:HTMLTableCellElement;relocate?:(base?:string)=>string|undefined}
export type CurrentPage=WorkflowPage&{report?:ReportView;units?:EmbeddedPanel;targets:Map<string,CurrentControl>}
const candidate='a[href],button,select,input:not([type=hidden]),textarea,summary,label[for],[role=button],[role=link],[role=tab],[role=option],[role=searchbox],[role=combobox],[role=checkbox],[role=radio]'
const noText='script,style,noscript,iframe,svg,template,canvas,textarea,input,select,datalist,option,button,code,pre,video,object,[role=textbox],[role=combobox],'+excluded

export function box(element:Element):Rect{
 const r=element.getBoundingClientRect()
 return {x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)}
}
function sameTab(target:string){
 const resolved=target||document.querySelector<HTMLBaseElement>('base[target]')?.target||'_self'
 return ['_self','_top','_parent'].includes(resolved.toLowerCase())
}
function safeForm(f:HTMLFormElement|undefined|null):boolean {
 if(!f)return true
 const meta=formInfo(f)
 if(meta.method==='post')return safeNumericPost(f)||!!localFormula(f)
 // Ordinary lookup forms never need a field hiding a native form property.
 if(meta.method!=='get'||f.method!==meta.method||f.action!==meta.action||f.target!==meta.target||
    f.elements!==meta.elements||!(meta.elements instanceof HTMLFormControlsCollection)||
    meta.elements.length>160||!sameTab(meta.target))return false
 try{permitURL(meta.action,location.origin)}catch{return false}
 for(const field of Array.from(meta.elements)){
  if(field instanceof HTMLTextAreaElement&&!Node.prototype.contains.call(f,field))return false
  if(!(field instanceof HTMLElement))continue
  if(confidentialField(field)||protectedName(field.getAttribute('name')??''))return false
  if((field instanceof HTMLInputElement||field instanceof HTMLTextAreaElement||field instanceof HTMLSelectElement)&&hasSecret(field.value)&&
   !(field instanceof HTMLSelectElement&&publicUnitPair(field)))return false
 }
 return !Element.prototype.querySelector.call(f,'textarea')||publicTextForm(f)
}
function role(el:HTMLElement):Role {
 if(el instanceof HTMLTextAreaElement)return isToolSource(el)?'textbox':'other'
 if(el instanceof HTMLSelectElement)return el.multiple?'other':'select'
 if(el instanceof HTMLAnchorElement&&el.hasAttribute('href'))return 'link'
 if(el instanceof HTMLButtonElement||el instanceof HTMLDetailsElement||el.tagName==='SUMMARY')return 'button'
 if(el instanceof HTMLInputElement){
  if(['submit','button','image'].includes(el.type))return 'button'
  if(queryInput(el))return 'search'
  if(el.type==='text'&&['numeric','decimal'].includes(el.inputMode))return 'number'
  if(el.type==='text')return 'textbox'
  if(['search','number','checkbox','radio'].includes(el.type))return el.type as Role
 }
 const r=el.getAttribute('role')??''
 if(['button','tab','option','checkbox','radio'].includes(r))return r as Role
 return 'other'
}
function label(el:HTMLElement,r:Role,unit?:string){
 const ids=(el.getAttribute('aria-labelledby')??'').split(/\s+/).filter(Boolean)
 const linked=ids.map(id=>document.getElementById(id)?.innerText??'').join(' ').trim()
 const own=el.getAttribute('aria-label')?.trim()||linked
 if(own)return clean(own)
 if(r==='link'||r==='button'||r==='option'||r==='tab') {
  const text=el.innerText.trim()||(el instanceof HTMLInputElement?el.value:'')||
   el.querySelector('img')?.getAttribute('alt')||el.getAttribute('alt')||el.querySelector('svg title')?.textContent
  if(text)return clean(text)
 }
 if(el instanceof HTMLInputElement||el instanceof HTMLSelectElement||el instanceof HTMLTextAreaElement){
  const labels=Array.from(el.labels??[]).map(l=>{
   if(!l.contains(el))return l.innerText
   const copy=l.cloneNode(true) as HTMLElement
   copy.querySelectorAll('input,button,select,textarea,datalist').forEach(field=>field.remove())
   return copy.textContent
  }).filter(Boolean).join(' ').trim()
  if(labels)return clean(labels)
  if(unit)return unit
  const adjacent=adjacentChoice(el)
  if(adjacent)return clean(adjacent)
  const preceding=el.previousElementSibling
  if(preceding instanceof HTMLElement&&preceding.matches('label,legend')&&visible(preceding))return clean(preceding.innerText)
  const row=el.closest('tr')
  const heading=row?.querySelector('th')
  if(heading&&visible(heading)&&!heading.contains(el))return clean(heading.innerText)
  const column=el instanceof HTMLTextAreaElement?undefined:columnLabel(el,visible)
  if(column)return column
 }
 return clean(el.getAttribute('title')||el.getAttribute('placeholder')||el.getAttribute('name')||
  (r==='search'?'Search':''))
}
export function formOf(el:HTMLElement){
 if(el instanceof HTMLInputElement||el instanceof HTMLButtonElement||el instanceof HTMLSelectElement||el instanceof HTMLTextAreaElement)return el.form
 return el.closest('form')
}
function groupOf(el:HTMLElement,r:Role,caption:string){
 if(['textbox','number','select'].includes(r)){
  const specific=repeatedGroup(el,caption,item=>role(item)===r?label(item,r):undefined,visible)
  if(specific!==undefined)return specific
 }
 const group=el.closest('fieldset,form,section,article,nav,[role=search],[role=radiogroup]')
 const prev=group?.previousElementSibling
 const heading=prev?.matches('h1,h2,h3,h4,legend')?prev:null
 const name=group?.getAttribute('aria-label')??visibleTitle(group?.querySelector('legend,h1,h2,h3,h4'),visible)??visibleTitle(heading,visible)??
  group?.getAttribute('name')??group?.getAttribute('id')
 if(!name)return
 if(hasSecret(name)||sensitiveField(name)||privateHeading(name)||/\b(?:birthdays?|date of birth|dob)\b|生日|出生日期/iu.test(name))return null
 return clean(name,70)
}
export function dedicatedSearch(form:HTMLFormElement,button:HTMLElement,name:string){
 const meta=formInfo(form)
 if(!dedicatedLookup(name)||meta.method!=='get'||!safeForm(form)||
   !(button instanceof HTMLButtonElement||button instanceof HTMLInputElement)||button.type!=='submit'||
   button.hasAttribute('formmethod')||button.hasAttribute('formtarget')||button.hasAttribute('formaction'))return false
 const entries=Array.from(meta.elements).filter(c=>c instanceof HTMLInputElement&&c.type!=='hidden'&&c.type!=='submit')
 return entries.length===1&&entries[0] instanceof HTMLInputElement&&visible(entries[0])&&
        role(entries[0])==='search'&&!form.querySelector('textarea,[contenteditable=true]')
}
function settledURL(el:HTMLAnchorElement){
 try{
  if(el.hasAttribute('download')||el.hasAttribute('ping'))return
  const href=permitURL(el.href,location.origin)
  if(!sameTab(el.target)){
   // Only carry a static public link through this tab. Named targets and scripted controls stay manual.
   const url=new URL(href)
   if(el.target.toLowerCase()!=='_blank'||url.search||url.hash||url.pathname===location.pathname||
      el.hasAttribute('onclick')||el.hasAttribute('onmousedown')||el.hasAttribute('onpointerdown'))return
  }
  return href
 }catch{return}
}
/** A browser may remove original characters before exposing a resolved URL.
 * A query link with ambiguous spelling is unsuitable as a stable route. */
function ambiguousQuery(source:string){
 const query=source.indexOf('?')
 return query>=0&&(/[%#\\\s\u0000-\u001f\u007f]/u.test(source)||
  /(?:^|\/)\.{1,2}(?:\/|$)/u.test(source.slice(0,query)))
}
function externalSignpost(el:HTMLAnchorElement){
 try{
  if(el.matches('[download],[ping],[onclick],[onmousedown],[onpointerdown],[role=button]')||
     el.closest('form,[contenteditable]')||!['','_self','_blank'].includes(el.target.toLowerCase()))return
  const url=new URL(el.href)
  if(url.protocol!=='https:'||url.origin===location.origin||url.port||url.search||url.hash||
     !/^(?:[a-z0-9-]+\.)+[a-z]{2,30}$/i.test(url.hostname)||hasSecret(url.hostname)||
     harmful(url.hostname)||url.pathname.length>145||permitURL(url.href,url.origin)!==url.href)return
  return {outbound:url.hostname,signpost:fingerprint([url.href])}
 }catch{return}
}
// Only give an existing, visible public link a place in the sample. Its
// ordinary description below still owns all risk, URL and permission checks.
function visibleHelpLink(el:HTMLElement,text:string){
 if(!(el instanceof HTMLAnchorElement)||!el.getAttribute('href')?.trim()||!visible(el)||confidentialField(el)||
    el.closest('form,[role=form],dialog,[role=dialog],[contenteditable],[disabled],[aria-disabled=true],[data-user],[data-account],[data-profile],[data-ad]')||
    el.matches('[onclick],[onmousedown],[onpointerdown],[role=button],[aria-labelledby],[aria-haspopup],[aria-expanded],[data-action],[data-href],[data-url],[data-redirect]')||
    el.querySelector('input,textarea,select,button,[contenteditable]')||
    el.innerText.trim().replace(/\s+/gu,' ')!==text||label(el,'link')!==text||
    el.hasAttribute('title')&&el.title.trim()!==text||
    getComputedStyle(el).pointerEvents==='none')return false
 const rect=el.getBoundingClientRect()
 if(rect.right<=0||rect.left>=innerWidth||rect.bottom+scrollY<=0)return false
 const href=settledURL(el)
 if(!href&&!externalSignpost(el))return false
 const url=new URL(el.href)
 return url.href===url.origin+url.pathname&&url.href!==location.href&&!harmful(url.hostname)&&
   !/(?:^|[./_-])(?:chat|livechat|messenger|messages?|hotline|telephone|call)(?:[./_-]|$)/i.test(url.hostname+url.pathname)
}
function pageHelpLinks(){
 const links=document.querySelectorAll<HTMLAnchorElement>('a[href]')
 // A partial scan cannot establish that a visible caption is unique.
 return helpLinks<HTMLElement>(links.length>1550?[]:links,el=>{
  if(!(el instanceof HTMLAnchorElement)||!visible(el))return []
  return [el.innerText,label(el,'link')]
 })
}
/** A public catalogue sometimes hosts its search on a different origin.
 * Only indicate the box. Never read its text or grant permission to fill it. */
function searchSignpost(el:HTMLInputElement,form:HTMLFormElement,ref:string):CurrentControl|undefined{
 try{
  const meta=formInfo(form)
  if(meta.method!=='get'||meta.action!==form.action||meta.elements!==form.elements||
     !['','_self','_blank'].includes(meta.target.toLowerCase())||meta.elements.length>40||
     !el.matches('input[type=search],input[type=text],input:not([type])')||
     el.matches(':disabled,[readonly],[aria-disabled=true],[formaction],[formmethod],[formtarget]')||
     el.closest('[aria-disabled=true]')||getComputedStyle(el).pointerEvents==='none'||!form.contains(el))return
  const u=new URL(meta.action)
  if(u.protocol!=='https:'||u.origin===location.origin||u.search||u.hash||u.port||
     !/^(?:[a-z0-9-]+\.)+[a-z]{2,30}$/i.test(u.hostname)||hasSecret(u.hostname)||
     harmful(u.hostname)||u.pathname.length>145||permitURL(u.href,u.origin)!==u.href)return
  const semantics=[meta.id,meta.name,form.getAttribute('role'),u.pathname,u.hostname.split('.')[0]].join(' ')
  const named=queryInput(el)||/^(?:key|k|wd|s|words?|text|term)$/i.test(el.name)
  if(!named||el.type!=='search'&&el.getAttribute('role')!=='searchbox'&&!/search|query|find|lookup|检索|搜索/i.test(semantics))return
  for(const field of Array.from(meta.elements)){
   if(field===el||!(field instanceof HTMLElement))continue
   if(confidentialField(field)||field.matches('[formaction],[formmethod],[formtarget],textarea')||
      field instanceof HTMLInputElement&&!['button','submit','hidden','image','radio','checkbox','reset'].includes(field.type))return
  }
  const label=/^zh\b/i.test(document.documentElement.lang)||/\p{Script=Han}/u.test(document.title)?'站内搜索框':'Site search'
  return {element:el,formKey:[meta.action,meta.method,meta.target,meta.id].join('|'),control:{
   ref,label,role:'search',risky:true,outbound:u.hostname,signpost:fingerprint(['search',u.href,el.name,meta.method]),rect:box(el)}}
 }catch{return}
}
function optionalN(input:string){
 return input!==''&&Number.isFinite(Number(input))?Number(input):undefined
}
/** A detail link must be the primary visible link of a single public result row.
 * Ignore navigation, forms, ads, downloads and links with transient parameters. */
function listingTitle(el:HTMLElement,href:string,expected?:string){
 const u=new URL(href)
 if(u.search||u.hash||u.pathname===location.pathname||el.hasAttribute('onclick')||
    el.closest('header,nav,footer,aside,form,[role=navigation],[role=menu],[role=banner],.ad,[data-ad]'))return
 const group='li,article,[role=listitem],tr,[role=row]'
 const row=el.closest(group)
 if(!row)return cardTitle(el,visible,expected)
 if(Array.from(row.querySelectorAll('a[href]')).find(visible)!==el)return
 const heading=el.closest('h2,h3,h4,[role=heading]')
 if(row.querySelector(group+',input,button,select,textarea')){
  if(!heading||!row.contains(heading)||!visible(heading)||heading.querySelectorAll('a[href]').length!==1||
     heading.querySelector('button,input,select,textarea')||
     Array.from(row.querySelectorAll('h2,h3,h4,[role=heading]')).find(visible)!==heading)return
 }
 const marked=Array.from(el.querySelectorAll('h2,h3,h4,[role=heading],[itemprop=name],.title')).find(visible)
 const title=(marked??el).innerText.trim().split('\n')[0].trim()
 if(title.length<2||title.length>110||hasSecret(title)||sensitiveField(title)||harmful(title))return
 const value=clean(title,110)
 return value.includes('隐去')?undefined:value
}
/** Recheck all rendered rows at the action boundary, even those omitted from the model view. */
export function confirmListing(target:HTMLElement,rule:RecordMatch){
 const links=document.querySelectorAll<HTMLAnchorElement>('a[href]')
 if(links.length>1550)throw Error('记录过多，无法核对全部同名标题。')
 let selected:HTMLAnchorElement|undefined
 for(const el of links){
  if(!visible(el))continue
  const href=settledURL(el)
  const title=href&&listingTitle(el,href,rule.text)
  if(!title||!titleMatches(title,rule.text,rule.first))continue
  if(selected)throw Error('出现多条匹配的记录，请先核对标题。')
  selected=el
  if(rule.first===true)break
 }
 if(!selected||selected!==target)throw Error('标题或顺序已经变化，请先核对匹配的记录。')
}
export function describe(el:HTMLElement,ref:string):CurrentControl|undefined{
 if(!visible(el)||confidentialField(el))return
 const automatic=passiveControl(el,ref)
 if(automatic===null)return
 if(automatic)return {element:el,control:{...automatic,autoText:true,rect:box(el)}}
 const section=sectionControl(el,ref)
 if(section===null)return
 if(section)return {element:el,area:section.area,control:{...section.control,...(section.control.multiline?{sectionText:true as const}:{}),rect:box(el)}}
 const direct=inlineControl(el,ref)
 if(direct===null)return
 if(direct)return {element:el,area:direct.area,control:{...direct.control,rect:box(el)}}
 const pair=pairedControl(el,ref)
 if(pair===null)return
 if(pair)return {element:el,area:pair.area,control:{...pair.control,rect:box(el)}}
 const choice=el instanceof HTMLLabelElement||el instanceof HTMLInputElement&&el.type==='checkbox'?filterChoice(el):undefined
 if(choice&&confidentialField(choice.input))return
 let r:Role=choice?'checkbox':role(el)
 if(r==='other')return
 const form=formOf(el)
 const publicForm=r==='link'||!form||safeForm(form)
 if(form&&!publicForm&&el instanceof HTMLInputElement){
  const pointer=searchSignpost(el,form,ref)
  if(pointer)return pointer
 }
 if(el instanceof HTMLTextAreaElement&&!publicForm)return
 const inline=!form?inlineCalculation(el,visible):undefined
 const searchPair=!form&&!inline?publicSearch(el,visible):undefined
 if(searchPair===null)return
 if(searchPair?.input===el)r='search'
 const post=form&&publicForm&&r!=='link'&&formInfo(form).method==='post'?form:undefined
 const local=post?localFormulaControl(post,el):undefined
 if(local?.area&&local.output)return
 const formula=local??(post?mathLabels(post,el):undefined)
 const math=form&&publicForm&&r!=='link'?calculation(form,el,visible):inline
 const unit=publicForm&&el instanceof HTMLInputElement&&r==='radio'?unitRow(el,visible):undefined
 if((math?.slot||local?.operand)&&r==='textbox')r='number'
 const primary=choice?.label||formula?.label||label(el,r,unit?.name)||math?.slot||(math&&el instanceof HTMLInputElement&&el.readOnly?'Result':'')
 const nearby=publicForm&&!math&&!formula&&el instanceof HTMLInputElement&&(r==='textbox'||r==='search')&&
   (!primary||primary===clean(el.placeholder))&&!harmful(primary)?fieldCaption(el,visible):undefined
 if(nearby===null)return
 const name=nearby?.name||primary
 if(!name||name.includes('[隐去]')||sensitiveField(name))return
 const hasFormChange=el.hasAttribute('formaction')||el.hasAttribute('formmethod')||el.hasAttribute('formtarget')
 const submit=!!form&&(el instanceof HTMLButtonElement||el instanceof HTMLInputElement)&&['submit','image'].includes(el.type)
 const rawHref=el instanceof HTMLAnchorElement?settledURL(el):undefined
 const readonly=el.matches(':disabled,[disabled],[readonly],[aria-disabled=true]')||!!el.closest('[aria-disabled=true]')||
   getComputedStyle(el).pointerEvents==='none'
 const existing=choice?.group||formula?.group||math?.group||groupOf(el,r,primary)
 if(existing===null)return
 const group=nearby?.group&&!existing?nearby.group:existing
 if(el instanceof HTMLAnchorElement&&(resourceDirectory(name)||resourceDirectory(clean(el.innerText)))){
  if(readonly||hasFormChange||group&&(privateHeading(group)||hasSecret(group)||sensitiveField(group)||harmful(group))||
    !resourceCaption(el,name,rawHref))return
  return {element:el,control:{ref,role:'other',risky:true,resourceCaption:true,label:name,rect:box(el),
   menuHint:fingerprint(['resource',name,rawHref,el.target])}}
 }
 const option=['checkbox','radio','option'].includes(r)
 const queryArea=!!unit||!!el.closest('[role=search],[role=listbox],.filters,.filter')||
   !!form?.querySelector('input[type=search],input[name=q],input[name=query]')||
   allowedClick([group,name].filter(Boolean).join(' '))
 const searchSubmit=!!(publicForm&&submit&&form&&dedicatedSearch(form,el,name))
 let risky=harmful(name)&&!searchSubmit||hasFormChange||(option&&!queryArea)||(r==='link'&&!rawHref)||!!el.closest('[download]')||
   (r==='button'&&el.tagName!=='SUMMARY'&&!searchSubmit&&(!allowedClick(name)||/^(?:copy\b|复制)/i.test(name)))||
   (r==='button'&&el instanceof HTMLButtonElement&&(el.type==='reset'||!canUseToolButton(el)))||
   !publicForm
 const c:Control={ref,role:r,label:name,rect:box(el),group}
 if(!rawHref&&r==='link'&&el instanceof HTMLAnchorElement&&!readonly&&!harmful(name))
  Object.assign(c,externalSignpost(el))
 if(choice){c.selected=choice.input.checked;c.filterGroup=true;c.filterSize=choice.size}
 if(el.tagName==='SUMMARY'&&el.parentElement instanceof HTMLDetailsElement){
  c.expandable=true;c.selected=el.parentElement.open
 }
 if(el instanceof HTMLTextAreaElement){c.multiline=true;c.value=el.value}
 if(submit)c.submit=true
 if(searchSubmit)c.searchSubmit=true
 if(name!==el.getAttribute('placeholder')&&el.getAttribute('placeholder'))c.hint=clean(el.getAttribute('placeholder'),80)
 if(!c.hint&&el instanceof HTMLSelectElement&&el.name&&name!==el.name&&!protectedName(el.name)&&!hasSecret(el.name))c.hint=clean(el.name,60)
 if(rawHref){
  c.href=trimmedURL(rawHref)
  if(c.href!==rawHref||ambiguousQuery(el.getAttribute('href')??''))c.unstableURL=true
  if(el instanceof HTMLAnchorElement&&el.target.toLowerCase()==='_blank')c.inPlace=true
  const title=!risky&&r==='link'&&listingTitle(el,rawHref)
  if(title)c.recordTitle=title
  if(!risky&&!c.unstableURL&&r==='link'&&el instanceof HTMLAnchorElement&&isHelpArticle(el,c.label))c.helpArticle=true
 }
 if(el instanceof HTMLSelectElement){
  const options=optionEntries(el)
  c.choices=options.slice(0,120).map(item=>item.name)
  if(!c.choices.length)risky=true
  c.value=options.find(item=>item.opt.selected)?.name??''
 }
 if(el instanceof HTMLInputElement){
  if(['textbox','search','number'].includes(r)){
   if(!publicForm||hasSecret(el.value)||el.value.length>160||/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(el.value))risky=true
   else c.value=el.value
   if(r==='number'){
    c.min=optionalN(el.min);c.max=optionalN(el.max);c.step=optionalN(el.step)
   }
  }else if(r==='radio'||r==='checkbox')c.selected=el.checked
 }
 if(['radio','checkbox','option','tab'].includes(r)&&c.selected===undefined)
  c.selected=el.getAttribute('aria-checked')==='true'||el.getAttribute('aria-selected')==='true'
 if(readonly)c.disabled=true
 if(risky)c.risky=true
 const meta=form&&formInfo(form)
 if(!risky&&r==='search'&&meta&&el instanceof HTMLInputElement){
  const path=new URL(permitURL(meta.action,location.origin)).pathname
  const input=el.value.trim()
  if(!input||!path.split('/').some(part=>part.toLowerCase()===encodeURIComponent(input).toLowerCase()))c.searchPath=path
 }
 const formKey=meta?[meta.action,meta.method,meta.target,meta.id,meta.name].join('|'):undefined
 const grid=r==='button'&&!risky&&!readonly&&!submit&&!local?.operand?(local?.rows??gridResults(el)):undefined
 if(grid?.length)c.grid=true
 return {element:el,control:c,rawHref,formKey,searchPair,area:inline?.area??searchPair?.area,unitResult:unit?.result,formulaArea:local?.area,grid}
}

function captionOnly(element:HTMLElement,ref:string,caption=menuHint(element,visible)):CurrentControl|undefined{
 if(!caption||resourceDirectory(caption.label)||confidentialField(element))return
 return {element,control:{ref,role:'other',risky:true,rect:box(element),...caption}}
}
/** Give each block a single chance to supply a complete line. Joining a
 * handful of eligible inline spans preserves qualifiers like “不” in context.
 * A missing fragment invalidates the whole line, never just that fragment.
 * Other structures stay available to the semantic and unit readers only. */
function wholeLines(root:HTMLElement){
 const seen=new WeakSet<HTMLElement>()
 const concealed=(s:string)=>sensitiveField(s)||hasSecret(s)||clean(s,720).includes('[隐去]')
 const read=passageReader(node=>visible(node)&&!node.closest(noText)&&
  !inlineOutputNode(node)&&!sectionOutputNode(node)&&
  !Array.from(node.childNodes).some(n=>n.nodeType===Node.TEXT_NODE&&concealed(n.nodeValue??'')),concealed)
 return (el:HTMLElement)=>{
  const block=el.closest<HTMLElement>('p,div,li,dt,dd,h1,h2,h3,h4,h5,h6,main,section,article,blockquote,figcaption,summary,body')
  if(!block||!root.contains(block))return
  if(seen.has(block))return ''
  if(block.closest('form,table,nav,aside,header,footer,a,button,[role=link],[role=button],[role=navigation]')||
    block.childElementCount>16||block.childNodes.length>40)return
  if(Array.from(block.children).some(n=>!n.matches('span,b,strong,small,i,em,mark,abbr,s,del,strike,sup,sub,style')))return
  // Preserve the existing semantic reading of square and cubic unit labels.
  if(block.childElementCount===1&&block.firstElementChild?.matches('sup')&&
    /^[23]$/.test(block.firstElementChild.textContent??'')&&/\p{L}$/u.test(block.firstElementChild.previousSibling?.nodeValue?.trim()??''))return
  seen.add(block)
  return read(block,720)
 }
}
function readText(root:HTMLElement,max:number,quotes?:number[],headings?:number[]){
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
 const lines:string[]=[]
 const paragraph=quotes&&wholeLines(root)
 const readable=new Map<HTMLFormElement,boolean>()
 let size=0,n:Node|null=null,seen=0
 while((n=walker.nextNode())&&size<max&&seen++<2400){
  const el=n.parentElement,raw=n.nodeValue?.trim()
  if(!raw||!el||el.closest(noText)||!visible(el)||inlineOutputNode(el)||sectionOutputNode(el))continue
  const form=el.closest('form')
  if(form){
   if(!readable.has(form))readable.set(form,!Element.prototype.querySelector.call(form,'textarea'))
   if(!readable.get(form))continue
  }
  const whole=paragraph?.(el)
  const value=clean(whole??raw,Math.min(270,max-size))
  if(!value||value.includes('[隐去]')||sensitiveField(value))continue
  if(el.tagName==='SUP'&&/^[23]$/.test(value)&&lines.length&&/\p{L}$/u.test(lines.at(-1)!)){
   lines[lines.length-1]+=value==='2'?'²':'³'
   if(quotes?.at(-1)===lines.length-1)quotes.pop()
  }else{
   if(quotes&&whole===value){
    quotes.push(lines.length)
    const h=headings&&el.closest('main h2')
    if(h&&/^(?:第\s*\d+\s*步|Step\s+\d+)/iu.test(value)&&
       !h.closest('output,[aria-live],[role=status],[role=alert],[contenteditable],[data-result],[id*=result i],[class*=result i],[id*=answer i],[class*=answer i]')&&
       clean(h.textContent,360)===value)headings.push(lines.length)
   }
   lines.push(value)
  }
  size+=value.length+1
 }
 return lines.join('\n')
}
function busy(){
 for(const node of document.querySelectorAll('[aria-busy=true],[role=progressbar],progress')){
  if(!visible(node))continue
  if(node.matches('[aria-busy=true]'))return true
  if(node instanceof HTMLProgressElement){
   if(node.position<1)return true
   continue
  }
  const now=node.getAttribute('aria-valuenow'),max=node.getAttribute('aria-valuemax')
  if(now===null||Number(now)<Number(max??100))return true
 }
 return false
}
function summarize(page:Observation){
 const selectors='output,[role=status],[aria-live=polite],[aria-live=assertive],[role=alert],table caption,main h1,main h2,article h1,[id*=result i],[class*=result i],[data-result],[id*=answer i],[class*=answer i],[id*=calculated i]'
 const key=new Set<string>()
 const unitResults=new Set<string>()
 // Semantic loading state is a rejection marker, never a result.
 if(busy())key.add('Loading')
 for(const item of Array.from(document.querySelectorAll('textarea')).slice(0,16)){
  if(!visible(item)||confidentialField(item))continue
  const value=passiveResult(item)??(safeForm(item.form)?textResult(item):undefined)
  if(value){
   if(!key.has(value)&&page.lineOutput===undefined)page.lineOutput=key.size
   key.add(value)
  }
 }
 for(const literal of recordLines(visible,readText))key.add(literal)
 for(const item of Array.from(document.querySelectorAll<HTMLInputElement>('input[readonly]')).slice(0,8)){
  if(!visible(item)||confidentialField(item)||!item.value||hasSecret(item.value)||!safeForm(item.form))continue
  const c=describe(item,'result')?.control
  const value=item.value.trim()
  if(!c||c.risky||sensitiveField([c.label,c.group,c.hint].join(' ')))continue
  // A paired conversion can put the only result in a readonly field whose
  // caption is just a direction. Keep its selected destination unit with it.
  if(item.readOnly&&item.form){
   const fields=Array.from(formInfo(item.form).elements)
   const target=fields.find((f):f is HTMLSelectElement=>f instanceof HTMLSelectElement&&
    /(?:to|output|target|destination)(?:[-_]?(?:units?|value))?$/i.test(f.name))
   const unit=target&&publicUnitResult(target,item)
   if(unit!==undefined){
    if(unit&&!harmful(unit))unitResults.add(clean(value+' '+unit,160))
    continue
   }
  }
  // A readonly field can be a user's name. Require an explicit numerical
  // result in a public tool, never arbitrary readonly text or hidden state.
  const resultField=/\b(?:answer|total|result|output|calculated|amount|conversion|value)\b|答案|计算结果|合计|输出|换算/i.test(c.label)
  if((resultField||c.role==='number')&&/^[+-]?[$€£¥]?\s*(?:\d+(?:\.\d+)?|\d{1,3}(?:,\d{3}){1,2}(?:\.\d+)?)(?:e[-+]?\d+)?\s*[%°\p{L}²³/]{0,12}$/iu.test(value))key.add(clean(value,240))
 }
 for(const n of Array.from(document.querySelectorAll(selectors)).slice(0,70)){
  if(key.size>=12)break
  if(!visible(n)||n.closest(noText))continue
  const s=readText(n,360)
  // Rendered math may replace its TeX source after the main answer appears.
  // Keep the literal, labelled result block independent of the optional derivation.
  const [answer]=s.split(/\n(?:Solution|Explanation|解题过程|计算过程)[:：]?\s*\n/i)
  if(s.length>1||/^\d$/.test(s)&&n.matches('output,[id*=result i],[class*=result i],[data-result],[id*=answer i]'))key.add(answer!==s&&/=\s*[-+]?\d/.test(answer)?answer:s)
 }
 // Give an existing, explicitly labelled result block priority.
 for(const result of unitResults)key.add(result)
 // Keep row labels with their visible values, including detail tables below a long introduction.
 for(const row of Array.from(document.querySelectorAll('tr')).slice(0,110)){
  if(key.size>=30)break
  if(!visible(row)||row.closest(noText+',header,nav,aside,footer,form')||
    row.cells.length!==2||row.cells[0].tagName!=='TH'||row.cells[1].tagName!=='TD'||
    row.querySelector('input,select,textarea,button,table'))continue
  const label=readText(row.cells[0],62),content=readText(row.cells[1],156)
  if(!label||!content||!label.trim()||hasSecret(row.innerText)||sensitiveField(row.innerText))continue
  key.add((label+' '+content).replace(/\s+/g,' '))
 }
 // A search hit's title may literally equal the query. Keep its visible
 // metadata in the same record to distinguish a match from an input echo.
 const search=new URL(page.url).searchParams
 const terms=Array.from(search).filter(([key,value])=>/^(?:q|s|query|search|keyword|term)$/i.test(key)&&
   search.getAll(key).length===1&&sensitiveField(value)&&publicQueryTitle(value))
 const rows=document.querySelectorAll('li,article,[role=listitem],tr,[role=row]')
 let added=0
 for(const n of Array.from(rows).slice(0,130)){
  if(added>=7)break
  if(!visible(n)||n.closest(noText+',header,nav,footer,aside,[role=navigation],form')||
     n.querySelector('li,article,[role=listitem],tr,[role=row],input,select,textarea,button'))continue
  const link=n.querySelector('a[href]')
  if(!(link instanceof HTMLAnchorElement)||!visible(link)||!settledURL(link))continue
  const parts=readText(n,216).split('\n').filter(Boolean)
  // If field heuristics removed a title, only mark its equality to a public
  // search term. The host checks that exact term against confirmed inputs.
  if(terms.length&&parts.length&&(page.listingMatches?.length??0)<5){
   const match=terms.find(([,term])=>[link,...link.querySelectorAll('span,b,strong,em,h2,h3,h4')].some(
     child=>visible(child)&&child.innerText.trim()===term))
   if(match)(page.listingMatches??=[]).push({key:match[0],details:parts.join(' ')})
  }
  if(parts.length<2||new Set(parts).size<2)continue
  const line=parts.join(' ')
  if(key.has(line))continue
  key.add(line);added++
 }
 return Array.from(key)
}
function optionContext(control:Control,element:HTMLElement,details:Map<HTMLElement,string>){
 if(!details.size||control.risky||control.role==='link')return
 control.optionState=Array.from(details.values())
 const slots:number[]=[]
 const radio=element instanceof HTMLInputElement&&element.type==='radio'&&element.name
 let i=0
 for(const item of details.keys()){
  if(item===element||radio&&item instanceof HTMLInputElement&&item.type==='radio'&&item.name===radio)slots.push(i)
  i++
 }
 if(slots.length)control.optionSlots=slots
}
export function observe():CurrentPage{
 const revision=nonce(),verification=needsPerson(),denied=!verification&&accessDenied(visible)
 const sensitive=hasPersonalData(verification,denied)
 const targets=new Map<string,CurrentControl>()
 const at=location.href
 const page:Observation={revision,url:sensitive?location.origin+'/':trimmedURL(at),title:sensitive?'':clean(document.title),heading:'',lang:clean(document.documentElement.lang||'en',18),width:innerWidth,height:innerHeight,text:'',outputs:[],controls:[]}
 if(page.url!==at)page.unstableURL=true
 const result:CurrentPage={page,targets,at,created:Date.now()}
 if(sensitive){
  page.sensitive=true
  if(verification)page.verification=true
  if(denied)page.denied=true
  return result
 }
 if(!document.body){
  page.settling=true
  page.title=''
  return result
 }
 const headings=Array.from(document.querySelectorAll('h1,[role=heading]')).filter(visible)
 let fallback=''
 for(const n of headings){
  if(n.closest('nav,[role=navigation],header')||inlineOutputNode(n)||sectionOutputNode(n))continue
  const title=clean(readText(n,220).replace(/\s+/g,' '))
  if(!title||/^(?:首页|主页|Home)$/i.test(title))continue
  if(!privateHeading(title)&&rotatingHeading(n)){
   if(!page.title&&!fallback)fallback=title
   continue
  }
  page.heading=title
  break
 }
 if(!page.heading)page.heading=fallback
 page.quoteLines=[]
 const staticHeadings:number[]=[]
 page.text=readText(document.querySelector('main,[role=main],article')??document.body,4050,page.quoteLines,staticHeadings)
 if(staticHeadings.length)page.staticHeadings=staticHeadings
 page.outputs=summarize(page)
 for(const box of Array.from(document.querySelectorAll('textarea')).slice(0,16)){
  if(visible(box)&&(box.form?protectedPassive(box)||previousTextPresent(box.form):protectedPair(box)||protectedInline(box)||protectedSection(box))){page.protectedText=true;break}
 }
 if(!page.protectedText){
  if(publicMeterRoute(at))page.meterLanding=true
  const menus=publicNavOptions()
  if(menus.length)page.publicMenus=menus
  const catalogue=businessEntries(visible)
  if(catalogue.length)page.businessEntries=catalogue
  const tables=publicTables()
  if(tables.length)page.tables=tables
  const sections=combineSections(collectPublicTariffs(visible),collectPublicSections(visible))
  if(sections.length)page.sections=sections
 }
 const navigation=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined
 if(document.readyState!=='complete'||navigation&&performance.now()-navigation.domContentLoadedEventEnd<2600)page.settling=true
 if(!page.protectedText&&!page.unstableURL){
  const report=observeReport()
  if(report){
   result.report=report
   page.reportView=report.snapshot
   // Summary dashboards may contain hundreds of rows. Never send them to
   // the model or make their controls available through ordinary references.
   page.text=''
   page.quoteLines=[]
   delete page.staticHeadings
   page.outputs=[]
   delete page.businessEntries
   delete page.sections
   delete page.tables
   delete page.calculations
   return result
  }
 }
 result.choices=observeWorkflow(page)
 const menus=menuHints(visible)
 const entries=[...new Set([...Array.from(document.querySelectorAll<HTMLElement>(candidate)).slice(0,1550),...menus.keys()])]
 const ranked=entries.map((el,index)=>{
  let rank=menus.has(el)?2:el.matches('select,input,textarea,label[for]')?0:el.matches('a')?4:2
  if(el.closest('main,[role=main],article'))rank-=1
  if(el.closest('footer,aside'))rank+=3
  const text=el instanceof HTMLAnchorElement?el.textContent?.trim():undefined
  if(text&&resourceDirectory(text))rank=1
  return {el,index,rank,text}
 }).sort((a,b)=>a.rank-b.rank||a.index-b.index)
 let help:ReturnType<typeof pageHelpLinks>|undefined
 const pageHelp=()=>help??=pageHelpLinks()
 const ordered=prioritizeHelp(ranked,item=>item.rank>2&&!menus.has(item.el)?item.text?.replace(/\s+/gu,' '):undefined,
  (item,text)=>visibleHelpLink(item.el,text)&&(!isHelpCaption(text)||pageHelp().unique(item.el,text)),page.businessEntries)
 const plainDestinations=new Set<string>()
 const forms=new Map<HTMLElement,string>()
 const states=new Map<HTMLFormElement,Map<HTMLElement,string>>()
 const queries=new Map<HTMLFormElement,ReturnType<typeof queryState>>()
 let rowCount=0
 let riskCount=0
 for(const {el} of ordered){
  if(targets.size>=controlLimit)break
  if(result.choices&&reservedChoice(result.choices,el))continue
  const ref='c'+(targets.size+1),menu=menus.get(el)
  const item=menu?captionOnly(el,ref,menu):describe(el,ref)
  if(!item||item.control.risky&&!item.control.outbound&&!item.control.menuHint&&riskCount++>=12)continue
  if(item.control.outbound&&isHelpCaption(item.control.label)&&!pageHelp().admit(el,item.control))continue
  // A site can add a Recently Used shortcut after the first practice tab.
  // Coalesce only identical, same-tab, public destinations. Record actions
  // still recheck every rendered listing at the exact moment of use.
  if(item.control.inPlace&&!item.control.risky&&!item.control.disabled&&item.rawHref){
   const key=JSON.stringify([item.rawHref,item.control.label,item.control.group,item.control.hint])
   if(plainDestinations.has(key))continue
   plainDestinations.add(key)
  }
  const form=item.formulaArea??formOf(el)??item.area
  if(form){
   if(!forms.has(form))forms.set(form,'f'+(forms.size+1))
   item.control.scope=forms.get(form)
   if(item.grid?.length&&item.control.scope){
    page.calculations??=[]
    page.calculations.push({scope:item.control.scope,rows:item.grid})
   }
   if(form instanceof HTMLFormElement&&!item.control.risky&&item.control.role!=='link'){
    if(!states.has(form))states.set(form,optionDetails(form))
    if(!queries.has(form))queries.set(form,queryState(form,states.get(form)!))
    Object.assign(item.control,queries.get(form))
    optionContext(item.control,el,states.get(form)!)
    if(item.control.multiline){
     const formats=toolFormats(form,states.get(form)!)
     if(formats.length)item.control.formats=formats
    }
   }
  }
  if(item.unitResult&&visible(item.unitResult)&&!item.control.risky&&rowCount<12){
   const literal=readText(item.unitResult,82).replace(/\s+/g,' ').trim()
   if(/^[+−-]?(?:\d{1,8}|\d{1,3}(?:,\d{3}){1,2})(?:\.\d{1,9})?\s*[\p{L}°%²³·/ ]{0,20}$/u.test(literal)&&
      !hasSecret(literal)&&!sensitiveField(literal)){
    const line=item.control.label+' '+literal
    if(!page.outputs.includes(line)){page.outputs.push(line);rowCount++}
   }
  }
  targets.set(item.control.ref,item)
  page.controls.push(item.control)
 }
 distinguish(targets.values(),visible)
 const byElement=new Map(Array.from(targets.values(),it=>[it.element,it.control]))
 for(const {element,control:c,searchPair} of targets.values()){
  if(searchPair&&searchPair.input===element&&!c.disabled&&!c.risky&&!page.unstableURL){
   const button=byElement.get(searchPair.button)
   if(c.scope&&button?.scope===c.scope&&!button.risky&&!button.disabled){
    const line=printedBook(searchPair,visible)
    if(line&&!page.outputs.includes(line))page.outputs.push(line)
   }
  }
  if(c.role!=='button'||c.risky||c.submit||c.disabled)continue
  const fields=adjacentFields(element,visible)?.map(el=>byElement.get(el))
  const group=fields?.[0]?.group
  if(fields&&group&&group.includes(' · ')&&fields.every(f=>f?.group===group&&!f.disabled&&!f.risky&&f.scope===c.scope))
    c.guideInputs=fields.map(f=>f!.ref)
 }
 const filters=page.controls.filter(c=>!c.risky&&!c.disabled&&['search','textbox'].includes(c.role)&&
  /\bfilter(?:ing)?\b|筛选|过滤/i.test(c.label+' '+(c.hint||'')))
 if(filters.length===1){
  const all=document.querySelectorAll(':is(main,article,[role=main]) :is(ul,ol) > li')
  if(all.length>0&&all.length<=2000){
   const total=Array.from(all).filter(visible).length
   page.filterView={total,ref:filters[0].ref,items:filteredRecords(visible,readText)}
  }
 }
 const contents=editionRows(targets,visible)
 if(contents.length)page.editionRows=contents
 const units=embeddedUnits()
 if(units){
  result.units=units
  for(const item of units.controls)targets.set(item.control.ref,item)
  page.controls.unshift(...units.controls.map(item=>item.control))
  if(units.output){
   page.embeddedOutput=page.outputs.length
   page.outputs.push(units.output)
  }
 }
 return result
}

export function resolveFresh(snapshot:CurrentPage|undefined,revision:string,ref:string):CurrentControl{
 return resolveCurrent(snapshot,revision,ref,90_000)
}

/** Hints may stay visible longer than an authorization to act. This result is for display only. */
export function resolveHint(snapshot:CurrentPage|undefined,revision:string,ref:string,clicked?:EventTarget|null):CurrentControl{
 return resolveCurrent(snapshot,revision,ref,300_000,clicked)
}
function resolveCurrent(snapshot:CurrentPage|undefined,revision:string,ref:string,maxAge:number,clicked?:EventTarget|null):CurrentControl{
 if(!snapshot||!revision||revision!==snapshot.page.revision||location.href!==snapshot.at||Date.now()-snapshot.created>maxAge)
  throw Error('页面已变化，请重新读取后再继续。')
 if(snapshot.page.sensitive||hasPersonalData())throw Error('当前页面可能包含敏感信息，已暂停操作。')
 const item=snapshot.targets.get(ref)
 if(item?.control.embedded&&snapshot.units)return resolveEmbedded(snapshot.units,ref)
 const now=item&&(item.control.menuHint&&!item.control.resourceCaption?captionOnly(item.element,ref):describe(item.element,ref))
 if(!item||!now)throw Error('目标已变化，请重新确认。')
 const before=item.control,after=now.control
 if(before.outbound&&isHelpCaption(before.label)&&!pageHelpLinks().admit(item.element,after))
  throw Error('帮助入口已变化或存在同名链接，请重新查看。')
 const pair=item.searchPair,current=now.searchPair
 if(pair?.area!==current?.area||pair?.input!==current?.input||pair?.button!==current?.button)
  throw Error('搜索区域发生了变化，请重新查看。')
 if(pair){
  const peer=pair.input===item.element?pair.button:pair.input
  const original=Array.from(snapshot.targets.values()).find(t=>t.element===peer)
  if(!original?.searchPair||original.control.scope!==before.scope||!before.scope||
     original.control.risky||original.control.disabled||original.control.guideInputs||
     (peer===pair.input?pair.input.value!==original.control.value:clean(pair.button.innerText)!==original.control.label))
   throw Error('搜索条件或按钮发生了变化，请重新查看。')
 }
 if(before.guideInputs){
  const peers=adjacentFields(item.element,visible)
  if(!peers||peers.length!==before.guideInputs.length||before.guideInputs.some((id,i)=>{
   const peer=snapshot.targets.get(id)
   if(peer?.element!==peers[i])return true
   const check=describe(peers[i],id)?.control
   return !check||check.label!==peer.control.label||check.group!==peer.control.group||
     check.value!==peer.control.value||check.risky||check.disabled
  }))throw Error('查询条件发生了变化，请重新查看。')
 }
 const form=formOf(item.element)
 if(form&&!item.formulaArea&&!after.risky&&after.role!=='link'){
  const current=optionDetails(form)
  Object.assign(after,queryState(form,current))
  optionContext(after,item.element,current)
 }
 if(item.relocate)after.group=item.relocate(after.group)
 // A native switch is already toggled when Chrome delivers its click. Accept the exact
 // target's state change only for the person closing a hint, never for a browser action.
 const toggled=clicked===item.element&&clicked instanceof HTMLInputElement&&
   (before.role==='checkbox'||before.role==='radio')&&clicked.type===before.role&&
   before.selected!==after.selected&&after.selected===clicked.checked&&!clicked.indeterminate
 const fixed=(c:Control)=>toggled?c.optionState?.map((state,index)=>c.optionSlots?.includes(index)?null:state):c.optionState
 if(before.resourceCaption!==after.resourceCaption||before.menuHint!==after.menuHint||before.outbound!==after.outbound||before.signpost!==after.signpost||item.formulaArea!==now.formulaArea||JSON.stringify(item.grid)!==JSON.stringify(now.grid)||
    item.rawHref!==now.rawHref||before.unstableURL!==after.unstableURL||item.formKey!==now.formKey||before.role!==after.role||before.label!==after.label||
    (!toggled&&before.selectionStamp!==after.selectionStamp)||before.unseenChoices!==after.unseenChoices||
    JSON.stringify(fixed(before))!==JSON.stringify(fixed(after))||
    JSON.stringify(before.optionSlots)!==JSON.stringify(after.optionSlots)||before.inPlace!==after.inPlace||before.autoText!==after.autoText||before.sectionText!==after.sectionText||before.filterGroup!==after.filterGroup||before.filterSize!==after.filterSize||before.expandable!==after.expandable||before.unchangedPair!==after.unchangedPair||before.searchSubmit!==after.searchSubmit||before.recordTitle!==after.recordTitle||(!toggled&&before.selected!==after.selected)||before.value!==after.value||before.group!==after.group||
    JSON.stringify(before.choices)!==JSON.stringify(after.choices)||before.disabled!==after.disabled||before.risky!==after.risky)
   throw Error('当前按钮或已选条件发生了变化，请重新确认。')
 return now
}
