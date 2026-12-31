import { describe, expect, it } from 'vitest'
import { longWords } from '../helpers'
import { browserPath, until } from './browser'
import { openAll, openMenu, useSite } from './site'

const widths = [[360, 640], [390, 844], [768, 1024], [1440, 900]] as const
const fits = 'document.documentElement.scrollWidth <= document.documentElement.clientWidth'

/** Runs in the page: anything in the timeline or lists that a long word squeezes or covers, and any register row out of reach. */
const inspect = `(() => {
  const problems = [], seen = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width } }
  const apart = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1
  for (const li of document.querySelectorAll('#timeline [data-spine] li[data-claim-area]')) {
    const date = li.querySelector('p'), id = li.querySelector('button .font-mono'), text = li.querySelector('h4'), name = id.textContent.slice(0, 5)
    const words = document.createRange(); words.selectNodeContents(date)
    if (!apart(seen(words), seen(id)) || !apart(seen(words), seen(text))) problems.push(name + ' date covered')
    if (seen(text).width < 170) problems.push(name + ' text squeezed to ' + seen(text).width)
  }
  // The milestones above it: a year, what was filed, and the way to its source.
  for (const li of document.querySelectorAll('[data-history] li[data-claim-area]')) {
    const words = (e) => { const r = document.createRange(); r.selectNodeContents(e); return seen(r) }
    const year = li.firstElementChild, text = li.querySelector('[data-claim]'), source = li.querySelector('[data-filings]'), name = 'milestone ' + year.textContent
    if (!apart(words(year), words(text)) || !apart(words(year), seen(source))) problems.push(name + ' year covered')
    if (seen(text.parentElement).width < 170) problems.push(name + ' text squeezed to ' + seen(text.parentElement).width)
    for (const e of [text, source]) if (e.scrollWidth > e.parentElement.clientWidth + 1 || seen(e).left < seen(li).left - 1 || seen(e).right > seen(li).right + 1) problems.push(name + ' runs out of its place')
    if (!source.dataset.filings) problems.push(name + ' has no source')
  }
  for (const e of document.querySelectorAll('main .font-mono, main [data-id], main [data-claim], #people li span')) {
    if (e.closest('[data-scroller], [role=region]') || !e.checkVisibility()) continue
    const r = seen(e)
    if (r.width && (r.left < -1 || r.right > innerWidth + 1)) problems.push('off the screen: ' + e.textContent.slice(0, 20))
  }
  for (const box of document.querySelectorAll('main [role=region]')) {
    box.scrollLeft = 1e6
    const last = seen(box.querySelector('tbody tr').lastElementChild)
    if (last.right > seen(box).right + 1 || last.left < seen(box).left) problems.push('last column out of reach')
    box.scrollLeft = 0
  }
  return problems
})()`

