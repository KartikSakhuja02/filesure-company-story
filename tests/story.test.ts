import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatInr } from '../src/pipeline/format'
import { buildStory, lengthInWords, type Scene } from '../src/story/scenes'
import { sharedZero } from '../src/story/Stage'
import { along, between, lifted, pathOf, POINTS, ring, travel } from '../src/story/thread'
import * as companies from './companies'
import { accounts, company, longHistory, reportFor, year } from './helpers'

const supplied = reportFor(JSON.parse(readFileSync('Filings/filings.json', 'utf8')))
const story = (input: unknown) => { const s = buildStory(reportFor(input)); if (!s.ok) throw new Error(s.reason); return s }
const scenes = (input: unknown) => story(input).scenes
const ids = (all: Scene[]) => all.map((s) => s.id)
const words = (s: Scene) => `${s.caption} ${s.aside ?? ''}`
const every = { ...companies, large: companies.large(500), longHistory, supplied: JSON.parse(readFileSync('Filings/filings.json', 'utf8')) } as Record<string, unknown>
const told = Object.entries(every).filter(([k]) => k !== 'empty')

describe('which scenes a company gets', () => {
  it('follows the supplied record from its first document, round the doubtful year, to its latest accounts', () => {
    const s = buildStory(supplied)
    if (!s.ok) throw new Error(s.reason)
    expect(ids(s.scenes)).toEqual(['opening', 'first-result', 'revenue', 'doubt', 'latest', 'ending'])
    // Every figure is compared with the report, not with a copy written here.
    const doubtful = supplied.years.find((y) => y.state === 'suspect')!, last = supplied.years.at(-1)!
    const inr = (m: typeof last.revenue) => (m.ok ? formatInr(Math.abs(m.value)) : '')
    expect(s.scenes[1]!.caption).toContain(`a loss of ${inr(supplied.years[0]!.profit)}`)
    expect(s.scenes[3]!.caption).toBe(`Revenue for FY ${doubtful.fy} was filed as ${inr(doubtful.revenue)}. The unit may be wrong.`)
    expect(s.scenes[3]!.aside).toContain('left out of every growth comparison')
    expect(s.scenes[4]!.caption).toContain(`revenue of ${inr(last.revenue)} and a profit of ${inr(last.profit)}`)
    expect(s.scenes[4]!.aside).toBe('Revenue is 76.3% higher than in FY 2022-23, 2 years earlier.')
    expect(s.seconds).toBeGreaterThan(35)
    expect(s.seconds).toBeLessThan(45)
  })
  it('tells a growing, a losing and an account-less company differently', () => {
    expect(ids(scenes(companies.growing))).toEqual(['opening', 'first-result', 'revenue', 'results', 'events', 'ending'])
    expect(ids(scenes(companies.losing))).toEqual(['opening', 'first-result', 'revenue', 'results', 'ending'])
    expect(ids(scenes(companies.noAccounts))).toEqual(['opening', 'people', 'ending'])
    const losing = scenes(companies.losing)
    expect(losing[2]!.caption).toMatch(/^Revenue fell from/)
    expect(losing[3]).toMatchObject({ tone: 'loss', caption: 'Every usable year shows a loss, from ₹12 lakh in FY 2020-21 to ₹41 lakh in FY 2022-23.' })
    expect(words(scenes(companies.noAccounts).at(-1)!)).toContain('There are no accounts, so revenue and profit cannot be shown.')
  })
  it('gives revenue and profit their own years when they differ', () => {
    expect(scenes(companies.lossAfterRevenue).find((s) => s.id === 'latest')!.caption).toBe('The latest usable revenue is ₹1.5 crore, for FY 2022-23. FY 2023-24 shows a loss of ₹7 lakh, with no usable revenue.')
    expect(scenes(companies.revenueOnly).find((s) => s.id === 'latest')!.caption).toBe('Revenue for FY 2023-24 is ₹90 lakh. The accounts give no usable profit.')
    expect(scenes(companies.profitOnly).find((s) => s.id === 'latest')!.caption).toBe('FY 2023-24 shows a profit of ₹15 lakh. The accounts give no usable revenue.')
  })
  it('names falls and gaps on the way, and a long record as a whole', () => {
    const s = scenes(company(accounts('A', '2016-17', 100, 5), accounts('B', '2017-18', 80, 4), accounts('C', '2019-20', 200, 9)))
    expect(s.find((x) => x.id === 'revenue')!.aside).toBe('It fell in FY 2017-18. No accounts are labelled FY 2018-19, so the line breaks there.')
    const long = scenes(longHistory).find((x) => x.id === 'revenue')!
    expect(long.caption).toContain('FY 2001-02 to ₹3.28 crore in FY 2020-21')
    expect(long.aside).toContain('FY 2004-05 is left out, because its unit is in doubt.')
  })
  it('says so when there is nothing, or too little, to tell', () => {
    expect(buildStory(reportFor(companies.empty))).toEqual({ ok: false, reason: 'This file has no filings, so there is no story to play.' })
    const one = buildStory(reportFor(company({ id: 'X1', form: 'Annual return', filed: '2020-11-28', financial_year: '2019-20', shareholders: 2 })))
    expect(one).toEqual({ ok: false, reason: expect.stringContaining('too little') })
  })
})

