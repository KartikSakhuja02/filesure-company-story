import { describe, expect, it } from 'vitest'
import { accounts, longHistory } from '../helpers'
import { browserPath, pause, until } from './browser'
import { checkReferences, sizes, useSite } from './site'

/** A company with its yearly figures opened, from the link beside the overview's chart. The year picker and both charts are there. */
function useYears(input?: unknown) {
  const site = useSite(input)
  return {
    ...site,
    async figures(width: number, height: number, motion = false) {
      const page = await site.open(width, height, motion)
      await page.run(`document.querySelector('#figures a[href="#yearly-figures"], [data-part="yearly-figures"]').click()`)
      await until('the yearly figures', () => page.run(`document.querySelector('#yearly-figures').checkVisibility()`))
      return page
    },
  }
}

/** Runs in the page: chooses every year in turn and compares what each part of the page then shows. */
const checkEveryYear = `(async () => {
  document.querySelector('[data-show-all][aria-pressed=false]')?.click()
  const settle = () => new Promise((r) => setTimeout(r, 30))
  const problems = [], heights = new Set(), middle = (e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2 }
  // The overview's chart, then the two in the full report.
  const plots = [...document.querySelectorAll('[data-plots]')].filter((p) => p.checkVisibility())
  if (plots.length !== 2) problems.push('charts on show: ' + plots.length)
  const iso = (text) => { const [, d, m, y] = text.match(/(\\d+) (\\w{3}) (\\d{4})/); return y + '-' + String('JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m) / 3 + 1).padStart(2, '0') + '-' + d.padStart(2, '0') }
  const radios = [...document.querySelectorAll('input[name=financial-year]')]
  document.querySelector('#years').scrollIntoView({ block: 'center', behavior: 'instant' })
  for (const radio of radios.slice(1)) {
    const fy = radio.value, say = (m) => problems.push(fy + ': ' + m)
    const before = radio.getBoundingClientRect().top
    radio.click()
    await settle()
    // The overview names the year too, further up. What the reader is using stays exactly where it was.
    if (Math.abs(radio.getBoundingClientRect().top - before) > 1) say('the picker moved')
    if (radios.filter((x) => x.checked).length !== 1 || !radio.checked) say('not the one year chosen')
    for (const p of plots) {
      const m = p.querySelector('[data-marker]')
      const b = p.getBoundingClientRect(), column = b.left + 54 + (b.width - 70) * (radios.indexOf(radio) - 0.5) / (radios.length - 1)
      if (m.dataset.marker !== fy || Math.abs(middle(m) - column) > 1) say('chart marker out of line by ' + (middle(m) - column))
    }
    // The picker lines up with the columns, or scrolls to show the choice whole.
    const strip = document.querySelector('[data-year-row]'), s = strip.getBoundingClientRect(), own = radio.getBoundingClientRect()
    if (strip.scrollWidth > strip.clientWidth ? own.left < s.left || own.right > s.right : Math.abs(middle(plots[1].querySelector('[data-marker]')) - middle(radio)) > 1) say('chosen year out of place in the picker')
    const row = [...document.querySelectorAll('#yearly-figures tr[aria-current]')]
    if (row.length !== 1 || !row[0].querySelector('th').textContent.startsWith(fy)) say('wrong table row')
    const box = document.querySelector('[data-year-detail]')
    if (!box.querySelector('h3').textContent.includes(fy)) say('wrong figures')
    heights.add(Math.round(box.getBoundingClientRect().height))
    // Timeline: a label for the year, or a date inside it. Never both, and never another year's filing.
    const [start, end] = [fy.slice(0, 4) + '-04-01', Number(fy.slice(0, 4)) + 1 + '-03-31']
    let mine = 0, during = 0
    for (const e of document.querySelectorAll('#timeline li[data-claim-area]:not([data-history] li)')) {
      const title = e.querySelector('h4 [data-claim]').textContent, tag = e.querySelector('h4').textContent, filed = iso(e.querySelector('p').textContent)
      const labelled = title.match(/FY (\\d{4}-\\d{2})/)?.[1]
      const expected = labelled ? (labelled === fy ? 'For FY ' + fy : null) : filed >= start && filed <= end ? 'Filed during FY ' + fy : null
      const shown = tag.match(/(For|Filed during) FY \\d{4}-\\d{2}$/)?.[0] ?? null
      if (shown !== expected && !(expected === null && labelled && shown === null)) say(title + ' marked ' + shown + ', expected ' + expected)
      if (expected?.startsWith('For')) mine++; else if (expected) during++
    }
    const said = document.querySelector('#timeline').textContent.match(/marked: (\\d+) filings? for this year(?:, (\\d+) more)?/)
    if (Number(said?.[1]) !== mine || Number(said?.[2] ?? 0) !== during) say('timeline count wrong: ' + said?.[0])
    // The same count in the register, which only adds how many rows hold them.
    const listed = document.querySelector('#register').textContent.match(/FY (\\d{4}-\\d{2}) marked: (\\d+) filings? for this year(?: in (\\d+) rows)?(?:, (\\d+) more)?/)
    const rows = [...document.querySelectorAll('#register tbody tr')].filter((r) => r.textContent.includes('For FY ' + fy)).length
    if (listed?.[1] !== fy || Number(listed[2]) !== mine || Number(listed[4] ?? 0) !== during || Number(listed[3] ?? listed[2]) !== rows) say('register count wrong: ' + listed?.[0])
    if (document.documentElement.scrollWidth > innerWidth) say('page too wide')
  }
  return { years: radios.length - 1, heights: [...heights], problems }
})()`

