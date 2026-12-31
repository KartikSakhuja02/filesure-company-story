import type { CompanyReport, Filing, YearFigures } from '../pipeline'
import { trusted, withProfit } from '../pipeline/derive'
import { formatInr, formatPct, joinList } from '../pipeline/format'
import { isSerious } from '../pipeline/story'
import { mainCaveat } from './caveat'
import { changeClaim, ends, findingClaim, plainClaim, profitClaim, revenueClaim, type Claim, type Support } from './claims'
import { openingConclusion, revenueSentence } from './conclusion'
import { revenueChange } from './years'

const merge = (...lists: Support[][]): Support[] => [...lists.flat().reduce((m, s) => {
  const had = m.get(s.id)
  return m.set(s.id, had && !had.includes(s.role) ? `${had} ${s.role}` : s.role)
}, new Map<string, string>())].map(([id, role]) => ({ id, role }))
const fys = (years: { fy: string }[]) => `FY ${joinList(years.map((y) => y.fy))}`
const result = (v: number) => (v === 0 ? 'no profit or loss' : `a ${v < 0 ? 'loss' : 'profit'} of ${formatInr(Math.abs(v))}`)
const profitOf = (y: YearFigures) => (y.profit.ok ? y.profit.value : 0)
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const word = (n: number) => WORDS[n] ?? String(n)

/** One headline figure: its year, what it can fairly be compared with, and the filings behind both. */
export interface Headline { fy: string | null; value: number | null; note: string; claim: Claim | null }

/** The latest revenue that can be used. The years it is compared with are always named, however far apart they are. */
export function revenueHeadline(r: CompanyReport): Headline {
  const y = trusted(r.years).at(-1)
  if (!y?.revenue.ok) return { fy: null, value: null, note: r.years.length ? 'No usable revenue was filed' : 'No accounts in this file', claim: null }
  const change = revenueChange(r, y.fy), step = r.changes.find((c) => c.to === y.fy), before = step && r.years.find((x) => x.fy === step.from)
  // Revenue from zero, or below it, has no rate. The two amounts are still worth seeing together.
  if (step && !step.revenuePct.ok && before?.revenue.ok) return { fy: y.fy, value: y.revenue.value, note: `Compared with ${formatInr(before.revenue.value)} in FY ${before.fy}`, claim: revenueClaim(y) }
  return change.shown
    ? { fy: y.fy, value: y.revenue.value, note: `${change.text} ${change.note}`, claim: { ...revenueClaim(y, change.shown), working: changeClaim(r.years, change.shown).working } }
    : { fy: y.fy, value: y.revenue.value, note: step?.basePossiblyPartYear ? `No comparison, because ${change.note}` : change.note, claim: revenueClaim(y) }
}

/** The latest profit or loss that can be used, beside the one before it. No percentage, because one from or to a loss means nothing. */
export function profitHeadline(r: CompanyReport): Headline {
  const usable = withProfit(r.years), y = usable.at(-1), before = usable.at(-2)
  if (!y?.profit.ok) return { fy: null, value: null, note: r.years.length ? 'No usable profit was filed' : 'No accounts in this file', claim: null }
  const own = profitClaim(y)
  if (!before) return { fy: y.fy, value: y.profit.value, note: 'No earlier year to compare with', claim: own }
  return {
    fy: y.fy, value: y.profit.value, note: `Compared with ${result(profitOf(before))} in FY ${before.fy}${before.possiblyPartYear ? ', which may be a part-year' : ''}`,
    claim: { ...own, supports: merge(own.supports, before.profit.sources.map((id) => ({ id, role: `Shows ${result(profitOf(before))} in FY ${before.fy}, for comparison.` }))) },
  }
}

