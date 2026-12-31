import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyseText } from '../../src/pipeline'
import { browserPath, pause, until } from './browser'
import { openAll, openMenu, sizes, useSite } from './site'

const text = readFileSync('Filings/filings.json', 'utf8')
const source = JSON.parse(text).filings as { id: string; filed: string }[]
const result = analyseText(text)
if (!result.ok) throw new Error('The dataset did not load')
const { timeline, findings } = result.report

/** Runs in the page, before its own code: steps through each animation as it starts and inspects the text at every step. */
const watch = `(() => {
  const hidden = (root) => {
    const found = [], walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const e = walker.currentNode.parentElement
      if (!walker.currentNode.textContent.trim() || !e.getClientRects().length || e.closest('.sr-only, [hidden], svg, [data-mark]:not([data-named]) [data-id]')) continue
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) { found.push(walker.currentNode.textContent.slice(0, 40)); continue }
      for (let up = e; up && up !== document; up = up.parentElement) { const s = getComputedStyle(up); if (s.opacity !== '1' || (up !== document.body && s.clipPath !== 'none' && s.position !== 'absolute')) { found.push('faded: ' + walker.currentNode.textContent.slice(0, 40)); break } }
    }
    return found
  }
  const place = (e) => { const b = e.getBoundingClientRect(); return e.textContent + '@' + b.left.toFixed(1) + ',' + b.top.toFixed(1) }
  const inspect = (root, still) => {
    const moving = document.getAnimations().filter((a) => a.animationName && root.contains(a.effect.target)), problems = new Set()
    const times = moving.map((a) => a.effect.getComputedTiming()), end = Math.max(0, ...times.map((t) => t.endTime))
    const fixed = [...root.querySelectorAll(still)], words = root.textContent
    moving.forEach((a) => { a.pause(); a.currentTime = end })
    const final = fixed.map(place).join('|')
    for (const share of [0, 0.1, 0.25, 0.5, 0.75, 0.95]) {
      moving.forEach((a) => { a.currentTime = end * share })
      hidden(root).forEach((h) => problems.add(share + ' ' + h))
      if (fixed.map(place).join('|') !== final) problems.add(share + ' something fixed moved')
      if (root.textContent !== words) problems.add(share + ' text changed')
      if (document.documentElement.scrollWidth > innerWidth) problems.add(share + ' page wider than the screen')
    }
    moving.forEach((a) => { a.currentTime = 0; a.play() })
    return { names: [...new Set(moving.map((a) => a.animationName))].sort(), end, fixed: fixed.length, problems: [...problems],
      delays: moving.filter((a) => a.animationName === 'settle-marker').map((a) => a.effect.getTiming().delay) }
  }
  window.seen = { openings: [], years: {}, rules: {}, hidden }
  new MutationObserver((changes) => {
    for (const { target, addedNodes, type } of changes) {
      if (type === 'childList') for (const n of addedNodes) { const o = n.nodeType === 1 && (n.matches('[data-opening]') ? n : n.querySelector('[data-opening]')); if (o) window.seen.openings.push(inspect(o, 'h1, dd, [data-claim], dt')) }
      else if (target.dataset.spine === 'drawing') (window.seen.years[target.id] ??= []).push(inspect(target, 'h3 span, [data-claim-area] > div > p:first-child'))
      else if (target.dataset.rule === 'drawing') (window.seen.rules[target.parentElement.id] ??= []).push(inspect(target.parentElement, 'h2'))
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-spine', 'data-rule'] })
})()`
const states = (kind: string) => `[...document.querySelectorAll('[data-${kind}]')].map((e) => e.dataset.${kind})`
const toggle = (key: string) => `document.querySelector('[aria-controls="body-${key}"]')`
const fold = (key: string) => `document.getElementById('body-${key}')`

