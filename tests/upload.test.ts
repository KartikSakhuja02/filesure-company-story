import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { analyse, analyseText } from '../src/pipeline'
import sampleText from '../src/sample'
import { openingConclusion } from '../src/ui/conclusion'
import { exportName, exportReport } from '../src/ui/ExportDialog'
import { FORMS } from '../src/ui/schema'
import { MAX_BYTES, MAX_ROWS, readCompanyFile } from '../src/upload'
import * as companies from './companies'
import { accounts, company, reportFor, rules, year } from './helpers'

const file = (content: unknown) => new File([typeof content === 'string' || content instanceof Uint8Array ? content as BlobPart : JSON.stringify(content)], 'any.json')
const page = (input: unknown) => renderToStaticMarkup(createElement(App, { result: analyse(input) }))
const refusal = async (content: unknown) => {
  const result = await readCompanyFile(file(content))
  if (result.ok) throw new Error('It was accepted')
  // Never the wording of a library or of the browser.
  expect(result.error).not.toMatch(/Zod|undefined|Unexpected|token|position|expected (string|array|object)|Error/)
  return result.error
}

describe('reading a chosen file', () => {
  it('gives the same analysis as the sample gets', async () => {
    expect(await readCompanyFile(file(sampleText))).toEqual(analyseText(sampleText))
  })
  it.each(Object.entries({ growing: companies.growing, losing: companies.losing, oneYear: companies.oneYear, noAccounts: companies.noAccounts, untidy: companies.untidy, empty: companies.empty, long: companies.long, hostile: companies.hostile, large: companies.large(MAX_ROWS) }))('accepts %s and keeps every row', async (_, input) => {
    const result = await readCompanyFile(file(input))
    if (!result.ok) throw new Error(result.error)
    expect(result.report.filings.map((f) => f.raw)).toEqual(JSON.parse(JSON.stringify(input.filings)))
  })
  it.each([
    ['', /empty/], ['  \n ', /empty/], ['{"company": "X",', /not valid JSON.*comma/], ['{}', /no company name and no filings/], ['[]', /holds a list/], ['null', /does not describe/], ['"text"', /does not describe/], ['7', /does not describe/],
    [{ filings: [] }, /company name is missing/], [{ company: '  ', filings: [] }, /company name is missing/], [{ company: 4, filings: [] }, /company name is missing/], [{ company: 'x'.repeat(301), filings: [] }, /longer than 300/],
    [{ company: 'X' }, /no filings/], [{ company: 'X', filings: {} }, /not a list/], [{ company: 'X', filings: null }, /not a list/],
    [new Uint8Array([0xff, 0xfe, 0x7b, 0x00]), /not plain text/], [companies.large(MAX_ROWS + 1), /501 filings. The limit is 500/],
  ])('explains why %j cannot be used', async (content, reason) => { expect(await refusal(content)).toMatch(reason) })
  it('refuses a file by its size without reading it', async () => {
    const arrayBuffer = vi.fn()
    expect(await readCompanyFile({ size: MAX_BYTES + 1, arrayBuffer })).toMatchObject({ ok: false, error: 'The file is just over 1 MB. The limit is 1 MB.' })
    expect(await readCompanyFile({ size: 2_400_000, arrayBuffer })).toMatchObject({ error: 'The file is 2.4 MB. The limit is 1 MB.' })
    expect(arrayBuffer).not.toHaveBeenCalled()
  })
  it('explains a file the browser cannot read', async () => {
    expect(await readCompanyFile({ size: 10, arrayBuffer: () => Promise.reject(new Error('NotReadableError')) })).toMatchObject({ ok: false, error: expect.stringMatching(/could not be read. .*Choose it again/) })
  })
  it('refuses nesting deep enough to break the page', async () => {
    const deep = (n: number) => `{"company":"X","filings":[{"id":"A","form":"Other","more":${'['.repeat(n)}${']'.repeat(n)}}]}`
    expect(await refusal(deep(3000))).toBeTruthy()
    expect((await readCompanyFile(file(deep(3)))).ok).toBe(true)
  })
})

describe('files that are usable but not tidy', () => {
  it('does not need the note, and ignores one that is not text', () => {
    for (const note of [undefined, null, 5, '']) expect(reportFor({ company: 'X', note, filings: [] }).sourceNote ?? null).toBeNull()
  })
  it('refuses a span of years that could only be a typing mistake, and names both filings', () => {
    const result = analyse(company(accounts('A1', '1921-22', 1, 1), accounts('A2', '2021-22', 1, 1)))
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/1921-22 \(A1\).*2021-22 \(A2\)/) })
    expect(reportFor(company(accounts('A1', '1962-63', 1, 1), accounts('A2', '2021-22', 1, 1))).years).toHaveLength(60)
  })
  it('keeps a row with an impossible year without building the years between', () => {
    const r = reportFor(company(accounts('A1', '0001-02', 1, 1, { filed: '2002-10-30' }), accounts('A2', '2021-22', 100, 1)))
    expect(r.years).toHaveLength(1)
    expect(r.filings).toHaveLength(2)
  })
  it('is not misled by words that every object has', () => {
    const r = reportFor(companies.hostile)
    expect(r.filings[3]!.kind).toBe('unknown')
    expect(year(r, '2020-21').revenue.ok).toBe(false)
  })
  it('says a number is too large, and does not call it missing', () => {
    const r = reportFor(company(accounts('A1', '2020-21', 1e15, 5), accounts('A2', '2021-22', '9'.repeat(400), 5)))
    expect(year(r, '2020-21').revenue).toMatchObject({ ok: false, reason: expect.stringMatching(/too large/) })
    expect(year(r, '2021-22').revenue.ok).toBe(false)
  })
})

