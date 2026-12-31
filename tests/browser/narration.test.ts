import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildStory } from '../../src/story/scenes'
import { spoken } from '../../src/story/spoken'
import * as companies from '../companies'
import { reportFor } from '../helpers'
import { browserPath, pause, until } from './browser'
import { choose, useSite } from './site'

const supplied = JSON.parse(readFileSync('Filings/filings.json', 'utf8'))
const scenesOf = (input: unknown) => { const s = buildStory(reportFor(input)); if (!s.ok) throw new Error(s.reason); return s.scenes }
const film = `document.querySelector('[data-film]')`, audio = `document.querySelector('audio[data-voice]')`
const named = (name: string) => `${film}.querySelector('[aria-label="${name}"]')`
const caption = `${film}.querySelector('[data-caption]').textContent.replace(/\\u00a0/g, ' ').trim()`
const scene = `[...${film}.querySelectorAll('[data-film-progress] button')].findIndex((b) => b.hasAttribute('aria-current'))`
const toggle = `(${film} ?? document).querySelector('[data-narration]')`, on = `${toggle}.getAttribute('aria-checked') === 'true'`
const fetched = (what: string) => `performance.getEntriesByType('resource').filter((r) => r.name.includes('${what}')).length`

type Page = Awaited<ReturnType<ReturnType<typeof useSite>['start']>>
async function play(page: Page) {
  await page.run(`document.querySelector('[data-play]').scrollIntoView({ block: 'center', behavior: 'instant' })`)
  await page.click(`document.querySelector('[data-play]')`)
  await until('the story', () => page.run(`!!${film}?.querySelector('[data-thread-line]')`))
}
const startOver = async (page: Page) => {
  await page.run(`[...document.querySelectorAll('button')].find((b) => b.textContent === 'Start over').click()`)
  await until('the first page', () => page.run(`!!document.querySelector('main[data-start]')`))
}

/**
 * A voice that can be watched and made to misbehave, in place of the device's. It "says" each line in 400 ms. `mode` can be
 * 'cloud' (no local voice), 'none' (no speech at all), 'late' (voices arrive after a second), 'silent' (never starts) or 'dies'.
 */
const standIn = (mode = '') => `(() => {
  window.told = []; window.cancels = 0; window.lineTakes = 420
  if (${JSON.stringify(mode)} === 'none') { delete window.speechSynthesis; delete Window.prototype.speechSynthesis; Object.defineProperty(window, 'speechSynthesis', { value: undefined }); return }
  const mode = ${JSON.stringify(mode)}, began = performance.now(), heard = new Set()
  const voices = [{ name: 'Cloud India', lang: 'en-IN', localService: false }, ...(mode === 'cloud' ? [] : [{ name: 'Local US', voiceURI: 'us', lang: 'en-US', localService: true }, { name: 'Local India', voiceURI: 'india', lang: 'en-IN', localService: true }])]
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t } }
  let now = null
  const engine = {
    getVoices: () => (mode === 'late' && performance.now() - window.asked < 1000 ? [] : voices),
    addEventListener: (_, f) => { heard.add(f); window.asked ??= performance.now(); setTimeout(() => heard.forEach((g) => g()), 1050) }, removeEventListener: (_, f) => heard.delete(f),
    speak(u) { const row = { text: u.text, voice: u.voice?.name, at: performance.now(), done: false }; told.push(row); now = u; if (mode === 'silent') return
      setTimeout(() => { if (now === u) u.onstart?.() }, 20); setTimeout(() => { if (now !== u) return; now = null; if (mode === 'dies' && told.length > 1) return u.onerror?.({ error: 'synthesis-failed' }); row.done = true; u.onend?.() }, window.lineTakes) },
    cancel() { cancels++; const u = now; now = null; if (u) setTimeout(() => u.onerror?.({ error: 'interrupted' })) },
  }
  if (mode === 'late') window.asked = performance.now() + 1e9
  Object.defineProperty(window, 'speechSynthesis', { value: engine, configurable: true })
})()`

