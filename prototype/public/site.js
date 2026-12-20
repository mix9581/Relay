(() => {
  'use strict'
  const one = selector => document.querySelector(selector)
  const all = selector => Array.from(document.querySelectorAll(selector))

  const menu = one('#menu')
  const nav = one('#nav')
  function setMenu(open) {
    menu.setAttribute('aria-expanded', String(open))
    menu.setAttribute('aria-label', open ? '收起导航' : '展开导航')
    menu.querySelector('use').setAttribute('href', open ? '#i-x' : '#i-menu')
    nav.classList.toggle('open', open)
    if (open) nav.querySelector('a').focus()
  }
  menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')))
  document.addEventListener('click', e => {
    if (!menu.contains(e.target)) setMenu(false)
  })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      setMenu(false)
      menu.focus()
    }
  })
  document.addEventListener('focusin', e => {
    if (!menu.contains(e.target) && !nav.contains(e.target)) setMenu(false)
  })
  const steps = all('[data-step]')
  const scenes = all('.scene')
  steps.forEach((step, index) => step.addEventListener('click', () => {
    steps.forEach((item, i) => item.setAttribute('aria-pressed', String(i === index)))
    scenes.forEach((scene, i) => { scene.hidden = i !== index })
  }))

  // Same seven-day demo cohort as insights.html, 2026-12-13 to 2026-12-19.
  const groups = [
    {
      label: '畅享套餐 129 元',
      counts: [2197, 846, 700, 571, 282, 262],
      finding: '571 次到达确认页，232 次明确退出',
      suggestion: '在确认页停留至少 30 秒后求助的 243 次里，154 次在问费用与合约。建议在提交前列清首月实付、优惠到期价和生效日。'
    },
    {
      label: '月结发票',
      counts: [1561, 715, 602, 507, 407, 387],
      finding: '189 次填表求助，115 次在问发票发到哪里',
      suggestion: '试着将接收方式移到发票抬头下方，让用户在填写时就能看清寄送渠道和接收地址。'
    },
    {
      label: '账单下载',
      counts: [1320, 561, 517, 466, 422, 412],
      finding: '517 次开始办理，360 次是重复下载',
      suggestion: '将「再次下载」放在账单页首屏，沿用上次选择的账期和格式，同时保留修改入口。'
    }
  ]
  const options = all('[data-case]')
  const titles = ['入口曝光', '点击入口', '开始办理', '到达确认', '本人提交', '核验办成']
  const metrics = titles.map(title => {
    const row = document.createElement('li')
    const name = document.createElement('span')
    const track = document.createElement('span')
    const bar = document.createElement('i')
    const value = document.createElement('b')
    name.textContent = title
    track.append(bar)
    row.append(name, track, value)
    one('#funnel').append(row)
    return { bar, value }
  })
  function choose(index) {
    const group = groups[index]
    const c = group.counts
    const rate = (end, begin) => (c[end] / c[begin] * 100).toFixed(1) + '%'
    options.forEach((item, i) => item.setAttribute('aria-pressed', String(i === index)))
    one('#observation').textContent = group.finding
    one('#suggestion').textContent = group.suggestion
    one('#chart-name').textContent = group.label
    one('#ctr').textContent = rate(1, 0)
    one('#submit').textContent = rate(4, 3)
    one('#success').textContent = rate(5, 2)
    metrics.forEach(({ bar, value }, i) => {
      bar.style.width = rate(i, 0)
      value.textContent = c[i].toLocaleString('zh-CN')
    })
  }
  options.forEach((option, i) => option.addEventListener('click', () => choose(i)))
  choose(0)

  const install = one('#install')
  function guide() {
    one('#copied').textContent = ''
    if (!install.open) install.showModal()
  }
  all('[data-download]').forEach(link => link.addEventListener('click', () => {
    window.setTimeout(guide, 100)
  }))
  one('#instructions').addEventListener('click', guide)
  one('#close').addEventListener('click', () => install.close())
  install.addEventListener('click', event => {
    if (event.target !== install) return
    const box = install.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) install.close()
  })
  one('#copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('chrome://extensions/')
      one('#copied').textContent = '已复制，请粘贴到地址栏。'
    } catch {
      one('#copied').textContent = '请手动复制上方地址。'
    }
  })
})()
