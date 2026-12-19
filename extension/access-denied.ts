/** Distinguish a refusal page from a business site. Keep the entire response on
 * the page, including diagnostic request identifiers and network addresses. */
const status=/^(?:(?:http(?:\s+error)?|error|错误)\s*[:：-]?\s*)?(?:403(?:\s*[:：-]?\s*(?:forbidden|access denied|禁止访问|拒绝访问))?|429(?:\s*[:：-]?\s*too many requests)?|access denied|request (?:blocked|rejected|denied)|too many requests|forbidden|拒绝访问|禁止访问|访问(?:受限|被拒绝|被拦截|被阻断)|请求(?:被拒绝|被拦截|被阻断|过于频繁)|无权访问)(?:\s*[|｜\-:：]\s*[\p{L}\d ._-]{1,75})?[!！。.]?$/iu
const refusal=/^(?:(?:sorry|抱歉|对不起)[，,！!。.\s]*)?(?:(?:you(?:'ve| have) been blocked|you (?:cannot|can['’]t|are unable to) access (?:this (?:site|page|website)|[\w.-]+\.\w+)|you (?:do not|don['’]t) have permission to access\b.*)|(?:您|你)(?:的(?:访问|请求)(?:已)?被(?:阻断|拦截|拒绝|禁止)(?:了)?|(?:暂时)?(?:无权|无法)(?:继续)?访问(?:本网站|此网站|该网站|该页面|此页面)?))[.!。！ ]*$/iu

function blocked(raw:string){
 const text=raw.trim().normalize('NFKC').replace(/\s+/g,' ')
 return text.length>0&&text.length<250&&(status.test(text)||refusal.test(text))
}
export function accessDenied(visible:(el:Element)=>el is HTMLElement){
 if(blocked(document.title))return true
 const root=document.body
 if(!root)return false
 // Error pages often have no heading or semantic markup. Only inspect the
 // first few displayed lines and skip examples embedded in documentation.
 const lines=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
 let node:Node|null,seen=0,count=0
 while((node=lines.nextNode())&&seen++<120&&count<7){
  const el=node.parentElement
  if(!el||el.closest('script,style,noscript,template,svg,textarea,select,option,pre,code,article,nav,aside,footer,form,a,button,[role=navigation]')||
     !visible(el))continue
  const value=node.nodeValue?.trim()
  if(!value||/^\d+$/.test(value))continue
  count++
  if(blocked(value)&&(count<=2||el.matches('h1,h2,[role=heading],[role=alert]')||refusal.test(value)))return true
 }
 return false
}
