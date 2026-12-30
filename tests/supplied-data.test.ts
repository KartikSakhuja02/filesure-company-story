import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyseText } from '../src/pipeline'
import { formatDate, formatInr } from '../src/pipeline/format'
import { reportFor, year } from './helpers'

const text = readFileSync('Filings/filings.json', 'utf8')
const r = reportFor(JSON.parse(text))
const finding = (rule: string) => r.findings.find((f) => f.rule === rule)!

describe('source data', () => {
  it('is the file as supplied', () => {
    expect(createHash('sha256').update(readFileSync('Filings/filings.json')).digest('hex'))
      .toBe('ba2e47f2f4185975d3f34483f1397baf8e0a6db06c57d84d1baddd862dadff1c')
  })
  it('is not changed by the analysis', () => {
    const input = JSON.parse(text)
    reportFor(input)
    expect(input).toEqual(JSON.parse(text))
  })
  it('accounts for every row', () => {
    const count = (s: string) => r.filings.filter((f) => f.status === s).length
    expect(r.filings).toHaveLength(19)
    expect([count('active'), count('duplicate'), count('superseded'), count('conflict'), count('unreadable')]).toEqual([17, 1, 1, 0, 0])
  })
  it('keeps the disclaimer', () => expect(r.sourceNote).toMatch(/made up/))
})

describe('yearly figures', () => {
  it.each([
    ['2016-17', 'S1014', 1_840_000, -310_000],
    ['2017-18', 'S1042', 9_640_000, 410_000],
    ['2018-19', 'S1081', 21_470_000, 1_820_000],
    ['2019-20', 'S1129', 19_830_000, -2_260_000],
    ['2021-22', 'S1171', 41_290_000, 2_980_000],
    ['2022-23', 'S1204', 63_800_000, 5_400_000],
    ['2024-25', 'S1266', 112_460_000, 10_230_000],
  ])('FY %s comes from %s in exact rupees', (fy, id, revenue, profit) => {
    const y = year(r, fy)
    expect(y.state).toBe('reported')
    expect(y.revenue).toMatchObject({ ok: true, value: revenue, sources: [id] })
    expect(y.profit).toMatchObject({ ok: true, value: profit, sources: [id] })
  })
  it('leaves FY 2020-21 empty, not zero', () => {
    expect(year(r, '2020-21')).toMatchObject({ state: 'gap', revenue: { ok: false }, profit: { ok: false } })
  })
  it('keeps FY 2023-24 as filed, flags it, and offers crores only as a hypothesis', () => {
    expect(year(r, '2023-24')).toMatchObject({
      state: 'suspect', revenue: { value: 891_000 }, hypothesis: { unit: 'crores', revenue: 89_100_000, profit: 7_700_000 },
    })
  })
})

describe('growth', () => {
  it('never uses the suspect year or hides a gap', () => {
    expect(r.changes.map((c) => [c.from, c.to, c.years, c.revenuePct.ok && +c.revenuePct.value.toFixed(1)])).toEqual([
      ['2016-17', '2017-18', 1, 423.9], ['2017-18', '2018-19', 1, 122.7], ['2018-19', '2019-20', 1, -7.6],
      ['2019-20', '2021-22', 2, 108.2], ['2021-22', '2022-23', 1, 54.5], ['2022-23', '2024-25', 2, 76.3],
    ])
  })
})

describe('findings', () => {
  it('raises exactly the expected set', () => {
    expect(r.findings.map((f) => f.rule).sort()).toEqual([
      'Annual returns incomplete', 'Date format', 'Duplicate filing', 'Filing dates out of sequence',
      'Gap in financial reporting data', 'Mixed units', 'Revised filing', 'Unit looks wrong',
    ])
  })
  it('does not call FY 2020-21 a year without filings', () => {
    const f = finding('Gap in financial reporting data')
    expect(f.filingIds).toEqual(['S1130', 'S1131', 'S1129'])
    expect(f.detail).toContain('not a year without filings')
  })
  it('describes the loan by filing dates only', () => {
    const f = finding('Filing dates out of sequence')
    expect(f.title).toBe('Repayment filing predates loan registration filing by 204 days')
    for (const said of ['S1190', '30 Jun 2019', 'S1102', '20 Jan 2020']) expect(f.detail).toContain(said)
    expect(f.notEstablished).toContain('Whether both filings concern the same loan')
    // The order of filing IDs says nothing certain about dates, so it is not used as evidence.
    expect(JSON.stringify(f)).not.toMatch(/By ID|sits between|suggests its date/)
    expect(r.loans).toMatchObject([{ state: 'out-of-sequence' }])
    expect(r.filings.find((x) => x.id === 'S1190')!.filed.iso).toBe('2019-06-30')
  })
  it('quotes original values', () => {
    expect(finding('Duplicate filing').originals.map((o) => JSON.parse(o.text).filed)).toEqual(['29/10/2019', '2019-10-29'])
    expect(finding('Unit looks wrong')).toMatchObject({ certainty: 'suspected', severity: 'critical' })
  })
})

describe('people, capital and story', () => {
  it('derives directors, shareholders and the average share price', () => {
    expect(r.directors.map((d) => d.name)).toEqual(['Meera Joshi', 'Farah Khan'])
    expect(r.formerDirectors.map((d) => d.name)).toEqual(['Arvind Rao'])
    expect(r.shareholders.map((s) => s.count)).toEqual([2, 2, 5])
    expect(r.allotments[0]!.perShare).toMatchObject({ value: 300, sources: ['S1077'] })
  })
  it('sorts the timeline by filing date and drops no filing', () => {
    expect(r.timeline.map((e) => e.filing.id)).toEqual([
      'S1001', 'S1014', 'S1015', 'S1042', 'S1043', 'S1077', 'S1190', 'S1081', 'S1102',
      'S1130', 'S1131', 'S1129', 'S1166', 'S1171', 'S1204', 'S1205', 'S1239', 'S1266',
    ])
  })
  it('cites real filings and states no causes', () => {
    const ids = new Set(r.filings.map((f) => f.id))
    for (const p of r.story) {
      expect(p.sources.length).toBeGreaterThan(0)
      expect(p.sources.every((s) => ids.has(s))).toBe(true)
      expect(p.text).not.toMatch(/because of|due to|driven by|led to|covid|as a result/i)
    }
  })
  it('gives the same report every time', () => expect(analyseText(text)).toEqual(analyseText(text)))
})

describe('formatting', () => {
  it('uses Indian units and stable dates', () => {
    expect(formatInr(112_460_000)).toBe('₹11.25 crore')
    expect(formatInr(-2_260_000)).toBe('-₹22.6 lakh')
    expect(formatDate('2019-10-29')).toBe('29 Oct 2019')
  })
})
