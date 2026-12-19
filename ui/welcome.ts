import {resolveSite} from '../site-skills/index.js'
import { pattern, permitURL, viewPath } from '../extension/policy.js'
import { displayIntent } from './commands.js'
import type { DirectoryItem, ManualItem, ManualRequest, ManualPage } from '../shared/protocol.js'

type Display={language:'zh'|'en';large:boolean}
type Destination={url:URL;previewKey?:string;title?:string}
type Gateway = {
  storage?:{local:{
    get(key:string):Promise<Record<string,unknown>>
    set(item:{relayDisplay:Display}):Promise<void>
  }}
  runtime:{
    getManifest(): {host_permissions?:string[]}
    sendMessage(data:{type:'welcome-directory';manuals?:ManualRequest}):Promise<{ok:boolean;entries?:DirectoryItem[];manuals?:ManualPage;incompatible?:boolean}>
    sendMessage(data:{type:'welcome-open';url:string;previewKey?:string}):Promise<{ok?:boolean;permission?:boolean;error?:string}>
  }
  permissions:{request(options:{origins:string[]}):Promise<boolean>}
}

const ext=(globalThis as unknown as {chrome?:Gateway}).chrome
const dedicated=!!ext?.runtime?.getManifest?.().host_permissions?.length
const get=(id:string)=>document.getElementById(id)!
const input=get('url') as HTMLInputElement
const submit=get('go') as HTMLButtonElement
const privacy=get('privacy') as HTMLDetailsElement
let en=false
let edited=false
let storing=Promise.resolve()
function rememberDisplay(){
  edited=true
  const d:Display={language:en?'en':'zh',large:document.documentElement.classList.contains('large')}
  if(ext?.storage)storing=storing.then(()=>ext.storage!.local.set({relayDisplay:d})).catch(()=>{})
}
async function restoreDisplay(){
  try{
    const d=(await ext?.storage?.local.get('relayDisplay'))?.relayDisplay as Display|undefined
    if(edited||!d||!['zh','en'].includes(d.language)||typeof d.large!=='boolean')return
    en=d.language==='en'
    document.documentElement.classList.toggle('large',d.large)
    paint()
  }catch{/* Keep the current page usable when storage is unavailable. */}
}
let permission=''
let pending:Destination|undefined
let busy=false
let waiting: number | undefined
const t=(zh:string,english:string)=>en?english:zh

const copy:Record<string,[string,string]>={
  edition:['网页助手','Browser assistant'],
  heading:['想熟悉哪个网站？','Which site should we learn?'],
  intro:['打开公开首页，在助手里开启「允许 Codex 理解页面」，再点「开始学习」。学习时就能提问，只有验证过的操作才可代办。','Open a public site, turn on “Use Codex for this site” and select “Start learning”. Ask as it learns. Relay can only run verified tasks.'],
  'url-label':['网站地址','Website address'],
  'on-site':['网页上没看到助手？按','Can’t see Relay on a page? Press'],
  toggle:['或点工具栏的 Relay 图标。','or click Relay in the toolbar.'],
  'learn-title':['打开本站记忆','Open site memory'],
  'learn-text':['在助手里点「本站记忆」。开启后，操作步骤只存本机，可随时清除。','Open “Site memory” in Relay and enable it to save steps locally. Clear them anytime.'],
  'guide-title':['接着刚才办','Pick up where you left off'],
  'guide-text':['在原页面点「我卡住了」。建议合适时，点「帮我接着办」。','Select “I’m stuck” on the page. If the suggestion fits, choose “Continue with Relay”.'],
  'reuse-title':['换个条件再办','Change inputs'],
  'reuse-text':['选可用的已学操作，改日期等条件。每次代办都需要你确认。','Choose a ready task and change the date or other details. Confirm each run.'],
  'privacy-title':['访问权限与隐私','Access and privacy'],
  'privacy-text':['Relay 在临时浏览器里练习公开功能，不带入你的登录状态。开启页面理解后，Codex 会收到必要的脱敏页面文字、问题、确认的条件和结果片段。发送遮挡后的截图需另行允许。','Relay practices public tasks in a temporary browser without your sign-ins. When enabled, Codex receives necessary redacted page text, questions, confirmed inputs and result excerpts. Sharing masked screenshots needs separate permission.'],
  'memory-text':['「本站记忆」和「企业视角」里的「求助记录」要分别开启。两者只在本机保存，可分别停用或清除。','Site memory and Help history in Insights are separate opt-ins. Both stay on this device. You can turn off or clear each independently.'],
  'control-text':['每次自动代办前都需要你确认。学习和代办可随时停止。请勿在助手中输入密码、验证码或支付信息。','Confirm each task before Relay runs it. You can stop learning or a task anytime. Keep passwords, login codes and payment details out of Relay.'],
}

