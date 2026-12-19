import {Stop,type Browser} from '../core/types.js'
import type {Job} from './job.js'

type JobAccess = {
  current: Browser
  practice: Browser
  owner: () => 'foreground' | 'background' | 'retired'
  canPractice: () => boolean
}

/** Ownership and site permissions can change while the model is working.
 * Resolve both at dispatch time. A closed job can only retire a practice tab. */
export function browserForJob(job: Job, access: JobAccess): Browser {
  return async (request, signal) => {
    const owner = access.owner()
    // The native protocol opens a practice tab with {op:'open', tab:'current'}.
    if (request.tab === 'current' && request.op !== 'open') {
      if (owner === 'background') throw new Stop('后台练习不能接管当前页面。', 'policy')
      if (owner !== 'foreground' || job.signal.aborted) throw new Stop('操作已停止。', 'cancel')
      if (job.oneOff && request.op !== 'observe' && request.op !== 'capture') {
        throw new Stop('单次练习不能改动当前页面。', 'policy')
      }
      return access.current(request, signal)
    }
    if (request.op !== 'close' &&
        (job.phase !== 'learning' || owner === 'retired' || job.signal.aborted || !access.canPractice())) {
      throw new Stop('本站练习已停止。', 'policy')
    }
    return access.practice(request, signal)
  }
}
