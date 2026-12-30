import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { amountParts, mainCaveat } from '../src/ui/caveat'
import { countText, filingRecord, markText } from '../src/ui/filings'
import { hangLines, type Hang } from '../src/ui/hang'
import { legalName, longestLine } from '../src/ui/names'
import { accounts, company, reportFor } from './helpers'

const source = JSON.parse(readFileSync('Filings/filings.json', 'utf8'))
const r = reportFor(source)
const record = filingRecord(r)
const mark = (id: string) => record.marks.find((m) => m.id === id)!

describe('the filing record', () => {
  it('counts rows, filings and dates from the report', () => {
    const iso = (d: string) => d.split(/\D/).map((x) => x.padStart(2, '0')).sort((a, b) => b.length - a.length)
    expect(record.counts).toEqual({ rows: source.filings.length, filings: new Set(source.filings.map((f: any) => f.id)).size, dates: 17, undated: 0, unreadable: 0 })
    expect(iso('29/10/2019')[0]).toBe('2019')
    expect(countText(record.counts)).toBe('19 source rows, 18 filings, 17 filing dates')
  })
  it('has one mark for each filing, in order of filing date', () => {
    expect(record.marks.map((m) => m.id).sort()).toEqual([...new Set<string>(source.filings.map((f: any) => f.id))].sort())
    expect(record.marks.map((m) => m.iso)).toEqual(record.marks.map((m) => m.iso).sort())
    expect(record.years.flatMap((y) => y.marks)).toEqual(record.marks)
    for (const y of record.years) for (const m of y.marks) expect(m.iso!.slice(0, 4)).toBe(y.year)
  })
  it('draws as many strokes as there are rows, and as many points as there are dates', () => {
    expect(record.marks.reduce((n, m) => n + m.rows.length, 0)).toBe(record.counts.rows)
    expect(record.marks.filter((m) => m.iso && !m.joined).length).toBe(record.counts.dates)
  })
  it('sets apart only the filings that need it', () => {
    expect(Object.fromEntries(record.marks.filter((m) => m.word).map((m) => [m.id, `${m.look}, ${m.word}`]))).toEqual({ S1081: 'plain, 2 rows', S1166: 'replaced, replaced', S1171: 'plain, revised', S1239: 'doubt, unit?' })
    expect([mark('S1130').sameDay, mark('S1131').sameDay]).toEqual([['S1131'], ['S1130']])
    expect(record.marks.filter((m) => m.accounts)).toHaveLength(9)
  })
  it('links the two loan filings, in the approved words', () => {
    expect(record.links.map((l) => [record.marks[l.from]!.id, record.marks[l.to]!.id, l.finding.title])).toEqual([['S1190', 'S1102', 'Repayment filing predates loan registration filing by 204 days']])
  })
  it('says in words everything a mark says by its shape', () => {
    expect(markText(r, mark('S1081'))).toBe('Accounts for FY 2018-19. Filed 29 Oct 2019. Supplied in 2 rows, counted once.')
    expect(markText(r, mark('S1131'))).toContain('Same day as S1130.')
    expect(markText(r, mark('S1166'))).toContain('Replaced by S1171.')
    expect(markText(r, mark('S1239'))).toContain('Unit requires verification.')
  })
  it('copes with undated, unreadable, conflicting and repeated rows', () => {
    const a = accounts('A1', '2018-19', 100, 5)
    const odd = filingRecord(reportFor(company(a, a, a, { ...accounts('A2', '2019-20', 110, 6), filed: 'soon' }, { form: 'Accounts' }, accounts('A3', '2020-21', 120, 6), { ...accounts('A3', '2020-21', 130, 6), filed: '2022-01-01' })))
    expect(odd.counts).toEqual({ rows: 7, filings: 3, dates: 3, undated: 1, unreadable: 1 })
    expect(countText(odd.counts)).toBe('7 source rows, 3 filings, 3 filing dates, 1 undated, 1 unreadable')
    expect(odd.marks.map((m) => [m.id, m.word, m.rows.length])).toEqual([['A1', '3 rows', 3], ['A3', 'conflict', 2], ['A2', 'check', 1], ['row 5', 'check', 1]])
    expect(odd.years.at(-1)!.year).toBe('Undated')
    expect(filingRecord(reportFor(company())).marks).toEqual([])
  })
})

