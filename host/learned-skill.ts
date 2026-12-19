import type { Activity } from '../shared/activity.js'
import type { UiState } from '../shared/protocol.js'
import type { Skill } from '../core/types.js'
import type { ServiceEvent } from '../enterprise/events.js'
import type { InsightInput } from '../shared/insights.js'
import type { TrailItem, UiCommand } from '../shared/protocol.js'
import type { SkillDescriptor } from '../shared/skill-runtime.js'

const stepNames: Record<TrailItem['kind'], string> = {
  open:'open', interact:'click', filled:'fill', selected:'select', invalid:'invalid', back:'back', ask:'ask',
}
export function activitySteps(items: TrailItem[]) {
  return items.slice(-5).map(step => stepNames[step.kind])
}

function pageFor(intent: string) {
  if (intent === 'export' || intent === 'report') return 'report'
  if (intent === 'estimate' || intent === 'meter' || intent === 'plan') return 'pricing'
  if (intent === 'reference') return 'reference'
  if (intent === 'filter') return 'form'
  return 'public'
}

export function describeLearned(skill: Skill, cmd: Extract<UiCommand, {kind:'run'|'guide'}>, lookup: boolean): SkillDescriptor {
  const intent = cmd.download ? 'export' : skill.workflow?.kind ??
    (lookup || skill.table || skill.section ? 'reference' : 'query')
  return {
    id:skill.id, version:skill.version, source:'learned', page:pageFor(intent), intent,
    action:cmd.kind, success:'verified',
  }
}

const topics: Partial<Record<InsightInput['intent'], string>> = {
  metrics:'report', export:'export', filter:'filter', cost:'estimate', document:'reference',
  lookup:'query', service:'assistance', start:'guide', billing:'billing', invoice:'invoice',
}
const problems: Record<InsightInput['difficulty'], string> = {
  find:'entry', use:'unclear', validation:'field', repeat:'blocked', accessible:'needs-help',
  next:'unclear', other:'other',
}

/** The local assistant owns the site-specific help record. Only coarse
 * categories cross the native boundary for the extension dashboard. */
export function helpEvent(input: InsightInput): ServiceEvent {
  const intent = topics[input.intent] ?? 'assistance'
  const action = input.method === 'handoff' ? 'help' : input.method === 'question' ? 'ask' : 'guide'
  const outcome = input.outcome === 'prepared' ? 'prepared' :
    input.outcome === 'stopped' ? 'stopped' : input.outcome === 'arrived' ? 'opened' :
    input.outcome === 'explained' || input.outcome === 'pointed' || input.outcome === 'preview' ||
    input.outcome === 'verified' ? input.outcome : input.outcome === 'entryOnly' ? 'pointed' : 'unknown'
  return {
    source:'learned', page:pageFor(intent), intent, action, outcome,
    difficulty:problems[input.difficulty], context:activitySteps(input.context),
  }
}

const activities: Partial<Record<Activity, string>> = {
  articleSearch:'reference', referenceLookup:'reference', document:'reference', quote:'estimate',
  report:'export', data:'report', eventSearch:'filter', billing:'billing', invoice:'invoice', subscription:'plan',
}

export function contextEvent(offer: NonNullable<UiState['contextHelp']>, handoff: boolean): ServiceEvent {
  const intent = offer.currentMeter ? 'meter' : offer.activity && activities[offer.activity] || 'assistance'
  const step = offer.step
  const context = step && ['open','fill','select','back','invalid','review'].includes(step) ? [step,'ask'] : ['ask']
  return {
    source:'learned', page:pageFor(intent), intent, context,
    action:handoff ? 'help' : 'ask', outcome:handoff ? 'prepared' : 'preview',
    difficulty:step === 'invalid' ? 'field' : step === 'failed' ? 'blocked' : 'needs-help',
  }
}
