import {unicom} from './unicom/index.js'
import {installFrameService,installService} from './unicom/adapter.js'
import type {SiteDefinition} from './contract.js'

// Browser-side drivers stay out of the extension worker and the native host.
const drivers = new Map<SiteDefinition, {page:()=>void; frame?:()=>void}>([
  [unicom, {page:installService, frame:installFrameService}],
])

export function activateSite(site:SiteDefinition, role:'page'|'frame') {
  const install=drivers.get(site)?.[role]
  if (install) install()
}
