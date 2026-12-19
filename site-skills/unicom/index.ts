import type { SiteDefinition } from '../contract.js'
import { actions, routes, serviceOrigins, servicePage, isOrderFrame, parseRequest } from './manifest.js'
import { parseContext } from './handoff.js'

export const unicom = {
  id: '10010',
  version: '1.0.0',
  label: '中国联通',
  origins: serviceOrigins,
  actions, routes, match: servicePage,
  frame: {page:'orders', match:isOrderFrame},
  parseRequest, parseContext,
} as const satisfies SiteDefinition
