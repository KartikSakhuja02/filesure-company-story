import { z } from 'zod'
import type { Filing } from './types'
import { parseFilingDate, parseFy, parseKind, parseMoney, parseNumber, parseUnit } from './normalise'

/** Longer than any real one. Past this, a value is a mistake in the file and would bury the page. */
const MAX_NAME = 300, MAX_LABEL = 200

/** The least a row needs to be placed anywhere. Other fields are checked one by one. */
const Row = z.looseObject({
  id: z.string().trim().min(1).max(MAX_LABEL),
  form: z.string().trim().min(1).max(MAX_LABEL),
})

/** The company and its list of filings, or what is wrong with the file in words its owner can act on. */
export type Envelope = { ok: true; company: string; note?: string; filings: unknown[] } | { ok: false; error: string }

const SHAPE = 'It should be one object with a "company" name and a list of "filings".'
export function parseEnvelope(input: unknown): Envelope {
  const no = (error: string): Envelope => ({ ok: false, error })
  if (Array.isArray(input)) return no(`The file holds a list, not a company. ${SHAPE}`)
  if (typeof input !== 'object' || input === null) return no(`The file does not describe a company. ${SHAPE}`)
  const { company, note, filings } = input as Record<string, unknown>
  if (company === undefined && filings === undefined) return no(`The file has no company name and no filings. ${SHAPE}`)
  const name = text(company)
  if (!name) return no('The company name is missing, or is not text. Add it as "company" at the top of the file.')
  if (name.length > MAX_NAME) return no(`The company name is longer than ${MAX_NAME} characters. Check the "company" value.`)
  if (filings === undefined) return no('The file has a company name but no filings. Add them as a list called "filings". The list may be empty.')
  if (!Array.isArray(filings)) return no('"filings" is not a list. Put the filings inside square brackets, even if there is only one.')
  return { ok: true, company: name, note: text(note), filings }
}

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

const label = (v: unknown): string | undefined => { const t = text(v); return t && t.length <= MAX_LABEL ? t : undefined }

export function readRow(raw: unknown, row: number): Filing {
  const parsed = Row.safeParse(raw)
  if (!parsed.success) {
    const loose = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
    return {
      row, raw, id: label(loose.id) ?? `row ${row}`, form: label(loose.form) ?? 'Unreadable row', kind: 'unknown',
      filed: parseFilingDate(loose.filed), fyRaw: null, fy: null, revised: false, status: 'unreadable',
    }
  }
  const r = parsed.data
  const kind = parseKind(r.form)
  const filing: Filing = {
    row, raw, id: r.id, form: r.form, kind,
    filed: parseFilingDate(r.filed),
    fyRaw: r.financial_year == null ? null : String(r.financial_year),
    fy: parseFy(r.financial_year),
    revised: typeof r.note === 'string' && /\brevised\b/i.test(r.note),
    status: 'active',
  }
  switch (kind) {
    case 'accounts': {
      const unit = parseUnit(r.unit)
      filing.revenue = parseMoney(r.revenue, unit)
      filing.profit = parseMoney(r.profit, unit)
      break
    }
    case 'annual-return':
      filing.shareholders = parseNumber(r.shareholders)
      break
    case 'incorporation':
      filing.directors = Array.isArray(r.directors) ? r.directors.flatMap((d) => text(d) ?? []) : []
      filing.amount = parseMoney(r.capital_inr, 'rupees')
      break
    case 'allotment':
      filing.shares = parseNumber(r.shares)
      filing.amount = parseMoney(r.raised_inr, 'rupees')
      break
    case 'loan-registered':
    case 'loan-repaid':
      filing.lender = text(r.lender)
      filing.amount = parseMoney(r.amount_inr, 'rupees')
      break
    case 'director-left':
    case 'director-joined':
      filing.name = text(r.name)
      break
  }
  return filing
}
