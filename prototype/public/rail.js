;(() => {
  'use strict'
  const rail = document.getElementById('rail')
  if (!rail) return

  let edge = 'left'
  let level = null
  let drag = null
  let suppressClick = false
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max))
  const homeY = (height, top, bottom) => clamp(height * 0.31, top, bottom)

  function bounds() {
    const width = document.body.clientWidth
    const height = document.documentElement.clientHeight
    const gap = width < 520 ? 8 : 14
    const right = Math.max(gap, width - rail.offsetWidth - gap)
    const bottom = Math.max(0, height - rail.offsetHeight - gap)
    const top = Math.min(80, bottom)
    return { gap, right, top, bottom, height }
  }

  function place(x, y) {
    document.body.style.setProperty('--pin-x', x + 'px')
    document.body.style.setProperty('--pin-y', y + 'px')
  }

  function snap() {
    const { gap, right, top, bottom, height } = bounds()
    const y = level === null ? homeY(height, top, bottom) : top + level * (bottom - top)
    document.body.dataset.edge = edge
    place(edge === 'left' ? gap : right, y)
  }

  rail.addEventListener('dragstart', (e) => e.preventDefault())
  rail.addEventListener('pointerdown', (e) => {
    if (drag || !e.isPrimary || e.button !== 0) return
    suppressClick = false
    // Capture on the actual button so ordinary taps still reach it.
    const target = e.target.closest('button') || rail
    target.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, target, x: e.clientX, y: e.clientY, left: rail.offsetLeft, top: rail.offsetTop }
  })
  rail.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (!suppressClick) {
      if (Math.hypot(dx, dy) < 5) return
      suppressClick = true
      rail.classList.add('dragging')
      document.dispatchEvent(new CustomEvent('rail-drag'))
    }
    const { gap, right, top, bottom } = bounds()
    place(clamp(drag.left + dx, gap, right), clamp(drag.top + dy, top, bottom))
  })

  function finish(e) {
    if (!drag || drag.id !== e.pointerId) return
    if (suppressClick && e.type === 'pointerup') {
      const { gap, right, top, bottom } = bounds()
      edge = rail.offsetLeft < (gap + right) / 2 ? 'left' : 'right'
      if (bottom > top) level = clamp((rail.offsetTop - top) / (bottom - top), 0, 1)
    }
    drag = null
    rail.classList.remove('dragging')
    snap()
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    rail.addEventListener(type, finish)
  }
  rail.addEventListener(
    'click',
    (e) => {
      if (!suppressClick || e.detail === 0) return
      suppressClick = false
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true,
  )

  function reset() {
    if (drag) {
      if (drag.target.hasPointerCapture(drag.id)) drag.target.releasePointerCapture(drag.id)
      drag = null
      rail.classList.remove('dragging')
    }
    edge = 'left'
    level = null
    snap()
  }
  rail.addEventListener('keydown', (e) => {
    if (drag || e.altKey || e.ctrlKey || e.metaKey) return
    if (!['Home', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    if (e.key === 'Home') return reset()
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      edge = e.key === 'ArrowLeft' ? 'left' : 'right'
    } else {
      const { top, bottom, height } = bounds()
      if (bottom <= top) return
      const current = level ?? (homeY(height, top, bottom) - top) / (bottom - top)
      level = clamp(current + (e.key === 'ArrowUp' ? -0.1 : 0.1), 0, 1)
    }
    snap()
  })
  document.addEventListener('rail-reset', reset)
  document.addEventListener('stage-change', snap)
  window.addEventListener('resize', () => {
    if (!drag) snap()
  })
  snap()
})()
