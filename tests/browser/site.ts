import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview, type PreviewServer } from 'vite'
import { afterAll, beforeAll } from 'vitest'
import { launch, until } from './browser'

export const sizes = [[1440, 900], [1200, 900], [1024, 1024], [768, 1024], [390, 844]] as const

/** Phones shorter than the usual test size, where the sheet and the claim compete for room. */
export const shortSizes = [[360, 640], [390, 667], [390, 720], [390, 780], [390, 844]] as const

/** Every size the opening is checked at. */
export const openingSizes = [[360, 640], [390, 667], [390, 844], [430, 932], [740, 360], [768, 1024], [1024, 768], [1200, 900], [1366, 768], [1440, 900], [1920, 1080]] as const

type Page = Awaited<ReturnType<Awaited<ReturnType<typeof launch>>['open']>>

/** Opens a company from the first page, the way a reader does: the sample with its button, anything else through the real file picker. */
export async function choose(page: Page, input?: unknown) {
  await page.run(`document.querySelector('main[data-start] button.text-evidence').scrollIntoView({ block: 'center', behavior: 'instant' })`)
  if (input === undefined) await page.click(`document.querySelector('main[data-start] button.text-evidence')`)
  else await page.run(`(() => { const box = document.querySelector('input[type=file]'), held = new DataTransfer(); held.items.add(new File([${JSON.stringify(JSON.stringify(input))}], 'company.json', { type: 'application/json' })); box.files = held.files; box.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  await until('the report', () => page.run(`!!document.querySelector('#company')`))
  // The rupee sign is in a part of the fonts the first page does not need, so it arrives with the report.
  await page.run('document.fonts.ready.then(() => true)')
}

/** Builds the app as it would be released, serves it, and opens pages of it for the tests in a file. Each page starts, as it does for a reader, with no company, and then `input` or the sample is chosen. `start` opens the first page and stops there. */
export function useSite(input?: unknown) {
  let browser: Awaited<ReturnType<typeof launch>>
  let server: PreviewServer
  let url = ''
  const outDir = mkdtempSync(join(tmpdir(), 'filing-build-'))
  beforeAll(async () => {
    [browser] = await Promise.all([launch(), build({ logLevel: 'silent', build: { outDir, emptyOutDir: true }})])
    server = await preview({ logLevel: 'silent', build: { outDir }, preview: { port: 4300 } })
    url = server.resolvedUrls!.local[0]!
  }, 60_000)
  afterAll(async () => {
    await Promise.all([browser?.close(), server?.close()])
    rmSync(outDir, { recursive: true, force: true })
  }, 20_000)
  const start = (width: number, height: number, motion = false) => browser.open(url, width, height, motion)
  return {
    start,
    async open(width: number, height: number, motion = false) {
      const page = await start(width, height, motion)
      await choose(page, input)
      // Loading again means arriving again, and nothing is remembered, so the company is chosen again too.
      const { load } = page
      return { ...page, load: async () => { await load(); await choose(page, input) } }
    },
  }
}

/** Opens the report menu with its own button, as a reader would. Search, the sections, export and starting over are in it. */
export async function openMenu({ run, click }: Pick<Page, 'run' | 'click'>) {
  const shown = `document.querySelector('#report-menu').checkVisibility()`
  if (!await run(shown)) await click(`document.querySelector('header button[aria-controls="report-menu"]')`)
  await until('the report menu', () => run(shown))
}

/** Runs in the page: opens everything the report keeps folded, for tests about what is inside. */
export const openAll = `(async () => {
  const settle = () => new Promise((r) => setTimeout(r, 40))
  document.querySelector('[data-show-all][aria-pressed=false]')?.click()
  await settle()
  for (const b of document.querySelectorAll('main h3 button[aria-expanded=false]')) b.click()
  await settle()
})()`

/** Runs in the page: opens every filing reference in an area, one at a time, and lists anything that goes wrong. */
export const checkReferences = (within: string) => `(async () => {
  const settle = () => new Promise((r) => setTimeout(r, 8))
  // Closing is announced by an event, which can come late on a busy computer. What never happens is still reported.
  const reached = async (check) => { for (let i = 0; i < 200 && !check(); i++) await settle() }
  document.querySelector('[data-show-all][aria-pressed=false]')?.click()
  await settle()
  for (const b of document.querySelectorAll('main h3 button[aria-expanded=false]')) b.click()
  await settle()
  const header = document.querySelector('header'), main = document.querySelector('main'), panel = document.querySelector('dialog.evidence')
  const text = (cells) => cells.flatMap((e) => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()] }).filter((r) => r.width > 1)
  const box = (rects) => ({ left: Math.min(...rects.map((r) => r.left)), right: Math.max(...rects.map((r) => r.right)), top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)) })
  const references = [...document.querySelector('${within}').querySelectorAll('button[aria-label^="Open filing"], button[data-filings]')], problems = [], docks = {}
  const words = (s) => s.replace(/\\s+/g, '')
  for (const b of references) {
    const id = b.dataset.filings?.split(' ')[0] ?? b.querySelector('.font-mono, [data-id]').textContent
    const say = (m) => problems.push((b.closest('section[id]')?.id || 'opening') + ' ' + id + ': ' + m)
    const table = b.closest('[role=region]')
    b.scrollIntoView({ block: 'center', inline: table ? 'center' : 'nearest' })
    await settle()
    const area = b.closest('[data-claim-area]'), claim = [...area.querySelectorAll('[data-claim]')].filter((e) => e.closest('[data-claim-area]') === area)
    const before = { page: scrollY, table: table?.scrollLeft, claim: box(text(claim)), main: main.getBoundingClientRect().left, controls: header.getBoundingClientRect().bottom }
    b.focus(); b.click()
    await reached(() => panel.open && (panel.hasAttribute('data-alone') || document.querySelector('path[pathLength]').getAttribute('d')))
    if (!panel.open) { say('did not open'); continue }
    const p = panel.getBoundingClientRect(), now = box(text(claim)), top = header.getBoundingClientRect().bottom
    docks[panel.dataset.dock] = (docks[panel.dataset.dock] ?? 0) + 1

    // A claim and the least sheet that cannot share the room: the panel covers the page, and shows the whole claim itself.
    const alone = panel.hasAttribute('data-alone')
    if (alone) {
      docks.alone = (docks.alone ?? 0) + 1
      const said = panel.querySelector('[data-whole]'), seen = panel.querySelector('[data-scroll]').getBoundingClientRect()
      if (before.claim.bottom - before.claim.top + 24 + 176 <= innerHeight - top - 40) say('covers the page without need')
      if (words(said.textContent) !== words(claim.map((e) => e.textContent).join(''))) say('claim not repeated in full')
      for (const r of text([said])) if (r.top < seen.top || r.bottom > seen.bottom || r.left < 0 || r.right > innerWidth) { say('repeated claim cut off'); break }
      if (!panel.contains(document.activeElement)) say('focus left behind')
      if (Math.abs(scrollY - before.page) > 1) say('page moved behind the panel')
    }

    // The header and every control in it stay in place and on top.
    if (top !== before.controls || p.top < top - 0.5) say('panel over the header')
    for (const c of header.querySelectorAll('input, button, a')) {
      const r = c.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
      // On a phone the row of links scrolls, so some of them are past either edge.
      if (!c.checkVisibility() || x < 0 || x >= innerWidth) continue
      if (!c.contains(document.elementFromPoint(x, y))) say('header control covered: ' + (c.textContent || c.id))
    }
    // The page never moves sideways, and moves up or down only for a claim that would be covered.
    if (main.getBoundingClientRect().left !== before.main || getComputedStyle(main).transform !== 'none') say('page moved sideways')
    if (document.documentElement.scrollWidth > innerWidth) say('page is wider than the screen')
    const floor = panel.dataset.dock === 'sheet' ? p.top : innerHeight
    if (before.claim.top >= top + 8 && before.claim.bottom <= floor - 12 && Math.abs(scrollY - before.page) > 1) say('page scrolled for a visible claim')
    if (!table && Math.abs(now.left - before.claim.left) > 0.5) say('claim moved sideways')
    // The whole claim can be read.
    if (!alone) {
    if (now.left < 0 || now.right > innerWidth) say('claim outside the screen')
    if (now.top < top - 0.5) say('claim under the header')
    if (now.right > p.left && now.left < p.right && now.bottom > p.top) say('claim under the panel')
    }
    if (table) {
      const t = table.getBoundingClientRect(), first = table.querySelector('tbody tr > *'), pinned = (e) => getComputedStyle(e).position === 'sticky'
      for (const e of claim) { const r = e.getBoundingClientRect(); if (!pinned(e.closest('th, td')) && (r.left < (pinned(first) ? first.getBoundingClientRect().right : t.left) - 1 || r.right > t.right + 1)) say('claim cell hidden: ' + e.textContent) }
    }
    // The line reaches the panel, at the right filing.
    const line = document.querySelector('path[pathLength]'), length = line.getAttribute('d') ? line.getTotalLength() : 0
    if (alone) { if (length) say('line drawn over nothing') }
    else if (!length) say('no line')
    else {
      const end = line.getPointAtLength(length), off = panel.dataset.dock === 'sheet' ? end.y - p.top : panel.dataset.dock === 'left' ? end.x - p.right : end.x - p.left
      if (Math.abs(off) > 2) say('line misses the panel by ' + Math.round(off))
      // It never runs through other text, where it could look like a figure struck out.
      const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT), texts = [], range = document.createRange()
      while (walker.nextNode()) { const n = walker.currentNode; if (!n.textContent.trim() || claim.some((e) => e.contains(n)) || !n.parentElement.checkVisibility({ visibilityProperty: true }) || n.parentElement.closest('.sr-only')) continue; range.selectNodeContents(n); for (const r of range.getClientRects()) if (r.width > 1 && r.bottom > top && r.top < innerHeight) texts.push([r, n.textContent]) }
      for (let at = 0; at < length; at += 3) {
        const q = line.getPointAtLength(at)
        if (q.y <= top || (q.x > p.left - 2 && q.x < p.right + 2 && q.y > p.top)) continue
        const hit = texts.find(([r]) => q.x > r.left && q.x < r.right && q.y > r.top + 2 && q.y < r.bottom - 2)
        if (hit) { say('line crosses: ' + hit[1].slice(0, 30)); break }
      }
    }
    // Closing is always in reach, and nothing in the panel is out of reach.
    const x = panel.querySelector('button[aria-label="Close evidence"]'), c = x.getBoundingClientRect(), list = panel.querySelector('[data-scroll]')
    if (c.width < 44 || c.height < 44 || c.bottom > innerHeight || !x.contains(document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2))) say('close button out of reach')
    if (p.bottom > innerHeight + 0.5 || list.clientHeight < 100) say('panel too small or off the screen: ' + list.clientHeight)
    const was = list.scrollTop
    list.scrollTop = list.scrollHeight
    if (list.querySelector('ol').getBoundingClientRect().bottom > innerHeight - (parseFloat(getComputedStyle(panel).getPropertyValue('--safe-bottom')) || 0) + 1) say('end of the evidence cannot be reached')
    list.scrollTop = was
    if (!panel.querySelector('[data-active]')?.textContent.startsWith(id)) say('shows another filing')

    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await reached(() => !panel.open && !document.querySelector('[data-traced]'))
    if (panel.open) say('Escape did not close it')
    if (document.activeElement !== b) say('focus did not return')
    if (Math.abs(scrollY - before.page) > 1) say('page position lost')
    if (table && Math.abs(table.scrollLeft - before.table) > 1) say('table position lost')
    if (document.querySelector('[data-traced]') || document.body.style.paddingBottom) say('left something behind')
  }
  return { references: references.length, docks, problems }
})()`