/** Where every shape sits, in one reading. */
const readCharts = `(() => {
  const [revenue, profit] = document.querySelectorAll('#yearly-figures [data-draw]')
  const radios = [...document.querySelectorAll('input[name=financial-year]')].slice(1).map((r) => { return { fy: r.value, label: r.ariaLabel } })
  const plot = revenue.getBoundingClientRect(), step = (plot.width - 70) / radios.length
  radios.forEach((r, i) => { r.left = plot.left + 54 + i * step; r.right = r.left + step })
  const yearAt = (e) => { const b = e.getBoundingClientRect(), x = b.left + b.width / 2; return radios.find((r) => x > r.left && x < r.right)?.fy }
  const zero = [...profit.querySelectorAll('.recharts-reference-line line')].map((l) => l.getBoundingClientRect()).find((b) => b.width > 100).top
  const band = document.querySelector('#yearly-figures [data-band]').getBoundingClientRect(), plots = [revenue, profit].map((p) => p.getBoundingClientRect())
  const frame = revenue.querySelector('svg').getBoundingClientRect()
  const trend = revenue.querySelector('.trend .recharts-line-curve').getAttribute('d')
  return {
    gap: radios.find((r) => r.label.includes('no accounts')).fy, doubt: radios.find((r) => r.label.includes('unit in doubt')).fy,
    band: { fy: document.querySelector('#yearly-figures [data-band]').dataset.band, text: document.querySelector('#yearly-figures [data-band]').textContent, covers: band.top <= plots[0].top + 1 && band.bottom >= plots[1].bottom - 1 },
    axes: [revenue, profit].map((p) => [...p.querySelectorAll('.recharts-yAxis-tick-labels text')].map((t) => t.textContent)),
    words: [...document.querySelectorAll('#yearly-figures [data-draw] text')].map((t) => t.textContent),
    // The pieces of the line, each as the years it joins.
    pieces: trend.split('M').filter(Boolean).map((p) => { const x = p.match(/-?[\\d.]+(?=,)/g).map(Number); return [Math.min(...x), Math.max(...x)].map((v) => radios.find((r) => v + frame.left > r.left && v + frame.left < r.right)?.fy) }),
    // Not the dot that shows under a resting mouse.
    points: [...revenue.querySelectorAll('circle[fill="#14213d"]')].filter((c) => !c.closest('.recharts-active-dot')).map(yearAt),
    hollow: [...revenue.querySelectorAll('circle')].filter((c) => c.getAttribute('fill') !== '#14213d').map((c) => { const b = c.getBoundingClientRect(); return { fy: yearAt(c), fill: c.getAttribute('fill'), whole: b.top >= frame.top && b.bottom <= frame.bottom } }),
    columns: [...profit.querySelectorAll('[data-column]')].map((c) => { const b = c.getBoundingClientRect(); return { fy: yearAt(c), kind: c.dataset.column, fromZero: Math.abs((c.dataset.column === 'loss' ? b.top : b.bottom) - zero), away: c.dataset.column === 'loss' ? b.bottom - zero : zero - b.top } }),
  }
})()`

const labels = `JSON.stringify([...document.querySelectorAll('#yearly-figures [data-draw] text')].map((t) => { const b = t.getBoundingClientRect(); return [t.textContent, Math.round(b.left), Math.round(b.top + scrollY)] }))`
const motionSizes = [[1440, 900], [768, 1024], [390, 844]] as const