describe('what every story must hold to', () => {
  it.each(told)('%s: rests on its own filings, and never on a broken value', (_, input) => {
    const r = reportFor(input), known = new Set(r.filings.map((f) => f.id)), s = buildStory(r)
    if (!s.ok) throw new Error(s.reason)
    expect(s.scenes[0]!.id).toBe('opening')
    expect(s.scenes.at(-1)!.id).toBe('ending')
    expect(new Set(ids(s.scenes)).size).toBe(s.scenes.length)
    expect(s.seconds).toBeCloseTo(s.scenes.reduce((sum, x) => sum + x.seconds, 0), 5)
    for (const x of s.scenes) {
      expect(words(x)).not.toMatch(/undefined|NaN|null|Infinity|net profit/)
      if (x.key) expect(x.caption).toContain(x.key)
      for (const c of x.claim.supports) expect(known, x.id).toContain(c.id)
      if (x.id !== 'ending') expect(x.claim.supports.length, x.id).toBeGreaterThan(0)
      // Slow enough to read at 200 words a minute, with time left to watch.
      expect(x.seconds).toBeGreaterThanOrEqual(5)
      expect(words(x).split(/\s+/).length / x.seconds).toBeLessThan(200 / 60 + 0.7)
    }
  })
  it.each(told)('%s: draws only usable amounts, and leaves gaps and doubts empty', (_, input) => {
    const r = reportFor(input), s = buildStory(r)
    if (!s.ok) throw new Error(s.reason)
    for (const { visual: v } of s.scenes) {
      if (!('slots' in v) || !v.slots) continue
      const of = v.kind === 'results' ? 'profit' : 'revenue'
      for (const slot of v.slots) {
        const y = year(r, slot.fy), m = y[of]
        expect(slot.value, slot.fy).toBe(y.state === 'reported' && m.ok ? m.value : null)
      }
    }
  })
  it('does not explain why anything happened, or invent a date for it', () => {
    for (const [, input] of told) for (const x of scenes(input)) expect(words(x)).not.toMatch(/because of|due to|thanks to|driven by|was incorporated on|struggl|success|collapse/i)
  })
  it('changes nothing in the report', () => {
    const before = JSON.stringify(supplied)
    buildStory(supplied)
    expect(JSON.stringify(supplied)).toBe(before)
  })
})

it('says a length in words', () => {
  expect([42.8, 60, 65].map(lengthInWords)).toEqual(['43 sec', '1 min', '1 min 5 sec'])
})

