import type { CompanyReport, Filing, Finding, Metric, YearFigures } from '../pipeline'
import { byDate, changeBetween, trusted, withProfit } from '../pipeline/derive'
import { formatDate, formatFiled, formatInr, formatPct, joinList, plural } from '../pipeline/format'
import { isSerious } from '../pipeline/story'
import { findingClaim, plainClaim, profitClaim, revenueClaim, rowFor, type Claim, type Support } from '../ui/claims'
import { filingRecord } from '../ui/filings'
import { legalName } from '../ui/names'
import { revenueChange } from '../ui/years'

/** A filed document as the story draws it: its own fields, as filed. `mark` is the line the scene is about. */
export interface Sheet { id: string; form: string; lines: { label: string; value: string }[]; mark: number | null }
/** One financial year on a chart. `value` is null for a year that has none, or one in doubt. */
export interface Slot { fy: string; value: number | null; state: 'value' | 'gap' | 'doubt' | 'unusable' }

export type Visual =
  | { kind: 'opening'; company: string; sheet: Sheet }
  | { kind: 'result'; sheet: Sheet; fy: string; value: number }
  /**
   * `upTo` is the last year revealed. Later ones keep their place on the axis, still empty. `headed` leaves the top of the
   * chart free from the start, for the totals a later scene puts there, so the chart never has to move.
   */
  | { kind: 'trend'; slots: Slot[]; upTo: string; headed: boolean }
  | { kind: 'doubt'; sheet: Sheet; slots: Slot[] | null; upTo: string; headed: boolean }
  | { kind: 'latest'; slots: Slot[] | null; revenue: { fy: string; value: number } | null; profit: { fy: string; value: number } | null; compare: { from: string; text: string } | null }
  | { kind: 'results'; slots: Slot[] }
  /** `missing` names a document that is not in the record. */
  | { kind: 'sheets'; sheets: Sheet[]; doubt: boolean; missing: string | null }
  | { kind: 'record'; marks: { id: string; year: string; tall: boolean; doubt: boolean }[] }

export interface Scene {
  id: string
  /** Its name in the progress bar. */
  chapter: string
  caption: string
  aside: string | null
  /** Words inside the caption to underline. */
  key: string | null
  tone: 'plain' | 'loss' | 'doubt'
  /** The financial years it speaks about. */
  periods: string[]
  claim: Claim
  seconds: number
  /** The same facts as someone would tell them, one short line at a time. Shown and spoken when narration is on. */
  says: string[]
  /** What each of those lines rests on, in the same order. `claim` is for the caption and what is written under it. */
  proof: Claim[]
  visual: Visual
}
/** One spoken line with the filings behind it. */
interface Line { text: string; claim: Claim }
export type Story = { ok: true; scenes: Scene[]; seconds: number } | { ok: false; reason: string }

const count = (text: string) => text.split(/\s+/).filter(Boolean).length
/** Long enough to watch the drawing and read the words at an easy pace. */
const time = (words: number) => Math.round(Math.min(9.5, Math.max(5, 2 + words / 5)) * 10) / 10

/** "40 sec", "1 min 5 sec" */
export function lengthInWords(seconds: number): string {
  const all = Math.round(seconds), min = Math.floor(all / 60), sec = all % 60
  return [min && `${min} min`, sec && `${sec} sec`].filter(Boolean).join(' ')
}

const outcome = (v: number) => (v === 0 ? 'neither a profit nor a loss' : `a ${v < 0 ? 'loss' : 'profit'} of ${formatInr(Math.abs(v))}`)
const amount = (m: Metric) => (m.ok ? m.value : null)
/** Too long to say in a caption. The sheet beside it still has the words. */
const short = (s: string, most = 40) => s.length <= most
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

function sheetOf(f: Filing, mark?: string): Sheet {
  const lines = [
    { label: 'Financial year', value: f.fyRaw },
    { label: 'Filed', value: f.filed.iso ? formatDate(f.filed.iso) : f.filed.raw || null },
    { label: 'Directors', value: f.directors?.join(', ') },
    { label: 'Capital', value: f.kind === 'incorporation' && f.amount ? formatFiled(f.amount) : null },
    { label: 'Revenue', value: f.revenue && formatFiled(f.revenue) },
    { label: 'Profit', value: f.profit && formatFiled(f.profit) },
    { label: 'Name', value: f.name },
    { label: 'Lender', value: f.lender },
    { label: 'Shares', value: f.shares?.toLocaleString('en-IN') },
    { label: 'Shareholders', value: f.shareholders?.toString() },
    { label: 'Amount', value: f.kind !== 'incorporation' && f.amount ? formatFiled(f.amount) : null },
  ].flatMap((l) => (l.value ? [{ label: l.label, value: l.value }] : []))
  const at = lines.findIndex((l) => l.label === mark)
  return { id: f.id, form: f.form, lines, mark: at < 0 ? null : at }
}

