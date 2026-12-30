import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildStory } from '../../src/story/scenes'
import * as companies from '../companies'
import { accounts, company, reportFor } from '../helpers'
import { browserPath, pause, until } from './browser'
import { choose, useSite } from './site'

const storyOf = (input: unknown) => { const s = buildStory(reportFor(input)); if (!s.ok) throw new Error(s.reason); return s }
const sample = storyOf(JSON.parse(readFileSync('Filings/filings.json', 'utf8')))
const film = `document.querySelector('[data-film]')`
const named = (name: string) => `${film}.querySelector('[aria-label="${name}"]')`
const says = (words: string) => `[...${film}.querySelectorAll('button')].find((b) => b.textContent.trim() === '${words}')`
const caption = `${film}.querySelector('[data-caption]').textContent.replace(/\\u00a0/g, ' ')`
/** Seconds played so far, from the bars themselves. */
const clock = `[...${film}.querySelectorAll('[data-film-progress] li')].reduce((sum, li) => sum + +li.style.flexGrow * +li.querySelector('i').style.getPropertyValue('--done'), 0)`

type Page = Awaited<ReturnType<ReturnType<typeof useSite>['open']>>
async function play(page: Page) {
  await page.run(`document.querySelector('[data-play]').scrollIntoView({ block: 'center', behavior: 'instant' })`)
  await page.click(`document.querySelector('[data-play]')`)
  await until('the story', () => page.run(`!!${film}?.querySelector('[data-caption]') && !!${film}.querySelector('[data-thread-line]')`))
}

