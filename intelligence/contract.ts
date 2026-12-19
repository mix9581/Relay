import {Buffer} from 'node:buffer'
import type {ThinkInput} from '../shared/protocol.js'

/** Safe to render directly. Never hand the browser a raw RPC error or a model transcript. */
const reasons = {
  unavailable: '未找到支持隔离决策的 Codex。请安装或更新 ChatGPT 桌面版。',
  auth: '请先使用 ChatGPT 身份在本机登录 Codex。此入口不会改用付费 API 密钥。',
  isolated: '无法确认模型处于无工具的临时会话中，已停止发送页面信息。请更新桌面版。',
  transport: 'Codex 连接已中断，未执行任何模型建议。请检查后重试。',
  protocol: '本机 Codex 协议与当前版本不兼容。请更新桌面版后重试。',
  timeout: '模型等待超时，本次决策已取消。',
  stopped: '本次模型决策已停止。',
  closed: '本机模型连接已关闭。',
  quota: '当前模型额度或并发已受限，本次不再重试。',
  unsupported: '所选模型或推理档在本机不可用。请切换模型。',
  image: '仅支持经授权的有限大小 PNG 或 JPEG 页面截图。',
  input: '决策请求超出限制或缺少有效的内容。',
  schema: '决策格式不受支持。请检查技能定义。',
  invalid: '模型没有给出可核对的结构化结果，本次建议已丢弃。',
  inference: '模型未能完成决策。请核对连接和模型可用性。',
}
export type ErrorCode = keyof typeof reasons
export class IntelligenceError extends Error {
  constructor(readonly code: ErrorCode) {super(reasons[code]);this.name='IntelligenceError'}
}
export type Packet = Record<string,unknown>
export function record(x:unknown):Packet {
  return x!==null && typeof x==='object' && !Array.isArray(x) ? x as Packet : {}
}

export function failure(x: unknown, fallback:ErrorCode='inference') {
  const tag=record(x).codexErrorInfo
  switch(tag){
    case 'sessionBudgetExceeded': case 'usageLimitExceeded': case 'rateLimitExceeded':
    case 'apiKeySpendLimitExceeded': case 'organizationSpendLimitExceeded':
    case 'projectSpendLimitExceeded': case 'serverOverloaded': return new IntelligenceError('quota')
    case 'modelNotFound': return new IntelligenceError('unsupported')
    case 'unauthorized': return new IntelligenceError('auth')
    case 'badRequest': return new IntelligenceError('input')
    default: return new IntelligenceError(fallback)
  }
}

function checkedImage(url:string){
  if(typeof url!=='string'||url.length>2_000_000) throw new IntelligenceError('image')
  const m=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url)
  if(!m)throw new IntelligenceError('image')
  const bytes=Buffer.from(m[2],'base64')
  if(bytes.toString('base64')!==m[2])throw new IntelligenceError('image')
  if(m[1]==='png'){
    if(bytes.length<33||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||
       bytes.subarray(12,16).toString('ascii')!=='IHDR'||
       bytes.subarray(-8).toString('hex')!=='49454e44ae426082')throw new IntelligenceError('image')
  }else if(bytes.length<12||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||
      bytes.at(-2)!==255||bytes.at(-1)!==217)throw new IntelligenceError('image')
  return {type:'image',url}
}

/** Closed, finite objects. The model can propose an observation reference, never a program. */
function schemaFor(input:Packet,depth=0):Packet {
  if(depth>24||input.$ref!==undefined)throw new IntelligenceError('schema')
  if(Array.isArray(input.anyOf)){
    return {...input,anyOf:input.anyOf.map(s=>schemaFor(record(s),depth+1))}
  }
  const types=Array.isArray(input.type)?input.type:[input.type]
  if(types.length===0||!types.every(t=>['object','integer','number','boolean','array','string','null'].includes(t as string))){
    throw new IntelligenceError('schema')
  }
  if(types.includes('array'))return {...input,items:schemaFor(record(input.items),depth+1)}
  if(!types.includes('object'))return {...input}
  const fields=record(input.properties)
  const keys=Object.keys(fields)
  const properties=Object.fromEntries(keys.map(k=>[k,schemaFor(record(fields[k]),depth+1)]))
  return {...input,properties,additionalProperties:false,required:keys}
}

function matches(value:unknown,shape:Packet,depth=0):boolean {
  if(depth>24)return false
  if(Array.isArray(shape.enum)&&!shape.enum.includes(value))return false
  if(shape.const!==undefined&&shape.const!==value)return false
  if(Array.isArray(shape.anyOf))return shape.anyOf.some(s=>matches(value,record(s),depth+1))
  const types=Array.isArray(shape.type)?shape.type:[shape.type]
  return types.some(t=>{
    switch(t){
      case 'string': return typeof value==='string'
      case 'boolean': return typeof value==='boolean'
      case 'null': return value===null
      case 'number': return Number.isFinite(value)
      case 'integer': return typeof value==='number'&&Number.isSafeInteger(value)
      case 'array': return Array.isArray(value)&&value.every(entry=>matches(entry,record(shape.items),depth+1))
      case 'object': {
        if(typeof value!=='object'||value===null||Array.isArray(value))return false
        const props=record(shape.properties)
        const keys=Object.keys(props)
        return Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)&&matches(record(value)[k],record(props[k]),depth+1))
      }
      default: return false
    }
  })
}

export function payload(input:ThinkInput){
  if(!input||typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>96_000||
      (input.model!==undefined&&(typeof input.model!=='string'||!input.model||input.model.length>120))||
      (input.effort!==undefined&&!['low','medium','high'].includes(input.effort))||
      (input.timeoutMs!==undefined&&(!Number.isFinite(input.timeoutMs)||input.timeoutMs<1))){
    throw new IntelligenceError('input')
  }
  const parts:Packet[]=[{type:'text',text:input.prompt,text_elements:[]}]
  // Supplying image is the host's per-turn consent signal. No URLs or filesystem paths.
  if(input.image!==undefined)parts.push(checkedImage(input.image))
  let shape:Packet
  try{
    const raw=JSON.stringify(input.schema)
    if(!raw||raw.length>65_536)throw new IntelligenceError('schema')
    shape=schemaFor(record(JSON.parse(raw)))
  }catch{throw new IntelligenceError('schema')}
  if(shape.type!=='object')throw new IntelligenceError('schema')
  return {parts,shape}
}

export function validatedAnswer(message:string,shape:Packet):unknown{
  if(!message||message.length>192_000)throw new IntelligenceError('invalid')
  let result:unknown
  try{result=JSON.parse(message)}catch{throw new IntelligenceError('invalid')}
  if(!matches(result,shape))throw new IntelligenceError('invalid')
  return result
}
