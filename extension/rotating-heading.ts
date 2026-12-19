const slideshow=/(?:^|[\s_-])(?:carousel|swiper|slide[\s_-]?show|marquee)(?:$|[\s_-])/i
const transition=/(?:^|[\s_-])fade[\s_-]?(in|out)(?:$|[\s_-])/i
const role=/^(?:carousel|slideshow|轮播(?:图)?)$/i
const slide='[data-slide-index],[aria-roledescription="slide" i],[aria-roledescription="幻灯片"],.carousel-item,.swiper-slide'
const names=(e:HTMLElement)=>(e.id+' '+e.className).replace(/([a-z])([A-Z])/g,'$1 $2')

function stacked(a:HTMLElement,b:HTMLElement){
 const r=a.getBoundingClientRect(),s=b.getBoundingClientRect()
 if(Math.min(r.width,r.height,s.width,s.height)<2)return false
 const horizontal=Math.min(r.right,s.right)-Math.max(r.left,s.left)
 const vertical=Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top)
 return horizontal>=.8*Math.max(r.width,s.width)&&vertical>=.8*Math.max(r.height,s.height)
}

/** The active slide can change during a single answer. Use structural
 * evidence of rotation, never the promotion's words. A normal hero, product
 * name or entrance animation alone is still a real business heading. */
export function rotatingHeading(heading:HTMLElement){
 const sameLevel=heading.matches('h1,[aria-level="1"]')?'h1,[role=heading][aria-level="1"]':'[role=heading]'
 let layer:HTMLElement|null=heading
 for(let depth=0;layer&&depth<9;depth++,layer=layer.parentElement){
  if(layer.matches('body,main,[role=main],[role=tabpanel],dialog,[role=dialog],form'))break
  const label=names(layer)
  if(layer.matches(slide))return true
  if(layer!==heading&&(layer.matches('marquee,[role=marquee],[data-carousel]')||
     role.test(layer.getAttribute('aria-roledescription')?.trim()??'')||slideshow.test(label))){
   // A named gallery may have its own stationary product heading above
   // the actual slides. The walk has already checked all nearer layers.
   if(heading.id&&layer.getAttribute('aria-labelledby')?.split(/\s+/).includes(heading.id))return false
   return !layer.querySelector(slide)
  }
  const parent:HTMLElement|null=layer.parentElement
  if(!parent||parent.childElementCount<2||parent.childElementCount>48)continue
  const fade=transition.exec(label)?.[1].toLowerCase()
  const absolute=getComputedStyle(layer).position==='absolute'
  const grid=getComputedStyle(parent).display.endsWith('grid')
  if(!fade&&!absolute&&!grid)continue
  for(const other of parent.children){
   if(other===layer||!(other instanceof HTMLElement)||other.tagName!==layer.tagName||
      other.matches('[role=tabpanel],dialog,[role=dialog],form'))continue
   const opposite=fade&&transition.exec(names(other))?.[1].toLowerCase()
   const crossfade=opposite&&opposite!==fade
   if(!crossfade&&!(absolute||grid))continue
   if(!other.matches(sameLevel)&&!other.querySelector(sameLevel))continue
   if(crossfade)return true
   const style=getComputedStyle(other)
   if((grid||style.position==='absolute')&&(Number(style.opacity)<1||style.visibility==='hidden'||
      Number(getComputedStyle(layer).opacity)<1||other.matches('[aria-hidden=true]'))&&stacked(layer,other))return true
  }
 }
 return false
}
