import type { FilingDate, Kind, Money, Unit } from './types'

const FACTOR: Record<Unit, number> = { rupees: 1, lakhs: 100_000, crores: 10_000_000 }

const UNIT_NAMES: Record<string, Unit> = {
  rupee: 'rupees', rupees: 'rupees', inr: 'rupees', rs: 'rupees',
  lakh: 'lakhs', lakhs: 'lakhs', lac: 'lakhs', lacs: 'lakhs',
  crore: 'crores', crores: 'crores', cr: 'crores',
}

const KINDS: Record<string, Kind> = {
  'incorporation': 'incorporation',
  'accounts': 'accounts',
  'annual return': 'annual-return',
  'share allotment': 'allotment',
  'loan registered': 'loan-registered',
  'loan repaid': 'loan-repaid',
  'director left': 'director-left',
  'director joined': 'director-joined',
}

/** Only the names listed above. A plain lookup would also find words such as "constructor", which every object has. */
const lookUp = <T>(names: Record<string, T>, name: string): T | undefined => (Object.hasOwn(names, name) ? names[name] : undefined)

export const UNITS = Object.keys(FACTOR) as Unit[]

export const parseKind = (form: string): Kind => lookUp(KINDS, form.trim().toLowerCase()) ?? 'unknown'

export function parseUnit(raw: unknown): Unit | null {
  if (typeof raw !== 'string') return null
  return lookUp(UNIT_NAMES, raw.trim().toLowerCase().replace(/\.$/, '')) ?? null
}

/** Accepts numbers and plain numeric text. Anything else is null, never zero. */
export function parseNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  if (!/^-?\d[\d,]*(\.\d+)?$/.test(text)) return null
  const value = Number(text.replaceAll(',', ''))
  return Number.isFinite(value) ? value : null
}

/** Rounding matters: 4.1 * 100000 is 409999.99999999994 in floating point. */
export const toInr = (value: number, unit: Unit): number => Math.round(value * FACTOR[unit])

export function parseMoney(raw: unknown, unit: Unit | null): Money {
  const filed = parseNumber(raw)
  const inr = filed === null || unit === null ? null : toInr(filed, unit)
  // Past this size a whole number of rupees can no longer be held exactly, so it is not used.
  return { raw, filed, unit, inr: inr !== null && Number.isSafeInteger(inr) ? inr : null }
}

function isoIfReal(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d))
  const real = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
  return real ? date.toISOString().slice(0, 10) : null
}

/** Explicit formats only. Date strings never go through `new Date(text)`. */
export function parseFilingDate(raw: unknown): FilingDate {
  const text = typeof raw === 'string' ? raw : raw == null ? '' : String(raw)
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim())
  if (iso) {
    const value = isoIfReal(Number(iso[1]), Number(iso[2]), Number(iso[3]))
    return { raw: text, iso: value, format: value ? 'iso' : 'invalid', ambiguous: false }
  }
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim())
  if (dmy) {
    const [d, m] = [Number(dmy[1]), Number(dmy[2])]
    const value = isoIfReal(Number(dmy[3]), m, d)
    return { raw: text, iso: value, format: value ? 'dmy' : 'invalid', ambiguous: value !== null && d <= 12 && d !== m }
  }
  return { raw: text, iso: null, format: 'invalid', ambiguous: false }
}

/** Indian financial year such as "2018-19"; the second part must follow the first. Outside 1900 to 2099 it is a mistyped year. */
export function parseFy(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const m = /^((?:19|20)\d{2})-(\d{2})$/.exec(raw.trim())
  return m && (Number(m[1]) + 1) % 100 === Number(m[2]) ? m[0] : null
}

export const fyStart = (fy: string): number => Number(fy.slice(0, 4))
export const fyFromStart = (start: number): string => `${start}-${String((start + 1) % 100).padStart(2, '0')}`

/** The April-to-March year in which a filing was made. */
export function fyOfDate(iso: string): string {
  const year = Number(iso.slice(0, 4))
  return fyFromStart(Number(iso.slice(5, 7)) >= 4 ? year : year - 1)
}

export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
