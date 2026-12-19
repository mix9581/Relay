import {readFile, mkdir, writeFile, rename, chmod, mkdtemp, copyFile, realpath} from 'node:fs/promises'
import {realpathSync,lstatSync,readdirSync} from 'node:fs'
import {dirname, join, isAbsolute} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {homedir} from 'node:os'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
export const root=fileURLToPath(new URL('../',import.meta.url))
/** A presenter can use an empty, private library without changing the
 * OS account, login, normal browser data or their everyday Relay library. */
export function personalDirectory(dir){
 if(!dir)return join(homedir(),'Library','Application Support','Relay','Personal')
 const problem='体验目录不可用。请选择当前用户独有的空文件夹或已有的 Relay 个人目录。'
 assert.ok(isAbsolute(dir)&&dir!==homedir()&&!/[\u0000-\u001f\u007f]/u.test(dir)&&realpathSync(dir)===dir,problem)
 const owned=path=>{
  const info=lstatSync(path)
  assert.ok(info.isDirectory()&&info.uid===process.getuid()&&!(info.mode&0o077),problem)
 }
 owned(dir)
 for(const name of readdirSync(dir)){
  assert.ok(['builds','local','browser-chrome','browser-ego'].includes(name),problem)
  owned(join(dir,name))
 }
 return dir
}
export const base=personalDirectory(process.env.RELAY_PERSONAL_DIR)
export const nativeName='dev.relay.desktop'
export const out=join(root,'out')
const browserFiles=['background.js','content.js','manifest.json','permission.html','permission.js','welcome.js','welcome.html','welcome.css','enterprise.html','enterprise.js','enterprise.css']
export const outputNames=['host.mjs','id.txt','workspace/practice.js','workspace/practice.html',...['extension','workspace'].flatMap(d=>browserFiles.map(f=>d+'/'+f))].sort()
export async function verifyBuild(dir=out){
 const meta=JSON.parse(await readFile(join(dir,'summary.json'),'utf8'))
 assert.deepEqual(Object.keys(meta.files).sort(),outputNames,'启动文件列表已变化，请重新构建。')
 for(const [f,digest] of Object.entries(meta.files)){
   assert.ok(!isAbsolute(f)&&!f.split('/').includes('..'))
   assert.equal(createHash('sha256').update(await readFile(join(dir,f))).digest('hex'),digest,'文件与已构建版本不一致，请重新构建 '+f)
 }
 const id=(await readFile(join(dir,'id.txt'),'utf8')).trim()
 assert.match(id,/^[a-p]{32}$/)
 return id
}
/** Verify the running worker as well as its on-disk sources. Only this
 * extension's own worker may participate in the local connection. */
export async function currentWorker(browser,dir,id){
 assert.match(id,/^[a-p]{32}$/)
 const manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'))
 const name=manifest.background.service_worker
 const revision=/^background\.js\?rev=([a-f0-9]{64})$/.exec(name)?.[1]
 const script=await readFile(join(dir,'background.js'),'utf8')
 const tail='\nObject.defineProperty(globalThis,"relayWorkerRevision",{value:"'+revision+'"});\n'
 if(!revision||!script.endsWith(tail)||createHash('sha256').update(script.slice(0,-tail.length)).digest('hex')!==revision)
   throw Error('扩展后台与安装清单不一致，请重新启动最新版。')
 const url='chrome-extension://'+id+'/'+name
 const target=await browser.waitForTarget(t=>t.type()==='service_worker'&&t.url()===url,{timeout:11000})
 const worker=await target.worker()
 if(!worker||!await worker.evaluate((id,revision)=>chrome.runtime.id===id&&globalThis.relayWorkerRevision===revision,id,revision))
   throw Error('浏览器仍在使用其他版本的扩展。请关闭 Relay 的独立窗口再启动。')
 return {target,revision}
}
async function atomic(path,text,mode){
 const tmp=path+'.'+randomUUID()+'.tmp'
 await writeFile(tmp,text,{mode,flag:'wx'})
 await chmod(tmp,mode)
 await rename(tmp,path)
}
/** Chrome's native host cannot always read a development checkout under Documents. */
export async function stage(home,dir=out){
 await verifyBuild(dir)
 const meta=await readFile(join(dir,'summary.json'))
 const release=createHash('sha256').update(meta).digest('hex').slice(0,24)
 const root=join(home,'builds')
 const target=join(root,release)
 await mkdir(root,{recursive:true,mode:0o700})
 const same=async()=>{if(!(await readFile(join(target,'summary.json'))).equals(meta))throw Error('启动文件已变化。');await verifyBuild(target);return target}
 try{return await same()}catch(e){if(e.code!=='ENOENT')throw e}
 const tmp=await mkdtemp(join(root,'.preparing-'))
 for(const f of Object.keys(JSON.parse(meta).files)){
  const p=join(tmp,f)
  await mkdir(dirname(p),{recursive:true,mode:0o700})
  await copyFile(join(dir,f),p)
 }
 await writeFile(join(tmp,'summary.json'),meta,{mode:0o600})
 await verifyBuild(tmp)
 try{await rename(tmp,target)}catch(e){if(!['ENOTEMPTY','EEXIST'].includes(e.code))throw e}
 return same()
}
const quote=s=>"'"+s.replaceAll("'","'\"'\"'")+"'"
// Reuse the user's installed Node runtime for every native connection.
async function companionRuntime(){
 const current=await realpath(process.execPath)
 for(const bin of ['/opt/homebrew/bin/node','/usr/local/bin/node']){
  if(await realpath(bin).catch(()=>undefined)===current)return bin
 }
 return current
}
/** Installs the companion only for one Chrome data root. No global policy or browser preferences. */
export async function register({data,chromeDir,dir=out,diagnostics=false,profile='chrome'}){
 assert.ok(isAbsolute(data)&&isAbsolute(chromeDir)&&isAbsolute(dir))
 const id=await verifyBuild(dir)
 assert.match(profile,/^(?:chrome|ego|daily)$/)
 const version=JSON.parse(await readFile(join(dir,'extension','manifest.json'),'utf8')).version_name
 assert.match(version,/^\d+\.\d+\.\d+\+[a-f0-9]{32}$/,'本机连接的版本标记无效。')
 const host=join(data,'connect-'+profile)
 const manifest=join(chromeDir,'NativeMessagingHosts',nativeName+'.json')
 await mkdir(data,{recursive:true,mode:0o700})
 await mkdir(dirname(manifest),{recursive:true,mode:0o700})
 const old=await readFile(manifest,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return null})
 if(old&&JSON.parse(old).path!==host)throw Error('存在另一份 Relay 本机连接配置，已保留原设置。')
 const runtime=await companionRuntime()
 const stub=['#!/bin/sh','umask 077','unset NODE_OPTIONS NODE_PATH', 'export RELAY_PROFILE='+quote(profile),'export RELAY_HOME='+quote(data),'export RELAY_EXTENSION='+quote(id),'export RELAY_UI_BUILD='+quote(version),
  'export PATH='+quote(dirname(runtime)+':/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin'),
  'unset RELAY_SANDBOX RELAY_DEVELOPMENT',
  diagnostics?'export RELAY_DIAGNOSTICS=1':'unset RELAY_DIAGNOSTICS',
  'exec '+quote(runtime)+' '+quote(join(dir,'host.mjs'))+' "$@"',''].join('\n')
 await atomic(host,stub,0o700)
 await atomic(manifest,JSON.stringify({name:nativeName,description:'Relay browser assistant',path:host,type:'stdio',allowed_origins:['chrome-extension://'+id+'/']},null,2)+'\n',0o600)
 return {id,host,manifest}
}
