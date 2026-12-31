import { describe, expect, it } from 'vitest'
import { browserPath, until } from './browser'
import { checkReferences, openAll, openMenu, sizes, useSite } from './site'

const button = (name: string) => `[...document.querySelectorAll('button')].find((b) => b.checkVisibility() && (b.getAttribute('aria-label') ?? b.textContent).includes(${JSON.stringify(name)}))`
const panelOpen = `document.querySelector('dialog.evidence').open`
const exportOpen = `!!document.querySelector('header dialog[open]')`
/** The story point that cites the most filings. */
const reference = `[...document.querySelectorAll('#story [data-claim-area]')].map((a) => [...a.querySelectorAll('button[aria-label^="Open filing"]')]).sort((a, b) => b.length - a.length)[0][0]`
const focused = `(document.activeElement.getAttribute('aria-label') || document.activeElement.id || document.activeElement.textContent)`

// Needs an installed Chrome or Edge. Reported as skipped when there is none.
describe.skipIf(!browserPath)('evidence panel in a real browser', () => {
  const site = useSite()

  it.concurrent.each(sizes)('keeps the header clear and the claim in place for every reference at %i px', async (width, height) => {
    const page = await site.open(width, height)
    const result = await page.run<{ references: number; docks: Record<string, number>; problems: string[] }>(checkReferences('main'))
    expect(result.problems).toEqual([])
    expect(result.references).toBeGreaterThan(100)
    // Both sides are used where there is room, and only the sheet where there is not.
    expect(Object.keys(result.docks).sort()).toEqual(width >= 1200 ? ['left', 'right'] : ['sheet'])
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent.each(sizes)('keeps search, export and navigation working beside the panel at %i px', async (width, height) => {
    const page = await site.open(width, height)
    await page.run(openAll)
    const { run, click, press, type } = page
    const open = async () => {
      await run(`(() => { const b = ${reference}; b.scrollIntoView({ block: 'center' }); window.from = { b, y: scrollY } })()`)
      await click(reference)
      await until('the panel', () => run(panelOpen))
    }

    // Export opens over the panel, and its Escape closes only itself.
    await open()
    await openMenu(page)
    expect(await run(panelOpen)).toBe(true)
    await click(button('Export JSON'))
    await until('the export window', () => run(exportOpen))
    expect(await run(`document.querySelector('header dialog pre').textContent.length`)).toBeGreaterThan(1000)
    await press('Escape')
    await until('export to close', () => run(`!(${exportOpen})`))
    expect(await run(panelOpen)).toBe(true)
    // Export was chosen from the menu, which has closed, so focus is on the menu's button.
    expect(await run(focused)).toBe('Report menu')
    expect(await run(`document.querySelector('#report-menu').checkVisibility()`)).toBe(false)

    // Tab goes round the header and the panel, never the page behind.
    const visited: string[] = []
    for (let i = 0; i < 30; i++) {
      await press('Tab', i >= 22)
      visited.push(await run(`document.activeElement.closest('dialog.evidence') ? 'panel' : document.activeElement.closest('header') ? 'header' : 'page'`))
    }
    expect([...new Set(visited)].sort()).toEqual(['header', 'panel'])

    // Escape returns the reader to the reference, at the same place.
    await press('Escape')
    await until('the panel to close', () => run(`!(${panelOpen})`))
    expect(await run('document.activeElement === window.from.b && Math.abs(scrollY - window.from.y) <= 1')).toBe(true)

    // Reopening straight after closing leaves the new panel open.
    await run(`(() => { const b = ${reference}; b.click(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); b.click() })()`)
    await run('new Promise((r) => setTimeout(r, 150))')
    expect(await run(panelOpen + ` && !!document.querySelector('[data-traced]')`)).toBe(true)
    await press('Escape')
    expect(await run(panelOpen)).toBe(false)

    // Search shows its matches while the panel is open, and Enter goes to them.
    await open()
    await openMenu(page)
    await click(`document.getElementById('search')`)
    const still = await run('scrollY')
    for (const letter of 'loan') await type(letter)
    const matches = `document.querySelector('header form button')`
    await until('the match count', () => run(matches + `?.textContent.includes('matching')`))
    expect(await run('scrollY')).toBe(still)
    expect(await run(`(() => { const r = ${matches}.getBoundingClientRect(); return ${matches}.contains(document.elementFromPoint(r.right - 12, r.top + r.height / 2)) })()`)).toBe(true)
    expect(await run(panelOpen)).toBe(true)
    await press('Enter')
    await until('the panel to make way', () => run(`!(${panelOpen})`))
    expect(await run(`(() => { const r = document.getElementById('register').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 100 })()`)).toBe(true)
    expect(await run(`document.querySelectorAll('#register tbody button').length`)).toBeGreaterThan(0)
    // Focus is on the results, and the menu with the match count is out of the way.
    expect(await run(`document.activeElement === document.querySelector('#register [role=region]') && !${matches}.checkVisibility()`)).toBe(true)

    // A section link closes the panel and goes there.
    await open()
    await openMenu(page)
    await click(`document.querySelector('header a[href="#figures"]')`)
    const at = `JSON.stringify({ open: ${panelOpen}, hash: location.hash, y: scrollY, top: document.getElementById('figures').getBoundingClientRect().top, focus: ${focused}.slice(0, 40), over: document.elementFromPoint(212, 83)?.outerHTML.slice(0, 90) })`
    await until('the section', () => run(`!(${panelOpen}) && Math.abs(document.getElementById('figures').getBoundingClientRect().top - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)) < 3 && !document.querySelector('#report-menu').checkVisibility()`)).catch(async (e) => { throw new Error(e.message + ' ' + await run(at)) })
    expect(page.problems).toEqual([])
  }, 60_000)

  it('moves straight from one reference to another, and closes on a click elsewhere', async () => {
    const { run, click, press } = await site.open(1440, 900)
    await run(openAll)
    const [first, second] = [0, 1].map((n) => `document.querySelectorAll('#people button[aria-label^="Open filing"]')[${n}]`) as [string, string]
    await run(`${first}.scrollIntoView({ block: 'center' })`)
    await click(first)
    await until('the panel', () => run(panelOpen))
    await click(second)
    await until('the second filing', () => run(`document.querySelector('[data-active]').textContent.startsWith(${second}.textContent)`))
    expect(await run(`document.querySelectorAll('[data-claim-area]:has([data-traced])').length`)).toBe(1)
    await press('Escape')
    await until('focus to return', () => run(`!(${panelOpen}) && document.activeElement === ${second}`))
    await click(second)
    await until('the panel', () => run(panelOpen))
    await click(`document.querySelector('#people h3')`)
    await until('focus to return', () => run(`!(${panelOpen}) && document.activeElement === ${second}`))
  }, 30_000)
})
