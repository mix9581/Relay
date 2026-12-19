import {resourceDirectory} from '../shared/resource-signpost.js'
export * from '../shared/resource-signpost.js'

const active=/^on[a-z]+|^data-(?:action|toggle|target|href|url|download|router|route|handler|submit|redirect)$|^routerlink$/iu

/** Only public HTML-directory links already admitted by the site's ordinary
 * same-origin URL checks qualify. Return no URL, only the visible wording. */
export function resourceCaption(el:HTMLAnchorElement,label:string,href:string|undefined){
 if(!href||!resourceDirectory(label)||el.closest('form,[role=form],dialog,[role=dialog],[inert],[disabled],[aria-disabled=true],[contenteditable],[download],[ping],'+
    '[data-user],[data-account],[data-profile],[data-ad],[data-promotion],[aria-live]:not([aria-live=off])')||
    el.parentElement?.closest('a,button,summary,label,[role=button],[role=link],[role=menuitem]')||
    el.matches('[aria-labelledby],[aria-describedby],[aria-expanded],[aria-haspopup],[data-href],[formaction],[popovertarget],[type]')||
    (el.hasAttribute('role')&&el.getAttribute('role')!=='link')||
    !['','_self','_blank'].includes(el.target.toLowerCase())||
    el.childElementCount>6||el.querySelector(':not(span,b,strong,em,small,i,br)')||
    el.innerText.trim().replace(/\s+/gu,' ')!==label||el.textContent?.trim().replace(/\s+/gu,' ')!==label||
    ['aria-label','title'].some(k=>el.hasAttribute(k)&&el.getAttribute(k)?.trim()!==label))return
 const url=new URL(href),raw=el.getAttribute('href')??''
 if(url.origin!==location.origin||url.username||url.password||url.href!==el.href||url.pathname===location.pathname||
    !raw||/[\\%?#\s]/u.test(raw)||/\/\.\.?(?:\/|$)/u.test(raw)||href!==url.origin+url.pathname||
    !/^(?:\/[a-z][a-z0-9_-]{0,47}){1,6}(?:\/|\.html?)?$/iu.test(url.pathname)||
    /(?:^|[/_-])(?:ajax|api|cdn|file|files|assets|link|click|external|go|open|redirect|out|tracking|promotion|promo|campaign|trial|sell|member|auth|access|private|sso|profile|checkout|settings|subscriptions?|pay|order|invoice|download|export|attachments?)(?:[/_.-]|$)/iu.test(url.pathname))return
 const excluded=/(?:^|[-_\s])(?:ad|banner-ad|ads|sponsor(?:ed)?|upsell|promo(?:tion)?|campaign|personal|profile|account|user|member|session|private|history|recent|cart)(?:$|[-_\s])/iu
 for(let n:HTMLElement|null=el;n;n=n.parentElement){
  if(n.getAttributeNames().some(k=>active.test(k))||excluded.test((n.id+' '+n.className).replace(/([a-z])([A-Z])/g,'$1 $2')))return
  const style=getComputedStyle(n)
  if(style.textDecorationLine.includes('line-through')||style.clipPath!=='none'||style.clip!=='auto'||Number(style.opacity)<.15)return
 }
 for(const n of [el,...el.querySelectorAll('*')]){
  const style=getComputedStyle(n)
  if(!(n instanceof HTMLElement)||n.getAttributeNames().some(k=>active.test(k))||
    !n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||n.matches('[hidden],[aria-hidden=true]')||
    style.textDecorationLine.includes('line-through')||parseFloat(style.fontSize)<5||Number(style.opacity)<.15||
    style.clipPath!=='none'||style.clip!=='auto'||style.maskImage!=='none'||style.webkitTextFillColor==='rgba(0, 0, 0, 0)'||
    style.textIndent.startsWith('-')||style.pointerEvents==='none'||
    ['::before','::after'].some(key=>!['none','normal','""',"''"].includes(getComputedStyle(n,key).content)))return
 }
 return label
}
