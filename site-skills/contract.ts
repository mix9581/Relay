import type { SkillDescriptor } from '../shared/skill-runtime.js'

export interface SiteRequest {
  action: string
  period?: string
}
export interface TransferContext {
  page: string
  action?: string
  stage?: string
  period?: string
}

export type SiteAction = {
  page: string
  label: string
  hint?: string
  parameter?: 'month'
  action: SkillDescriptor['action']
  success: SkillDescriptor['success']
  localOnly?: true
}

/** Data and validators are shared between the worker and content script.
 * All code is shipped locally. A webpage cannot register an action. */
export interface SiteDefinition {
  id: string
  version: string
  label: string
  origins: string[]
  routes: Readonly<Record<string, string>>
  actions: Readonly<Record<string, SiteAction>>
  match: (url?: string) => string | undefined
  frame?: { page: string; match: (url?: string) => boolean }
  parseRequest: (raw: unknown) => SiteRequest | undefined
  parseContext: (raw: unknown) => TransferContext | undefined
}

export type SiteResult = {ok: boolean; message: string; forwarded?: true}
