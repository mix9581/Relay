import type {LearningLogEntry,Progress} from '../shared/protocol.js'

const han=/\p{Script=Han}/u
export function explain(issue:string,code=''){
 if(!han.test(issue))return issue
 if(code==='verification'||issue.includes('要求本人验证'))return 'This site requires human verification. Relay has stopped. Please check the original website.'
 if(issue.startsWith('独立练习窗口未能打开'))return 'Relay could not open a practice window. Check your connection and restart Relay before trying again. Saved tasks are unchanged.'
 const label=issue.match(/「([^」]{1,55})」/)?.[1]
 if(label&&issue.includes('补充'))return 'Please fill in “'+label+'”.'
 if(label&&issue.includes('范围'))return 'Check the allowed range for “'+label+'”.'
 if(/截图|视觉|画面/.test(issue))return 'Open Relay from the toolbar on the current tab and check screen access, or use page controls.'
 if(/敏感|个人信息|隐私|密码|公开网页/.test(issue))return 'Use a public page and remove private information before continuing.'
 if(/保留了之前的输入/.test(issue))return 'The site kept previous text. Save anything you need and clear both input and result fields to continue. Your text has been left untouched.'
 if(/恢复默认选项/.test(issue))return 'Page options differ from practice. Restore the defaults to continue. Your choices have been left intact.'
 if(/遮挡/.test(issue))return 'A pop-up or another control is covering the target. Check the page before continuing.'
 if(/切换|变化|改变|原来|已更新/.test(issue)||code==='conflict')return 'The page or its values have changed. Check the task and the original page before continuing.'
 if(/无结果|没有结果|操作失败|核对|复验/.test(issue)||code==='evidence')return 'No matching result was verified. Check the page before trying again.'
 if(/等待|未及时|超时/.test(issue))return 'The page did not respond in time. Check the site before trying again.'
 if(/登录|Codex|模型/.test(issue)||code==='model')return 'Check your local Codex connection and model selection in Settings.'
 if(code==='stale')return 'The saved steps no longer match this page. Check this task again.'
 if(code==='policy')return 'This action is unavailable. Check site access and use a public, read-only page.'
 return 'This step could not be completed. Check the original page.'
}
export function activity(kind:LearningLogEntry['kind'],text:string){
 if(!han.test(text))return text
 const label=text.match(/「([^」]+)」/)?.[1]
 switch(kind){
  case 'observe':return label?'Reading “'+label+'”':'Checking the page and dividing up the work'
  case 'plan':return 'Looking for a useful task with a verifiable result'
  case 'act':return label?'Trying “'+label+'”':'Opening a verified entry on this site'
  case 'verify':return label?'Testing “'+label+'” with different values':'Comparing results on the original site'
  case 'success':return label?'Verified “'+label+'”':'Task verified'
  case 'skip':return /另一位|相同|同一|重复/.test(text)?'Skipped a repeated path.':
    /没有找到|未发现|没有发现|只找到|深度/.test(text)?'No new task to verify on this path.':explain(text)
  case 'error':return explain(text)
 }
}
export function progressInEnglish(p:Progress):Progress{
 return {...p,log:p.log.map(entry=>({...entry,agent:entry.agent.replace('复验','Check'),text:activity(entry.kind,entry.text)}))}
}
