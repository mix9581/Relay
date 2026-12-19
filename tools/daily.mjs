import {join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {readFile,unlink} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {base,register,nativeName,out,stage,verifyBuild} from './native.mjs'
import {hostPlatform} from './platform.mjs'

const standard=join(homedir(),'Library','Application Support','Google','Chrome')
/** Optional user-invoked setup. Never edit Chrome preferences or install an extension by force. */
export async function setupDaily({home=base,chromeDir=standard,dist=out,remove=false}={}){
 const data=join(home,'local')
 if(remove){
  const manifest=join(chromeDir,'NativeMessagingHosts',nativeName+'.json')
  const installed=await readFile(manifest,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e})
  if(!installed)return {removed:false}
  const entry=JSON.parse(installed)
  const id=await verifyBuild(dist)
  if(entry.name!==nativeName||entry.path!==join(data,'connect-daily')||
     !Array.isArray(entry.allowed_origins)||entry.allowed_origins.length!==1||
     entry.allowed_origins[0]!=='chrome-extension://'+id+'/')throw Error('已保留其他安装的连接。')
  await unlink(manifest)
  return {removed:true}
 }
 const dir=await stage(home,dist)
 const install=await register({data,chromeDir,dir,profile:'daily'})
 return {...install,dir:join(dist,'extension')}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 process.umask(0o077)
 const remove=process.argv.includes('--remove')
 try{
  if(!remove)hostPlatform('chrome')
  const install=await setupDaily({remove})
  if(remove){
   console.log('日常 Chrome 已停止接受新连接。已打开的任务可能仍在运行，请先停止。浏览器插件、已学操作和本机记录均保留。')
  }else{
   console.log('已注册日常 Chrome 的 Relay 本机连接。下一步请由你在浏览器中完成。')
   console.log('1. 在 Chrome 地址栏打开 chrome://extensions，打开右上角的「开发者模式」。')
   console.log('2. 首次使用请选择「加载已解压的扩展程序」，打开 Finder 已选中的 extension 文件夹。')
   console.log('已有扩展时，将新版文件放回之前加载的文件夹，再点扩展卡片的「重新加载」。')
   console.log('3. 切到普通公开网站，点扩展图标或按 ⌥ Shift R。第一次学习请按提示只允许当前网站。')
   console.log('\n扩展文件夹\n'+install.dir)
   execFileSync('/usr/bin/open',['-R',install.dir])
  }
 }catch{
  console.error('未能完成设置。请检查 Chrome 和本机连接，先运行 npm ci 和 npm run build。')
  process.exitCode=1
 }
}
