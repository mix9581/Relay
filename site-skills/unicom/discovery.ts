import {type UnicomAction,choices,actions} from './manifest.js'
import {fixed,one,until} from './dom.js'

// Discover the controls actually offered in a disclosure menu. A caption
// can promote a taught action. It cannot invent a destination or a click.
export function liveMenu(root:ParentNode=document){
 const headings=fixed('.wt-header-subClass',undefined,root)
 const actions=new Set<UnicomAction>()
 for(const node of headings){
  const key=node.innerText.trim()
  if(Object.hasOwn(choices,key))actions.add(choices[key]!)
 }
 return [...actions]
}
export function prioritize(options:readonly UnicomAction[],available:readonly UnicomAction[]){
 if(available.length<2)return [...options]
 const pages=new Set(available.map(a=>actions[a].page))
 return [...new Set([...options.filter(a=>pages.has(actions[a].page)),...available,...options])]
}

export async function observeQueries(signal:AbortSignal){
 if(signal.aborted||document.hidden)return []
 const nav=one(fixed('.wt-header-tab','查询'))
 if(!nav)return []
 const already=liveMenu()
 if(already.length)return already
 // Do not replace an open menu or move the user's real pointer.
 if(fixed('.wt-header-subClass').length||nav.matches(':hover'))return []
 const parent=nav.parentElement
 if(!parent?.classList.contains('wt-header-tabSingle'))return []
 const hover=(el:HTMLElement,type:string,bubbles=false)=>el.dispatchEvent(new MouseEvent(type,{bubbles,view:window}))
 try{
  hover(parent,'mouseenter')
  hover(nav,'mouseover',true)
  hover(nav,'mouseenter')
  hover(nav,'mousemove',true)
  const discovered=await until(signal,()=>{
   const actions=liveMenu()
   return actions.length?actions:undefined
  },750)
  if(discovered)return discovered
  if(signal.aborted||document.hidden)return []
  // The desktop site also renders its collapsed service catalogue in the
  // navigation header. It only supplies known names, never click targets.
  const header=parent.parentElement?.parentElement
  const available=new Set<UnicomAction>()
  for(const node of header?.querySelectorAll<HTMLElement>('.wt-header-showToastBox .wt-header-subClass')??[]){
   const name=node.textContent?.trim()
   if(name&&Object.hasOwn(choices,name))available.add(choices[name]!)
  }
  return [...available]
 }finally{
  if(parent.isConnected&&!parent.matches(':hover')){
   hover(nav,'mouseout',true)
   hover(nav,'mouseleave')
   hover(parent,'mouseleave')
  }
 }
}