type Metrics = 'revenue' | 'profit'
const slotsOf = (years: YearFigures[], of: Metrics): Slot[] => years.map((y) => {
  const value = y.state === 'reported' ? amount(y[of]) : null
  return { fy: y.fy, value, state: value !== null ? 'value' : y.state === 'suspect' ? 'doubt' : y.state === 'gap' ? 'gap' : 'unusable' }
})
const between = (years: YearFigures[], from: string, to: string) => years.filter((y) => y.fy >= from && y.fy <= to)
const merged = (...claims: Claim[]): Support[] => [...claims.flatMap((c) => c.supports).reduce((m, s) => {
  const had = m.get(s.id)
  return m.set(s.id, had && !had.includes(s.role) ? `${had} ${s.role}` : s.role)
}, new Map<string, string>())].map(([id, role]) => ({ id, role }))
/** Several claims presented together, with every filing behind any of them. */
export const together = (first: Claim, ...rest: Claim[]): Claim => (rest.length ? { ...first, supports: merged(first, ...rest) } : first)

const resultIn = (y: YearFigures): Support => ({ id: y.filing!.id, role: `Shows ${outcome(amount(y.profit)!)} in FY ${y.fy}.` })
const revenueIn = (y: YearFigures): Support => ({ id: y.filing!.id, role: `Gives the revenue for FY ${y.fy}, ${formatInr(amount(y.revenue)!)}.` })
const revenues = (label: string, years: YearFigures[]): Claim => ({
  label, supports: years.map(revenueIn),
  text: `Revenue of ${formatInr(amount(years[0]!.revenue)!)} in FY ${years[0]!.fy}${years.length > 1 ? `, and ${formatInr(amount(years.at(-1)!.revenue)!)} in FY ${years.at(-1)!.fy}` : ''}`,
})
/** A finding with its filings. A missing year that nothing was filed in is shown by the accounts on either side of it. */
function pointClaim(r: CompanyReport, f: Finding): Claim {
  const claim = findingClaim(r, f)
  if (claim.supports.length || !f.key.startsWith('gap-')) return claim
  const fy = f.key.slice(4), filed = r.years.filter((y) => y.filing)
  return { ...claim, supports: [filed.findLast((y) => y.fy < fy), filed.find((y) => y.fy > fy)].flatMap((y) => (y ? [{ id: y.filing!.id, role: `Accounts for FY ${y.fy}. None are labelled FY ${fy}.` }] : [])) }
}
/** The points the report makes about these years, such as a missing year or a unit in doubt. */
const pointsAbout = (r: CompanyReport, kind: 'gap' | 'unit', years: YearFigures[]): Claim[] => years.flatMap((y) => r.findings.filter((f) => f.key === `${kind}-${y.fy}`)).map((f) => pointClaim(r, f))
/** Accounts for the year a company was incorporated in may cover only part of it. */
const partYear = (r: CompanyReport, y: YearFigures): Claim[] => {
  const papers = r.filings.find((f) => f.kind === 'incorporation' && f.status === 'active')
  return y.possiblyPartYear && papers ? [{ label: '', text: '', supports: [{ id: papers.id, role: `The incorporation was filed on ${formatDate(papers.filed.iso)}, during FY ${y.fy}, so its accounts may not cover a full year.` }] }] : []
}

/** What happened to revenue on the way from the first of these years to the last. */
function onTheWay(r: CompanyReport, usable: YearFigures[]): string | null {
  const steps = usable.slice(1).map((y, i) => ({ from: usable[i]!, to: y, by: (amount(y.revenue) ?? 0) - (amount(usable[i]!.revenue) ?? 0) }))
  const falls = steps.filter((s) => s.by < 0), rises = steps.filter((s) => s.by > 0)
  const all = steps.reduce((sum, s) => sum + s.by, 0)
  const against = all > 0 ? falls : all < 0 ? rises : []
  const word = all > 0 ? 'fell' : 'rose'
  const next = (s: typeof steps[number]) => r.years.findIndex((y) => y.fy === s.to.fy) - r.years.findIndex((y) => y.fy === s.from.fy) === 1
  const gone = between(r.years, usable[0]!.fy, usable.at(-1)!.fy).filter((y) => y.state === 'gap')
  const parts = [
    against.length === 1 && (next(against[0]!) ? `It ${word} in FY ${against[0]!.to.fy}.` : `It ${word} between FY ${against[0]!.from.fy} and FY ${against[0]!.to.fy}.`),
    against.length > 1 && `It ${word} ${against.length} times along the way.`,
    !against.length && steps.length > 1 && all !== 0 && steps.every((s) => s.by !== 0) && `Each usable year is ${all > 0 ? 'higher' : 'lower'} than the one before.`,
    ...between(r.years, usable[0]!.fy, usable.at(-1)!.fy).filter((y) => y.state === 'suspect').slice(0, 1).map((y) => `FY ${y.fy} is left out, because its unit is in doubt.`),
    gone.length === 1 && `No accounts are labelled FY ${gone[0]!.fy}, so the line breaks there.`,
    gone.length > 1 && `No accounts are labelled for ${gone.length} of these years, so the line breaks.`,
  ].filter(Boolean)
  return parts.length ? parts.join(' ') : null
}

