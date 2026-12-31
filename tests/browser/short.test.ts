import { describe, expect, it } from 'vitest'
import { browserPath, until } from './browser'
import { checkReferences, shortSizes, openAll, useSite } from './site'

const panel = `document.querySelector('dialog.evidence')`
const close = `${panel}.querySelector('button[aria-label="Close evidence"]')`
const list = `${panel}.querySelector('[data-scroll]')`
const middle = (e: string) => `(() => { const r = (${e}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`
/** The claim being traced, the space it has, and where the page is. */
const view = `(() => {
  const range = document.createRange(), rects = [...document.querySelectorAll('[data-traced]')].flatMap((e) => { range.selectNodeContents(e); return [...range.getClientRects()] }).filter((r) => r.width > 1)
  return { top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)), header: document.querySelector('header').getBoundingClientRect().bottom, sheet: ${panel}.getBoundingClientRect().top, end: ${panel}.getBoundingClientRect().bottom, page: scrollY }
})()`
type View = { top: number; bottom: number; header: number; sheet: number; end: number; page: number }
/** The claims most likely to be covered. */
const claims = {
  'the opening paragraph': `document.querySelector('[data-cover] [data-filings]')`,
  'the longest story point': `[...document.querySelectorAll('#story [data-claim-area]')].sort((a, b) => b.querySelector('[data-claim]').offsetHeight - a.querySelector('[data-claim]').offsetHeight)[0].querySelector('button[aria-label^="Open filing"]')`,
  'the point with most filings': `[...document.querySelectorAll('[data-claim-area]')].map((a) => [...a.querySelectorAll('button[aria-label^="Open filing"]')]).sort((a, b) => b.length - a.length)[0].at(-1)`,
  'People and capital': `[...document.querySelectorAll('#people button[aria-label^="Open filing"]')].at(-1)`,
  'the last row of the page': `[...document.querySelectorAll('button[aria-label^="Open filing"]')].filter((b) => !b.closest('dialog')).at(-1)`,
}

