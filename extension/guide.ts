import {clean} from './policy.js'
import {visible} from './dom-guard.js'
import {reveal} from './act.js'
import {hitEmbedded,toScreenRect} from './embedded-units.js'

type Watch={pointerOnly?:boolean;valid:(clicked?:EventTarget|null)=>boolean;lost:()=>void}

/** Test the same point a person would click. A nested icon belongs to its
 * button, but a separate interactive descendant is a different target. */
function sameCaption(el:HTMLElement,n:Element){
 if(!(el instanceof HTMLAnchorElement)||!(n instanceof HTMLButtonElement)||n.type!=='button'||n.disabled||n.form||
    n.hasAttribute('onclick')||el.hasAttribute('onclick')||n.hasAttribute('formaction')||n.hasAttribute('popovertarget')||
    n.hasAttribute('commandfor')||n.hasAttribute('aria-haspopup')||n.hasAttribute('aria-expanded')||n.hasAttribute('aria-controls')||
    n.hasAttribute('aria-disabled')||n.hasAttribute('role')||n.closest('a')!==el||
    el.querySelectorAll('button,a,input,textarea,select,[tabindex],[role=button],[role=link]').length!==1)return false
 const caption=clean(el.innerText,160)
 if(!caption||caption!==clean(n.innerText,160))return false
 return [el,n].every(node=>['title','aria-label'].every(key=>!node.hasAttribute(key)||clean(node.getAttribute(key)!,160)===caption))
}
function hit(el:HTMLElement,r:DOMRect,pointerOnly=false){
 const x=r.left+r.width/2,y=r.top+r.height/2
 if(x<0||x>=innerWidth||y<0||y>=innerHeight)return 'offscreen'
 if(el.ownerDocument!==document)return hitEmbedded(el)?'clear':'covered'
 const top=document.elementFromPoint(x,y)
 if(!top||!el.contains(top))return 'covered'
 const action=top.closest('a[href],button,input,select,[role=link],[role=button]')
 // Only a non-clicking pointer can mark an anchor styled by its one
 // identically captioned button. Browser actions keep their own stricter hit test.
 if(pointerOnly&&action&&sameCaption(el,action))return 'clear'
 return action&&action!==el&&!action.contains(el)?'covered':'clear'
}