/** The latest year the headline figures come from, and any later one that had to be set aside. */
export function latestYear(r: CompanyReport): { fy: string | null; text: string; later: boolean } {
  const fy = [trusted(r.years).at(-1)?.fy, withProfit(r.years).at(-1)?.fy].filter((x) => x !== undefined).sort().at(-1) ?? null
  if (!fy) return { fy, later: false, text: r.years.length ? 'No usable accounts' : 'No accounts in this file' }
  const later = r.years.filter((y) => y.fy > fy), doubt = later.every((y) => y.state === 'suspect')
  return { fy, later: later.length > 0, text: `Latest usable year: FY ${fy}${later.length ? `. ${fys(later)} ${later.length === 1 ? 'is' : 'are'} later, but ${doubt ? 'in doubt' : 'not usable'}` : ''}` }
}

/** The pattern of profits and losses, as the end of a sentence. Speaks only of years whose profit can be used. */
function profitClause(r: CompanyReport): string {
  const usable = withProfit(r.years), losses = usable.filter((y) => profitOf(y) < 0), last = usable.at(-1)
  if (!last) return 'no usable profit figure was filed'
  const years = `${word(usable.length)} years with usable accounts`
  if (usable.length === 1) return `the only year with a usable profit figure, FY ${last.fy}, shows ${profitOf(last) < 0 ? 'a loss' : profitOf(last) === 0 ? 'neither a profit nor a loss' : 'a profit'}`
  if (losses.length === usable.length) return `the company reported a loss in ${usable.length === 2 ? 'both' : `all ${word(usable.length)}`} years with usable accounts`
  if (!losses.length) return `no loss appears in the ${years}`
  if (losses.at(-1) === last) return `the latest usable year shows a loss, ${losses.length === 1 ? 'the only one' : `one of ${word(losses.length)}`} in ${years}`
  return losses.length === 1 ? `the only loss in ${years} was in FY ${losses[0]!.fy}` : `the last of its ${word(losses.length)} reported losses was in FY ${losses.at(-1)!.fy}`
}

/** The one thing to know before relying on the figures. The most serious point comes first. */
function qualification(r: CompanyReport): { text: string; claims: Claim[] } {
  const serious = r.findings.filter(isSerious), first = mainCaveat(r)?.finding
  if (!first) return { text: 'No serious inconsistencies were found between these filings, which does not guarantee that they are complete or correct.', claims: [] }
  const same = serious.filter((f) => f.rule === first.rule), claims = same.map((f) => findingClaim(r, f))
  const suspects = r.years.filter((y) => y.state === 'suspect'), gaps = r.years.filter((y) => y.state === 'gap')
  // Without two years to measure between there is no comparison, so the sentence must not mention one.
  const from = ends(r) ? 'the growth comparison' : 'the figures above'
  switch (first.rule) {
    case 'Unit looks wrong': return { claims, text: `The ${fys(suspects)} accounts may state the wrong unit, so ${suspects.length === 1 ? 'that year is' : 'those years are'} left out of ${from} until ${suspects.length === 1 ? 'it is' : 'they are'} checked.` }
    case 'Gap in financial reporting data': return { claims, text: `No accounts are labelled ${fys(gaps)}, so revenue and profit for ${gaps.length === 1 ? 'that year are' : 'those years are'} unknown rather than zero.` }
    case 'Revised filing': return { claims, text: `${same.length === 1 ? 'One set of figures was' : `${upper(word(same.length))} sets of figures were`} later revised, and only the latest version is used here.` }
    case 'Unreadable row': return { claims, text: `${upper(word(same.length))} ${same.length === 1 ? 'row in the file cannot be read and is' : 'rows in the file cannot be read and are'} left out of every figure.` }
    case 'Same ID, different content': case 'Competing filings': return { claims, text: 'Some filings contradict each other and neither version can be preferred, so none of them is used in these figures.' }
    case 'Filing dates out of sequence': return { claims, text: 'A loan repayment was filed before the registration of a matching loan, so what was borrowed or is still owed is unclear.' }
    case 'Amount unusable': return { claims, text: 'Some filed amounts cannot be used, so they are shown as unavailable rather than counted as zero.' }
    case 'Financial year unreadable': return { claims, text: 'Some filings do not say which financial year they cover, so they are left out of the yearly figures.' }
    default: return { claims, text: `${first.title}, which should be checked before relying on these figures.` }
  }
}
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The company in two sentences: how its figures have moved, then the most important reason for care. Every filing behind either is cited. */
export function brief(r: CompanyReport): { lead: string; care: string; claim: Claim } | null {
  const base = openingConclusion(r)
  if (!base) return null
  const usable = trusted(r.years), profits = withProfit(r.years)
  const clause = profitClause(r), opening = revenueSentence(r)
  const lead = !r.years.length ? opening
    : usable.length === 1 && profits.length === 1 && usable[0] === profits[0] ? `FY ${usable[0]!.fy} is the only year with usable accounts and it shows ${profitOf(usable[0]!) < 0 ? 'a loss' : profitOf(usable[0]!) === 0 ? 'neither a profit nor a loss' : 'a profit'}, so no trend can be judged yet.`
      // A sentence that already explains why there is no rate is left whole.
      : /\. |cannot|no usable/.test(opening) ? `${opening} ${upper(clause)}.` : `${opening.replace(/\.$/, '')}, and ${clause}.`
  const care = qualification(r), text = `${lead} ${care.text}`
  return { lead, care: care.text, claim: { ...base.claim, label: 'Summary', text, supports: merge(base.claim.supports, ...care.claims.map((c) => c.supports)) } }
}