const manualDialog=get('manuals') as HTMLDialogElement
let manualPage:ManualPage|undefined,selectedManual:ManualItem|undefined
let loadingManuals=false,manualSequence=0,incompatible=false
const versionWarning=()=>dedicated
  ?t('扩展与本机助手版本不一致。请关闭独立窗口，再打开最新版 Relay。','The extension and local assistant have different versions. Close this separate window and reopen the latest Relay app.')
  :t('扩展与本机助手版本不一致。请在 Chrome 扩展管理页重新加载最新版 Relay 扩展。','The extension and local assistant have different versions. Reload the latest Relay extension in Chrome’s extensions manager.')

function manualButton(id:string){return get('manual-'+id) as HTMLButtonElement}
function manualStatus(message='',error=false){
  get('manual-status').textContent=message
  get('manual-status').dataset.error=String(error)
}
function validManual(item:ManualItem){
  if(!item||typeof item.title!=='string'||!item.title.trim()||typeof item.summary!=='string'||
     !Number.isSafeInteger(item.uses)||item.uses<0||!Number.isFinite(item.verified)||
     !['ready','check','paused'].includes(item.health)||typeof item.code!=='string'||!/^[a-f0-9]{8}$/.test(item.code)||
     typeof item.key!=='string'||!/^[a-f0-9]{64}$/.test(item.key)||typeof item.entry!=='string')return false
  const url=address(item.entry)
  if(!url||url.href!==item.entry)return false
  try{permitURL(url.href,url.origin);return true}catch{return false}
}
function manualRow(item:ManualItem){
  const li=document.createElement('li')
  const details=document.createElement('div')
  const title=item.title.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/gu,' ').trim()
  function line(value:string,heading=false,dir='auto'){
    const text=document.createElement(heading?'b':'p')
    if(!heading)text.className='manual-detail'
    text.dir=dir
    text.textContent=value
    details.append(text)
  }
  const health=item.health==='ready'?t('可用','Ready'):item.health==='check'?t('需要检查','Recheck needed'):t('已暂停','Paused')
  const identity=health+t(' · 手册编号 ',' · Manual ')+item.code.toUpperCase()
  line(title,true)
  line(identity)
  line(item.entry,false,'ltr')
  if(item.summary)line(item.summary)
  const when=new Date(item.verified).toLocaleString(en?'en':'zh-CN')
  line(t('上次核对 '+when+' · 已用 '+item.uses+' 次','Verified '+when+' · Uses '+item.uses))
  li.append(details)
  if(!selectedManual){
    const remove=document.createElement('button')
    remove.type='button'
    remove.className='manual-remove'
    remove.textContent=t('移除','Remove')
    remove.ariaLabel=t('移除「'+title+'」的本机手册，'+identity+'，'+item.entry,'Remove “'+title+'”, '+identity+' on '+item.entry)
    remove.addEventListener('click',event=>{
      if(!event.isTrusted||loadingManuals||selectedManual||!manualDialog.open||!manualPage?.items.includes(item))return
      selectedManual=item
      manualStatus()
      renderManuals()
      manualButton('cancel').focus()
    })
    li.append(remove)
  }
  return li
}
function renderManuals(){
  const confirming=!!selectedManual
  manualDialog.setAttribute('aria-describedby',confirming?'manual-items manual-note':'manual-note')
  if(confirming)manualButton('cancel').setAttribute('aria-describedby','manual-items')
  else manualButton('cancel').removeAttribute('aria-describedby')
  get('manual-title').textContent=confirming?t('移除这份手册？','Remove this manual?'):t('管理本机手册','Manage local manuals')
  get('manual-note').textContent=confirming?
    t('移除后无法撤销。这台电脑上的 Relay 都将失去这项操作，其他手册和网站权限会保留。',
      'This cannot be undone. Relay will forget this task across this device. Other manuals and site permissions will stay unchanged.'):
    t('只管理保存在这台电脑上的操作。无需打开网站或授予访问权限。','Manage saved tasks without opening a site or granting access.')
  const page=manualPage
  const rows=selectedManual?[selectedManual]:page?.items??[]
  get('manual-items').replaceChildren(...rows.map(manualRow))
  get('manual-actions').hidden=!confirming
  get('manual-pagination').hidden=confirming||!page||page.pages<2
  manualButton('dismiss').textContent=t('关闭','Close')
  manualButton('cancel').textContent=t('取消','Cancel')
  manualButton('confirm').textContent=t('确认移除','Confirm removal')
  manualButton('prev').textContent=t('上一页','Previous')
  manualButton('next').textContent=t('下一页','Next')
  if(page){
    get('manual-index').textContent=(page.page+1)+' / '+page.pages
    manualButton('prev').disabled=page.page===0
    manualButton('next').disabled=page.page+1>=page.pages
  }
  manualDialog.scrollTop=0
}
async function loadManuals(page:number,item?:ManualItem){
  if(loadingManuals||!manualDialog.open)return
  const seq=++manualSequence
  loadingManuals=true
  manualStatus(item?t('正在核对记录…','Checking the saved record…'):t('正在读取本机手册…','Loading local manuals…'))
  for(const b of manualDialog.querySelectorAll('button'))b.disabled=true
  try{
    const forget=item?{entry:item.entry,key:item.key}:undefined
    const result=await ext?.runtime.sendMessage({type:'welcome-directory',manuals:{page,...(forget?{forget}:{})}})
    if(seq!==manualSequence)return
    const data=result?.manuals
    incompatible=!!result?.incompatible
    if(!result?.ok||!data||!Number.isSafeInteger(data.page)||!Number.isSafeInteger(data.pages)||
       data.page<0||data.page>=data.pages||!Array.isArray(data.items)||!data.items.every(validManual)||
       (item&&typeof data.forgotten!=='boolean'))throw Error('directory')
    manualPage=data
    const empty=data.items.length?'':t('本机暂无手册。','No local manuals saved.')
    if(item&&!data.forgotten)manualStatus(t('记录已更新或移除。本次没有删除，请重新选择。','This record changed or was removed. Nothing deleted. Choose again.'),true)
    else manualStatus((item?t('已移除「'+item.title+'」。','Removed “'+item.title+'”. '):'')+empty)
  }catch{
    if(seq!==manualSequence)return
    manualPage=undefined
    manualStatus(incompatible?versionWarning():item?
      t('未能确认移除结果。请重新打开管理手册，核对本机记录。','Could not verify removal. Reopen local manuals to check the saved record.'):
      t('无法读取本机手册。请重新打开 Relay。','Could not read local manuals. Reopen Relay.'),true)
  }finally{
    if(seq===manualSequence){
      loadingManuals=false
      selectedManual=undefined
      for(const b of manualDialog.querySelectorAll('button'))b.disabled=false
      renderManuals()
      manualButton('dismiss').focus({preventScroll:true})
      if(item)void readDirectory()
    }
  }
}
function openManuals(){
  if(busy||manualDialog.open)return
  if(pending)input.value=''
  reset()
  selectedManual=undefined
  manualPage=undefined
  renderManuals()
  manualDialog.showModal()
  void loadManuals(0)
}
function cancelRemoval(){
  if(!selectedManual||loadingManuals)return
  const at=manualPage?.items.indexOf(selectedManual)??0
  selectedManual=undefined
  renderManuals()
  manualDialog.querySelectorAll<HTMLButtonElement>('.manual-remove')[at]?.focus()
}
get('manage-manuals').addEventListener('click',e=>{if(e.isTrusted)openManuals()})
manualButton('prev').addEventListener('click',()=>{if(manualPage&&!selectedManual)void loadManuals(manualPage.page-1)})
manualButton('next').addEventListener('click',()=>{if(manualPage&&!selectedManual)void loadManuals(manualPage.page+1)})
manualButton('dismiss').addEventListener('click',()=>{if(!loadingManuals)manualDialog.close()})
manualButton('cancel').addEventListener('click',cancelRemoval)
manualButton('confirm').addEventListener('click',e=>{
  if(e.isTrusted&&selectedManual&&manualPage)void loadManuals(manualPage.page,selectedManual)
})
manualDialog.addEventListener('cancel',e=>{
  if(selectedManual||loadingManuals)e.preventDefault()
  cancelRemoval()
})
manualDialog.addEventListener('close',()=>{
  selectedManual=undefined
  manualPage=undefined
  get('manual-items').replaceChildren()
  manualStatus()
  get('version-warning').hidden=!incompatible
  get('version-warning').textContent=incompatible?versionWarning():''
  if(!entries.length)input.focus()
})

