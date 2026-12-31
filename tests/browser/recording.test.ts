import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import cues from '../../src/story/narration/sample-cues.json'
import { buildStory } from '../../src/story/scenes'
import { reportFor } from '../helpers'
import { browserPath, pause, until } from './browser'
import { useSite } from './site'

const film = `document.querySelector('[data-film]')`, audio = `document.querySelector('audio[data-voice]')`
const named = (name: string) => `${film}.querySelector('[aria-label="${name}"]')`
const caption = `${film}.querySelector('[data-caption]').textContent.replace(/\\u00a0/g, ' ').trim()`
const scene = `[...${film}.querySelectorAll('[data-film-progress] button')].findIndex((b) => b.hasAttribute('aria-current'))`
const says = (words: string) => `[...${film}.querySelectorAll('button')].find((b) => b.textContent.trim() === '${words}')`
const toggle = `(${film} ?? document).querySelector('[data-narration]')`, on = `${toggle}.getAttribute('aria-checked') === 'true'`
const story = buildStory(reportFor(JSON.parse(readFileSync('Filings/filings.json', 'utf8'))))
const scenes = story.ok ? story.scenes : []
/** What the button promises with narration on. */
const length = `${Math.round(cues.at(-1)!.end)} sec`
const fetched = (what: string) => `performance.getEntriesByType('resource').filter((r) => r.name.includes('${what}')).length`

type Page = Awaited<ReturnType<ReturnType<typeof useSite>['start']>>
async function play(page: Page) {
  await page.run(`document.querySelector('[data-play]').scrollIntoView({ block: 'center', behavior: 'instant' })`)
  await page.click(`document.querySelector('[data-play]')`)
  await until('the story', () => page.run(`!!${film}?.querySelector('[data-thread-line]')`))
}