export interface Milestone { filing: Filing; year: string; text: string; loss: boolean; claim: Claim }

/** At most five filings that mark the company's history, in filing order. The timeline has every one. Nothing is said of when events happened, only when they were filed. */
export function milestones(r: CompanyReport): Milestone[] {
  const live = r.filings.filter((f) => f.status === 'active' && f.filed.iso)
  const most = (kind: Filing['kind']) => live.filter((f) => f.kind === kind && f.amount?.inr != null).sort((a, b) => b.amount!.inr! - a.amount!.inr!)[0]
  const usable = r.years.filter((y) => y.state === 'reported' && y.filing?.filed.iso), losses = usable.filter((y) => y.profit.ok && y.profit.value < 0)
  const accounts = (y: YearFigures | undefined, name: string) => y && { filing: y.filing!, text: `${name}: ${y.profit.ok ? `${y.profit.value === 0 ? 'no profit or loss' : result(profitOf(y)).slice(2)} in ` : ''}FY ${y.fy}`, loss: profitOf(y) < 0 }
  const plain = (f: Filing | undefined, text: string) => f && { filing: f, text, loss: false }
  const [start, raised, loan] = [live.find((f) => f.kind === 'incorporation'), most('allotment'), most('loan-registered')]
  const move = live.filter((f) => (f.kind === 'director-joined' || f.kind === 'director-left') && f.name).sort((a, b) => a.filed.iso!.localeCompare(b.filed.iso!)).at(-1)
  const picked = [
    plain(start, 'Incorporation filed'),
    accounts(usable.at(-1), 'Latest usable accounts'),
    usable.length > 1 ? accounts(usable[0], 'First usable accounts') : undefined,
    accounts(losses.at(-1), 'Last year with a loss'),
    plain(raised, `Share issue raising ${formatInr(raised?.amount?.inr ?? 0)}`),
    plain(loan, `Loan of ${formatInr(loan?.amount?.inr ?? 0)} registered`),
    plain(move, `Director ${move?.kind === 'director-left' ? 'departure' : 'appointment'} filed`),
  ].filter((m) => !!m)
  const own = picked.filter((m, i) => picked.findIndex((x) => x.filing.id === m.filing.id) === i).slice(0, 5)
  return own.sort((a, b) => a.filing.filed.iso!.localeCompare(b.filing.filed.iso!)).map((m) => ({ ...m, year: m.filing.filed.iso!.slice(0, 4), claim: plainClaim(r, 'Milestone', m.text, [m.filing.id]) }))
}

