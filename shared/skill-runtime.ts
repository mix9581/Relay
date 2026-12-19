import type { ServiceEvent } from '../enterprise/events.js'

/** The runtime receives only a confirmed invocation. Each driver owns its
 * live page checks. Neither the arguments nor the returned data enter a log. */
export type SkillDescriptor = {
  id: string
  version: string
  source: ServiceEvent['source']
  page: string
  intent: string
  action: ServiceEvent['action']
  success: Exclude<ServiceEvent['outcome'], 'stopped' | 'unknown'>
}

export type SkillOutcome = ServiceEvent['outcome']
export type RunContext = Pick<ServiceEvent, 'context' | 'difficulty'>
export type RecordOutcome = (event: ServiceEvent) => void

export interface Execution<P, V> {
  skill: SkillDescriptor
  params: P
  signal: AbortSignal
  context?: RunContext
  perform: (params: P, signal: AbortSignal) => Promise<V>
  /** A handoff continues the same operation in another tab. Only the
   * destination reports the result. A driver may lower its success level. */
  result: (evidence: V) => SkillOutcome | 'forwarded'
  record: RecordOutcome
}

export async function runSkill<P, V>(run: Execution<P, V>): Promise<V> {
  const { skill, signal } = run
  signal.throwIfAborted()
  let outcome: SkillOutcome | 'forwarded' = 'unknown'
  try {
    const evidence = await run.perform(run.params, signal)
    signal.throwIfAborted()
    outcome = run.result(evidence)
    if (outcome === 'verified' && skill.success !== 'verified') outcome = skill.success
    return evidence
  } catch (error) {
    outcome = signal.aborted ? 'stopped' : 'unknown'
    throw error
  } finally {
    if (outcome !== 'forwarded') {
      const { source, page, intent, action } = skill
      const difficulty = run.context?.difficulty ?? (outcome === 'stopped' ? 'blocked' : undefined)
      try {
        run.record({source, page, intent, action, outcome, difficulty, context:run.context?.context})
      } catch { /* Optional metrics cannot change the outcome of a user operation. */ }
    }
  }
}