/** Runs in the page: anything drawn outside its chart, cut off, hidden or on top of another label. */
const fit = `(plot) => {
  const problems = [], frame = plot.querySelector('svg').getBoundingClientRect(), within = (b, slack) => b.left >= frame.left - slack && b.right <= frame.right + slack && b.top >= frame.top - slack && b.bottom <= frame.bottom + slack
  if (frame.left < 0 || frame.right > innerWidth || document.documentElement.scrollWidth > innerWidth) problems.push('chart wider than the screen')
  for (const e of plot.querySelectorAll('.recharts-line-curve, .recharts-line-dots circle, [data-column]')) if (!within(e.getBoundingClientRect(), 0.5)) problems.push('shape outside the chart: ' + e.outerHTML.slice(0, 80))
  const texts = [...plot.querySelectorAll('text')].map((e) => ({ e, text: e.textContent, box: e.getBoundingClientRect() }))
  for (const t of texts) {
    if (!within(t.box, 0)) problems.push('label cut off: ' + t.text)
    for (let up = t.e; up !== plot.parentElement; up = up.parentElement) { const s = getComputedStyle(up); if (s.visibility !== 'visible' || s.opacity !== '1' || s.display === 'none' || (up !== plot && s.clipPath !== 'none')) { problems.push('label hidden: ' + t.text); break } }
  }
  const values = texts.filter((t) => t.text.includes('₹') || t.e.hasAttribute('data-year-tick'))
  values.forEach((a, i) => values.slice(i + 1).forEach((b) => { if (a.box.left < b.box.right && b.box.left < a.box.right && a.box.top + 3 < b.box.bottom && b.box.top + 3 < a.box.bottom) problems.push('labels overlap: ' + a.text + ' and ' + b.text) }))
  return problems
}`
const checkFit = `[...document.querySelectorAll('#yearly-figures [data-draw]')].flatMap(${fit})`

/** The moment a chart starts drawing, steps through its whole animation and inspects each frame. */
const watchDrawing = `(() => {
  const fit = ${fit}, plots = [...document.querySelectorAll('#yearly-figures [data-draw]')]
  const read = (plot) => JSON.stringify([...plot.querySelectorAll('text')].map((t) => { const b = t.getBoundingClientRect(), p = plot.getBoundingClientRect(); return [t.textContent, Math.round(b.left - p.left), Math.round(b.top - p.top)] }))
  window.drawn = []
  plots.forEach((plot, n) => {
    const still = read(plot)
    const seen = new MutationObserver(() => {
      if (plot.dataset.draw !== 'drawing' || window.drawn[n]) return
      const moving = document.getAnimations().filter((a) => a.animationName && plot.contains(a.effect.target)), problems = new Set(), times = [0, 100, 250, 400, 600, 800, 950, 1099]
      for (const time of times) {
        moving.forEach((a) => { a.pause(); a.currentTime = time })
        fit(plot).forEach((p) => problems.add(time + 'ms ' + p))
        if (read(plot) !== still) problems.add(time + 'ms a value moved or changed')
      }
      moving.forEach((a) => a.finish())
      window.drawn[n] = { moving: [...new Set(moving.map((a) => a.animationName))].sort(), frames: times.length, problems: [...problems] }
    })
    seen.observe(plot, { attributes: true, attributeFilter: ['data-draw'] })
  })
})()`
const chosen = `document.querySelector('input[name=financial-year]:checked').value`
const radio = (n: number) => `document.querySelectorAll('input[name=financial-year]')[${n}]`
const ready = `document.querySelectorAll('#yearly-figures [data-column]').length > 0`

