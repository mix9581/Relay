import {
  actions, contextCaption, difficulties, intents, isHelp, isRepeatable, outcomes, pages, sources,
  type ServiceRecord, type Source,
} from './events.js'

export function selectRange(records: ServiceRecord[], source: Source | 'all', days: number) {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - days + 1)
  return records.filter(row => (source === 'all' || row.source === source) && row.at >= start.getTime()).reverse()
}

export function intentKey(row: ServiceRecord) {
  return row.source + '/' + row.intent
}

interface Demand {
  id: string
  source: Source
  label: string
  requests: number
  verified: number
  review: number
}

export function summarize(rows: ServiceRecord[]) {
  const all = new Map<string, Demand>()
  const stats = { runs: 0, requests: 0, verified: 0, review: 0, stopped: 0 }
  for (const row of rows) {
    const id = intentKey(row)
    if (!all.has(id)) all.set(id, {
      id, source: row.source, label: intents[row.source][row.intent], requests: 0, verified: 0, review: 0,
    })
    const item = all.get(id)!
    if (isHelp(row)) {
      item.requests++
      stats.requests++
    }
    if (row.action !== 'run') continue
    stats.runs++
    if (row.outcome === 'verified' || row.outcome === 'review') {
      stats[row.outcome]++
      if (isRepeatable(row)) item[row.outcome]++
    } else if (row.outcome === 'stopped') stats.stopped++
  }
  const demands = [...all.values()].filter(item => item.requests > 0)
    .sort((a, b) => b.requests - a.requests || b.verified - a.verified || b.review - a.review)
  const suggestions = demands.filter(item => item.verified + item.review > 0).slice(0, 3)
  return { stats, demands, suggestions }
}

export function describe(row: ServiceRecord) {
  return {
    source: sources[row.source], page: pages[row.source][row.page], intent: intents[row.source][row.intent],
    steps: row.context?.map(step => contextCaption(row.source, step)),
    action: actions[row.action], difficulty: row.difficulty && difficulties[row.difficulty],
    result: row.action === 'help' && row.outcome === 'opened' ? '已打开客服窗口' : outcomes[row.outcome],
  }
}

export function downloadReport(rows: ServiceRecord[]) {
  if (!rows.length) return
  const report = {
    schema: 'relay.local-service-report.v1', scope: 'single-browser',
    records: rows.map(row => ({ at: new Date(row.at).toISOString(), ...describe(row) })),
    ...summarize(rows),
  }
  const data = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  const url = URL.createObjectURL(data)
  link.href = url
  link.download = 'relay-local-' + new Date().toISOString().slice(0, 10) + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
