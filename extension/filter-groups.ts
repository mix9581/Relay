import {clean,harmful,hasSecret,protectedName} from './policy.js'
import {formInfo} from './numeric-form.js'

const name=/\b(?:filters?|refine|narrow by)\b|筛选|过滤/i
const blocked=/\b(?:marketing|personal|profile|newsletter|consent|mailing list|terms of use|communications?|notifications?|membership|customer|recipient|agreement|privacy policy)\b|协议|同意|条款|我的|订阅|会员|推送|通知|隐私政策/i
const excluded='[hidden],[inert],[aria-hidden=true],[aria-disabled=true],[contenteditable]:not([contenteditable=false]),dialog,[role=dialog],a,button'
const interactive='input,button,a,select,textarea,[contenteditable],[role=button],[role=link],[onclick],[onmousedown],[onpointerdown]'
function publicText(raw:string,max=64){
 const value=clean(raw,max+1)
 return value&&value.length<=max&&!protectedName(raw)&&!hasSecret(raw)&&!harmful(raw)&&!blocked.test(raw)&&!value.includes('隐去')?value:''
}
function shown(node:Element){
 if(!(node instanceof HTMLElement)||node.closest(excluded))return false
 const rect=node.getBoundingClientRect()
 return rect.width>=2&&rect.height>=2&&rect.right>0&&node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
}

/** Use a rendered label for a visually styled checkbox. Never activate a
 * hidden input. Require an explicit, unique association and the same row. */
export function filterTarget(input:HTMLInputElement){
 if(input.type!=='checkbox'||input.matches(':disabled,[hidden],[aria-disabled=true],[inert],[onclick]')||
    input.indeterminate||!input.id||!input.name||!input.form||input.closest(excluded)||
    protectedName(input.name)||protectedName(input.id)||!publicText(input.name)||
    !/^(?:on|off)?$/i.test(input.autocomplete))return
 const labels=input.labels
 if(!labels||labels.length!==1)return
 const label=labels[0]
 if(!label||label.htmlFor!==input.id||label.control!==input||label.closest('form')!==input.form||
    label.parentElement!==input.parentElement||!shown(label)||label.matches(interactive)||
    label.querySelector(interactive)||!publicText(label.innerText))return
 if(shown(input))return input
 // Custom checkboxes often paint their state with ::before on a visible label.
 // The native input must still have a rendered layout box beside that label.
 if(getComputedStyle(input).opacity!=='0'||!input.checkVisibility({checkVisibilityCSS:true}))return
 const a=input.getBoundingClientRect(),b=label.getBoundingClientRect()
 if(a.width<2||a.height<2||a.width>96||a.height>96||a.bottom<b.top||a.top>b.bottom||
    a.left>b.right+55||a.right<b.left-55)return
 return label
}

export function filterChoice(el:HTMLElement){
 const input=el instanceof HTMLLabelElement?el.control:el
 if(!(input instanceof HTMLInputElement)||input.type!=='checkbox'||filterTarget(input)!==el)return
 const form=input.form!,meta=formInfo(form)
 if(meta.method!=='get'||meta.elements.length>160||!form.contains(input)||
    !form.querySelector('input[type=search],input[name=q],[role=searchbox]'))return
 const members=Array.from(meta.elements).filter((node):node is HTMLInputElement=>
  node instanceof HTMLInputElement&&node.name===input.name)
 if(members.length<2||members.length>32)return
 let area:HTMLElement|null=input.parentElement
 for(let depth=0;area&&area!==form&&depth<9;depth++,area=area.parentElement){
  if(!members.every(node=>area!.contains(node)))continue
  const title=area.querySelector(':scope>legend,:scope>h2,:scope>h3,:scope>h4,:scope>[role=heading]')
  if(!(title instanceof HTMLElement)||!shown(title))continue
  const group=publicText(title.innerText)
  if(!group||!name.test(group))continue
  const labels:string[]=[]
  for(const member of members){
   if(!filterTarget(member))return
   labels.push(publicText(member.labels![0].innerText))
  }
  if(new Set(labels.map(s=>s.toLowerCase())).size!==members.length||labels.includes(''))return
  return {input,group,label:publicText(input.labels![0].innerText),size:members.length}
 }
}
