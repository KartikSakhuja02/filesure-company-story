import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyse } from '../../src/pipeline'
import { takeaway } from '../../src/ui/brief'
import { filingRecord } from '../../src/ui/filings'
import { accounts, longHistory } from '../helpers'
import { browserPath, until } from './browser'
import { checkReferences, openingSizes, useSite } from './site'

const report = (input: unknown) => { const x = analyse(input); if (!x.ok) throw new Error(x.error); return x.report }
const supplied = report(JSON.parse(readFileSync('Filings/filings.json', 'utf8')))
const record = filingRecord(supplied)

const panel = `document.querySelector('dialog.evidence')`
const button = (id: string) => `document.querySelector('[data-mark="${id}"] > button')`
/** The strip of filings is part of the register, which opens on request. */
const openRegister = `document.querySelector('[data-part="register"]').click()`
const counts = `document.querySelector('[data-counts]').textContent`

/** Runs in the page: anything in the opening that overlaps, sticks out, is too small, too faint, or misses what it points at. */
const inspect = `(() => {
  const problems = [], board = document.querySelector('.board'), scroller = document.querySelector('[data-scroller]')
  const boxes = (e) => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()].filter((b) => b.width > 1) }
  if (document.documentElement.scrollWidth > innerWidth) problems.push('page is wider than the screen: ' + document.documentElement.scrollWidth)
  // Text stays inside the opening, and off other text.
  const walker = document.createTreeWalker(board, NodeFilter.SHOW_TEXT), texts = []
  while (walker.nextNode()) {
    const n = walker.currentNode, e = n.parentElement
    if (!n.textContent.trim() || !e.checkVisibility() || e.closest('.sr-only')) continue
    // Glyph boxes include space above and below the letters, more so in large type.
    const slack = parseFloat(getComputedStyle(e).fontSize) * 0.24, r = document.createRange(); r.selectNodeContents(n)
    for (const b of r.getClientRects()) if (b.width > 1) texts.push({ e, n, left: b.left, right: b.right, top: b.top + slack, bottom: b.bottom - slack, scrolls: scroller?.contains(e) })
  }
  for (const t of texts) if (!t.scrolls && (t.left < 0 || t.right > innerWidth)) problems.push('sticks out: ' + t.n.textContent)
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => { if (a.n !== b.n && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom && b.top < a.bottom) problems.push('overlap: ' + a.n.textContent + ' / ' + b.n.textContent) }))
  // Contrast against the green.
  const light = (c) => { const [r, g, b] = c.match(/[\\d.]+/g).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  const green = getComputedStyle(board).backgroundColor
  for (const t of texts) if (!t.e.closest(':disabled') && contrast(getComputedStyle(t.e).color, t.e.closest('[data-play]') ? getComputedStyle(t.e.closest('[data-play]')).backgroundColor : green) < 4.5) problems.push('faint: ' + t.n.textContent)
  // Every mark can be hit, stands on the line, and has its whole ID.
  const marks = [...document.querySelectorAll('[data-mark]')], line = document.querySelector('[data-baseline]')?.getBoundingClientRect()
  for (const y of document.querySelectorAll('[data-year-name] > a')) { const b = y.getBoundingClientRect(); if (b.width < 44 || b.height < (matchMedia('(pointer: coarse)').matches ? 44 : 24)) problems.push('small year: ' + y.textContent + ' ' + b.height) }
  for (const m of marks) {
    const b = m.firstElementChild.getBoundingClientRect(), bar = m.querySelector('[data-bar]').getBoundingClientRect()
    if (b.width < 44 || b.height < 44) problems.push('small target: ' + m.dataset.mark + ' ' + b.width)
    if (Math.abs(bar.bottom - line.bottom) > 2) problems.push('off the line: ' + m.dataset.mark)
    if (m.querySelector('[data-id]').textContent !== m.dataset.mark) problems.push('ID changed: ' + m.dataset.mark)
  }
  const widths = marks.map((m) => m.getBoundingClientRect().width)
  if (widths.length && Math.max(...widths) - Math.min(...widths) > 1) problems.push('uneven spacing')
  const top = (s) => document.querySelector(s)?.getBoundingClientRect().top ?? Infinity
  return { problems: [...new Set(problems)], marks: marks.map((m) => m.dataset.mark), scrolls: scroller ? scroller.scrollWidth > scroller.clientWidth + 1 : false,
    ticks: document.querySelectorAll('[data-tick]').length, strokes: document.querySelectorAll('[data-bar] > i').length, name: document.querySelector('h1').textContent,
    order: ['h1', '[data-fact="revenue"]', '[data-fact="conclusion"]', '[data-fact="caveat"]', '#figures-chart', '#explore-title', '[data-strip]'].map(top) }
})()`
interface Seen { problems: string[]; marks: string[]; scrolls: boolean; ticks: number; strokes: number; name: string; order: number[] }

