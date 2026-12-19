import type {UiState} from '../shared/protocol.js'
import {publicLabel} from '../shared/trail.js'
import {combineSections,type PublicSection} from '../shared/public-sections.js'
import {collectPublicSections} from './public-sections.js'
import {collectPublicTariffs} from './public-tariffs.js'
import {publicTables} from './public-table.js'
import {visible,hasPersonalData,resolveHint,type CurrentPage} from './observe.js'
import {tableLine} from '../shared/public-table.js'

const line=(s:PublicSection)=>s.label+' · '+s.body
const caption=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/gu,' ')

/** A second link to the same article can be its summary. A second title,
 * even outside the sampled controls, makes a pointer ambiguous. */
function articleSource(current:CurrentPage,ref:string,proof:string){
 const {page,targets}=current,item=targets.get(ref),before=item?.control
 if(document.visibilityState!=='visible'||page.settling||page.unstableURL||page.url!==current.at||
    before?.helpArticle!==true||before.ref!==ref||before.role!=='link'||before.scope||before.submit||
    before.risky||before.disabled||before.outbound||before.unstableURL||before.multiline||
    !before.href||before.href!==item?.rawHref||before.label!==proof||publicLabel(proof)!==proof||
    !page.controls.includes(before))return
 // Re-describe the original element to recheck the result group, destination,
 // visible article status and page privacy. Never relocate by text alone.
 const {element:el,control}=resolveHint(current,page.revision,ref)
 if(!(el instanceof HTMLAnchorElement)||el.ownerDocument!==document||control.helpArticle!==true||
    el.href!==before.href||el.href!==location.origin+el.pathname||
    /[\r\n\u2028\u2029]/u.test(el.innerText)||caption(el.innerText)!==proof||
    el.title&&caption(el.title)!==proof)return
 const links=document.querySelectorAll<HTMLAnchorElement>('a[href]')
 if(links.length>1550)return
 const key=proof.toLowerCase()
 let found=false
 for(const other of links){
  if(other===el){found=true;continue}
  if(visible(other)&&[other.innerText,other.getAttribute('aria-label')??''].some(s=>caption(s).toLowerCase()===key))return
 }
 if(!found)return
 // Guide scrolls offscreen sources into view and checks the point again
 // before drawing, after each layout change and while the marker is up.
 const rect=el.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2
 if(x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&!el.contains(document.elementFromPoint(x,y)))return
 return el
}

/** A verified receipt may locate the same literal evidence in this document.
 * No query, URL or selector is accepted from the UI or from a model. */
export function resultSource(state:UiState|undefined,current:CurrentPage|undefined){
 const receipt=state?.receipt,proof=receipt?.content,source=receipt?.source
 try{
  if(!proof||!source||state?.phase!=='success'||!state.connected||!state.settings.remote||!current||
    current.at!==location.href||current.page.revision!==source.revision||current.page.protectedText||
    current.page.sensitive||current.page.denied||current.page.verification)return
  if(source.kind==='article')return receipt?.articles===true?articleSource(current,source.ref,proof):undefined
  if(receipt?.articles||hasPersonalData())return
  const hits:HTMLElement[]=[]
  if(source.kind==='table'){
   const contains=(tables:typeof current.page.tables)=>tables?.some(t=>t.rows.some((_,i)=>t.columns.some((_,j)=>tableLine(t,i,j).normalize('NFKC')===proof)))
   if(!contains(current.page.tables))return
   const tables=publicTables((text,el)=>{if(text===proof)hits.push(el)})
   if(!contains(tables))return
  }else if(source.kind==='section'){
   const match=(item:PublicSection)=>line(item)===proof
   if(!current.page.sections?.some(match))return
   const read=(item:PublicSection,el:HTMLElement)=>{if(match(item))hits.push(el)}
   const items=combineSections(collectPublicTariffs(visible,read),collectPublicSections(visible,read))
   if(!items.some(match))return
  }
  const target=hits[0]
  if(hits.length===1&&target?.isConnected&&visible(target)&&!target.closest('a,button,form,[role=button],[data-relay-ui],#relay-desktop-host'))return target
 }catch{return}
}
