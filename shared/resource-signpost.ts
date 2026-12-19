import type {Control} from './protocol.js'

// Closed noun phrases distinguish a collection from a command, product name,
// file description or offer. Nothing written by the site becomes an action.
const word=/(?:驱动(?:程序)?|开发者工具|开发工具|工具包|手册|文档|说明书|资料|软件|固件|证书)/gu
const noun=/^(?:产品|设备|技术|用户|开发者|开发)?(?:驱动(?:程序)?|开发者工具|开发工具|工具包|工具|手册|文档|说明书|资料|软件|固件|证书){1,3}$/u
const english=/^(?:device |product |developer |technical |user )?(?:drivers?|manuals?|documentation|guides?|tools|software|firmware|resources|certificates)$/iu
const separator=/\s*(?:及|和|与|、|&|\band\b)\s*/iu

function subject(label:string){
 if(!label||label.length>48||label!==label.normalize('NFKC').trim().replace(/\s+/gu,' '))return
 const zh=/\p{Script=Han}/u.test(label)
 const suffix=zh?/(?:下载(?:中心|专区|列表|目录)?|与支持|和支持|及支持|与技术支持)$/u:
  /\s+(?:(?:&|and) )?(?:downloads|download (?:center|centre|library)|(?:technical )?support)$/iu
 const tail=label.match(suffix)?.[0]
 if(!tail)return
 const heading=label.slice(0,-tail.length).replace(/(?:及|与|和|、|&)\s*$/u,'').trim()
 const terms=heading.split(separator)
 if(terms.length>4||!terms.every(s=>zh?noun.test(s):english.test(s)))return
 // A certificate on its own may refer to an individual's private file.
 if(/证书|certificate/iu.test(heading)&&(!/驱动|手册|drivers?|manuals?/iu.test(heading)||/用户证书|user certificate/iu.test(heading)))return
 // Bare singular file actions like "软件下载" are not directories.
 if(terms.length===1&&tail==='下载'&&!/^(?:产品|设备|技术|用户|开发者|开发)/u.test(heading))return
 return heading
}

export function resourceDirectory(label:string){return !!subject(label)}
export function resourceAliases(label:string){
 const heading=subject(label)
 if(!heading)return []
 const partials:string[]=heading.match(word)??[]
 return [...new Set([heading,...heading.split(separator),...partials,...(partials.includes('驱动程序')?['驱动']:[])])]
}
export function resourceTitle(label:string,en:boolean){
 const name=subject(label)
 return name?(en?'Find ':'查找')+name:''
}
export function resourceCopy(label:string,en:boolean){
 return {
  title:resourceTitle(label,en),
  description:en?'Only the location is shown. Check the source and version yourself.':'仅标出本页入口。请自行核对来源和版本。',
  reason:en?'Find the right resource category before choosing a file.':'按资料类别缩小查找范围。'
 }
}
const allowed=new Set(['ref','role','label','rect','risky','menuHint','resourceCaption'])
export function resourceSignpost(c:Control){
 return c.resourceCaption===true&&c.role==='other'&&c.risky===true&&typeof c.menuHint==='string'&&
   /^[a-f0-9]{16}$/.test(c.menuHint)&&typeof c.label==='string'&&!!subject(c.label)&&Object.keys(c).every(k=>allowed.has(k))
}
