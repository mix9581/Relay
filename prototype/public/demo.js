;(() => {
  'use strict'
  const $ = (q) => document.querySelector(q)
  const $$ = (q) => [...document.querySelectorAll(q)]
  const ic = (name) => '<svg aria-hidden="true" class="ic"><use href="#i-' + name + '"/></svg>'
  const money = (n) => '¥' + n.toFixed(2)
  const narrow = matchMedia('(max-width: 1000px)')
  const compact = () => narrow.matches || document.body.classList.contains('stage')
  const quiet = matchMedia('(prefers-reduced-motion: reduce)')
  const charges = {
    6: [79, 0, 0],
    7: [79, 10, 2],
    8: [79, 0, 6],
    9: [79, 10, 0],
    10: [79, 0, 4],
    11: [79, 10, 7],
  }
  const months = Object.keys(charges).map(Number)
  const reportMonths = [9, 10, 11]
  const total = (m) => charges[m].reduce((sum, v) => sum + v, 0)
  const titles = ['套餐月费', '流量加油包', '国内通话费']
  const profile = window.demoProfile
  const live = window.invoiceDemo
  const tasks = {
    invoice: ['invoice', '开具电子发票'],
    explain: ['receipt', '查看话费变化'],
    batch: ['layers', '汇总三个月账单'],
    plan: ['package', '查询套餐余量'],
  }
  const route = { invoice: 'invoice', explain: 'bill', batch: 'batch', plan: 'plan' }
  const actions = {
    explain: ['打开话费账单', '定位所选账单', '对比各项费用'],
    batch: ['打开报销明细', '核对 9 月账单', '核对 10 月账单', '核对 11 月账单', '合并报销明细'],
    plan: ['打开套餐余量', '定位剩余用量'],
  }
  const initial = () => ({
    view: 'bill',
    month: 11,
    enterprise: profile.read().enterprise,
    logged: true,
    step: -1,
    mode: 'home',
    task: '',
    title: '',
    tax: '',
    email: '',
    draft: '',
    service: newDesk(true),
    months: [],
    downloaded: false,
    issued: [],
    sent: false,
    checked: false,
    manual: new Set(),
    kindChosen: false,
    steps: [],
    trail: [{ event: 'view', view: 'bill', month: 11 }],
  })
  let s = initial()
  let talk
  let generation = 0
  let toastId
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  // Business events only. The chat card never needs the contents of a form or the DOM.
  function beginFlow() {
    s.trail = []
    talk?.beginFlow()
  }
  function record(event, month = s.month) {
    if (!s.logged) return
    const last = s.trail.at(-1)
    if ((last && last.view !== s.view) || ['month', 'submit', 'download'].includes(event)) {
      beginFlow()
    }
    if (['view', 'edit'].includes(event) && last?.event === event && last.view === s.view && last.month === month) return
    s.trail.push({ event, view: s.view, month })
    if (s.trail.length > 12) s.trail.shift()
    talk?.refreshTrail()
  }
  function clearTrail() {
    s.trail = []
    record('view')
  }
  const button = (op, text, cls = 'secondary', attrs = '') =>
    '<button type="button" class="' + cls + '" data-op="' + op + '" ' + attrs + '>' + text + '</button>'
  const rows = (list) =>
    '<dl>' +
    list.map(([key, value]) => '<div><dt>' + key + '</dt><dd>' + value + '</dd></div>').join('') +
    '</dl>'
  const showToast = (text) => {
    clearTimeout(toastId)
    $('#toast').textContent = text
    $('#toast').hidden = false
    toastId = setTimeout(() => {
      $('#toast').hidden = true
    }, 3000)
  }
  function showPanel(open) {
    $('#drawer').hidden = !open
    $('#chat-pin').setAttribute('aria-expanded', String(open && s.mode === 'home'))
    document.body.classList.toggle('opened', open)
    if (open) $('#panel').scrollTop = 0
    if (!open && $('#drawer').contains(document.activeElement)) $('#pin').focus({ preventScroll: true })
  }
  function monthMenu() {
    return (
      '<label class="period"><span>账期</span><select id="month" aria-label="账期">' +
      months
        .slice()
        .reverse()
        .map(
          (m) =>
            '<option value="' + m + '" ' + (m === s.month ? 'selected' : '') + '>2026 年 ' + m + ' 月</option>',
        )
        .join('') +
      '</select></label>'
    )
  }
  function billView() {
    const m = s.month
    const delta = total(m) - total(Math.max(6, m - 1))
    const subtitle =
      m === 6 ? '当期话费已结清' : '较上月' + (delta > 0 ? '增加 ' : '减少 ') + money(Math.abs(delta))
    return `<div class="section-head"><h1>我的账单</h1>${monthMenu()}</div>
      <div class="bill-strip">
        <div class="bill-total"><span>${m} 月应付话费</span><strong>${money(total(m))}</strong>
          <small>${subtitle}</small>
          ${button('issue', '开具电子发票 ' + ic('chevron-right'), 'light')}</div>
        <div class="chart"><div class="section-head"><h3>近半年话费</h3><small>单位 · 元</small></div>
          <div class="bars">${months.map((n) => button('month', '<b>' + total(n) + '</b><i style="--size:' + total(n) + '%"></i><span>' + n + ' 月</span>', 'column', 'data-month="' + n + '" aria-label="' + n + ' 月账单 ' + total(n) + ' 元" aria-pressed="' + (m === n) + '"')).join('')}</div>
        </div>
      </div>
      <div class="sheet" id="fees"><div class="section-head"><h2>费用明细</h2>${button('explain', ic('receipt') + ' 解读账单', 'quiet')}</div>
        <table><thead><tr><th>费用项目</th><th>${m} 月</th><th>${m > 6 ? m - 1 + ' 月' : '上期'}</th><th>变化</th></tr></thead>
          <tbody>${[...titles, '合计']
            .map((name, i) => {
              const now = i === 3 ? total(m) : charges[m][i]
              const before = m === 6 ? null : i === 3 ? total(m - 1) : charges[m - 1][i]
              const diff = now - before
              return (
                '<tr><th scope="row">' +
                name +
                '</th><td>' +
                money(now) +
                '</td><td>' +
                (before === null ? '暂无' : money(before)) +
                '</td><td class="' +
                (diff > 0 && before !== null ? 'increase' : '') +
                '">' +
                (before === null ? '暂无' : !diff ? '持平' : (diff > 0 ? '+' : '−') + money(Math.abs(diff))) +
                '</td></tr>'
              )
            })
            .join('')}</tbody></table>
      </div>
      <div class="under"><span>${ic('circle-check')} 本期费用已结清</span>${button('open-service', '在线客服 ' + ic('chevron-right'), 'quiet')}</div>`
  }
  function invoiceView() {
    const issued = s.issued.includes(s.month)
    return `<div class="section-head"><h1>月结电子发票</h1>${monthMenu()}</div>
      <div class="invoice-total" id="amount"><span>可开票金额</span><b>${issued ? '已模拟开具' : money(total(s.month))}</b><small>${s.month} 月话费账单</small></div>
      ${
        issued
          ? '<section class="outcome">' +
            ic('circle-check') +
            '<h2>已完成模拟开票</h2><p>你已确认 ' +
            s.month +
            ' 月的 ' +
            money(total(s.month)) +
            ' 发票。体验结束，没有实际开票或发送邮件。</p>' +
            button('batch', '整理报销明细', 'primary') +
            '</section>'
          : `<div class="sheet form-sheet">
          <div class="section-head"><h2>核对开票信息</h2>${button('autofill', ic('team') + ' 帮我办', 'quiet')}</div>
          <form id="invoice-form" autocomplete="off">
            <fieldset><legend>抬头类型</legend><label><input type="radio" name="kind" value="enterprise" ${s.enterprise ? 'checked' : ''}>企业</label>
              <label><input type="radio" name="kind" value="personal" ${s.enterprise ? '' : 'checked'}>个人</label></fieldset>
            <label>发票抬头<input id="title" maxlength="44" placeholder="填写示例抬头" required></label>
            ${s.enterprise ? '<label>纳税人识别号<input id="tax" minlength="15" maxlength="20" placeholder="请使用示例识别号" required></label>' : ''}
            <label>接收邮箱<input id="email" type="email" maxlength="65" placeholder="finance@example.com" required></label>
            <div class="handover" id="handover">
              <span>${ic('shield-check')} ${s.checked ? '已填好，请核对后亲自确认。' : '模拟开票，不会提交真实申请。'}</span>
              <button id="confirm" type="submit" class="primary">确认模拟开票</button>
            </div>
          </form>
        </div>`
      }
    `
  }
  function batchView() {
    const selection = reportMonths
    const sum = s.months.reduce((acc, m) => acc + total(m), 0)
    return `<div class="section-head"><h1>报销明细</h1><span class="muted">2026 年 9 至 11 月</span></div>
      <div class="sheet"><div class="section-head"><h2>按月核对</h2>${button('batch', '帮我整理 ' + ic('arrow-right'), 'quiet')}</div>
      <table><thead><tr><th>账期</th><th>话费</th><th>状态</th><th>纳入报销</th></tr></thead>
      <tbody>${selection.map((m) => `<tr id="m${m}"><th scope="row">${m} 月</th><td>${money(total(m))}</td><td>已结清</td><td><input type="checkbox" data-include="${m}" aria-label="报销 ${m} 月账单" ${s.months.includes(m) ? 'checked' : ''}></td></tr>`).join('')}</tbody></table>
      <div class="summary" id="summary"><span>${s.months.length ? '已选 '+s.months.length+' 个月，合计 <b>'+money(sum)+'</b>' : '点「帮我办」下载三个月明细，也可先勾选账期。'}</span>${button('save', ic('download') + ' 下载明细', 'primary', s.months.length ? '' : 'disabled')}</div>
      </div><p class="note">下载的是演示数据表格（CSV），可用于核对费用，不能作为报销凭证。</p>`
  }
  function planView() {
    return `<div class="section-head"><h1>套餐余量</h1><span class="muted">2026 年 12 月</span></div>
      <div class="sheet" id="meters"><h2>畅享套餐 · 79 元/月</h2>
        <label class="meter">国内通用流量 <b>剩余 12.6 GB / 30 GB</b><meter max="30" value="12.6"></meter></label>
        <label class="meter">国内通话时长 <b>剩余 226 分钟 / 300 分钟</b><meter max="300" value="226"></meter></label>
      </div><div class="sheet" id="balance"><h2>话费余额</h2>${rows([
        ['账户预存款', '¥203.00'],
        ['本月已用', '¥74.40'],
        ['可用余额', '¥128.60'],
      ])}</div>`
  }
  const robotReplies = [
    '您好，我是晴海智能客服。',
    '查话费、开发票都能自助办理。请先描述您的问题。',
    '当前咨询人数较多，您确定要转人工吗？',
  ]
  const queueSeconds = 4
  function newDesk(open) {
    return { open, phase: open ? 'bot' : 'offline', count: 0, assistant: null, timer: null, seconds: 0 }
  }
  function serviceChat() {
    const { count, phase, assistant } = s.service
    let lines = '<p>' + robotReplies[0] + '</p>'
    for (let i = 1; i <= count; i++) {
      lines += '<p class="transfer-request">转人工</p>'
      if (i === count && phase === 'replying') {
        lines += '<div class="service-typing" role="status">对方正在输入<span>…</span></div>'
      } else if (i < robotReplies.length) {
        lines += '<p>' + robotReplies[i] + '</p>'
      } else {
        const link = phase === 'link'
          ? '<a href="#service-queue" id="transfer-link">转人工</a>'
          : '<span class="used-link">转人工</span>'
        lines += '<p>请点击 ' + link + ' 进入排队。</p>'
      }
    }
    if (phase === 'connected') {
      lines += '<div class="agent-arrived">' + ic('circle-check') + ' 人工客服已接入</div>' +
        '<p id="service-agent"><b>客服小晴</b>您好，请问有什么可以帮您？</p>'
    }
    return `<div class="service-chat ${phase}${assistant ? ' assisted' : ''}" tabindex="0" role="log"
      aria-label="本次客服对话">${lines}</div>`
  }
  function serviceControls() {
    const { count, phase, seconds, assistant } = s.service
    const cancel = button('cancel-transfer', '取消转接', 'quiet')
    if (phase === 'queue') {
      return `<div id="service-queue" role="status">
        <div class="queue-line">
          <div>${ic('person')}<span>正在排队，前方还有 <b>1</b> 人</span></div>${cancel}
        </div>
        <div class="queue-track" aria-hidden="true"><i style="--wait:${queueSeconds}s;--elapsed:${queueSeconds - seconds}s"></i></div>
        <div class="queue-eta">预计等待 <strong id="wait-seconds">${seconds}</strong> 秒，请不要离开当前页面</div>
      </div>`
    }
    if (assistant) {
      const update = phase === 'link' ? '正在点击「转人工」链接' : '正在发送「转人工」 · ' + count + ' / 3'
      return `<div class="service-choices"><small role="status">${ic('team')} ${update}</small>${cancel}</div>`
    }
    if (phase === 'link') {
      return '<div class="service-choices"><small>请点击对话中的蓝色链接申请转接</small></div>'
    }
    return `<div class="service-choices">
      ${button('transfer', '转人工', 'secondary', phase === 'replying' ? 'disabled' : '')}
      <small>${ic('team')} 点「帮我办」可一键转人工</small>
    </div>`
  }
  function serviceContent() {
    const { phase, open, assistant } = s.service
    if (s.sent) return `<div class="outcome">${ic('circle-check')}<h3>已模拟发送</h3>
      <p>本次体验已结束，没有向真实客服发送消息。</p>${button('restart-service', '再次体验')}</div>`
    if (open && phase !== 'connected') return serviceChat() + serviceControls()
    const summary = assistant && open ? [
      assistant.requests ? '帮我办已代发 ' + assistant.requests + ' 次「转人工」' : '',
      assistant.clicked ? (assistant.requests ? '并点击转接链接' : '帮我办已代点转接链接') : '',
    ].filter(Boolean).join('，') : ''
    const response = open ? serviceChat() :
      '<div class="service-result"><p id="service-offline"><b>人工客服已下班</b>请先留言，客服会在下一个服务时段处理。</p></div>'
    return `${response}
      ${summary ? '<div class="transfer-summary">' + ic('team') + summary + '</div>' : ''}
      <label class="service-editor">${open ? '咨询内容' : '给客服留言'}
        <textarea id="draft" placeholder="请勿输入真实个人信息" maxlength="400" rows="3"></textarea>
      </label>
      <div class="under">${button('copy', '复制草稿', 'secondary')}
        ${button('send', open ? '模拟发送' : '模拟留言', 'primary', 'id="send"')}</div>`
  }
  function supportView() {
    const { open, phase } = s.service
    const name = !open || phase === 'connected' ? '晴海人工客服' : phase === 'queue' ? '等待人工接入' : '晴海智能客服'
    return `<div class="section-head service-title"><h1>在线客服</h1>
        <label class="period"><span>模拟时间</span>
          <select id="service-hours" aria-label="模拟时间">
            <option value="open" ${open ? 'selected' : ''}>10:30</option>
            <option value="closed" ${open ? '' : 'selected'}>20:30</option>
          </select>
        </label>
      </div>
      <div class="sheet support">
        <div class="service-head">
          <i>${ic('headset')}</i>
          <div><h2>${name}<small>模拟</small></h2>
            <small>人工服务时间 08:00–18:00</small>
          </div>
          ${s.sent ? '' : button('restart-service', ic('rotate-ccw') + ' 重来', 'quiet')}
        </div>
        ${serviceContent()}
      </div>`
  }
  const pages = { bill: billView, invoice: invoiceView, batch: batchView, plan: planView, support: supportView }
  function paintPage() {
    talk?.refresh()
    $('#phone').textContent = s.logged ? maskedPhone() : '访客'
    $('#logout').textContent = s.logged ? '退出登录' : '模拟登录'
    $$('[data-page]').forEach((tab) =>
      tab.setAttribute('aria-current', tab.dataset.page === s.view ? 'page' : 'false'),
    )
    $('#page').innerHTML = s.logged
      ? pages[s.view]()
      : `<div class="outcome">${ic('log-in')}<h1>已退出模拟账户</h1><p>重新体验无需手机号或验证码。</p>${button('login', '模拟登录', 'primary')}</div>`
    for (const id of ['title', 'tax', 'email', 'draft']) {
      const field = $('#' + id)
      if (field) field.value = s[id]
    }
    const thread = $('.service-chat')
    if (thread) thread.scrollTop = thread.scrollHeight
  }

  function maskedPhone() {
    const phone = profile.read().phone.replace(/\D/g, '')
    return phone.length === 11 ? phone.slice(0, 3) + ' •••• ' + phone.slice(-4) : '模拟账户'
  }
  function suggest(id) {
    const [img, label] = tasks[id]
    return button(
      'task',
      '<i>' + ic(img) + '</i><b>' + label + '</b>' + ic('chevron-right'),
      'suggest ' + id,
      'data-task="' + id + '"',
    )
  }
  function billChange(m) {
    const prev = total(Math.max(m - 1, 6))
    const delta = total(m) - prev
    const difference = m === 6 ? '' : '比 ' + (m - 1) + ' 月' + (delta > 0 ? '多了 ' : '少了 ') + Math.abs(delta) + ' 元'
    const note = difference ? m + ' 月' + difference : '本月共 ' + money(total(m)) + '，没有更早的账单可比较。'
    const items = titles
      .map((t, i) => [t, charges[m][i] - (charges[m - 1] || charges[m])[i]])
      .filter(([, d]) => d !== 0)
    const copy =
      m === 6
        ? '请看本月费用明细。'
        : items.map(([name, d]) => name + (d > 0 ? '多了 ' : '少了 ') + Math.abs(d) + ' 元').join('，') +
          '。'
    return { note, copy, difference }
  }
  function billResult() {
    const { note, copy } = billChange(s.month)
    return (
      '<div class="end-icon">' +
      ic('check') +
      '</div><h3>' +
      note +
      '</h3><p>' +
      copy +
      '</p>' +
      button('locate', '查看明细 ' + ic('arrow-right'), 'primary wide')
    )
  }
  function focusInPanel(selector) {
    const field = $('#panel ' + selector)
    if (!field || $('#drawer').hidden) return
    field.focus({ preventScroll: true })
    const inner = $('#panel')
    if (field.offsetTop + field.offsetHeight > inner.clientHeight) {
      inner.scrollTop += Math.max(
        0,
        field.getBoundingClientRect().bottom - inner.getBoundingClientRect().bottom + 4,
      )
    }
  }
  function paintPanel() {
    const busy = s.mode === 'running'
    const shortcuts = s.mode === 'home'
    $('#drawer .cap').hidden = shortcuts
    $('#drawer').setAttribute('aria-label', shortcuts ? '快捷操作' : '帮我办助手')
    if (s.mode === 'ready') {
      $('#panel').innerHTML = billResult()
    } else if (s.mode === 'stopped') {
      $('#panel').innerHTML =
        '<h3>已停止办理</h3><p>已填内容保留在当前页面，没有提交。</p>' +
        button('retry', '继续办理', 'primary wide')
    } else if (!busy) {
      $('#panel').innerHTML =
        '<div class="tasks">' + ['invoice', 'explain', 'batch'].map(suggest).join('') + '</div>'
    }
    $('#panel').scrollTop = 0
    $('#task-bar').hidden = !busy
    $('.portal').inert = busy
    document.body.classList.toggle('busy', busy)
    $('#running').textContent = busy ? s.steps[s.step].label : ''
    updatePin()
  }
  function updatePin() {
    const labels = {
      invoice: s.issued.includes(s.month) ? '本月已开票，请换账期' : '预填开票资料',
      bill: '解读 ' + s.month + ' 月账单',
      batch: s.months.length ? '下载所选账单' : '下载近三个月账单',
      support: !s.service.open ? '帮我留言' : s.service.phase === 'queue' ? '正在排队' :
        s.service.phase === 'connected' && !s.sent ? '核对咨询草稿' : '一键转人工',
      plan: '查询套餐余量',
    }
    const label = s.logged ? labels[s.view] : '请先模拟登录'
    $('#pin').dataset.tip = label
    $('#pin-action').textContent = label
  }
  function clearGuide() {
    $$('.highlight').forEach((n) => n.classList.remove('highlight'))
    $('#pointer').hidden = true
  }
  function scrollToTarget(el) {
    const r = el.getBoundingClientRect()
    const offset = compact() && s.mode === 'running' ? 128 : 84
    if (r.top < offset || r.bottom > innerHeight - 32) {
      const y = scrollY + r.top - Math.max(offset, (innerHeight - r.height) * 0.42)
      window.scrollTo({ top: Math.max(0, y), behavior: 'instant' })
    }
  }
  function pointAt(el, animate) {
    if (!el) return
    $$('.highlight').forEach((n) => n.classList.remove('highlight'))
    el.classList.add('highlight')
    scrollToTarget(el)
    const r = el.getBoundingClientRect()
    const ptr = $('#pointer')
    ptr.hidden = !animate
    ptr.style.transform =
      'translate3d(' +
      Math.max(6, Math.min(r.right - 22, innerWidth - 74)) +
      'px,' +
      Math.min(innerHeight - 60, r.top + Math.min(65, r.height * 0.68)) +
      'px,0)'
  }
  function stop() {
    if (s.mode !== 'running') return
    generation++
    clearGuide()
    s.steps = []
    if (s.task === 'invoice' && invoiceOpen()) live.mark('stopped')
    s.mode = 'stopped'
    paintPanel()
    showPanel(true)
    focusInPanel('[data-op=retry]')
  }
  function reset() {
    clearTimeout(s.service.timer)
    generation++
    talk.reset()
    clearGuide()
    profile.reset()
    live.reset()
    s = initial()
    document.dispatchEvent(new CustomEvent('rail-reset'))
    paintPage()
    paintPanel()
    showPanel(false)
    window.scrollTo(0, 0)
    showToast('体验已重置')
  }
  function locate() {
    if (compact()) showPanel(false)
    const ids = {
      explain: 'fees',
      invoice: 'handover',
      batch: 'summary',
      plan: 'meters',
      balance: 'balance',
    }
    const target = $('#' + ids[s.task])
    pointAt(target, false)
    if (target?.tagName === 'TEXTAREA') target.focus({ preventScroll: true })
  }
  function signInHint() {
    showPanel(false)
    showToast('请先点击「模拟登录」，无需真实账户')
    pointAt($('#page [data-op="login"]'), false)
  }
  function draft(m) {
    const diff = total(m) - total(Math.max(6, m - 1))
    return (
      '你好，我的 ' +
      m +
      ' 月话费为 ' +
      total(m) +
      ' 元' +
      (diff > 0 ? '，比上月多了 ' + diff + ' 元' : '') +
      '。能帮我核对一下流量加油包和通话费的计费依据吗？谢谢。'
    )
  }
  function resetDesk(open = s.service.open) {
    clearTimeout(s.service.timer)
    s.service = newDesk(open)
    s.sent = false
    s.draft = ''
  }
  function restartService(open = s.service.open, savedDraft = '') {
    beginFlow()
    resetDesk(open)
    s.draft = savedDraft
    record('view')
    page('support')
  }
  // At most one scheduled turn per desk. Replacing the desk invalidates old replies and queue ticks.
  function afterService(delay, next) {
    const desk = s.service
    clearTimeout(desk.timer)
    desk.timer = setTimeout(() => {
      if (desk === s.service && s.logged && !s.sent && s.view === 'support') next()
    }, delay)
  }
  function showService() {
    const focused = document.activeElement
    const restore = focused.closest('.sheet.support') && focused.dataset.op
    paintPage()
    updatePin()
    if (restore) $('.sheet.support [data-op="' + restore + '"]')?.focus({ preventScroll: true })
  }
  function prepareConsultation({ subject, month }) {
    if (s.draft.trim()) return
    s.draft = subject === 'invoice' ? '你好，我想咨询 ' + month + ' 月话费发票的开具和接收方式。' :
      subject === 'plan' ? '你好，我想核对 12 月套餐余量和流量包的使用情况。' :
      subject === 'batch' ? '你好，我想咨询如何获取 9 至 11 月的报销凭证。' : draft(month)
    record('draft')
  }
  function queueTick() {
    const desk = s.service
    if (desk.phase !== 'queue') return
    desk.seconds--
    if (desk.seconds > 0) {
      $('#wait-seconds').textContent = desk.seconds
      afterService(1000, queueTick)
      return
    }
    desk.phase = 'connected'
    record('connected')
    if (desk.assistant) prepareConsultation(desk.assistant)
    showService()
    if (desk.assistant) pointAt($('#draft'), false)
    scrollToTarget($('#service-agent'))
  }
  function joinQueue(automated = false) {
    const desk = s.service
    if (s.view !== 'support' || desk.phase !== 'link') return
    if (desk.assistant) desk.assistant.clicked = automated
    desk.phase = 'queue'
    desk.seconds = queueSeconds
    record('queue')
    showService()
    scrollToTarget($('#service-queue'))
    afterService(1000, queueTick)
  }
  function sendTransfer() {
    const desk = s.service
    if (desk.phase !== 'bot') return
    desk.count++
    desk.phase = 'replying'
    record('transfer')
    showService()
    afterService(400, () => {
      const linkReady = desk.count === robotReplies.length
      desk.phase = linkReady ? 'link' : 'bot'
      showService()
      if (desk.assistant) {
        if (linkReady) afterService(1100, () => joinQueue(true))
        else afterService(620, sendTransfer)
      } else if (document.activeElement === document.body) {
        $(linkReady ? '#transfer-link' : '[data-op=transfer]').focus({ preventScroll: true })
      }
    })
  }
  function transferToAgent(shortcut, month = s.month) {
    if (!s.logged) return signInHint()
    const subject = s.view
    talk.minimize()
    if (subject !== 'support') page('support', s.month, true)
    else if (s.sent) restartService()
    const desk = s.service
    if (!shortcut) return sendTransfer()
    if (desk.phase === 'queue') return '正在排队，无需重复申请。'
    if (desk.phase === 'connected' || desk.phase === 'offline') {
      prepareConsultation({ subject, month })
      showService()
      pointAt($('#draft'), false)
      return (desk.open ? '模拟人工客服已接入。' : '当前不在服务时间，可以先留言。') + '请核对草稿后自行发送。'
    }
    if (desk.assistant) return '正在为你转接，请稍候。'
    desk.assistant = { subject, month, requests: robotReplies.length - desk.count }
    record('direct')
    if (desk.phase === 'bot') sendTransfer()
    else if (desk.phase === 'link') joinQueue(true)
    else showService()
    scrollToTarget($('.sheet.support'))
    return '正在帮你申请转人工。接入后，请核对咨询内容再自行发送。'
  }
  // A saved tax ID must never be paired with a different company, or vice versa.
  function differentCompany() {
    if (!s.enterprise) return false
    const info = profile.read()
    return ['title', 'tax'].some(key => s[key].trim() && s[key].trim() !== info[key].trim())
  }
  function invoiceSteps(only) {
    const info = profile.read()
    const fields = [
      ['title', s.enterprise ? info.title : info.name, s.enterprise ? 'aiTitle' : 'aiName', '发票抬头'],
      ...(s.enterprise ? [['tax', info.tax, 'aiTax', '纳税人识别号']] : []),
      ['email', info.email, 'aiEmail', '接收邮箱'],
    ]
    const steps = []
    if (s.view !== 'invoice') {
      steps.push({
        label: '打开电子发票',
        target: '[data-page=invoice]',
        apply() {
          live.mark('help')
          switchView('invoice')
          record('view')
          paintPage()
          live.mark('aiOpen')
        },
      })
      steps.push({ label: '选择 ' + s.month + ' 月账期', target: '#month', apply: () => live.mark('aiMonth') })
    }
    if (fields.some(([key]) => s[key])) live.mark('retained')
    for (const [key, value, event, name] of fields) {
      if (only && !only.includes(key)) continue
      if (s[key].trim() || !value) continue
      steps.push({
        label: '填写' + name,
        target: '#' + key,
        apply() {
          if (s[key].trim() || $('#' + key).value.trim()) return
          s[key] = value
          $('#' + key).value = value
          live.mark(event)
        },
      })
    }
    return steps
  }
  function otherSteps(task) {
    const targets = {
      explain: ['', '[data-month="' + s.month + '"]', '#fees'],
      batch: ['', '#m9', '#m10', '#m11', '#summary'],
      plan: ['', '#meters'],
    }
    return actions[task].map((label, i) => ({
      label,
      target: i ? targets[task][i] : '[data-page="' + route[task] + '"]',
      apply() {
        if (!i) {
          if (invoiceOpen()) {
            live.mark('exit')
            clearForm()
          }
          switchView(route[task])
          record('view')
          if (task === 'batch') {
            s.months = []
            s.downloaded = false
          }
          paintPage()
        } else if (task === 'batch' && i < 4) {
          s.months.push(i + 8)
          paintPage()
        }
      },
    }))
  }
  async function start(task, only) {
    if (!s.logged) return signInHint()
    if (s.mode === 'running' || !Object.hasOwn(tasks, task)) return
    talk.minimize()
    showPanel(false)
    if (task === 'invoice' && s.issued.includes(s.month)) {
      page('invoice')
      return showToast('该月已模拟开票，可换一个账期')
    }
    const needsCompany = !only || only.some(key => key === 'title' || key === 'tax')
    if (task === 'invoice' && needsCompany && differentCompany() && (!s.title.trim() || !s.tax.trim())) {
      if (!invoiceOpen()) page('invoice')
      const message = '抬头或税号与个人资料不符，请核对后手动补齐。'
      $('#handover span').textContent = message
      pointAt(!s.title.trim() ? $('#title') : $('#tax'), false)
      showToast(message)
      return
    }
    const run = ++generation
    clearGuide()
    const inForm = task === 'invoice' && invoiceOpen()
    record('help')
    if (inForm) live.mark('assist')
    Object.assign(s, { mode: 'running', task, only, step: 0 })
    s.steps = task === 'invoice' ? invoiceSteps(only) : otherSteps(task)
    for (const [i, step] of s.steps.entries()) {
      s.step = i
      paintPanel()
      if (!inForm) {
        pointAt($(step.target), true)
        await sleep(quiet.matches ? 65 : 370)
        if (run !== generation) return
      }
      step.apply()
      pointAt($(step.target), !inForm)
      await sleep(inForm ? (quiet.matches ? 110 : 155) : quiet.matches ? 55 : 315)
      if (run !== generation) return
    }
    s.steps = []
    clearGuide()
    if (task === 'invoice') {
      s.mode = 'home'
      paintPanel()
      const problem = firstProblem()
      if (only && problem && !only.includes(problem.id)) {
        s.checked = false
        const missing = firstProblem(only)
        if (missing?.value.trim()) return needsInfo(missing)
        live.mark(missing ? 'missing' : 'scoped')
        if (!missing) record('fill')
        const message = missing ? '指定项目缺少资料，其他内容已保留。' : '已核对指定项目，其他内容未改动。'
        $('#handover span').textContent = message
        showToast(message)
        return
      }
      if (problem) return needsInfo(problem)
      s.checked = true
      record('fill')
      paintPage()
      live.mark('review')
      locate()
      return
    }
    if (task !== 'explain') record('detail')
    s.mode = s.task === 'explain' ? 'ready' : 'home'
    paintPanel()
    locate()
    if (task === 'explain') {
      showPanel(true)
      focusInPanel('[data-op=locate]')
    } else {
      showToast(
        { batch: '已汇总三张账单，可下载明细', plan: '已定位套餐余量' }[
          task
        ],
      )
    }
  }
  function exportBatch() {
    if (!s.months.length) return
    const list = [
      '账期,套餐月费,流量加油包,国内通话费,合计（元）',
      ...s.months.map((m) => ['2026 年 ' + m + ' 月', ...charges[m], total(m)].join(',')),
    ]
    const sums = titles.map((_, i) => s.months.reduce((n, m) => n + charges[m][i], 0))
    list.push(['合计', ...sums, sums.reduce((a, b) => a + b, 0)].join(','))
    const link = document.createElement('a')
    const url = URL.createObjectURL(
      new Blob(['\uFEFF' + list.join('\r\n')], { type: 'text/csv;charset=utf-8' }),
    )
    link.href = url
    link.download = '晴海通信-模拟报销明细.csv'
    link.click()
    s.downloaded = true
    record('download')
    talk.refresh()
    setTimeout(() => URL.revokeObjectURL(url), 15000)
    showToast('已生成模拟明细，共 ' + s.months.length + ' 个月')
  }
  async function copyDraft() {
    const el = $('#draft')
    if (!el?.value.trim()) return showToast('请先填写咨询内容')
    try {
      await navigator.clipboard.writeText(el.value)
      showToast('已复制客服草稿')
    } catch {
      el.select()
      showToast('已选中，请手动复制')
    }
  }
  function complete() {
    generation++
    clearGuide()
    if (s.view === 'invoice') {
      if (s.issued.includes(s.month)) return
      live.mark('review')
      live.mark('submit')
      s.issued.push(s.month)
      clearForm()
    } else {
      if (s.view !== 'support' || !['connected', 'offline'].includes(s.service.phase) || s.sent) return
      if (!s.draft.trim()) return showToast('请先填写咨询内容')
      s.sent = true
      s.draft = ''
    }
    record('submit')
    s.mode = 'home'
    paintPage()
    paintPanel()
    showPanel(false)
    scrollToTarget($('.outcome'))
    if (s.view === 'invoice') live.mark('done')
  }
  function clearForm() {
    s.title = s.tax = s.email = ''
    s.manual.clear()
    s.kindChosen = false
    s.enterprise = profile.read().enterprise
    s.checked = false
  }
  function invoiceOpen() {
    return s.logged && s.view === 'invoice' && !s.issued.includes(s.month)
  }
  function firstProblem(keys = ['title', 'tax', 'email']) {
    return keys
      .map((id) => $('#' + id))
      .find(
        (el) =>
          el && (!el.value.trim() || !el.validity.valid || (el.id === 'tax' && el.value.trim().length < 15)),
      )
  }
  const errors = { title: 'badTitle', tax: 'badTax', email: 'badEmail' }
  function needsInfo(field) {
    live.mark(errors[field.id])
    pointAt(field, false)
    field.focus({ preventScroll: true })
    showToast('请补全高亮项，或点头像完善预填资料')
  }
  // A shortcut may be stopped before it navigates. Keep the queue alive until the view changes.
  function switchView(view) {
    if (s.view !== view && (view === 'support' || s.view === 'support')) resetDesk()
    s.view = view
  }
  function page(view, month = s.month, keepInvoiceDraft = false) {
    const already = invoiceOpen()
    const previous = s.view
    clearGuide()
    s.mode = 'home'
    switchView(view)
    const changed = month !== s.month
    if (changed) clearForm()
    s.month = month
    if (previous !== view) record('view')
    else if (changed) record('month')
    if (already && !invoiceOpen()) {
      live.mark('exit')
      if (!keepInvoiceDraft) clearForm()
    } else if (invoiceOpen()) {
      if (!already) live.mark('enter')
      else if (changed) live.mark('period')
    }
    showPanel(false)
    paintPage()
    paintPanel()
    if (invoiceOpen() && !firstProblem()) live.mark('review')
  }
  function openMenu() {
    if (s.mode === 'running') return
    if (!$('#drawer').hidden && s.mode === 'home') return showPanel(false)
    s.mode = 'home'
    clearGuide()
    paintPanel()
    showPanel(true)
    focusInPanel('[data-task=invoice]')
  }
  function direct() {
    if (s.mode === 'running') return
    talk.minimize()
    showPanel(false)
    if (!s.logged) return signInHint()
    clearGuide()
    if (s.view === 'support') return transferToAgent(true)
    if (s.view === 'invoice') {
      if (!invoiceOpen()) return showToast('该月已模拟开票，可换一个账期')
      if (s.checked && !firstProblem()) return pointAt($('#handover'), false)
      return start('invoice')
    }
    // Act on the page already in front of the user. Only the list icon opens choices.
    s.task = s.view === 'bill' ? 'explain' : s.view
    s.mode = s.task === 'explain' ? 'ready' : 'home'
    record('help')
    if (s.view === 'batch') {
      if (!s.months.length) s.months = [...reportMonths]
      paintPage()
      exportBatch()
    } else if (s.view === 'plan') {
      record('detail')
      showToast('剩余流量 12.6 GB，通话 226 分钟')
    }
    paintPanel()
    if (s.view === 'bill') {
      showPanel(true)
      focusInPanel('[data-op=locate]')
      return
    }
    locate()
  }
  $('#pin').addEventListener('click', direct)
  $('#chat-pin').addEventListener('click', openMenu)
  $('#profile-pin').addEventListener('click', () => showPanel(false))
  document.addEventListener('profile-change', () => {
    const info = profile.read()
    const wasEnterprise = s.enterprise
    const cleared = !info.title && !info.tax && !info.name && !info.email && !info.phone && !info.identity
    if (cleared) clearForm()
    else {
      if (!s.kindChosen && !s.manual.has('title') && !s.manual.has('tax') && info.enterprise !== s.enterprise) {
        s.enterprise = info.enterprise
      }
      for (const key of ['title', 'tax', 'email']) {
        const value = key === 'title' && !s.enterprise ? info.name : info[key]
        if (!s.manual.has(key) && s[key] !== value) s[key] = ''
      }
    }
    if (invoiceOpen()) {
      s.checked = s.checked && wasEnterprise === s.enterprise &&
        !!s.title.trim() && !!s.email.trim() && (!s.enterprise || !!s.tax.trim())
      s.mode = 'home'
      clearGuide()
      live.mark(wasEnterprise !== s.enterprise ? 'kind' : 'profile')
    }
    paintPage()
    if (invoiceOpen() && !firstProblem()) live.mark('review')
    paintPanel()
    if (!cleared) showToast('资料已保存，点「帮我办」即可预填')
  })
  document.addEventListener('rail-drag', () => showPanel(false))
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.isComposing || $('#profile-dialog').open) return
    if (!$('#talk').hidden) return talk.back()
    if (s.mode === 'running') return stop()
    const trigger = $('#chat-pin').getAttribute('aria-expanded') === 'true' ? $('#chat-pin') : $('#pin')
    showPanel(false)
    clearGuide()
    trigger.focus({ preventScroll: true })
  })
  narrow.addEventListener('change', () => showPanel(false))
  document.addEventListener('stage-change', () => showPanel(false))
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#drawer,#rail') && !$('#drawer').hidden) showPanel(false)
    if (e.target.closest('#transfer-link')) {
      e.preventDefault()
      if (s.mode !== 'running') joinQueue()
      return
    }
    const btn = e.target.closest('button')
    if (!btn) return
    const op = btn.dataset.op
    if (op === 'reset') return reset()
    if (op === 'close') return showPanel(false)
    if (op === 'stop') return stop()
    if (s.mode === 'running') return
    if (btn.dataset.page) return page(btn.dataset.page, s.month, btn.dataset.page === 'support')
    switch (op) {
      case 'month':
        return page('bill', Number(btn.dataset.month))
      case 'issue':
        return page('invoice')
      case 'locate':
        record('detail')
        return locate()
      case 'task':
        return start(btn.dataset.task)
      case 'retry':
        return start(s.task, s.only)
      case 'open-service':
        return page('support')
      case 'transfer':
        return transferToAgent(false)
      case 'cancel-transfer':
        return restartService(s.service.open, s.draft)
      case 'restart-service':
        return restartService()
      case 'autofill':
        return start('invoice')
      case 'explain':
      case 'batch':
      case 'plan':
        return start(op)
      case 'save':
        return exportBatch()
      case 'copy':
        return copyDraft()
      case 'send':
        return complete()
      case 'login': {
        clearTimeout(s.service.timer)
        talk.reset()
        const logged = !s.logged
        if (invoiceOpen()) live.mark('exit')
        profile.reset()
        s = initial()
        s.logged = logged
        page('bill')
        return showToast(logged ? '已登录模拟账户' : '已退出并清空本次资料')
      }
    }
  })
  const focusCodes = { title: 'focusTitle', tax: 'focusTax', email: 'focusEmail' }
  $('#page').addEventListener('focusin', (e) => {
    if (invoiceOpen() && Object.hasOwn(focusCodes, e.target.id)) live.mark(focusCodes[e.target.id])
  })
  $('#page').addEventListener('input', (e) => {
    const el = e.target
    if (el.id === 'draft') {
      record('edit')
      s.draft = el.value
      updatePin()
    }
    if (!['title', 'tax', 'email'].includes(el.id)) return
    record('edit')
    clearGuide()
    s[el.id] = el.value
    if (el.value.trim()) s.manual.add(el.id)
    else s.manual.delete(el.id)
    if (s.enterprise && ['title', 'tax'].includes(el.id) && differentCompany()) {
      const other = el.id === 'title' ? 'tax' : 'title'
      if (!s.manual.has(other) && s[other]) {
        s[other] = ''
        $('#' + other).value = ''
      }
    }
    live.mark(el.id)
    s.checked = !firstProblem()
    $('#handover span').textContent = s.checked ? '资料已填好，请核对后亲自确认。' : '请补全开票信息。'
  })
  $('#page').addEventListener('focusout', (e) => {
    if (
      s.mode !== 'running' &&
      invoiceOpen() &&
      ['title', 'tax', 'email'].includes(e.target.id) &&
      !firstProblem()
    )
      live.mark('review')
  })
  $('#page').addEventListener('change', (e) => {
    const field = e.target
    if (field.id === 'service-hours') {
      restartService(field.value === 'open', s.draft)
      $('#service-hours').focus({ preventScroll: true })
      return
    }
    if (field.id === 'month') {
      page(s.view, Number(field.value))
      $('#month').focus({ preventScroll: true })
      return
    }
    if (field.name === 'kind') {
      record('edit')
      s.enterprise = field.value === 'enterprise'
      s.kindChosen = true
      s.title = s.tax = ''
      s.checked = false
      s.manual.delete('title')
      s.manual.delete('tax')
      clearGuide()
      live.mark('kind')
      paintPage()
      $('[name=kind]:checked').focus({ preventScroll: true })
    }
    if (field.dataset.include) {
      const value = Number(field.dataset.include)
      if (s.downloaded) beginFlow()
      s.downloaded = false
      record('edit', value)
      s.months = field.checked
        ? [...s.months, value].sort((a, b) => a - b)
        : s.months.filter((m) => m !== value)
      s.mode = 'home'
      paintPanel()
      paintPage()
      $('[data-include="' + value + '"]').focus({ preventScroll: true })
    }
  })
  $('#page').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && e.target.matches('#invoice-form input')) {
      e.preventDefault()
      $('#confirm').focus()
    }
  })
  $('#page').addEventListener(
    'invalid',
    (e) => {
      if (e.target === firstProblem()) live.mark(errors[e.target.id])
    },
    true,
  )
  $('#page').addEventListener('submit', (e) => {
    e.preventDefault()
    if (s.mode === 'running' || e.target.id !== 'invoice-form') return
    const problem = firstProblem()
    if (problem) return needsInfo(problem)
    complete()
  })
  function talkPage() {
    const { view, month, logged } = s
    const label = $('[data-page="' + view + '"]').textContent.trim()
    const change = billChange(month)
    const bill = month + ' 月话费 ' + total(month) + ' 元'
    const issued = s.issued.includes(month)
    const state = view === 'invoice' ? (issued ? 'issued' : s.checked ? 'review' : 'editing') :
      view === 'support' ? (s.sent ? 'sent' : s.service.phase) :
      view === 'batch' ? (s.downloaded ? 'downloaded' : s.months.length ? 'selected' : 'viewing') : 'viewing'
    const intro = {
      bill: bill + (change.difference ? '，' + change.difference : '') + '。',
      invoice: issued ? month + ' 月已模拟开票。' :
        month + ' 月可开票 ' + total(month) + ' 元。' + (s.checked ? '资料已填好，等你确认。' : '我可以帮你预填资料。'),
      batch: s.downloaded ? '报销明细已生成，可以在下载列表查看。' : '我可以帮你整理 9 至 11 月的报销明细。',
      plan: '12 月还剩 12.6 GB 流量和 226 分钟通话。',
      support: {
        bot: '点「咨询人工客服」，我会代发转接请求并点击链接。',
        replying: '智能客服正在回复，请稍候。',
        link: '点蓝色「转人工」链接才能开始排队。',
        queue: '已申请人工客服，前方还有 1 人。',
        connected: '模拟人工客服已接入，请核对咨询内容。', offline: '当前不在服务时段，可以给客服留言。',
        sent: '已模拟发送，无需重复办理。',
      }[state],
    }
    return {
      view, month, logged, label, intro: logged ? intro[view] : '请先登录模拟账户。',
      steps: logged ? s.trail.slice() : [], state,
      empty: state === 'editing'
        ? (s.enterprise ? ['title', 'tax', 'email'] : ['title', 'email']).filter(key => !s[key].trim())
        : [],
    }
  }

  // Both engines select from these page operations. Sending and final confirmation stay manual.
  async function handleIntent({ action, month, kind, reply }, scope = {}) {
    const m = month || s.month
    if (!s.logged) return '请先登录模拟账户。'
    if (s.mode === 'running') return '请等当前业务完成。'
    if (action === 'none') return reply
    if (!months.includes(m)) return '可选账期为 2026 年 6 至 11 月。'
    if (action === 'invoice') {
      if (s.issued.includes(m)) return m + ' 月已经模拟开票，可以换个账期。'
      const currentKind = m === s.month ? s.enterprise : profile.read().enterprise
      const changeKind = kind !== 'keep' && currentKind !== (kind === 'enterprise')
      if (changeKind && (scope.fields || (m === s.month && (s.manual.has('title') || s.manual.has('tax'))))) {
        return '已保留你手填的抬头和税号。要换抬头类型，请先在开票页亲自切换。'
      }
      if (!currentKind && scope.fields?.includes('tax')) return '个人发票不需要税号，已保留原样。'
      talk.minimize()
      if (m !== s.month) page(s.view, m)
      if (changeKind) {
        s.enterprise = kind === 'enterprise'
        s.kindChosen = true
        s.title = s.tax = ''
        s.checked = false
        s.manual.delete('title')
        s.manual.delete('tax')
        if (invoiceOpen()) live.mark('kind')
        paintPage()
      }
      await start('invoice', scope.fields)
      if (s.mode === 'stopped' || !invoiceOpen()) return '已停止，未提交。'
      if (scope.fields && !s.checked) return $('#handover span').textContent
      return m + ' 月' + (s.enterprise ? '企业' : '个人') + '发票，金额 ' + total(m) +
        ' 元。' + (s.checked ? '已预填，请在页面核对并确认。' : '请补全高亮的资料。')
    }
    if (action === 'explain') {
      if (s.view === 'bill') {
        page('bill', m)
        record('detail')
      }
      const { difference, copy } = billChange(m)
      return m + ' 月话费 ' + total(m) + ' 元' + (difference ? '，' + difference + '。' + copy : '。没有更早的账单可比较。')
    }
    if (action === 'plan') {
      if (s.view === 'bill') page('plan')
      if (s.view === 'plan') record('detail')
      return '12 月还剩 12.6 GB 流量、226 分钟通话，可用余额 128.60 元。'
    }
    if (action === 'support') return transferToAgent(true, m)
    if (action === 'batch') {
      talk.minimize()
      s.downloaded = false
      s.months = scope.reports || (s.months.length ? s.months : [...reportMonths])
      page('batch', s.month, true)
      record('detail')
      pointAt($('#summary'), false)
      return '已整理 ' + s.months.join('、') + ' 月的账单，共 ' + s.months.reduce((sum, n) => sum + total(n), 0) + ' 元。可以在页面下载明细。'
    }
    return '可以帮你查话费、预填发票或整理报销明细。'
  }
  talk = window.createSayGoTalk({ read: talkPage, run: handleIntent, clearTrail, closeShortcuts: () => showPanel(false) })
  paintPage()
  paintPanel()
  showPanel(false)
  const auto = location.hash.slice(1)
  if (['invoice', 'explain', 'batch'].includes(auto)) start(auto)
  else if (auto === 'support') page('support')
  else if (new URLSearchParams(location.search).get('chat') === '1') talk.expand()
  if (auto === 'stage' && $('#talk').hidden && !document.body.classList.contains('stage')) {
    showToast('小屏可点顶部「企业看板」另开窗口查看进度')
  }
})()
