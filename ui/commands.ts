import {explicitRequest} from '../shared/task-commands.js'
export {pointerIntent} from '../shared/task-commands.js'
/** Local-only presentation shortcuts. They never grant access or start a task. */
export type DisplayCommand =
 | { action:'collapse'|'preferences'|'return'|'copy'|'copyResult'|'changeInputs'|'directory' }
 | { action:'manual'|'left'|'large'|'activity'|'saved'|'explanation'; enabled:boolean }
 | { action:'filter'; filter:string }
 | { action:'language'; language:'zh'|'en' }
export function displayIntent(input:string):DisplayCommand|undefined {
  const s=input.trim().replace(/[。！!?.？]+$/u,'').replace(/^(?:请)?(?:帮我|please\s+)?/iu,'').trim().toLowerCase()
  if (/^(打开|查看|显示|进入)?(助手|系统|本机)?(设置|偏好设置|配置中心)$|^(open |show )?(settings|preferences)$/u.test(s)) return { action:'preferences' }
  if (/^(收起|隐藏|最小化)(面板|助手|浮窗|relay)?$|^(collapse|minimize|hide panel)$/u.test(s)) return { action:'collapse' }
  if (/^(返回|回到首页|关闭设置|关闭摘要|返回首页|返回列表|回到本站服务|back|home|go back|close settings|close summary)$/u.test(s)) return {action:'return'}
  if (/^(?:(?:切?换|换个|换一个)(?:到)?网站|(?:打开|查看|显示|回到|返回)?(?:本机)?(?:已学网站|网站目录|已学网站列表)|(?:switch|change)(?: to another)? (?:sites?|websites?)|(?:open |show )?(?:my |saved |local |learned )?(?:sites|websites|site directory))$/u.test(s)) return {action:'directory'}
  if (/^(复制(人工)?求助摘要|copy (help )?summary)$/u.test(s)) return {action:'copy'}
  if (/^(?:复制(?:原站|本次|这次|这个)?结果|copy (?:the )?results?)$/u.test(s)) return {action:'copyResult'}
  if (/^(?:换(?:一)?(?:组|个)?条件|改(?:一下)?(?:条件|参数)|更换参数|(?:change|edit|new) (?:the )?(?:inputs?|parameters?))$/u.test(s)) return {action:'changeInputs'}
  if (/^(?:(?:查看|打开|展开|显示)(?:其他)?已学操作|(?:show|open) saved tasks)$/u.test(s)) return {action:'saved',enabled:true}
  if (/^(?:(?:关闭|收起|隐藏)(?:其他)?已学操作|(?:close|hide) saved tasks)$/u.test(s)) return {action:'saved',enabled:false}
  if (/^(?:(?:查看|打开|展开|显示)\s*ai\s*说明|(?:show|open) ai explanation)$/u.test(s)) return {action:'explanation',enabled:true}
  if (/^(?:(?:关闭|收起|隐藏)\s*ai\s*说明|(?:close|hide) ai explanation)$/u.test(s)) return {action:'explanation',enabled:false}
  if (/^(切换(为|到)?|改(成|为)?|用)?(英文|英语|english)(界面|指引)?$|^(switch to|use) english$/u.test(s)) return {action:'language',language:'en'}
  if (/^(切换(为|到)?|改(成|为)?|用)?(中文|汉语|chinese)(界面|指引)?$|^(switch to|use) chinese$/u.test(s)) return {action:'language',language:'zh'}
  if (/^(打开|显示|查看|展开)?学习记录$|^(show |open )?activity$/u.test(s)) return {action:'activity',enabled:true}
  if (/^(合上|关闭|收起)学习记录$|^close activity$/u.test(s)) return {action:'activity',enabled:false}
  if (/^(打开|显示|查看|展开)?(操作)?手册$|^(show |open )?(guidebook|manual|instructions)$/u.test(s)) return {action:'manual',enabled:true}
  if (/^(合上|关闭|收起)(操作)?手册$|^close (guidebook|manual|instructions)$/u.test(s)) return {action:'manual',enabled:false}
  if (/^((使用|打开|开启|切换到)?大字(模式|显示)?|字(体)?大一?点|放大(文字|字体)|large text|bigger text)$/u.test(s)) return {action:'large',enabled:true}
  if (/^((关闭|退出)大字(模式|显示)?|恢复(默认)?字(号|体)|缩小(文字|字体)|normal text|smaller text)$/u.test(s)) return {action:'large',enabled:false}
  const side=s.match(/^(?:把)?(?:面板|助手)?(?:移到|放在|放到|挪到)(左|右)(?:边|侧)?$|^move(?: panel)? (?:to the )?(left|right)$/u)
  if(side)return {action:'left',enabled:side[1]==='左'||side[2]==='left'}
  const match=s.match(/^(?:搜索本站服务|查找已学操作|filter tasks)\s*(.+)$/u)
  if (match) return {action:'filter',filter:match[1].trim()}
  if (/^(清空搜索|clear search)$/u.test(s)) return {action:'filter',filter:''}
}