describe.skipIf(!browserPath)('the opening in a real browser', () => {
  const site = useSite()

  it.concurrent.each(openingSizes)('fits, reads and lines up at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    await page.run(openRegister)
    const seen = await page.run<Seen>(inspect)
    expect(seen.problems).toEqual([])
    expect(seen.name).toBe(supplied.company)
    expect(seen.marks).toEqual(record.marks.map((m) => m.id))
    expect([seen.strokes, seen.marks.length, seen.ticks]).toEqual([record.counts.rows, record.counts.filings, record.counts.dates])
    expect(await page.run(counts)).toBe('18 filings, in the order they were filed')
    // The full count is kept with the register, where every row is listed.
    expect(await page.run(`document.querySelector('#register').textContent`)).toContain('19 source rows, 18 filings, 17 filing dates')
    // Only the doubtful and the latest IDs are printed. The rest answer to a pointer, focus or a tap.
    expect(await page.run(`[...document.querySelectorAll('[data-mark] [data-id]')].filter((e) => getComputedStyle(e).visibility === 'visible').map((e) => e.textContent)`)).toEqual([supplied.years.find((y) => y.state === 'suspect')!.filing!.id, supplied.years.at(-1)!.filing!.id])
    // The figures come first, then the sentence and the warning, then the chart, and the detail after all of them.
    expect(seen.scrolls).toBe(width < 1024)
    expect(seen.order).toEqual([...seen.order].sort((a, b) => a - b))
    // It follows the window without a reload.
    if (width >= 1200) { await page.resize(1100, 900); await until('the strip to follow', async () => (await page.run<Seen>(inspect)).problems.length === 0) }
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent.each(openingSizes)('opens the evidence from every reference at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { problems, references } = await page.run<{ problems: string[]; references: number }>(checkReferences('.board'))
    expect(problems).toEqual([])
    // One way to every filing behind the figures and the sentence.
    expect(references).toBe(1)
    for (const [part, count, panel] of [['[data-history]', 5, 'timeline'], ['[data-record]', record.marks.length, 'register']] as const) {
      await page.run(`document.querySelector('[data-part="${panel}"]').click()`)
      const seen = await page.run<{ problems: string[]; references: number }>(checkReferences(part))
      expect(seen, part).toMatchObject({ problems: [], references: count })
    }
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent.each(openingSizes)('never moves a mark, whatever is pointed at, focused, opened or closed, at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    await page.run(openRegister)
    const moved = await page.run<string[]>(`(async () => {
      const wait = () => new Promise((r) => setTimeout(r, 20)), found = []
      const marks = [...document.querySelectorAll('[data-mark]')], bottoms = () => marks.map((m) => m.querySelector('[data-bar]').getBoundingClientRect().bottom + scrollY)
      document.querySelector('[data-strip]').scrollIntoView({ block: 'center', behavior: 'instant' })
      // The strip measures itself in the frame after it is first shown, which a busy computer can be slow to draw.
      const strip = document.querySelector('[data-strip]')
      for (let i = 0; i < 100 && (strip.querySelector('[data-scroller]').scrollWidth > strip.clientWidth + 4) !== strip.hasAttribute('data-scrolls'); i++) await wait()
      for (let i = 0, was = ''; i < 100 && was !== (was = bottoms().join()); i++) { await wait(); await wait() }
      const at = bottoms(), page = scrollY
      const check = (what, id) => { const by = Math.max(...bottoms().map((b, i) => Math.abs(b - at[i]))); if (by > 1) found.push(id + ' ' + what + ' moved the marks by ' + by) }
      for (const m of marks) {
        const b = m.querySelector('button'), id = m.dataset.mark, point = (type) => b.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse' }))
        point('pointerover'); await wait(); check('hover', id)
        // On a busy computer the words can take longer than one wait.
        const described = () => document.querySelector('[data-counts]').textContent.startsWith(id)
        for (let i = 0; i < 50 && !described(); i++) await wait()
        if (!described()) found.push(id + ' not described')
        check('describing', id)
        point('pointerout'); await wait(); check('leaving', id)
        b.focus({ preventScroll: true }); await wait(); check('focus', id)
        b.click(); await wait(); check('opening', id)
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(); check('closing', id)
        if (document.activeElement !== b) found.push(id + ' lost focus')
        if (Math.abs(scrollY - page) > 1) found.push(id + ' moved the page by ' + (scrollY - page))
      }
      return found
    })()`)
    expect(moved).toEqual([])
  }, 40_000)

  it.concurrent.each([[1280, 720], [1366, 768], [1440, 900], [1920, 1080]] as const)('answers the first questions on the first screen at %i by %i', async (width, height) => {
    const { run } = await site.open(width, height)
    // The figures, the summary, the story and the main warning whole, and a good part of the chart.
    expect(await run(`['h1', '[data-fact="revenue"]', '[data-fact="profit"]', '[data-fact="conclusion"]', '[data-play]', '[data-fact="caveat"]', '#figures [data-draw]', ...(innerHeight >= 900 ? ['[data-onward]'] : [])].filter((s) => document.querySelector(s).getBoundingClientRect().bottom > innerHeight)`)).toEqual([])
    expect(await run(`innerHeight - document.querySelector('#figures [data-draw]').getBoundingClientRect().top`)).toBeGreaterThan(150)
  }, 30_000)

  it.concurrent('keeps the page about a third as long as the full report, and says so little that it can be read in half a minute', async () => {
    for (const [width, height, most] of [[1440, 900, 1600], [390, 844, 2900]] as const) {
      const { run } = await site.open(width, height)
      expect(await run(`document.documentElement.scrollHeight`)).toBeLessThan(most)
      expect(await run(`[...document.querySelectorAll('[data-panel]')].filter((p) => p.checkVisibility()).length`)).toBe(0)
      expect(await run(`document.querySelector('[data-fact="conclusion"]').textContent.split(/\\s+/).length`)).toBeLessThanOrEqual(25)
      expect(await run(`document.querySelectorAll('[data-metrics] > div').length`)).toBe(2)
    }
  }, 30_000)

  it.concurrent('puts the figures, the summary, the warning and the story on a phone\'s first screen', async () => {
    const { run } = await site.open(390, 844)
    expect(await run(`['h1', '[data-fact="revenue"]', '[data-fact="profit"]', '[data-fact="conclusion"]', '[data-play]', '[data-fact="caveat"]', '#figures [data-draw] .recharts-line-dot'].filter((s) => document.querySelector(s).getBoundingClientRect().bottom > innerHeight)`)).toEqual([])
    expect(await run(`Math.min(...[...document.querySelectorAll('.board p, .board dt, .board dd, .board a, [data-glance] p')].filter((e) => e.checkVisibility()).map((e) => parseFloat(getComputedStyle(e).fontSize)))`)).toBeGreaterThanOrEqual(13)
  }, 30_000)

  it.concurrent.each([[1440, 900], [390, 844]] as const)('opens one part of the full report at a time, or all of them, by keyboard and by link, at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { run, press, click } = page
    const shown = () => run<string[]>(`[...document.querySelectorAll('[data-panel]')].filter((p) => p.checkVisibility()).map((p) => p.id.slice(5))`)
    await run(`document.querySelector('[data-onward] a:last-child').click()`)
    await until('the report', () => run(`document.activeElement.id === 'explore-title'`))
    const parts = await run<string[]>(`[...document.querySelectorAll('[data-part]')].map((b) => b.dataset.part)`)
    expect(parts).toEqual(['yearly-figures', 'timeline', 'checks', 'story', 'people', 'register'])
    for (const id of parts) {
      await run(`document.querySelector('[data-part="${id}"]').focus()`)
      await press('Enter')
      expect(await shown()).toEqual([id])
      expect(await run(`document.querySelector('[data-part="${id}"]').getAttribute('aria-expanded')`)).toBe('true')
    }
    await press('Enter')
    expect(await shown()).toEqual([])
    // Every link into a part opens it, puts it below the header and moves the keyboard there.
    for (const [link, id, focus] of [['[data-fact="caveat"] a', 'checks', 'checks-title'], ['#figures a[href="#yearly-figures"]', 'yearly-figures', 'yearly-figures-title'], ['[data-onward] a', 'timeline', 'timeline-title']] as const) {
      await run(`document.querySelector('${link}').scrollIntoView({ block: 'center', behavior: 'instant' })`)
      await click(`document.querySelector('${link}')`)
      expect(await shown(), link).toEqual([id])
      await until(link, () => run(`document.activeElement.id === '${focus}' && (() => { const t = document.activeElement.getBoundingClientRect().top; return t >= document.querySelector('header').getBoundingClientRect().bottom - 1 && t < innerHeight / 2 })()`))
    }
    // One of the other issues leads to that issue itself, opened.
    await run(`(() => { const a = document.createElement('a'); a.href = '#' + encodeURIComponent(document.querySelectorAll('#checks li[id^="finding-"]')[1].id); document.querySelector('[data-glance]').append(a); a.click(); a.remove() })()`)
    await until('the issue', () => run(`document.activeElement.getAttribute('aria-expanded') === 'true' && document.activeElement.closest('li').id === decodeURIComponent(location.hash.slice(1))`))
    await run('history.back()')
    await until('the way back', () => run(`location.hash === '#timeline'`))
    expect(await shown()).toEqual(['timeline'])
    await run(`document.querySelector('[data-show-all]').click()`)
    expect(await shown()).toEqual(parts)
    await run(`document.querySelector('[data-show-all]').click()`)
    expect(await shown()).toEqual([])
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent.each([[1440, 900], [390, 844], [740, 360]] as const)('gathers the filings behind the conclusion in one place at %i by %i', async (width, height) => {
    const { run, press } = await site.open(width, height)
    const group = `document.querySelector('[data-cover] [data-filings]')`, ids = takeaway(supplied).claim!.supports.map((s) => s.id)
    // The latest accounts, and the ones they are compared with.
    expect([...ids].sort()).toEqual([...supplied.changes.at(-1)!.revenuePct.sources].sort())
    expect(await run(`${group}.textContent`)).toBe('View sources')
    await run(`${group}.scrollIntoView({ block: 'center', behavior: 'instant' }); ${group}.focus({ preventScroll: true })`)
    await press('Enter')
    await until('the evidence', () => run(`${panel}.open`))
    const rows = `[...${panel}.querySelectorAll('[data-scroll] > ol > li')]`
    expect(await run(`${rows}.map((e) => e.querySelector('.font-mono').textContent)`)).toEqual(ids)
    // Each opens to its own record and says what it adds.
    for (const [i, id] of ids.entries()) {
      await run(`${rows}[${i}].querySelector('h3 button').click()`)
      await until(id, () => run(`${rows}[${i}].hasAttribute('data-active') && ${rows}[${i}].textContent.includes('original JSON')`))
      expect(await run<string>(`${rows}[${i}].querySelector('h3').textContent`)).toMatch(/FY \d{4}-\d{2}/)
    }
    await press('Escape')
    await until('focus to return', () => run(`!${panel}.open && document.activeElement === ${group}`))
  }, 30_000)

  it.concurrent.each([[1440, 900], [390, 844]] as const)('goes from a calendar year to that year in the timeline at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { run, press } = page
    await run(`document.querySelector('[data-show-all]').click()`)
    await until('the picker', () => run(`!!document.querySelector('#years input')`))
    const now = `document.activeElement.textContent`, years = record.years.map((y) => y.year)
    expect(await run(`[...document.querySelectorAll('[data-year-name] > a')].map((e) => e.textContent)`)).toEqual(years)
    expect(await run(`document.querySelectorAll('[data-year-name] > a[tabindex="0"]').length`)).toBe(1)
    // A marked financial year, and a filter that hides the calendar year.
    await run(`document.querySelectorAll('#years input')[3].click()`)
    const chosen = await run<string>(`document.querySelector('#years input:checked').value`)
    await run(`[...document.querySelectorAll('#timeline [role=group] button')].find((b) => b.textContent.startsWith('Directors')).click()`)
    await run(`document.querySelector('[data-year-name] > a[tabindex="0"]').focus()`)
    await press('Home')
    await press('ArrowRight')
    expect(await run(now)).toBe(years[1])
    expect(await run(`!!document.getElementById('filed-${years[1]}')`)).toBe(false)
    await press('Enter')
    await until('the year', () => run(`document.activeElement === document.querySelector('#filed-${years[1]} h3 button')`))
    await until('the page to arrive', () => run(`(() => { const r = document.activeElement.getBoundingClientRect(), top = document.querySelector('header').getBoundingClientRect().bottom; return r.top >= top && r.bottom < innerHeight })()`))
    expect(await run(`document.querySelector('#years input:checked').value`)).toBe(chosen)
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent.each([[360, 640], [390, 844]] as const)('opens the report menu, with search and export in it, at %i by %i', async (width, height) => {
    const { run, click, press, type } = await site.open(width, height)
    const button = `document.querySelector('header button[aria-controls="report-menu"]')`, input = `document.getElementById('search')`
    const header = await run(`document.querySelector('header').offsetHeight`)
    expect(await run(`[${input}.checkVisibility(), ${button}.getAttribute('aria-expanded')]`)).toEqual([false, 'false'])
    await click(button)
    await click(input)
    expect(await run(`[document.activeElement === ${input}, ${button}.getAttribute('aria-expanded'), document.querySelector('header').offsetHeight]`)).toEqual([true, 'true', header])
    // Its hint can be read in full.
    expect(await run(`(() => { const c = document.createElement('canvas').getContext('2d'), s = getComputedStyle(${input}); c.font = s.font; return c.measureText(${input}.placeholder).width <= ${input}.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) })()`)).toBe(true)
    expect(await run(`[...document.querySelectorAll('header button')].some((b) => b.getAttribute('aria-label') === 'Export JSON' && b.checkVisibility())`)).toBe(true)
    await type('loan')
    await press('Escape')
    expect(await run(`[${input}.value, ${input}.checkVisibility()]`)).toEqual(['', true])
    await press('Escape')
    expect(await run(`[${input}.checkVisibility(), document.activeElement === ${button}]`)).toEqual([false, true])
    // Closed with words in it, the button says the register is still narrowed.
    await click(button)
    await click(input)
    await type('loan')
    await click(button)
    expect(await run(`${button}.textContent`)).toBe('Report menu, showing rows that match “loan”')
  }, 30_000)

  it.concurrent.each([[1440, 900], [390, 844]] as const)('works by keyboard at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { run, press } = page
    await run(openRegister)
    const now = () => run<string>(`document.activeElement.closest('[data-mark]')?.dataset.mark`)
    const ids = record.marks.map((m) => m.id)
    // Out of the way, so it does not point at a mark that scrolls under it.
    await page.move(2, 2)
    // One stop in the Tab order, whatever the number of filings.
    expect(await run(`document.querySelectorAll('[data-mark] > button[tabindex="0"]').length`)).toBe(1)
    await run(`${button(ids.at(-1)!)}.focus()`)
    await press('ArrowLeft')
    expect(await now()).toBe(ids.at(-2))
    expect(await run(counts)).toContain('Unit requires verification.')
    await press('Home')
    expect(await now()).toBe(ids[0])
    await press('ArrowLeft')
    expect(await now()).toBe(ids[0])
    await press('ArrowRight')
    expect(await now()).toBe(ids[1])
    // What is focused is on screen, however far along the strip it is.
    expect(await run(`(() => { const r = document.activeElement.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth })()`)).toBe(true)
    expect(await run(`getComputedStyle(document.activeElement).outlineStyle`)).toBe('solid')
    await press('Enter')
    await until('the evidence', () => run(`${panel}.open && ${panel}.querySelector('[data-active]').textContent.startsWith(${JSON.stringify(ids[1])})`))
    // Green reaches the edge of the window though the scrollbar has gone.
    if (width >= 1024) expect(await run(`document.querySelector('.board').getBoundingClientRect().right`)).toBe(width)
    await press('Escape')
    await until('focus to return', async () => !(await run(`${panel}.open`)) && (await now()) === ids[1])
    await press('End')
    expect(await now()).toBe(ids.at(-1))
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent('describes a filing on hover and shows both rows of a repeated one', async () => {
    const { run, move, click } = await site.open(1440, 900)
    await run(openRegister)
    await run(`document.querySelector('[data-strip]').scrollIntoView({ block: 'center', behavior: 'instant' })`)
    const twice = record.marks.find((m) => m.rows.length > 1)!
    const p = await run<{ x: number; y: number }>(`(() => { const r = ${button(twice.id)}.getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 } })()`)
    const before = await run(`document.querySelector('[data-record]').offsetHeight`)
    await move(p.x, p.y)
    await until('the description', async () => (await run<string>(counts)).includes('Supplied in 2 rows, counted once.'))
    expect(await run(`document.querySelector('[data-record]').offsetHeight`)).toBe(before)
    await move(2, 2)
    await until('the counts to return', async () => (await run<string>(counts)).startsWith('18 filings'))
    await click(button(twice.id))
    await until('the evidence', () => run(`${panel}.open`))
    expect(await run(`${panel}.textContent`)).toContain('One filing supplied twice. Counted once in financial calculations.')
    expect(await run(`[...${panel}.querySelectorAll('[data-source-row]')].map((e) => e.textContent)`)).toEqual(twice.rows.map((f) => expect.stringMatching(f.status === 'duplicate' ? `^Row ${f.row} Duplicate` : `^Row ${f.row} Accepted`)))
  }, 30_000)

  it.concurrent.each([[360, 640], [390, 844], [768, 1024]] as const)('scrolls the strip by touch and by button at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { run, tap, swipe } = page
    await run(openRegister)
    const scroller = `document.querySelector('[data-scroller]')`
    const named = (name: string) => `[...document.querySelectorAll('[data-strip] button')].find((b) => b.textContent === '${name}')`
    // Touch makes the page header a little taller, so it is on before anything is measured.
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    await until('touch', () => run(`matchMedia('(pointer: coarse)').matches`))
    await run(`${scroller}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
    const whole = `(() => { const r = ${scroller}.getBoundingClientRect(); return [...document.querySelectorAll('[data-mark]')].map((m) => m.getBoundingClientRect()).filter((m) => m.right > r.left + 5 && m.left < r.right - 1.5).every((m) => m.left > r.left - 1 && m.right < r.right + 1) })()`
    // The note about the two loan filings is outside the part that scrolls, so all of it can be read wherever the strip is.
    const note = `(() => { const a = document.querySelector('[data-link-notes] a'), r = document.createRange(); r.selectNodeContents(a); return !a.closest('[data-scroller]') && [...r.getClientRects()].every((b) => b.left >= 0 && b.right <= innerWidth) && a.textContent })()`
    const link = record.links[0]!, words = `${record.marks[link.from]!.id}, ${record.marks[link.to]!.id} ${link.finding.title}`
    expect(await run(`document.querySelector('[data-scroller]').textContent.includes(${JSON.stringify(link.finding.title)})`)).toBe(false)
    // It opens at the latest filings, which the figures above come from.
    expect(await run(`[${named('Earlier')}.disabled, ${named('Later')}.disabled, !!document.querySelector('[data-more="before"]'), !!document.querySelector('[data-more="after"]')]`)).toEqual([false, true, true, false])
    const start = await run<number>(`${scroller}.scrollLeft`), y = await run<number>('scrollY')
    const at = await run<{ x: number; y: number }>(`(() => { const r = ${scroller}.getBoundingClientRect(); return { x: r.left + 60, y: r.top + r.height / 2 } })()`)
    await swipe(at.x, at.y, 200)
    await until('the strip to move', async () => (await run<number>(`${scroller}.scrollLeft`)) < start - 50)
    expect(await run('scrollY')).toBe(y)
    expect(await run(`${panel}.open`)).toBe(false)
    for (let i = 0; i < 12 && !(await run(`${named('Earlier')}.disabled`)); i++) { const b = await run<{ x: number; y: number; h: number }>(`(() => { const r = ${named('Earlier')}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height } })()`); expect(b.h).toBeGreaterThanOrEqual(44); await tap(b.x, b.y); await run('new Promise((r) => setTimeout(r, 120))'); await until('the strip to stop at whole marks', () => run(whole)); expect(await run(note)).toBe(words) }
    expect(await run(`${named('Earlier')}.disabled && !${named('Later')}.disabled`)).toBe(true)
    // A tap on a mark opens that filing.
    const first = record.marks[1]!.id
    const m = await run<{ x: number; y: number }>(`(() => { const r = ${button(first)}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
    await tap(m.x, m.y)
    await until('the evidence', () => run(`${panel}.open && ${panel}.querySelector('[data-active]').textContent.startsWith('${first}')`))
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent.each([true, false])('draws one line and nothing else (motion %s)', async (motion) => {
    const page = await site.open(1440, 900, motion)
    await page.early(`new MutationObserver((_, me) => { const o = document.querySelector('[data-opening]'); if (!o) return; me.disconnect(); requestAnimationFrame(() => {
      window.plays = document.getAnimations().filter((a) => a.animationName && o.contains(a.effect.target)).map((a) => { const t = a.effect.getComputedTiming(); return [a.animationName, t.delay, t.endTime, a.effect.target.closest('[data-mark]')?.dataset.mark] }) }) }).observe(document, { subtree: true, childList: true })`)
    await page.load()
    const plays = await until('the opening', () => page.run<[string, number, number, string?][]>('window.plays'))
    if (!motion) { expect(plays).toEqual([]); return }
    expect(plays.map((p) => p[0])).toEqual(['rule'])
    expect(Math.max(...plays.map((p) => p[2]))).toBeLessThanOrEqual(600)
  }, 30_000)
})

/** Made up here, to try shapes the supplied record does not have. */
const others: Record<string, { company: string; filings: unknown[] }> = {
  'a very long name and forty filings with long IDs, the doubtful one early': longHistory,
  'three filings, with a loss and the doubtful one last': { company: 'Ox LLP', filings: [accounts('A1', '2019-20', 900, 20), accounts('A2', '2020-21', 950, -12), accounts('A3', '2021-22', 9.8, 1)] },
  'four on one day, one undated, a repeat, a conflict and two loans out of order': {
    company: 'NATIONALCOOPERATIVEMANUFACTURING WORKS LIMITED',
    filings: [
      ...['D1', 'D2', 'D3', 'D4'].map((id) => ({ id, form: 'Director joined', filed: '2018-05-02', name: `Person ${id}` })), accounts('B1', '2018-19', 120, 4), accounts('B1', '2018-19', 120, 4), accounts('B1', '2018-19', 120, 4),
      accounts('B2', '2019-20', 125, 4), accounts('B3', '2019-20', 135, 4), accounts('B4', '2020-21', 140, 4), { ...accounts('B5', '2021-22', 150, 4), filed: 'unknown' },
      ...['X', 'Y'].flatMap((l, i) => [{ id: `P${i}`, form: 'Loan repaid', filed: `201${7 + i}-03-0${i + 1}`, lender: l, amount_inr: 500000 }, { id: `L${i}`, form: 'Loan registered', filed: `202${1 + i}-03-0${i + 1}`, lender: l, amount_inr: 500000 }]),
    ],
  },
  'no filings': { company: 'Empty Private Limited', filings: [] },
}

describe.skipIf(!browserPath).each(Object.entries(others))('an opening with %s', (_, input) => {
  const site = useSite(input)
  it.concurrent.each([[360, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]] as const)('fits at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    await page.run(openRegister)
    const seen = await page.run<Seen>(inspect)
    expect(seen.problems).toEqual([])
    expect(seen.name).toBe(input.company)
    expect(seen.marks).toEqual(filingRecord(report(input)).marks.map((m) => m.id))
    expect(page.problems).toEqual([])
  }, 30_000)
})
