import {guardForValues} from '../shared/public-context.js'
import type {Rect} from '../shared/protocol.js'
import type {PageAnswer} from './platform.js'
import {sectionOutputNode} from './section-text.js'
import {inlineOutputNode} from './inline-converter.js'
import {hasPersonalData} from './dom-guard.js'
import {hasSecret,sensitiveField} from './policy.js'

/** Take the union of private regions observed before and after the local viewport capture. */
export function regions(){
 if(!document.hasFocus()||document.visibilityState!=='visible')
   throw Error('请将网页和浏览器窗口保持在前台，等待页面稳定后再读取画面。')
 if(hasPersonalData())throw Error('当前页面可能包含个人信息，已停止读取画面。')
 const masks:Rect[]=[]
 // ARIA and inert affect accessibility, not which pixels a screenshot contains.
 // Mask every intersecting box, including contenteditable drafts and decorative images.
 const marked=new Set<Element>()
 const add=(r:DOMRect)=>{
  if(!r.width||!r.height||r.bottom<=0||r.right<=0||r.y>=innerHeight||r.x>=innerWidth)return
  masks.push({x:r.x,y:r.y,width:r.width,height:r.height})
  if(masks.length>350)throw Error('此页包含过多隐私区域，已取消视觉处理。')
 }
 const mask=(el:Element)=>{
  if(marked.has(el))return
  marked.add(el)
  for(const r of el.getClientRects())add(r)
 }
 const objects=document.querySelectorAll('input,select,textarea,[contenteditable],iframe,frame,picture,img,svg image,object,canvas,video,embed,pre,code,[role=textbox],[role=combobox],[class*=avatar i],[class*=profile i],[class*=account i],[autocomplete]')
 for(const obj of objects)mask(obj)
 // Unrelated drafts and old DOM results must stay private even if they overflow
 // the field, have no label, or live in a display:contents form.
 const privateForms=new Set<HTMLFormElement>()
 for(const area of document.querySelectorAll('textarea')){
  const f=area.form
  if(f&&!privateForms.has(f)){
   mask(f)
   privateForms.add(f)
  }
 }
 const fields=Array.from(document.querySelectorAll('input,textarea')).filter((field):field is HTMLInputElement|HTMLTextAreaElement=>
  field instanceof HTMLTextAreaElement||field instanceof HTMLInputElement&&['text','search','email','tel','url','password','number'].includes(field.type))
 const echoed=guardForValues(location.href,fields.map(c=>c.value))
 const tree=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
 let node:Node|null,n=0
 while((node=tree.nextNode())){
  if(++n>12000)throw Error('页面信息过多，无法完整检查隐私区域。')
  const text=node.textContent?.trim()
  if(!text||!node.parentElement||node.parentElement.closest('style,script,noscript'))continue
  const form=node.parentElement.closest('form')
  if(echoed(text)||hasSecret(text)||sensitiveField(text)||inlineOutputNode(node.parentElement)||sectionOutputNode(node.parentElement)||form&&privateForms.has(form)||node.parentElement.closest('[contenteditable],[role=textbox]')){
   // Also mask inline overflow and display:contents, whose parent has no physical box.
   const range=document.createRange()
   range.selectNodeContents(node)
   for(const r of range.getClientRects())add(r)
  }
 }
 return {width:innerWidth,height:innerHeight,masks}
}

function base64(data:Uint8Array){
 let str=''
 for(let i=0;i<data.length;i+=8192)str+=String.fromCharCode(...data.subarray(i,i+8192))
 return btoa(str)
}
export async function sanitizeCapture(uri:string,before:PageAnswer,after:PageAnswer){
 if(!before.width||!before.height||before.width!==after.width||before.height!==after.height||
    before.url!==after.url||!before.masks||!after.masks)throw Error('页面在读取时发生变化，已丢弃画面。')
 const header='data:image/png;base64,'
 if(!uri.startsWith(header)||uri.length>32*1024*1024)throw Error('画面尺寸暂不支持。')
 const bytes=Uint8Array.from(atob(uri.slice(header.length)),s=>s.charCodeAt(0))
 const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
 try{
  const scale=Math.min(1,1200/before.width,1000/before.height)
  const w=Math.round(before.width*scale),h=Math.round(before.height*scale)
  if(Math.abs((bitmap.width/bitmap.height)/(w/h)-1)>.04)throw Error('页面可视范围变化，请重试。')
  const canvas=new OffscreenCanvas(w,h)
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('当前浏览器无法屏蔽隐私信息。')
  ctx.drawImage(bitmap,0,0,w,h)
  ctx.fillStyle='#CBD5E1'
  for(const mask of [...before.masks,...after.masks]){
    ctx.fillRect((mask.x-4)*scale,(mask.y-4)*scale,(mask.width+8)*scale,(mask.height+8)*scale)
  }
  for(const quality of [.8,.55,.35]){
   const safe=await canvas.convertToBlob({type:'image/jpeg',quality})
   if(safe.size<=430_000)return 'data:image/jpeg;base64,'+base64(new Uint8Array(await safe.arrayBuffer()))
  }
  throw Error('隐私处理后的画面仍过大，已放弃本次读取。')
 }finally{bitmap.close()}
}
