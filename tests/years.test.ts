import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import App from '../src/App'
import { analyse } from '../src/pipeline'
import { formatInr } from '../src/pipeline/format'
import { clearSpot, moneyScale, roomFor, shownTicks } from '../src/ui/ticks'
import { countRelated, fySpan, relationTo, revenueChange, whereFiled } from '../src/ui/years'
import { accounts, company, reportFor } from './helpers'

const input = JSON.parse(readFileSync('Filings/filings.json', 'utf8'))
const r = reportFor(input)
const related = (fy: string, relation: string) => r.filings.filter((f) => relationTo(f, fy) === relation).map((f) => f.id)

describe('which filings belong to a financial year', () => {
  it('goes by the label on the filing, not by when it was filed', () => {
    expect(related('2019-20', 'for')).toEqual(['S1129'])
    expect(r.filings.find((f) => f.id === 'S1129')!.filed.iso).toBe('2021-01-12')
  })
  it('keeps unlabelled filings apart, matched from 1 April to 31 March', () => {
    expect(related('2019-20', 'during')).toEqual(['S1102', 'S1190'])
    expect(related('2020-21', 'during')).toEqual(['S1130', 'S1131'])
    expect(fySpan('2019-20')).toBe('1 Apr 2019 to 31 Mar 2020')
  })
  it('never ties a filing labelled for one year to another', () => {
    // Filed inside FY 2020-21, but it is the accounts for the year before.
    expect(relationTo(r.filings.find((f) => f.id === 'S1129')!, '2020-21')).toBeNull()
    for (const f of r.filings) expect(r.years.filter((y) => relationTo(f, y.fy)).length).toBeLessThanOrEqual(1)
  })
  it('marks nothing when no year is chosen', () => expect(r.filings.some((f) => relationTo(f, null))).toBe(false))
  it('says which calendar year to look under', () => {
    expect(whereFiled(r, '2019-20')).toBe('Its filing is in the timeline under 2021, by filing date.')
    expect(whereFiled(r, '2021-22')).toBe('Its 2 filings are in the timeline under 2022, by filing date.')
    expect(whereFiled(r, '2020-21')).toBe('2 filings with no year label were filed during it. See the timeline.')
    expect(countRelated(r.filings, '2020-21')).toBe('0 filings for this year, 2 more filed during it')
  })
})

describe('counting a filing supplied in two rows', () => {
  it('is one filing in the timeline and in the register, which also says how many rows', () => {
    expect(countRelated(r.timeline.map((e) => e.filing), '2018-19')).toBe('1 filing for this year, 1 more filed during it')
    expect(countRelated(r.filings, '2018-19')).toBe('1 filing for this year in 2 rows, 1 more filed during it')
    expect(r.filings.filter((f) => relationTo(f, '2018-19') === 'for').map((f) => f.row)).toEqual([7, 8])
  })
  it('keeps a revision and its original as two filings', () => expect(countRelated(r.filings, '2021-22')).toBe('2 filings for this year'))
})

describe('labels on the charts', () => {
  it('names every year when there is room, and otherwise the latest, the chosen one and an even few', () => {
    expect(shownTicks(9, 32, 29).size).toBe(9)
    expect([...shownTicks(20, 14.4, 29)].sort((a, b) => a - b)).toEqual([1, 4, 7, 10, 13, 16, 19])
    const chosen = [...shownTicks(20, 14.4, 29, 18)].sort((a, b) => a - b)
    expect(chosen).toContain(18)
    chosen.slice(1).forEach((n, i) => expect(n - chosen[i]!).toBeGreaterThanOrEqual(3))
  })
  it('keeps the most important value when two would collide', () => {
    expect([...roomFor([{ at: 5, y: 10 }, { at: 6, y: 12 }, { at: 7, y: 100 }], 32, 54)]).toEqual([5, 7])
  })
})

