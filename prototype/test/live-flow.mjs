// 从官网目录运行 node --test test/live-flow.mjs。需有 Chrome 和 playwright-core。
// 如依赖已安装在别处，设置 NODE_PATH 指向该目录的 node_modules。
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright-core')
const site = new URL('../public/', import.meta.url)
const local = new URL('http://127.0.0.1:8231/')
const profile = {
  name: '测试云杉',
  phone: '18600007139',
  identity: 'DEMO00000000007139',
  title: '云杉联动测试有限公司',
  tax: 'DEMO91330000987139',
  email: 'demo7139@example.com',
}
const markers = [...Object.values(profile), '手动抬头样例']

let browser
before(async () => {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
})
after(async () => {
  await browser?.close()
})

async function scenario(run, mobile = false) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: 'reduce',
    locale: 'zh-CN',
    serviceWorkers: 'block',
  })
  context.setDefaultTimeout(7000)
  const errors = []
  try {
    context.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)))
    // 使用真实浏览器同源策略，拦截 HTTP 静态资源，不对外发出请求或占用本地端口。
    await context.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.protocol === 'file:') return route.continue()
      if (
        url.origin === local.origin &&
        request.method() === 'GET' &&
        !url.search &&
        /^\/[\w.-]+\.(?:html|css|js|svg|png|woff2)$/.test(url.pathname)
      ) {
        return route.fulfill({ path: fileURLToPath(new URL(url.pathname.slice(1), site)) })
      }
      errors.push('出现非预期网络请求')
      await route.abort()
    })
    await context.exposeFunction('reportProfileLeak', (channel) => errors.push('资料离开了表单环境 ' + channel))
    await context.addInitScript((values) => {
      function check(channel, payload) {
        const data = JSON.stringify(payload) || ''
        if (values.some((value) => data.includes(value))) window.reportProfileLeak(channel)
      }
      window.addEventListener('message', (event) => check('postMessage', event.data))
      for (const [api, method] of [
        [BroadcastChannel, 'postMessage'],
        [Storage, 'setItem'],
      ]) {
        const original = api.prototype[method]
        api.prototype[method] = function (...args) {
          check(api.name, args)
          return original.apply(this, args)
        }
      }
    }, markers)
    await run(await context.newPage(), context)
    assert.deepEqual(errors, [])
  } catch (err) {
    const dir = await mkdtemp(join(tmpdir(), 'saygo-test-'))
    for (const [i, page] of context.pages().entries()) {
      await page.screenshot({ path: join(dir, i + '.png') }).catch(() => {})
    }
    console.error('失败现场', dir, errors)
    throw err
  } finally {
    await context.close()
  }
}

test('本机报告显示登录卡点与停止次数，分开统计，不推断开票成功', () =>
  scenario(async (page) => {
    await page.goto(new URL('insights.html', local).href)
    const base = {
      at: '2026-06-01T03:00:00.000Z',
      source: '中国联通',
      page: '电子发票',
      intent: '准备月结发票',
      action: '业务办理',
    }
    async function loadReport(results) {
      await page.getByRole('button', { name: '导入数据' }).first().click()
      const data = {
        schema: 'relay.local-service-report.v1',
        scope: 'single-browser',
        records: results.map((result) => ({ ...base, result })),
      }
      await page.locator('input[type=file]').setInputFiles({
        name: 'synthetic.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(data)),
      })
      await page.locator('.insight').filter({ hasText: base.intent }).waitFor()
    }
    await loadReport(['已停止', '需本人登录'])
    const insight = page.locator('.insight')
    assert.match(await insight.innerText(), /准备月结发票.*1 次办理需要本人登录/)
    assert.match(await insight.innerText(), /中国联通 · 电子发票/)
    await insight.getByRole('button').click()
    assert.equal(await page.locator('tbody tr').count(), 2)
    await page.getByRole('button', { name: '流程卡点' }).first().click()
    assert.deepEqual(await page.locator('table').first().locator('tbody td').allTextContents(), [
      '中国联通 · 准备月结发票', '电子发票', '1', '1',
    ])
    await page.getByRole('button', { name: '业务转化' }).first().click()
    assert.match(await page.locator('body').innerText(), /转化数据缺口/)
    assert.deepEqual(await page.locator('tbody td').allTextContents(), [
      '中国联通 · 准备月结发票', '2', '0', '0', '1', '1', '0',
    ])
    await loadReport(['已停止', '已停止'])
    assert.match(await insight.innerText(), /准备月结发票.*2 次办理已停止/)
    assert.doesNotMatch(await insight.innerText(), /登录|流失/)
    await page.reload()
    await page.getByRole('button', { name: '导入数据' }).first().waitFor()
    assert.doesNotMatch(await page.locator('body').innerText(), /本机报告/)
  }))

async function status(view, expected) {
  const board = view.locator('.live-board[data-status="' + expected + '"]')
  await board.waitFor({ state: 'visible', timeout: expected === 'stalled' ? 13000 : 7000 })
  const text = await board.innerText()
  for (const marker of markers) assert.ok(!text.includes(marker), '看板不应显示资料原文')
  return text
}

async function saveProfile(page, personal = false) {
  await page.locator('#pin').hover()
  await page.locator('#profile-pin').click()
  assert.equal(await page.locator('#profile-identity').getAttribute('type'), 'password')
  for (const [name, value] of Object.entries(profile)) await page.locator('#profile-' + name).fill(value)
  if (personal) await page.locator('[name=profile-kind][value=personal]').check()
  await page.getByRole('button', { name: '保存资料' }).click()
  await page.locator('#profile-dialog').waitFor({ state: 'hidden' })
}

test('同屏开票：停留提示、按当前账期一键填写、本人确认后才计转化与节时', () =>
  scenario(async (page) => {
    await page.goto(new URL('demo.html#stage', site).href)
    const board = page.frameLocator('body.stage #live-screen')
    await status(board, 'waiting')
    await saveProfile(page)
    await page.locator('#month').selectOption('10')
    const started = Date.now()
    await page.locator('[data-page=invoice]').click()
    await status(board, 'filling')
    assert.match(await status(board, 'stalled'), /疑似卡点/)
    assert.ok(Date.now() - started >= 7800, '8 秒之前不应报卡点')
    await page.locator('#pin').click()
    assert.match(await status(board, 'review'), /待本人确认/)
    const steps = await board.locator('.lr-trace .is-ai span').allTextContents()
    assert.deepEqual(steps.reverse(), ['填写企业抬头', '填写纳税人识别号', '填写接收邮箱'])
    assert.equal(await page.locator('#month').inputValue(), '10')
    for (const key of ['title', 'tax', 'email'])
      assert.equal(await page.locator('#' + key).inputValue(), profile[key])
    assert.doesNotMatch(await board.locator('.live-rate').innerText(), /100/)
    assert.doesNotMatch(await board.locator('.live-saving').innerText(), /\d/)
    await page.locator('#confirm').click()
    assert.match(await status(board, 'converted'), /已转化/)
    assert.match(await board.locator('.live-rate').innerText(), /100(?:\.0+)?\s*%/)
    const elapsed = parseInt(await board.locator('.lr-figures strong').first().innerText(), 10)
    assert.equal(parseInt(await board.locator('.live-saving').innerText(), 10), 128 - elapsed)
    assert.match(await board.locator('.lr-diagnosis').innerText(), /开票资料/)
    await page.locator('[data-op=reset]').click()
    await status(board, 'waiting')
    await page.locator('#pin').hover()
    await page.locator('#profile-pin').click()
    for (const key of Object.keys(profile))
      assert.notEqual(await page.locator('#profile-' + key).inputValue(), profile[key])
  }))

test('同源独立窗口：个人抬头、看板刷新、切换业务未成交、重置与快捷入口', () =>
  scenario(async (page, context) => {
    const admin = await context.newPage()
    await admin.goto(new URL('insights.html#live', local).href)
    await status(admin, 'waiting')
    await page.goto(new URL('demo.html', local).href)
    await saveProfile(page, true)
    await page.locator('[data-page=invoice]').click()
    await page.locator('#pin').click()
    await status(admin, 'review')
    assert.equal(await page.locator('#title').inputValue(), profile.name)
    assert.equal(await page.locator('#tax').count(), 0)
    await admin.reload()
    await status(admin, 'review')
    await page.locator('[data-page=bill]').click()
    await status(admin, 'exit')
    assert.doesNotMatch(await admin.locator('.live-rate').innerText(), /100/)
    if (await page.locator('#drawer').isVisible()) await page.locator('[data-op=close]').click()
    await page.locator('#pin').hover()
    await page.locator('#chat-pin').click()
    assert.equal(await page.locator('#drawer [data-task]').count(), 3)
    assert.equal(await page.locator('#drawer input, #drawer textarea').count(), 0)
    await page.locator('#drawer [data-task=invoice]').click()
    await status(admin, 'review')
    await page.locator('#confirm').click()
    await status(admin, 'converted')
    assert.equal(await admin.locator('.live-rate').innerText(), '50%')
    await page.locator('[data-op=reset]').click()
    await status(admin, 'waiting')
  }))

test('营业厅内开启同屏：校验失败、停止与重试均不算转化，手填内容优先', () =>
  scenario(async (page) => {
    await page.goto(new URL('demo.html', local).href)
    await page.locator('#stage-link').click()
    const board = page.frameLocator('body.stage #live-screen')
    await status(board, 'waiting')
    await page.locator('[data-page=invoice]').click()
    await page.locator('#title').fill('晴川科技有限公司')
    await page.locator('#confirm').click()
    await status(board, 'invalid')
    await page.locator('#pin').click()
    await page.locator('#task-bar [data-op=stop]').click()
    await status(board, 'stopped')
    await page.locator('[data-op=retry]').click()
    await status(board, 'review')
    assert.equal(await page.locator('#title').inputValue(), '晴川科技有限公司')
    assert.doesNotMatch(await board.locator('.live-rate').innerText(), /100/)
    await page.locator('#confirm').click()
    await status(board, 'converted')
    assert.match(await board.locator('.live-rate').innerText(), /100(?:\.0+)?\s*%/)
  }))

