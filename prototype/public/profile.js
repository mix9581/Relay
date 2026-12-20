;(() => {
  'use strict'

  const sample = {
    name: '陈星禾',
    phone: '18600003952',
    identity: 'DEMO00000000000001',
    title: '晴川科技有限公司',
    tax: 'DEMO91330000123456',
    email: 'finance@example.com',
    enterprise: true,
  }
  const blank = { name: '', phone: '', identity: '', title: '', tax: '', email: '', enterprise: true }
  const byId = (field) => document.getElementById('profile-' + field)
  const form = byId('form')
  const dialog = byId('dialog')
  const tax = byId('tax')
  const reveal = document.getElementById('reveal-id')
  const kind = form.elements.namedItem('profile-kind')
  const fields = ['name', 'phone', 'identity', 'title', 'tax', 'email']
  let current = { ...sample }
  let pairReviewed = false

  function mask(hidden) {
    byId('identity').type = hidden ? 'password' : 'text'
    reveal.setAttribute('aria-label', hidden ? '显示身份证号' : '隐藏身份证号')
    reveal.querySelector('use').setAttribute('href', hidden ? '#i-eye' : '#i-eye-closed')
  }

  function showCompanyFields() {
    const personal = kind.value === 'personal'
    byId('personal').hidden = !personal
    byId('company').hidden = byId('number').hidden = personal
    tax.disabled = personal
  }

  function populate(values) {
    mask(true)
    pairReviewed = false
    kind.value = values.enterprise ? 'enterprise' : 'personal'
    for (const field of fields) byId(field).value = values[field]
    byId('note').textContent = ''
    tax.setCustomValidity('')
    showCompanyFields()
  }

  // Keep the values in this page's memory. The signal contains no field data.
  function commit(values) {
    current = { ...values }
    document.dispatchEvent(new Event('profile-change'))
  }

  byId('pin').addEventListener('click', () => {
    if (document.body.classList.contains('busy') || dialog.open) return
    populate(current)
    dialog.showModal()
    dialog.scrollTop = 0
  })
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') e.stopPropagation()
  })
  dialog.addEventListener('click', (e) => e.stopPropagation())
  dialog.addEventListener('close', () => {
    if (!dialog.open) populate(blank)
  })
  byId('close').addEventListener('click', () => dialog.close())
  reveal.addEventListener('click', () => mask(byId('identity').type === 'text'))
  form.addEventListener('change', (e) => {
    if (e.target.name === 'profile-kind') showCompanyFields()
  })
  form.addEventListener('input', () => {
    pairReviewed = false
    byId('note').textContent = ''
    tax.setCustomValidity('')
  })
  byId('example').addEventListener('click', () => {
    populate(sample)
    byId('note').textContent = '已填入示例，保存后生效。'
  })
  byId('clear').addEventListener('click', () => {
    populate(blank)
    commit(blank)
    byId('note').textContent = '本次资料已清空。'
  })
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    const next = { enterprise: kind.value === 'enterprise' }
    for (const field of fields) next[field] = byId(field).value.trim()
    if (!next.enterprise) {
      next.title = current.title
      next.tax = current.tax
    }
    if (next.enterprise && next.tax && next.tax.length < 15) {
      tax.setCustomValidity('请填写 15 至 20 位示例识别号。')
      tax.reportValidity()
      return
    }
    if (next.enterprise && !pairReviewed && current.title && current.tax && next.title && next.tax &&
        (current.title === next.title) !== (current.tax === next.tax)) {
      const kept = current.title === next.title ? '企业抬头' : '税号'
      byId('note').textContent = '仍在使用原' + kept + '。请核对相符后再点一次保存。'
      pairReviewed = true
      return
    }
    dialog.close()
    commit(next)
  })

  window.demoProfile = Object.freeze({
    read: () => ({ ...current }),
    reset: () => {
      current = { ...sample }
      dialog.close()
      populate(blank)
    },
  })
})()
