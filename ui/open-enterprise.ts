import { browser } from '../extension/platform.js'

export function openEnterprise() {
  void browser.runtime.sendMessage({event:'openEnterprise'}).catch(() => {})
}