const previewCount=3
let entries:DirectoryItem[]=[]
let expanded=false
let requestId=0
function validateItem(item:DirectoryItem):DirectoryItem|undefined {
  if(!item||typeof item.entry!=='string'||!/^https?:\/\//i.test(item.entry)||!Array.isArray(item.items))return
  const url=address(item.entry)
  if(!url||url.host!==item.host)return
  try{permitURL(url.href,url.origin)}catch{return}
  const items:string[]=[],shortcuts:(string|null)[]=[]
  for(const [i,raw] of item.items.entries()){
    if(typeof raw!=='string')continue
    const title=raw.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/gu,' ').trim()
    if(!title)continue
    const key=Array.isArray(item.shortcuts)&&item.shortcuts.length===item.items.length?item.shortcuts[i]:null
    items.push(title)
    shortcuts.push(typeof key==='string'&&/^[a-f0-9]{64}$/.test(key)?key:null)
  }
  const serviceCount=!items.length&&[1,2,3].includes(item.serviceCount??0)?item.serviceCount:undefined
  if(!items.length&&!serviceCount)return
  const count=(n:number)=>Number.isSafeInteger(n)&&n>0?n:0
  return {entry:url.href,host:url.host,items,serviceCount,...(item.shortcuts!==undefined?{shortcuts}:{}),
    ready:count(item.ready),uses:count(item.uses),updated:count(item.updated)}
}