// These play the real recording in real time, so they run after every other file. See vite.config.ts.
describe.skipIf(!browserPath)('the recorded narration of the sample', () => {
  const site = useSite()

  it.concurrent('is silent, and not even fetched, until someone asks for it', async () => {
    const page = await site.open(1440, 900, true)
    const { run } = page
    expect(await run(on)).toBe(false)
    await play(page)
    await pause(700)
    expect(await run(`[!!${audio}, ${fetched('.m4a')}, ${on}].join()`)).toBe('false,0,false')
    await page.press('Escape')
    await until('closing', () => run(`!${film}`))
    // Asking for it on the report plays nothing by itself.
    await page.click(`document.querySelector('[data-narration]')`)
    await until('the recording', () => run(`${fetched('.m4a')} === 1 && document.querySelector('[data-play]').textContent.includes('${length}')`))
    expect(await run(`document.querySelectorAll('audio').length`)).toBe(0)
    expect(page.problems).toEqual([])
  }, 40_000)

  // The real soundtrack, in real time. Each line has to be on screen while it is heard.
  it.concurrent.each([[1440, 900], [390, 844]] as const)('keeps the words and scenes with the sound from start to end, at %i by %i', async (width, height) => {
    const page = await site.open(width, height, true)
    const { run, click } = page
    await click(`document.querySelector('[data-narration]')`)
    await until('the recording', () => run(`document.querySelector('[data-play]').textContent.includes('${length}')`))
    await play(page)
    await run(`(() => { window.rows = []; const go = () => { const a = ${audio}; if (!a || !${film}) return; rows.push([a.currentTime, ${scene}, ${caption}, document.documentElement.scrollWidth - innerWidth, ${film}.querySelector('[data-film-words]').scrollHeight - ${film}.querySelector('[data-film-words]').clientHeight, ${film}.querySelector('[data-filings]').dataset.filings.split(' ')]); setTimeout(go, 60) }; go() })()`)
    await until('the end', () => run(`!!${film}.querySelector('[data-film-controls] [aria-label="Replay"]')`), 65_000)
    const rows = await run<[number, number, string, number, number, string[]][]>('rows')
    // To the end of the recording, by its own clock.
    expect(rows.at(-1)![0]).toBeGreaterThan(cues.at(-1)!.end - 0.5)
    const lines = cues.flatMap((c, i) => c.texts.map(([at, text]) => ({ at: at as number, text: text as string, scene: i })))
    for (const [i, l] of lines.entries()) {
      const until = Math.min(lines[i + 1]?.at ?? 99, cues[l.scene]!.end), during = rows.filter(([t]) => t > l.at + 0.15 && t < until - 0.15)
      expect(during.length, l.text).toBeGreaterThan(3)
      for (const [t, s, words] of during) expect([s, words], `at ${t}`).toEqual([l.scene, l.text])
      // The sources offered are the ones for this line, and for what is written under it because the recording leaves it out.
      const { says, proof } = scenes[l.scene]!, spoken = cues[l.scene]!.texts.map(([, text]) => text)
      const needed = new Set(says.flatMap((said, n) => (said === l.text || !spoken.includes(said) ? proof[n]!.supports.map((s) => s.id) : [])))
      for (const [t, , , , , ids] of during) expect(new Set(ids), `${l.text} at ${t}`).toEqual(needed)
    }
    expect(rows.filter((r) => r[3] > 0 || r[4] > 0)).toEqual([])
    expect(await run(`${audio}.paused`)).toBe(true)
    // Again from the start, with sound.
    await click(says('Replay'))
    await until('the first line again', () => run(`!${audio}.paused && ${audio}.currentTime > 0.2 && ${audio}.currentTime < 5 && ${caption} === ${JSON.stringify(lines[0]!.text)}`))
    expect(page.problems).toEqual([])
  }, 100_000)

  it.concurrent('pauses, resumes, mutes and moves about without losing its place', async () => {
    const page = await site.open(1440, 900, true)
    const { run, click, press } = page
    await click(`document.querySelector('[data-narration]')`)
    await until('the recording', () => run(`document.querySelector('[data-play]').textContent.includes('${length}')`))
    await play(page)
    await until('the first sound', () => run(`${audio}.currentTime > 1`))
    await click(named('Pause'))
    await until('quiet', () => run(`${audio}.paused`))
    const at = await run<number>(`${audio}.currentTime`)
    await pause(400)
    expect(await run(`${audio}.currentTime`)).toBe(at)
    await click(named('Play'))
    await until('resuming', () => run(`!${audio}.paused && ${audio}.currentTime > ${at} && ${audio}.currentTime < ${at} + 1.5`))
    // Next and back go to the start of a scene in the recording too.
    await press('ArrowRight')
    await until('scene 2', () => run(`${scene} === 1 && ${audio}.currentTime >= ${cues[1]!.start} && ${audio}.currentTime < ${cues[1]!.start} + 1.5 && !${audio}.paused`))
    await click(`${film}.querySelector('[data-film-progress] li:nth-child(4) button')`)
    await until('scene 4', () => run(`${scene} === 3 && ${audio}.currentTime > ${cues[3]!.start} + 0.5`))
    // Muted, the story goes on in the same scene with its written captions.
    await click(toggle)
    await until('silence', () => run(`${audio}.paused && !(${on}) && ${scene} === 3 && ${caption}.startsWith('Revenue for FY')`))
    const held = await run<number>(`${audio}.currentTime`)
    await pause(700)
    expect(await run(`${audio}.currentTime`)).toBe(held)
    await press('m')
    await until('sound from where the picture is', () => run(`${on} && !${audio}.paused && ${scene} === 3 && ${audio}.currentTime > ${held} + 0.5`))
    // Evidence holds it, and closing the evidence lets it go on.
    await click(`${film}.querySelector('[data-filings]')`)
    await until('the evidence', () => run(`document.querySelector('dialog.evidence').open && ${audio}.paused`))
    const waiting = await run<number>(`${audio}.currentTime`)
    await press('Escape')
    await until('going on', () => run(`!${audio}.paused && ${audio}.currentTime > ${waiting}`))
    await run(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden })()`)
    await until('quiet in a hidden tab', () => run(`${audio}.paused && !!${named('Play')}`))
    await click(named('Play'))
    await until('sound after a hidden tab', () => run(`!${audio}.paused`))
    await run(`window.kept = ${audio}; 0`)
    await press('Escape')
    await until('closing', () => run(`!${film}`))
    expect(await run('kept.paused')).toBe(true)
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent('waits for sound that is slow to start, and does not run ahead of it', async () => {
    const page = await site.open(1440, 900, true)
    const { run, click } = page
    await click(`document.querySelector('[data-narration]')`)
    await until('the recording', () => run(`document.querySelector('[data-play]').textContent.includes('${length}')`))
    // Longer than the wait that used to count as a failure.
    await run(`(() => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { return new Promise((ok, no) => setTimeout(() => play.call(this).then(ok, no), 6500)) } })()`)
    await play(page)
    await until('a word about it', () => run(`${film}.querySelector('[data-voice-note]').textContent === 'Starting the voice…'`))
    await pause(4500)
    expect(await run(`[${on}, ${scene}, ${audio}.currentTime, ${film}.querySelector('[data-film-progress] i').style.getPropertyValue('--done')].join()`)).toBe('true,0,0,0')
    await until('sound', () => run(`${audio}.currentTime > 0.5 && ${on} && ${film}.querySelector('[data-voice-note]').textContent === ''`))
    expect(await run(`Math.abs(${film}.querySelector('[data-film-progress] i').style.getPropertyValue('--done') * ${cues[0]!.end} - ${audio}.currentTime) < 0.3`)).toBe(true)
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent('gives up on sound that never comes, and can be asked to try again', async () => {
    const page = await site.open(390, 844, true)
    const { run, click } = page, note = `${film}.querySelector('[data-voice-note]')`
    await click(`document.querySelector('[data-narration]')`)
    await until('the recording', () => run(`document.querySelector('[data-play]').textContent.includes('${length}')`))
    await run(`(() => { window.real = HTMLMediaElement.prototype.play; window.asks = 0; HTMLMediaElement.prototype.play = () => { asks++; return new Promise(() => {}) } })()`)
    await play(page)
    const first = await run<number>('asks')
    await until('the reason', () => run(`${note}.textContent.startsWith('The voice stopped') && !(${on})`), 25_000)
    // Asked for once more, then left alone while the story goes on.
    expect(await run('asks')).toBe(first + 1)
    await until('the next scene', () => run(`${scene} === 1`))
    expect(await run('asks')).toBe(first + 1)
    await run(`HTMLMediaElement.prototype.play = real; 0`)
    await click(`${note}.querySelector('button')`)
    await until('sound from where the picture is', () => run(`${on} && !${audio}.paused && ${audio}.currentTime > ${cues[1]!.start} && ${scene} >= 1`))
    expect(await run(`document.activeElement.getAttribute('aria-label')`)).toBe('Pause')
    // A failure the browser announces is believed at once.
    await run(`${audio}.dispatchEvent(new Event('error')); 0`)
    await until('the reason', () => run(`${note}.textContent.startsWith('The voice stopped') && !(${on}) && ${audio}.paused`), 2000)
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent('explains blocked sound, and carries on with captions', async () => {
    const page = await site.open(390, 844, true)
    const { run, click } = page
    await run(`HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('no', 'NotAllowedError'))`)
    await click(`document.querySelector('[data-narration]')`)
    await until('the recording', () => run(`document.querySelector('[data-play]').textContent.includes('${length}')`))
    await play(page)
    await until('the reason', () => run(`${film}.querySelector('[data-voice-note]').textContent.startsWith('The browser blocked the sound. Press Narration to try again.') && !(${on})`))
    await until('the next scene', () => run(`${scene} === 1`))
    expect(page.problems).toEqual([])
  }, 40_000)

  it.concurrent('reads out one scene at a time when motion is reduced, only when asked', async () => {
    const page = await site.open(390, 844)
    const { run, click } = page
    await play(page)
    expect(await run(`!!${film}.querySelector('[data-listen]')`)).toBe(false)
    await click(toggle)
    await until('a way to listen', () => run(`!!${film}.querySelector('[data-listen]')`))
    await click(says('Next scene'))
    await pause(500)
    expect(await run(`${audio}.paused && ${scene} === 1`)).toBe(true)
    await click(`${film}.querySelector('[data-listen]')`)
    await until('sound', () => run(`!${audio}.paused && ${audio}.currentTime >= ${cues[1]!.start} && ${caption} === ${JSON.stringify(cues[1]!.texts[0]![1])}`))
    await until('the end of the scene', () => run(`${audio}.paused`))
    expect(await run(`${scene} === 1 && ${audio}.currentTime < ${cues[1]!.end} + 0.3`)).toBe(true)
    // Moving on in the middle of one stops it.
    await click(`${film}.querySelector('[data-listen]')`)
    await until('sound', () => run(`!${audio}.paused`))
    await click(says('Next scene'))
    await until('quiet', () => run(`${audio}.paused && ${scene} === 2`))
    expect(page.problems).toEqual([])
  }, 40_000)
})