/** "2017–18" */
const fyName = (fy: string) => fy.replace('-', '–')
const COUNTS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
/** "Four issues", "12 issues" */
const counted = (n: number, one: string, many = `${one}s`) => `${COUNTS[n] ?? n} ${n === 1 ? one : many}`
/** Said briefly: a name as filed can run to a hundred letters, or hold something other than a name. */
const called = (name: string) => { const { main } = legalName(name.trim()); return main && short(main, 50) && !/[<>{}\\]|\S{25}/.test(main) ? main : 'this company' }

/** The most useful question these filings can answer, with the accounts that prompt it. It promises nothing they do not show. */
function question(r: CompanyReport, path: YearFigures[], profits: YearFigures[]): { text: string; claim: Claim | null } {
  const label = 'The question'
  const who = called(r.company), [first, last] = [amount(profits[0]?.profit ?? r.years[0]?.profit ?? NONE), amount(profits.at(-1)?.profit ?? NONE)]
  const values = profits.map((y) => amount(y.profit)!)
  if (profits.length >= 2 && first !== null && last !== null) {
    const [a, b] = [profits[0]!, profits.at(-1)!]
    const claim: Claim = { label, text: `From ${outcome(first)} in FY ${a.fy} to ${outcome(last)} in FY ${b.fy}`, supports: [a, b].map(resultIn) }
    if (first < 0 && last > 0) { const unit = last >= 1e7 ? 1e7 : last >= 1e5 ? 1e5 : 1, whole = Math.floor(last / unit) * unit; return { claim, text: `How did ${who} go from a loss to ${whole < last ? 'over ' : ''}${formatInr(whole)} in profit?` } }
    if (first > 0 && last < 0) return { claim, text: `How did ${who} go from a profit to a loss of ${formatInr(-last)}?` }
    if (values.every((v) => v < 0)) return { claim: { ...claim, supports: profits.map(resultIn) }, text: `Did ${who} make a profit in any of these years?` }
  }
  if (path.length >= 2) {
    const [from, to] = [amount(path[0]!.revenue)!, amount(path.at(-1)!.revenue)!]
    return { claim: revenues(label, [path[0]!, path.at(-1)!]), text: to > from ? `How much has revenue grown at ${who}?` : to < from ? `How far has revenue fallen at ${who}?` : `Is revenue growing at ${who}?` }
  }
  const reported = r.years.filter((y) => y.state === 'reported' && y.filing)
  return reported.length ? { claim: { label, text: `Accounts for ${joinList(reported.map((y) => `FY ${y.fy}`))}`, supports: reported.map((y) => ({ id: y.filing!.id, role: `The accounts for FY ${y.fy}.` })) }, text: `What do the accounts of ${who} show?` }
    : { claim: null, text: `What do the filings tell us about ${who}?` }
}
const NONE: Metric = { ok: false, reason: '', sources: [] }

/** Dips, missing years and years left out, said in a line or two. */
function onTheWaySaid(r: CompanyReport, usable: YearFigures[]): Line[] {
  const values = usable.map((y) => amount(y.revenue)!), up = values.at(-1)! > values[0]!, flat = values.at(-1) === values[0]
  const against = flat ? [] : usable.slice(1).filter((_, i) => (up ? values[i + 1]! < values[i]! : values[i + 1]! > values[i]!))
  const span = between(r.years, usable[0]!.fy, usable.at(-1)!.fy), gone = span.filter((y) => y.state === 'gap'), doubt = span.filter((y) => y.state === 'suspect')
  const turn = against.length === 1 ? `It ${up ? 'dipped' : 'rose'} once, in the ${fyName(against[0]!.fy)} accounts.` : against.length > 1 ? `It ${up ? 'fell' : 'rose'} ${against.length} times along the way.` : null
  const missing = gone.length === 1 ? `There are no accounts here for ${fyName(gone[0]!.fy)}.` : gone.length > 1 ? `Accounts for ${gone.length} of these years are missing.` : null
  const out = doubt.length ? `We left out ${doubt.length === 1 ? fyName(doubt[0]!.fy) : `${doubt.length} years`}, because the unit may be wrong.` : null
  const prior = (y: YearFigures) => usable[usable.indexOf(y) - 1]!, about = (all: Claim[]) => (all.length ? { ...together(all[0]!, ...all.slice(1)), text: all.map((c) => c.text).join('. ') } : revenues('Revenue', usable))
  return [
    ...(turn ? [{ text: turn, claim: revenues('Revenue', against.length === 1 ? [prior(against[0]!), against[0]!] : usable) }] : []),
    ...(missing ? [{ text: missing, claim: about(pointsAbout(r, 'gap', gone)) }] : []),
    ...(out ? [{ text: out, claim: about(pointsAbout(r, 'unit', doubt)) }] : []),
  ]
}

