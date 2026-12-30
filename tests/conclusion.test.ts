import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lossSentence, openingConclusion, revenueSentence } from '../src/ui/conclusion'
import { accounts, company, reportFor } from './helpers'

const r = reportFor(JSON.parse(readFileSync('Filings/filings.json', 'utf8')))
const years = (...figures: [revenue: unknown, profit: unknown][]) => reportFor(company(...figures.map(([a, b], i) => accounts(`A${i}`, `${2015 + i}-${16 + i}`, a as number, b as number))))
const revenue = (...figures: unknown[]) => revenueSentence(years(...figures.map((x): [unknown, unknown] => [x, 1])))
const losses = (...figures: unknown[]) => lossSentence(years(...figures.map((x): [unknown, unknown] => [100, x])))

describe('the conclusion for the supplied filings', () => {
  const c = openingConclusion(r)!
  it('is short, and agrees with the detailed story', () => {
    expect(c.lead).toBe('Revenue grew 11.7× between FY 2017-18 and FY 2024-25.')
    expect(c.rest).toBe('The company reported losses in two of the seven years with usable accounts.')
    expect(r.story.find((p) => p.heading === 'Revenue')!.text).toContain('11.7 times as much')
  })
  it('keeps every filing behind it, each with its own part, and the working', () => {
    expect(c.claim.supports.map((s) => s.id)).toEqual(r.summary!.sources)
    expect(c.claim.working).toEqual(['₹11,24,60,000 ÷ ₹96,40,000 = 11.7 times'])
    for (const s of c.claim.supports) expect(s.role.length).toBeGreaterThan(15)
  })
})

describe('revenue in one sentence', () => {
  const span = 'between FY 2015-16 and FY 2016-17.'
  it.each([
    [[100, 150], `Revenue grew 50.0% ${span}`], [[100, 300], `Revenue grew 3.0× ${span}`], [[200, 150], `Revenue fell 25.0% ${span}`],
    [[100, 100], 'Revenue was the same in FY 2015-16 and FY 2016-17.'], [[100000, 100001], `Revenue was almost unchanged ${span}`],
    [[100, 0], 'Revenue fell from ₹1 crore in FY 2015-16 to zero in FY 2016-17.'],
    [[0, 100], 'Revenue was zero in FY 2015-16 and ₹1 crore in FY 2016-17. A growth rate cannot be given.'],
    [[0, 0], 'Revenue was filed as zero for both FY 2015-16 and FY 2016-17.'],
    [[100, -5], 'Revenue was ₹1 crore in FY 2015-16 and -₹5 lakh in FY 2016-17. A growth rate cannot be given.'],
  ])('%j', (figures, text) => expect(revenue(...figures)).toBe(text))
  it('never treats a missing figure as zero', () => {
    expect(revenue(100, 'n/a')).toMatch(/do not give usable revenue for two full years/)
    expect(revenue(100, 'n/a', 150)).toBe('Revenue grew 50.0% between FY 2015-16 and FY 2017-18.')
    expect(revenue('n/a')).toBe('These filings give no usable revenue figure.')
  })
})

describe('losses in one sentence', () => {
  it.each([
    [[1, -1, 1], 'The company reported a loss in one of the three years with usable accounts.'], [[-1, -1], 'The company reported a loss in both years with usable accounts.'],
    [[1, 0], 'The company reported no loss in the two years with usable accounts.'], [[-1], 'The company reported a loss in the only year with usable accounts.'],
    [[1], 'The company reported no loss in the only year with usable accounts.'], [[-1, 'n/a', 1], 'The company reported a loss in one of the two years with usable accounts.'],
  ])('%j', (figures, text) => expect(losses(...figures)).toBe(text))
  it('says nothing when no profit can be read', () => expect(losses('n/a')).toBeNull())
})

it('cites the years it looked at when no rate can be given, and nothing for an empty file', () => {
  expect(openingConclusion(years([0, 1], [100, -2]))!.claim.supports).toEqual([
    { id: 'A0', role: 'For FY 2015-16, revenue is ₹0 and profit is ₹1 lakh.' }, { id: 'A1', role: 'For FY 2016-17, revenue is ₹1 crore and profit is -₹2 lakh.' }])
  expect(openingConclusion(reportFor(company()))).toBeNull()
})
