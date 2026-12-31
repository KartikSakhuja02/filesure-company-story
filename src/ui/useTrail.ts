import { useEffect, useLayoutEffect, type RefObject } from 'react'
import { holdPage } from './Dialog'
import { cannotShareRoom, dockFor, scrollNeeded, sheetHeight, sideLine, type Rect } from './dock'

const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)'
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** While the story plays it covers the page, so its own bar and words stand in for the page's. */
export const film = () => document.querySelector<HTMLElement>('[data-film]')
const headerBottom = () => (film()?.querySelector('[data-film-bar]') ?? document.querySelector('header'))?.getBoundingClientRect().bottom ?? 0

/** The bottom of what can be seen. An on-screen keyboard covers the page without resizing it. Zooming in is not a keyboard. */
const floor = () => (visualViewport && Math.abs(visualViewport.scale - 1) < 0.01 ? Math.min(innerHeight, visualViewport.offsetTop + visualViewport.height) : innerHeight)

/** The marked claim nearest a filing reference. */
export function claimNear(reference: HTMLElement): HTMLElement[] {
  const area = reference.closest('[data-claim-area]')
  return area ? [...area.querySelectorAll<HTMLElement>('[data-claim]')].filter((e) => e.closest('[data-claim-area]') === area) : []
}

/** Lines of claim text on screen. Table cells scrolled out of sight are left out. */
function lines(claim: HTMLElement[]): DOMRect[] {
  return claim.flatMap((e) => {
    const range = document.createRange()
    range.selectNodeContents(e)
    return [...range.getClientRects()].filter((r) => r.width > 1 && r.right > 0 && r.left < innerWidth)
  })
}

/** Everything on the page for the line to avoid, measured from the top of the page: other text that can be seen, and lines it could be mistaken for. */
function otherText(claim: HTMLElement[]): Rect[] {
  const found: Rect[] = []
  const walker = document.createTreeWalker(film() ?? document.querySelector('main')!, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.textContent?.trim() || claim.some((e) => e.contains(node)) || !node.parentElement!.checkVisibility({ visibilityProperty: true }) || node.parentElement!.closest('.sr-only')) continue
    range.selectNodeContents(node)
    for (const r of range.getClientRects()) if (r.width > 1) found.push({ left: r.left, right: r.right, top: r.top + scrollY, bottom: r.bottom + scrollY })
  }
  for (const e of document.querySelectorAll('main [data-avoid]')) {
    const r = e.getBoundingClientRect()
    found.push({ left: r.left, right: r.right, top: r.top + scrollY, bottom: r.bottom + scrollY })
  }
  return found
}

/** Brings the claim's cells into view in a table that scrolls sideways. Returns how to put the table back. */
function showCells(claim: HTMLElement[]): () => void {
  const table = claim[0]?.closest<HTMLElement>('[role="region"]')
  if (!table || table.scrollWidth <= table.clientWidth) return () => {}
  const before = table.scrollLeft
  const pinned = (e: HTMLElement) => getComputedStyle(e.closest('th, td') ?? e).position === 'sticky'
  const cells = claim.filter((e) => !pinned(e)).map((e) => e.getBoundingClientRect())
  const column = table.querySelector('tbody tr > *')
  if (cells.length && column) {
    const box = table.getBoundingClientRect()
    const from = (getComputedStyle(column).position === 'sticky' ? column.getBoundingClientRect().right : box.left) + 8
    const [left, right] = [Math.min(...cells.map((r) => r.left)), Math.max(...cells.map((r) => r.right))]
    // The start of the claim wins when all of it cannot fit.
    table.scrollLeft += Math.min(Math.max(0, right + 8 - box.right), left - from) || Math.min(0, left - from)
  }
  return () => { table.scrollLeft = before }
}

const edges = (rects: DOMRect[]) => ({
  left: Math.min(...rects.map((r) => r.left)), right: Math.max(...rects.map((r) => r.right)),
  top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)),
})

/**
 * Opens the panel clear of the claim and the page header, and draws a line from the claim to the
 * filing in use. The page never moves sideways. It scrolls only when the claim would be covered.
 */
