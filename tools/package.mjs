import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { out, root, verifyBuild } from './native.mjs'

// A ZIP contains the daily Chrome extension only. Do not ship the
// independent practice profile, a browser, credentials or native host.
await verifyBuild()
const { files, version } = JSON.parse(await readFile(join(out, 'summary.json'), 'utf8'))
const releases = join(root, 'releases')
await mkdir(releases, {recursive:true})
const work = await mkdtemp(join(out, '.archive-'))
const archive = 'Relay-Chrome-' + version + '.zip'
try {
  await mkdir(join(work, 'extension'))
  for (const name of Object.keys(files).filter(name => name.startsWith('extension/'))) {
    await copyFile(join(out, name), join(work, name))
  }
  const notices = await Promise.all(['react','react-dom','scheduler','lucide-react'].map(async name =>
    name + '\n\n' + await readFile(join(root,'node_modules',name,'LICENSE'),'utf8')))
  await writeFile(join(work, 'THIRD-PARTY.txt'), notices.join('\n\n'))
  await writeFile(join(work, '安装说明.txt'), [
    'Relay ' + version + '  |  Chrome 网页助手',
    '',
    '1. 解压到固定位置，保留 extension 文件夹。',
    '2. 打开 chrome://extensions，启用开发者模式，选择「加载已解压的扩展程序」，选中 extension 文件夹。',
    '3. 在 https://www.10010.com/ 登录后点击工具栏里的 Relay，按提示允许联通业务站点。可查询账单、准备开票或打开通通客服。',
    '4. 开票确认、文件保存、消息发送和人工排队由你完成。请勿在助手里输入密码或验证码。',
    '5. 右键 Relay，选择「选项」进入本机企业分析，按需开启分类记录。默认关闭。',
    '',
    '内置联通 Skill 可单独使用。通用网站学习需要另行安装同版本的 macOS 本机连接并登录自己的 Codex，详见项目 README。',
    '已在用 Relay 时，将新版 extension 内的文件更新到原目录，然后点扩展卡片上的「重新加载」并刷新网页。',
    '',
  ].join('\n'))
  execFileSync('zip', ['-q', '-X', '-r', archive, 'extension', '安装说明.txt', 'THIRD-PARTY.txt'], {cwd:work})
  await rename(join(work, archive), join(releases, archive))
  console.log('Relay Chrome · ' + join(releases,archive))
} finally {
  await rm(work, {recursive:true,force:true})
}