describe.skipIf(!browserPath).each([[32, 48], [112, 160]])('IDs of %i and names of %i characters without a break', (idLength, nameLength) => {
  const input = longWords(idLength, nameLength), site = useSite(input)
  it.concurrent.each(widths)('stay whole and inside the page at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    await page.run(openAll)
    const { run } = page
    // Everything that starts closed is opened, so nothing can hide a problem.
    await run(`document.querySelectorAll('#checks [aria-expanded="false"][aria-controls^="rows-"]').forEach((b) => b.click())`)
    expect(await run(fits)).toBe(true)
    expect(await run(`[document.querySelectorAll('#timeline [data-spine] li[data-claim-area]').length, document.querySelectorAll('[data-history] li[data-claim-area]').length > 0]`)).toEqual([new Set((input.filings as { id: string }[]).map((f) => f.id)).size, true])
    expect(await run(inspect)).toEqual([])
    // No value is shortened: every ID, name and lender is on the page in full.
    const text = await run<string>(`document.querySelector('main').textContent`)
    for (const f of input.filings as { id: string; name?: string; lender?: string; directors?: string[] }[]) for (const v of [f.id, f.name, f.lender, ...(f.directors ?? [])]) if (v) expect(text).toContain(v)
    // The evidence for each kind of claim fits too.
    for (const from of ['.board [data-filings]', '[data-record] [data-mark] > button', '[data-history] [data-filings]', '#story button[aria-haspopup]', '#timeline [data-spine] button[aria-haspopup]', '#people button[aria-haspopup]', '#register button[aria-haspopup]']) {
      await run(`(() => { const b = document.querySelector('${from}'); b.scrollIntoView({ block: 'center' }); b.focus(); b.click() })()`)
      await until('the panel', () => run(`!!document.querySelector('dialog.evidence[open] [data-active]')`))
      expect(await run(`(() => { const box = document.querySelector('dialog.evidence [data-scroll]'); return ${fits} && box.scrollWidth <= box.clientWidth })()`), from).toBe(true)
      await run(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`)
      await until('the panel to close', () => run(`!document.querySelector('dialog.evidence').open`))
    }
    expect(page.problems).toEqual([])
  }, 60_000)
})

describe.skipIf(!browserPath)('the supplied record', () => {
  const site = useSite()
  const link = `document.querySelector('header nav [aria-current]')`
  const menu = `document.querySelector('#report-menu')`
  /** In the open menu, whole and on top. */
  const inView = `(() => { if (!${link}?.checkVisibility()) return false; const r = ${link}.getBoundingClientRect(), box = ${menu}.getBoundingClientRect(); return r.height > 0 && r.top >= box.top && r.bottom <= Math.min(innerHeight, box.bottom) && r.left >= Math.max(0, box.left) && r.right <= Math.min(innerWidth, box.right) && ${link}.contains(document.elementFromPoint(r.left + 20, r.top + r.height / 2)) })()`

  it.concurrent.each(widths)('marks the current section in the report menu, in view, at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { run, press, resize } = page
    await run(openAll)
    for (const id of ['register', 'story', 'people', 'figures', 'checks']) {
      await run(`document.getElementById('${id}').scrollIntoView({ behavior: 'instant' })`)
      await until(id, () => run(`${link}?.hash === '#${id}'`))
      const y = await run<number>('scrollY')
      await openMenu(page)
      await until(`the link to ${id}`, () => run(inView), 3000)
      expect(await run(`document.querySelectorAll('header nav [aria-current]').length`)).toBe(1)
      expect(await run('scrollY')).toBe(y)
      await press('Escape')
    }
    // Scrolling the links by hand is left alone while the section stays the same.
    // Only a short screen has more menu than room.
    await resize(width, 360)
    await openMenu(page)
    const moved = await run<number>(`(() => { ${menu}.scrollTop = 60; return ${menu}.scrollTop })()`)
    expect(moved).toBe(60)
    await run(`(async () => { scrollBy({ top: 5, behavior: 'instant' }); for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame) })()`)
    expect(await run(`${menu}.scrollTop`)).toBe(moved)
  }, 30_000)

  it.concurrent.each(widths)('names the search beside its results, and clears it, at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { run, click, type, press } = page
    await openMenu(page)
    await click(`document.querySelector('#search')`)
    expect(await run(`document.activeElement.id`)).toBe('search')
    await type('loan')
    await press('Enter')
    const bar = `document.querySelector('#register [data-search]')`
    await until('the search bar', () => run(`!!${bar} && ${link}?.hash === '#register'`))
    expect(await run(`${bar}.querySelector('p').textContent`)).toBe('2 of 19 rows match “loan”')
    await until('the bar on screen, over the table', () => run(`(() => { const b = ${bar}.getBoundingClientRect(); return b.top > 0 && b.bottom < innerHeight && b.bottom <= document.querySelector('#register table').getBoundingClientRect().top })()`))
    expect(await run(`${menu}.checkVisibility()`)).toBe(false)
    await openMenu(page)
    await until('its link to be in view', () => run(inView))
    await press('Escape')
    await run(`${bar}.querySelector('button').focus()`)
    await press('Enter')
    expect(await run(`document.querySelectorAll('#register tbody tr').length + ' ' + document.querySelector('#search').value + !${bar} + ' ' + document.activeElement.getAttribute('aria-label')`)).toBe('19 true Filing register')
  }, 30_000)

  it.concurrent.each(widths)('keeps source rows closed until asked for at %i by %i', async (width, height) => {
    const { run, press } = await site.open(width, height)
    const button = `document.querySelector('#checks [aria-controls^="rows-"]')`, rows = `document.getElementById(${button}.getAttribute('aria-controls'))`
    await run(`document.querySelector('[data-part="checks"]').click()`)
    // The finding itself starts closed. Opening it does not open its rows.
    expect(await run(`document.querySelector('#checks [aria-controls^="body-"]').getAttribute('aria-expanded')`)).toBe('false')
    await run(`document.querySelector('#checks [aria-controls^="body-"]').click()`)
    expect(await run(`${button}.textContent + ' ' + ${button}.getAttribute('aria-expanded') + ' ' + ${rows}.checkVisibility()`)).toBe('View original source rows (3) false false')
    await run(`${button}.focus()`)
    await press('Enter')
    expect(await run(`${button}.textContent + ' ' + ${button}.getAttribute('aria-expanded') + ' ' + ${rows}.checkVisibility() + ' ' + (document.activeElement === ${button})`)).toBe('Hide original source rows (3) true true true')
    // Exactly as supplied.
    const shown = await run<string[]>(`[...${rows}.querySelectorAll('code')].map((c) => c.textContent)`)
    const { filings } = JSON.parse((await import('node:fs')).readFileSync('Filings/filings.json', 'utf8')) as { filings: { id: string }[] }
    expect(shown).toEqual(['S1239', 'S1204', 'S1266'].map((id) => JSON.stringify(filings.find((f) => f.id === id))))
    expect(await run(fits)).toBe(true)
  }, 30_000)
})