describe('the line', () => {
  const spots = [{ x: 0, y: 80 }, { x: 100, y: 60 }, { x: 200, y: null }, { x: 300, y: 20 }, { x: 400, y: 10 }]
  it('is broken over a year without a figure', () => {
    const line = lifted(spots, 0, 400, 100, 1e6)
    expect(line.filter((p) => p.on && p.x > 101 && p.x < 299)).toEqual([])
    expect(pathOf(line).match(/M/g)).toHaveLength(2)
  })
  it('never joins a value to zero, however far it has been drawn', () => {
    for (let pen = 0; pen <= 420; pen += 7) {
      const line = lifted(spots, 0, 400, 100, pen)
      line.slice(1).forEach((p, i) => { const q = line[i]!; if (p.on && q.on) expect(Math.abs(p.y - q.y), `pen ${pen}`).toBeLessThan(5) })
    }
  })
  it('keeps its points from one shape to the next', () => {
    const a = along([[0, 0], [100, 0]]), b = along(ring(50, 50, 20, 10))
    expect([a.length, b.length, between(a, b, 0.4).length]).toEqual([POINTS, POINTS, POINTS])
    expect(between(a, b, 1)).toBe(b)
    const end = travel(a, b, 1).filter((p) => p.on)
    expect(end.at(-1)).toMatchObject({ x: b.at(-1)!.x, y: b.at(-1)!.y })
    expect(end.length).toBeGreaterThanOrEqual(POINTS - 1)
  })
})

describe('the corrections to the player', () => {
  it('gives gains and losses one scale, so equal amounts are equally long', () => {
    for (const [h, hz] of [[600, 468], [263, 205]] as const) {
      for (const [a, b] of [[50, -50], [20, -75], [0, -7], [90, -1]] as const) {
        const { zero, per } = sharedZero([a, b], { h, hz }, 80, 14)
        expect(per).toBeGreaterThan(0)
        expect(zero - a * per).toBeGreaterThanOrEqual(79.99)
        expect(zero - b * per).toBeLessThanOrEqual(h - 13.99)
      }
      expect(sharedZero([3, 8], { h, hz }, 80, 14).zero).toBe(hz)
    }
  })
  const later = (inc: object) => company(accounts('A', '2021-22', 30, 1, { filed: '2022-10-30' }), { id: 'C', form: 'Incorporation', directors: ['Kirti'], capital_inr: 100000, ...inc }, accounts('B', '2024-25', 55, -4))
  it('opens with the earliest dated filing, and says when the incorporation came later', () => {
    expect(scenes(later({ filed: '2024-02-06' }))[0]).toMatchObject({ caption: 'The earliest document here is accounts for FY 2021-22, filed on 30 Oct 2022.', aside: 'The incorporation document was filed later, on 6 Feb 2024.' })
    expect(scenes(later({ filed: '2012-02-06' }))[0]!.caption).toBe('The record opens with the company’s incorporation, filed on 6 Feb 2012.')
  })
  it('does not invent a place for a filing with no readable date', () => {
    expect(scenes(later({ filed: 'soon' }))[0]).toMatchObject({ caption: 'The earliest dated document here is accounts for FY 2021-22, filed on 30 Oct 2022.', aside: null })
    const none = scenes(company(accounts('A', '2021-22', 30, 1, { filed: '?' }), accounts('B', '2022-23', 55, 4, { filed: '?' })))[0]!
    expect(none.caption).toBe('No filing date here can be read. The first document listed is accounts for FY 2021-22.')
    expect(none.says[1]).toBe('None of the filing dates here can be read.')
  })
  it('says "Unchanged" for equal revenue either side of a year in doubt', () => {
    const flat = scenes(company(accounts('A', '2021-22', 200, 50), accounts('B', '2022-23', 480, 30), accounts('C', '2023-24', 5, 0.8), accounts('D', '2024-25', 480, 60))).find((s) => s.id === 'latest')!
    expect(flat.visual).toMatchObject({ compare: { from: '2022-23', text: 'Unchanged' } })
    expect(flat.aside).toBe('Revenue is the same as in FY 2022-23, 2 years earlier.')
    expect(flat.says[0]).toBe('By March 2025, annual revenue was the same, at ₹4.8 crore.')
  })
})