test('个人资料只变动企业抬头或税号其中一项时，保留输入并提醒核对另一项', () =>
  scenario(async page => {
    await page.goto(new URL('demo.html', site).href)
    for (const [key, kept] of [['title', '税号'], ['tax', '企业抬头']]) {
      await page.locator('#pin').hover()
      await page.locator('#profile-pin').click()
      const field = page.locator('#profile-' + key)
      await field.fill(profile[key])
      const save = page.getByRole('button', { name: '保存资料' })
      await save.click()
      assert.ok((await page.locator('#profile-note').innerText()).includes('原' + kept))
      assert.equal(await field.inputValue(), profile[key])
      await save.click()
      await page.locator('#profile-dialog').waitFor({ state: 'hidden' })
    }
    await page.locator('#pin').hover()
    await page.locator('#profile-pin').click()
    await page.locator('#profile-title').fill('切换前的未核对抬头')
    await page.locator('[name=profile-kind][value=personal]').check()
    await page.getByRole('button', { name: '保存资料' }).click()
    await page.locator('#pin').hover()
    await page.locator('#profile-pin').click()
    await page.locator('[name=profile-kind][value=enterprise]').check()
    assert.equal(await page.locator('#profile-title').inputValue(), profile.title)
    assert.equal(await page.locator('#profile-tax').inputValue(), profile.tax)
  }))

test('企业抬头与预设不一致时不混用税号，补齐后更换公司也会清掉原先自动带入的税号', () =>
  scenario(async page => {
    await page.goto(new URL('demo.html', site).href)
    await page.locator('[data-page=invoice]').click()
    const title = page.locator('#title')
    const tax = page.locator('#tax')
    await title.fill('手动抬头样例')
    await page.locator('#pin').click()
    await page.locator('#handover').getByText(/与个人资料不符/).waitFor()
    assert.equal(await title.inputValue(), '手动抬头样例')
    assert.equal(await tax.inputValue(), '')
    await title.fill('晴川科技有限公司')
    await page.locator('#pin').click()
    await page.locator('#handover.highlight').waitFor()
    assert.ok(await tax.inputValue())
    await title.fill('手动抬头样例')
    assert.equal(await tax.inputValue(), '')
    await tax.fill(profile.tax)
    await title.fill('再次修改抬头')
    assert.equal(await tax.inputValue(), profile.tax)
  }))

test('本地窄屏：直接帮办，办理中打开企业窗口能补齐进度并同步结果', () =>
  scenario(async (page) => {
    await page.goto(new URL('demo.html', site).href)
    await page.locator('[data-page=invoice]').tap()
    await page.locator('#pin').tap()
    await page.locator('body:not(.busy) #handover.highlight').waitFor()
    const [admin] = await Promise.all([page.waitForEvent('popup'), page.locator('#live-link').tap()])
    await status(admin, 'review')
    await page.bringToFront()
    await page.locator('#confirm').tap()
    await status(admin, 'converted')
    for (const target of [admin, page]) {
      assert.equal(await target.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    }
  }, true))

test('切页前停止不应创建或结束旅程，重新打开企业看板时定位现场联动', () =>
  scenario(async (page) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(new URL('demo.html#stage', site).href)
    const board = page.frameLocator('#live-screen')
    const cancelBeforeSwitch = async (task) => {
      await page.locator('#pin').hover()
      await page.locator('#chat-pin').click()
      await page.locator('[data-task=' + task + ']').click()
      await page.keyboard.press('Escape')
      await page.locator('[data-op=retry]').waitFor()
      await page.locator('[data-op=close]').click()
    }
    await cancelBeforeSwitch('invoice')
    await page.locator('[data-page=batch]').click()
    await status(board, 'waiting')
    await page.locator('[data-page=invoice]').click()
    await page.locator('#pin').click()
    await status(board, 'review')
    await cancelBeforeSwitch('batch')
    await status(board, 'review')
    const email = page.locator('#email')
    await email.fill('')
    await email.pressSequentially('demo@example.com')
    await email.press('Tab')
    // 上一条也是待本人确认，先等新操作抵达，避免读到编辑前的快照。
    await board.getByText('编辑接收邮箱', { exact: true }).first().waitFor()
    await status(board, 'review')
    assert.equal(await board.getByText('编辑接收邮箱', { exact: true }).count(), 1)
    const [admin] = await Promise.all([page.waitForEvent('popup'), page.locator('#live-link').click()])
    await status(admin, 'review')
    await admin.getByRole('button', { name: '业务转化', exact: true }).click()
    await admin.getByRole('heading', { name: '业务转化', exact: true }).waitFor()
    await page.bringToFront()
    await page.locator('#confirm').click()
    await status(board, 'converted')
    await page.locator('#live-link').click()
    await status(admin, 'converted')
    assert.equal(await admin.locator('.live-rate').innerText(), '100%')
  }))

test('主按钮直接解读当前账期，只有清单按钮展开三项操作', () =>
  scenario(async (page) => {
    await page.goto(new URL('demo.html', local).href)
    await page.locator('#month').selectOption('10')
    await page.locator('#pin').click()
    assert.equal(await page.locator('#drawer .tasks').isVisible(), false)
    await page.locator('#panel .end-icon').waitFor()
    assert.deepEqual(await page.locator('#panel button').allInnerTexts(), ['查看明细'])
    assert.match(await page.locator('#panel h3').innerText(), /10 月比 9 月少了 6 元/)
    assert.equal(await page.locator('#drawer .tasks').isVisible(), false)
    await page.locator('#pin').hover()
    await page.locator('#chat-pin').click()
    assert.equal(await page.locator('#drawer [data-task]:visible').count(), 3)
    await page.locator('[data-page=invoice]').click()
    await page.locator('#pin').click()
    assert.equal(await page.locator('#drawer').isVisible(), false)
    await page.locator('#handover.highlight').waitFor()
    assert.equal(await page.locator('#drawer').isVisible(), false)
    assert.equal(await page.locator('#month').inputValue(), '10')
    assert.ok(await page.locator('#title').inputValue())
    assert.ok(await page.locator('#tax').inputValue())
    assert.ok(await page.locator('#email').inputValue())
  }))

test('报销页主按钮自动下载明细，未选时取三个月，手选后只导出所选月份', () =>
  scenario(async (page) => {
    await page.goto(new URL('demo.html', site).href)
    await page.locator('[data-page=batch]').click()
    async function downloadRows() {
      const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#pin').click()])
      assert.match(file.suggestedFilename(), /\.csv$/i)
      assert.equal(await page.locator('#drawer').isVisible(), false)
      const csv = await readFile(await file.path(), 'utf8')
      return csv.trim().split(/\r?\n/).slice(1)
    }
    assert.deepEqual(await downloadRows(), [
      '2026 年 9 月,79,10,0,89',
      '2026 年 10 月,79,0,4,83',
      '2026 年 11 月,79,10,7,96',
      '合计,237,20,11,268',
    ])
    for (const month of [9, 10, 11]) {
      await page.locator('[data-include="' + month + '"]').setChecked(month === 10)
    }
    assert.deepEqual(await downloadRows(), ['2026 年 10 月,79,0,4,83', '合计,79,0,4,83'])
  }))

test('拖动点仅在悬停时出现，换边不挪动点击目标、不误开票，打开清单后移出仍会收起', () =>
  scenario(async (page) => {
    await page.goto(new URL('demo.html', local).href)
    await page.locator('[data-page=invoice]').click()
    const pin = page.locator('#pin')
    const grip = page.locator('#rail .rail-grip')
    const opacity = () => grip.evaluate((el) => getComputedStyle(el).opacity)
    const before = await pin.boundingBox()
    assert.equal(await opacity(), '0')
    await pin.hover()
    assert.equal(await opacity(), '1')
    assert.deepEqual(await pin.boundingBox(), before)
    await grip.hover()
    assert.equal(await grip.evaluate((el) => getComputedStyle(el).cursor), 'grab')
    await page.mouse.down()
    await page.mouse.move(1350, 570, { steps: 9 })
    await page.mouse.up()
    await page.locator('body[data-edge=right]').waitFor()
    assert.equal(await page.locator('.go-burst').count(), 0)
    assert.equal(await page.locator('.go-flight').count(), 0)
    assert.ok((await pin.boundingBox()).x > 1300)
    assert.equal(await page.locator('#title').inputValue(), '')
    assert.equal(await page.locator('#task-bar').isVisible(), false)
    assert.equal(await page.locator('#drawer').isVisible(), false)
    await page.mouse.move(700, 75)
    assert.equal(await opacity(), '0')
    await pin.hover()
    await page.locator('#chat-pin').click()
    await page.mouse.move(700, 75)
    assert.equal(await page.locator('#drawer .tasks').isVisible(), true)
    assert.equal(await opacity(), '0')
  }))