/** "an ₹8 lakh loss", but "a ₹12 lakh loss": the article follows the number as it is said. */
const article = (amount: string) => (/^₹(?:8|(?:11|18)(?!\d))/.test(amount) ? 'an' : 'a')
const sized = (v: number) => { const amount = formatInr(Math.abs(v)); return `${article(amount)} ${amount} ${v < 0 ? 'loss' : 'profit'}` }
const percent = (v: number) => `${formatPct(Math.abs(v), false).replace(/\.0%$/, '%')}`
const bySize = (from: number, to: number) => {
  const change = (to / from - 1) * 100
  if (change === 0) return 'was unchanged'
  if (percent(change) === '0%') return 'was almost unchanged'
  return change >= 200 ? `rose to ${(to / from).toFixed(1).replace(/\.0$/, '')} times as much` : `${change > 0 ? 'rose' : 'fell'} ${percent(change)}`
}
function revenueMove(a: number, b: number): string {
  if (a === b) return a === 0 ? 'revenue stayed at zero' : 'revenue was unchanged'
  if (a > 0 && b > 0) return `revenue ${bySize(a, b)}`
  // From zero or below there is no meaningful rate.
  return `revenue went from ${a === 0 ? 'zero' : formatInr(a)} to ${b === 0 ? 'zero' : formatInr(b)}`
}
function profitMove(a: number, b: number): string {
  if (a === 0 && b === 0) return 'there was again no profit or loss'
  if (a === 0) return `there was ${sized(b)}, after breaking even`
  if (b === 0) return `${sized(a)} became neither a profit nor a loss`
  if (a > 0 !== b > 0) return `${sized(a)} became ${sized(b)}`
  if (a < 0) return a === b ? 'the loss was unchanged' : `the loss ${b < a ? 'grew' : 'narrowed'} from ${formatInr(-a)} to ${formatInr(-b)}`
  const ratio = b / a
  return ratio >= 1.85 && ratio < 1.98 ? 'profit nearly doubled' : ratio >= 1.98 && ratio <= 2.02 ? 'profit doubled' : `profit ${bySize(a, b)}`
}

export interface Takeaway { text: string; claim: Claim | null }

/**
 * What changed in the latest usable year, with one period. That year is the later of the two headline figures' years, so an older
 * revenue is never described beside a newer profit or loss. Only what that year gives is compared, and what it lacks is said.
 * A year that cannot be used is passed over, never guessed at. The claim holds every filing behind the figures on the overview.
 */