describe.skipIf(!browserPath)('evidence on short phones', () => {
  const site = useSite()

  // 844 is already covered, without the strip, by the evidence tests.
  it.concurrent.each(shortSizes)('keeps every claim clear of the sheet at %i by %i, with a phone\'s own strip at the bottom', async (width, height) => {
    const page = await site.open(width, height)
    await page.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34 } })
    await until('the strip', () => page.run(`getComputedStyle(${panel}).getPropertyValue('--safe-bottom') === '34px'`))
    const result = await page.run<{ references: number; docks: Record<string, number>; problems: string[] }>(checkReferences('main'))
    expect(result.problems).toEqual([])
    expect(result.references).toBeGreaterThan(100)
    // Upright, the claim itself stays in view: the panel never covers the page.
    expect(Object.keys(result.docks)).toEqual(['sheet'])
    expect(page.problems).toEqual([])
  }, 90_000)

  // Held sideways there is not always room for both. The panel then repeats the claim in full, which checkReferences looks for.
  it.concurrent.each([[740, 360], [667, 375], [844, 390], [568, 320]] as const)('keeps every claim readable on a phone held sideways, %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const result = await page.run<{ references: number; docks: Record<string, number>; problems: string[] }>(checkReferences('main'))
    expect(result.problems).toEqual([])
    expect(result.references).toBeGreaterThan(100)
    // Only the shortest has no room for both. The others show the claim beside its evidence, never covering it without need.
    if (height === 320) expect(result.docks.alone).toBeGreaterThan(0)
    else expect(result.docks.alone).toBeUndefined()
    expect(page.problems).toEqual([])
  }, 90_000)

  it.concurrent.each(shortSizes)('opens, scrolls and closes by touch and keyboard at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    await page.run(openAll)
    const { run, tap, press } = page
    for (const [name, reference] of Object.entries(claims)) {
      // As far down the screen as a reader could tap it, where the sheet is about to be.
      await run(`(() => { const b = ${reference}; b.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'instant' }); scrollBy({ top: 12, behavior: 'instant' }); window.from = { b, y: scrollY } })()`)
      const at = await run<{ x: number; y: number }>(middle('window.from.b'))
      await tap(at.x, at.y)
      await until(name, () => run(`${panel}.open`))
      const seen = await run<View>(view)
      expect(seen.top, name).toBeGreaterThanOrEqual(seen.header)
      expect(seen.bottom, name).toBeLessThanOrEqual(seen.sheet)

      // Reading to the end moves the evidence and nothing else.
      expect(await run(`getComputedStyle(${list}).overscrollBehaviorY`)).toBe('contain')
      await run(`${list}.scrollTop = 1e6`)
      expect(await run<View>(view), name).toEqual(seen)

      // Two ways out. Both return to the same place and the same reference.
      if (name.length % 2) await press('Escape')
      else { const x = await run<{ x: number; y: number }>(middle(close)); await tap(x.x, x.y) }
      await until(`${name} to close`, () => run(`!${panel}.open`))
      expect(await run('[Math.abs(scrollY - window.from.y) <= 1, document.activeElement === window.from.b, document.body.style.paddingBottom]'), name).toEqual([true, true, ''])
    }

    // By keyboard alone: open, reach Close with Tab, press it.
    await run(`(() => { const b = ${claims['the opening paragraph']}; b.scrollIntoView({ block: 'center', behavior: 'instant' }); b.focus({ preventScroll: true }); window.from = { b, y: scrollY } })()`)
    await press('Enter')
    await until('the panel', () => run(`${panel}.open`))
    for (let i = 0; i < 25 && !(await run(`document.activeElement === ${close}`)); i++) await press('Tab')
    expect(await run(`document.activeElement === ${close}`)).toBe(true)
    await press('Enter')
    await until('the panel to close', () => run(`!${panel}.open`))
    expect(await run('Math.abs(scrollY - window.from.y) <= 1 && document.activeElement === window.from.b')).toBe(true)
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent.each(shortSizes)('stays above the on-screen keyboard at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    await page.run(openAll)
    const { run } = page
    // A desktop browser has no such keyboard, so the page is told what a phone would tell it.
    const keyboard = (taken: number) => run(`Object.defineProperty(visualViewport, 'height', { configurable: true, value: innerHeight - ${taken} }); visualViewport.dispatchEvent(new Event('resize'))`)
    await run(`(() => { const b = ${claims['People and capital']}; b.scrollIntoView({ block: 'center', behavior: 'instant' }); b.click() })()`)
    const before = await run<View>(view)
    expect(before.end).toBe(height)

    // Search is in the report menu, which opens over the evidence.
    await run(`document.querySelector('header button[aria-controls="report-menu"]').click()`)
    const field = await run<{ x: number; y: number }>(middle(`document.getElementById('search')`))
    await page.tap(field.x, field.y)
    expect(await run(`document.activeElement.id`)).toBe('search')
    await keyboard(260)
    const typing = await run<View>(view)
    expect(typing.end).toBe(height - 260)
    expect(typing.sheet).toBeGreaterThanOrEqual(typing.header)
    expect(typing.page).toBe(before.page)
    // What is being typed in is on top and above the keyboard. Escape puts the menu away and leaves the evidence.
    const typed = await run<{ x: number; y: number }>(middle(`document.getElementById('search')`))
    expect(await run(`document.elementFromPoint(${typed.x}, ${typed.y}).id`)).toBe('search')
    expect(typed.y + 22).toBeLessThanOrEqual(height - 260)
    await page.press('Escape')
    expect(await run(`[document.querySelector('#report-menu')?.checkVisibility() ?? false, ${panel}.open]`)).toEqual([false, true])
    const x = await run<{ x: number; y: number }>(middle(close))
    expect(await run(`${close}.contains(document.elementFromPoint(${x.x}, ${x.y}))`)).toBe(true)
    expect(x.y + 22).toBeLessThanOrEqual(height - 260)

    await keyboard(0)
    expect(await run<View>(view)).toEqual(before)
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent.each([[true, 360], [false, 0]] as const)('slides in only when motion is allowed (%s)', async (motion, ms) => {
    const { run } = await site.open(360, 640, motion)
    await run(`${claims['the opening paragraph']}.click()`)
    expect(await run(`Math.max(0, ...${panel}.getAnimations().map((a) => a.effect.getComputedTiming().endTime))`)).toBe(ms)
    // At rest, or on the way, the claim's place is already decided.
    await until('the sheet to arrive', () => run(`Math.abs(${panel}.getBoundingClientRect().bottom - innerHeight) < 0.5`))
    await until('the claim to be clear', async () => { const v = await run<View>(view); return v.top >= v.header && v.bottom <= v.sheet })
  }, 30_000)
})
