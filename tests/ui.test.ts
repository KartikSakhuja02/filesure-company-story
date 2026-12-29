import { readFileSync } from 'node:fs'
import { globSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { exportReport } from '../src/ui/ExportDialog'
import { searchRows } from '../src/ui/Register'
import { reportFor } from './helpers'

const source = JSON.parse(readFileSync('Filings/filings.json', 'utf8'))
const r = reportFor(source)

describe('export', () => {
  const out = JSON.parse(exportReport(r))
  it('contains every source row unchanged', () => {
    expect(out.source_rows.map((x: { as_filed: unknown }) => x.as_filed)).toEqual(source.filings)
  })
  it('exports a missing year as null and the disclaimer as filed', () => {
    expect(out.yearly_figures.find((y: { financial_year: string }) => y.financial_year === '2020-21')).toMatchObject({ revenue_inr: null, state: 'gap' })
    expect(out.source_note).toBe(source.note)
  })
})

describe('search', () => {
  const ids = (q: string) => searchRows(r, q).map((f) => f.id)
  it('finds rows by ID, name, year and status', () => {
    expect(ids('s1239')).toEqual(['S1239'])
    expect(ids('farah')).toEqual(['S1131'])
    expect(ids('2021-22 accounts')).toEqual(['S1166', 'S1171'])
    expect(ids('duplicate')).toEqual(['S1081'])
    expect(ids('')).toHaveLength(19)
    expect(ids('nothing here')).toEqual([])
  })
})

describe('summary', () => {
  it('uses reported facts only', () => {
    expect(r.summary!.text).toBe('Reported revenue in FY 2024-25 was 11.7 times that of FY 2017-18, reaching ₹11.25 crore. 2 losses appear in the 7 years with usable accounts. 4 serious points should be checked before relying on these figures.')
  })
})

it('has no filing data typed into the interface code', () => {
  for (const f of globSync('src/{App.tsx,ui/*.tsx}')) {
    expect(readFileSync(f, 'utf8')).not.toMatch(/S1\d{3}|Tarangini|Sample Bank|Meera|Arvind|Farah|20\d\d-\d\d/)
  }
})
