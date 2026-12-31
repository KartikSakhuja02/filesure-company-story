import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { analyse, analyseText } from '../../src/pipeline'
import { exportReport } from '../../src/ui/ExportDialog'
import * as companies from '../companies'
import { reportFor } from '../helpers'
import { browserPath, pause, until } from './browser'
import { checkReferences, openAll, openMenu, useSite } from './site'

const sampleText = readFileSync('Filings/filings.json', 'utf8')
const sample = analyseText(sampleText)
if (!sample.ok) throw new Error(sample.error)
const sampleIds = [...new Set(sample.report.filings.map((f) => f.id))]

const folder = mkdtempSync(join(tmpdir(), 'filing-upload-'))
afterAll(() => rmSync(folder, { recursive: true, force: true }))
/** A real file on disk, for the browser's own file input. */
const onDisk = (name: string, content: unknown) => {
  const path = join(folder, name)
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content))
  return path
}

type Page = Awaited<ReturnType<ReturnType<typeof useSite>['open']>>
const dialog = `document.querySelector('dialog:modal')`
const opener = `document.querySelector('header button[aria-label="Change file"]')`
const button = (words: string) => `[...document.querySelectorAll('button')].filter((b) => b.checkVisibility()).find((b) => b.textContent.trim() === '${words}')`
const name = `document.querySelector('h1').textContent`

async function choose(page: Page, ...files: string[]) {
  if (!await page.run(`!!${dialog}`)) { await page.click(opener); await until('the dialog', () => page.run(`!!${dialog}`)) }
  const { root } = await page.send('DOM.getDocument')
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'dialog[open] input[type=file]' })
  await page.send('DOM.setFileInputFiles', { nodeId, files })
}
/** The sample is one click away in the same dialog that takes another file. */
async function restore(page: Page) {
  await page.click(opener)
  await until('the dialog', () => page.run(`!!${dialog}`))
  await page.click(button('Open sample company'))
}
async function upload(page: Page, file: string, input: { company: string }) {
  await choose(page, file)
  await until(input.company, () => page.run(`${name} === ${JSON.stringify(input.company)} && !${dialog}`))
}
const years = `document.querySelector('#yearly-figures input[type=radio]')`
const rows = `[...document.querySelectorAll('#register tbody tr[data-claim-area]')].map((r) => r.cells[0].textContent.trim())`