test('两个开票入口点击即显示 Go! 并预填，飞机归位后可重播，减少动效时只显示文字', () =>
  scenario(async (page) => {
    async function clickAndCheckFeedback(selector, expectFlight) {
      // 在本次点击冒泡时读取状态，不依赖自动化时序恰好落在动画中间。
      await page.evaluate(() => {
        window.feedbackAtClick = null
        window.addEventListener('click', () => {
          const burst = document.querySelector('.go-burst')
          window.feedbackAtClick = burst && {
            text: burst.textContent.replace(/\s/g, ''),
            hidden: burst.getAttribute('aria-hidden'),
            pointerEvents: getComputedStyle(burst).pointerEvents,
            plane: !!document.querySelector('.go-flight .go-plane'),
            trail: !!document.querySelector('.go-trail'),
            filling: !document.querySelector('#task-bar').hidden,
          }
        }, { once: true })
      })
      await page.locator(selector).click()
      const snapshot = await page.evaluate(() => window.feedbackAtClick)
      assert.ok(snapshot, '点击后应同步显示 Go!')
      const { filling, ...feedback } = snapshot
      assert.deepEqual(feedback, {
        text: 'Go!',
        hidden: 'true',
        pointerEvents: 'none',
        plane: expectFlight,
        trail: expectFlight,
      })
      await page.locator('.go-burst').waitFor({ state: 'detached', timeout: 3000 })
      await page.locator('.go-flight').waitFor({ state: 'detached', timeout: 3000 })
      await page.waitForFunction(() => {
        const paper = document.querySelector('#pin .paper')
        return paper?.getBoundingClientRect().width > 0 &&
          getComputedStyle(paper).visibility === 'visible' && getComputedStyle(paper).opacity === '1'
      })
      return filling
    }

    for (const [selector, reducedMotion] of [
      ['#pin', 'no-preference'],
      ['[data-op=autofill]', 'reduce'],
    ]) {
      await page.emulateMedia({ reducedMotion })
      await page.goto(new URL('demo.html', local).href)
      await page.locator('[data-page=invoice]').click()
      const expectFlight = reducedMotion === 'no-preference'
      assert.equal(await clickAndCheckFeedback(selector, expectFlight), true)
      await page.locator('#handover.highlight').waitFor()
      assert.ok(await page.locator('#title').inputValue())
      if (expectFlight) await clickAndCheckFeedback('#pin', true)
      assert.equal(await page.getByRole('heading', { name: '已完成模拟开票' }).count(), 0)
      assert.equal(await page.locator('#confirm').isEnabled(), true)
      await page.locator('#confirm').click()
      await page.getByRole('heading', { name: '已完成模拟开票' }).waitFor()
    }
  }))

test('连续短按飞行角度不同，长按松手后飞得更远、飞机和 Go! 更大，开票仍需本人确认', () =>
  scenario(async (page) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(new URL('demo.html', local).href)
    await page.locator('[data-page=plan]').click()
    const pin = page.locator('#pin')
    const flight = page.locator('.go-flight')
    async function measureFlight() {
      return flight.evaluate((layer) => {
        const path = layer.querySelector('.go-trail path')
        const distance = path.getTotalLength()
        const start = path.getPointAtLength(0)
        const end = path.getPointAtLength(distance)
        return {
          distance,
          angle: Math.atan2(end.y - start.y, end.x - start.x),
          planeWidth: parseFloat(getComputedStyle(layer.querySelector('.go-plane')).width),
          fontSize: parseFloat(getComputedStyle(layer.querySelector('.go-burst')).fontSize),
        }
      })
    }
    await pin.click()
    const first = await measureFlight()
    await pin.click()
    const second = await measureFlight()
    assert.notEqual(first.angle.toFixed(4), second.angle.toFixed(4))
    await flight.waitFor({ state: 'detached' })

    await page.locator('[data-page=invoice]').click()
    await pin.hover()
    await page.mouse.down()
    await Promise.all([
      page.locator('#pin.is-charging').waitFor(),
      page.waitForTimeout(1200), // 按住时长是本次交互的输入。
    ])
    assert.equal(await flight.count(), 0)
    assert.equal(await page.locator('#task-bar').isVisible(), false)
    assert.equal(await page.locator('#title').inputValue(), '')
    await page.mouse.up()
    const charged = await measureFlight()
    assert.equal(await page.locator('#pin.is-charging').count(), 0)
    assert.ok(charged.distance > 1.2 * Math.max(first.distance, second.distance))
    assert.ok(charged.planeWidth > Math.max(first.planeWidth, second.planeWidth))
    assert.ok(charged.fontSize > Math.max(first.fontSize, second.fontSize))
    await page.locator('#handover.highlight').waitFor()
    assert.ok(await page.locator('#title').inputValue())
    assert.equal(await page.locator('#confirm').isEnabled(), true)
    assert.equal(await page.getByRole('heading', { name: '已完成模拟开票' }).count(), 0)
  }))

test('蓄力中按住主按钮拖动换边会取消蓄力，松手不放飞、不预填', () =>
  scenario(async (page) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(new URL('demo.html', local).href)
    await page.locator('[data-page=invoice]').click()
    await page.locator('#pin').hover()
    await page.mouse.down()
    await page.locator('#pin.is-charging').waitFor()
    await page.mouse.move(1350, 570, { steps: 9 })
    assert.equal(await page.locator('#pin.is-charging').count(), 0)
    await page.mouse.up()
    await page.locator('body[data-edge=right]').waitFor()
    assert.equal(await page.locator('.go-flight').count(), 0)
    assert.equal(await page.locator('#task-bar').isVisible(), false)
    assert.equal(await page.locator('#title').inputValue(), '')
  }))

test('Esc 取消本次鼠标或空格蓄力，下一次空格仍可正常办理', () =>
  scenario(async (page) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(new URL('demo.html', local).href)
    await page.locator('[data-page=invoice]').click()
    const pin = page.locator('#pin')
    for (const source of ['mouse', 'keyboard']) {
      if (source === 'mouse') {
        await pin.hover()
        await page.mouse.down()
      } else {
        await pin.focus()
        await page.keyboard.down('Space')
      }
      await page.locator('#pin.is-charging').waitFor()
      await page.keyboard.press('Escape')
      if (source === 'mouse') await page.mouse.up()
      else await page.keyboard.up('Space')
      assert.equal(await page.locator('.is-charging, .go-flight').count(), 0)
      assert.equal(await page.locator('#title').inputValue(), '')
    }
    await pin.press('Space')
    await page.locator('#handover.highlight').waitFor()
    assert.ok(await page.locator('#title').inputValue())
  }))

test('按住超过 1.2 秒仅纸飞机持续颤动，按钮不移位、无圆环，松手才飞出并预填', () =>
  scenario(async (page) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(new URL('demo.html', local).href)
    await page.locator('[data-page=invoice]').click()
    const pin = page.locator('#pin')
    await pin.hover()
    const before = await pin.evaluate((button) => {
      const { x, y, width, height } = button.getBoundingClientRect()
      return { x, y, width, height }
    })
    await page.mouse.down()
    await page.locator('#pin.is-charging').waitFor()
    await page.waitForTimeout(1350) // 越过旧版蓄满时间再观察纸飞机。
    const frames = await pin.evaluate(async (button) => {
      const paper = button.querySelector('.paper')
      const samples = []
      for (let i = 0; i < 6; i++) {
        await new Promise(requestAnimationFrame)
        const { translate, rotate } = getComputedStyle(paper)
        const { x, y, width, height } = button.getBoundingClientRect()
        samples.push({
          pose: [translate, rotate].join('/'),
          box: { x, y, width, height },
          before: getComputedStyle(button, '::before').content,
        })
      }
      return samples
    })
    assert.ok(new Set(frames.map((frame) => frame.pose)).size > 1, '按住时飞机仍应持续颤动')
    for (const frame of frames) {
      assert.deepEqual(frame.box, before)
      assert.equal(frame.before, 'none')
    }
    assert.equal(await page.locator('#pin.is-charging').count(), 1)
    assert.equal(await page.locator('.go-flight').count(), 0)
    assert.equal(await page.locator('#task-bar').isVisible(), false)
    assert.equal(await page.locator('#title').inputValue(), '')
    await page.mouse.up()
    assert.equal(await page.locator('#pin.is-charging').count(), 0)
    await page.locator('.go-flight .go-plane').waitFor({ state: 'attached' })
    await page.locator('#handover.highlight').waitFor()
    assert.ok(await page.locator('#title').inputValue())
  }))

test('快捷菜单只弹出三项操作，可再次点击、按 Esc 或点外部关闭，减少动态效果时不播放动画', () =>
  scenario(async (page) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(new URL('demo.html', local).href)
    const trigger = page.locator('#chat-pin')
    const drawer = page.locator('#drawer')
    async function openShortcuts(animated) {
      await page.locator('#pin').hover()
      await trigger.click()
      await drawer.waitFor()
      const hasAnimation = await drawer.evaluate((node) =>
        node.getAnimations({ subtree: true }).some((effect) => !(effect instanceof CSSTransition)),
      )
      assert.equal(hasAnimation, animated)
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
      assert.equal(await drawer.locator('.cap:visible, [data-op=close]:visible').count(), 0)
      assert.equal(await drawer.locator('button:visible').count(), 3)
      assert.equal(await drawer.locator('button[data-task]:visible').count(), 3)
    }
    async function checkClosed() {
      await drawer.waitFor({ state: 'hidden' })
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
    }
    await openShortcuts(true)
    await trigger.click()
    await checkClosed()
    await openShortcuts(true)
    await page.keyboard.press('Escape')
    await checkClosed()
    assert.equal(await trigger.evaluate((button) => document.activeElement === button), true)
    await openShortcuts(true)
    await page.locator('.portal-head .org').click()
    await checkClosed()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openShortcuts(false)
  }))

test('账单解读结果和已停止办理面板仍能用收起按钮关闭', () =>
  scenario(async (page) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto(new URL('demo.html', local).href)
    const drawer = page.locator('#drawer')
    const close = drawer.locator('[data-op=close]')
    await page.locator('#pin').click()
    await drawer.locator('.end-icon').waitFor()
    await close.click()
    await drawer.waitFor({ state: 'hidden' })
    await page.locator('#pin').hover()
    await page.locator('#chat-pin').click()
    await drawer.locator('[data-task=invoice]').click()
    await page.locator('#task-bar [data-op=stop]').click()
    await drawer.locator('[data-op=retry]').waitFor()
    await close.click()
    await drawer.waitFor({ state: 'hidden' })
  }))