export function onceIntent(input:string):'learn'|'focused'|'recheck'|undefined{
  const value=explicitRequest(input)
  if(/^(?:仅学习这一次|仅本次学习|只学习这一次|只学这一次|learn (?:this (?:page|site) )?(?:just this once|once|this once|only this time))$/u.test(value))return 'learn'
  if(/^(?:仅本次补学|learn this task once)$/u.test(value))return 'focused'
  if(/^(?:仅本次复验|recheck once)$/u.test(value))return 'recheck'
}

/** A typed command can open consent controls, but cannot toggle them. */
export type Permission = 'site'|'remote'|'vision'
export function consentIntent(input:string):Permission|undefined {
  const value=input.trim().toLowerCase().replace(/[。！!?.？]+$/u,'')
  const command=value
    .replace(/^(?:请)?(?:帮我)?(?:打开|启用|开启|关闭|停用|撤销|取消|拒绝|允许|授权|管理|查看|设置|同意|禁用|不允许)\s*/u,'')
    .replace(/^(?:please )?(?:turn on|turn off|enable|disable|allow|block|revoke|show|manage) /u,'')
  if(/^(?:记住本站|下次显示助手|记住这个网站|自动入口|助手入口|本站入口|remember (?:this )?site|site launcher)$/u.test(command))return 'site'
  if(command!==value&&/^(?:模型|推理模型|codex 模型|ai 模型)$/u.test(command))return 'remote'
  if(command!==value&&/^(?:视觉模式|视觉定位|视觉操作)$/u.test(command))return 'vision'
  if(/^(?:(?:relay|助手)?\s*(?:访问)?(?:这个网站|本站|网站|站点)(?:的)?(?:权限|访问权限|访问|授权)?|在本站(?:启用|关闭|停用)|(?:访问|网站)?权限|site (?:permission|permissions|access))$/u.test(command))return 'site'
  if(/^(?:(?:codex|模型|ai)?\s*(?:视觉|视觉理解|屏幕理解|图像理解|分享截图|截图|页面截图|屏幕截图)(?:权限|分析)?|vision|screen analysis|screenshots?)$/u.test(command))return 'vision'
  if(/^(?:(?:codex|模型|ai)?\s*(?:推理|推理权限|模型访问|理解页面|文字理解|访问模型|文字分析|分析页面|页面理解|联网推理)|(?:codex|模型|ai)\s*(?:访问|授权|访问权限|权限)|codex(?: access)?|model access|reasoning|page understanding)$/u.test(command))return 'remote'
}

export type FormIntent = 'run'|'guide'|'confirm'|'confirmRun'|'confirmGuide'|'cancel'
export function confirmationQuestion(input:string){
  const question=explicitRequest(input)
  return /^(?:确认(?:代办|指引|查阅|核对|执行|这次操作|只看指标|查看指标|(?:并)?下载原站报表)?|(?:yes, )?confirm(?: once| run| guide| lookup| check| metrics only| and view metrics only| and download (?:the )?site report)?)\s*\?+$/u.test(question)
}
export function formIntent(input:string):FormIntent|undefined {
  const request=input.trim().toLowerCase().replace(/[。！!.]+$/u,'').replace(/^(?:请|please )/u,'')
  if(/^(?:帮我办(?:一次|理)?|帮我做(?:一次)?|代办|直接代办|代我操作|帮我执行|do it for me|do it|run once|run it)$/u.test(request))return 'run'
  if(/^(?:带我做(?:一次)?|指给我看|带我操作|指引我|开始指引|教我操作|引导我|guide me|show me how)$/u.test(request))return 'guide'
  if(/^(?:确认代办|confirm run)$/u.test(request))return 'confirmRun'
  if(/^(?:确认指引|confirm guide)$/u.test(request))return 'confirmGuide'
  if(/^(?:确认|确认执行|确认这次操作|confirm|confirm once|yes, confirm)$/u.test(request))return 'confirm'
  if(/^(?:取消|算了|暂不执行|取消这次操作|cancel|never mind)$/u.test(request))return 'cancel'
}
