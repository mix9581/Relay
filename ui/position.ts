/** Layout in CSS pixels, independent of the page's font size and writing direction. */
export type Position = { left: boolean, top: boolean, height: number, gap: number, width: number }
export type Target = Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>
type Layout = { width: number, height: number, left: boolean, large: boolean, folded: boolean }

export function placement(layout: Layout, target?: Target | null): Position {
  const { width, height, left, large, folded } = layout
  const gap = Math.min(width, height) < 490 ? 8 : 18
  const maxWidth = Math.max(0, width - 2 * gap)
  const maxHeight = Math.max(0, height - 2 * gap)
  const base = {
    left, top: false, gap,
    width: Math.min(maxWidth, folded ? 300 : large ? 420 : 374),
    height: Math.min(maxHeight, folded ? 88 : large ? 820 : 728),
  }
  if (!target || target.y > height || target.x > width ||
      target.x + target.width < 0 || target.y + target.height < 0) return base
  const clearance = 14
  const freeRight = width - (target.x + target.width) - gap - clearance
  const freeLeft = target.x - gap - clearance
  const freeTop = Math.floor(target.y - gap - clearance)
  const freeBottom = Math.floor(height - (target.y + target.height) - gap - clearance)
  if (freeBottom >= base.height || (left ? freeLeft : freeRight) >= base.width) return base
  if ((left ? freeRight : freeLeft) >= base.width) return { ...base, left: !left }
  if (freeTop >= base.height) return { ...base, top: true }

  // Leave a large enough reading area and constrain the scroll container instead
  // of covering a small highlighted control. A fully occupied screen may still
  // require the user to fold the panel.
  const available = Math.max(freeTop, freeBottom)
  const minWidth = folded ? 195 : large ? 366 : 315
  const side = Math.max(freeLeft, freeRight)
  if (side >= minWidth && available < Math.min(420, base.height)) {
    return { ...base, left: freeLeft > freeRight, width: Math.floor(side) }
  }
  if (available >= (folded ? 48 : 194)) return { ...base, top: freeTop > freeBottom, height: available }
  return { ...base, left: freeLeft > freeRight, top: freeTop > freeBottom }
}