test('同屏对话查询 10 月账单，缩放保留草稿和上下文，继续开票只预填对应月份，重置清空记录', () =>
  scenario(async (page) => {
    // 只为该入口提供带查询参数的静态页面，其他网络请求沿用原有限制。
    const entry = new URL('demo.html?chat=1', local)
    await page.route(entry.href, (route) =>
      route.fulfill({ path: fileURLToPath(new URL('demo.html', site)) }),
    )
    await page.goto(entry.href + '#stage')
    const board = page.frameLocator('body.stage #live-screen')
    const talk = page.locator('#talk')
    const log = page.locator('#talk-log')
    const input = page.locator('#talk-text')
    const send = page.locator('#talk-send')
    const question = '10月话费多少'
    const followUp = '那就开这张发票'
    async function expand() {
      await page.locator('#pin').hover()
      await page.locator('#expand-pin').click()
      await talk.waitFor()
      assert.equal(await page.locator('#rail').isVisible(), false)
    }
    await talk.waitFor()
    assert.equal(await page.locator('#rail').isVisible(), false)
    await input.fill(question)
    await send.click()
    await log.filter({ hasText: /83\s*元/ }).waitFor()
    await input.fill(followUp)
    await page.locator('#talk-min').click()
    await talk.waitFor({ state: 'hidden' })
    await expand()
    assert.equal(await input.inputValue(), followUp)
    assert.match(await log.innerText(), /83\s*元/)
    await send.click()
    await talk.waitFor({ state: 'hidden' })
    await page.locator('#handover.highlight').waitFor()
    await status(board, 'review')
    assert.equal(await page.locator('#month').inputValue(), '10')
    for (const key of ['title', 'tax', 'email']) assert.ok(await page.locator('#' + key).inputValue())
    assert.equal(await page.locator('#confirm').isEnabled(), true)
    await expand()
    const history = await log.innerText()
    assert.ok(history.includes(question))
    assert.ok(history.includes(followUp))
    await input.fill('待重置的草稿')
    await page.locator('#talk-min').click()
    await page.locator('[data-op=reset]').click()
    await status(board, 'waiting')
    if (await talk.isHidden()) await expand()
    assert.equal(await input.inputValue(), '')
    assert.doesNotMatch(await log.innerText(), /10月话费多少|那就开这张发票|83\s*元/)
  }))

test('窄屏对话可新建、按 Esc 缩小，客服与配置大模型入口可见，原有快捷菜单仍只有三项', () =>
  scenario(async (page) => {
    await page.goto(new URL('demo.html', local).href)
    const talk = page.locator('#talk')
    const log = page.locator('#talk-log')
    await page.locator('#expand-pin').tap()
    await talk.waitFor()
    assert.equal(await page.locator('#rail').isVisible(), false)
    assert.equal(await page.locator('#talk-support').isVisible(), true)
    assert.deepEqual(await page.locator('.talk-tools button').allInnerTexts(), ['咨询人工客服', '配置大模型'])
    assert.equal(await page.locator('#talk-explore').isVisible(), true)
    assert.ok(await talk.evaluate((node) => {
      const { left, right } = node.getBoundingClientRect()
      return left >= 0 && right <= innerWidth
    }))
    await page.locator('#talk-text').fill('10月话费多少')
    await page.locator('#talk-send').tap()
    await log.filter({ hasText: /83\s*元/ }).waitFor()
    await page.locator('#talk-new').tap()
    assert.doesNotMatch(await log.innerText(), /10月话费多少|83\s*元/)
    await page.keyboard.press('Escape')
    await talk.waitFor({ state: 'hidden' })
    await page.locator('#chat-pin').tap()
    await page.locator('#drawer .tasks').waitFor()
    assert.equal(await page.locator('#drawer button[data-task]:visible').count(), 3)
    assert.equal(await talk.isVisible(), false)
  }, true))

test('探索保留账期、未完成的开票信息与办理状态，操作记录不含填写内容，重置清空', () =>
  scenario(async (page) => {
    await page.goto(new URL('demo.html#stage', site).href)
    const board = page.frameLocator('body.stage #live-screen')
    await status(board, 'waiting')
    await page.locator('#month').selectOption('10')
    await page.locator('[data-page=invoice]').click()
    await page.locator('#title').fill(profile.title)
    await status(board, 'filling')
    await page.locator('#expand-pin').click()
    const trail = page.locator('#talk-trail')
    const steps = page.locator('#talk-steps li')
    await trail.click()
    await steps.first().waitFor()
    const labels = await steps.allInnerTexts()
    assert.match(labels[0], /10\s*月\s*电子发票/)
    assert.doesNotMatch(labels.join(' '), /账单|11\s*月/)
    assert.ok(!labels.join(' ').includes(profile.title))
    await trail.click()
    await page.locator('#talk-explore').click()
    const log = page.locator('#talk-log')
    await log.locator('p:not(.mine)').last().waitFor()
    assert.match(await log.innerText(), /发票|开票/)
    assert.ok(!(await log.innerText()).includes(profile.title))
    assert.equal(await page.locator('#month').inputValue(), '10')
    assert.equal(await page.locator('#title').inputValue(), profile.title)
    for (const field of ['#tax', '#email']) assert.equal(await page.locator(field).inputValue(), '')
    assert.equal(await page.locator('#task-bar').isVisible(), false)
    assert.doesNotMatch(await status(board, 'filling'), /已转化/)
    await page.locator('#talk-min').click()
    await page.locator('[data-op=reset]').click()
    await status(board, 'waiting')
    await page.locator('#expand-pin').click()
    await trail.click()
    assert.equal(await steps.count(), 1)
    assert.doesNotMatch((await steps.allInnerTexts()).join(' '), /10\s*月|发票/)
    assert.equal(await log.locator('p').count(), 0)
  }))

test('离线配置可返回和切换模型，不接收密钥，不宣称已连接，输入草稿保留', () =>
  scenario(async (page) => {
    await page.goto(new URL('demo.html?chat=1', site).href)
    const engine = page.locator('#talk-engine')
    const panel = page.locator('#model-panel')
    const key = page.locator('#model-key')
    const deepseek = panel.locator('[name=provider][value=deepseek]')
    const draft = page.locator('#talk-text')
    await draft.fill('等会再发')
    assert.match(await engine.innerText(), /Codex.*演示/)
    await page.locator('#talk-model').tap()
    await deepseek.check()
    assert.equal(await key.isVisible(), false)
    assert.equal(await key.isDisabled(), true)
    await page.locator('#model-back').tap()
    await panel.waitFor({ state: 'hidden' })
    assert.match(await engine.innerText(), /Codex.*演示/)
    await page.locator('#talk-model').tap()
    await deepseek.check()
    await page.locator('#model-apply').tap()
    await panel.waitFor({ state: 'hidden' })
    assert.match(await engine.innerText(), /DeepSeek.*演示/)
    assert.equal(await engine.getAttribute('data-state'), 'demo')
    assert.equal(await draft.inputValue(), '等会再发')
    await page.locator('#talk-min').tap()
    await page.locator('#expand-pin').tap()
    assert.match(await engine.innerText(), /DeepSeek.*演示/)
    await page.locator('#talk-explore').tap()
    await page.locator('#talk-log p:not(.mine)').last().waitFor()
    assert.equal(await engine.getAttribute('data-state'), 'demo')
    assert.equal(await draft.inputValue(), '等会再发')
  }, true))

// 人工服务路径另有真实等待测试。其他场景按顺序推进页面中的每个定时器。
async function finishAutoTransfer(page) {
  await page.clock.runFor(9000)
  await page.locator('#service-agent').waitFor({ timeout: 1000 })
  assert.ok((await page.locator('#draft').inputValue()).trim())
  assert.equal(await page.locator('#send').isEnabled(), true)
}

async function advanceUntil(page, locator) {
  for (let t = 0; t < 4000 && !(await locator.isVisible()); t += 100) await page.clock.runFor(100)
  assert.equal(await locator.isVisible(), true)
}

test('仅文字输入，三个高频选项随账期更新，咨询人工客服生成草稿后等待本人发送', () =>
  scenario(async (page) => {
    await page.clock.install()
    await page.goto(new URL('demo.html?chat=1', site).href)
    const tasks = page.getByRole('group', { name: '高频办理' }).getByRole('button')
    assert.equal(await tasks.count(), 3)
    assert.deepEqual(await page.locator('#talk-form button').evaluateAll(nodes => nodes.map(n => n.id)), ['talk-send'])
    assert.equal(await page.locator('#talk-text').isEditable(), true)
    await page.locator('#talk-min').click()
    await page.locator('#month').selectOption('10')
    await page.locator('#expand-pin').click()
    assert.deepEqual(await tasks.allTextContents(), [
      '帮我开 10 月的发票', '对比 10 月和 9 月的话费', '整理近三个月的报销单',
    ])
    await page.locator('#talk').getByRole('button', { name: '咨询人工客服' }).click()
    await page.locator('#talk').waitFor({ state: 'hidden' })
    await finishAutoTransfer(page)
    assert.match(await page.locator('#draft').inputValue(), /10 月/)
    assert.equal(await page.locator('#send').isEnabled(), true)
  }))

