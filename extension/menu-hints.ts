import {publicLabel} from '../shared/trail.js'
import {fingerprint} from './form-options.js'
import {allowedClick,clean} from './policy.js'

type Visible=(el:Element)=>el is HTMLElement
const menu='nav,[role=navigation],[role=menu],[role=menubar]'
const landmark=menu+',header,[role=banner],[class*=nav i],[id*=nav i],[class*=menu i],[id*=menu i]'
const trigger='[role=menuitem],[aria-haspopup=menu],[aria-haspopup=true]'
const interactive='a,button,input,textarea,select,label,summary,[role=button],[role=link],[role=tab],[role=menuitem],[aria-haspopup]'
const scriptOrAlias='[onclick],[onmousedown],[onpointerdown],[commandfor],[form],[formaction],[aria-labelledby]'
const excluded='form,footer,dialog,[role=contentinfo],[disabled],[aria-disabled=true],[download],[ping],[contenteditable],'+
 '[role=dialog],[role=alert],[role=status],[aria-live]:not([aria-live=off]),[data-user],[data-username],[data-account],[data-profile]'
const excludedArea=/(?:^|[-_\s])(?:footer|copyright|contacts?|profile|personal|account|avatar|users?|username|history|recent|notifications?|suggestions?|autocomplete)(?:$|[-_\s])/i
const greeting=/^(?:我的|欢迎(?:回来|您|你)|你好|您好|my\b|hi\b|hello\b|signed in as\b|welcome\b)/iu
const menuArea=/(?:^|[-_\s])(?:nav(?:igation|bar)?|menu(?:bar)?)(?:item|list|box|group|wrap|title|link)?(?:$|[-_\s])/i
const noop=/^(?:#|javascript:\s*(?:void\s*(?:\(\s*0\s*\)|\s0))?\s*;?)$/i
const tokens=(el:Element)=>(el.id+' '+el.className).replace(/([a-z])([A-Z])/g,'$1 $2')

function exposed(el:HTMLElement){
 const rect=el.getBoundingClientRect()
 const x=rect.left+rect.width/2,y=rect.top+rect.height/2
 if(x<0||x>=innerWidth||rect.height>118||getComputedStyle(el).pointerEvents==='none')return false
 if(y>=0&&y<innerHeight){
  const top=document.elementFromPoint(x,y)
  if(!top||!el.contains(top)&&!top.closest('#relay-desktop-host,[data-relay-ui]'))return false
 }
 for(let n:HTMLElement|null=el;n;n=n.parentElement){
  if(excludedArea.test(tokens(n)))return false
  const style=getComputedStyle(n)
  if(style.clipPath!=='none'||style.clip!=='auto')return false
  if(n!==el&&n!==document.body&&n!==document.documentElement){
   const r=n.getBoundingClientRect()
   if(style.overflowX!=='visible'&&(x<r.left||x>=r.right)||style.overflowY!=='visible'&&(y<r.top||y>=r.bottom))return false
  }
 }
 return true
}

// Only a single short caption can own the frame. Ignore collapsed submenu
// contents and refuse wrappers containing several actions or separate labels.
function caption(el:HTMLElement,visible:Visible,depth=0):string|undefined{
 if(el instanceof HTMLImageElement)return el.alt.trim()||el.title.trim()
 if(el.childNodes.length>18||depth>3)return
 let result=''
 for(const n of el.childNodes){
  let text=''
  if(n.nodeType===Node.TEXT_NODE){
   text=n.nodeValue?.trim()??''
   if(text){
    const range=document.createRange()
    range.selectNodeContents(n)
    const r=range.getBoundingClientRect(),owner=el.getBoundingClientRect()
    if(r.width<2||r.height<2||r.right<=owner.left||r.left>=owner.right||r.bottom<=owner.top||r.top>=owner.bottom)return
   }
  }
  else if(n instanceof Element&&visible(n)){
   if(n.matches(interactive+','+excluded+','+scriptOrAlias)||!n.matches('span,b,strong,em,small,i,img'))return
   const part=caption(n,visible,depth+1)
   if(part===undefined)return
   text=part
  }
  if(!/\p{L}/u.test(text))continue
  if(result)return
  result=text
 }
 return result
}

/** A menu caption is a visual landmark only. No executable URL or action
 * descriptor is ever derived from presentation, class names or page scripts. */
export function menuHint(el:HTMLElement,visible:Visible){
 if(!visible(el)||el.closest(excluded)||el.parentElement?.closest(interactive)||el.matches(scriptOrAlias))return
 if(el instanceof HTMLAnchorElement&&el.hasAttribute('href')){
  const raw=el.getAttribute('href')!.trim()
  if(!noop.test(raw)||raw==='#'&&el.href.split('#')[0]!==location.href.split('#')[0])return
 }
 if(el instanceof HTMLButtonElement&&el.type==='reset')return
 const role=el.getAttribute('role')
 if(role&&!['button','link','menuitem','presentation','none'].includes(role))return
 const area=el.parentElement?.closest(landmark)
 if(!area||!area.matches(menu+',header,[role=banner]')&&!menuArea.test(tokens(area)))return
 if(!el.matches(trigger)){
  const pointer=getComputedStyle(el).cursor==='pointer'
  if(!area.matches(menu)&&!pointer)return
  if(!el.matches('li,a,dt,button,[role=button],[role=link]')&&el.parentElement!==area&&
     !pointer&&!el.nextElementSibling?.matches('ul,ol,dl,[role=menu]'))return
 }
 if(!exposed(el))return
 const raw=caption(el,visible)
 if(!raw||raw.length>48)return
 const label=publicLabel(clean(raw,60))
 if(!label||label.length>48||greeting.test(label)||['aria-label','title'].some(name=>
    el.hasAttribute(name)&&clean(el.getAttribute(name))!==label))return
 // Keep existing action-capable, public buttons on their normal path.
 if(el.matches('button,[role=button]')&&allowedClick(label))return
 const menuHint=fingerprint(['menu',el.tagName,role,el.getAttribute('aria-haspopup'),el.getAttribute('aria-expanded'),
  el instanceof HTMLAnchorElement?el.getAttribute('href'):null,label])
 return {label,menuHint}
}
export function menuHints(visible:Visible){
 const result=new Map<HTMLElement,{label:string;menuHint:string}>()
 const candidates=document.querySelectorAll<HTMLElement>(trigger+',:is('+landmark+') :is(a,button,li,dt,p,div,span,img,h2,h3,[role=button],[role=link])')
 let count=0
 for(const el of candidates){
  if(++count>540||result.size>=16)break
  if([...result.keys()].some(parent=>parent.contains(el)))continue
  const value=menuHint(el,visible)
  if(value)result.set(el,value)
 }
 return result
}