export function useTrail({ open, visit, id, claim, panel, path }: {
  open: boolean; visit: number; id: string | null; claim: RefObject<HTMLElement[]>; panel: RefObject<HTMLDialogElement | null>; path: RefObject<SVGPathElement | null>
}) {
  useLayoutEffect(() => {
    const box = panel.current
    if (!open || !box) return
    const traced = claim.current
    traced.forEach((e) => e.setAttribute('data-traced', ''))
    const putBack = showCells(traced)

    const story = film(), size = () => ({ viewport: innerWidth, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) })
    const place = () => {
      // The story's words are the full width of the screen. They wrap to leave a side free, so the picture stays in view.
      const beside = story && dockFor({ ...size(), left: 0, right: 0 })
      story?.style.setProperty('--beside', beside?.dock === 'right' ? `${beside.width}px` : '0px')
      const text = lines(traced)
      if (!text.length) return
      const at = edges(text)
      const { dock, width } = dockFor({ ...size(), left: at.left, right: at.right })
      box.dataset.dock = dock
      box.style.setProperty('--panel-width', `${width}px`)
      box.style.setProperty('--below-header', `${headerBottom()}px`)
      const bottom = floor()
      const safe = parseFloat(getComputedStyle(box).getPropertyValue('--safe-bottom')) || 0
      const space = { room: bottom - headerBottom(), claim: at.bottom - at.top, safe }
      // The story's words are at the foot of the screen, where the sheet would be. The panel repeats them instead.
      const alone = dock === 'sheet' && (!!film() || cannotShareRoom(space))
      box.toggleAttribute('data-alone', alone)
      box.style.setProperty('--sheet-height', `${alone ? space.room : sheetHeight({ view: bottom, ...space })}px`)
      box.style.setProperty('--keyboard', `${innerHeight - bottom}px`)
      // Not showModal(): the header has to stay usable.
      if (!box.open) { holdPage(); box.show() }
      const covered = dock === 'sheet' ? box.offsetHeight + innerHeight - bottom : 0
      // Room to lift a claim at the very end of the page above the sheet.
      document.body.style.paddingBottom = covered ? `${covered}px` : ''
      // The page holds still while someone types in the search box, though the keyboard has just taken half the screen.
      if (alone || film() || document.activeElement?.matches('input')) return
      const top = scrollNeeded(at, headerBottom() + 8, innerHeight - covered - 12)
      if (top) scrollBy({ top })
    }
    place()
    addEventListener('resize', place)
    visualViewport?.addEventListener('resize', place)
    return () => {
      removeEventListener('resize', place)
      visualViewport?.removeEventListener('resize', place)
      traced.forEach((e) => e.removeAttribute('data-traced'))
      document.body.style.paddingBottom = ''
      story?.style.removeProperty('--beside')
      putBack()
    }
  }, [open, visit, claim, panel])

  useEffect(() => {
    const [box, line] = [panel.current, path.current]
    if (!open || !box || !line) return
    let frame = 0
    let others = otherText(claim.current)
    const opening = document.querySelector('.board')
    const shade = line.parentElement!.querySelector('linearGradient')!
    const draw = () => {
      const green = opening?.getBoundingClientRect().bottom ?? 0
      shade.setAttribute('y1', String(green))
      shade.setAttribute('y2', String(green + 1))
      const text = lines(claim.current)
      // With the page covered there is nothing to draw a line from. The panel repeats the claim instead.
      if (!text.length || box.hasAttribute('data-alone')) { line.setAttribute('d', ''); return }
      const last = text.reduce((a, b) => (b.bottom > a.bottom + 2 || (Math.abs(b.bottom - a.bottom) <= 2 && b.right > a.right) ? b : a))
      // A large figure's text box runs well below its digits, which have nothing under the line.
      const figure = claim.current[0]?.closest('[data-figure]')
      const y = last.bottom + 3 - (figure ? parseFloat(getComputedStyle(figure).fontSize) * 0.18 : 0)
      const { dock } = box.dataset
      if (dock === 'sheet') {
        // A line of the claim can be in several pieces, because a year is kept whole. It is followed back to where it starts.
        const start = text.filter((r) => Math.abs(r.bottom - last.bottom) <= 4).sort((a, b) => b.left - a.left).reduce((from, r) => (r.right >= from - 8 ? Math.min(from, r.left) : from), last.left)
        const foot = floor() - box.offsetHeight, own = Math.max(4, start - 8)
        // Down beside the claim. Where words lie further down, it turns above them and goes on along the edge of the page.
        const below = others.filter((r) => r.left < own + 2 && r.right > own - 2 && r.bottom - scrollY > y + 4 && r.top - scrollY < foot).map((r) => r.top - scrollY)
        const turn = below.length && own > 12 ? Math.max(y + 12, Math.min(...below) - 4) : null
        line.setAttribute('d', `M${last.right} ${y} H${own + 6} Q${own} ${y} ${own} ${y + 6} ${turn === null ? '' : `V${turn - 6} Q${own} ${turn} ${own - 6} ${turn} H12 Q6 ${turn} 6 ${turn + 6} `}V${foot}`)
        return
      }
      const list = box.querySelector('[data-scroll]')!.getBoundingClientRect()
      const target = box.querySelector('[data-active]')?.getBoundingClientRect()
      const end = Math.min(Math.max((target?.top ?? list.top) + 22, list.top + 6), list.bottom - 6)
      const side = dock === 'left' ? 'left' : 'right'
      const texts = others.map((r) => ({ left: r.left, right: r.right, top: r.top - scrollY, bottom: r.bottom - scrollY }))
      const from = (claim: Rect) => sideLine({ claim, y, dock: side, edge: side === 'left' ? box.offsetWidth : innerWidth - box.offsetWidth, end, texts })
      // From beside the whole claim, or from its lowest line alone where a note next to that leaves no way out.
      line.setAttribute('d', from(edges(text)) || from(edges(text.filter((r) => last.bottom - r.bottom <= 8))))
    }
    // The page may still be scrolling into place, so the line follows it for a moment.
    const until = performance.now() + 1200
    const follow = () => { draw(); if (performance.now() < until) frame = requestAnimationFrame(follow) }
    follow()
    if (!still()) line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 480, easing: EASE })
    addEventListener('scroll', draw, { passive: true, capture: true })
    const resized = () => { others = otherText(claim.current); draw() }
    addEventListener('resize', resized)
    visualViewport?.addEventListener('resize', resized)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('scroll', draw, { capture: true })
      removeEventListener('resize', resized)
      visualViewport?.removeEventListener('resize', resized)
      line.setAttribute('d', '')
    }
  }, [open, visit, id, claim, panel, path])
}
