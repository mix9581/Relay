/** Service categories are explicit. Never infer a label from a URL or page text. */
export const sources = { bundled: '中国联通', learned: '通用助手' } as const
export type Source = keyof typeof sources
export const actions = { run: '业务办理', help: '联系客服', guide: '操作指引', ask: '主动提问' } as const
export const outcomes = {
  verified: '结果已核实', review: '待用户核对', opened: '已打开页面',
  explained: '已解释', pointed: '已指引', preview: '已提供预览',
  prepared: '已准备草稿', stopped: '已停止', unknown: '未核实结果',
} as const
export const difficulties: Record<string, string> = {
  entry: '寻找入口', field: '填写信息', period: '选择时间', unavailable: '暂无可用记录',
  unclear: '步骤不清楚', blocked: '流程受阻', 'needs-help': '需要协助', other: '其他困难',
}
export const pages: Record<Source, Record<string, string>> = {
  bundled: {
    home: '营业厅首页', invoice: '电子发票', statement: '我的账单', usage: '余量查询',
    balance: '剩余话费', tariff: '我的套餐', orders: '已订业务',
  },
  learned: { public: '公开页面', report: '报表页', form: '表单页', pricing: '价格页', reference: '资料页' },
}
export const intents: Record<Source, Record<string, string>> = {
  bundled: {
    invoice: '准备月结发票', invoices: '查看可开发票', paid: '查看实缴发票', history: '查看已开发票',
    missing: '查找缺失发票', quota: '了解开票额度', failure: '排查开票失败',
    fields: '核对开票信息', receiver: '查找接收方式', bill: '查询账单', download: '选择账单下载方式',
    balance: '查询话费余额', data: '查询剩余流量', voice: '查询剩余语音', sms: '查询剩余短信',
    plan: '查看我的套餐', subscribed: '查看已订业务', packages: '查看套餐产品',
    extras: '查看增值业务', features: '查看功能产品', support: '打开通通客服',
  },
  learned: {
    invoice: '咨询发票', billing: '咨询账单', report: '查阅报表', export: '导出报表', plan: '查看套餐', filter: '筛选内容',
    estimate: '估算费用', meter: '核对用量计费', reference: '查阅资料', query: '查询信息',
    assistance: '请求帮助', guide: '查找操作步骤', other: '其他业务',
  },
}
const interactions: Record<string, string> = {
  open: '打开页面', select: '选择条件', fill: '填写信息', back: '返回', invalid: '校验未通过',
  ask: '发起求助', click: '点击入口', form: '填写表单', picker: '选择下载方式',
  review: '核对信息', stopped: '暂停操作',
}

export interface ServiceEvent {
  source: Source
  page: string
  intent: string
  context?: string[]
  action: keyof typeof actions
  outcome: keyof typeof outcomes
  difficulty?: string
}
export type ServiceRecord = ServiceEvent & { at: number }
export interface Dashboard {
  enabled: Record<Source, boolean>
  records: ServiceRecord[]
}
export type AdminCommand =
  | { op: 'snapshot' | 'clear' }
  | { op: 'consent'; source: Source; enabled: boolean }
export const storageKey = 'relay.enterprise.v1'
export const maxRecords = 500
export const retentionDays = 30

function known<T extends object>(map: T, key: unknown): key is keyof T & string {
  return typeof key === 'string' && Object.hasOwn(map, key)
}
export function isSource(source: unknown): source is Source {
  return known(sources, source)
}
export function contextCaption(source: Source, step: string) {
  if (known(interactions, step)) return interactions[step]
  if (known(pages[source], step)) return pages[source][step]
  if (known(intents[source], step)) return intents[source][step]
}

/** Build a new event from allowlisted fields. No user-provided timestamp, ID or free text. */
export function classify(value: unknown): ServiceEvent | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const { source, page, intent, action, outcome, context, difficulty } = value as Record<string, unknown>
  if (!isSource(source) || !known(pages[source], page) || !known(intents[source], intent)
    || !known(actions, action) || !known(outcomes, outcome)) return
  const event: ServiceEvent = { source, page, intent, action, outcome }
  if (outcome === 'verified' && source === 'bundled' && ['invoice', 'download', 'support'].includes(intent)) {
    // These flows stop before submission, file delivery or a live agent accepting the request.
    event.outcome = 'unknown'
  }
  if (known(difficulties, difficulty)) event.difficulty = difficulty
  if (Array.isArray(context)) {
    const steps = context.slice(-5).filter((step): step is string =>
      typeof step === 'string' && !!contextCaption(source, step))
    if (steps.length) event.context = steps
  }
  return event
}

export function isHelp(row: ServiceRecord) {
  return row.action === 'help' || row.action === 'ask'
}

export function isRepeatable(row: ServiceRecord) {
  return row.action === 'run' && (row.outcome === 'verified' || row.outcome === 'review')
    && !['support', 'assistance', 'guide', 'other'].includes(row.intent)
}

export function frequentIntents(rows: ServiceRecord[], source: Source): string[] {
  const counts = new Map<string, { count: number; days: Set<string>; last: number }>()
  for (const row of rows) {
    if (row.source !== source || !isRepeatable(row)) continue
    const group = counts.get(row.intent) ?? { count: 0, days: new Set<string>(), last: 0 }
    group.count++
    group.days.add(new Date(row.at).toDateString())
    group.last = Math.max(row.at, group.last)
    counts.set(row.intent, group)
  }
  return [...counts].filter(([, r]) => r.count >= 3 && r.days.size >= 2)
    .sort(([, a], [, b]) => b.count - a.count || b.last - a.last)
    .map(([intent]) => intent)
}
