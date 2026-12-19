import {proposeLocator,stillPointable,type Locator} from '../core/locator.js'
import type {Interpretation} from '../core/mind.js'
import {passagesFor} from '../core/page-facts.js'
import {norm} from '../core/observe.js'
import type {Observation,Control} from '../shared/protocol.js'
import {resourceAliases,resourceCopy,resourceSignpost} from '../shared/resource-signpost.js'
import {pathURL} from '../core/service-path-policy.js'
import {publicLabel} from '../shared/trail.js'

/** Exact directions stay on device. Do not infer business goals, navigate
 * or supply a value from this grammar. Ambiguous requests go to interpretation. */
function named(raw:string){
 const text=norm(raw).replace(/^(?:请问|麻烦问一下|请告诉我|请帮我|请|please )[, ]*/u,'').replace(/[?。.!]+$/u,'').trim()
 const match=/^(它|.{2,64}?)(?:在(?:哪里|哪儿|哪|什么位置)|怎么找|怎么进|在哪里找)(?:呢|呀|啊)?$/u.exec(text)??
    /^(?:在(?:哪里|哪儿|哪)(?:能|可以)?(?:找到|找|查看|看|进入)|怎么找到|如何找到|找不到|帮我找一下|where (?:is|can i find)|show me where to find)\s*(.{2,64})$/u.exec(text)
 if(!match)return
 const subject=match[1].replace(/^the /u,'').replace(/^[“「"《](.+)[”」"》]$/u,'$1').trim()
 if(/(?:不[是要]|别|替我|帮我|并且|或者|然后|[,，。?!！;；#@]|\b(?:or|and|not|instead|then)\b)/iu.test(subject))return
 return subject
}
export function localLocation(p:Observation,text:string,prior?:Locator):Interpretation|undefined{
 if(text.length>105||p.sensitive||p.verification||p.denied||p.protectedText)return
 const subject=named(text)
 if(!subject)return
 let ref:string|undefined
 if(/^(?:那)?(?:它|这个|这个入口|那个|它的入口|刚才那个|it|that|that one)$/iu.test(subject)){
  if(prior)ref=stillPointable(p,prior)
 }else{
  const search=/^(?:搜索框|检索框|search (?:field|box|bar))$/iu.test(subject)
  const matches=p.controls.filter(c=>norm(c.label)===subject||search&&c.role==='search'||
   resourceSignpost(c)&&resourceAliases(c.label).some(name=>norm(name)===subject))
  if(matches.length!==1)return
  ref=matches[0].ref
 }
 const control=ref&&p.controls.find(c=>c.ref===ref)
 if(!control||!publicLabel(control.label)&&!resourceSignpost(control)||!proposeLocator(p,control.ref))return
 // A public card on a static page can be pointed at by its literal caption.
 // Never commit a record title to the action history or reuse search results.
 if(control.recordTitle){
  const origin=new URL(p.url).origin
  if(control.label!==control.recordTitle||!control.href||control.role!=='link'||p.unstableURL||control.unstableURL||
     !pathURL(p.url,origin)||!pathURL(control.href,origin)||p.controls.some(c=>['search','textbox'].includes(c.role)&&c.value?.trim()))return
 }
 // Link coordinates and real-world locations answer different questions.
 // Show a location only as the complete, separately checked on-page text.
 const source=control.role==='link'?passagesFor(p).findIndex(v=>v.label===control.label&&
   /(?:位于|地点|场地|场馆|地址|展厅|展馆|会场|大厅|[一二三四五六七八九十百0-9][楼层室]|\b(?:venue|hall|located|location|floor|building|room)\b)/iu.test(v.body)):-1
 return {intent:'explain',answer:'',params:[],target:'',pointRef:control.ref,questions:[],...(source>=0?{source:source+1}:{})}
}

function position(p:Observation,c:Control,en:boolean){
 const r=c.rect
 if(!r||p.height<=0||p.width<=0)return ''
 if(r.y>=p.height)return en?' below the current view':'，在当前画面下方'
 if(r.y+r.height<=0)return en?' above the current view':'，在当前画面上方'
 const x=(r.x+r.width/2)/p.width,y=(r.y+r.height/2)/p.height
 if(x<0||x>1||y<0||y>1)return ''
 const col=x<.35?0:x>.65?2:1
 const i=(y<.35?0:y>.65?6:3)+col
 return en?' near the '+['top left','top','top right','left','center','right','bottom left','bottom','bottom right'][i]+' of this view':
   '，在当前画面'+['左上方','上方','右上方','左侧','中间','右侧','左下方','下方','右下方'][i]
}
/** Derive the position from the second observation after rebinding. */
export function locationAnswer(p:Observation,ref:string,en:boolean){
 const c=p.controls.find(item=>item.ref===ref)
 if(!c)return
 const where=position(p,c,en)
 if(resourceSignpost(c))return (en?'Look for “'+c.label+'”'+where+'. ':'找「'+c.label+'」'+where+'。')+resourceCopy(c.label,en).description
 const other=c.outbound?(c.role==='search'?
  en?' Enter the query yourself. It goes to another site.':'请自行输入，搜索内容会交给其他网站。':
  en?' The link leads to another site.':'这个链接通往其他网站。'):''
 return (en?'Look for “'+c.label+'”'+where+'.':'找「'+c.label+'」'+where+'。')+other
}