export class Guide {
 private remove?:()=>void
 private overlay?:HTMLElement
 private check?:(clicked:EventTarget|null)=>boolean
 constructor(private readonly avoid:(r:DOMRect|null)=>void){}
 clear(){
  this.remove?.()
  this.remove=undefined
  this.overlay=undefined
  this.check=undefined
  this.avoid(null)
 }
 checkClick(clicked:EventTarget|null){return this.check?.(clicked)??true}
 capture(value:boolean){
  if(this.overlay)this.overlay.style.setProperty('visibility',value?'hidden':'visible','important')
 }
 show(el:HTMLElement,message:string,watch?:Watch){
  this.clear()
  const child=el.ownerDocument!==document?el.ownerDocument:undefined
  const frame=child?.defaultView?.frameElement
  if(child){
   const r=toScreenRect(el)
   if(r.top<24||r.bottom>innerHeight-24||r.left<0||r.right>innerWidth)
    el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
  }else reveal(el)
  const marker=document.createElement('div')
  marker.setAttribute('data-relay-ui','')
  marker.style.cssText='all: initial !important; display:block !important; pointer-events:none !important; position:fixed !important; inset:0 !important; z-index:2147483645 !important;'
  const root=marker.attachShadow({mode:'closed'})
  const outline=document.createElement('div'),hint=document.createElement('div')
  outline.style.cssText='position:fixed;border:3px solid #3459f3;border-radius:10px;box-shadow:0 0 0 3px #ffffffed,0 6px 25px #162d8f2e;box-sizing:border-box;pointer-events:none;'
  hint.style.cssText='position:fixed;color:white;background:#173dc8;border-radius:10px;font:600 15px/1.5 system-ui,sans-serif;padding:9px 13px;max-width:min(320px,calc(100vw - 40px));box-shadow:0 6px 24px #172e822b;overflow-wrap:anywhere;pointer-events:none;'
  hint.setAttribute('role','status')
  hint.setAttribute('aria-live','polite')
  hint.textContent=clean(message,126)
  root.append(outline,hint)
  document.documentElement.append(marker)
  this.overlay=marker
  let timer=0,last='',blocked=0,dirty=0,away=false
  const active=()=>this.overlay===marker
  const lose=()=>{
   if(active()){
    if(watch)watch.lost()
    else this.clear()
   }
   return false
  }
  const verify=(clicked?:EventTarget|null)=>active()&&(!watch||watch.valid(clicked)||lose())
  const connected=()=>el.isConnected&&marker.isConnected&&(!child||
   frame instanceof HTMLIFrameElement&&frame.isConnected&&frame.contentDocument===child)
  if(watch)this.check=clicked=>verify(clicked)&&(connected()&&hit(el,toScreenRect(el),watch.pointerOnly)!=='covered'||lose())
  const layout=(r:DOMRect)=>{
    const key=[r.x,r.y,r.width,r.height,innerWidth,innerHeight].map(Math.round).join('/')
    if(key===last)return
    last=key
    const onscreen=r.bottom>=0&&r.top<innerHeight&&r.right>=0&&r.left<innerWidth
    hint.style.display=outline.style.display=onscreen?'block':'none'
    if(!onscreen){this.avoid(null);return}
    Object.assign(outline.style,{left:r.left-5+'px',top:r.top-5+'px',width:r.width+10+'px',height:r.height+10+'px'})
    const h=hint.offsetHeight,w=hint.offsetWidth
    const left=Math.max(8,Math.min(r.left,innerWidth-w-8))
    const top=r.bottom+h+26<innerHeight?r.bottom+14:Math.max(8,r.top-h-14)
    Object.assign(hint.style,{left:left+'px',top:top+'px'})
    const l=Math.min(left,r.left),t=Math.min(top,r.top)
    this.avoid(new DOMRect(l,t,Math.max(left+w,r.right)-l,Math.max(top+h,r.bottom)-t))
  }
  const render=(reason:'move'|'inspect'|'settled'='move')=>{
   if(!active())return
   if(!connected()){lose();return}
   const r=toScreenRect(el)
   // Some adapters consider a control left of the viewport hidden. Keep the
   // hint dormant while scrolled away, then validate it before showing again.
   const outside=!!watch&&r.width>=2&&r.height>=2&&
    (r.right<0||r.left>=innerWidth||r.bottom<0||r.top>=innerHeight)
   if(!outside&&!visible(frame??el)){lose();return}
   if(!outside&&(away||reason==='inspect')&&!verify())return
   away=outside
   layout(r)
   if(!watch)return
   const status=hit(el,r,watch.pointerOnly)
   const opacity=status==='clear'?'1':'0'
   if(marker.style.opacity!==opacity){
    marker.style.setProperty('opacity',opacity,'important')
    marker.setAttribute('aria-hidden',String(status!=='clear'))
   }
   if(status!=='covered'){clearTimeout(blocked);blocked=0;return}
   // Never display over another element. Allow the assistant one layout
   // update before treating a persistent obstruction as a changed target.
   if(reason==='settled'){lose();return}
   if(!blocked)blocked=window.setTimeout(()=>render('settled'),180)
  }
  const again=()=>{
   if(active()&&!timer)timer=requestAnimationFrame(()=>{timer=0;render()})
  }
  const observer=new ResizeObserver(again)
  observer.observe(el)
  if(frame)observer.observe(frame)
  child?.addEventListener('scroll',again,true)
  child?.defaultView?.addEventListener('resize',again)
  window.addEventListener('scroll',again,true)
  window.addEventListener('resize',again)
  // An independently updated label or form may sit outside the target.
  // Scrolling and resizing need only geometry, never another page observation.
  const changes=watch&&new MutationObserver(records=>{
   if(!active()||dirty)return
   if(records.every(m=>m.attributeName==='style'||m.attributeName==='class')){again();return}
   dirty=window.setTimeout(()=>{dirty=0;render('inspect')},60)
  })
  changes?.observe(el,{subtree:true,childList:true,characterData:true,attributes:true})
  // A dialog can cover the same coordinates without resizing the target.
  // Coalesce layout notifications into one hit test per animation frame.
  const layers=watch&&new MutationObserver(again)
  for(const body of [document.body,child?.body]){
   if(body)layers?.observe(body,{subtree:true,childList:true,attributeFilter:['class','style','open','hidden']})
  }
  const interval=setInterval(()=>render('inspect'),400)
  this.remove=()=>{
   clearInterval(interval)
   clearTimeout(blocked)
   clearTimeout(dirty)
   observer.disconnect()
   changes?.disconnect()
   layers?.disconnect()
   cancelAnimationFrame(timer)
   child?.removeEventListener('scroll',again,true)
   child?.defaultView?.removeEventListener('resize',again)
   window.removeEventListener('scroll',again,true)
   window.removeEventListener('resize',again)
   marker.remove()
  }
  render()
 }
}
