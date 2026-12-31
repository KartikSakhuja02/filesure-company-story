import { execFileSync } from 'node:child_process'
import { copyFileSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { calculationUse } from '../src/pipeline/derive'
import { exportReport } from '../src/ui/ExportDialog'
import { statusOf } from '../src/ui/common'
import { fragmentId } from '../src/ui/fragment'
import { searchRows } from '../src/ui/Register'
import { accounts, company, reportFor } from './helpers'
import { page } from './page'

const DATA = 'Filings/filings.json'
const r = reportFor(JSON.parse(readFileSync(DATA, 'utf8')))

beforeAll(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })) })
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

it('keeps the dataset bytes through a commit and a clean clone, even with autocrlf on', () => {
  const dir = mkdtempSync(join(tmpdir(), 'filings-'))
  const git = (...args: string[]) => execFileSync('git', ['-c', 'core.autocrlf=true', '-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], { cwd: dir, stdio: 'pipe' })
  try {
    git('init', '-q', 'repo')
    mkdirSync(join(dir, 'repo/Filings'))
    for (const f of ['.gitattributes', DATA]) copyFileSync(f, join(dir, 'repo', f))
    git('-C', 'repo', 'add', '-A')
    git('-C', 'repo', 'commit', '-qm', 'test')
    git('clone', '-q', 'repo', 'clone')
    expect(readFileSync(join(dir, 'clone', DATA)).equals(readFileSync(DATA))).toBe(true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 30_000)

describe('URL fragments', () => {
  it.each(['#%', '#%E0%A4%A', '#finding-%zz', '#%%%', '', '#'])('does not throw on %j', (hash) => {
    expect(() => fragmentId(hash)).not.toThrow()
  })
  it('decodes valid ones', () => expect(fragmentId('#finding-revised-accounts%7C2021-22')).toBe('finding-revised-accounts|2021-22'))
  it('are decoded in one place only', () => {
    expect(globSync('src/**/*.{ts,tsx}').filter((f) => readFileSync(f, 'utf8').includes('decodeURIComponent('))).toHaveLength(1)
  })
})

describe('source attribution', () => {
  const story = (heading: string) => [...r.story.find((p) => p.heading === heading)!.sources].sort()
  it('cites every filing behind the summary, including years with a loss and the year left out', () => {
    expect([...r.summary!.sources].sort()).toEqual(['S1014', 'S1042', 'S1081', 'S1129', 'S1171', 'S1204', 'S1239', 'S1266'])
  })
  it('cites every filing behind each story point', () => {
    expect(story('Revenue')).toEqual(['S1042', 'S1239', 'S1266'])
    expect(story('Profit and loss')).toEqual(['S1014', 'S1129', 'S1266'])
    expect(story('Money raised and borrowed')).toEqual(['S1077', 'S1102', 'S1190'])
  })
  it('cites every year when it says there was no loss', () => {
    const p = reportFor(company(accounts('A1', '2018-19', 100, 5), accounts('A2', '2019-20', 110, 6))).story.find((x) => x.heading === 'Profit and loss')!
    expect(p.sources).toEqual(['A1', 'A2'])
  })
  it('cites both years for every change', () => {
    for (const c of r.changes) expect(c.revenuePct.sources).toEqual([c.from, c.to].map((fy) => r.years.find((y) => y.fy === fy)!.filing!.id))
  })
  it('cites every filing a point to check names', () => {
    for (const f of r.findings) for (const id of f.detail.match(/S\d{4}/g) ?? []) expect(f.filingIds).toContain(id)
  })
  it('does not flag bystanders on the timeline', () => {
    const flagged = r.timeline.filter((e) => e.findingKeys.some((k) => k.startsWith('loan-order-'))).map((e) => e.filing.id)
    expect(flagged).toEqual(['S1190', 'S1102'])
  })
  it('gives each growth comparison in the summary the filings of both its years', () => {
    const whole = page(JSON.parse(readFileSync(DATA, 'utf8'))), opening = whole.split('id="overview"')[1]!.split('</section>')[0]!
    const sources = (html: string) => html.match(/data-filings="([^"]+)"/)![1]!.split(' ')
    // The long comparison is in the full account.
    expect(sources(whole.split('id="story"')[1]!)).toEqual(expect.arrayContaining(['S1042', 'S1266', 'S1129', 'S1239']))
    // The shorter comparison is never called yearly, because a year between is set aside.
    expect(sources(opening).sort()).toEqual(['S1204', 'S1266'])
    expect(text(opening)).toMatch(/Compared with\s+FY 2022-23\s*, revenue rose 76\.3%/)
    expect(opening).not.toMatch(/year.on.year/i)
  })
  it('names every director, past and present, in People and capital with the filings behind each', () => {
    const html = page(JSON.parse(readFileSync(DATA, 'utf8')))
    const people = html.slice(html.indexOf('id="people"'), html.indexOf('id="register"'))
    const row = (name: string) => people.split('<li').find((x) => x.includes(name))!
    for (const [name, ...ids] of [['Meera Joshi', 'S1001'], ['Farah Khan', 'S1131'], ['Arvind Rao', 'S1001', 'S1130']] as const) {
      expect([...row(name).matchAll(/Open filing (\w+)/g)].map((m) => m[1]), name).toEqual(ids)
    }
    expect(row('Arvind Rao')).toContain('Departure filed 2 Dec 2020')
  })
})

describe('financial-year search', () => {
  const ids = (q: string) => searchRows(r, q).map((f) => f.id)
  it.each(['2021-22', 'FY 2021-22', 'fy 2021-22', 'Fy2021-22', '  FY   2021 - 22 ', 'FY 2021–22', '2021/22', '2021-2022', 'FY21-22', 'F.Y. 2021-22', 'financial year 2021-22'])('%j finds the year', (q) => {
    expect(ids(q)).toEqual(['S1166', 'S1171'])
  })
  it('combines with other words', () => expect(ids('FY 2021-22 superseded')).toEqual(['S1166']))
  it('leaves dates and other text alone', () => {
    expect(ids('2019-10-29')).toEqual(['S1081', 'S1081'])
    expect(ids('29/10/2019')).toEqual(['S1081'])
    expect(ids('S1239')).toEqual(['S1239'])
    expect(ids('FY 2020-21')).toEqual([])
    expect(ids('FY 2021-23')).toEqual([])
  })
})

describe('reconciliation and calculation use', () => {
  const row = { filed: '2020-04-03' }
  const t = reportFor(company(
    accounts('OK', '2018-19', 100, 5), accounts('UNIT', '2019-20', 5, 1, { unit: 'millions' }), accounts('PART', '2020-21', 90, 'n/a'),
    { id: 'LOAN', form: 'Loan repaid', ...row }, { id: 'FORM', form: 'Auditor changed', ...row }, { id: 'NAME', form: 'Director left', ...row },
  ))
  it('are decided separately', () => {
    expect(t.filings.every((f) => f.status === 'active')).toBe(true)
    expect(t.filings.map((f) => calculationUse(f, t.years))).toEqual(['used', 'unusable', 'partly-used', 'unusable', 'shown-only', 'shown-only'])
  })
  it('never label an unusable row "Used"', () => expect(t.filings.filter((f) => statusOf(t, f).text === 'Used').map((f) => f.id)).toEqual(['OK']))
  it('are both exported, and leave the supplied rows as they were', () => {
    const rows = JSON.parse(exportReport(r)).source_rows
    expect(rows[17]).toMatchObject({ reconciliation: 'active', calculation_use: 'withheld' })
    expect(rows.filter((x: { calculation_use: string }) => x.calculation_use === 'used')).toHaveLength(16)
  })
})

describe('missing and zero values', () => {
  it('describes missing years in the chart labels', () => {
    expect(page(JSON.parse(readFileSync(DATA, 'utf8'))).match(/FY 2020-21 has no value: No accounts are labelled FY 2020-21\./g)).toHaveLength(3)
  })
  it('says an empty dataset is empty, without zeros or broken phrases', () => {
    const out = text(page(company()))
    expect(out).toContain('This file has no filings, so there is no story to play.')
    expect(out).toContain('There are no filings in this dataset.')
    expect(out).toContain('This file has no accounts, so there is no revenue or profit to show.')
    expect(out).not.toContain('Not available')
    // Directors, shareholders, capital and loans each say so in People and capital.
    expect(out.slice(out.lastIndexOf('People and capital')).match(/Nothing filed\./g)).toHaveLength(4)
    expect(out).not.toMatch(/date unreadable|“”|No serious inconsistencies/)
  })
  it('does not call zero a profit', () => {
    const out = text(page(company(accounts('A1', '2018-19', 0, 0))))
    expect(out).toContain('shows neither a profit nor a loss (₹0)')
    expect(out).not.toContain('profit of ₹0')
    expect(out).toContain('Filed 30 Oct 2019 ')
  })
})
