;(() => {
  'use strict'
  const one = (selector) => document.querySelector(selector)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const controls = '#pin, [data-op="autofill"], #reopen'
  const holdDelay = 140
  let press
  let returning
  let upperArc = true

  // The response tapers off smoothly. There is no timed "ready" state.
  function holdPower(ms) {
    return ms / (ms + 480)
  }

  function shake(held) {
    if (held !== press || !held.button.isConnected || reduced.matches) return
    const ms = performance.now() - held.start - holdDelay
    if (ms > 0) {
      const power = holdPower(ms)
      const phase = ms * held.tempo * (.026 + power * .019) + .34 * Math.sin(ms * .011)
      const sway = power * Math.sin(phase)
      const bob = power * Math.sin(phase * 1.31)
      held.icon.style.translate = (-2 + 2.4 * sway) + 'px ' + (2 + 1.55 * bob) + 'px'
      held.icon.style.rotate = (6 * sway - 3 * bob) + 'deg'
    }
    held.frame = requestAnimationFrame(() => shake(held))
  }

  function stopShake(held) {
    if (!held) return
    cancelAnimationFrame(held.frame)
    held.button.classList.remove('is-charging')
    held.icon.style.removeProperty('translate')
    held.icon.style.removeProperty('rotate')
  }

  function clearPress() {
    stopShake(press)
    press = null
  }

  function beginPress(target, id) {
    clearPress()
    const button = target.closest?.(controls)
    if (!button || document.body.classList.contains('busy')) return
    press = {
      button, id, icon: button.querySelector('svg,img'), start: performance.now(),
      tempo: .91 + Math.random() * .18, power: 0,
    }
    if (reduced.matches) return
    button.classList.add('is-charging')
    shake(press)
  }

  // Only the native click can launch a flight or start a task. A release can also end a drag.
  function releasePress(id) {
    if (press?.id !== id) return
    const held = press
    stopShake(held)
    if (!reduced.matches) {
      held.power = holdPower(Math.max(0, performance.now() - held.start - holdDelay))
    }
    setTimeout(() => { if (press === held) clearPress() }, 500)
  }
  document.addEventListener('pointerdown', (e) => {
    if (e.isPrimary && e.button === 0) beginPress(e.target, e.pointerId)
  })
  document.addEventListener('pointerup', (e) => releasePress(e.pointerId))
  document.addEventListener('pointercancel', (e) => {
    if (press?.id === e.pointerId) clearPress()
  })
  document.addEventListener('contextmenu', (e) => {
    if (press && e.pointerType === 'touch' && press.button.contains(e.target)) e.preventDefault()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === ' ' && !e.repeat) beginPress(e.target, 'space')
    if (e.key === 'Escape' && press) {
      press.cancelled = true
      stopShake(press)
    }
  })
  // Escape must also cancel the native click sent on mouse or Space release.
  document.addEventListener('click', (e) => {
    if (!press?.cancelled || !press.button.contains(e.target)) return
    clearPress()
    e.preventDefault()
    e.stopImmediatePropagation()
  }, true)
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ') releasePress('space')
  })
  document.addEventListener('focusout', (e) => {
    if (press?.id === 'space' && press.button === e.target) clearPress()
  })
  reduced.addEventListener('change', clearPress)
  window.addEventListener('blur', clearPress)

  function resetFlight() {
    clearPress()
    one('.go-flight')?.remove()
    returning?.cancel()
  }

  // Alternate between the upper and lower parts of the available sector. Pick the
  // angle before scaling the distance, so charging near a screen edge still works.
  function trajectory(x, y, width, base, power) {
    const direction = x < width / 2 ? 1 : -1
    const room = direction > 0 ? width - x : x
    const reach = Math.min(room - 20, base * 10.2)
    const top = -Math.asin(Math.min(.78, Math.max(0, y - 32) / reach))
    const bottom = Math.asin(Math.min(.62, Math.max(0, innerHeight - y - 32) / reach))
    const portion = (upperArc ? .02 : .64) + Math.random() * .34
    upperArc = !upperArc
    const angle = top + (bottom - top) * portion
    const distance = reach * (.61 + .39 * power)
    const size = Math.min(base, room / 6.15) * (1 + .52 * power)
    return { dx: direction * distance * Math.cos(angle), dy: distance * Math.sin(angle), size }
  }

  function launch(layer, icon, x, y, dx, dy) {
    // The plane and its wake follow the same arc, in pixels relative to the viewport.
    const path = [
      'M', x, y,
      'C', x + dx * .4, y + dy * .08,
      x + dx * .72, y + dy * .28,
      x + dx, y + dy,
    ].join(' ')
    const trail = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    trail.setAttribute('class', 'go-trail')
    const line = document.createElementNS(trail.namespaceURI, 'path')
    line.setAttribute('d', path)
    line.setAttribute('pathLength', '100')
    trail.append(line)
    const plane = icon.cloneNode(true)
    plane.setAttribute('class', 'go-plane')
    plane.style.offsetPath = 'path("' + path + '")'
    layer.prepend(trail, plane)

    // Leave the space in the button intact while a fresh plane springs into place.
    returning = icon.animate([
      { opacity: 0, scale: '.35', translate: '0 7px' },
      { opacity: 0, scale: '.35', translate: '0 7px', offset: .48 },
      { opacity: 1, scale: '1.12', translate: '0 -1px', offset: .8 },
      { opacity: 1, scale: '1', translate: '0 0' },
    ], { duration: 510, easing: 'linear' })
  }

  function popGo(button) {
    const power = press?.button === button ? press.power : 0
    if (document.body.classList.contains('busy')) return
    resetFlight()
    const icon = button.querySelector('svg,img')
    const rect = (icon.getClientRects().length ? icon : button).getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const width = document.body.clientWidth
    const base = Math.min(80, Math.max(52, innerWidth * .057))
    const { dx, dy, size } = trajectory(x, y, width, base, power)
    const direction = Math.sign(dx)
    const layer = document.createElement('span')
    layer.className = 'go-flight'
    layer.setAttribute('aria-hidden', 'true')
    layer.style.width = width + 'px'
    layer.style.fontSize = size + 'px'
    const duration = Math.min(690 + power * 170, 450 + Math.hypot(dx, dy) * .52)
    layer.style.setProperty('--flight-time', duration + 'ms')
    layer.innerHTML = '<span class="go-burst" aria-hidden="true">Go<b>!</b></span>'
    const label = layer.firstChild
    const vertical = dy > 0 ? 1 : -1
    label.style.left = x + direction * 1.65 * size + 'px'
    label.style.top = Math.max(size * 1.28, Math.min(innerHeight - size * 1.28, y + vertical * size)) + 'px'
    label.style.setProperty('--start', direction * -1.38 + 'em')
    label.style.setProperty('--start-y', vertical * -.9 + 'em')
    label.style.setProperty('--exit', direction * .95 + 'em')
    label.style.setProperty('--exit-y', vertical * .6 + 'em')
    if (!reduced.matches) launch(layer, icon, x, y, dx, dy)
    document.body.append(layer)
    setTimeout(() => layer.remove(), reduced.matches ? 410 : 940)
  }

  one('#pin')?.addEventListener('click', (event) => popGo(event.currentTarget))
  one('#page')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-op="autofill"]')
    if (button) popGo(button)
  })
  for (const event of ['rail-drag', 'rail-reset', 'stage-change']) {
    document.addEventListener(event, resetFlight)
  }
  window.addEventListener('resize', resetFlight)

  const opener = one('#reopen')
  if (!opener) return
  const helper = one('#helper')
  function collapse(mini) {
    helper.hidden = mini
    opener.hidden = !mini
    ;(mini ? opener : one('#shrink')).focus({ preventScroll: true })
  }
  one('#shrink').addEventListener('click', () => collapse(true))
  opener.addEventListener('click', () => {
    popGo(opener)
    collapse(false)
  })
})()
