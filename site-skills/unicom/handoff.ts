import {isAction,menuNames,periodText,routes,actions,validPeriod,type UnicomAction,type UnicomPage} from './manifest.js'

export type ServiceContext={
 page:UnicomPage
 action?:UnicomAction
 period?:string
 stage?:'form'|'picker'|'stopped'|'viewing'
}

// Only carry menu identifiers and an optional calendar month across tabs.
export function parseContext(v:unknown):ServiceContext|undefined{
 if(!v||typeof v!=='object'||Array.isArray(v))return
 const own=(key:string):unknown=>Object.getOwnPropertyDescriptor(v,key)?.value
 const page=own('page'),action=own('action'),stage=own('stage'),period=own('period')
 if(typeof page!=='string'||!Object.hasOwn(routes,page))return
 if(action!==undefined&&(!isAction(action)||actions[action].page!==page))return
 if(stage!==undefined&&stage!=='form'&&stage!=='picker'&&stage!=='stopped'&&stage!=='viewing')return
 if(stage==='form'&&(page!=='invoice'||action&&action!=='invoice'&&action!=='fields'&&action!=='receiver'))return
 if(stage==='picker'&&(page!=='statement'||action&&action!=='download'))return
 if(stage==='viewing'&&(action==='fields'||action==='receiver'))return
 const context:ServiceContext={page:page as UnicomPage}
 if(action)context.action=action
 if(stage)context.stage=stage
 if(period!==undefined&&(page==='statement'||page==='invoice'&&(!action||action==='invoice'||action==='fields'||action==='receiver'))){
  if(!validPeriod(period))return
  context.period=period
 }
 return context
}

function question({page,action,stage,period}:ServiceContext){
 // The month is a topic of enquiry, never proof that a row was selected.
 const month=period?periodText(period)+'的':''
 switch(page){
  case 'invoice':
   if(action==='receiver')return '在哪里核对'+(period?periodText(period):'')+'发票的接收方式？'
   if(stage==='form'||action==='fields')return '确认开具'+month+'发票前，需要核对哪些信息？'
   if(action==='history')return '怎样查找并下载已经开具的发票？'
   if(action==='paid')return '怎样按实际缴费金额申请实缴发票？'
   if(action==='missing')return '如果列表里找不到要开的发票，该怎么查？'
   if(action==='quota')return '可开票额度和实际能开票的金额有什么区别？'
   if(action==='failure')return '如果开票失败，该怎样核对原因和处理进度？'
   if(action==='invoices')return '在哪里查看还没开票的记录和可开金额？'
   if(!action&&!period)return '在哪里查看可开票记录和已经开具的发票？'
   return '怎样查询和开具'+month+'月结发票？'
  case 'statement':
   if(stage==='picker')return '怎样将'+month+'账单保存到本地或发送到邮箱？'
   return action==='download'?'在哪里下载'+month+'账单？':'怎样核对'+month+'账单里的各项费用？'
  case 'usage':
   if(action==='voice')return '怎样核对剩余通话分钟数和已用时长？'
   if(action==='sms')return '怎样核对剩余和已用的短信条数？'
   if(action==='data')return '怎样查看剩余的通用流量和有效期？'
   return '怎样分别查看流量、语音和短信的剩余额度？'
  case 'orders':{
   const item=action==='extras'?'增值业务':action==='features'?'功能产品':action==='packages'?'套餐产品':'已订业务'
   return '怎样核对'+item+'的生效时间和收费标准？'
  }
  case 'tariff':return '在哪里查看当前套餐包含的服务和合约到期时间？'
  case 'balance':return '怎样用上月结转、本月存入和本月消费核对剩余话费？'
  case 'home':return ''
 }
}

export function supportDraft(x:ServiceContext):string{
 const context=parseContext(x)
 if(!context||context.page==='home')return ''
 const where=context.stage==='form'?'开票信息核对页':context.stage==='picker'?'账单下载方式选择页':
  '「'+menuNames[context.page]+'」页面'
 const pause=context.stage==='stopped'?'，暂时停在这一步':''
 return '您好，我在'+where+pause+'，请问'+question(context)
}
