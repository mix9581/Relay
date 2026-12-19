import {publicCatalogueEntry,webURL} from './policy.js'

const labels={
 pricing:/^(?:定价|价格|产品定价|产品价格|pricing|prices)$/i,
 reports:/^(?:报表|数据报表|分析报表|reports|reporting)$/i,
 products:/^(?:产品|产品与服务|产品和服务|全部产品|products|products and services)$/i
}
type Kind=keyof typeof labels
const kinds=Object.keys(labels) as Kind[]
const excluded='form,[role=form],dialog,[role=dialog],[hidden],[inert],[aria-hidden=true],[disabled],[aria-disabled=true],[contenteditable],[onclick],[onmousedown],[onpointerdown],[data-action],[data-url],[data-href],[data-user],[data-profile],[data-account],[download],[ping],[formaction],[data-relay-ui]'
const privateArea=/account|profile|personal|avatar|login|signin|signup|authenticat|checkout|wallet|payment|cart|register|用户|登录|账户|个人|订单|支付|(?:^|[\s_-])(?:user|auth|member)(?:[\s_-]|$)/i
const locale=/^\/(?:(?:zh|en|fr|es|de|ja|ko|pt|it)(?:-[a-z]{2})?\/?)?$/i
const directory=/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:price|prices|pricing|reports?|reporting|products?|catalogue|catalog|services?)\/?$/i

function candidates(){
 const found=new Map<Kind,HTMLElement|null>()
 const u=webURL(location.href)
 if(u.protocol!=='https:'||u.port||u.origin+u.pathname!==location.href||!locale.test(u.pathname)||privateArea.test(u.hostname))return found
 for(const e of document.querySelectorAll<HTMLElement>('header nav :is(a,button,span,div)')){
  if(e.closest(excluded)||e.parentElement?.closest('a,button,[href],[role=button],[role=link]')||
     e.querySelector('a,button,input,textarea,select,iframe,[href],'+excluded))continue
  const text=e.innerText.trim()
  const kind=kinds.find(k=>labels[k].test(text))
  if(!kind||e.textContent?.trim()!==text||['aria-label','title'].some(k=>e.hasAttribute(k)&&e.getAttribute(k)?.trim()!==text))continue
  if(e.hasAttribute('href')){
   const raw=e.getAttribute('href')!
   if(!(e instanceof HTMLAnchorElement)||!raw||/[%#?\\\s]|\/\./.test(raw)||
      !publicCatalogueEntry(e.href,u.origin)||!directory.test(new URL(e.href).pathname))continue
  }
  if(!visible(e))continue
  const prior=found.get(kind)
  if(prior&&prior!==e&&(prior.contains(e)||e.contains(prior))){
   if(prior.contains(e))found.set(kind,e)
   continue
  }
  found.set(kind,found.has(kind)?null:e)
 }
 return found
}

function visible(e:HTMLElement){
 for(let n:HTMLElement|null=e;n;n=n.parentElement){
  if(n.onclick||privateArea.test([n.id,n.className,n.getAttribute('aria-label')].join(' ')))return false
  const s=getComputedStyle(n)
  if(s.visibility!=='visible'||s.display==='none'||n===e&&s.pointerEvents==='none'||Number(s.opacity)<.2||s.clipPath!=='none')return false
 }
 const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
 return r.width>0&&r.height>0&&x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&e.contains(document.elementFromPoint(x,y))
}

export function publicNavOptions():Kind[]{
 try{
  const found=candidates()
  return kinds.filter(k=>found.get(k))
 }catch{return []}
}

export function revealPublicNav(kind:Kind):boolean{
 try{
  const e=candidates().get(kind)
  if(!e)return false
  const r=e.getBoundingClientRect(),header=e.closest('header')!,nav=e.closest('nav')!
  const ancestors:Element[]=[]
  for(let node:Element|null=e;node&&node!==header;node=node.parentElement)ancestors.unshift(node)
  const path=ancestors.includes(nav)?[header,...ancestors]:[header,nav,e]
  for(const prefix of ['pointer','mouse']){
   const EventClass=prefix==='pointer'?PointerEvent:MouseEvent
   const fire=(target:Element,type:string)=>target.dispatchEvent(new EventClass(prefix+type,{
    bubbles:type!=='enter',view:window,composed:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,relatedTarget:document.body
   }))
   fire(e,'over')
   for(const target of path)fire(target,'enter')
   fire(e,'move')
  }
  return true
 }catch{return false}
}