describe.skipIf(!browserPath)('the narration of any other company', () => {
  const site = useSite()
  const open = async (input: unknown, mode = '', motion = true, width = 1280) => {
    const page = await site.start(width, 800, motion)
    await page.early(standIn(mode))
    await page.load()
    await choose(page, input)
    return page
  }
  const lines = (input: unknown) => scenesOf(input).flatMap((s) => s.says.map(spoken))
  const told = (page: Page) => page.run<{ text: string; voice: string; done: boolean }[]>('told')
  const sameName = { ...supplied, filings: supplied.filings.map((f: { form: string; revenue: number }) => (f.form === 'Accounts' ? { ...f, revenue: f.revenue * 1.5 } : f)) }

  it.concurrent.each([
    ['losing', companies.losing], ['no accounts', companies.noAccounts], ['mixed units', companies.untidy], ['a missing figure', companies.lossAfterRevenue], ['the sample’s name with other amounts', sameName],
  ] as const)('is read out in full, by a local voice, and sent nowhere (%s)', async (_, input) => {
    const page = await open(input)
    const { run, click } = page
    await click(`document.querySelector('[data-narration]')`)
    await until('a voice', () => run(`document.querySelector('[data-play]').textContent.includes('about')`))
    const before = await run<number>(`performance.getEntriesByType('resource').length`)
    await play(page)
    await until('the end', () => run(`!!${film}.querySelector('[data-film-controls] [aria-label="Replay"]')`), 60_000)
    const all = await told(page)
    expect(all.map((t) => t.text)).toEqual(lines(input))
    expect(all.every((t) => t.done && t.voice === 'Local India')).toBe(true)
    expect(await run(`!${audio} && ${fetched('.m4a')} === 0`)).toBe(true)
    // Only the player's own files were loaded, from this site.
    expect(await run(`performance.getEntriesByType('resource').slice(${before}).filter((r) => !r.name.startsWith(location.origin + '/assets/')).length`)).toBe(0)
    expect(page.problems).toEqual([])
  }, 80_000)

  it.concurrent('says the line it was in again after a pause, and starts afresh in another scene', async () => {
    const page = await open(companies.losing)
    const { run, click, press } = page, first = scenesOf(companies.losing).map((s) => spoken(s.says[0]!))
    // Long enough to be interrupted, even on a busy computer.
    await run('window.lineTakes = 3000')
    await click(`document.querySelector('[data-narration]')`)
    await play(page)
    await until('the first line', () => run('told.length === 1'))
    await click(named('Pause'))
    await pause(900)
    expect((await told(page)).map((t) => t.done)).toEqual([false])
    await click(named('Play'))
    await until('it again', () => run('told.length > 1 && told[1].done'))
    expect((await told(page))[1]!.text).toBe(first[0])
    await press('ArrowRight'); await press('ArrowRight')
    await until('scene 3', () => run(`told.at(-1).text === ${JSON.stringify(first[2])}`))
    expect((await told(page)).map((t) => t.text)).not.toContain(first[1])
    await click(toggle)
    const count = (await told(page)).length
    await pause(900)
    expect((await told(page)).length).toBe(count)
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent('leaves nothing of one company to be heard over the next', async () => {
    const page = await open(companies.losing)
    const { run, click, press } = page
    await click(`document.querySelector('[data-narration]')`)
    await play(page)
    await until('the first company', () => run('told.length > 0'))
    await press('Escape')
    await until('closing', () => run(`!${film}`))
    const heard = (await told(page)).length
    await startOver(page)
    await choose(page, companies.growing)
    await pause(900)
    expect((await told(page)).length).toBe(heard)
    // The next company is silent until asked for, and then only its own words are said.
    expect(await run(on)).toBe(false)
    await click(`document.querySelector('[data-narration]')`)
    await play(page)
    await until('the second company', () => run(`told.length >= ${heard} + 2`))
    const own = lines(companies.growing)
    expect((await told(page)).slice(heard).map((t) => t.text)).toEqual(own.slice(0, (await told(page)).length - heard))
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent.each([1280, 390])('lets the reader choose and hear a voice of the device, without talking over the story, at %i px', async (width) => {
    const page = await open(companies.growing, '', true, width)
    const { run, click, press } = page
    // Nothing about voices is on the report itself.
    expect(await run(`document.querySelector('[data-voice-choice]') === null`)).toBe(true)
    await click(`document.querySelector('[data-narration]')`)
    await until('a voice', () => run(`document.querySelector('[data-play]').textContent.includes('about')`))
    await click(`document.querySelector('[data-play]')`)
    await until('the first line', () => run('told.length > 0'))
    const box = `document.querySelector('[data-voice-choice]')`, paused = `${film}.querySelector('[data-film-controls] [aria-label="Play"]') !== null`
    await click(`${box}.querySelector('summary')`)
    await until('the story to wait', () => run(paused))
    // Only voices that stay on the device are offered.
    expect(await run(`[...${box}.querySelectorAll('option')].map((o) => o.textContent)`)).toEqual(['Local India', 'Local US'])
    expect(await run(`(() => { const r = ${box}.querySelector('div').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && [...${box}.querySelectorAll('summary, select, button')].every((e) => e.getBoundingClientRect().height >= 44) })()`)).toBe(true)
    await run(`(() => { const s = ${box}.querySelector('select'); s.value = [...s.options].at(-1).value; s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    await click(`${box}.querySelector('button')`)
    await until('the preview', () => run(`told.at(-1).text.startsWith('This is the voice') && told.at(-1).voice === 'Local US'`))
    expect(await run(paused)).toBe(true)
    // Escape closes the settings, not the story.
    await run(`${box}.querySelector('select').focus()`)
    await press('Escape')
    expect(await run(`!${box}.open && !!${film}`)).toBe(true)
    const before = await run<number>('told.length')
    await click(`${film}.querySelector('[data-film-controls] [aria-label="Play"]')`)
    await until('the story in the chosen voice', () => run(`told.length > ${before} && told.at(-1).voice === 'Local US' && !told.at(-1).text.startsWith('This is the voice')`))
    // Leaving in the middle of a preview leaves nothing speaking.
    await click(`${box}.querySelector('summary')`)
    await click(`${box}.querySelector('button')`)
    await run(`document.querySelector('[aria-label="Close the story"]').click()`)
    const said = await run<number>('told.length')
    await new Promise((r) => setTimeout(r, 900))
    expect(await run('told.length')).toBe(said)
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent('drops a voice that was still being looked for when the company changed', async () => {
    const page = await open(companies.losing, 'late')
    await page.run(`window.asked = performance.now()`)
    await page.click(`document.querySelector('[data-narration]')`)
    await startOver(page)
    await choose(page, companies.growing)
    await pause(1600)
    expect(await page.run(`${on} === false && told.length === 0 && document.querySelector('[data-narration-note]').textContent === ''`)).toBe(true)
    await page.click(`document.querySelector('[data-narration]')`)
    await until('the voice by now', () => page.run(`document.querySelector('[data-play]').textContent.includes('about')`))
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent.each([['cloud', 'only cloud voices'], ['none', 'no speech at all']])('plays with captions, and says why, on a device with %s', async (mode) => {
    const page = await open(companies.losing, mode, true, 390)
    const { run, click } = page
    await click(`document.querySelector('[data-narration]')`)
    await until('the reason', () => run(`document.querySelector('[data-narration-note]').textContent.startsWith('This device has no English voice of its own') && !(${on})`))
    await play(page)
    await until('the next scene', () => run(`${scene} === 1`))
    expect(await run(`${caption}`)).toBe(scenesOf(companies.losing)[1]!.caption)
    expect(await told(page)).toEqual([])
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent.each(['silent', 'dies'])('carries on when the voice fails (%s)', async (mode) => {
    const page = await open(companies.losing, mode)
    const { run, click } = page
    await click(`document.querySelector('[data-narration]')`)
    await play(page)
    await until('the reason', () => run(`${film}.querySelector('[data-voice-note]').textContent.startsWith('The voice stopped, so the story goes on with captions only.') && ${film}.querySelector('[data-voice-note] button').textContent === 'Try again' && !(${on})`))
    const at = await run<number>(scene), count = (await told(page)).length
    await until('the next scene', () => run(`${scene} > ${at}`))
    expect((await told(page)).length).toBe(count)
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent('changes the evidence with the line being said, and keeps its place while it is read', async () => {
    const page = await open(companies.losing)
    const { run, click, press } = page, button = `${film}.querySelector('[data-filings]')`, proof = scenesOf(companies.losing)[0]!.proof.map((c) => c.supports.map((s) => s.id).join(' '))
    expect(new Set(proof).size).toBe(2)
    await click(`document.querySelector('[data-narration]')`)
    await play(page)
    for (const [i, ids] of proof.entries()) {
      // Held still for the check, because this voice says a line in less than half a second.
      await until(`line ${i + 1}`, () => run(`(() => { if (told.at(-1)?.text !== ${JSON.stringify(spoken(scenesOf(companies.losing)[0]!.says[i]!))} || ${button}.dataset.filings !== '${ids}') return false; ${button}.click(); return true })()`))
      await until('the evidence', () => run(`document.querySelector('dialog.evidence').open && [...document.querySelectorAll('dialog.evidence ol h3 button > span:first-child')].map((e) => e.textContent).join(' ') === '${ids}'`))
      const words = await run(caption), count = (await told(page)).length
      await pause(700)
      expect([await run(caption), (await told(page)).length]).toEqual([words, count])
      await press('Escape')
      await until('the voice again', () => run(`told.length > ${count}`))
      expect(await run(scene)).toBe(0)
    }
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent('offers no narration where there is no story', async () => {
    const page = await open(companies.empty)
    expect(await page.run(`!!document.querySelector('[data-narration]')`)).toBe(false)
  }, 30_000)
})
