(() => {
  'use strict'
  const go = document.querySelector('#fly')
  const plane = document.querySelector('.glider')
  const trail = document.querySelector('.stream')
  const hero = document.querySelector('.hero')
  const quiet = matchMedia('(prefers-reduced-motion: reduce)')
  let active = []
  let visible = true
  let lastFlight = -Infinity
  const grounded = () => {
    active.forEach(animation => animation.cancel())
    active = []
  }

  function takeOff(entry = false) {
    if (!visible || document.hidden || !go.animate || quiet.matches) return
    if (performance.now() - lastFlight < 1200) return
    lastFlight = performance.now()
    grounded()
    const drift = entry ? '-72%' : '-6%'
    const life = entry ? 1330 : 1130
    const ease = 'cubic-bezier(.2,.63,.24,1)'
    active.push(
      go.animate([
        { transform: 'translate(-.12em,.05em) skewX(0deg)', opacity: entry ? .25 : 1 },
        { transform: 'translate(.065em,-.02em) skewX(-11deg)', opacity: 1, offset: .49 },
        { transform: 'none', opacity: 1 }
      ], { duration: 815, easing: ease }),
      plane.animate([
        { transform: 'translate3d(' + drift + ',19%,-65px) rotateZ(10deg) rotateX(-18deg) rotateY(15deg)', opacity: entry ? 0 : 1 },
        { transform: 'translate3d(-9%,7%,-10px) rotateZ(-4deg) rotateX(-8deg) rotateY(6deg)', opacity: 1, offset: .41 },
        { transform: 'translate3d(3%,-4%,10px) rotateZ(-2deg) rotateX(6deg) rotateY(-4deg)', opacity: 1, offset: .72 },
        { transform: 'none', opacity: 1 }
      ], { duration: life, easing: 'cubic-bezier(.29,.52,.27,1)', delay: entry ? 80 : 0, fill: 'backwards' }),
      trail.animate([
        { clipPath: 'inset(0 83% 0 0)', opacity: .1 },
        { clipPath: 'inset(0 0 0 0)', opacity: 1 }
      ], { duration: life * .73, easing: ease, fill: 'backwards' })
    )
  }
  function motionPreference() {
    if (quiet.matches) grounded()
    go.disabled = quiet.matches
    go.title = quiet.matches ? '' : '再飞一次'
    go.setAttribute('aria-label', quiet.matches ? 'Go' : 'Go，重播起飞动画')
  }
  motionPreference()
  quiet.addEventListener('change', motionPreference)
  go.addEventListener('click', () => takeOff())
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting
      if (!visible) grounded()
    }).observe(hero)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) grounded()
  })
  // The initial flight starts only once the hero illustration is in the image cache.
  const img = new Image()
  img.src = document.querySelector('.glider image').getAttribute('href')
  img.decode().then(() => takeOff(true)).catch(() => {})
})()
