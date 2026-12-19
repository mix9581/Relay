import type {HostToBrowser,UiState} from '../shared/protocol.js'
import {progressInEnglish} from './language.js'

/** Only explicit presentation fields cross into a restricted page. */
function restrictedView(s: Readonly<UiState>): UiState {
  return {
    site: s.site, title: s.site, connected: true, canLearn: s.canLearn, canCapture: false,
    localOnly: s.localRecording || s.localOnly === 'protected' ? s.localOnly : 'private',
    localRecording: s.localRecording,
    localHistory: s.localHistory,
    localAck: s.localRecording ? s.localAck : undefined,
    activitySandbox: s.activitySandbox, activityDevelopment: s.activityDevelopment,
    phase: 'idle', skills: [], models: [], questions: [], modelStatus: '', message: '',
    settings: {...s.settings, remote: false, vision: false, model: '', mode: 'semantic'}
  }
}

export function panelView(state: Readonly<UiState>, publicScreen: boolean, memoryId?: string):
  Extract<HostToBrowser, {type:'view'}> {
  const view = publicScreen ? {...state} : restrictedView(state)
  if (view.progress && view.settings.language === 'en') view.progress = progressInEnglish(view.progress)
  const sync = typeof memoryId === 'string' && /^[a-z0-9-]{1,64}$/i.test(memoryId) ? {memoryId} : {}
  return {type: 'view', state: view, ...sync}
}