async function readDirectory(){
  document.body.dataset.directoryReady='false'
  if(!ext?.runtime?.sendMessage){
    document.body.dataset.directoryReady='true'
    return
  }
  const id=++requestId
  let records:DirectoryItem[]=[]
  try{
    const response=await ext.runtime.sendMessage({type:'welcome-directory'})
    if(id===requestId)incompatible=!!response?.incompatible
    if(response?.ok&&Array.isArray(response.entries)){
      records=response.entries.slice(0,90).map(validateItem).filter((row):row is DirectoryItem=>!!row)
    }
  }catch{ /* The address field works independently of the local directory. */ }
  if(id!==requestId)return
  entries=records
  expanded=false
  paint()
  document.body.dataset.directoryReady='true'
}
function siteButton(row:DirectoryItem,index:number){
  const target=new URL(row.entry)
  const li=document.createElement('li')
  const button=document.createElement('button')
  button.type='button'
  button.className='saved-site'
  button.dataset.entry=target.href
  button.dataset.host=target.host
  button.disabled=busy
  const number=document.createElement('span')
  number.className='number'
  number.textContent=String(index+1).padStart(2,'0')
  const name=document.createElement('span')
  name.className='saved-name'
  const title=document.createElement('b')
  title.dir='auto'
  const picks=document.createElement('div')
  picks.className='saved-actions'
  for(const [i,task] of row.items.entries()){
    const key=row.shortcuts?.[i]
    if(!key)continue
    const choice=document.createElement('button')
    choice.type='button'
    choice.className='saved-task'
    choice.disabled=busy
    choice.dir='auto'
    choice.textContent=task
    choice.title=choice.ariaLabel=t('在 '+target.host+' 核对「'+task+'」的条件','Review “'+task+'” on '+target.host)
    choice.addEventListener('click',event=>{
      if(!event.isTrusted||busy)return
      reset()
      void start({url:target,previewKey:key,title:task})
    })
    picks.append(choice)
  }
  const location=document.createElement('span')
  location.dir='ltr'
  const path=viewPath(target.href)
  const caption=row.host+(path==='/'?'':path)
  if(picks.childElementCount){
    title.dir='ltr'
    title.textContent=row.host
    const description=document.createElement('span')
    description.className='sr-only'
    description.textContent=t('，打开整站。已学操作包含 ','. Open site. Saved tasks include ')+row.items.join(' · ')
    title.appendChild(description)
    location.textContent=path==='/'?'':path
  }else{
    title.textContent=row.serviceCount?row.host:row.items.join(' · ')
    location.textContent=caption
  }
  name.append(title)
  if(location.textContent)name.appendChild(location)
  button.title=t('打开网站 ','Open site ')+caption
  const availability=document.createElement('span')
  availability.className='saved-state'+(row.ready||row.serviceCount?'':' recheck')
  availability.textContent=row.serviceCount?t(row.serviceCount+' 个服务建议',row.serviceCount===1?'1 suggestion':row.serviceCount+' suggestions'):row.ready?t(row.ready+' 项可用',row.ready+' ready'):t('需要复验','Recheck needed')
  if(row.uses)availability.textContent+=t(' · 已用 '+row.uses+' 次',' · Used '+row.uses+(row.uses===1?' time':' times'))
  const arrow=document.querySelector('#go svg')!.cloneNode(true)
  button.append(number,name,availability,arrow)
  button.addEventListener('click',event=>{
    if(!event.isTrusted||busy)return
    reset()
    input.value=row.entry
    void start()
  })
  li.appendChild(button)
  if(picks.childElementCount)li.appendChild(picks)
  return li
}