describe('revenue change', () => {
  const change = (fy: string) => { const c = revenueChange(r, fy); return `${c.text}. ${c.note}` }
  it('always names the years compared', () => {
    expect(change('2018-19')).toBe('+122.7%. over 1 year, from FY 2017-18')
    expect(change('2021-22')).toBe('+108.2%. over 2 years, from FY 2019-20')
    expect(change('2024-25')).toBe('+76.3%. over 2 years, from FY 2022-23')
  })
  it('gives no percentage where it would mislead', () => {
    expect(change('2016-17')).toBe('Not available. No earlier year to compare with')
    expect(change('2017-18')).toBe('Not shown. FY 2016-17 may be a part-year')
    expect(change('2020-21')).toBe('Not available. No revenue for this year')
    expect(change('2023-24')).toBe('Withheld. The unit is in doubt')
  })
  it('keeps the doubtful year out of every comparison', () => {
    expect(r.years.every((y) => ![revenueChange(r, y.fy).shown?.from, revenueChange(r, y.fy).shown?.to].includes('2023-24'))).toBe(true)
  })
  it('shows the same on the page', () => {
    const html = renderToStaticMarkup(createElement(App, { result: analyse(input) }))
    expect(html).not.toContain('423.9%')
    expect(html).toContain('may be a part-year')
  })
})

describe('the year picker', () => {
  const picker = (data: unknown) => {
    const html = renderToStaticMarkup(createElement(App, { result: analyse(data) }))
    return html.slice(html.indexOf('<fieldset'), html.indexOf('</fieldset>'))
  }
  it('is one labelled group of radio buttons, with a way back to all years', () => {
    const html = picker(input)
    expect(html).toContain('<legend')
    expect(html.match(/type="radio"/g)).toHaveLength(r.years.length + 1)
    expect(html).toContain('aria-label="FY 2020-21, no accounts"')
    expect(html).toContain('aria-label="FY 2023-24, unit in doubt"')
  })
  it('follows the data it is given', () => {
    expect(picker(company(accounts('A1', '2020-21', 10, 1), accounts('A2', '2021-22', 12, 1))).match(/type="radio"/g)).toHaveLength(3)
  })
})

describe('the monetary axis', () => {
  const L = 100_000
  it.each<[string, number[], number[]]>([
    ['one loss', [-12 * L], [-12 * L, -8 * L, -4 * L, 0]],
    ['two losses', [-12 * L, -8 * L], [-12 * L, -8 * L, -4 * L, 0]],
    ['the same loss twice', [-12 * L, -12 * L], [-12 * L, -8 * L, -4 * L, 0]],
    ['one profit', [90 * L], [0, 30 * L, 60 * L, 90 * L]],
    ['a rupee or two', [1, 2], [0, 1, 2]],
    ['profits and losses', [-22.6 * L, 101.8 * L], [-55 * L, 0, 55 * L, 110 * L]],
    ['only zeros', [0, 0], [0]],
    ['nothing', [], [0]],
  ])('is right for %s', (_, values, ticks) => expect(moneyScale(values).ticks).toEqual(ticks))
  it('holds zero and every value, with no two ticks printed alike, from a rupee to thousands of crores', () => {
    for (let size = 1; size <= 1e11; size *= 10) for (const n of [1, 1.3, 2.7, 4.9, 7.5, 9.99]) for (const values of [[n], [-n], [n, -n / 9], [n / 9, -n], [n, n * 1.01]]) {
      const v = values.map((x) => x * size), { low, high, ticks } = moneyScale(v)
      expect(ticks).toContain(0)
      expect(low).toBeLessThanOrEqual(Math.min(0, ...v))
      expect(high).toBeGreaterThanOrEqual(Math.max(0, ...v))
      expect(high).toBeGreaterThan(low)
      expect(new Set(ticks.map(formatInr)).size, `${v}: ${ticks}`).toBe(ticks.length)
      expect(ticks.length).toBeLessThanOrEqual(4)
    }
  })
})

it('lifts a label over what is in its way, and leans where that is lower', () => {
  expect(clearSpot(50, 100, 40, 20, [])).toEqual({ x: 50, bottom: 100 })
  expect(clearSpot(50, 100, 40, 20, [{ left: 20, right: 40, top: 60, bottom: 100 }, { left: 62, right: 80, top: 10, bottom: 100 }])).toEqual({ x: 42, bottom: 57 })
})
