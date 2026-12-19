import {outputNames} from './native.mjs'
import { build } from 'esbuild'
import {readdir, readFile, mkdir, writeFile, copyFile, cp, access, chmod} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../',import.meta.url))
process.chdir(root)
const out='out'
const only=process.argv[2]
const targets=['extension','host']
const {version}=JSON.parse(await readFile('package.json','utf8'))
if(only&&!targets.includes(only))throw Error('Use extension or host')
await mkdir(out,{recursive:true})
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const settings={bundle:true,logLevel:'warning',charset:'utf8',legalComments:'eof',sourcemap:false,minify:false}
if(!only||only==='extension'){
 const dir=join(out,'extension')
 await mkdir(dir,{recursive:true})
 const content=await readFile('extension/manifest.json','utf8')
 const manifest=JSON.parse(content)
 assert.equal(manifest.manifest_version,3)
 assert.equal(manifest.version,version,'Package and extension versions must match')
 const id=hash(Buffer.from(manifest.key,'base64')).slice(0,32).replace(/[a-f0-9]/g,c=>String.fromCharCode(97+parseInt(c,16)))
 const entries=['content','background','permission']
 await build({...settings,entryPoints:entries.map(name=>'extension/'+name+'.ts'),jsx:'automatic',platform:'browser',format:'iife',target:'chrome121',outdir:dir,define:{'process.env.NODE_ENV':'"production"'}})
 for(const file of await readdir('extension',{withFileTypes:true})){
   if(file.name!=='practice.html'&&file.isFile()&&/\.(?:json|html|css|png|svg|ico)$/.test(file.name))await copyFile('extension/'+file.name,join(dir,file.name))
   if(file.isDirectory()&&['assets','icons'].includes(file.name))await cp('extension/'+file.name,join(dir,file.name),{recursive:true})
 }
 for(const name of [...entries.map(n=>n+'.js'),'permission.html','manifest.json'])await access(join(dir,name))
 const welcome=await access('ui/welcome.ts').then(()=>true,()=>false)
 if(welcome){
   await build({...settings,entryPoints:['ui/welcome.ts'],platform:'browser',format:'iife',target:'chrome121',outfile:join(dir,'welcome.js')})
   for(const asset of ['welcome.html','welcome.css'])await copyFile('ui/'+asset,join(dir,asset))
 }
 await build({...settings,entryPoints:['enterprise/index.tsx'],jsx:'automatic',platform:'browser',format:'iife',target:'chrome121',outfile:join(dir,'enterprise.js'),define:{'process.env.NODE_ENV':'"production"'}})
 await copyFile('enterprise/index.html',join(dir,'enterprise.html'))
 await copyFile('enterprise/style.css',join(dir,'enterprise.css'))
 // A persistent browser can keep executing the old registered script
 // even when both the extension directory and the manifest have changed.
 const path=join(dir,'background.js')
 const worker=await readFile(path,'utf8')
 const revision=hash(worker)
 manifest.background.service_worker='background.js?rev='+revision
 await writeFile(path,worker+'\nObject.defineProperty(globalThis,"relayWorkerRevision",{value:"'+revision+'"});\n')
 await writeFile(join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n')
 const isolated=join(out,'workspace')
 await cp(dir,isolated,{recursive:true})
 await copyFile('extension/practice.html',join(isolated,'practice.html'))
 await build({...settings,entryPoints:['extension/practice.ts'],platform:'browser',format:'iife',target:'chrome121',outfile:join(isolated,'practice.js')})
 const workspace={...manifest,name:'Relay · 独立学习窗口',host_permissions:manifest.optional_host_permissions}
 delete workspace.optional_host_permissions
 await writeFile(join(isolated,'manifest.json'),JSON.stringify(workspace,null,2)+'\n')
 await writeFile(join(out,'id.txt'),id+'\n')
 console.log('Relay extension · '+id)
}
if(!only||only==='host'){
 await build({...settings,entryPoints:['host/main.ts'],platform:'node',target:'node22',format:'esm',outfile:join(out,'host.mjs'),banner:{js:"import {createRequire as __relayRequire} from 'node:module';const require=__relayRequire(import.meta.url);"}})
 await chmod(join(out,'host.mjs'),0o644)
 console.log('Relay native host · Node '+process.versions.node)
}
if(!only){
 const files=outputNames.map(name=>join(out,name))
 const sums=Object.fromEntries(await Promise.all(files.map(async p=>[p.slice(4),hash(await readFile(p))])))
 // Keep a daily browser's unpacked extension paired with its exact native
 // process even if the companion is upgraded before Chrome is reloaded.
 const label=version+'+'+hash(JSON.stringify(sums)).slice(0,32)
 for(const file of ['workspace/manifest.json','extension/manifest.json']){
  const target=join(out,file)
  const manifest=JSON.parse(await readFile(target,'utf8'))
  const data=JSON.stringify({...manifest,version_name:label},null,2)+'\n'
  await writeFile(target,data)
  sums[file]=hash(data)
 }
 await writeFile(join(out,'summary.json'),JSON.stringify({version,files:sums},null,2)+'\n')
 console.log('Chrome → chrome://extensions → 加载已解压的扩展程序 → '+join(root,out,'extension'))
 console.log('可选的 macOS 本机连接可通过 npm run connect 启用。')
}
