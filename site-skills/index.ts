import type { SiteDefinition } from './contract.js'
import { unicom } from './unicom/index.js'

export const bundledSites: readonly SiteDefinition[] = [unicom]

type Resolution =
  | { kind:'site'; site:SiteDefinition; page:string }
  | { kind:'restricted'; site:SiteDefinition }
  | { kind:'general' }

/** Match the exact SPA route, retaining document ownership while its hash
 * changes. Unrecognized subpages never fall through to model observation. */
export function resolveSite(raw?: string): Resolution {
  if (raw) for (const site of bundledSites) {
    const page = site.match(raw)
    if (page) return {kind:'site',site,page}
    if (site.match(raw.split('#')[0])) return {kind:'restricted',site}
  }
  return {kind:'general'}
}

export function resolveFrame(raw: string) {
  return bundledSites.find(site => site.frame?.match(raw))
}
