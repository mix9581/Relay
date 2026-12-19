/** Local business events have no free-text slot. Page keys and times are assigned by the host. */
export const activities={
 articleSearch:'检索帮助文章',referenceLookup:'查阅原站资料',quote:'估算云资源费用',eventSearch:'筛选赛事',
 invoice:'开具发票',report:'导出报表',server:'配置云服务器',register:'报名参赛',team:'加入或创建团队',project:'管理项目',
 application:'提交申请',subscription:'选择套餐',billing:'查询费用',resource:'配置资源',file:'导出文件',booking:'预约服务',
 workspace:'管理工作区',data:'筛选数据',shipping:'安排寄送',document:'处理文档',integration:'配置集成'
} as const
export type Activity=keyof typeof activities
export const facets={
 keyword:'检索关键词',entry:'业务入口',period:'时间范围',format:'导出格式',filter:'筛选条件',type:'业务类型',company:'企业信息',tax:'开票资料',
 region:'地域',spec:'规格',image:'镜像',disk:'磁盘',network:'网络',cycle:'购买时长',quantity:'数量',cost:'费用',
 event:'赛事选择',member:'成员信息',work:'作品信息',details:'业务详情',options:'参数配置',review:'核对信息',result:'业务结果'
} as const
export type Facet=keyof typeof facets
export const signals=['open','select','fill','back','invalid','dwell','retry','attempt','complete','help','handoff','cancel','leave','verified','failed','unconfirmed','review'] as const
export type Signal=typeof signals[number]
export const activityNames:Record<Activity,string>={
 articleSearch:'Search help articles',referenceLookup:'Check site reference',quote:'Cloud cost estimate',eventSearch:'Event filters',invoice:'Invoicing',report:'Report export',server:'Cloud server setup',register:'Event registration',team:'Team membership',
 project:'Project management',application:'Applications',subscription:'Plan selection',billing:'Billing',resource:'Resources',
 file:'File export',booking:'Booking',workspace:'Workspace',data:'Data filters',shipping:'Shipping',document:'Documents',integration:'Integrations'
}
export const facetNames:Record<Facet,string>={
 keyword:'Search keyword',entry:'Entry',period:'Period',format:'Format',filter:'Filters',type:'Type',company:'Company',tax:'Tax details',
 region:'Region',spec:'Specs',image:'Image',disk:'Disk',network:'Network',cycle:'Duration',quantity:'Quantity',cost:'Cost',
 event:'Event',member:'Members',work:'Submission',details:'Details',options:'Options',review:'Review',result:'Result'
}

export const actionNames:Record<Signal,[string,string]>={
 open:['进入','Opened'],select:['选择','Selected'],fill:['填写','Entered'],back:['返回','Went back'],
 invalid:['校验未通过','Validation issue'],dwell:['停留','Paused'],retry:['重试','Retried'],attempt:['尝试办理','Attempted'],
 complete:['页面显示完成','Completion shown'],help:['求助','Requested help'],handoff:['准备交接摘要','Prepared handoff'],
 cancel:['取消','Cancelled'],leave:['离开','Left'],verified:['核验完成','Verified'],failed:['未能完成','Failed'],
 unconfirmed:['结果未确认','Unconfirmed'],review:['待核对','Needs review']
}

export type Behavior={activity:Activity;facet:Facet;kind:Signal}
export type Actor='person'|'assistant'|'practice'|'test'
export type MemoryAction='enable'|'disable'|'clear'|'open'|'close'|'refresh'
export type ActivityEvent=Behavior&{actor:'person'|'assistant';at:number;page:string;session:string}
type Sources={person:number;assistant:number}
type HelpOutcome={afterHelp:number;afterHelpPerson:number;afterHelpAssistant:number}
export type Frequency=Sources&{activity:Activity;count:number;days:number;last:number;months:number;periodic:boolean}
export type FlowRow=Sources&HelpOutcome&{activity:Activity;started:number;helped:number;verified:number;review:number;unknown:number;left:number}
export type HelpRow=HelpOutcome&{activity:Activity;requests:number;sessions:number;handoffs:number}
export type ActivityHistory={
 activity:Activity;status:'verified'|'review'|'left'|'unknown';by?:ActivityEvent['actor'];helped:boolean
 issues:Facet[];count:number;events:Pick<ActivityEvent,'page'|'at'|'facet'|'actor'|'kind'>[]
}
export type Bottleneck={activity:Activity;facet:Facet;reached:number;helped:number;invalid:number;stalled:number;left:number}
export type LinkCount={first:Activity;next:Activity;count:number;total:number}
export type LocalRatingRow={activity:Activity;facet:Facet;requests:number;solved:number;stuck:number}
export type HelpJourney={
 activity:Activity;facet:Facet;page:string;at:number;before:Behavior[];after:Pick<ActivityEvent,'kind'|'actor'|'facet'>[]
 outcome:'verified'|'unconfirmed'|'review'|'stopped'|'noAttempt';by?:'person'|'assistant';handoff:boolean
}
export type ActivityReport={
 localRatings?:LocalRatingRow[]
 journeys?:HelpJourney[]
 enabled:boolean;days:number;count:number;frequent:Frequency[];flows:FlowRow[];bottlenecks:Bottleneck[];links:LinkCount[]
 help:{requests:number;sessions:number;handoffs:number;byActivity:HelpRow[]}
 recent:ActivityEvent[];history:ActivityHistory[]
}
