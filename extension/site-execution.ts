import { runSkill, type RunContext } from '../shared/skill-runtime.js'
import type { SiteDefinition, SiteRequest, SiteResult } from '../site-skills/contract.js'
import { browser } from './platform.js'

interface Request<P extends SiteRequest> {
  site: SiteDefinition
  page: string
  params: P
  signal: AbortSignal
  context: RunContext
  help?: {page: string; intent?: string; prepared: boolean}
  perform: (params: P, signal: AbortSignal) => Promise<SiteResult>
}

/** One invocation can span two documents. Only the document that
 * actually carried out the action can attest to its result. */
export function runSiteAction<P extends SiteRequest>(request: Request<P>) {
  const {site, page, params, context, perform, signal, help} = request
  const spec = site.actions[params.action]
  return runSkill({
    skill: {
      id: site.id + '/' + params.action, version: site.version, source: 'bundled',
      page: help?.page ?? page, intent: help?.intent ?? params.action,
      action: spec.action, success: spec.success,
    },
    params, context, signal, perform,
    result(response) {
      if (response.forwarded) return 'forwarded'
      if (!response.ok) return 'stopped'
      if (spec.action === 'help' && !help?.prepared) return 'opened'
      return spec.success
    },
    record(record) {
      void browser.runtime.sendMessage({event:'siteSkill', siteId:site.id, op:'outcome', record}).catch(() => {})
    },
  })
}