describe.skipIf(!browserPath)('charts and year selection in a real browser', () => {
  const site = useYears()

  it.concurrent.each(sizes)('shows revenue or profit on the overview, by mouse and keyboard, with doubtful and missing years marked, at %i px', async (width, height) => {
    const page = await site.open(width, height)
    const { run, click, press } = page
    const plot = `document.querySelector('#figures [data-draw]')`, tab = (name: string) => `document.querySelector('#tab-${name}')`
    const state = `[document.querySelectorAll('#figures [data-draw]').length, document.querySelector('#figures [role=tab][aria-selected=true]').id, document.querySelector('#figures-chart').getAttribute('aria-labelledby'), document.querySelectorAll('#figures [role=tab][tabindex="0"]').length]`
    const read = async () => {
      expect(await run(`(${fit})(${plot})`)).toEqual([])
      expect(await run(`document.querySelector('#figures [data-band]').textContent`)).toBe('Missing accounts')
      return run<string>(`[...${plot}.querySelectorAll('text')].map((t) => t.textContent).join(' ')`)
    }
    await until('revenue', () => run(`!!${plot}.querySelector('.trend')`))
    expect(await run(state)).toEqual([1, 'tab-revenue', 'tab-revenue', 1])
    expect(await read()).toMatch(/₹8\.91\sL.*unit/i)
    await click(tab('profit'))
    await until('profit', () => run(`!!${plot}.querySelector('[data-column]')`))
    expect(await run(state)).toEqual([1, 'tab-profit', 'tab-profit', 1])
    expect(await read()).toMatch(/₹77,000.*unit/i)
    await press('ArrowLeft')
    expect(await run(state)).toEqual([1, 'tab-revenue', 'tab-revenue', 1])
    expect(await run(`document.activeElement === ${tab('revenue')}`)).toBe(true)
    // A year picked on the chart is named in a line, with the way to its filings, and is the year chosen there.
    const at = await run<{ x: number; y: number }>(`(() => { ${plot}.scrollIntoView({ block: 'center', behavior: 'instant' }); const p = ${plot}.getBoundingClientRect(); return { x: p.left + 54 + (p.width - 70) * 5.5 / 9, y: p.top + p.height / 2 } })()`)
    await page.tap(at.x, at.y)
    await until('the year', () => run(`!!document.querySelector('[data-chosen]')`))
    expect(await run(`document.querySelector('[data-chosen]').textContent`)).toMatch(/^FY 2021-22 Revenue ₹4\.13 crore, profit ₹/)
    await click(`document.querySelector('[data-chosen] a')`)
    await until('the picker', () => run(`document.querySelector('input[name=financial-year]:checked')?.value === '2021-22' && document.querySelector('#years').checkVisibility()`))
    await run(`document.querySelector('[data-chosen] button').click()`)
    expect(await run(`!document.querySelector('[data-chosen]') && ${radio(0)}.checked`)).toBe(true)
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent.each(sizes)('marks the same year everywhere at %i px', async (width, height) => {
    const page = await site.figures(width, height)
    const { run } = page
    await until('the charts', () => run(ready))
    const result = await run<{ years: number; heights: number[]; problems: string[] }>(checkEveryYear)
    expect(result.problems).toEqual([])
    expect(result.years).toBe(9)
    // Choosing a year does not push the page about.
    expect(result.heights).toHaveLength(1)

    const c = await run<any>(readCharts)
    // The line breaks for the missing year and never touches the doubtful one.
    expect(c.pieces.flat()).not.toContain(c.gap)
    expect(c.pieces.flat()).not.toContain(c.doubt)
    for (const [from, to] of c.pieces) for (const out of [c.gap, c.doubt]) expect(from < out && out < to).toBe(false)
    expect(c.pieces.length).toBe(3)
    expect(c.points).toHaveLength(7)
    expect(c.points).not.toContain(c.gap)
    expect(c.points).not.toContain(c.doubt)
    // The missing year is hatched down both plots, and says why.
    expect(c.band).toEqual({ fy: c.gap, text: 'Missing accounts', covers: true })
    // The doubtful year has one hollow marker, at the value as filed. Its other reading is nowhere on the charts.
    expect(c.hollow.map((h: any) => h.fy)).toEqual([c.doubt])
    expect(c.words.filter((w: string) => /unit/i.test(w))).toHaveLength(2)
    expect(c.words.join(' ')).toMatch(/₹8\.91\sL.*₹77,000/)
    expect(c.words.join(' ')).not.toMatch(/if crores|₹8\.91\scr|₹77\sL/)
    // Its small profit is named above the zero line, like every profit. A loss is named below it.
    const named = await run<{ text: string; above: boolean; below: boolean }[]>(`(() => { const p = document.querySelectorAll('#yearly-figures [data-draw]')[1], zero = [...p.querySelectorAll('.recharts-reference-line line')][0].getBoundingClientRect().top; return [...p.querySelectorAll('[data-profit-label]')].map((t) => { const b = t.getBoundingClientRect(); return { text: t.textContent, above: b.bottom <= zero, below: b.top >= zero } }) })()`)
    expect(named.some((n) => /₹77,000.*unit/i.test(n.text))).toBe(true)
    for (const n of named) expect(n.text.startsWith('-') ? n.below : n.above, n.text).toBe(true)
    expect(c.axes).toEqual([['0', '₹4\u00a0cr', '₹8\u00a0cr', '₹12\u00a0cr'], ['-₹55\u00a0L', '0', '₹55\u00a0L', '₹1.1\u00a0cr']])
    // Its small profit is drawn at its true height, under two pixels, and still named.
    expect(c.columns.find((x: any) => x.fy === c.doubt).away).toBeLessThan(2)
    expect(c.hollow.every((h: any) => h.whole)).toBe(true)
    // Profits stand on the zero line and losses hang from it.
    expect(c.columns.map((x: any) => x.fy)).not.toContain(c.gap)
    expect(c.columns.filter((x: any) => x.kind === 'loss')).toHaveLength(2)
    for (const x of c.columns) { expect(x.fromZero).toBeLessThan(1.5); expect(x.away).toBeGreaterThan(0) }
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent.each(sizes)('can be chosen by mouse, touch and keyboard at %i px', async (width, height) => {
    const page = await site.figures(width, height)
    const { run, click, tap, swipe, press } = page
    await until('the charts', () => run(ready))
    const column = (plot: number, n: number) => run<{ x: number; y: number }>(`(() => { const p = document.querySelectorAll('#yearly-figures [data-draw]')[${plot}].getBoundingClientRect(); return { x: p.left + 54 + (p.width - 70) * ${n - 0.5} / 9, y: p.top + p.height / 2 } })()`)
    const years = await run<string[]>(`[...document.querySelectorAll('input[name=financial-year]')].map((r) => r.value)`)
    await run(`document.querySelector('#years').scrollIntoView({ block: 'center' })`)
    const targets = await run<{ width: number; height: number }[]>(`[...document.querySelectorAll('input[name=financial-year]')].map((r) => { const b = r.getBoundingClientRect(); return { width: b.width, height: b.height } })`)
    expect(targets).toHaveLength(10)
    for (const t of targets) { expect(t.width).toBeGreaterThanOrEqual(44); expect(t.height).toBeGreaterThanOrEqual(44) }

    await click(radio(3))
    expect(await run(chosen)).toBe(years[3])
    // Arrow keys move year by year, and the group is a single Tab stop.
    await press('ArrowRight')
    expect(await run(chosen)).toBe(years[4])
    await press('ArrowLeft'); await press('ArrowLeft')
    expect(await run(chosen)).toBe(years[2])
    await press('Tab')
    expect(await run(`document.activeElement.name === 'financial-year'`)).toBe(false)

    // Every year can be reached and tapped in the picker. A narrow screen scrolls the row, not the page.
    const strip = `document.querySelector('[data-year-row]')`
    const scrolls = await run<boolean>(`${strip}.scrollWidth > ${strip}.clientWidth`)
    expect(scrolls).toBe(width < 640)
    const reveal = (n: number) => run(`${strip}.scrollTo({ left: ${radio(n)}.parentElement.offsetLeft - 60, behavior: 'instant' })`)
    if (scrolls) {
      await click(radio(0))
      await run(`${strip}.scrollLeft = 0`)
      const at = await run<{ x: number; y: number; page: number }>(`(() => { const r = ${strip}.getBoundingClientRect(); return { x: r.right - 40, y: r.top + r.height / 2, page: scrollY } })()`)
      await swipe(at.x, at.y, -200)
      await until('the row to scroll', () => run(`${strip}.scrollLeft > 100`))
      // A tap while the row is still gliding only stops it, as on a phone.
      await until('the row to settle', async () => { const from = await run(`${strip}.scrollLeft`); await pause(150); return (await run(`${strip}.scrollLeft`)) === from })
      expect(await run('scrollY')).toBe(at.page)
      expect(await run(`${radio(0)}.checked`)).toBe(true)
    }
    for (let n = 1; n <= 9; n++) {
      await reveal(n)
      const spot = await run<{ x: number; y: number }>(`(() => { const r = ${radio(n)}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`)
      await tap(spot.x, spot.y)
      await until(`FY ${years[n]} tapped in the picker`, () => run(`${chosen} === '${years[n]}'`), 5000)
    }

    // A tap on a column chooses its year, in either chart, and a second tap clears it.
    const [first, second] = [await column(1, 6), await column(1, 8)]
    await tap(first.x, first.y)
    await until('the tapped year', () => run(`${chosen} === '${years[6]}'`))
    await tap(second.x, second.y)
    await until('the next tapped year', () => run(`${chosen} === '${years[8]}'`))
    await tap(second.x, second.y)
    await until('all years', () => run(`${radio(0)}.checked`))

    // Clearing from the timeline keeps the keyboard's place.
    // Opened with everything else, because one part at a time would put the picker away.
    await run(`document.querySelector('[data-show-all]').click()`)
    await reveal(5)
    await click(radio(5))
    const clear = `[...document.querySelectorAll('#timeline button')].find((b) => b.textContent === 'Clear year')`
    await run(`${clear}.scrollIntoView({ block: 'center' })`)
    await click(clear)
    expect(await run(`${radio(0)}.checked && document.activeElement.getAttribute('href')`)).toBe('#years')
    expect(await run(`document.querySelectorAll('#yearly-figures tr[aria-current]').length`)).toBe(0)
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent.each([[1440, 900], [1024, 1024], [390, 844]])('works with the evidence panel at %i px', async (width, height) => {
    const { run } = await site.figures(width, height)
    await until('the charts', () => run(ready))
    expect((await run<{ problems: string[] }>(checkReferences('[data-year-detail]'))).problems).toEqual([])
    for (const n of [4, 5, 6, 8]) {
      await run(`${radio(n)}.click()`)
      const result = await run<{ references: number; problems: string[] }>(checkReferences('[data-year-detail]'))
      expect(result.problems).toEqual([])
      // The missing year leads to what was filed during it. A comparison names the filing at each end.
      expect(result.references).toBe({ 4: 3, 5: 3, 6: 4, 8: 1 }[n])
    }
    // Choosing another year moves on, so the panel closes instead of tracing a claim that has gone.
    await run(`document.querySelector('#years').scrollIntoView({ block: 'center' })`)
    await run(`document.querySelector('[data-year-detail] button').click()`)
    await until('the panel', () => run(`document.querySelector('dialog.evidence').open`))
    await run(`${radio(3)}.click()`)
    await until('the panel to close', () => run(`!document.querySelector('dialog.evidence').open && !document.querySelector('[data-traced]')`))
    expect(await run(`${radio(3)}.checked`)).toBe(true)
  }, 60_000)

  it.concurrent.each(sizes)('shows both ends of a comparison and the sum behind it at %i px', async (width, height) => {
    const { run, click } = await site.figures(width, height)
    await until('the charts', () => run(ready))
    const comparison = async (n: number) => { await run(`${radio(n)}.click()`); return run<{ text: string; ids: string[] }>(`(() => { const e = document.querySelector('[data-comparison]'); return e && { text: e.innerText.replace(/\\s+/g, ' '), ids: [...e.querySelectorAll('button')].map((b) => b.textContent) } })()`) }
    const latest = await comparison(9)
    expect(latest.ids).toEqual(['S1204', 'S1266'])
    expect(latest.text).toContain('+76.3% over 2 years, from FY 2022-23')
    expect(latest.text).toContain('₹11,24,60,000 ÷ ₹6,38,00,000 - 1 = +76.3%')
    await run(`document.querySelector('[data-comparison]').scrollIntoView({ block: 'center' })`)
    await click(`document.querySelector('[data-comparison] button')`)
    await until('the panel', () => run(`!!document.querySelector('dialog.evidence[open] [data-active]')`))
    expect(await run(`document.querySelector('dialog.evidence [data-active]').textContent.startsWith('S1204') && document.querySelectorAll('dialog.evidence li h3').length`)).toBe(2)
    expect((await comparison(6)).text).toContain('+108.2% over 2 years, from FY 2019-20')
    expect((await comparison(7)).text).toContain('+54.5% over 1 year, from FY 2021-22')
    // Nothing to compare: the first year, the one after a possible part-year, and the doubtful one.
    for (const n of [1, 2, 8]) expect(await comparison(n)).toBeNull()
    // The original of a revised year keeps its values and its record.
    await run(`${radio(6)}.click()`)
    expect(await run(`document.querySelector('[data-year-detail]').innerText`)).toMatch(/S1166 first stated revenue ₹[\d.]+ \w+ and profit ₹[\d.]+ \w+\. Superseded, not used\./)
    // The page starts with the overview, then the figures, and the links follow the same order. The full report and its yearly figures have their own links beside the chart.
    expect(await run(`[...document.querySelectorAll('main section[id]')].map((s) => s.id).filter((id) => id !== 'report' && id !== 'yearly-figures').join() === [...document.querySelectorAll('#report-menu nav a')].map((a) => a.hash.slice(1)).join() && [...document.querySelectorAll('main section[id]')].slice(0, 2).map((s) => s.id).join()`)).toBe('overview,figures')
  }, 30_000)

  it.concurrent.each(motionSizes)('draws the shapes once inside the chart, with every value fixed and readable, at %i px', async (width, height) => {
    // Low enough that the charts start below the fold.
    const page = await site.open(width, width < 640 ? height : 480, true)
    await page.run(`document.querySelector('[data-show-all]').click()`)
    const { run, resize } = page
    await until('the charts', () => run(ready))
    // Before drawing, the values are already there.
    const before = await run<string>(labels)
    expect(before).toContain('₹11.25')
    expect(await run(`[...document.querySelectorAll('#yearly-figures [data-draw]')].map((d) => d.dataset.draw).join()`)).toBe('waiting,waiting')
    await run(watchDrawing)
    for (const n of [0, 1]) {
      await run(`document.querySelectorAll('#yearly-figures [data-draw]')[${n}].scrollIntoView({ block: 'center', behavior: 'instant' })`)
      await until('the drawing to be seen', () => run(`!!window.drawn[${n}]`))
    }
    const drawn = await run<{ moving: string[]; frames: number; problems: string[] }[]>('window.drawn')
    expect(drawn.flatMap((d) => d.problems)).toEqual([])
    expect(drawn.map((d) => d.frames)).toEqual([8, 8])
    expect(drawn.map((d) => d.moving)).toEqual([['draw-across'], ['grow']])
    await until('both charts to finish', () => run(`[...document.querySelectorAll('#yearly-figures [data-draw]')].every((d) => d.dataset.draw === 'done')`))
    expect(await run(labels)).toBe(before)
    expect(await run(checkFit)).toEqual([])
    // Neither choosing a year nor resizing replays it.
    await run(`${radio(4)}.click()`)
    await resize(width - 20, 480)
    await until('the new size', () => run(`innerWidth === ${width - 20}`))
    expect(await run(`[...document.querySelectorAll('#yearly-figures [data-draw]')].map((d) => d.dataset.draw).join()`)).toBe('done,done')
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent.each(motionSizes)('shows the finished charts at once when motion is reduced at %i px', async (width, height) => {
    const { run } = await site.figures(width, height)
    await until('the charts', () => run(ready))
    // Straight away, before either chart has been scrolled to.
    const now = `[...document.querySelectorAll('#yearly-figures [data-draw]')].map((d) => d.dataset.draw).join() + ' ' + document.getAnimations().length + ' ' + [...document.querySelectorAll('.trend .recharts-line-curve, [data-column]')].every((e) => getComputedStyle(e).visibility === 'visible' && getComputedStyle(e).animationName === 'none')`
    expect(await run(now)).toBe('done,done 0 true')
    expect(await run(checkFit)).toEqual([])
    await run(`document.querySelector('#yearly-figures').scrollIntoView(); ${radio(4)}.click()`)
    expect(await run(now)).toBe('done,done 0 true')
  }, 30_000)
})

const tickCheck = `(() => {
  const problems = [], plots = [...document.querySelectorAll('#yearly-figures [data-draw]')]
  for (const p of plots) {
    const ticks = [...p.querySelectorAll('[data-year-tick]')].map((t) => ({ text: t.textContent, box: t.getBoundingClientRect() }))
    ticks.slice(1).forEach((t, i) => { if (t.box.left < ticks[i].box.right + 1) problems.push('years overlap: ' + ticks[i].text + ' ' + t.text) })
    if (ticks.length && document.querySelector('input[name=financial-year]').checked && !ticks.at(-1).text.startsWith([...document.querySelectorAll('input[name=financial-year]')].at(-1).value.slice(0, 4))) problems.push('latest year not named')
    for (const t of p.querySelectorAll('text')) if (parseFloat(getComputedStyle(t).fontSize) < 11) problems.push('tiny: ' + t.textContent)
  }
  return problems
})()`
const shapes: Record<string, { input: unknown; years: number }> = {
  'twenty years': { input: longHistory, years: 20 },
  'a single year': { input: { company: 'One', filings: [accounts('A1', '2023-24', 900, -20)] }, years: 1 },
  'one readable year among unreadable values': { input: { company: 'Odd', filings: [accounts('A1', '2020-21', 'n/a', null), accounts('A2', '2021-22', 400, 12), accounts('A3', '2023-24', 500, 'x'), { id: 7 }, null] }, years: 4 },
  'no accounts': { input: { company: 'None', filings: [] }, years: 0 },
}
describe.skipIf(!browserPath).each(Object.entries(shapes))('charts with %s', (_, { input, years }) => {
  const site = useYears(input)
  it.concurrent.each([[360, 640], [390, 844], [768, 1024], [1440, 900]] as const)('stay readable at %i by %i, with every year in reach', async (width, height) => {
    const page = await site.figures(width, height)
    const { run } = page
    if (years) await until('the charts', () => run(`document.querySelectorAll('#yearly-figures [data-draw] svg text').length > 0`))
    else expect(await run(`document.querySelector('#yearly-figures').textContent`)).toContain('There are no accounts')
    expect(await run(checkFit)).toEqual([])
    expect(await run(tickCheck)).toEqual([])
    expect(await run(`document.querySelectorAll('input[name=financial-year]').length`)).toBe(years && years + 1)
    expect(await run(`document.querySelectorAll('#yearly-figures tbody tr').length`)).toBe(years)
    // A year the axis left out is named there once it is chosen.
    for (let n = 1; n <= years; n++) {
      await run(`${radio(n)}.click()`)
      expect(await run(`(() => { const y = ${radio(n)}.value; return document.querySelector('[data-year-detail] h3').textContent === 'FY ' + y && [...document.querySelectorAll('#yearly-figures [data-year-tick]')].some((t) => t.textContent === y) })()`)).toBe(true)
      expect(await run(tickCheck)).toEqual([])
      expect(await run(checkFit)).toEqual([])
    }
    expect(await run('document.documentElement.scrollWidth <= innerWidth')).toBe(true)
    expect(page.problems).toEqual([])
  }, 60_000)
})

const L = '\u00a0L'
/** Profits as filed, one per year, and the ticks the profit axis should print. */
const profits: Record<string, { filed: number[]; unit?: string; ticks: string[] }> = {
  'one loss': { filed: [-12], ticks: [`-₹12${L}`, `-₹8${L}`, `-₹4${L}`, '0'] },
  'two losses': { filed: [-12, -8], ticks: [`-₹12${L}`, `-₹8${L}`, `-₹4${L}`, '0'] },
  'the same loss twice': { filed: [-12, -12], ticks: [`-₹12${L}`, `-₹8${L}`, `-₹4${L}`, '0'] },
  'profits of a rupee or two': { filed: [1, 2], unit: 'rupees', ticks: ['0', '₹1', '₹2'] },
  'only zeros': { filed: [0, 0], ticks: ['0'] },
}
describe.skipIf(!browserPath).each(Object.entries(profits))('the profit chart with %s', (_, { filed, unit = 'lakhs', ticks }) => {
  const site = useYears({ company: 'Test input', filings: filed.map((p, i) => accounts(`T${i}`, `${2022 + i}-${23 + i}`, 90 + 5 * i, p, { unit })) })
  it.concurrent.each([[390, 844], [1440, 900]] as const)('measures every column from zero, in proportion, at %i by %i', async (width, height) => {
    const page = await site.figures(width, height)
    const { run } = page
    await until('the charts', () => run(ready))
    const c = await run<{ ticks: string[]; zero: number; columns: { top: number; bottom: number }[]; labels: { top: number; bottom: number }[]; years: number }>(`(() => {
      const p = document.querySelectorAll('#yearly-figures [data-draw]')[1], box = (e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom } }
      return { ticks: [...p.querySelectorAll('.recharts-yAxis-tick-labels text')].map((t) => t.textContent), zero: box(p.querySelector('.recharts-reference-line line')).top, columns: [...p.querySelectorAll('[data-column]')].map(box), labels: [...p.querySelectorAll('[data-profit-label]')].map(box),
        years: Math.min(...[...p.querySelectorAll('[data-year-tick]'), document.querySelector('#years')].map((e) => box(e).top)) }
    })()`)
    expect(c.ticks).toEqual(ticks)
    const most = Math.max(...filed.map(Math.abs)), longest = Math.max(...c.columns.map((x) => x.bottom - x.top))
    // To the nearest pixel, because the browser gives a full-height column a hair over or under it.
    if (most) expect(Math.round(longest)).toBeGreaterThanOrEqual(80)
    expect(c.columns).toHaveLength(filed.length)
    c.columns.forEach((x, i) => {
      expect(Math.abs((filed[i]! < 0 ? x.top : x.bottom) - c.zero)).toBeLessThan(1)
      if (most) expect((x.bottom - x.top) / longest).toBeCloseTo(Math.abs(filed[i]!) / most, 2)
    })
    // The amounts stay clear of the years below them.
    expect(c.labels.length).toBeGreaterThan(0)
    for (const b of c.labels) expect(b.bottom).toBeLessThanOrEqual(c.years)
    expect(await run(checkFit)).toEqual([])
    expect(page.problems).toEqual([])
  }, 30_000)
})
