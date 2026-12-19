import {browser,type PermissionInfo} from './platform.js'
const code=location.hash.slice(1)
const get=(id:string)=>document.getElementById(id)!
const accept=get('accept') as HTMLButtonElement
const save=get('save') as HTMLButtonElement
const remember=get('remember') as HTMLInputElement
const label=get('status')
const sitePane=get('site-pane')
const downloadPane=get('download-pane')
const entry=get('download-entry') as HTMLButtonElement
const back=get('download-back') as HTMLButtonElement
const toggle=get('download-toggle') as HTMLButtonElement
const status=get('download-status')
const downloads:{permissions:['downloads']}={permissions:['downloads']}
let granted=false
let info:PermissionInfo|undefined
const t=(zh:string,en:string)=>info?.language==='en'?en:zh
const expired=()=>{
 label.textContent=t('本次申请已过期。请回到原网页重新打开助手。','This request has expired. Reopen Relay on the original page.')
 accept.disabled=true
 save.disabled=true
 entry.hidden=true
}
get('close').addEventListener('click',()=>window.close())
async function checkDownloads(wanted?:boolean){
 toggle.disabled=true
 back.disabled=true
 status.textContent=t('正在核对权限…','Checking permission…')
 status.removeAttribute('data-error')
 try{
  granted=await browser.permissions.contains(downloads)
  toggle.textContent=granted?t('撤销下载核对','Revoke access'):t('启用下载核对','Enable verification')
  toggle.classList.toggle('revocation',granted)
  toggle.disabled=false
  if(wanted!==undefined&&wanted!==granted){
   status.setAttribute('data-error','')
   status.textContent=granted?t('未能撤销，权限仍然开启。','Access is still on. Revocation failed.'):t('未获授权，下载核对仍然关闭。','Access was not granted. Verification is off.')
  }else status.textContent=granted?t('下载核对已开启','Verification is on'):t('下载核对已关闭','Verification is off')
 }catch{
  status.setAttribute('data-error','')
  status.textContent=t('无法读取权限。请返回后重试。','Cannot check access. Go back and try again.')
 }finally{back.disabled=false}
}
async function showDownloads(){
 sitePane.hidden=entry.hidden=true
 downloadPane.hidden=false
 get('download-title').focus()
 await checkDownloads()
}
entry.addEventListener('click',async e=>{
 if(!e.isTrusted||!info||accept.disabled||entry.hidden)return
 await showDownloads()
})
back.addEventListener('click',()=>{
 if(back.disabled||downloadPane.hidden)return
 if(info?.downloadOnly){window.close();return}
 downloadPane.hidden=true
 sitePane.hidden=entry.hidden=false
 entry.focus()
})
toggle.addEventListener('click',async e=>{
 if(!e.isTrusted||!info||!info.downloadOnly&&accept.disabled||downloadPane.hidden||toggle.disabled)return
 const wanted=!granted
 toggle.disabled=back.disabled=true
 status.removeAttribute('data-error')
 status.textContent=wanted?
  t('请在 Chrome 弹窗里确认下载权限。没有看到弹窗时，可以关闭此页回原站只看指标。','Confirm access in the Chrome prompt. If it does not appear, close this window and return to view metrics only.'):
  t('正在撤销下载核对…','Revoking download access…')
 try{
  if(wanted)await browser.permissions.request(downloads)
  else await browser.permissions.remove(downloads)
 }catch{
  // Chrome can reject a request. Always show the actual permission state.
 }
 await checkDownloads(wanted)
})
async function ready(){
 const data=await browser.runtime.sendMessage<PermissionInfo>({event:'permissionInfo',code})
 if(!data?.pattern||!data.origin){expired();return}
 info=data
 document.body.classList.toggle('large',info.large===true)
 if(info.language==='en'){
  document.documentElement.lang='en'
  document.title='Relay · Site access'
  get('title').textContent='Learn on this site'
  get('copy').textContent='Each learning trial opens this site in a fresh browser without your sign-ins. It closes automatically.'
  get('remember-copy').textContent='Show Relay when I return to this site'
  get('remember-detail').textContent='Learning and actions will not start automatically.'
  get('explain').textContent='You can turn off site access later. Model and screenshot access are separate.'
  get('close').textContent='Cancel'
  save.textContent='Save'
  accept.textContent='Allow learning'
  entry.textContent=get('download-title').textContent='Chrome download verification'
  get('download-scope').textContent='Chrome grants access to manage downloads from all sites in this browser.'
  get('download-purpose').textContent='You must confirm each report export on the original site. Only then does Relay briefly check if that download completed. It never scans download history or saves file names.'
  get('download-note').textContent='Turning off site access leaves this global permission unchanged. You can revoke it here at any time.'
  back.textContent='Back to site access'
  toggle.textContent='Enable verification'
 }
 get('origin').textContent=info.origin
 if(info.downloadOnly){
  document.title=t('Relay · 下载核对','Relay · Download verification')
  back.textContent=t('返回报表','Back to report')
  await showDownloads()
  return
 }
 const workspace=!!browser.runtime.getManifest().host_permissions?.length
 if(workspace)get('explain').textContent=t('此独立窗口可访问普通网页。本站开关只控制练习和自动入口。画面和模型授权单独控制。','This separate window can access public pages. This choice controls practice and the launcher. Model and screenshot access are separate.')
 if(info.allowed){
  get('title').textContent=t('管理本站权限','Manage site access')
  get('copy').textContent=t('这里可以设置下次是否显示助手。关闭权限会同时停止练习和模型访问，本机手册保留。','Choose when Relay appears. Turning off access stops practice and model access. Saved guides stay on this device.')
  remember.checked=info.remember
  save.hidden=false
  save.disabled=false
  accept.classList.add('revocation')
  if(!workspace)get('explain').textContent=t('你随时可以通过工具栏图标重新打开助手。','Use the toolbar icon to reopen Relay at any time.')
  accept.textContent=t('关闭本站权限','Turn off access')
 }
 accept.disabled=false
 entry.hidden=false
}
document.querySelector('form')!.addEventListener('submit',async e=>{
 e.preventDefault()
 if(!e.isTrusted||!info||info.downloadOnly||accept.disabled||sitePane.hidden)return
 const enable=!info.allowed||e.submitter===save
 accept.disabled=true
 save.disabled=true
 try{
  if(enable&&!browser.runtime.getManifest().host_permissions?.length&&!await browser.permissions.request({origins:[info.pattern]})){
   label.textContent=t('没有获得本站权限。你仍可使用当前页助手。','Access declined. You can still use Relay on this tab.')
   save.disabled=!info.allowed
   accept.disabled=false
   return
  }
  const result=await browser.runtime.sendMessage<{ok:boolean}>({event:'permissionFinish',code,enable,remember:remember.checked})
  if(!result?.ok){expired();return}
  window.close()
 }catch{
  label.textContent=t('浏览器未允许这次请求，请确认扩展的本站访问权限。','The browser declined this request. Check the extension’s site access.')
  accept.disabled=false
  save.disabled=!info.allowed
 }
})
void ready().catch(expired)