/** The latest amounts, each named with the year it belongs to. */
function latestSaid(rev: { fy: string; value: number } | null, pro: { fy: string; value: number } | null, pct: number | null, same: boolean, only: boolean, from: { revenue: Claim; profit: Claim }): Line[] {
  const by = (fy: string) => `March ${+fy.slice(0, 4) + 1}`
  const result = (v: number) => (v > 0 ? `The company earned ${formatInr(v)} in profit.` : v < 0 ? `The company made a loss of ${formatInr(-v)}.` : 'The company made neither a profit nor a loss.')
  const line = (text: string, claim: Claim): Line => ({ text, claim })
  if (!rev) return [line(`The ${fyName(pro!.fy)} accounts show ${outcome(pro!.value)}.`, from.profit), line('They give no usable revenue.', from.profit)]
  const revenue = pct === null ? `In the year to ${by(rev.fy)}, revenue was ${formatInr(rev.value)}.`
    : Math.abs(pct) < 0.05 ? `By ${by(rev.fy)}, annual revenue was ${same ? '' : 'about '}the same, at ${formatInr(rev.value)}.` : `By ${by(rev.fy)}, annual revenue had ${pct > 0 ? 'reached' : 'fallen to'} ${formatInr(rev.value)}.`
  if (!pro) return [line(revenue, from.revenue), line('The accounts give no usable profit figure.', from.profit)]
  return [...(only ? [line('There is only one year of accounts to go on.', from.revenue)] : []), line(revenue, from.revenue), line(pro.fy === rev.fy ? result(pro.value) : `The latest profit figure is for ${fyName(pro.fy)}: ${outcome(pro.value)}.`, from.profit)]
}
/** A finding's title as a sentence. A filing is not named by its ID, because an ID means nothing aloud. */
function pointSaid(title: string, r: CompanyReport): string {
  const ids = r.filings.map((f) => f.id).filter(Boolean).sort((a, b) => b.length - a.length), id = ids.find((x) => title.startsWith(`${x} `) || title.startsWith(`${x}: `))
  const words = (id ? (title[id.length] === ':' ? `In one filing,${title.slice(id.length + 1)}` : `One filing${title.slice(id.length)}`) : title).replace(/ \(row \d+\)/, '').replace(/\bFY (\d{4})-(\d{2})/g, '$1–$2')
  return ids.some((x) => ` ${words.replace(/[.,:;]/g, ' ')} `.includes(` ${x} `)) || /^Row \d/.test(words) || !short(words, 90) ? 'The report shows which filing, and why.' : `${words}.`
}

/** The business events a story can show. */
const EVENTS: Filing['kind'][] = ['allotment', 'loan-registered', 'loan-repaid', 'director-left', 'director-joined']
function phrase(f: Filing): string {
  const money = f.amount?.inr != null ? ` of ${formatInr(f.amount.inr)}` : ''
  switch (f.kind) {
    case 'allotment': return `a share allotment${money}`
    case 'loan-registered': return `a loan${money}`
    case 'loan-repaid': return `a loan repayment${money}`
    case 'director-left': return f.name && short(f.name) ? `${f.name} leaving as a director` : 'a director leaving'
    default: return f.name && short(f.name) ? `${f.name} joining as a director` : 'a director joining'
  }
}

/**
 * Chooses the scenes from what the report found. Nothing is calculated again here and nothing in the report changes: values
 * come from its trusted years, and every scene carries the claim, with its filings, that it rests on. The order follows the
 * record, so a company with a doubtful year, one with only losses and one with no accounts each get a different story.
 */
