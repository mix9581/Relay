;(() => {
  'use strict'
  const $ = (selector) => document.querySelector(selector)
  const root = $('#talk')
  const rail = $('#rail')
  const expandButton = $('#expand-pin')
  const input = $('#talk-text')
  const send = $('#talk-send')
  const log = $('#talk-log')
  const scroll = $('#talk-scroll')
  const local = location.hostname === '127.0.0.1' && !!$('meta[name="saygo-engine"][content="codex"]')
  const engines = { codex: 'Codex', deepseek: 'DeepSeek' }
  const engine = $('#talk-engine')
  const settings = $('#model-panel')
  const apiKey = $('#model-key')
  const apply = $('#model-apply')
  const status = $('#model-result')
  const trail = $('#talk-trail')
  const path = $('#talk-path')
  const explore = $('#talk-explore')
  const warning = local ? '仅模拟办理，请勿输入真实资料' : '演示模式 · 未连接真实大模型'

  // The field and report scope stay in this tab, including when a model is connected.
  function requestedFields(q) {
    const limit = /(?:只|仅|光)(?:要|用|需要|想|帮我|替我|给我|需|把|请|再)*(?:补齐|补全|补|预?填(?:写|好|上|一下)?|写|输入|代填)|只要|只需(?:要)?|仅限|限于|只用/g
    const parts = q.split(limit)
    const target = parts.at(-1).replace(/[，,。!？?]+$/, '')
    if (parts.length > 2 || /任选|或者|其余|其他|还是|剩下|或/.test(target)) return null
    if (parts.length === 1 && !/填|补|代写|输入/.test(q)) return []
    const names = {
      title: /(?:发票|公司|企业|单位|个人)?抬头|姓名|(?:公司|企业|单位)名称?/,
      tax: /税号|(?:纳税人)?识别号|(?:统一社会)?信用代码/,
      email: /(?:接收|收件|接收发票的?)?(?:邮箱|电子邮件|邮件地址|e-?mail)(?:地址)?/i,
    }
    if (parts.length === 1) {
      return Object.keys(names).filter(key => names[key].test(target))
    }
    if (/^(?:空(?:格|项|栏)?|(?:发票|开票)?(?:资料|信息|表单))$/.test(target)) return []
    // Every item after “只填” must be a field name, never a clause mentioning that field.
    const items = target.replace(/^(?:我的|一下)/, '').replace(/(?:就好|即可|就行|吧)$/, '').split(/、|和|以及|及|与|,/)
    const fields = items.map(item => Object.keys(names).find(key => item.match(names[key])?.[0] === item))
    return fields.includes(undefined) ? null : [...new Set(fields)]
  }

  function classify(message, page, topic) {
    const q = message.normalize('NFKC').replace(/\s/g, '')
      .replace(/(?:先别|先不|不要|不用|无需|不必|别|不)(?:自动|直接)?提交/g, '')
      .replace(/(\d{4})[-./](\d{1,2})(?!\d)(?:月)?/g, '$1年$2月')
    const none = (reply) => ({ action: 'none', reply })
    const preparation = q.replace(/(?:由)?我(?:自己|本人)?(?:来)?(?:核对|确认|提交)(?!开票)/g, '')
    if (/除|以外|之外|留空|留白|留着|空着|略过|忽略|跳过|隐去|保留|保持|维持|照旧|手(?:动)?填|自(?:己)?填|亲自填|我(?:自己|本人)?来|由我|给我留|我负责|我手动|自己(?:来|手动|输入|补|处理|完成|写)|我填|本人填/.test(preparation.replace(/(?:帮|替|给|为)我填/g, ''))) {
      return none('已保留原样。可以直接指定要填的项目，例如「只填邮箱」。')
    }
    const command = q.replace(/(?:由)?我(?:本人|自己)?来提交(?:[。!，,]|$)/g, '')
      .replace(/能不能|可不可以|要不要|需不需要|区别|差别|识别号/g, '')
    if (/取消|不|勿|禁止|别|没(?:有)?(?:说|让|叫|要|请|同意|允许|授权|要求|打算|决定)|无[需须]|未授权|拒绝|等我|暂停|停止|提交|确认开票|付费|付款|支付|发给|发送/.test(command)) {
      return none('没有提交或发送任何内容。需要我帮你准备资料时，告诉我就好。')
    }
    if (/客服|人工/.test(q) && /时间|几点|上班|下班|在线吗/.test(q)) {
      return none('模拟人工客服的服务时间为 08:00 至 18:00，其他时间可以先留言。')
    }
    if (/开票|发票|抬头|税号/.test(q) && /区别|差别|需要税号|要填税号|要不要税号/.test(q)) {
      return none('在模拟营业厅，个人发票用姓名作抬头，企业发票需要企业抬头和税号。两种都要填写接收邮箱。')
    }
    if (/开通|退订|充值|购买|热点|办理套餐/.test(q)) return none('这里可以查账、查余量或预填发票，暂不支持这项业务。')
    const dates = [...q.matchAll(/(\d+|十[一二]?|[一二三四五六七八九])月|上上?个?月|这个?月|本月|当月/g)]
    const match = dates.find(entry => entry[1])
    const cn = '零 一 二 三 四 五 六 七 八 九 十 十一 十二'.split(' ')
    const month = match ? Number(match[1]) || cn.indexOf(match[1]) : /上上个?月/.test(q) ? 10 :
      /上个?月/.test(q) ? 11 : /这个?月|本月|当月/.test(q) ? 12 : page.month
    const target = q.replace(/(?:个人|公司|企业|单位)的?(?:资料|信息|档案|中心|账户)/g, '')
    const kind = /个人/.test(target) ? 'personal' : /公司|企业|单位/.test(target) ? 'enterprise' : 'keep'
    let action
    if (/客服|人工|投诉/.test(q)) action = 'support'
    else if (/报销单|报销明细|汇总|批量|三个月|(?:整理|下载|导出).*账单/.test(q)) action = 'batch'
    else if (/发票|开票|开一张|抬头|税号|帮我开(?=\d+月|上个?月|这张)/.test(q)) action = 'invoice'
    else if (page.view === 'invoice' && /预填|帮我填|填好|填写|补全|补齐|(?:填|补)(?:接收)?(?:邮箱|电子邮件|单位名称|公司名称|企业名称|纳税人识别号)/.test(q)) action = 'invoice'
    else if (/余额|余量|还剩|剩余|套餐|流量还/.test(q)) action = 'plan'
    else if (page.view === 'invoice' && /^(帮我办|继续|就这么办|办理|帮我办理)$/.test(q)) action = 'invoice'
    else if (/话费|账单|多少钱|费用|对比|贵了|多了|为什么|明细|差额|扣费/.test(q)) action = 'explain'
    else if (kind !== 'keep' && (topic === 'invoice' || page.view === 'invoice')) action = 'invoice'
    else if (match || /上个?月|上上月|这个?月|本月|当月|继续|照刚才|同样|再来/.test(q)) {
      action = page.view === 'invoice' ? 'invoice' : topic !== 'none' ? topic : page.view === 'bill' ? 'explain' : undefined
    }
    if (!action) return { action: 'none', month: 0, kind: 'keep', mode: 'guide' }
    if (['invoice', 'batch', 'support'].includes(action) &&
        (dates.length > 1 || /[\d一二三四五六七八九十](?:、|和|与|及|或|到|至|,|[-~/])(?:\d+|[一二三四五六七八九十]+)月/.test(q))) {
      return none('请先选定一个账期。需要多个月的明细，可以在报销页逐月勾选。')
    }
    if (action !== 'plan' &&
        (month < 6 || month > 11 || /去年|前年|明年|(?:^|\D)(?!2026)\d{4}年/.test(q))) {
      return none('目前可以查看或预填 2026 年 6 至 11 月的账单和发票。')
    }
    if (action === 'invoice' && kind === 'personal' && /企业|公司|单位|税号|识别号/.test(target)) {
      return none('请先确认要开个人发票还是企业发票。个人发票不填税号。')
    }
    const requested = {
      invoice: /(?:帮我|替我|给我|我要|请|那就|直接)(?:预?填|补|开|办)|^(?:请)?(?:只|仅)?(?:预?填|补齐|补全|补邮箱|补税号|开具|开发票|开票|开一张|换成|改成|继续|就这么办|办理)|请.*(?:帮我|替我)开/,
      support: /(?:转|找|接入|呼叫|联系|咨询)(?:一下|个)?(?:人工|客服)|帮我(?:转|找|联系)/,
      batch: /整理|汇总|下载|导出|生成/,
    }
    const question = /怎么|如何|在哪|为什么(?:不能|无法)|指导|工作时间|几点|哪一页|什么|开过|开了|有没有|是否|需要|哪种|有何|想了解|能介绍|区别|多久|多长|条件|收费|扣费|要不要|能不能开票/.test(q) ||
      (requested[action] && (/多少|几次|几分钟|多钱|多快|能否办理/.test(q) ||
        (/[吗么][?。!]*$/.test(q) && !/(?:能不能|能否|可以)?(?:帮我|替我|给我)/.test(q))))
    const explicit = requested[action]?.test(q) ?? true
    const history = /记录|历史|失败|之前|刚才|上一笔|上次|刚刚|已经|错了|过了|办过|填过|填完了|填好了|有没有|对吗|成功了吗|进度|状态|请问|想知道|想问|想咨询/.test(q) ||
      (requested[action] && /查一下|先看看/.test(q))
    const exploring = /探索|了解|介绍|演示|教我|看一下流程/.test(q) &&
      !/(?:然后|再|之后|并且|接着)(?:请)?(?:帮我|替我|给我)(?:预?填|补|开|办|查|转)/.test(q)
    const readOnly = !explicit || question || history || exploring ||
      (action === 'support' && /能不能|是否|可以吗|可以转|能转|[?]/.test(q))
    const done = (action === 'invoice' && page.state === 'issued' && month === page.month) ||
      (action === 'support' && page.state === 'sent') || (action === 'batch' && page.state === 'downloaded')
    const scope = {}
    if (action === 'invoice' && !readOnly) {
      if (/身份证|证件|手机|电话|联系号码|验证码|密码|银行|开户行|地址|金额|日期|开票时间/.test(q.replace(/(?:邮箱|邮件)地址/g, ''))) {
        return none('此处只支持发票抬头、企业税号和接收邮箱。')
      }
      const fields = requestedFields(q)
      if (!fields) return none('请指定要填的抬头、税号或邮箱。')
      if (fields.length) scope.fields = fields
    }
    if (action === 'batch' && !readOnly) {
      if (dates.length && month < 9) return none('模拟报销单可选择 9 至 11 月。')
      if (dates.length) scope.reports = [month]
      else if (/(?:三|3)个月|全部/.test(q)) scope.reports = [9, 10, 11]
      else if (/(?:\d+|[一二两四五六七八九十]+)个月|季度|半年|全年/.test(q)) {
        return none('请在报销页勾选需要的月份，我只汇总已选的账单。')
      }
    }
    return {
      scope,
      action, month: ['invoice', 'explain'].includes(action) ||
        (action === 'support' && (match || /上个?月|上上月/.test(q))) ? month : 0,
      kind: action === 'invoice' ? kind : 'keep', mode: readOnly || done ? 'guide' : 'prepare',
    }
  }

  const places = { bill: '话费账单', invoice: '电子发票', support: '在线客服', batch: '报销明细', plan: '套餐余量' }
  function describe({ view, event, month }) {
    const period = month + ' 月'
    return {
      view: ['bill', 'invoice'].includes(view) ? period + places[view] : places[view],
      month: '切换到 ' + period, detail: '查看' + ({ bill: '费用明细', batch: '报销明细', plan: '套餐余量' }[view] || places[view]),
      help: '请求帮办', fill: '预填开票资料', draft: '起草客服留言',
      edit: view === 'batch' ? '调整 ' + period + ' 报销选择' : view === 'support' ? '编辑留言' : '编辑开票资料',
      submit: view === 'invoice' ? '确认模拟开票' : '模拟发送留言',
      download: '下载报销明细', transfer: '发送「转人工」', direct: '一键转人工',
      queue: '点击转接链接，开始排队', connected: '人工客服已接入',
    }[event]
  }
  const useful = {
    bill: ['detail'], plan: ['detail'], invoice: ['edit', 'fill'], batch: ['edit', 'detail'],
    support: ['transfer', 'queue', 'connected', 'draft', 'edit', 'direct'],
  }
  const slots = { title: '发票抬头', tax: '税号', email: '接收邮箱' }
  function taskContext({ view, month, state, empty, steps }) {
    const dated = view === 'invoice' || view === 'bill'
    const page = dated ? { view, state, month } : { view, state }
    if (view === 'invoice' && state === 'editing') page.empty = Object.keys(slots).filter(key => empty.includes(key))
    const recent = []
    if (!['issued', 'sent', 'downloaded'].includes(state)) {
      for (let i = steps.length - 1; i >= 0 && recent.length < 2; i--) {
        const step = steps[i]
        if (step.view !== view || (dated && step.month !== month) ||
          ['submit', 'download', 'view', 'month'].includes(step.event)) break
        if (useful[view].includes(step.event) && !recent.includes(step.event)) recent.unshift(step.event)
      }
    }
    return { page, recent }
  }
  function summary(snapshot) {
    const { page, recent } = taskContext(snapshot)
    const states = {
      editing: '填写中', review: '待本人确认', issued: '已开票', downloaded: '已发起下载',
      sent: '已留言', viewing: '查看中', selected: '已选账期', bot: '机器人接待',
      replying: '回复中', link: '待点击转接', queue: '排队中', connected: '人工接待中', offline: '非工作时间',
    }
    const parts = [describe({ ...page, event: 'view' }) + ' · ' + states[page.state]]
    if (page.empty?.length) parts.push('待填 ' + page.empty.map(key => slots[key]).join('、'))
    if (recent.length) parts.push(recent.map(event => event === 'edit' && page.view === 'batch'
      ? '调整报销选择' : describe({ ...page, event })).join(' → '))
    return parts.join('\n')
  }
  function verifyChoice(intent, goal) {
    if (intent.action === 'none') return
    if (goal.mode !== 'prepare' || !['action', 'month', 'kind'].every(key => goal[key] === intent[key])) {
      throw Error('返回的操作与本次请求不符，已停止。')
    }
  }
  function guideFor(goal, page) {
    if (goal.action === (page.view === 'bill' ? 'explain' : page.view)) return demoAnalysis(page)
    return {
      invoice: '进入电子发票，选好账期后点「帮我办」。资料会在本机补齐，提交前请亲自核对。',
      support: '点下方「咨询人工客服」可以代你申请转接，接通后由你确认发送咨询内容。',
      batch: '进入报销明细，勾选账期后点「下载明细」。',
      explain: '进入话费账单，选择账期后点「解读账单」。',
      plan: '打开套餐余量，可以查看剩余流量和通话时长。',
    }[goal.action] || demoAnalysis(page)
  }
  function demoAnalysis({ view, month, state }) {
    if (view === 'invoice') {
      if (state === 'issued') return month + ' 月发票已模拟开具，无需重复办理。'
      if (state === 'review') return month + ' 月开票资料已填好。请核对抬头和邮箱，再亲自确认模拟开票。'
      return '正在开具 ' + month + ' 月电子发票。点「帮我办」补齐资料，最后由你核对确认。'
    }
    if (view === 'support') return {
      bot: '点「咨询人工客服」，我会代你发送转接请求并点击链接。',
      replying: '智能客服正在输入，请稍候。',
      link: '点击消息里的蓝色「转人工」链接，进入排队。',
      queue: '前方还有 1 人，请留在当前页面等待接入。',
      connected: '模拟人工客服已接入。请核对咨询内容后再发送。',
      offline: '人工服务时间为 08:00–18:00，现在可以给客服留言。',
      sent: '已模拟发送，无需重复发送。',
    }[state]
    if (view === 'batch') {
      if (state === 'downloaded') return '报销明细已生成，请在浏览器下载列表中查看。'
      return state === 'selected' ? '账期已选好，点「下载明细」即可。' : '请勾选要报销的月份，再点「下载明细」。'
    }
    return view === 'bill' ? '点「解读账单」查看 ' + month + ' 月的费用明细。' : '当前页可查看剩余流量、通话时长和话费余额。'
  }

  async function requestModel(route, body, signal) {
    if (!local) throw Error('当前为演示模式')
    const response = await fetch('/__saygo/' + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || '模型暂不可用，请稍后重试。')
    return result
  }

  window.createSayGoTalk = ({ read, run, clearTrail, closeShortcuts }) => {
    let model = { provider: 'codex' }
    let probe
    let lastCheck = 0
    let expiry
    let topic = 'none'
    let pending
    const prompts = $('#talk-prompts')
    function lamp(state) {
      clearTimeout(expiry)
      const name = engines[model.provider]
      const labels = { demo: '演示', idle: '未检测', busy: '连接中', ready: '已连接', failed: '未连接' }
      engine.dataset.state = state
      engine.textContent = name + (state === 'ready' ? '' : ' · ' + labels[state])
      engine.title = name + ' ' + labels[state] + '，配置大模型'
      engine.setAttribute('aria-label', engine.title)
      if (state === 'ready') {
        lastCheck = Date.now()
        expiry = setTimeout(() => lamp('idle'), 120000)
      }
    }
    function cancelProbe() {
      probe?.controller.abort()
      probe = null
      if (engine.dataset.state === 'busy') lamp('idle')
    }
    async function check(candidate, manual = false) {
      if (!local) {
        if (candidate.provider !== model.provider) topic = 'none'
        model = candidate
        lamp('demo')
        closeSettings()
        return
      }
      const current = candidate.provider === model.provider && candidate.apiKey === model.apiKey
      if (probe?.candidate.provider === candidate.provider && probe.candidate.apiKey === candidate.apiKey) {
        if (manual) {
          probe.manual = true
          apply.disabled = true
          status.textContent = '正在检测连接…'
        }
        return
      }
      cancelProbe()
      const job = { candidate, manual, controller: new AbortController() }
      probe = job
      if (current) lamp('busy')
      if (manual) {
        apply.disabled = true
        status.textContent = '正在检测连接…'
      }
      try {
        const data = await requestModel('check', candidate, job.controller.signal)
        if (probe !== job) return
        if (data.ok !== true) throw Error('未能验证连接。')
        if (!current) topic = 'none'
        model = candidate
        lamp('ready')
        if (job.manual) closeSettings()
      } catch (err) {
        if (probe !== job) return
        if (current) lamp('failed')
        if (job.manual) {
          status.textContent = (err.message || '连接失败，请重试') + (current ? '' : '。未应用，仍使用原配置。')
        }
      } finally {
        if (probe === job) {
          probe = null
          apply.disabled = false
        }
      }
    }
    function updateSettings() {
      if (probe?.manual) cancelProbe()
      const deep = settings.elements.provider.value === 'deepseek'
      $('#model-key-field').hidden = !local || !deep
      apiKey.disabled = !local || !deep
      if (!deep) apiKey.value = ''
      apiKey.placeholder = model.apiKey ? '留空沿用本次密钥' : '若本机已配置，可不填'
      $('#model-note').textContent = !local ? '此处可预览切换效果。连接真实模型请打开本机版。' :
        (deep ? '密钥只留在当前页面内存，刷新或更换模型即清除。' : '使用本机已登录的 Codex，无需填写密钥。') +
        '只传当前业务、步骤、待填项名称和办理意图。资料与聊天原文留在本机。'
      status.textContent = ''
      apply.disabled = false
      apply.textContent = local ? '测试并使用' : '预览 ' + engines[settings.elements.provider.value]
    }
    function openSettings() {
      if (pending) return
      if (!settings.hidden) return closeSettings()
      showTrail(false)
      settings.elements.provider.value = model.provider
      settings.hidden = false
      $('#talk-body').hidden = true
      updateSettings()
      $('#model-back').focus({ preventScroll: true })
    }
    function closeSettings() {
      if (settings.hidden) return
      if (probe?.manual) cancelProbe()
      apiKey.value = ''
      settings.hidden = true
      $('#talk-body').hidden = false
      fitText()
      $('#talk-model').focus({ preventScroll: true })
    }
    function refreshTrail() {
      const snapshot = read()
      const { steps, logged } = snapshot
      $('#talk-summary').textContent = logged ? summary(snapshot) : '登录后可查看本次办理。'
      trail.querySelector('span').textContent = '记录'
      trail.title = '查看本次办理的 ' + steps.length + ' 步操作，仅本机可见'
      explore.disabled = !logged || !!pending
      trail.disabled = !logged || !!pending
      $('#talk-steps').replaceChildren(...steps.map(step => {
        const li = document.createElement('li')
        li.textContent = describe(step)
        return li
      }))
    }
    function showTrail(show) {
      if (show) refreshTrail()
      path.hidden = !show
      scroll.hidden = show
      trail.setAttribute('aria-expanded', String(show))
      if (show) path.scrollTop = 0
      else scrollEnd()
    }
    const notice = (text = warning) => {
      $('#talk-notice').textContent = text
      $('#talk-notice').classList.toggle('warning', text !== warning)
    }
    function fitText() {
      input.style.height = 'auto'
      input.style.height = input.scrollHeight + 'px'
    }
    function scrollEnd() { scroll.scrollTop = log.childElementCount ? scroll.scrollHeight : 0 }
    function refresh() {
      const { label, logged, intro, month, view } = read()
      refreshTrail()
      $('#talk-context').textContent = logged ? (['invoice', 'bill'].includes(view) ? label + ' · ' + month + ' 月' : '晴海通信 · ' + label) : '晴海通信 · 访客'
      $('#talk-welcome').hidden = log.childElementCount > 0
      if (log.childElementCount) return
      $('#talk-intro').textContent = intro
      const first = view === 'invoice' ? '帮我填好开票资料' : '帮我开 ' + month + ' 月的发票'
      const options = [
        ['invoice', first],
        ['receipt', month === 6 ? '查看 6 月费用明细' : '对比 ' + month + ' 月和 ' + (month - 1) + ' 月的话费'],
        ['layers', '整理近三个月的报销单'],
      ]
      prompts.replaceChildren()
      if (!logged) return
      for (const [icon, label] of options) {
        const button = document.createElement('button')
        button.type = 'button'
        button.innerHTML = '<i><svg class="ic" aria-hidden="true"><use href="#i-' + icon +
          '"/></svg></i><b></b><svg class="ic" aria-hidden="true"><use href="#i-chevron-right"/></svg>'
        button.querySelector('b').textContent = label
        button.addEventListener('click', () => ask(label))
        prompts.append(button)
      }
    }

    function expand() {
      if (document.body.classList.contains('busy')) return
      closeShortcuts()
      refresh()
      root.hidden = false
      rail.inert = true
      expandButton.setAttribute('aria-expanded', 'true')
      document.body.classList.add('talking')
      if (local && !probe && Date.now() - lastCheck >= 120000) check(model)
      fitText()
      scrollEnd()
      if (matchMedia('(pointer:fine)').matches) input.focus({ preventScroll: true })
      else $('#talk-min').focus({ preventScroll: true })
    }
    function minimize() {
      if (root.hidden) return
      closeSettings()
      showTrail(false)
      cancelThinking()
      root.hidden = true
      document.body.classList.remove('talking')
      rail.inert = false
      expandButton.setAttribute('aria-expanded', 'false')
      expandButton.focus({ preventScroll: true })
    }
    function line(role, text) {
      $('#talk-welcome').hidden = true
      const row = document.createElement('p')
      if (role === 'user') row.className = 'mine'
      row.textContent = text
      log.append(row)
      if (log.childElementCount > 40) log.firstElementChild.remove()
      scrollEnd()
    }
    function waiting(label = '') {
      $('#talk-pending').textContent = label
      $('#talk-pending').hidden = !label
      for (const b of root.querySelectorAll('.talk-tools button, #talk-engine')) b.disabled = !!label
      refreshTrail()
      send.setAttribute('aria-label', label ? '取消请求' : '发送消息')
      send.querySelector('use').setAttribute('href', label ? '#i-stop' : '#i-up')
      scrollEnd()
    }
    function cancel() {
      pending?.abort()
      pending = null
      waiting()
    }
    function cancelThinking() {
      if (!pending || $('#talk-pending').hidden) return
      cancel()
      line('assistant', '已取消这次请求。')
    }
    function beginFlow() {
      cancelThinking()
      topic = 'none'
      input.value = ''
      fitText()
      // Retain the visible transcript during a chat-initiated navigation.
      if (!pending) log.replaceChildren()
      showTrail(false)
    }
    function reset(close = true) {
      closeSettings()
      showTrail(false)
      if (close) {
        cancelProbe()
        lastCheck = 0
        model = { provider: 'codex' }
        lamp(local ? 'idle' : 'demo')
      }
      cancel()
      beginFlow()
      clearTrail()
      input.value = ''
      notice()
      refresh()
      if (close) minimize()
      else {
        fitText()
        input.focus({ preventScroll: true })
      }
    }

    async function ask(raw, shortcut) {
      const message = raw.trim()
      if (!message || pending) return
      const snapshot = read()
      const { view, month, logged, label } = snapshot
      if (!logged) return notice('请先登录模拟账户。')
      const exploring = shortcut === 'explore'
      showTrail(false)
      notice()
      const request = new AbortController()
      const context = taskContext(snapshot)
      const { scope, ...goal } = exploring || shortcut ? {} : classify(message, snapshot, topic)
      pending = request
      line('user', exploring ? '探索当前流程 · ' + label : message)
      try {
        let intent
        if (shortcut && !exploring) intent = { action: shortcut, month, kind: 'keep' }
        else if (goal?.reply) intent = goal
        else if (local) {
          waiting(engines[model.provider] + (exploring ? ' 正在查看' + label + '…' : ' 正在理解你的请求…'))
          const payload = { ...model, ...context }
          if (!exploring) payload.goal = goal
          intent = await requestModel(exploring ? 'explore' : 'intent', payload, request.signal)
          if (pending !== request) return
          if (!exploring) verifyChoice(intent, goal)
          cancelProbe()
          lamp('ready')
        } else if (exploring || goal.mode === 'guide') {
          intent = { action: 'none', reply: exploring ? demoAnalysis(context.page) : guideFor(goal, context.page) }
        } else intent = goal
        if (pending !== request) return
        const now = read()
        if (!now.logged || view !== now.view || month !== now.month ||
            JSON.stringify(context) !== JSON.stringify(taskContext(now))) {
          line('assistant', '页面状态已变化，请重新发起。')
          return
        }
        waiting()
        if (exploring) {
          topic = view === 'bill' ? 'explain' : view
          line('assistant', intent.reply)
          return
        }
        if (!intent.month) intent.month = month
        const reply = await run(intent, shortcut === 'batch' ? { reports: [9, 10, 11] } : scope)
        if (pending !== request) return
        const active = read()
        const action = active.view === 'bill' ? 'explain' : active.view
        topic = action === intent.action && !['issued', 'sent', 'downloaded'].includes(active.state) ? action : 'none'
        line('assistant', reply)
      } catch (err) {
        if (pending !== request) return
        if (local && !$('#talk-pending').hidden) {
          cancelProbe()
          lastCheck = 0
          lamp('failed')
        }
        if (local && exploring) {
          const active = read()
          line('assistant', active.logged && JSON.stringify(context) === JSON.stringify(taskContext(active))
            ? engines[model.provider] + ' 未响应。本机指引 · ' + demoAnalysis(context.page)
            : '页面状态已变化，请重新发起。')
        } else {
          const retry = view === 'invoice' && goal?.action === 'invoice' && goal.mode === 'prepare' && goal.month === month
            ? ' 也可以缩小对话，点「帮我办」在本机补齐空项。' : ''
          line('assistant', local ? (err.message || '模型暂不可用。') + retry : '未能完成这次操作，请再试一次。')
        }
        if (!input.value && !shortcut) input.value = message
      } finally {
        if (pending === request) {
          pending = null
          waiting()
          fitText()
        }
      }
    }

    lamp(local ? 'idle' : 'demo')
    engine.addEventListener('click', openSettings)
    $('#talk-model').addEventListener('click', openSettings)
    $('#model-back').addEventListener('click', closeSettings)
    settings.addEventListener('input', updateSettings)
    settings.addEventListener('submit', (e) => {
      e.preventDefault()
      if (apply.disabled) return
      const provider = settings.elements.provider.value
      const candidate = { provider }
      if (local && provider === 'deepseek') candidate.apiKey = apiKey.value.trim() || model.apiKey || ''
      check(candidate, true)
    })
    explore.addEventListener('click', () => ask('探索当前流程', 'explore'))
    trail.addEventListener('click', () => showTrail(path.hidden))
    $('#talk-clear').addEventListener('click', clearTrail)
    expandButton.addEventListener('click', expand)
    $('#talk-min').addEventListener('click', minimize)
    $('#talk-new').addEventListener('click', () => reset(false))
    $('#talk-support').addEventListener('click', () => ask('咨询人工客服', 'support'))
    $('#talk-form').addEventListener('submit', (event) => {
      event.preventDefault()
      if (pending) return cancelThinking()
      const message = input.value.trim()
      if (!message) return input.focus()
      if (!read().logged) return notice('请先登录模拟账户。')
      input.value = ''
      fitText()
      ask(message)
    })
    input.addEventListener('input', fitText)
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
      e.preventDefault()
      if (!pending) $('#talk-form').requestSubmit()
    })
    document.addEventListener('focusin', (event) => {
      if (event.target.closest('#page, #portal-nav')) cancelThinking()
    })
    window.addEventListener('pagehide', () => { cancel(); cancelProbe(); apiKey.value = '' })
    notice()
    function back() {
      if (!settings.hidden) closeSettings()
      else if (!path.hidden) showTrail(false)
      else minimize()
    }
    return { expand, minimize, reset, refresh, refreshTrail, beginFlow, back }
  }
})()
