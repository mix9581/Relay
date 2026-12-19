import {assertPublicText,harmful,hasSecret} from './policy.js'

type Pending={node:HTMLElement;body:string;since:number}
export type OutputProof={
 previous?:string;result?:string;accepted?:HTMLElement;armedUntil?:number;waiting?:boolean;pending?:Pending
}
const transient=/^(?:(?:please\s+)?(?:loading|processing|converting|working|computing|translating|searching|wait)(?:\s+(?:now|a moment|for results|for output))?|(?:正在)?(?:加[载載]|[轉转][換换]|[處处]理|[譯译]文生成|[讀读]取|[計计]算|生成|查[詢询]|[統统][計计])中?|[請请]稍[候后後])(?:\s*[:：]?\s*\d{1,3}\s*%)?[!！.。…⋯\s]*$|^(?:[.…⋯]+|\d{1,3}\s*%)$/i

export function isLoadingText(s:string){return transient.test(s.trim())}

/** A blank or already-populated output is detectable without reading a draft into a result. */
export function hasOutput(node?:HTMLElement){
 if(!node)return false
 if(node instanceof HTMLTextAreaElement)return !!node.value
 const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT)
 for(let n=walker.nextNode();n;n=walker.nextNode())if(n.nodeValue?.trim())return true
 return false
}

/** Keep the literal characters and whitespace. A run of adjacent pronunciation
 * cells is a list of tokens, not a character-by-character result. */
function literal(node:HTMLElement){
 if(node instanceof HTMLTextAreaElement)return node.value
 const children=node.querySelectorAll<HTMLElement>('*')
 if(children.length>240)return
 for(const el of children){
  if(!(el instanceof HTMLElement)||el.matches('a,script,style,iframe,input,button,select,textarea,svg,[role=button],[contenteditable],[aria-hidden=true],[hidden],[inert]')||
     !el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return
 }
 if(!children.length)return node.textContent??''
 if(node.childNodes.length===children.length&&children.length%2===0&&
   [...children].every((n,i)=>n.tagName==='SPAN'&&(i%2?/^\p{Script=Han}$/u:/^[\p{Script=Latin}\p{M}]+$/u).test(n.innerText)))
  return [...children].map(n=>n.innerText).join(' ')
 if(!node.querySelector('br,p,div,tr,li,section,article,table,ul,ol'))return node.textContent??''
 return node.innerText
}

/** Only the authorized result node may provide evidence. After a pending
 * state, require an independent read of the same node and body. */
export function readOutput(proof:OutputProof,node:HTMLElement|undefined,input:string,privateWords?:RegExp){
 if(!node||!hasOutput(node)){
  if(proof.result)return false
  if(proof.armedUntil){proof.waiting=true;proof.pending=undefined}
  return true
 }
 if(!node.isConnected||node.closest('[hidden],[inert],[aria-hidden=true]')||
    !node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||!node.getClientRects().length)return false
 const body=literal(node)
 if(body===undefined)return false
 if(proof.result)return proof.accepted===node&&body===proof.result
 if(body===proof.previous||body===input){
  if(proof.armedUntil)proof.waiting=true
  proof.pending=undefined
  return true
 }
 if(!proof.armedUntil||Date.now()>proof.armedUntil)return false
 if(isLoadingText(body)||node.matches('[aria-busy=true]')||node.querySelector('[aria-busy=true],[role=progressbar],progress')){
  proof.pending=undefined
  proof.waiting=true
  return true
 }
 try{assertPublicText(body,230)}catch{return false}
 if(harmful(body)||hasSecret(body)||privateWords?.test(body))return false
 if(proof.waiting){
  const now=performance.now()
  if(proof.pending?.node!==node||proof.pending.body!==body){
   proof.pending={node,body,since:now}
   return true
  }
  if(now-proof.pending.since<115)return true
 }
 proof.pending=undefined
 proof.accepted=node
 proof.result=body
 return true
}