export function takeaway(r: CompanyReport): Takeaway {
  const [revenues, profits] = [trusted(r.years), withProfit(r.years)], revenue = revenues.at(-1), profit = profits.at(-1)
  const y = !revenue || (profit && profit.fy > revenue.fy) ? profit : revenue
  if (!y) return { text: r.years.length ? 'The accounts in this file give no revenue or profit that can be used.' : 'This file has no accounts, so there is no revenue or profit to show.', claim: null }
  const inRevenue = revenue === y, inProfit = profit === y
  const earlier = (inRevenue ? revenues.at(-2) : undefined) ?? (inProfit ? profits.at(-2) : undefined)
  const measures = joinList([inRevenue && 'revenue', inProfit && 'profit'].filter((m) => m !== false)), older = r.years.some((x) => x.fy < y.fy && (revenues.includes(x) || profits.includes(x)))
  const before = earlier && !earlier.possiblyPartYear ? earlier : undefined
  const said: string[] = []
  if (before) {
    const [a, b] = [before.revenue.ok ? before.revenue.value : null, before.profit.ok ? before.profit.value : null]
    const moves = [
      inRevenue && y.revenue.ok && a !== null ? { up: Math.sign(y.revenue.value - a), text: revenueMove(a, y.revenue.value) } : null,
      // Alone, a profit is given as its two amounts, because no revenue gives its size.
      inProfit && y.profit.ok && b !== null ? { up: Math.sign(y.profit.value - b), text: !inRevenue && b > 0 && y.profit.value > 0 && b !== y.profit.value ? `profit ${y.profit.value > b ? 'rose' : 'fell'} from ${formatInr(b)} to ${formatInr(y.profit.value)}` : profitMove(b, y.profit.value) } : null,
    ].filter((m) => m !== null)
    said.push(`Compared with FY ${before.fy}, ${moves.map((m) => m.text).join(moves.length > 1 && moves[0]!.up * moves[1]!.up < 0 ? ', but ' : ' and ')}.`)
    if (inRevenue && a === null) said.push(`FY ${before.fy} gives no revenue to compare.`)
    if (inProfit && b === null) said.push(`FY ${before.fy} gives no profit to compare.`)
  } else if (earlier) said.push(`FY ${earlier.fy} may cover only part of a year, so ${measures} ${inRevenue && inProfit ? 'have' : 'has'} no fair comparison.`)
  else said.push(older ? `There is no earlier ${measures} to compare with.` : 'There is no earlier usable year to compare with.')
  if (!inRevenue) said.push(`Revenue for FY ${y.fy} is unavailable.`)
  const text = said.join(' ')
  const [now, own] = [revenueHeadline(r), profitHeadline(r)], step = before && inRevenue ? r.changes.find((c) => c.to === y.fy && c.from === before.fy) : undefined
  const role = (x: YearFigures) => [x.revenue.ok && `revenue of ${formatInr(x.revenue.value)}`, x.profit.ok && (x.profit.value === 0 ? 'neither a profit nor a loss' : result(x.profit.value))].filter(Boolean).join(' and ')
  const cited = [...new Set([y, revenue, profit, before])].filter((x) => x !== undefined)
  return {
    text,
    claim: {
      label: 'Overview', text: [now.fy && `Revenue ${formatInr(now.value!)} in FY ${now.fy}.`, own.fy && `${own.value! < 0 ? 'Loss' : 'Profit'} ${formatInr(own.value!)} in FY ${own.fy}.`, text].filter(Boolean).join(' '),
      working: step?.revenuePct.ok ? changeClaim(r.years, step).working : undefined,
      supports: merge(...cited.map((x) => [...new Set([...x.revenue.sources, ...x.profit.sources])].map((id) => ({ id, role: `Shows ${role(x)} for FY ${x.fy}${x === before ? ', for comparison' : ''}.` })))),
    },
  }
}

/** The one filing problem that most affects the figures, as a few words and what it means. Null when nothing serious was found. */
export function warning(r: CompanyReport): { head: string; text: string } | null {
  const first = mainCaveat(r)?.finding
  if (!first) return null
  const count = r.findings.filter((f) => isSerious(f) && f.rule === first.rule).length
  const suspects = r.years.filter((y) => y.state === 'suspect'), gaps = r.years.filter((y) => y.state === 'gap')
  switch (first.rule) {
    case 'Unit looks wrong': return { head: `${fys(suspects)} excluded.`, text: 'The accounts may use the wrong unit.' }
    case 'Gap in financial reporting data': return { head: `${fys(gaps)} missing.`, text: `No accounts are labelled for ${gaps.length === 1 ? 'that year' : 'those years'}.` }
    case 'Revised filing': return { head: 'Accounts revised.', text: 'Only the latest version is used here.' }
    case 'Unreadable row': return { head: `${upper(word(count))} ${count === 1 ? 'row' : 'rows'} unreadable.`, text: `${count === 1 ? 'It is' : 'They are'} left out of every figure.` }
    case 'Same ID, different content': case 'Competing filings': return { head: 'Conflicting filings.', text: 'Neither version is used in these figures.' }
    case 'Filing dates out of sequence': return { head: 'Loan filings out of order.', text: 'A repayment was filed before the loan was registered.' }
    case 'Amount unusable': return { head: 'Some amounts unusable.', text: 'They are shown as unavailable, not as zero.' }
    case 'Financial year unreadable': return { head: 'Financial year unclear.', text: 'Those filings are left out of the yearly figures.' }
    default: return { head: `${first.title}.`, text: 'Check this before relying on the figures.' }
  }
}