// 每个请求均按白名单校验，失败请求也不能附带对话原文或历史资料。
function assertAnonymousCalls(calls) {
  const events = {
    bill: ['detail'], plan: ['detail'], invoice: ['edit', 'fill'], batch: ['edit', 'detail'],
    support: ['transfer', 'queue', 'connected', 'draft', 'edit', 'direct'],
  }
  const states = {
    bill: ['viewing'], plan: ['viewing'], invoice: ['editing', 'review', 'issued'],
    batch: ['viewing', 'selected', 'downloaded'],
    support: ['bot', 'replying', 'link', 'queue', 'connected', 'offline', 'sent'],
  }
  const months = [6, 7, 8, 9, 10, 11]
  for (const { op, body } of calls) {
    assert.ok(['check', 'intent', 'explore'].includes(op))
    const { provider, apiKey, page, recent, goal } = body
    assert.ok(['codex', 'deepseek'].includes(provider))
    const expected = { provider }
    if (provider === 'deepseek' && apiKey !== undefined) expected.apiKey = apiKey
    if (op !== 'check') {
      const { view, state } = page
      assert.ok(Object.hasOwn(events, view))
      assert.ok(states[view].includes(state))
      expected.page = { view, state }
      if (view === 'bill' || view === 'invoice') {
        assert.ok(months.includes(page.month))
        expected.page.month = page.month
      }
      if (view === 'invoice' && state === 'editing') {
        assert.ok(Array.isArray(page.empty))
        assert.ok(page.empty.every(field => ['title', 'tax', 'email'].includes(field)))
        expected.page.empty = [...new Set(page.empty)]
      }
      assert.ok(Array.isArray(recent) && recent.length <= 2)
      assert.ok(recent.every(event => events[view].includes(event)))
      expected.recent = ['issued', 'downloaded', 'sent'].includes(state) ? [] : [...new Set(recent)]
    }
    if (op === 'intent') {
      const { action, month, kind, mode } = goal
      assert.ok(['invoice', 'explain', 'batch', 'plan', 'support', 'none'].includes(action))
      assert.ok(month === 0 || months.includes(month))
      assert.ok(kind === 'keep' || (action === 'invoice' && ['enterprise', 'personal'].includes(kind)))
      assert.ok(['guide', 'prepare'].includes(mode))
      expected.goal = { action, month, kind, mode }
    }
    assert.deepEqual(body, expected)
  }
}

// 模拟与启动脚本相同的标记和响应。所有请求由当前测试拦截，不需要登录或外部服务。
async function mockLocalModels(page, { failFirst = false, echoGoal = false } = {}) {
  const entry = new URL('demo.html', local)
  const doc = await readFile(new URL('demo.html', site), 'utf8')
  await page.route(entry.href, (route) => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: doc.replace('</head>', '<meta name="saygo-engine" content="codex"></head>'),
  }))
  const calls = []
  const replies = {
    check: { ok: true },
    intent: { action: 'none', month: 0, kind: 'keep', reply: '收到本次问题。' },
    explore: { reply: '已分析当前页面。' },
  }
  await page.route(local.href + '__saygo/*', async (route) => {
    const request = route.request()
    const op = new URL(request.url()).pathname.split('/').pop()
    const body = request.postDataJSON()
    calls.push({ op, body })
    if (failFirst && op === 'check' && calls.filter(c => c.op === op).length === 1) {
      return route.fulfill({ status: 502, json: { error: '模拟初次连接失败' } })
    }
    if (op === 'check' && body.apiKey === 'bad-test-key') {
      return route.fulfill({ status: 401, json: { error: '模拟密钥错误' } })
    }
    if (failFirst && op === 'intent' && calls.filter(c => c.op === op).length === 1) {
      return route.fulfill({ status: 502, json: { error: '模拟请求失败' } })
    }
    if (echoGoal && op === 'intent' && body.goal?.mode === 'prepare') {
      const { action, month, kind } = body.goal
      return route.fulfill({ json: { action, month, kind, reply: '' } })
    }
    await route.fulfill({ json: replies[op] })
  })
  await page.goto(entry.href)
  async function request(op, message) {
    if (await page.locator('#talk').isHidden()) await page.locator('#expand-pin').click()
    if (message) await page.locator('#talk-text').fill(message)
    const button = page.locator(op === 'explore' ? '#talk-explore' : '#talk-send')
    await Promise.all([page.waitForResponse(local.href + '__saygo/' + op), button.click()])
    await page.locator('#talk-pending').waitFor({ state: 'hidden' })
    return calls.findLast((entry) => entry.op === op).body
  }
  return { calls, replies, request }
}

test('模拟本机连接，Codex 与 DeepSeek 仅收到匿名字段，失败重试与切换配置均不传原文', () =>
  scenario(async (page) => {
    const { calls, replies, request } = await mockLocalModels(page, { failFirst: true })
    await page.locator('[data-month="10"]').click()
    await page.locator('[data-page=invoice]').click()
    await page.locator('#title').fill(profile.title)
    await page.locator('#title').fill('手动抬头样例')
    await page.locator('#expand-pin').click()
    await page.locator('#talk-engine[data-state=failed]').waitFor()
    assert.deepEqual(calls, [{ op: 'check', body: { provider: 'codex' } }])
    const log = page.locator('#talk-log')
    await request('intent', '这是哪一页？')
    await log.filter({ hasText: '模拟请求失败' }).waitFor()
    const intent = await request('intent', '这是哪一页？')
    await log.filter({ hasText: replies.intent.reply }).waitFor()
    await page.locator('#talk-engine[data-state=ready]').waitFor()
    assert.equal(calls.some(({ op }) => op === 'explore'), false)
    const snapshot = { view: 'invoice', state: 'editing', month: 10, empty: ['tax', 'email'] }
    assert.deepEqual(intent.page, snapshot)
    assert.deepEqual(intent.recent, ['edit'])
    assert.equal(intent.provider, 'codex')
    await page.locator('#talk-model').click()
    await page.locator('[name=provider][value=deepseek]').check()
    const demoKey = 'mock-only-for-intercepted-request'
    await page.locator('#model-key').fill(demoKey)
    await page.locator('#model-apply').click()
    await page.locator('#model-panel').waitFor({ state: 'hidden' })
    assert.ok(calls.some(({ op, body }) => op === 'check' && body.provider === 'deepseek' && body.apiKey === demoKey))
    await page.locator('#talk-model').click()
    await page.locator('#model-key').fill('bad-test-key')
    await page.locator('#model-apply').click()
    await page.locator('#model-result').filter({ hasText: '仍使用原配置' }).waitFor()
    await page.locator('#model-back').click()
    assert.equal(await page.locator('#talk-engine').getAttribute('data-state'), 'ready')
    const deepseek = await request('intent', '下一步该怎么操作？')
    assert.equal(deepseek.provider, 'deepseek')
    assert.equal(deepseek.apiKey, demoKey)
    await request('explore')
    await log.filter({ hasText: replies.explore.reply }).waitFor()
    const requests = calls.filter(({ op }) => op === 'explore')
    assert.equal(requests.length, 1)
    assert.deepEqual(requests[0].body, {
      provider: 'deepseek', apiKey: demoKey,
      page: snapshot, recent: ['edit'],
    })
    assertAnonymousCalls(calls)
    for (const marker of markers) assert.ok(!JSON.stringify(calls).includes(marker))
    assert.ok(!(await log.innerText()).includes(demoKey))
    assert.equal(await page.locator('#title').inputValue(), '手动抬头样例')
  }))

test('Codex 请求仅反映当前任务，手动完成或切换业务后旧操作不进入下一轮', () =>
  scenario(async (page) => {
    await page.clock.install()
    const { calls, request } = await mockLocalModels(page)
    async function freshQuestion(message) {
      assert.equal(await page.locator('#talk-log p').count(), 0)
      await request('intent', message)
    }
    async function explore(expectedPage, recent = []) {
      const body = await request('explore')
      assert.deepEqual(body, { provider: 'codex', page: expectedPage, recent })
      await page.locator('#talk-min').click()
    }
    await page.locator('#month').selectOption('10')
    await freshQuestion('账单问题')
    await request('intent', '那上个月呢？')
    assert.deepEqual(await page.locator('#talk-log .mine').allTextContents(), ['账单问题', '那上个月呢？'])
    await explore({ view: 'bill', state: 'viewing', month: 10 })

    await page.locator('[data-page=invoice]').click()
    for (const field of ['title', 'tax', 'email']) await page.locator('#' + field).fill(profile[field])
    await freshQuestion('开票前该检查什么？')
    await explore({ view: 'invoice', state: 'review', month: 10 }, ['edit'])
    await page.locator('#confirm').click()
    await page.getByRole('heading', { name: '已完成模拟开票' }).waitFor()
    await freshQuestion('开好了，还要做什么？')
    await explore({ view: 'invoice', state: 'issued', month: 10 })

    await page.locator('[data-page=plan]').click()
    await freshQuestion('如何看余量？')
    await explore({ view: 'plan', state: 'viewing' })
    await page.locator('[data-page=batch]').click()
    await explore({ view: 'batch', state: 'viewing' })
    await page.locator('[data-include="10"]').check()
    await explore({ view: 'batch', state: 'selected' }, ['edit'])
    await request('intent', '报销明细在哪里？')
    await page.locator('#talk-min').click()
    await Promise.all([page.waitForEvent('download'), page.locator('[data-op=save]').click()])
    await freshQuestion('下载后怎样查看？')
    await explore({ view: 'batch', state: 'downloaded' })

    await page.locator('[data-page=support]').click()
    await explore({ view: 'support', state: 'bot' })
    // 停在每种短暂状态，确认探索请求无历史，也不触发转接进度变化。
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)))
    await page.locator('#pin').click()
    await explore({ view: 'support', state: 'replying' }, ['direct', 'transfer'])
    await advanceUntil(page, page.locator('#transfer-link'))
    await explore({ view: 'support', state: 'link' }, ['direct', 'transfer'])
    await advanceUntil(page, page.locator('#service-queue'))
    await explore({ view: 'support', state: 'queue' }, ['transfer', 'queue'])
    assert.equal(await page.locator('#service-queue').isVisible(), true)
    await finishAutoTransfer(page)
    await page.locator('#draft').fill('只留在客服草稿的内容')
    await request('intent', '如何转人工？')
    await explore({ view: 'support', state: 'connected' }, ['draft', 'edit'])
    await page.locator('#send').click()
    await freshQuestion('留言后如何继续？')
    await explore({ view: 'support', state: 'sent' })
    assertAnonymousCalls(calls)
    for (const marker of [...markers, '只留在客服草稿的内容']) assert.ok(!JSON.stringify(calls).includes(marker))
  }))

