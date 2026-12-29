import type { Money, Unit } from './types'
import { toInr } from './normalise'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Works on the text itself so a date cannot shift with the viewer's time zone. */
export function formatDate(iso: string | null): string {
  if (!iso) return 'date unreadable'
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`
}

/** "Filed 2 Dec 2020", or a plain statement that the date cannot be read. */
export const filedOn = (iso: string | null): string => (iso ? `Filed ${formatDate(iso)}` : 'Filing date not readable')

export function filedRange(first: string | null, last: string | null): string {
  if (!first || !last) return 'No readable filing dates'
  return first === last ? filedOn(first) : `${filedOn(first)} to ${formatDate(last)}`
}

const trim = (n: number, places: number) =>
  n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: places })

export function formatInr(value: number): string {
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7, 2)} crore`
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5, 2)} lakh`
  return `${sign}₹${trim(abs, 0)}`
}

export const formatInrExact = (value: number): string => `${value < 0 ? '-' : ''}₹${trim(Math.abs(value), 0)}`

export const formatPct = (value: number, signed = true): string =>
  `${value > 0 && signed ? '+' : ''}${(Math.round(value * 10) / 10).toFixed(1)}%`

export const formatFiled = (m: Money): string => `${String(m.raw)} ${m.unit ?? '(unit not recognised)'}`

export const formatIn = (value: number, unit: Unit): string => formatInr(toInr(value, unit))

export const joinList = (items: string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`