describe.skipIf(!browserPath)('timeline and page motion in a real browser', () => {
  const site = useSite()

  it.concurrent.each(sizes)('draws lines once and never hides a word at %i px', async (width, height) => {
    const page = await site.open(width, height, true)
    const { run } = page
    await page.early(watch)
    await page.load()

    // The opening: over within 600ms, its figures fixed, its text there from the first frame.
    const openings = await run<{ names: string[]; end: number; fixed: number; problems: string[] }[]>('window.seen.openings')
    expect(openings).toHaveLength(1)
    expect(openings[0]!.problems).toEqual([])
    expect(openings[0]!.names).toContain('rule')
    expect(openings[0]!.end).toBeGreaterThan(0)
    expect(openings[0]!.end).toBeLessThanOrEqual(600)
    expect(openings[0]!.fixed).toBeGreaterThan(6)
    await until('the opening to end', () => run(`!document.querySelector('[data-opening]')`))

    // The records are opened from the top of the page, before their lines have been drawn.
    await run(`document.querySelector('[data-show-all]').click()`)
    await run(`document.querySelector('[data-all-records]').click()`)
    // Further down, lines are still waiting. The words beside them are not.
    expect(await run(states('spine'))).toContain('waiting')
    expect(await run(`window.seen.hidden(document.querySelector('main'))`)).toEqual([])

    // Down the page, as a reader would go, and back up again.
    const steps = await run<number>('Math.ceil(document.documentElement.scrollHeight / (innerHeight * 0.6))')
    for (let i = 0; i <= steps; i++) await run(`scrollTo({ top: innerHeight * 0.6 * ${i}, behavior: 'instant' }); (async () => { for (let n = 0; n < 4; n++) await new Promise(requestAnimationFrame) })()`)
    await until('every line to finish', () => run(`[...${states('spine')}, ...${states('rule')}].every((s) => s === 'done')`))
    await run(`scrollTo({ top: 0, behavior: 'instant' })`)
    await pause(200)
    const seen = await run<{ openings: unknown[]; years: Record<string, any[]>; rules: Record<string, any[]> }>('({ ...window.seen, hidden: undefined })')
    expect(seen.openings).toHaveLength(1)
    expect(Object.keys(seen.years)).toHaveLength(new Set(timeline.map((e) => e.filing.filed.iso!.slice(0, 4))).size)
    for (const [year, plays] of Object.entries(seen.years)) {
      expect(plays, year).toHaveLength(1)
      expect(plays[0].problems, year).toEqual([])
      expect(plays[0].names).toEqual(['grow', 'settle', 'settle-marker'])
      expect(plays[0].delays).toEqual(plays[0].delays.map((_: number, i: number) => Math.min(i, 8) * 80))
    }
    expect(Object.keys(seen.rules).sort()).toEqual(['checks', 'people', 'register', 'story', 'timeline', 'yearly-figures'])
    for (const [id, plays] of Object.entries(seen.rules)) { expect(plays, id).toHaveLength(1); expect(plays[0].problems, id).toEqual([]); expect(plays[0].names).toContain('rule') }

    // Filtering brings years back finished.
    await run(`[...document.querySelectorAll('#timeline [aria-pressed]')].at(-1).click()`)
    await run(`document.querySelector('#timeline [aria-pressed]').click()`)
    expect(await run<string[]>(states('spine'))).not.toContain('waiting')
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent.each(sizes)('has nothing to wait for when motion is reduced at %i px', async (width, height) => {
    const page = await site.open(width, height)
    const { run } = page
    await page.early(watch)
    await page.load()
    expect(await run('window.seen.openings.map((o) => o.names.length + o.end)')).toEqual([0])
    expect(await run(`[...new Set([...${states('spine')}, ...${states('rule')}])].join()`)).toBe('done')
    expect(await run('getComputedStyle(document.documentElement).scrollBehavior')).toBe('auto')
    await run(`document.querySelector('[data-part="checks"]').click()`)
    const closed = findings.at(0)!.key
    await run(`${toggle(closed)}.click()`)
    await until('the finding to open', () => run(`${toggle(closed)}.getAttribute('aria-expanded') === 'true' && ${fold(closed)}.checkVisibility()`))
    await run(`${toggle(closed)}.click()`)
    await until('the finding to close', () => run(`${toggle(closed)}.getAttribute('aria-expanded') === 'false'`))
    expect(await run(`getComputedStyle(${fold(closed)}).display + document.getAnimations().length`)).toBe('none0')
  }, 30_000)

  it.concurrent.each(sizes)('groups filings by the calendar year they were filed at %i px', async (width, height) => {
    const { run } = await site.open(width, height)
    await run(openAll)
    const groups = await run<{ year: string; events: { date: string; id: string; marker: string; points: number; shown: boolean }[] }[]>(`[...document.querySelectorAll('[data-spine]')].map((g) => ({
      year: g.querySelector('h3 .font-serif').textContent,
      events: [...g.querySelectorAll('[data-claim-area]')].map((e) => ({ date: e.querySelector('p').textContent, id: e.querySelector('button').textContent, marker: e.querySelector('[data-marker-kind]').dataset.markerKind, points: e.querySelectorAll('a[href^="#finding"]').length, shown: [...e.querySelectorAll('p, h4, button')].every((x) => x.checkVisibility()) })),
    }))`)
    const events = groups.flatMap((g) => g.events)
    expect(events.map((e) => e.id)).toEqual(timeline.map((e) => e.filing.id))
    for (const g of groups) for (const e of g.events) {
      expect(g.year).toMatch(/^Filed in \d{4}$/)
      expect(e.shown).toBe(true)
      const [, day, month, year] = e.date.match(/^Filed (\d{1,2}) (\w{3}) (\d{4})$/)!
      expect(year, e.id).toBe(g.year.slice(-4))
      // Against the source file itself, whichever way round it writes the date.
      const iso = `${year}-${String('JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(month!) / 3 + 1).padStart(2, '0')}-${day!.padStart(2, '0')}`
      const written = source.filter((f) => f.id === e.id).map((f) => f.filed.split(/\D/))
      expect(written.map((d) => (d[0]!.length === 4 ? d : [...d].reverse()).join('-')), e.id).toContain(iso)
      if (e.marker === 'hollow') expect(e.points, e.id).toBeGreaterThan(0)
    }
    expect(new Set(events.map((e) => e.marker))).toEqual(new Set(['solid', 'hollow']))
    expect(await run(`document.querySelector('#timeline').textContent.includes('do not say when the events themselves happened')`)).toBe(true)
  }, 30_000)

  it.concurrent.each(sizes)('opens and closes a finding smoothly, by keyboard and pointer, at %i px', async (width, height) => {
    const page = await site.open(width, height, true)
    const { run, press } = page
    // Played ten times slower, so a busy computer cannot finish it before it is measured. The stated length stays the same.
    await page.send('Animation.enable')
    await page.send('Animation.setPlaybackRate', { playbackRate: 0.1 })
    const first = findings[0]!
    const button = toggle(first.key), body = fold(first.key)
    await run(`document.querySelector('[data-part="checks"]').click()`)
    await run(`${button}.scrollIntoView({ block: 'center', behavior: 'instant' }); ${button}.focus()`)
    // It starts closed.
    expect(await run(`${button}.getAttribute('aria-expanded') + getComputedStyle(${body}).display`)).toBe('falsenone')
    await press('Enter')
    await until('the finding to open', () => run(`${body}.offsetHeight > 0 && ${body}.getAnimations().map((a) => a.finish()).length >= 0 && ${body}.getAnimations().length === 0`))
    const full = await run<number>(`${body}.offsetHeight`)
    expect(full).toBeGreaterThan(100)

    /** Heights part-way and at the end, after pressing Enter. The transition is held as it starts. */
    const heights = async () => {
      await run(`window.half = null; ${body}.addEventListener('transitionrun', () => {
        const all = ${body}.getAnimations(); all.forEach((a) => { a.pause(); a.currentTime = 60 })
        window.half = { height: ${body}.offsetHeight, longest: Math.max(...all.map((a) => a.effect.getComputedTiming().endTime)) }
        all.forEach((a) => a.finish())
      }, { once: true })`)
      await press('Enter')
      const half = await until('the finding to start moving', () => run<{ height: number; longest: number } | null>('window.half'))
      expect(half.longest).toBe(220)
      await until('the finding to stop', () => run(`${body}.getAnimations().length === 0`))
      return [half.height, await run<number>(`${body}.offsetHeight`)]
    }
    const closing = await heights()
    expect(closing.some((h) => h > 0 && h < full)).toBe(true)
    expect(closing.at(-1)).toBe(0)
    // Closed is really closed: out of the tab order, and out of a screen reader's way.
    expect(await run(`${button}.getAttribute('aria-expanded') + ' ' + getComputedStyle(${body}).display + ' ' + (document.activeElement === ${button})`)).toBe('false none true')
    const read = async () => JSON.stringify((await page.send('Accessibility.getFullAXTree')).nodes.map((n: any) => n.name?.value))
    expect(await read()).not.toContain('How it was handled')
    // What matters stays in view while it is closed.
    const summary = await run<string>(`${button}.closest('li').innerText`)
    expect(summary).toMatch(/Critical/i)
    expect(summary).toContain(first.title)
    expect(summary).toContain(first.matters)

    const opening = await heights()
    expect(opening.some((h) => h > 0 && h < full)).toBe(true)
    expect(opening.at(-1)).toBe(full)
    expect(await run(`${button}.getAttribute('aria-expanded')`)).toBe('true')
    expect(await read()).toContain('How it was handled')
    const opened = await run<string>(`${body}.textContent`)
    for (const o of first.originals) expect(opened).toContain(o.text)
    for (const id of first.filingIds) expect(opened).toContain(id)

    // The same by mouse or touch.
    const at = await run<{ x: number; y: number }>(`(() => { const r = ${button}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 24 } })()`)
    if (width < 1024) await page.tap(at.x, at.y)
    else await page.click(button)
    await until('it to close', () => run(`getComputedStyle(${body}).display === 'none'`))
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent.each(sizes)('answers hover, focus and touch at %i px', async (width, height) => {
    const page = await site.open(width, height)
    await page.run(openAll)
    const { run, move, press } = page
    // Charts and strips take their size as the next frames are drawn, which moves what is below them. A headless browser draws none until asked.
    await run(`(async () => { for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame) })()`)
    expect(await run(`!!document.querySelector('#years input')`)).toBe(true)
    const centre = (e: string) => run<{ x: number; y: number }>(`(() => { const r = (${e}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
    const row = `document.querySelector('#register tbody tr:nth-child(2)')`
    const reference = `${row}.querySelector('button')`
    const colour = (e: string) => run<string>(`getComputedStyle(${e}).backgroundColor`)
    const show = (e: string) => run(`${e}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
    await show(row)
    // The mouse is still where it chose the company, which can be on this very row.
    await move(2, height - 2)
    await until('the row to rest', () => run(`!${row}.matches(':hover')`))
    const plain = [await colour(`${row}.cells[2]`), await colour(`${reference}.firstElementChild`)]

    if (width >= 768) {
      const p = await centre(reference)
      await move(p.x, p.y)
      await until('the row and its reference to answer', async () => (await colour(`${row}.cells[2]`)) !== plain[0] && (await colour(`${reference}.firstElementChild`)) !== plain[1])
      // The way to the financials is in the report menu, and answers there.
      await openMenu(page)
      const financials = `document.querySelector('header nav a[href="#figures"]')`
      const before = await colour(financials), link = await centre(financials)
      await move(link.x, link.y)
      await until('the link to answer', async () => (await colour(financials)) !== before)
      await press('Escape')
      expect(await run(`document.querySelector('#report-menu').checkVisibility() + document.activeElement.getAttribute('aria-controls')`)).toBe('falsereport-menu')
      await move(2, height - 2)
    }

    // Tab reaches it with a visible outline and the same colours.
    await run(`${row}.previousElementSibling.querySelector('button').focus({ preventScroll: true })`)
    await press('Tab')
    expect(await run(`document.activeElement === ${reference}`)).toBe(true)
    expect(await run(`getComputedStyle(${reference}).outlineStyle + parseFloat(getComputedStyle(${reference}).outlineWidth)`)).toBe('solid2')
    expect(await colour(`${reference}.firstElementChild`)).not.toBe(plain[1])
    expect(await colour(`${row}.cells[2]`)).not.toBe(plain[0])

    // On a touch screen each control takes a fingertip, and a tap reaches the one it is aimed at.
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true })
    await until('touch', () => run(`matchMedia('(pointer: coarse)').matches`))
    const misses = (controls: string) => run<string[]>(`[...document.querySelectorAll('${controls}')].flatMap((e) => {
      if (!e.checkVisibility()) return []
      e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, area = getComputedStyle(e, '::after'), tall = e.matches('.touch') ? parseFloat(area.height) : r.height
      return [...(tall >= 44 ? [] : ['only ' + tall + ' high: ' + e.textContent]), ...(e.contains(document.elementFromPoint(x, y)) ? [] : ['covered: ' + e.textContent])]
    })`)
    expect(await misses('main button[aria-label^="Open filing"], main button[data-filings], #timeline [aria-pressed], main a[href^="#finding"], header button')).toEqual([])
    // The one small control on the green, tapped just inside the top and bottom of its area.
    const sources = `document.querySelector('[data-cover] [data-filings]')`
    await show(sources)
    expect(await run(`(() => { const r = ${sources}.getBoundingClientRect(), y = r.top + r.height / 2; return [-21, 21].map((d) => document.elementFromPoint(r.left + r.width / 2, y + d) === ${sources}) })()`)).toEqual([true, true])
    await openMenu(page)
    expect(await run(`document.querySelectorAll('header nav a').length`)).toBe(7)
    expect(await misses('header nav a, header button, header input')).toEqual([])
    await press('Escape')
    expect(await run('document.documentElement.scrollWidth <= innerWidth')).toBe(true)
    await show(reference)
    const spot = await centre(reference)
    // Just above the visible label, inside the larger area.
    await page.tap(spot.x, spot.y - 18)
    await until('the evidence to open', () => run(`document.querySelector('dialog.evidence').open`))
    expect(page.problems).toEqual([])
  }, 40_000)
})