test('匿名意图与探索都不泄露合成姓名、单位、手机、邮箱、短验证码或地址', () =>
  scenario(async (page) => {
    const { calls, request } = await mockLocalModels(page)
    const code = '8293'
    const address = '示例市云杉路九号'
    const question = '查 10 月话费，姓名 ' + profile.name + '，单位 ' + profile.title +
      '，手机 ' + profile.phone + '，邮箱 ' + profile.email + '，验证码 ' + code + '，地址 ' + address
    const traffic = []
    page.on('request', req => traffic.push([req.url(), req.headers(), req.postData()]))
    await page.locator('[data-page=invoice]').click()
    await page.locator('[name=kind][value=personal]').check()
    await page.locator('#title').fill(profile.name)
    const body = await request('intent', question)
    assert.deepEqual(body.page, { view: 'invoice', state: 'editing', month: 11, empty: ['email'] })
    await request('explore')
    await request('intent', '接下来该注意什么？')
    assertAnonymousCalls(calls)
    const sent = JSON.stringify(traffic)
    for (const marker of [...markers, code, address]) {
      assert.ok(!sent.includes(marker) && !sent.includes(encodeURIComponent(marker)))
    }
    assert.equal(await page.locator('#title').inputValue(), profile.name)
  }))

test('发票页跨月问费用只查询，随后预填使用页面账期并停在本人确认', () =>
  scenario(async (page) => {
    const { calls, request } = await mockLocalModels(page, { echoGoal: true })
    await page.locator('[data-page=invoice]').click()
    const snapshot = { view: 'invoice', state: 'editing', month: 11, empty: ['title', 'tax', 'email'] }
    const query = await request('intent', '10 月话费多少？')
    assert.deepEqual(query.page, snapshot)
    assert.deepEqual(query.goal, { action: 'explain', month: 10, kind: 'keep', mode: 'prepare' })
    await page.locator('#talk-log').filter({ hasText: /83\s*元/ }).waitFor()
    assert.equal(await page.locator('#month').inputValue(), '11')
    for (const field of snapshot.empty) assert.equal(await page.locator('#' + field).inputValue(), '')
    const prepare = await request('intent', '帮我预填')
    assert.deepEqual(prepare.page, snapshot)
    assert.deepEqual(prepare.goal, { action: 'invoice', month: 11, kind: 'keep', mode: 'prepare' })
    await page.locator('#handover.highlight').waitFor()
    assert.equal(await page.locator('#month').inputValue(), '11')
    for (const field of snapshot.empty) assert.ok(await page.locator('#' + field).inputValue())
    assert.equal(await page.locator('#confirm').isEnabled(), true)
    assert.equal(await page.locator('#page .outcome').isVisible(), false)
    const review = await request('explore')
    assert.deepEqual(review.page, { view: 'invoice', state: 'review', month: 11 })
    assert.deepEqual(review.recent, ['fill'])
    assertAnonymousCalls(calls)
  }))

test('同一业务缩放保留草稿，切换业务清空草稿并拒绝迟到的预填回复', () =>
  scenario(async (page) => {
    await page.clock.install()
    const { calls } = await mockLocalModels(page, { echoGoal: true })
    await page.locator('[data-page=invoice]').click()
    const input = page.locator('#talk-text')
    const expand = page.locator('#expand-pin')
    await expand.click()
    await input.fill('等会再预填')
    await page.locator('#talk-min').click()
    await expand.click()
    assert.equal(await input.inputValue(), '等会再预填')
    await page.locator('#talk-min').click()
    await page.locator('[data-page=plan]').click()
    await expand.click()
    assert.equal(await input.inputValue(), '')
    await page.locator('#talk-min').click()
    await page.locator('[data-page=invoice]').click()
    // 在模拟响应已经到达后暂停交付，即使取消网络请求也会收到这份迟到的结果。
    await page.evaluate(() => {
      const fetchModel = window.fetch
      window.fetch = async (...args) => {
        const response = await fetchModel(...args)
        if (args[0] !== '/__saygo/intent') return response
        const result = await response.json()
        await new Promise(resolve => { window.releaseIntent = resolve })
        return Response.json(result)
      }
    })
    await expand.click()
    await input.fill('帮我预填')
    await page.locator('#talk-send').click()
    await page.waitForFunction(() => !!window.releaseIntent)
    assert.equal(calls.findLast(call => call.op === 'intent').body.goal.action, 'invoice')
    await page.locator('[data-page=plan]').click()
    await page.evaluate(() => window.releaseIntent())
    await page.clock.runFor(6000)
    assert.equal(await page.locator('[data-page=plan]').getAttribute('aria-current'), 'page')
    assert.equal(await page.locator('#talk-log p').count(), 0)
    if (await page.locator('#talk').isVisible()) await page.locator('#talk-min').click()
    await page.locator('[data-page=invoice]').click()
    for (const field of ['title', 'tax', 'email']) assert.equal(await page.locator('#' + field).inputValue(), '')
    assertAnonymousCalls(calls)
  }))

test('手动三次转人工后须点蓝色链接，减少动画时也会真实排队，客服小晴随后接入', () =>
  scenario(async (page) => {
    await page.goto(new URL('demo.html', site).href)
    const transfer = page.locator('[data-op=transfer]')
    const link = page.locator('#transfer-link')
    const queue = page.locator('#service-queue')
    const agent = page.locator('#service-agent')
    await page.locator('[data-page=support]').click()
    for (let n = 1; n <= 3; n++) {
      assert.equal(await link.isVisible(), false)
      await transfer.click()
      assert.equal(await transfer.isDisabled(), true)
      assert.deepEqual(await page.locator('.transfer-request').allInnerTexts(), Array(n).fill('转人工'))
      assert.equal(await queue.isVisible(), false)
      assert.equal(await agent.isVisible(), false)
      assert.equal(await page.locator('#draft').isVisible(), false)
    }
    await link.waitFor()
    assert.equal(await link.innerText(), '转人工')
    const [red, green, blue] = await link.evaluate(el => getComputedStyle(el).color.match(/\d+/g).map(Number))
    assert.ok(blue > red && blue > green, '第三次回复中的转人工入口应为蓝色')
    assert.equal(await transfer.isVisible(), false)
    assert.equal(await queue.isVisible(), false)
    assert.equal(await agent.isVisible(), false)
    const started = Date.now()
    await link.click()
    await queue.waitFor()
    const initial = await queue.innerText()
    assert.match(initial, /前方还有\s*1\s*人/)
    assert.match(initial, /4\s*秒|00:04/)
    assert.equal(await page.locator('#draft').isVisible(), false)
    await queue.filter({ hasText: /[23]\s*秒|00:0[23]/ }).waitFor({ timeout: 3200 })
    assert.equal(await agent.isVisible(), false)
    await agent.waitFor()
    assert.ok(Date.now() - started >= 3600, '排队倒计时不应随减少动画而跳过')
    assert.match(await agent.innerText(), /客服小晴[\s\S]*您好/)
    assert.equal(await queue.isVisible(), false)
    assert.equal(await page.locator('#draft').isEditable(), true)
    assert.match(await page.locator('#page').innerText(), /08:00\s*–\s*18:00/)
  }))

test('帮办浮签和对话逐次补足三条请求，自动进队，重复点击不重新排队，不代替用户发送草稿', () =>
  scenario(async (page) => {
    await page.clock.install()
    await page.goto(new URL('demo.html#support', site).href)
    const requests = page.locator('.transfer-request')
    const pin = page.locator('#pin')
    const queue = page.locator('#service-queue')
    for (const shortcut of ['pin', 'talk']) {
      if (shortcut === 'pin') {
        await pin.click()
      } else {
        await page.locator('[data-op=restart-service]').click()
        await page.locator('[data-op=transfer]').click()
        await page.locator('#expand-pin').click()
        await page.locator('#talk-support').click()
      }
      for (let n = 1; n <= 3; n++) {
        await advanceUntil(page, requests.nth(n - 1))
        assert.deepEqual(await requests.allInnerTexts(), Array(n).fill('转人工'))
      }
      await advanceUntil(page, page.locator('#transfer-link'))
      await advanceUntil(page, queue)
      assert.match(await queue.innerText(), /前方还有\s*1\s*人/)
      await page.clock.runFor(2000)
      if (await pin.isEnabled()) await pin.click()
      assert.equal(await queue.isVisible(), true)
      await page.clock.runFor(2200)
      assert.equal(await page.locator('#service-agent').isVisible(), true)
      assert.match(await page.locator('.transfer-summary').innerText(), shortcut === 'pin' ? /3\s*次/ : /2\s*次/)
      assert.ok((await page.locator('#draft').inputValue()).trim())
      assert.equal(await page.locator('#send').isEnabled(), true)
      assert.equal(await page.locator('#page .outcome').isVisible(), false)
    }
  }))