export function buildStory(r: CompanyReport): Story {
  if (r.filings.length === 0) return { ok: false, reason: 'This file has no filings, so there is no story to play.' }
  const scenes: Scene[] = []
  const add = ({ lines, ...s }: Omit<Scene, 'seconds' | 'aside' | 'key' | 'tone' | 'periods' | 'says' | 'proof'> & Partial<Scene> & { lines: Line[] }) => {
    const { aside = null, key = null } = s
    scenes.push({ tone: 'plain', periods: [], ...s, says: lines.map((l) => l.text), proof: lines.map((l) => l.claim), aside, key: key && s.caption.includes(key) ? key : null, seconds: time(count(`${s.caption} ${aside ?? ''}`)) })
  }
  const live = r.filings.filter((f) => f.status === 'active').sort(byDate)

  const withRevenue = trusted(r.years), profits = withProfit(r.years)
  const [lastRevenue, lastProfit] = [withRevenue.at(-1), profits.at(-1)]
  // Comparisons skip what may be a part-year, as the report's do.
  const full = withRevenue.filter((y) => !y.possiblyPartYear)
  const suspect = r.years.findLast((y) => y.state === 'suspect' && !!y.filing && y.revenue.ok)
  // The doubtful year interrupts the telling when the record ends soon after it. In a longer record the whole line is drawn first, with a break.
  const before = suspect ? full.filter((y) => y.fy < suspect.fy) : []
  const after = full.length - before.length
  const interrupts = !!suspect && before.length >= 2 && after >= 1 && after <= 2
  const path = interrupts ? before : full
  const slots = path.length >= 2 ? slotsOf(between(r.years, full[0]!.fy, full.at(-1)!.fy > (suspect?.fy ?? '') ? full.at(-1)!.fy : suspect!.fy), 'revenue') : null

  // The earliest document. Only its filing date is known, so that is what is said. An incorporation filed later than other
  // documents does not open the record, and one with no readable date cannot be said to.
  const dated = live.filter((f) => f.filed.iso), papers = live.find((f) => f.kind === 'incorporation')
  const start = papers?.filed.iso && papers.filed.iso === dated[0]?.filed.iso ? papers : undefined
  const first = start ?? dated[0] ?? papers ?? live[0]
  if (first) {
    const when = first.filed.iso ? formatDate(first.filed.iso) : null
    const what = first.kind === 'unknown' ? 'a document whose form is not recognised' : EVENTS.includes(first.kind) ? `the record of ${phrase(first)}` : `${/^[aeiou]/i.test(first.form) && first.kind !== 'accounts' ? 'an ' : first.kind === 'accounts' ? '' : 'a '}${lower(first.form)}${first.fy ? ` for FY ${first.fy}` : ''}`
    const directors = first.directors ?? [], names = joinList(directors)
    const document = plainClaim(r, 'The first document', `${first.form}${when ? `, filed ${when}` : ''}`, [first.id])
    const undated = plainClaim(r, 'Filing dates', 'No filing date can be read', [...new Set(live.map((f) => f.id))])
    const asked = question(r, full, profits)
    add({
      id: 'opening', chapter: 'The first document', key: when,
      caption: start ? `The record opens with the company’s incorporation, filed on ${when}.` : when ? `The earliest ${dated.length < live.length ? 'dated ' : ''}document here is ${what}, filed on ${when}.` : `No filing date here can be read. The first document listed is ${what}.`,
      aside: !start && papers?.filed.iso ? `The incorporation document was filed later, on ${formatDate(papers.filed.iso)}.` : start && directors.length ? (short(names, 60) ? `It names ${names} as ${directors.length === 1 ? 'director' : 'directors'}.` : `It names ${plural(directors.length, 'director')}.`) : null,
      lines: [{ text: asked.text, claim: asked.claim ?? document }, { claim: when ? document : undated, text: start ? `The company filed its incorporation papers in ${start.filed.iso!.slice(0, 4)}.` : when ? `The earliest ${dated.length < live.length ? 'dated ' : ''}filing here is from ${first.filed.iso!.slice(0, 4)}.` : 'None of the filing dates here can be read.' }],
      claim: !when ? undated : !start && papers?.filed.iso ? together(document, plainClaim(r, '', '', [papers.id])) : document,
      visual: { kind: 'opening', company: r.company, sheet: sheetOf(first, 'Filed') },
    })
  }

  const y0 = profits[0]
  if (y0 && y0 !== lastProfit && y0.profit.ok && y0.filing) {
    const v = y0.profit.value, earliest = r.years.find((y) => y.state === 'reported') === y0
    add({
      id: 'first-result', chapter: 'The first result', tone: v < 0 ? 'loss' : 'plain', periods: [y0.fy], key: formatInr(Math.abs(v)),
      caption: earliest ? `The first usable accounts, for FY ${y0.fy}, show ${outcome(v)}.` : `The first usable profit figure is for FY ${y0.fy}: ${outcome(v)}.`,
      aside: y0.revenue.ok ? `Revenue that year was ${formatInr(y0.revenue.value)}.${y0.possiblyPartYear ? ' It may not be a full year.' : ''}` : null,
      lines: [{ claim: profitClaim(y0), text: earliest ? `The first ${y0 === r.years[0] ? '' : 'usable '}accounts showed ${outcome(v)}.` : `The first usable profit figure is for ${fyName(y0.fy)}: ${outcome(v)}.` }, ...(y0.possiblyPartYear ? [{ text: 'They may not cover a full year.', claim: together(profitClaim(y0), ...partYear(r, y0)) }] : [])],
      claim: together(profitClaim(y0), ...partYear(r, y0)), visual: { kind: 'result', sheet: sheetOf(y0.filing, 'Profit'), fy: y0.fy, value: v },
    })
  }

  if (slots) {
    const [a, b] = [path[0]!, path.at(-1)!]
    const [from, to] = [amount(a.revenue)!, amount(b.revenue)!], c = changeBetween(a, b)
    const span = between(r.years, a.fy, b.fy), begins = path.length > 2 && Math.sign(amount(path[1]!.revenue)! - from) === Math.sign(to - from)
    add({
      id: 'revenue', chapter: 'Revenue', periods: path.map((y) => y.fy), key: formatInr(to),
      caption: from === to ? `Revenue was ${formatInr(from)} in both FY ${a.fy} and FY ${b.fy}.` : `Revenue ${to > from ? 'grew' : 'fell'} from ${formatInr(from)} in FY ${a.fy} to ${formatInr(to)} in FY ${b.fy}.`,
      aside: onTheWay(r, path),
      lines: [
        { claim: revenues('Revenue', from !== to && begins ? path.slice(0, 2) : [a, b]), text: from === to ? 'Revenue ended where it started.' : begins ? `Then revenue began to ${to > from ? 'climb' : 'fall'}.` : `Over these years, revenue ${to > from ? 'grew' : 'fell'}.` },
        { claim: revenues('Revenue', [a, b]), text: from === to ? `It was ${formatInr(from)} in both ${fyName(a.fy)} and ${fyName(b.fy)}.` : `From ${formatInr(from)} in ${fyName(a.fy)} to ${formatInr(to)} in ${fyName(b.fy)}.` },
        ...onTheWaySaid(r, path),
      ],
      claim: together({ ...revenueClaim(b, c), label: 'Revenue', supports: path.map(revenueIn) }, ...pointsAbout(r, 'unit', span.filter((y) => y.state === 'suspect')), ...pointsAbout(r, 'gap', span.filter((y) => y.state === 'gap'))),
      visual: { kind: 'trend', slots, upTo: b.fy, headed: interrupts },
    })
  }

  if (suspect && suspect.revenue.ok) {
    const finding = r.findings.find((f) => f.key === `unit-${suspect.fy}`)
    const left = r.years.filter((y) => y.state === 'suspect' && y !== suspect), others = left.length, alike = pointsAbout(r, 'unit', left)
    const claim = finding ? findingClaim(r, finding) : revenueClaim(suspect)
    const value = formatInr(suspect.revenue.value), beside = amount((before.at(-1) ?? withRevenue[0] ?? suspect).revenue) ?? 0, low = suspect.revenue.value < beside
    add({
      id: 'doubt', chapter: 'A figure in doubt', tone: 'doubt', periods: [suspect.fy], key: value,
      caption: `Revenue for FY ${suspect.fy} was filed as ${value}. The unit may be wrong.`,
      aside: `It stays as filed, and is left out of every growth comparison.${others ? ` So ${others === 1 ? 'is 1 other year' : `are ${others} other years`}.` : ''}`,
      lines: [
        ...['One filing raised a question.', `${low ? 'Just ' : ''}${value} in ${fyName(suspect.fy)}?`, 'The unit may be wrong. We left this year out of the comparison.'].map((text) => ({ text, claim })),
        ...(others ? [{ text: `${counted(others, 'other year is', 'other years are')} left out too.`, claim: together(alike[0] ?? claim, ...alike.slice(1)) }] : []),
      ],
      claim: together(claim, ...alike),
      visual: { kind: 'doubt', sheet: sheetOf(suspect.filing!, 'Revenue'), slots, upTo: path.at(-1)?.fy ?? '', headed: interrupts },
    })
  }

  // Profit year by year. A record interrupted by a doubtful year goes straight on to its latest accounts, unless they end in a loss.
  const lossAtEnd = !!lastProfit && (amount(lastProfit.profit) ?? 0) < 0
  // With revenue and profit ending in different years, the scene after this one names both.
  const sameYear = !lastRevenue || lastRevenue === lastProfit
  const showResults = profits.length >= 2 && sameYear && (!interrupts || lossAtEnd)
  if (showResults && lastProfit?.profit.ok) {
    const values = profits.map((y) => amount(y.profit)!), end = lastProfit.profit.value, losses = values.filter((v) => v < 0).length
    const caption = losses === values.length
      ? `Every usable year shows a loss${end < values[0]! ? `, from ${formatInr(-values[0]!)} in FY ${profits[0]!.fy} to ${formatInr(-end)} in FY ${lastProfit.fy}` : `. The latest, FY ${lastProfit.fy}, is ${formatInr(-end)}`}.`
      : losses === 0 ? `No usable year shows a loss. FY ${lastProfit.fy} shows ${outcome(end)}.`
        : lossAtEnd ? `The latest usable year, FY ${lastProfit.fy}, shows ${outcome(end)}.`
          : `${losses} of ${values.length} usable years show a loss. FY ${lastProfit.fy} shows ${outcome(end)}.`.replace(/^1 (.*?) show a loss/, '1 $1 shows a loss')
    const all: Claim = { label: 'Profit and loss', text: `${plural(profits.length, 'usable year')}, FY ${profits[0]!.fy} to FY ${lastProfit.fy}`, supports: profits.map(resultIn) }
    add({
      id: 'results', chapter: 'Profit and loss', tone: end < 0 ? 'loss' : 'plain', periods: profits.map((y) => y.fy), key: formatInr(Math.abs(end)), caption,
      aside: lastProfit.margin.ok && end !== 0 ? `That is ${formatPct(Math.abs(lastProfit.margin.value), false)} of that year’s revenue.` : null,
      lines: [{ claim: all, text: losses === values.length ? 'Every year with usable accounts shows a loss.' : losses ? `${COUNTS[losses] ?? losses} of ${(COUNTS[values.length] ?? `${values.length}`).toLowerCase()} usable years showed a loss.` : 'No year with usable accounts shows a loss.' },
      { claim: profitClaim(lastProfit), text: losses === values.length ? `The latest was ${formatInr(-end)}, in ${fyName(lastProfit.fy)}.` : `The latest accounts, for ${fyName(lastProfit.fy)}, show ${outcome(end)}.` }],
      claim: all,
      visual: { kind: 'results', slots: slotsOf(between(r.years, profits[0]!.fy, lastProfit.fy), 'profit') },
    })
  }

  // The latest figures, each from its own year, unless the scenes before have already ended on them.
  const revenueTold = !!slots && path.at(-1) === lastRevenue
  if ((lastRevenue && !revenueTold) || (lastProfit && !showResults)) {
    const rev = lastRevenue?.revenue.ok ? { fy: lastRevenue.fy, value: lastRevenue.revenue.value } : null
    const pro = lastProfit?.profit.ok ? { fy: lastProfit.fy, value: lastProfit.profit.value } : null
    const change = interrupts && rev ? revenueChange(r, rev.fy).shown : null
    const only = r.years.filter((y) => y.state === 'reported').length === 1
    const caption = rev && pro && rev.fy === pro.fy ? `${only ? `The only usable accounts, for FY ${rev.fy}, show` : `The latest usable accounts, for FY ${rev.fy}, show`} revenue of ${formatInr(rev.value)} and ${outcome(pro.value)}.`
      : rev && pro ? `The latest usable revenue is ${formatInr(rev.value)}, for FY ${rev.fy}. ${pro.fy > rev.fy ? `FY ${pro.fy} shows ${outcome(pro.value)}, with no usable revenue` : `The latest profit figure is for FY ${pro.fy}: ${outcome(pro.value)}`}.`
        : rev ? `Revenue for FY ${rev.fy} is ${formatInr(rev.value)}. The accounts give no usable profit.` : `FY ${pro!.fy} shows ${outcome(pro!.value)}. The accounts give no usable revenue.`
    const pct = change?.revenuePct.ok ? change.revenuePct.value : null, same = !!change && rev?.value === amount(r.years.find((y) => y.fy === change.from)!.revenue)
    const margin = lastProfit?.margin.ok && pro?.fy === rev?.fy && pro!.value !== 0 ? lastProfit.margin.value : null
    add({
      id: 'latest', chapter: 'The latest accounts', tone: pro && pro.value < 0 ? 'loss' : 'plain', periods: [...new Set([rev?.fy, pro?.fy, change?.from])].filter((fy) => !!fy) as string[],
      key: rev ? formatInr(rev.value) : formatInr(Math.abs(pro!.value)), caption,
      aside: change && pct !== null ? (Math.abs(pct) < 0.05 ? `Revenue is ${same ? '' : 'almost '}the same as in FY ${change.from}, ${plural(change.years, 'year')} earlier.` : `Revenue is ${formatPct(Math.abs(pct), false)} ${pct > 0 ? 'higher' : 'lower'} than in FY ${change.from}, ${plural(change.years, 'year')} earlier.`)
        : margin !== null ? `The ${margin < 0 ? 'loss' : 'profit'} is ${formatPct(Math.abs(margin), false)} of revenue.` : null,
      lines: latestSaid(rev, pro, pct, same, only, { revenue: lastRevenue ? revenueClaim(lastRevenue, change ?? undefined) : profitClaim(lastProfit!), profit: profitClaim(lastProfit ?? lastRevenue!) }),
      claim: {
        ...(lastRevenue ? revenueClaim(lastRevenue, change ?? undefined) : profitClaim(lastProfit!)), label: 'The latest accounts',
        supports: merged(...(lastRevenue ? [revenueClaim(lastRevenue, change ?? undefined)] : []), profitClaim(lastProfit ?? lastRevenue!)),
      },
      visual: { kind: 'latest', slots: interrupts ? slots : null, revenue: rev, profit: pro, compare: change && pct !== null ? { from: change.from, text: Math.abs(pct) < 0.05 ? (same ? 'Unchanged' : 'Almost unchanged') : formatPct(pct) } : null },
    })
  }

  // With no figure in doubt there is time for the next most serious point, or else for what else the record shows.
  const serious = r.findings.filter(isSerious)
  const point = suspect ? undefined : serious.find((f) => !f.key.startsWith('gap-')) ?? (slots ? undefined : serious[0])
  if (point) {
    const missing = point.key.startsWith('gap-')
    const subjects = missing ? [] : point.filingIds.slice(0, 2).flatMap((id) => rowFor(r, id) ?? [])
    add({
      id: 'question', chapter: 'A point to check', tone: 'doubt', caption: `${point.title}.`, aside: point.matters ?? point.treatment,
      lines: ['One point needs checking.', pointSaid(point.title, r)].map((text) => ({ text, claim: pointClaim(r, point) })), claim: pointClaim(r, point),
      visual: { kind: 'sheets', sheets: subjects.map((f) => sheetOf(f, f.kind === 'accounts' ? 'Financial year' : 'Filed')), doubt: true, missing: missing ? point.title : null },
    })
  } else if (!suspect) {
    const events = live.filter((f) => EVENTS.includes(f.kind))
    const money = events.filter((f) => !f.kind.startsWith('director')), people = events.filter((f) => f.kind.startsWith('director'))
    // Without accounts, the events are the story, so both kinds are told.
    for (const [id, chapter, group] of r.years.length ? [['events', 'Also on record', money.length ? money : people] as const] : [['money', 'Money', money] as const, ['people', 'Directors', people] as const]) {
      const shown = group.slice(-3)
      if (!shown.length) continue
      const claim = plainClaim(r, chapter, joinList(shown.map(phrase)), shown.map((f) => f.id))
      add({
        id, chapter, caption: `The filings ${r.years.length ? 'also ' : ''}record ${joinList(shown.map(phrase))}.`,
        aside: `${group.length > shown.length ? `These are the latest of ${group.length}. ` : ''}The dates are when each document was filed.`,
        lines: [{ text: `The filings ${r.years.length ? 'also ' : ''}record ${joinList(shown.map(phrase))}.`, claim }], claim,
        visual: { kind: 'sheets', sheets: shown.map((f) => sheetOf(f, 'Filed')), doubt: false, missing: null },
      })
    }
  }

  // One document and nothing else is a page of the report, not a story.
  if (scenes.length < 2) return { ok: false, reason: 'There is too little in these filings for a story. The report shows everything they hold.' }

  // A question about the filings in general rests on the ones the story goes on to show.
  const opening = scenes[0]!
  if (opening.id === 'opening' && !question(r, full, profits).claim) opening.proof[0] = plainClaim(r, 'The question', 'What these filings record', merged(...scenes.map((s) => s.claim)).map((s) => s.id))

  // Every filing behind each serious point, not only the first, because some points are about two filings together.
  const points: Claim = { label: 'Points to check', text: serious.map((f) => `${f.title}.`).join(' '), supports: merged(...serious.map((f) => { const c = pointClaim(r, f); return { ...c, supports: c.supports.map((s) => ({ id: s.id, role: `${f.title}. ${s.role}` })) } })) }
  const record = filingRecord(r)
  add({
    id: 'ending', chapter: 'The whole record', tone: serious.length ? 'doubt' : 'plain', key: serious.length ? plural(serious.length, 'serious point') : null,
    caption: serious.length ? `${plural(serious.length, 'serious point')} should be checked before relying on this record.`
      : r.findings.length ? 'No serious inconsistencies were found between these filings.' : 'No inconsistencies were found between these filings.',
    aside: [r.years.length === 0 && 'There are no accounts, so revenue and profit cannot be shown.', `${plural(record.counts.filings, 'filing')}${r.firstFiled && r.lastFiled ? (r.firstFiled === r.lastFiled ? `, filed on ${formatDate(r.firstFiled)}` : `, filed from ${formatDate(r.firstFiled)} to ${formatDate(r.lastFiled)}`) : ''}.`].filter(Boolean).join(' '),
    lines: [
      ...(r.years.length === 0 ? [{ text: 'There are no accounts here, so revenue and profit are not known.', claim: plainClaim(r, 'No accounts', 'None of these filings is a set of accounts', [...new Set(live.map((f) => f.id))]) }] : []),
      { claim: points, text: serious.length ? `${counted(serious.length, 'issue needs', 'issues need')} a closer look. ${record.marks.some((m) => m.look === 'doubt') ? 'Start with the filing marked in gold.' : 'The report explains what to check.'}`
        : 'We found no serious contradictions between these filings.' },
    ],
    claim: points,
    visual: { kind: 'record', marks: record.marks.map((m) => ({ id: m.id, year: m.year, tall: m.accounts, doubt: m.look === 'doubt' })) },
  })
  return { ok: true, scenes, seconds: Math.round(scenes.reduce((sum, s) => sum + s.seconds, 0) * 10) / 10 }
}