describe('what is said about other companies', () => {
  const lead = (input: unknown) => openingConclusion(reportFor(input))?.lead
  it.each([
    [companies.growing, /grew 165.0% between FY 2018-19 and FY 2022-23/, /no loss in the five years/],
    [companies.losing, /fell 50.0% between FY 2020-21 and FY 2022-23/, /a loss in all three years/],
    [companies.oneYear, /growth cannot be worked out/, /no loss in the only year/],
    [companies.noAccounts, /no accounts, so revenue, profit and growth cannot be shown/, /Dev Roy/],
    [company(accounts('Z1', '2020-21', 0, -1), accounts('Z2', '2021-22', 0, -1)), /zero for both/, /a loss in both years/],
  ])('fits the record', (input, revenue, also) => {
    expect(lead(input)).toMatch(revenue)
    expect(page(input)).toMatch(also)
  })
  it('finds nothing in a clean record, and does not call the company healthy', () => {
    expect(rules(reportFor(companies.growing))).toEqual([])
    const html = page(companies.growing)
    expect(html).toContain('No serious inconsistencies were found between these filings.')
    expect(html).toContain('This is not a judgement of the company.')
    expect(html).not.toMatch(/data-fact="caveat"|healthy|sound|reliable|verified|audited|authentic/i)
  })
  it('finds the revision, repeat, missing year and doubtful unit', () => {
    expect(rules(reportFor(companies.untidy)).length).toBeGreaterThanOrEqual(3)
    expect(year(reportFor(companies.untidy), '2016-17').revenue).toMatchObject({ ok: true, value: 5000000 })
    expect(year(reportFor(companies.untidy), '2018-19').revenue.ok).toBe(false)
  })
  it('shows an empty record as empty', () => {
    const html = page(companies.empty)
    for (const words of ['No filings to show.', 'There are no accounts in this dataset.', 'There are no filings to check.']) expect(html).toContain(words)
    expect(html).not.toMatch(/NaN|Infinity|undefined|\(filing dates\)/)
  })
  it.each(Object.entries(companies).filter(([, c]) => typeof c === 'object'))('shows nothing of the sample for %s', (_, input) => {
    const sample = reportFor(JSON.parse(sampleText))
    const html = page(input)
    expect(html).not.toContain(sample.company)
    expect(html).not.toContain(sample.sourceNote)
    for (const f of sample.filings) expect(html).not.toContain(f.id)
    expect(html).not.toMatch(/NaN|Infinity|undefined/)
  })
})

describe('files handed back', () => {
  it('names the export after the company, safely', () => {
    expect(exportName('Nilgiri Tea Exports Limited')).toBe('nilgiri-tea-exports-limited-analysis.json')
    expect(exportName('../../etc/<b>A&B</b>: "x"?*|')).toBe('etc-b-a-b-b-x-analysis.json')
    expect(exportName('नीलगिरि चाय')).toBe('नीलगिरि-चाय-analysis.json')
    expect(exportName('***')).toBe('company-analysis.json')
    expect(exportName('x'.repeat(300)).length).toBeLessThan(80)
  })
  it('exports the company shown, with its source rows', () => {
    const out = JSON.stringify(JSON.parse(exportReport(reportFor(companies.growing))))
    for (const f of companies.growing.filings) expect(out).toContain(JSON.stringify(f))
  })
  it('holds the supplied file byte for byte', () => {
    const hash = (b: string | Buffer) => createHash('sha256').update(b).digest('hex')
    expect(hash(sampleText)).toBe(hash(readFileSync('Filings/filings.json')))
    expect(hash(sampleText)).toBe('ba2e47f2f4185975d3f34483f1397baf8e0a6db06c57d84d1baddd862dadff1c')
  })
  it('describes every form in the sample, with its fields', () => {
    const known = new Map(FORMS.flatMap(([forms, fields]) => forms.split(', ').map((f) => [f, new Set(fields.split(', '))] as const)))
    for (const { id: _, form, filed: __, note: ___, ...rest } of JSON.parse(sampleText).filings) for (const [field, value] of Object.entries(rest)) if (value !== null) expect(known.get(form), `${form}: ${field}`).toContain(field)
  })
})