test('取消、重来、切换业务、重置或切到非工作时段均终止原转接，旧定时器不再接入客服', () =>
  scenario(async (page) => {
    await page.clock.install()
    await page.goto(new URL('demo.html#support', site).href)
    const transfer = page.locator('[data-op=transfer]')
    const queue = page.locator('#service-queue')
    for (const stop of ['重来', '切换业务', '取消', '重置', '下班']) {
      await page.locator('#pin').click()
      if (stop === '重来') {
        await page.locator('.transfer-request').first().waitFor()
        await page.locator('[data-op=restart-service]').click()
      } else {
        await advanceUntil(page, queue)
        if (stop === '取消') await page.locator('[data-op=cancel-transfer]').click()
        if (stop === '切换业务') await page.locator('[data-page=bill]').click()
        if (stop === '重置') await page.locator('[data-op=reset]').click()
        if (stop === '下班') await page.locator('#service-hours').selectOption('closed')
      }
      await page.clock.runFor(10000)
      if (stop === '切换业务' || stop === '重置') {
        assert.equal(await page.locator('[data-page=bill]').getAttribute('aria-current'), 'page')
        await page.locator('[data-page=support]').click()
      }
      assert.equal(await queue.isVisible(), false, stop)
      assert.equal(await page.locator('#service-agent').isVisible(), false, stop)
      assert.equal(await page.locator('.transfer-request').count(), 0, stop)
      if (stop === '下班') assert.equal(await page.locator('#service-offline').isVisible(), true)
      else assert.equal(await transfer.isEnabled(), true, stop)
    }
  }))