function showDirectory(){
  const visible=entries.length>0
  get('directory').hidden=!visible
  document.body.classList.toggle('has-directory',visible)
  const list=get('saved-sites')
  if(!visible){
    list.replaceChildren()
    input.setAttribute('aria-describedby','intro status')
    return
  }
  const hasTasks=entries.some(row=>row.items.length)
  const hasReady=entries.some(row=>row.ready)
  get('heading').textContent=t('今天想办什么？','What would you like to do?')
  get('intro').textContent=t('新网站先开启「允许 Codex 理解页面」，再点「开始学习」。回到原站，可打开「本站记忆」或点「我卡住了」接着办。',
    'New site? Enable “Use Codex for this site”, then select “Start learning”. On site, try “Site memory” or “I’m stuck”.')
  get('url-label').textContent=hasTasks?t('网站地址或已学操作','Website address or saved task'):t('网站地址或网站序号','Website address or site number')
  input.placeholder=t('输入网址或“打开第 1 个网站”','URL or “open site 1”')
  input.setAttribute('aria-describedby','intro status directory-note')
  get('manage-manuals').textContent=t('管理手册','Manage manuals')
  get('saved-title').textContent=hasTasks?t('本机已学操作','Saved on this device'):t('本机服务建议','Suggestions on this device')
  get('directory-note').textContent=hasReady?
    t('点可用的操作或输入操作全名，换个条件再办。核对条件并确认后，Relay 才会代办。',
      'Select a ready task or enter its full name to change the inputs. Relay waits for your confirmation before each run.'):
    hasTasks?t('先打开原站复验操作。验证通过后，你可以换个条件，确认后再代办。',
      'Open the site to recheck a task. Once verified, you can change the inputs and confirm a run.'):
    t('点网站查看服务建议。还没有可代办的操作，可以回到原站继续学习。',
      'Open a site to see suggestions or continue learning. No tasks are ready to run yet.')
  const more=get('show-all')
  more.hidden=entries.length<=previewCount
  more.setAttribute('aria-expanded',String(expanded))
  more.textContent=expanded?t('收起','Show less'):t('查看全部 '+entries.length+' 个入口','Show all '+entries.length)
  list.classList.toggle('expanded',expanded)
  const rows=expanded?entries:entries.slice(0,previewCount)
  list.replaceChildren(...rows.map(siteButton))
}
function normalized(s:string){return s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()}
function ordinal(text:string){
  if(/^\d+$/u.test(text))return Number(text)
  const digit=(v:string)=>'零一二三四五六七八九'.indexOf(v.replace('两','二'))
  if(!text.includes('十'))return digit(text)
  const [tens,ones]=text.split('十')
  return 10*(tens?digit(tens):1)+(ones?digit(ones):0)
}
// A directory match opens only a known public entry. The model never interprets these commands.
function savedAddress(value:string):Destination|null|undefined{
  const raw=normalized(value).replace(/[.!。！]+$/u,'')
  const zh=raw.replace(/\s+/gu,'').match(/^(?:请)?(?:帮我)?打开(?:已学的?)?(?:网站)?第(\d+|[一二两三四五六七八九]?十[一二三四五六七八九]?|[一二两三四五六七八九])个(?:已学的?)?(?:网站)?$/u)
  const english=raw.match(/^(?:please )?open (?:saved )?(?:website|site) #?\s*(\d+)$/u)
  const number=zh?.[1]??english?.[1]
  if(number){
    const item=entries[ordinal(number)-1]
    if(item)return {url:new URL(item.entry)}
    status(t('没有找到这个序号，请按本机列表中的序号打开。','Check the site number in the list on this device.'),true)
    return null
  }
  const match=raw.match(/^(?:(?:请)?(?:帮我)?打开\s*|(?:please )?open )(.+)$/u)
  if(!entries.length)return
  const name=(match?.[1]??raw).replace(/^\+\s*/u,'').replace(/^[“「"]|[”」"]$/gu,'')
  if(/^[a-z][a-z\d+.-]*:|^\/\//iu.test(name))return
  // Some titles start with an imperative verb. A complete name and an
  // "open" command must not silently resolve to two different tasks.
  const names=new Set([raw,name])
  const found=entries.flatMap(row=>row.items.flatMap((title,index)=>
    names.has(normalized(title).replace(/[.!。！]+$/u,''))?[{row,title,index}]:[]))
  if(found.length===1){
    const {row,index,title}=found[0]
    if(!row.shortcuts)return {url:new URL(row.entry)}
    const previewKey=row.shortcuts[index]
    if(previewKey)return {url:new URL(row.entry),previewKey,title}
  }
  if(found.length){
    expanded=entries.length>previewCount
    showDirectory()
    const numbers=[...new Set(found.map(item=>entries.indexOf(item.row)+1))].slice(0,6)
    status(t('有同名操作或记录已更新。请在列表中选择网站和操作。相关序号为 '+numbers.join('、')+'。',
      'Several tasks match or a shortcut changed. Open site '+numbers.join(' or ')+' and choose the task there.'),true)
    input.select()
    return null
  }
  if(!match)return
  status(t('没有找到这个操作。请使用已学操作的完整名称或网站序号。','No saved task matches that name. Use the full task name or a site number.'),true)
  input.select()
  return null
}

function status(message='',error=false){
  get('status').textContent=message
  get('status').dataset.error=String(error)
}
function addressError(message:string){
  input.setAttribute('aria-invalid','true')
  status(message,true)
  input.focus()
  input.select()
}
function label() {
  get('action').textContent=busy?t('正在打开','Opening'):permission?t('允许访问并打开','Allow and open'):t('打开网站','Open website')
  input.readOnly=busy
  submit.disabled=busy
  for(const button of document.querySelectorAll<HTMLButtonElement>('.saved-site,.saved-task,#manage-manuals'))button.disabled=busy
}
function paint(){
  document.documentElement.lang=en?'en':'zh-CN'
  get('version-warning').hidden=!incompatible
  get('version-warning').textContent=incompatible?versionWarning():''
  document.title=t('Relay · 网页助手','Relay · Browser assistant')
  for(const [id,value] of Object.entries(copy))get(id).textContent=t(...value)
  get('analytics').hidden=dedicated
  get('analytics').textContent=t('企业分析','Analytics')
  get('language').textContent=t('English','中文')
  const large=document.documentElement.classList.contains('large')
  get('size').setAttribute('aria-pressed',String(large))
  get('size').setAttribute('aria-label',large?t('恢复默认字号','Default text size'):t('大字显示','Large text'))
  input.placeholder=t('粘贴 SaaS 首页网址或输入域名','Public SaaS URL or domain')
  get('alt').textContent=/Mac/i.test(navigator.platform)?'⌥':'Alt'
  get('mode-text').textContent=dedicated?t('独立学习窗口','Separate learning window'):t('浏览器扩展','Browser extension')
  get('context').textContent=t('仅限公开网页 · 企业求助记录需单独开启','Public pages only · Help history is opt-in')
  get('access').textContent=dedicated
    ?t('独立窗口不读取日常浏览器配置。窗口内扩展可访问普通 HTTP 与 HTTPS 网页。打开网站后，你可以决定是否开始学习。',
      'This separate profile does not access your daily browser profile. The extension can access HTTP and HTTPS pages in this window. You choose when to start learning.')
    :t('从这里打开新网站时，你可以选择是否允许访问这个网站。也可以先自行浏览，再在原网页点工具栏图标。',
      'Choose whether to grant access when opening a new site. Or browse normally and click the toolbar icon on the original page.')
  showDirectory()
  label()
}
function reset(){
  window.clearTimeout(waiting)
  busy=false
  permission=''
  pending=undefined
  input.removeAttribute('aria-invalid')
  status()
  label()
}
function showAnalytics() {
  if(!dedicated)window.open('enterprise.html','_blank','noopener')
}
get('analytics').addEventListener('click',showAnalytics)
function uiCommand(text:string) {
  if(!dedicated&&/^(?:请)?(?:打开|进入|查看)?(?:企业分析|企业视角|企业后台|(?:open )?analytics)$/iu.test(text)){
    showAnalytics()
    return true
  }
  if(/^(?:管理(?:本机)?手册|(?:manage|show) (?:local )?manuals|manage saved tasks)$/iu.test(text)){
    input.value=''
    openManuals()
    return true
  }
  const action=displayIntent(text)
  if(action?.action==='language') en=action.language==='en'
  else if(action?.action==='large') document.documentElement.classList.toggle('large',action.enabled)
  else if(entries.length&&/^(?:展开|查看|显示|打开)(?:全部|所有)?(?:已学网站|本机已学操作|已学操作|本机列表|\s*\d*\s*个?入口)$|^查看全部$|^show (?:all(?: \d+)?|saved sites|saved tasks)$/iu.test(text)){
    expanded=entries.length>previewCount
    showDirectory()
    get('directory').scrollIntoView({block:'nearest'})
    input.value=''
    return true
  }
  else if(entries.length&&/^(?:收起|折叠)(?:全部|所有)?(?:已学网站|本机已学操作|已学操作|本机列表)?$|^show less$/iu.test(text)){
    expanded=false
    showDirectory()
    input.value=''
    return true
  }
  else if(/^(展开|显示|打开)?(访问权限与隐私|隐私说明)$|^(?:show |open )?privacy$/iu.test(text)) privacy.open=true
  else if(/^(收起|关闭)(访问权限与隐私|隐私说明)$|^close privacy$/iu.test(text)) privacy.open=false
  else return false
  if(action?.action==='language'||action?.action==='large')rememberDisplay()
  paint()
  input.value=''
  if(privacy.open)privacy.scrollIntoView({block:'nearest'})
  return true
}
function address(value:string){
  const text=value.replace(/^(?:(?:请)?(?:帮我)?(?:打开网站|打开|访问)\s*|open\s+)/iu,'')
  if(!text||/[\s\\\x00-\x1f\x7f]/u.test(text)||text.startsWith('//'))return
  const explicit=/^https?:\/\//i.test(text)
  if(!explicit&&/^[a-z][a-z\d+.-]*:/i.test(text)&&!/^[a-z\d.-]+:\d+(?:[/?#]|$)/i.test(text))return
  try{
    const url=new URL(explicit?text:'https://'+text)
    if(!explicit&&!url.hostname.includes('.')&&url.hostname!=='localhost'&&!url.hostname.startsWith('['))return
    if(url.username||url.password||!url.hostname)return
    return url
  }catch{return}
}
async function start(choice?:Destination){
  if(busy)return
  const raw=input.value.trim()
  if(!choice&&uiCommand(raw))return
  const direct=address(raw)
  const target=choice??(pending?.url.href===raw?pending:undefined)??(direct?{url:direct}:savedAddress(raw))
  if(target===null)return
  if(!target){
    addressError(raw?
      t('请填写网站域名或 HTTP、HTTPS 网址，不要包含账号或密码。','Enter a domain or an HTTP or HTTPS address without a username or password.'):
      t('请粘贴网站的公开首页网址，或输入域名。','Paste a public homepage URL or enter a domain.'))
    return
  }
  const {url,previewKey,title}=target
  const route=resolveSite(url.href)
  const site=route.kind==='site'?route.site:undefined
  try{permitURL(url.href,url.origin)}catch{
    addressError(t('这个地址可能涉及私人信息、账号操作或文件下载。请改用公开首页。','This link may contain private information, an account action or a download. Use the public homepage instead.'))
    return
  }
  if(!ext?.runtime?.sendMessage){
    status(t('请从 Relay 扩展打开欢迎页。','Open this welcome page from the Relay extension.'),true)
    return
  }
  input.value=url.href
  pending=target
  busy=true;label()
  try{
    if(permission===url.origin){
      const allowed=await ext.permissions.request({origins:site?.origins??[pattern(url.origin)]})
      if(!allowed){
        status(t('未获得访问权限。可点「允许访问并打开」重试，或自行打开网站后点工具栏的 Relay 图标。','Permission declined. Select “Allow and open” to retry or open the site yourself and click Relay in the toolbar.'),true)
        busy=false;label();return
      }
    }
    await storing
    const answer=await ext.runtime.sendMessage({type:'welcome-open',url:url.href,...(previewKey?{previewKey}:{})})
    if(!answer?.ok){
      permission=answer?.permission?url.origin:''
      busy=false;label()
      status(permission&&site?
        t('允许 Relay 访问'+site.label+'的 '+site.origins.length+' 个业务域名，才能跨页面办理。','Allow access to all '+site.origins.length+' service domains to continue across pages.'):permission?
        t('请允许 Relay 访问 '+url.host+(title?'，以便核对「'+title+'」的条件。':'，以便在网页上显示助手。'),
          'Allow access to '+url.host+(title?' to review “'+title+'”.':' to show the assistant on this page.')):
        (!en&&answer?.error?answer.error:t('暂时无法打开这个网页。你可以在浏览器中手动打开后唤起助手。','Unable to open this page. Try the toolbar from the site instead.')),true)
      submit.focus({preventScroll:true})
      get('launch').scrollIntoView({block:'nearest'})
      return
    }
    status(t('正在打开 '+url.host+'…','Opening '+url.host+'…'))
    waiting=window.setTimeout(()=>{
      reset()
      status(t('如果网页未打开，请再试一次。','If the page did not open, please try again.'),true)
    },12000)
  }catch{
    busy=false;label()
    status(t('扩展连接中断。请重新打开 Relay 后再试。','The extension is unavailable. Reopen Relay and try again.'),true)
  }
}

get('launch').addEventListener('submit',event=>{
  event.preventDefault()
  if(event.isTrusted)void start()
})
get('show-all').addEventListener('click',()=>{
  expanded=!expanded
  showDirectory()
})
get('language').addEventListener('click',()=>{en=!en;rememberDisplay();paint()})
get('size').addEventListener('click',()=>{document.documentElement.classList.toggle('large');rememberDisplay();paint()})
input.addEventListener('input',()=>{if(!busy)reset()})
window.addEventListener('pageshow',event=>{
  if(!event.persisted)return
  manualSequence++
  loadingManuals=false
  if(manualDialog.open)manualDialog.close()
  input.value=''
  reset()
  entries=[]
  paint()
  void readDirectory()
})
paint()
input.focus()
void restoreDisplay()
void readDirectory()
