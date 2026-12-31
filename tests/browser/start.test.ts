import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import * as companies from '../companies'
import { browserPath, until } from './browser'
import { openMenu, useSite } from './site'

const folder = mkdtempSync(join(tmpdir(), 'filing-start-'))
afterAll(() => rmSync(folder, { recursive: true, force: true }))
const onDisk = (name: string, content: unknown) => { const path = join(folder, name); writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content)); return path }

const company = (JSON.parse(readFileSync('Filings/filings.json', 'utf8')) as { company: string }).company
const button = (words: string) => `[...document.querySelectorAll('button')].find((b) => b.checkVisibility() && b.textContent.trim() === '${words}')`
const title = `document.querySelector('h1').textContent`

type Page = Awaited<ReturnType<ReturnType<typeof useSite>['start']>>
/** Hands files to the page's own file input, as the browser's picker does. */
async function pick(page: Page, ...files: string[]) {
  const { root } = await page.send('DOM.getDocument')
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'main[data-start] input[type=file]' })
  await page.send('DOM.setFileInputFiles', { nodeId, files })
}

describe.skipIf(!browserPath)('the first page', () => {
  const site = useSite()

  it.concurrent.each([[1440, 900], [1280, 800], [768, 1024], [390, 844], [360, 640], [844, 390]] as const)('starts with no company, and has both ways in, at %i by %i', async (width, height) => {
    const page = await site.start(width, height)
    const { run } = page
    expect(await run(title)).toBe('Every company has a story.')
    expect(await run('document.title')).toBe('FileSure: every company has a story')
    expect(await run(`document.documentElement.innerHTML.includes(${JSON.stringify(company)}) || /S1\\d{3}/.test(document.body.textContent)`)).toBe(false)
    expect(await run(`document.querySelectorAll('header, #company, dialog.evidence').length`)).toBe(0)
    // The sample's text is not even fetched until it is asked for.
    expect(await run(`performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /sample|Film/.test(n))`)).toEqual([])
    const at = await run<Record<string, number>>(`(() => { const b = (e) => e.getBoundingClientRect(); return { file: b(document.querySelector('label')).bottom, sample: b(${button('Explore sample company')}).bottom, tall: b(${button('Explore sample company')}).height, wide: document.documentElement.scrollWidth } })()`)
    expect(at.wide).toBeLessThanOrEqual(width)
    expect(at.tall).toBeGreaterThanOrEqual(44)
    if (height >= 600) { expect(at.file).toBeLessThan(height); expect(at.sample).toBeLessThan(height) }
    // The drawing keeps clear of the sheet and the words.
    expect(await run(`(() => { const s = document.querySelector('[data-sheet]').getBoundingClientRect(); return [...document.querySelectorAll('[data-start-marks] i')].every((i) => i.getBoundingClientRect().top >= s.bottom) })()`)).toBe(true)
    await run(`document.querySelector('details').open = true`)
    expect(await run(`document.documentElement.scrollWidth`)).toBeLessThanOrEqual(width)
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent.each([[1440, 900], [390, 844]] as const)('opens the sample in one step, and goes back to nothing, at %i by %i', async (width, height) => {
    const page = await site.start(width, height)
    const { run, click } = page
    await click(button('Explore sample company'))
    await until('the report', () => run(`document.querySelector('#company')?.textContent === ${JSON.stringify(company)}`))
    expect(await run(`document.activeElement.id + scrollY`)).toBe('company0')
    // Nothing plays by itself.
    expect(await run(`!document.querySelector('[data-film]') && [...document.querySelectorAll('audio')].every((a) => a.paused) && !speechSynthesis.speaking && /^Play story/.test(document.querySelector('[data-play]').textContent)`)).toBe(true)
    await run(`location.hash = '#checks'`)
    await openMenu(page)
    await click(button('Start over'))
    await until('the first page', () => run(`document.activeElement.id === 'start'`))
    expect(await run(`document.body.textContent.includes(${JSON.stringify(company)}) + location.hash + document.title`)).toBe('falseFileSure: every company has a story')
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent('explains a file it cannot use, stays on this page, and takes the corrected one', async () => {
    const page = await site.start(390, 844)
    const { run } = page
    for (const [name, content] of [['cut.json', '{"company": "X", "filings": ['], ['list.json', '[]'], ['nothing.json', '']] as const) {
      await pick(page, onDisk(name, content))
      const said = await until(name, () => run<string>(`(() => { const t = document.querySelector('[role=alert]').innerText; return t.includes('${name}') && t })()`))
      expect(said).toContain('No company is open yet.')
      expect(await run(title)).toBe('Every company has a story.')
    }
    await pick(page, onDisk('nothing.json', companies.losing))
    await until('the company', () => run(`document.querySelector('#company')?.textContent === ${JSON.stringify(companies.losing.company)}`))
    expect(await run(`document.body.textContent.includes(${JSON.stringify(company)})`)).toBe(false)
    expect(page.problems).toEqual([])
  }, 30_000)

  it.concurrent('takes a file dropped anywhere on the window', async () => {
    const { run } = await site.start(1440, 900)
    const drop = (files: string) => run(`(() => { const d = new DataTransfer(); for (const f of ${files}) d.items.add(new File([${JSON.stringify(JSON.stringify(companies.oneYear))}], f)); return document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })) })()`)
    expect(await drop(`['a.json', 'b.json']`)).toBe(false)
    await until('the reason', () => run(`document.querySelector('[role=alert]').textContent.includes('Choose one file at a time')`))
    await drop(`['a.json']`)
    await until('the company', () => run(`document.querySelector('#company')?.textContent === ${JSON.stringify(companies.oneYear.company)}`))
  }, 30_000)

  it.concurrent('gives out the sample unchanged, and takes the same file back', async () => {
    const page = await site.start(1440, 900)
    const { run, click } = page
    const saved = mkdtempSync(join(folder, 'saved-'))
    await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: saved })
    await click(button('Download sample JSON'))
    await until('the file', () => readdirSync(saved).includes('sample-filings.json'))
    expect(createHash('sha256').update(readFileSync(join(saved, 'sample-filings.json'))).digest('hex')).toBe(createHash('sha256').update(readFileSync('Filings/filings.json')).digest('hex'))
    // Downloading opens nothing.
    expect(await run(title)).toBe('Every company has a story.')
    // Its bytes in a file of their own. The browser may still be finishing with the one it saved.
    await pick(page, onDisk('again.json', readFileSync(join(saved, 'sample-filings.json'), 'utf8')))
    await until('the company', () => run(`document.querySelector('#company')?.textContent === ${JSON.stringify(company)}`))
    expect(await run(`document.querySelector('.board').textContent.includes('Uploaded data')`)).toBe(true)
  }, 30_000)

  it.concurrent('does not open a company from an old link', async () => {
    const page = await site.start(1440, 900)
    await page.run(`(location.hash = '#finding-1', location.reload())`)
    await until('the first page', () => page.run(`document.querySelector('h1')?.id === 'start'`))
    expect(await page.run(`document.querySelector('#company') === null`)).toBe(true)
    expect(page.problems).toEqual([])
  }, 30_000)
})
