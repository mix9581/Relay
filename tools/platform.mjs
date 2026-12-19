import {existsSync} from 'node:fs'
export function hostPlatform(kind) {
 const paths={
   chrome: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
   ego: '/Applications/ego lite.app/Contents/MacOS/ego lite',
 }
 const executable=paths[kind]
 if(!executable||!existsSync(executable))throw Error('请先安装 '+(kind==='ego'?'Ego Lite':'Google Chrome')+'。')
 return {executable}
}
