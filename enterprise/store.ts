import { browser, isRecord, type Sender } from '../extension/platform.js'
import {
  classify, frequentIntents, isSource, maxRecords, retentionDays, storageKey,
  type Dashboard, type ServiceEvent, type Source,
} from './events.js'

// The extension worker is the only writer, including when several dashboards are open.
let pending = Promise.resolve()
function serialized<T>(work: () => Promise<T>): Promise<T> {
  const result = pending.then(work)
  pending = result.then(() => {}, () => {})
  return result
}

const minute = 60_000
const now = () => Math.floor(Date.now() / minute) * minute
const write = (value: Dashboard) => browser.storage.local.set({ [storageKey]: value })

async function read(): Promise<Dashboard> {
  const value = (await browser.storage.local.get(storageKey))[storageKey]
  const state: Dashboard = { enabled: { bundled: false, learned: false }, records: [] }
  if (!isRecord(value) || !isRecord(value.enabled) || !Array.isArray(value.records)) return state
  state.enabled.bundled = value.enabled.bundled === true
  state.enabled.learned = value.enabled.learned === true
  const end = now()
  const start = new Date(end)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - retentionDays + 1)
  for (const input of value.records.slice(-maxRecords)) {
    if (!isRecord(input)) continue
    const at = input.at
    if (typeof at !== 'number' || at % minute !== 0 || at < start.getTime() || at > end) continue
    const row = classify(input)
    if (row) state.records.push({ ...row, at })
  }
  if (value.records.length !== state.records.length) await write(state)
  return state
}

export async function recordServiceEvent(event: ServiceEvent): Promise<void> {
  const row = classify(event)
  if (!row) return
  const at = now()
  return serialized(async () => {
    const state = await read()
    if (!state.enabled[row.source]) return
    state.records.push({ ...row, at })
    state.records = state.records.slice(-maxRecords)
    await write(state)
  })
}

export async function recommendableIntents(source: Source): Promise<string[]> {
  return serialized(async () => {
    const state = await read()
    return state.enabled[source] ? frequentIntents(state.records, source) : []
  }).catch(() => [])
}

/** Only the bundled options page may read, erase or enable analytics. */
export async function enterpriseMessage(value: unknown, sender: Sender): Promise<unknown> {
  if (sender.id !== browser.runtime.id || sender.frameId !== 0 ||
    sender.url?.split('#')[0] !== browser.runtime.getURL('enterprise.html') ||
    !isRecord(value) || value.event !== 'enterpriseAdmin') return { ok: false }
  const { op, source, enabled } = value
  return serialized(async () => {
    const state = await read()
    if (op === 'consent' && isSource(source) && typeof enabled === 'boolean') {
      state.enabled[source] = enabled
      await write(state)
    } else if (op === 'clear') {
      state.records = []
      await write(state)
    } else if (op !== 'snapshot') {
      return { ok: false }
    }
    return { ok: true, state }
  }).catch(() => ({ ok: false }))
}