describe.skipIf(!browserPath)('the story player', () => {
  const site = useSite()

  // In real time, as a reader would watch it.
  it.concurrent.each([[1440, 900], [390, 844]] as const)('plays the sample from start to end in the time it promises at %i by %i', async (width, height) => {
    const page = await site.open(width, height, true)
    const { run } = page
    expect(await run(`document.querySelector('[data-play]').textContent`)).toContain(`${Math.round(sample.seconds)} sec`)
    await play(page)
    const began = Date.now() - await run<number>(clock) * 1000
    const seen: string[] = []
    let last = -1
    await until('the end', async () => {
      const [now, words, over] = await run<[number, string, number]>(`[${clock}, ${caption}, document.documentElement.scrollWidth - innerWidth]`)
      if (words !== seen.at(-1)) seen.push(words)
      if (now < last || over > 0) throw new Error('went back or overflowed')
      last = now
      await pause(160)
      return now >= sample.seconds - 0.001
    }, 60_000)
    const took = (Date.now() - began) / 1000
    expect(seen).toEqual(sample.scenes.map((s) => s.caption))
    expect(took).toBeGreaterThan(sample.seconds - 0.5)
    expect(took).toBeLessThan(sample.seconds + 2.5)
    // It ends at rest, on the record and a way on.
    const still = await run(`${film}.querySelector('[data-film-stage]').innerHTML`)
    await pause(300)
    expect(await run(`${film}.querySelector('[data-film-stage]').innerHTML`)).toBe(still)
    expect(await run(`[...${film}.querySelectorAll('[data-film-words] button')].map((b) => b.textContent.trim()).slice(0, 3)`)).toEqual(['Review findings', 'Explore report', 'Replay'])
    await page.click(says('Replay'))
    await until('the start', () => run(`${caption} === ${JSON.stringify(sample.scenes[0]!.caption)} && ${clock} < 6`))
    expect(page.problems).toEqual([])
  }, 90_000)

  it.concurrent('answers pause, keys and scene buttons, and closes to where it was opened', async () => {
    const page = await site.open(1440, 900, true)
    const { run, press, click } = page
    await play(page)
    expect(await run(`document.activeElement.getAttribute('aria-label') + document.querySelector('#company').closest('[inert]').tagName`)).toBe('PauseDIV')
    await click(named('Pause'))
    const at = await run<number>(clock)
    await pause(300)
    expect(await run(clock)).toBe(at)
    for (const i of [1, 2]) { await press('ArrowRight'); await until(`scene ${i + 1}`, () => run(`${caption} === ${JSON.stringify(sample.scenes[i]!.caption)}`)) }
    await press('ArrowLeft')
    await until('scene 2', () => run(`${caption} === ${JSON.stringify(sample.scenes[1]!.caption)}`))
    await click(`${film}.querySelector('[aria-label^="Scene 4 of"]')`)
    await until('scene 4', () => run(`${caption} === ${JSON.stringify(sample.scenes[3]!.caption)}`))
    // Still paused after moving about.
    await pause(200)
    expect(await run(`${named('Play')} !== null`)).toBe(true)
    // Focus never reaches the page behind.
    for (let i = 0; i < 16; i++) { await press('Tab'); expect(await run(`document.activeElement === document.body || ${film}.contains(document.activeElement)`)).toBe(true) }
    await press('Escape')
    await until('closing', () => run(`!${film}`))
    expect(await run(`document.activeElement.hasAttribute('data-play') && !document.querySelector('[inert]') && getComputedStyle(document.documentElement).overflow !== 'hidden'`)).toBe(true)
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent('goes on to the findings, and to the report', async () => {
    const page = await site.open(1440, 900)
    const { run, click } = page
    for (const [words, id] of [['Review findings', 'checks'], ['Explore report', 'overview']] as const) {
      await run(`scrollTo({ top: 0, behavior: 'instant' })`)
      await play(page)
      await click(`${film}.querySelector('[data-film-progress] li:last-child button')`)
      await until(words, () => run(`!!${says(words)}`))
      await click(says(words))
      await until(id, () => run(`!${film} && location.hash === '#${id}' && document.getElementById('${id}').contains(document.activeElement)`))
      expect(await run(`document.getElementById('${id}').getBoundingClientRect().top < innerHeight / 2`)).toBe(true)
    }
  }, 30_000)

  it.concurrent.each([[1440, 900], [390, 844]] as const)('pauses for the evidence and picks up again, at %i by %i', async (width, height) => {
    const page = await site.open(width, height, true)
    const { run, click, press } = page
    await play(page)
    await click(`${film}.querySelector('[data-filings]')`)
    await until('the evidence', () => run(`document.querySelector('dialog.evidence').open`))
    await pause(100)
    await until('the panel to stop sliding', () => run(`document.querySelector('dialog.evidence').getAnimations().length === 0`))
    const at = await run<number>(clock)
    // The panel is on top, with its close button in reach.
    expect(await run(`(() => { const b = document.querySelector('dialog.evidence [aria-label="Close evidence"]'), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) })()`)).toBe(true)
    expect(await run(`document.querySelector('dialog.evidence [data-active]').textContent`)).toContain(sample.scenes[0]!.claim.supports[0]!.id)
    // On a wide screen it takes one side and the picture stays. On a phone it takes the screen and repeats the words.
    expect(await run(`document.querySelector('dialog.evidence').dataset.dock + document.querySelector('dialog.evidence').hasAttribute('data-alone')`)).toBe(width >= 1200 ? 'rightfalse' : 'sheettrue')
    await pause(300)
    expect(await run(clock)).toBe(at)
    // Escape closes the evidence and leaves the story open.
    await press('Escape')
    await until('playing again', async () => (await run<number>(clock)) > at)
    await until('focus to return', () => run(`document.activeElement.hasAttribute('data-filings')`))
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent('pauses when its tab is hidden, and stays paused', async () => {
    const page = await site.open(1440, 900, true)
    await play(page)
    await page.run(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden })()`)
    await until('a pause', () => page.run(`${named('Play')} !== null`))
    const at = await page.run(clock)
    await pause(300)
    expect(await page.run(clock)).toBe(at)
  }, 30_000)

  it.concurrent('stops completely when closed in the middle of a scene', async () => {
    const page = await site.open(1440, 900, true)
    const { run, press, click } = page
    await play(page)
    // From well into the story, so that starting again and going on from here cannot be mistaken for each other.
    await click(`${film}.querySelector('[aria-label^="Scene 4 of"]')`)
    await until('scene 4', () => run(`${caption} === ${JSON.stringify(sample.scenes[3]!.caption)}`))
    await pause(700)
    await press('Escape')
    await until('closing', () => run(`!${film}`))
    await pause(100)
    // No frame is asked for after it has gone.
    expect(await run(`(async () => { let n = 0; const ask = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { n++; return ask(f) }; await new Promise((r) => setTimeout(r, 400)); window.requestAnimationFrame = ask; return n })()`)).toBe(0)
    // Opened again, it starts from the beginning. The page notes the first thing it shows, before any time has been played,
    // so it makes no difference how long this computer then takes to ask.
    await run(`(() => { new MutationObserver((_, seen) => { if (!${film}) return; seen.disconnect(); window.first = [${clock}, ${caption}] }).observe(document.body, { childList: true, subtree: true }) })()`)
    await play(page)
    expect(await run('first')).toEqual([0, sample.scenes[0]!.caption])
    // And it plays from there, through the first scene and into the second.
    const at = await run<number>(clock)
    await until('playing', async () => (await run<number>(clock)) > at)
    await until('scene 2', () => run(`${caption} === ${JSON.stringify(sample.scenes[1]!.caption)}`))
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent.each([[1440, 900], [390, 844], [360, 640], [844, 390]] as const)('steps through settled scenes when motion is reduced, at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { run, click } = page
    await play(page)
    for (const [i, s] of sample.scenes.entries()) {
      await until(s.id, () => run(`${caption} === ${JSON.stringify(s.caption)}`))
      expect(await run(`${film}.textContent.includes('${i + 1} of ${sample.scenes.length}') && document.getAnimations().length === 0 && document.documentElement.scrollWidth <= innerWidth`), s.id).toBe(true)
      expect(await run(`[...${film}.querySelectorAll('[data-film-controls] button, [data-film-bar] button')].filter((b) => b.checkVisibility()).filter((b) => { const r = b.getBoundingClientRect(); return r.height < 44 || r.bottom > innerHeight || r.right > innerWidth }).length`), s.id).toBe(0)
      // The narrowest phones have no room for the bar. Nothing else is hidden, and the count stays.
      expect(await run(`[...${film}.querySelectorAll('[data-film-controls] button, [data-film-bar] button')].filter((b) => !b.checkVisibility() && !b.closest('[data-film-progress]')).length`), s.id).toBe(0)
      // It does not move on by itself.
      if (i === 0) { await pause(500); expect(await run(caption)).toBe(s.caption) }
      if (i < sample.scenes.length - 1) await click(says('Next scene'))
    }
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent('answers a tap and a swipe on a phone', async () => {
    const page = await site.open(390, 844, true)
    const { run, tap, swipe } = page
    await play(page)
    await tap(195, 200)
    await until('a pause', () => run(`${named('Play')} !== null`))
    await swipe(300, 250, -200)
    await until('the next scene', () => run(`${caption} === ${JSON.stringify(sample.scenes[1]!.caption)}`))
    await swipe(100, 250, 200)
    await until('the first scene', () => run(`${caption} === ${JSON.stringify(sample.scenes[0]!.caption)}`))
  }, 30_000)

  it.concurrent.each(['losing', 'noAccounts', 'hostile'] as const)('tells an uploaded company its own story (%s), with nothing left of the sample', async (key) => {
    const page = await site.start(1280, 800)
    const { run, click } = page
    await choose(page)
    await play(page as Page)
    await click(named('Close the story'))
    await run(`[...document.querySelectorAll('button')].find((b) => b.textContent === 'Start over').click()`)
    await until('the first page', () => run(`!!document.querySelector('main[data-start]')`))
    const input = companies[key], own = storyOf(input)
    await choose(page, input)
    await play(page as Page)
    let all = ''
    for (const [i, s] of own.scenes.entries()) {
      await until(s.id, () => run(`${caption}.trim() === ${JSON.stringify(s.caption)}`))
      all += await run<string>(`${film}.textContent`)
      if (i < own.scenes.length - 1) await click(says('Next scene'))
    }
    expect(all).not.toMatch(/Tarangini|S1\d{3}|undefined|NaN/)
    expect(await run(`window.hacked === undefined && !${film}.querySelector('script, iframe, img')`)).toBe(true)
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent.each([[1440, 900], [390, 844], [360, 640]] as const)('draws difficult records to scale and in reach at %i by %i', async (width, height) => {
    const at = async (input: unknown, id: string) => {
      const page = await site.start(width, height)
      await choose(page, input)
      await play(page as Page)
      const scenes = storyOf(input).scenes
      for (let i = 0; i < scenes.findIndex((s) => s.id === id); i++) await page.click(says('Next scene'))
      await until(id, () => page.run(`${caption} === ${JSON.stringify(scenes.find((s) => s.id === id)!.caption)}`))
      return page
    }
    // Revenue and a loss of the same size are the same length, side by side.
    const equal = await at(company(accounts('A', '2024-25', 50, -50)), 'latest')
    const [gain, loss] = await equal.run<[number, number, number][]>(`[...${film}.querySelectorAll('[data-column]')].map((c) => { const r = c.getBoundingClientRect(); return [r.height, r.left, r.right] })`)
    expect(gain![0]).toBeGreaterThan(60)
    expect(Math.abs(gain![0] - loss![0])).toBeLessThan(1)
    expect(loss![1]).toBeGreaterThan(gain![2])
    // Equal revenue either side of a year in doubt: said in words, with no line through that year or any amount.
    const flat = await at(company(accounts('A', '2021-22', 200, 50), accounts('B', '2022-23', 480, 30), accounts('C', '2023-24', 5, 0.8), accounts('D', '2024-25', 480, 60)), 'latest')
    expect(await flat.run(`(() => {
      const line = ${film}.querySelector('[data-thread-line]'), box = line.ownerSVGElement.getBoundingClientRect(), length = line.getTotalLength(), crossed = []
      for (const e of ${film}.querySelectorAll('[data-break], [data-amount], [data-totals] text')) { const r = e.getBoundingClientRect(); for (let i = 0; i <= length; i += 2) { const q = line.getPointAtLength(i), x = q.x + box.left, y = q.y + box.top; if (x > r.left + 1 && x < r.right - 1 && y > r.top + 3 && y < r.bottom - 6) { crossed.push(e.textContent); break } } }
      return [${film}.querySelector('[data-compare]').textContent, ...crossed]
    })()`)).toEqual(['Unchanged since FY 2022-23'])
    // A name with nowhere to break is still large enough to read, and a sixty-year axis keeps its last year.
    const long = await at({ ...company(accounts('A', '2016-17', 12, 3), accounts('B', '2023-24', 50, 5)), company: `Verdant${'X'.repeat(105)}` }, 'opening')
    expect(await long.run(`(() => { const e = ${film}.querySelector('[data-company]'), r = e.getBoundingClientRect(); return parseFloat(getComputedStyle(e).fontSize) >= 24 && r.right <= innerWidth && e.textContent.length > 100 })()`)).toBe(true)
    const years = await at(company(accounts('A', '1965-66', 12, 3), accounts('B', '2024-25', 50, 5)), 'revenue')
    expect(await years.run(`(() => { const r = [...${film}.querySelectorAll('[data-tick-label]')].at(-1).getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0 })()`)).toBe(true)
    for (const p of [equal, flat, long, years]) expect(p.problems).toEqual([])
  }, 60_000)

  it.concurrent('explains an empty record instead of playing it', async () => {
    const page = await site.start(1280, 800)
    await choose(page, companies.empty)
    expect(await page.run(`!document.querySelector('[data-play]') && document.querySelector('[data-no-story]').textContent`)).toBe('This file has no filings, so there is no story to play.')
  }, 30_000)

  it.concurrent('leaves the report usable, and offers another try, when the player cannot load', async () => {
    const page = await site.open(1280, 800)
    const { run, click, send } = page
    await send('Network.enable')
    await send('Network.setBlockedURLs', { urls: ['*Film*'] })
    await click(`document.querySelector('[data-play]')`)
    await until('the reason', () => run(`!${film} && /story/i.test([...document.querySelectorAll('.board [role=alert]')].map((e) => e.textContent).join(''))`))
    expect(await run(`document.querySelector('[inert]') === null && !!document.querySelector('[data-play]')`)).toBe(true)
  }, 30_000)
})