describe('the caveat in the opening', () => {
  it('shows the doubtful value as filed, without rejecting the filing', () => {
    const c = mainCaveat(r)!
    expect(c).toMatchObject({ id: 'S1239', heading: 'Unit requires verification', value: '₹8.91 lakh', label: 'Revenue as filed, FY 2023-24' })
    expect(c.text).toBe('Its declared unit, lakhs, is suspected to be wrong. The value is excluded from trusted growth calculations.')
    expect(JSON.stringify(c.text)).not.toMatch(/reject|invalid|incorrect/i)
  })
  it('falls back to the most serious point, and to nothing', () => {
    const gap = mainCaveat(reportFor(company(accounts('A1', '2018-19', 100, 5), accounts('A2', '2020-21', 110, 6))))!
    expect(gap).toMatchObject({ id: null, value: null })
    expect(gap.text).toContain('No accounts are labelled FY 2019-20')
    expect(mainCaveat(reportFor(company(accounts('A1', '2018-19', 100, 5), accounts('A2', '2019-20', 110, 6))))).toBeNull()
  })
  it('splits an amount from its scale without losing a character that matters', () => {
    expect(amountParts('-₹22.6 lakh')).toEqual({ number: '-₹22.6', scale: 'lakh' })
    expect(amountParts('₹45,000')).toEqual({ number: '₹45,000', scale: null })
  })
})

describe('lines from marks to facts', () => {
  const at = (x: number, left: number, right: number, top = 200): Hang => ({ x, y: 100, block: { left, right, top } })
  it('drops straight when the fact is below, and turns once when it is not', () => {
    expect(hangLines(at(900, 400, 600), at(1000, 700, 1100, 250))).toEqual({ doubt: { d: 'M900 100V200H600', length: 400 }, latest: { d: 'M1000 100V250', length: 150 } })
    expect(hangLines(at(10, 400, 600), null).doubt!.d).toBe('M10 100V200H400')
    expect(hangLines(null, null)).toEqual({ doubt: null, latest: null })
  })
  it('never lets the two cross, wherever the filings fall', () => {
    const segments = (d: string) => { const p: [number, number][] = []; for (const [, c, a, b] of d.matchAll(/([MVH])([\d.]+)(?: ([\d.]+))?/g)) { const [x, y] = p.at(-1) ?? [0, 0]; p.push(c === 'M' ? [+a!, +b!] : c === 'V' ? [x, +a!] : [+a!, y]) } return p.slice(1).map((q, i) => [p[i]!, q] as const) }
    for (let a = 0; a <= 1300; a += 65) for (let b = 0; b <= 1300; b += 65) {
      if (a === b) continue
      const { doubt, latest } = hangLines(at(a, 500, 800), at(b, 860, 1300, 260))
      expect(latest).not.toBeNull()
      if (!doubt) { expect(a).toBeGreaterThan(b); continue }
      for (const [p, q] of segments(doubt.d)) for (const [s, t] of segments(latest!.d)) {
        const meet = Math.max(Math.min(p[0], q[0]), Math.min(s[0], t[0])) <= Math.min(Math.max(p[0], q[0]), Math.max(s[0], t[0])) && Math.max(Math.min(p[1], q[1]), Math.min(s[1], t[1])) <= Math.min(Math.max(p[1], q[1]), Math.max(s[1], t[1]))
        expect(meet, `${a} ${b}`).toBe(false)
      }
    }
  })
})

describe('company names', () => {
  it('keeps the legal form together and the name complete', () => {
    for (const name of [r.company, 'Asha LLP', 'Limited', 'Rao & Sons (India) Pvt. Ltd.', 'Ganga']) {
      const { main, form } = legalName(name)
      expect([main, form].filter(Boolean).join(' ')).toBe(name)
    }
    expect(legalName(r.company).form).toBe('Private Limited')
  })
  it('never needs more width on more lines', () => {
    for (const name of [r.company, 'Ganga', 'Shri Venkateswara Integrated Packaging and Logistics Solutions (India) Private Limited']) {
      const [one, two, three] = [1, 2, 3].map((n) => longestLine(name, n)) as [number, number, number]
      expect(one).toBeGreaterThanOrEqual(two)
      expect(two).toBeGreaterThanOrEqual(three)
    }
  })
})