test('排队中启动另一快捷任务后在切页前取消，原来的客服队列仍然有效', () =>
  scenario(async (page) => {
    await page.clock.install()
    await page.goto(new URL('demo.html#support', site).href)
    await page.locator('#pin').click()
    await advanceUntil(page, page.locator('#service-queue'))
    await page.locator('#chat-pin').click()
    await page.locator('[data-task=invoice]').evaluate(button => {
      button.click()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    assert.equal(await page.locator('#service-queue').isVisible(), true)
    await page.clock.runFor(4200)
    assert.equal(await page.locator('#service-agent').isVisible(), true)
    assert.equal(await page.locator('#service-queue').isVisible(), false)
  }))

test('非工作时间可直接留言，重新转接时保留未发送的手填草稿', () =>
  scenario(async (page) => {
    await page.clock.install()
    await page.goto(new URL('demo.html#support', site).href)
    const transfer = page.locator('[data-op=transfer]')
    const agent = page.locator('#service-agent')
    const draft = page.locator('#draft')
    await page.locator('#service-hours').selectOption('closed')
    assert.equal(await transfer.isVisible(), false)
    await page.locator('#service-offline').waitFor()
    await page.locator('#expand-pin').click()
    await page.locator('#talk-explore').click()
    assert.match(await page.locator('#talk-log').innerText(), /留言/)
    await page.locator('#talk-min').click()
    await page.locator('#pin').click()
    await page.locator('#service-offline').waitFor()
    assert.equal(await agent.isVisible(), false)
    assert.equal(await draft.isEditable(), true)
    await draft.fill('请在工作时间帮我核对账单。')
    assert.equal(await page.locator('#send').isEnabled(), true)
    await page.locator('#service-hours').selectOption('open')
    assert.equal(await agent.isVisible(), false)
    assert.equal(await transfer.isVisible(), true)
    assert.equal(await page.locator('#pin').getAttribute('data-tip'), '一键转人工')
    await page.locator('#pin').click()
    await finishAutoTransfer(page)
    assert.equal(await draft.inputValue(), '请在工作时间帮我核对账单。')
  }))

test('人工客服与开票问句只回答，用户明确提出改类型也不会替换手填数据', () =>
  scenario(async page => {
    const { calls, request } = await mockLocalModels(page, { echoGoal: true })
    await page.locator('[data-page=invoice]').click()
    await page.locator('#title').fill(profile.title)
    await page.locator('#tax').fill(profile.tax)
    for (const question of ['10 月发票开过了吗？', '如何找人工客服？', '在哪里下载账单？', '怎么开企业发票？',
      '开票金额是多少？', '开票收费吗？', '转人工要等多久？', '转人工收费吗？', '下载报销明细会扣费吗？']) {
      const body = await request('intent', question)
      assert.equal(body.goal.mode, 'guide')
      assert.equal(await page.locator('#talk').isVisible(), true)
    }
    const count = calls.length
    for (const q of ['客服在线吗？', '个人发票和企业发票有什么区别？', '个人发票需要税号吗？', '个人发票要不要税号？']) {
      await page.locator('#talk-text').fill(q)
      await page.locator('#talk-send').click()
    }
    assert.match(await page.locator('#talk-log p').last().innerText(), /个人发票用姓名/)
    assert.equal(calls.length, count)
    const body = await request('intent', '帮我开一张个人发票')
    assert.equal(body.goal.kind, 'personal')
    await page.locator('#talk-log').getByText(/已保留你手填/).waitFor()
    assert.equal(await page.locator('#title').inputValue(), profile.title)
    assert.equal(await page.locator('#tax').inputValue(), profile.tax)
    assert.equal(await page.locator('#email').inputValue(), '')
    assert.equal(await page.locator('#month').inputValue(), '11')
    assertAnonymousCalls(calls)
  }))

test('账单页先问如何开发票，再明确预填时沿用本机企业抬头，不会把个人资料理解成个人发票', () =>
  scenario(async page => {
    await page.goto(new URL('demo.html?chat=1', site).href)
    const ask = async message => {
      await page.locator('#talk-text').fill(message)
      await page.locator('#talk-send').click()
    }
    await ask('客服工作时间是什么？')
    await page.locator('#talk-log').getByText(/08:00 至 18:00/).waitFor()
    await ask('怎么开电子发票？')
    await page.locator('#talk-log').getByText(/进入电子发票/).waitFor()
    await ask('能不能帮我开一张发票？用我的个人资料填好，先别提交。')
    await page.locator('#handover.highlight').waitFor()
    assert.ok(await page.locator('[name=kind][value=enterprise]').isChecked())
    assert.ok(await page.locator('#tax').inputValue())
    assert.ok(await page.locator('#confirm').isEnabled())
  }))

test('探索时模型离线会明确标出本机指引，不写表单，左侧帮办仍可独立预填', () =>
  scenario(async page => {
    await mockLocalModels(page)
    await page.route(local.href + '__saygo/explore', route =>
      route.fulfill({ status: 502, json: { error: '暂不可用' } }))
    await page.locator('[data-page=invoice]').click()
    await page.locator('#expand-pin').click()
    await page.locator('#talk-engine[data-state=ready]').waitFor()
    await page.locator('#talk-explore').click()
    await page.locator('#talk-log').getByText(/Codex 未响应。.*本机指引.*发票/).waitFor()
    assert.equal(await page.locator('#talk-engine').getAttribute('data-state'), 'failed')
    assert.equal(await page.locator('#title').inputValue(), '')
    await page.locator('#talk-min').click()
    await page.locator('#pin').click()
    await page.locator('#handover.highlight').waitFor()
    assert.ok(await page.locator('#confirm').isEnabled())
  }))

test('11 月完成后同一请求只提示，明确指定 10 月才开启新任务，仍等待本人确认', () =>
  scenario(async page => {
    const { request } = await mockLocalModels(page, { echoGoal: true })
    await page.locator('[data-page=invoice]').click()
    await page.locator('#pin').click()
    await page.locator('#handover.highlight').waitFor()
    await page.locator('#confirm').click()
    await page.getByText('已完成模拟开票').waitFor()
    const again = await request('intent', '帮我开 11 月的发票')
    assert.equal(again.goal.mode, 'guide')
    assert.deepEqual(again.recent, [])
    assert.equal(await page.locator('#invoice-form').count(), 0)
    const next = await request('intent', '帮我开 10 月的发票')
    assert.equal(next.goal.mode, 'prepare')
    assert.deepEqual(next.recent, [])
    await page.locator('#handover.highlight').waitFor()
    assert.equal(await page.locator('#month').inputValue(), '10')
    assert.ok(await page.locator('#confirm').isEnabled())
    const state = await request('explore')
    assert.deepEqual(state.page, { view: 'invoice', state: 'review', month: 10 })
    assert.deepEqual(state.recent, ['fill'])
  }))

test('记录面板预览与模型实际收到的同任务摘要一致，清空后仅保留当前页信息', () =>
  scenario(async page => {
    const { request } = await mockLocalModels(page)
    await page.locator('[data-page=invoice]').click()
    await page.locator('#title').fill(profile.title)
    await page.locator('#expand-pin').click()
    const show = page.locator('#talk-trail')
    await show.click()
    const summary = page.locator('#talk-summary')
    assert.equal(await page.locator('#talk-path').evaluate(el => el.scrollTop), 0)
    const observed = await summary.innerText()
    assert.match(observed, /11 月电子发票/)
    assert.match(observed, /待填 税号、接收邮箱/)
    assert.match(observed, /编辑开票资料/)
    assert.ok(!observed.includes(profile.title))
    await show.click()
    const packet = await request('explore')
    assert.deepEqual(packet.page.empty, ['tax', 'email'])
    assert.deepEqual(packet.recent, ['edit'])
    await show.click()
    await page.locator('#talk-clear').click()
    assert.doesNotMatch(await summary.innerText(), /编辑开票资料/)
    await show.click()
    assert.deepEqual((await request('explore')).recent, [])
    assert.equal(await page.locator('#title').inputValue(), profile.title)
  }))

test('普通账单入口不直转，切换业务后不沿用上次转接进度和已发送的咨询信息', () =>
  scenario(async (page) => {
    await page.clock.install()
    await page.goto(new URL('demo.html', site).href)
    await page.locator('[data-op=open-service]').click()
    const transfer = page.locator('[data-op=transfer]')
    await transfer.click()
    await transfer.click()
    await page.locator('[data-page=bill]').click()
    await page.locator('[data-page=support]').click()
    await transfer.click()
    assert.equal(await page.locator('#service-agent').isVisible(), false)
    await page.locator('#expand-pin').click()
    await page.locator('#talk-text').fill('找人工客服核对 10 月话费')
    await page.locator('#talk-send').click()
    await finishAutoTransfer(page)
    const draft = page.locator('#draft')
    assert.match(await draft.inputValue(), /10 月话费为 83 元/)
    await page.locator('#send').click()
    await page.locator('[data-page=invoice]').click()
    await page.locator('#title').fill('手动抬头样例')
    await page.locator('#expand-pin').click()
    await page.locator('#talk-support').click()
    await finishAutoTransfer(page)
    assert.match(await draft.inputValue(), /11 月话费发票/)
    assert.doesNotMatch(await draft.inputValue(), /83 元/)
    await page.locator('[data-page=invoice]').click()
    assert.equal(await page.locator('#title').inputValue(), '手动抬头样例')
  }))

// 允许本机直接回答或执行。若调用模型，只让它按本机给出的意图原样回复。
async function askWithinScope(page, message) {
  if (await page.locator('#talk').isHidden()) await page.locator('#expand-pin').click()
  await page.locator('#talk-text').fill(message)
  await page.locator('#talk-send').click()
  await page.locator('#talk-pending').waitFor({ state: 'hidden' })
  await page.locator('body:not(.busy)').waitFor()
}

test('办理范围：发票换月及经客服、账单换月都隔离手填草稿与待核对状态', () =>
  scenario(async page => {
    const { calls, request } = await mockLocalModels(page)
    await page.locator('[data-page=invoice]').click()
    const fields = ['title', 'tax', 'email']
    for (const month of [10, 9]) {
      for (const key of fields) await page.locator('#' + key).fill(profile[key])
      const before = await request('explore')
      assert.deepEqual(before.page, { view: 'invoice', state: 'review', month: month + 1 })
      await page.locator('#talk-min').click()
      if (month === 10) {
        await page.locator('#month').selectOption('10')
      } else {
        await page.locator('[data-page=support]').click()
        await page.locator('[data-page=bill]').click()
        await page.locator('[data-month="9"]').click()
        await page.locator('[data-page=invoice]').click()
      }
      for (const key of fields) assert.equal(await page.locator('#' + key).inputValue(), '', month + ' 月 ' + key)
      const after = await request('explore')
      assert.deepEqual(after.page, { view: 'invoice', state: 'editing', month, empty: fields })
      assert.deepEqual(after.recent, [])
      await page.locator('#talk-min').click()
    }
    assertAnonymousCalls(calls)
  }))

test('办理范围：问句、否定、排除和多账期不触发代填或转人工', () =>
  scenario(async page => {
    const { calls } = await mockLocalModels(page, { echoGoal: true })
    await page.locator('[data-page=invoice]').click()
    for (const message of [
      '只探索一下帮我开票的流程', '开票记录', '开票失败了', '开票信息之前填写过了', '刚才你帮我填的发票对吗？',
      '我不找人工客服', '先别联系人工客服', '没让你转人工', '请勿帮我开票', '帮我开票，税号我来填',
      '帮我填好发票，税号除外', '帮我开票，邮箱手填', '发票除了接收邮箱以外帮我填好',
      '帮我开10月和11月的发票', '帮我开10、11月的发票',
      '无需帮我预填', '我没有让你帮我开票', '无需转人工', '我没同意你帮我开票',
      '请问能不能转人工', '除税号外帮我补齐发票资料', '帮我填发票，税号我自己来',
      '先等我确认再帮我开票', '帮我填抬头和邮箱，税号我手动', '帮我填好税号以外的资料',
      '只填发票金额', '仅预填我的电话', '只填开票日期', '帮我开2025-10的发票', '帮我开10/11月发票',
      '只填邮箱，抬头和税号保持原样', '只填邮箱，税号留着', '只填邮箱，抬头以后处理',
      '想知道能不能帮我开票',
    ]) {
      const previous = calls.length
      await askWithinScope(page, message)
      assert.equal(calls.slice(previous).some(({ body }) => body.goal?.mode === 'prepare'), false, message)
      assert.equal(await page.locator('#invoice-form').isVisible(), true, message)
      assert.equal(await page.locator('#month').inputValue(), '11', message)
      for (const key of ['title', 'tax', 'email']) assert.equal(await page.locator('#' + key).inputValue(), '', message)
    }
    await askWithinScope(page, '帮我预填，无需提交')
    await page.locator('#handover.highlight').waitFor()
    for (const key of ['title', 'tax', 'email']) assert.ok(await page.locator('#' + key).inputValue())
    assert.equal(await page.locator('#page .outcome').isVisible(), false)
    assertAnonymousCalls(calls)
  }))

test('办理范围：只填邮箱时保留手动抬头，税号继续为空，模型只见空项名称', () =>
  scenario(async page => {
    const { calls, request } = await mockLocalModels(page, { echoGoal: true })
    await saveProfile(page)
    await page.locator('[data-page=invoice]').click()
    await page.locator('#title').fill('手动抬头样例')
    await askWithinScope(page, '只帮我填邮箱')
    assert.equal(await page.locator('#title').inputValue(), '手动抬头样例')
    assert.equal(await page.locator('#tax').inputValue(), '')
    assert.equal(await page.locator('#email').inputValue(), profile.email)
    const after = await request('explore')
    assert.deepEqual(after.page, { view: 'invoice', state: 'editing', month: 11, empty: ['tax'] })
    assertAnonymousCalls(calls)
    const wire = JSON.stringify(calls)
    for (const marker of [...markers, '只帮我填邮箱']) assert.ok(!wire.includes(marker))
  }))

test('办理范围：指定报销月份覆盖旧选择，未指定月份时尊重现有勾选', () =>
  scenario(async page => {
    const { calls } = await mockLocalModels(page, { echoGoal: true })
    await page.locator('[data-page=batch]').click()
    const choose = month => page.locator('[data-include="' + month + '"]').check()
    const selection = () => page.locator('[data-include]:checked').evaluateAll(xs => xs.map(x => x.dataset.include))
    await choose(9)
    await askWithinScope(page, '汇总10月报销单')
    assert.deepEqual(await selection(), ['10'])
    assert.match(await page.locator('#summary b').innerText(), /83/)
    await choose(11)
    await askWithinScope(page, '帮我整理账单')
    assert.deepEqual(await selection(), ['10', '11'])
    assert.match(await page.locator('#summary b').innerText(), /179/)
    assertAnonymousCalls(calls)
  }))

test('办理范围：公开演示空表只填邮箱，再次请求也不覆盖手填邮箱', () =>
  scenario(async page => {
    await page.goto(new URL('demo.html', site).href)
    await saveProfile(page)
    await page.locator('[data-page=invoice]').click()
    for (const email of [profile.email, 'manual@example.com']) {
      if (email !== profile.email) await page.locator('#email').fill(email)
      await askWithinScope(page, '只帮我填邮箱')
      assert.equal(await page.locator('#email').inputValue(), email)
      for (const key of ['title', 'tax']) assert.equal(await page.locator('#' + key).inputValue(), '')
      assert.equal(await page.locator('#handover.highlight').count(), 0)
    }
  }))

test('办理范围：指定年月和电子邮件，中途停止再继续仍只补邮箱', () =>
  scenario(async page => {
    await page.goto(new URL('demo.html?chat=1', site).href)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.locator('#talk-text').fill('帮我开2026-10的发票，只填电子邮件地址')
    await page.locator('#talk-send').click()
    await page.locator('#task-bar [data-op=stop]').click()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.locator('[data-op=retry]').click()
    await page.locator('body:not(.busy)').waitFor()
    assert.equal(await page.locator('#month').inputValue(), '10')
    assert.ok(await page.locator('#email').inputValue())
    for (const key of ['title', 'tax']) assert.equal(await page.locator('#' + key).inputValue(), '')
  }))

test('办理范围：只补邮箱完成后回到填写，下一月手填不计入 AI 节时', () =>
  scenario(async page => {
    await page.goto(new URL('demo.html#stage', site).href)
    const board = page.frameLocator('#live-screen')
    await page.locator('[data-page=invoice]').click()
    await askWithinScope(page, '只填接收邮箱地址')
    await status(board, 'filling')
    assert.equal(await page.locator('#tax').inputValue(), '')
    assert.ok(await page.locator('#email').inputValue())
    assert.equal(await board.locator('.lr-trace .is-ai').count(), 1)
    await page.locator('#month').selectOption('10')
    for (const key of ['title', 'tax', 'email']) await page.locator('#' + key).fill(profile[key])
    await page.locator('#confirm').click()
    await status(board, 'converted')
    assert.equal(await board.locator('.lr-trace .is-ai').count(), 0)
    assert.doesNotMatch(await board.locator('.live-saving').innerText(), /\d/)
    assert.equal(await board.locator('.live-rate').innerText(), '50%')
  }))

test('办理范围：仅限邮箱不扩大范围，格式错误不报成功，账单查询仍能读取金额', () =>
  scenario(async page => {
    await page.goto(new URL('demo.html', site).href)
    await askWithinScope(page, '帮我查一下10月账单')
    await page.locator('#talk-log').getByText(/83\s*元/).waitFor()
    await page.locator('#talk-min').click()
    await page.locator('[data-page=invoice]').click()
    await askWithinScope(page, '帮我开票，仅限邮箱')
    assert.ok(await page.locator('#email').inputValue())
    await page.locator('#email').fill('not-an-email')
    await askWithinScope(page, '帮我开票，只要邮箱')
    assert.equal(await page.locator('#email').inputValue(), 'not-an-email')
    assert.doesNotMatch(await page.locator('#handover span').innerText(), /核对指定项目|已填好/)
    for (const key of ['title', 'tax']) assert.equal(await page.locator('#' + key).inputValue(), '')
    await page.locator('#email').fill('')
    await askWithinScope(page, '帮我填好开票信息，我来确认')
    await page.locator('#handover.highlight').waitFor()
    await page.locator('#email').fill('')
    await askWithinScope(page, '帮我填好开票信息，我来提交')
    await page.locator('#handover.highlight').waitFor()
    assert.ok(await page.locator('#confirm').isEnabled())
  }))