describe.skipIf(!browserPath)('uploading a company', () => {
  const site = useSite()

  it.concurrent.each([[1440, 900], [768, 1024], [390, 844], [360, 740]] as const)('replaces every section, then brings the sample back, at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { run } = page
    expect(await run(name)).toBe(sample.report.company)
    expect(await run(`document.querySelector('.board').textContent`)).toContain('Sample data')
    const header = await run(`document.querySelector('header').offsetHeight`)
    const first = await run('document.title')

    // Every part of the page is put into a state that belongs to the old company.
    await run(`location.hash = '#timeline'`)
    await run(`document.querySelector('#figures a[href="#yearly-figures"]').click()`)
    await until('the picker', () => run(`!!${years}`))
    await run(`document.querySelectorAll('#yearly-figures input[type=radio]')[3].click(); document.querySelector('#tab-profit').click()`)
    await until('the year', () => run(`document.querySelector('[data-chosen]').textContent.includes(${JSON.stringify(sample.report.years[2]!.fy)})`))
    await run(`(() => { const s = document.querySelector('#search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(s, '${sampleIds[0]}'); s.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await until('the search', () => run(`${rows}.length === 1`))
    await run(openAll)
    await run(`document.querySelector('#register tbody button').click()`)
    await until('the evidence', () => run(`document.querySelector('dialog.evidence').open`))

    await upload(page, onDisk(`nilgiri-${width}.json`, companies.growing), companies.growing)
    // No part of the old report is still open, and no year or tab of it is still chosen.
    expect(await run(`[!!document.querySelector('[data-chosen]'), document.querySelector('#report').checkVisibility(), document.querySelector('#tab-revenue').getAttribute('aria-selected'), document.querySelector('#report-menu').checkVisibility()]`)).toEqual([false, false, 'true', false])
    // Read with the text that is put away too, so nothing old can hide there.
    const text = await run<string>(`document.body.innerText + document.body.textContent + [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join(' ')`)
    for (const old of [...sampleIds, sample.report.company, sample.report.sourceNote!, 'Sample data']) expect(text).not.toContain(old)
    expect(await run(`document.querySelector('[data-origin]').innerText`)).toContain('Uploaded data')
    expect(await run('document.title')).toMatch(/^Nilgiri Tea Exports/)
    expect(await run(rows)).toEqual(companies.growing.filings.map((f) => f.id))
    expect(await run(`[location.hash, scrollY, document.querySelector('#search').value, document.querySelector('dialog.evidence')?.open ?? false, document.activeElement.id]`)).toEqual(['', 0, '', false, 'company'])
    expect(await run(`document.querySelector('p.sr-only[role=status]').textContent`)).toBe('Now showing Nilgiri Tea Exports Limited, 13 source rows.')
    // The header keeps its height, and nothing in it collides or leaves the screen.
    expect(await run(`document.querySelector('header').offsetHeight`)).toBe(header)
    expect(await run(`(() => { const b = [...document.querySelectorAll('header button, header input')].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()).sort((p, q) => p.left - q.left); return b.every((r, i) => r.right <= innerWidth && r.height >= 32 && (!i || r.left >= b[i - 1].right || r.top >= b[i - 1].bottom)) && document.documentElement.scrollWidth <= innerWidth })()`)).toBe(true)
    // The file is named in the menu.
    await openMenu(page)
    expect(await run(`document.querySelector('#report-menu [role=note]').innerText`)).toContain(`Uploaded data: nilgiri-${width}.json`)
    await page.press('Escape')
    // Evidence, years and search work on the new record.
    const { references, problems } = await run(checkReferences('#story'))
    expect(problems).toEqual([])
    expect(references).toBeGreaterThan(0)
    expect(await run(`[...document.querySelectorAll('#yearly-figures input[type=radio]')].map((r) => r.value + r.closest('label').textContent).join(' ')`)).toMatch(/2018-19[^]*2022-23/)
    expect(await run(`document.querySelector('#yearly-figures input[type=radio]').checked`)).toBe(true)

    await restore(page)
    await until('the sample', () => run(`${name} === ${JSON.stringify(sample.report.company)}`))
    expect(await run('document.title')).toBe(first)
    expect(await run(`document.body.innerText + document.querySelector('main').textContent + document.querySelector('header').textContent`)).not.toMatch(/NT-\d|Nilgiri|Uploaded data/)
    expect(await run(`${rows}.length`)).toBe(sample.report.filings.length)
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent('keeps the company on the page when a file cannot be used', async () => {
    const page = await site.open(390, 844)
    const { run } = page
    await upload(page, onDisk('first.json', companies.losing), companies.losing)
    const before = await run(`document.querySelector('main').textContent`)
    const bad = { 'cut-short.json': '{"company": "X", "filings": [', 'nothing.json': '', 'object.json': '{}', 'list.json': '[]', 'no-list.json': '{"company":"X","filings":{}}', 'huge.json': ' '.repeat(1_000_001) }
    for (const [file, content] of Object.entries(bad)) {
      await choose(page, onDisk(file, content))
      const said = await until(file, () => run<string>(`(() => { const t = document.querySelector('dialog[open] [role=alert]').innerText; return t.includes('${file}') && t })()`))
      expect(said).toContain('The company on the page has not changed.')
      expect(await run(`document.querySelector('main').textContent`)).toBe(before)
    }
    // The same file again counts as a choice, and a good one clears the error.
    await upload(page, onDisk('huge.json', companies.oneYear), companies.oneYear)
    await page.click(opener)
    await until('the dialog', () => run(`!!${dialog}`))
    expect(await run(`document.querySelector('dialog[open] [role=alert]').textContent`)).toBe('')
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent('takes one company after another, whatever the record holds', async () => {
    const page = await site.open(1440, 900)
    const { run } = page
    for (const key of ['noAccounts', 'untidy', 'empty', 'long', 'hostile', 'losing'] as const) {
      const input = companies[key]
      await upload(page, onDisk(`${key}.json`, input), input)
      expect(await run(rows), key).toEqual(reportFor(input).filings.map((f) => f.id))
      expect(await run(`document.documentElement.scrollWidth <= innerWidth`), key).toBe(true)
      // Filed text is only ever text.
      expect(await run(`window.hacked === undefined && !document.querySelector('main script, main iframe, main img, main b')`), key).toBe(true)
    }
    await upload(page, onDisk('large.json', companies.large(500)), companies.large(1))
    // The long table is laid out late, but it is all there, and the link to it still works.
    await openMenu(page)
    await page.click(`document.querySelector('header a[href="#register"]')`)
    await until('the table', () => run(`document.querySelector('#register h2').getBoundingClientRect().top < innerHeight && ${rows}.length === 500`))
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent.each([[1440, 900], [390, 844]] as const)('gives revenue and profit their own years and filings at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { run } = page
    // The heading names one period. A figure from another year names its own beside it.
    const cases = [
      [companies.profitOnly, /^Revenue\s+Not available\s+No usable revenue was filed/, /^Profit\s+₹15 lakh/, { P2023: ['a profit of ₹15 lakh for FY 2023-24'] }],
      [companies.lossAfterRevenue, /^Revenue, FY 2022-23\s+₹1\.5 crore/, /^Loss\s+-₹7 lakh/, { Q2023: ['a loss of ₹7 lakh for FY 2023-24'], Q2022: ['revenue of ₹1.5 crore', 'for FY 2022-23'] }],
      [companies.revenueAfterProfit, /^Revenue\s+₹1\.8 crore/, /^Profit, FY 2022-23\s+₹5 lakh/, { R2023: ['revenue of ₹1.8 crore for FY 2023-24'], R2022: ['a profit of ₹5 lakh for FY 2022-23'] }],
      [companies.revenueOnly, /^Revenue\s+₹90 lakh/, /^Profit\s+Not available\s+No usable profit was filed/, { T2023: ['revenue of ₹90 lakh for FY 2023-24'] }],
    ] as const
    for (const [input, revenue, profit, filings] of cases) {
      const ids = Object.keys(filings)
      await upload(page, onDisk(`${ids[0]}-${width}.json`, input), input)
      expect(await run(`document.querySelector('[data-origin]').innerText`)).toContain('FY 2023-24')
      expect(await run(`document.querySelector('[data-fact="revenue"]').innerText`)).toMatch(revenue)
      expect(await run(`document.querySelector('[data-fact="profit"]').innerText`)).toMatch(profit)
      if (input === companies.revenueAfterProfit) expect(await run(`document.querySelector('main').textContent`)).toContain('the only year with a usable profit figure')
      expect(await run(`document.body.innerText`)).not.toMatch(/undefined|NaN|Infinity/)
      expect(await run(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true)
      // The sources are the filings that gave the figures and no others, each with what it gave. A figure that is not there has none.
      await page.click(`document.querySelector('[data-cover] [data-filings]')`)
      const entry = (i: number) => `document.querySelectorAll('dialog.evidence [data-scroll] > ol > li')[${i}]`
      await until('the evidence', () => run(`document.querySelector('dialog.evidence').open && !!${entry(0)}`))
      expect(await run(`[...document.querySelectorAll('dialog.evidence [data-scroll] > ol > li')].map((e) => e.querySelector('.font-mono').textContent)`)).toEqual(ids)
      for (const [i, amounts] of Object.values(filings).entries()) {
        if (!await run(`${entry(i)}.hasAttribute('data-active')`)) await run(`${entry(i)}.querySelector('h3 button').click()`)
        await until(ids[i]!, () => run(`${entry(i)}.hasAttribute('data-active')`))
        const said = (await run<string>(`${entry(i)}.textContent`)).replace(/\s/g, ' ')
        for (const amount of amounts) expect(said).toContain(amount)
      }
      expect(await run(`document.querySelector('dialog.evidence').innerText`)).not.toMatch(/undefined|NaN/)
      await page.press('Escape')
      await until('it to close', () => run(`!document.querySelector('dialog.evidence').open`))
      const { problems } = await run(checkReferences('.board'))
      expect(problems).toEqual([])
    }
    expect(page.problems).toEqual([])
  }, 60_000)

  it.concurrent('keeps the later of two quick choices', async () => {
    const page = await site.open(1440, 900)
    await page.run(`(() => { const read = File.prototype.arrayBuffer; File.prototype.arrayBuffer = async function () { const b = await read.call(this); await new Promise((r) => setTimeout(r, this.name === 'slow.json' ? 900 : 0)); return b } })()`)
    await choose(page, onDisk('slow.json', companies.growing))
    await choose(page, onDisk('quick.json', companies.losing))
    await until('the later file', () => page.run(`${name} === ${JSON.stringify(companies.losing.company)}`))
    await pause(1200)
    expect(await page.run(name)).toBe(companies.losing.company)
    // Closing the dialog drops a file that is still being read.
    await choose(page, onDisk('slow.json', companies.growing))
    await page.press('Escape')
    await pause(1200)
    expect(await page.run(name)).toBe(companies.losing.company)
  }, 30_000)

  it.concurrent('sends nothing, stores nothing, and forgets the file on refresh', async () => {
    const page = await site.open(1440, 900)
    const { run } = page
    // The app's own fonts are fetched when first shown. With all of them here, anything fetched later is about the file.
    await run('Promise.all([...document.fonts].map((f) => f.load())).then(() => true)')
    await run(`performance.clearResourceTimings(); window.sent = []; for (const [o, k] of [[window, 'fetch'], [XMLHttpRequest.prototype, 'send'], [navigator, 'sendBeacon'], [WebSocket.prototype, 'send']]) { const f = o[k]; o[k] = function (...a) { sent.push(k); return f.apply(this, a) } }`)
    await upload(page, onDisk('private.json', companies.growing), companies.growing)
    await pause(300)
    expect(await run(`[...sent, ...performance.getEntriesByType('resource').map((r) => r.name)]`)).toEqual([])
    expect(await run(`Promise.all([indexedDB.databases(), caches.keys()]).then(([d, c]) => [localStorage.length, sessionStorage.length, d.length, c.length, document.cookie, location.pathname + location.search + location.hash, JSON.stringify(history.state)])`)).toEqual([0, 0, 0, 0, '', '/', 'null'])
    // Arriving again starts from nothing: neither the file nor the sample.
    await run(`location.reload()`)
    await until('the first page', () => run(`document.querySelector('h1')?.id === 'start'`))
    expect(await run(`document.body.innerText`)).not.toMatch(/Nilgiri|NT-/)
  }, 30_000)

  it.concurrent('hands back the sample unchanged, and exports the company shown', async () => {
    const page = await site.open(1440, 900)
    const { run } = page
    const saved = mkdtempSync(join(folder, 'saved-'))
    await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: saved })
    const got = async (file: string) => { await until(file, () => readdirSync(saved).includes(file)); return readFileSync(join(saved, file)) }

    await upload(page, onDisk('growing.json', companies.growing), companies.growing)
    await page.click(opener)
    await until('the dialog', () => run(`!!${dialog}`))
    await page.click(button('Download sample JSON'))
    expect(createHash('sha256').update(await got('sample-filings.json')).digest('hex')).toBe('ba2e47f2f4185975d3f34483f1397baf8e0a6db06c57d84d1baddd862dadff1c')
    await page.press('Escape')
    await until('closing', () => run(`!${dialog}`))

    const save = async () => {
      await openMenu(page)
      await page.click(`document.querySelector('header button[aria-label="Export JSON"]')`)
      await until('the export', () => run(`!!${dialog}`))
      await run(`[...${dialog}.querySelectorAll('button')].find((b) => /download/i.test(b.textContent)).click()`)
    }
    const report = (input: unknown) => { const r = analyse(input); return r.ok ? exportReport(r.report) : '' }
    await save()
    expect(String(await got('nilgiri-tea-exports-limited-analysis.json'))).toBe(report(companies.growing))
    await page.press('Escape')
    await until('closing', () => run(`!${dialog}`))
    await restore(page)
    await until('the sample', () => run(`${name} === ${JSON.stringify(sample.report.company)}`))
    await save()
    expect(String(await got('tarangini-packaging-private-limited-analysis.json'))).toBe(exportReport(sample.report))
  }, 30_000)

  it.concurrent.each([[1440, 900], [360, 640]] as const)('can be used from the keyboard at %i by %i', async (width, height) => {
    const page = await site.open(width, height)
    const { run } = page
    await run(`${opener}.focus()`)
    await page.press('Enter')
    await until('the dialog', () => run(`!!${dialog}`))
    expect(await run(`${dialog}.contains(document.activeElement)`)).toBe(true)
    const stops = new Set<string>()
    for (let i = 0; i < 8; i++) { await page.press('Tab'); stops.add(await run(`document.activeElement.tagName`)) }
    expect([...stops]).toEqual(expect.arrayContaining(['INPUT', 'SUMMARY', 'BUTTON']))
    // The input is hidden from sight, so its label shows the focus. Everything fits the screen.
    await run(`${dialog}.querySelector('input').focus()`)
    expect(await run(`getComputedStyle(${dialog}.querySelector('label')).outlineStyle`)).toBe('solid')
    await run(`${dialog}.querySelector('details').open = true`)
    expect(await run(`(() => { const r = ${dialog}.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && [...${dialog}.querySelectorAll('*')].every((e) => e.closest('.sr-only') || e.getBoundingClientRect().right <= r.right + 1) })()`)).toBe(true)
    await page.press('Escape')
    await until('closing', () => run(`!${dialog} && document.activeElement === ${opener}`))
    expect(await run(name)).toBe(sample.report.company)
  }, 30_000)

  it.concurrent('takes a dropped file, and explains two', async () => {
    const page = await site.open(1440, 900)
    const { run } = page
    await page.click(opener)
    await until('the dialog', () => run(`!!${dialog}`))
    const drop = (files: string) => run(`(() => { const d = new DataTransfer(); for (const f of ${files}) d.items.add(new File([${JSON.stringify(JSON.stringify(companies.oneYear))}], f)); return ${dialog}.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })) })()`)
    // False means the browser will not open the file in place of the page.
    expect(await drop(`['a.json', 'b.json']`)).toBe(false)
    await until('the reason', () => run(`document.querySelector('dialog[open] [role=alert]').textContent.includes('Choose one file at a time')`))
    await drop(`['a.json']`)
    await until('the company', () => run(`${name} === ${JSON.stringify(companies.oneYear.company)}`))
  }, 30_000)
})
