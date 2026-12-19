import puppeteer from 'puppeteer-core'
import {createHash} from 'node:crypto'
import {resolve,join} from 'node:path'
import {mkdir} from 'node:fs/promises'
import {linkWorker} from './pipe.mjs'
import {hostPlatform} from './platform.mjs'
import {base,register,out,stage,currentWorker} from './native.mjs'
import {fileURLToPath} from 'node:url'

export async function startWorkspace({home=base,dist=out,visible=true,trace=false,open,kind='chrome',regular=false}={}){
 const info=hostPlatform(kind)
 const profile=join(home,'browser-'+kind),data=join(home,'local')
 await mkdir(profile,{recursive:true,mode:0o700})
 dist=await stage(home,dist)
 const browser=await puppeteer.launch({executablePath:info.executable,headless:!visible,pipe:true,
    enableExtensions:true,waitForInitialPage:kind!=='ego',handleSIGTERM:!process.env.RELAY_NATIVE_WINDOW,userDataDir:profile,defaultViewport:null,timeout:25000,
    args:[...(kind==='ego'?['--ego-server-name=relay-'+createHash('sha256').update(profile).digest('hex').slice(0,12)]:[]),'--no-first-run','--no-default-browser-check','--window-size=1410,930'],
    ignoreDefaultArgs:['--disable-popup-blocking','--disable-client-side-phishing-detection']})
 try{
  const dir=join(dist,regular?'extension':'workspace')
  const ext=await browser.installExtension(dir)
  const {target:worker,revision:workerRevision}=await currentWorker(browser,dir,ext.id)
  // Only the process that acquired the profile may change its companion.
  const install=await register({chromeDir:profile,data,diagnostics:trace,dir:dist,profile:kind})
  if(ext.id!==install.id)throw Error('扩展版本不匹配。')
  if(kind==='ego')await linkWorker(browser,worker,{...install,workerRevision})
  const page=(await browser.pages())[0]??await browser.newPage()
  if(open){
   const url=new URL(open)
   if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('请输入正常的网页地址。')
   await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:35000})
   await page.bringToFront()
   await ext.triggerAction(page)
  }
  return {browser,page,ext,worker,workerRevision,profile,data}
 }catch(e){await browser.close();throw e}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 process.umask(0o077)
 const native=process.env.RELAY_NATIVE_WINDOW==='1'
 let workspace
 let closing=false
 if(native)process.once('SIGTERM',()=>{
   closing=true
   void workspace?.close().catch(()=>{})
 })
 const link=process.argv.slice(2).find(t=>!t.startsWith('--'))
 try{
   const {browser,page,ext}=await startWorkspace({open:link,kind:process.argv.includes('--ego')?'ego':'chrome'})
   workspace=browser
   if(closing){await browser.close();process.exit(0)}
   if(!link){
    const url='chrome-extension://'+ext.id+'/welcome.html'
    await page.goto(url)
    await page.bringToFront()
   }
   // On macOS closing the last window can leave a background browser with no UI.
   // Shut down only this explicitly owned profile once its last page is gone.
   let lastPageTimer
   const closeIfEmpty=target=>{
    if(target.type()!=='page')return
    clearTimeout(lastPageTimer)
    lastPageTimer=setTimeout(async()=>{
     try{
      if(browser.connected&&!(await browser.pages()).length)await browser.close()
     }catch{}
    },900)
    lastPageTimer.unref()
   }
   browser.on('targetdestroyed',closeIfEmpty)
   const pid=browser.process()?.pid
   if(native&&pid)console.log('RELAY_BROWSER_PID='+pid)
   else console.log('Relay 已打开独立浏览器窗口。访问想使用的网站，按 ⌥ Shift R。退出此窗口即可结束。')
   if(browser.connected)await new Promise(done=>browser.once('disconnected',done))
   clearTimeout(lastPageTimer)
   // Let native children settle without waiting on stale connection timers.
   const release=setTimeout(()=>process.exit(0),3100)
   release.unref()
 }catch(e){
  await workspace?.close().catch(()=>{})
  if(closing)process.exit(0)
  console.error(/profile|already running|singleton/i.test(e.message)?'独立窗口已打开。请切换到已打开的 Relay 独立窗口。':
    /^请先安装 |^当前扩展尚未就绪|^文件与已构建版本不一致/.test(e.message)?e.message:
    '窗口启动失败。请检查网址和浏览器是否可用，或退出 Relay 的独立窗口后重试。')
  process.exitCode=1
 }
}
