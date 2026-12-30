import { ArrowRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { CompanyReport } from '../pipeline'
import { trusted, withProfit } from '../pipeline/derive'
import { filedRange, formatInr, formatPct, plural } from '../pipeline/format'
import { isSerious } from '../pipeline/story'
import { changeClaim, findingClaim, profitClaim, profitName, revenueClaim } from './claims'
import { GroupedSources, PointLink, Prose, Sources } from './common'
import { filingRecord } from './filings'
import { FilingStrip } from './FilingStrip'
import { hangLines, type Hang } from './hang'
import { legalName, longestLine } from './names'
import { amountParts, mainCaveat } from './caveat'
import { openingConclusion } from './conclusion'
import { revenueChange } from './years'

/**
 * The company, its filings and the facts that hang from them. The facts come first in the page, so a phone or a
 * screen reader meets them before the whole record. On wide screens the strip is drawn above them.
 */
export function Opening({ report: r, file, onRestore }: { report: CompanyReport; file: string | null; onRestore: () => void }) {
  // Accounts can give one figure and not the other, so each has its own latest year. Where one was never usable, it points to the year of the other.
  const [lastRevenue, lastProfit] = [trusted(r.years).at(-1), withProfit(r.years).at(-1)]
  const [revenueYear, profitYear] = [lastRevenue ?? lastProfit, lastProfit ?? lastRevenue]
  const change = (revenueYear && revenueChange(r, revenueYear.fy).shown) ?? undefined
  const serious = r.findings.filter(isSerious).length
  const conclusion = openingConclusion(r)
  const caveat = mainCaveat(r)
  const record = useMemo(() => filingRecord(r), [r])
  const name = legalName(r.company)
  // The lines of the opening are drawn once per visit, in under 600ms. Every word and figure is there from the first frame.
  const [opening, setOpening] = useState(true)
  useEffect(() => { const end = setTimeout(() => setOpening(false), 700); return () => clearTimeout(end) }, [])

  const area = useRef<HTMLDivElement>(null)
  const from = lastRevenue?.revenue.sources[0] ?? null
  const lines = useHangLines(area, caveat?.id ?? null, from)
  const revenue = amountParts(lastRevenue?.revenue.ok ? formatInr(lastRevenue.revenue.value) : 'Not available')
  // A margin belongs to the profit's own accounts. Beside revenue from another year, it says which year's revenue it means.
  const margin = profitYear?.margin.ok ? `${formatPct(profitYear.margin.value, false)} of ${profitYear === revenueYear ? '' : `FY ${profitYear.fy} `}revenue` : undefined

  return (
    <section aria-labelledby="company" data-opening={opening || undefined} className="board">
      <div ref={area} className="wide relative">
        <div data-cover>
          <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 border-b border-line pb-2 text-note sm:pb-3 sm:text-data">
            {file === null
              ? r.sourceNote && <p role="note"><strong className="font-semibold">Sample data.</strong> The source file states: “{r.sourceNote}”</p>
              : (
                <div data-source className="flex min-w-0 flex-wrap items-baseline gap-x-4">
                  <p role="note" className="min-w-0"><strong className="font-semibold">Uploaded data</strong> · <span className="wrap-anywhere">{file}</span>{r.sourceNote && <span className="line-clamp-2">The file states: “{r.sourceNote}”</span>}</p>
                  <button type="button" onClick={onRestore} className="touch min-h-6 font-medium text-evidence underline decoration-evidence/50 underline-offset-4 hover:decoration-evidence">Restore sample company</button>
                </div>
              )}
            <p className="text-muted tabular-nums max-sm:hidden">{filedRange(r.firstFiled, r.lastFiled)} {r.firstFiled && <span className="max-lg:hidden">(filing dates)</span>}</p>
          </div>

          <h1 id="company" tabIndex={-1} data-landing style={{ '--one': longestLine(r.company, 1), '--two': longestLine(r.company, 2), '--three': longestLine(r.company, 3) } as CSSProperties}>
            {name.main}{name.form && <> <span className="whitespace-nowrap">{name.form}</span></>}
          </h1>

          <div data-facts>
            <dl data-headline>
              <div data-fact="revenue" data-hang="latest" data-claim-area>
                <dt>{revenueYear ? `Revenue, FY ${revenueYear.fy}` : 'Revenue'}</dt>
                <dd data-figure style={{ '--digits': revenue.number.length } as CSSProperties}><span data-claim>{revenue.number}{revenue.scale && <small> {revenue.scale}</small>}</span></dd>
                <dd data-note>
                  {change?.revenuePct.ok && <span>{formatPct(change.revenuePct.value)} <span className="max-sm:hidden">over {plural(change.years, 'year')}, </span>from FY {change.from}</span>}
                  {revenueYear && <Sources claim={{ ...revenueClaim(revenueYear, change), working: change && changeClaim(r.years, change).working }} />}
                </dd>
              </div>
              <Fact name="profit" label={profitYear ? `${profitName(profitYear)} as filed, FY ${profitYear.fy}` : 'Profit as filed'} value={profitYear?.profit.ok ? formatInr(profitYear.profit.value) : 'Not available'}
                loss={profitYear?.profit.ok && profitYear.profit.value < 0} note={margin}>
                {profitYear && <Sources claim={profitClaim(profitYear)} />}
              </Fact>
            </dl>

            {caveat && (
              <div data-fact="caveat" data-hang="doubt" data-claim-area>
                <h2>{caveat.heading}</h2>
                {caveat.value && <p data-value className="font-serif text-doubtful"><span data-claim>{caveat.value}</span></p>}
                {caveat.label && <p className="text-data sm:mt-1">{caveat.label}</p>}
                <p className="mt-0.5 text-data text-pretty sm:mt-1.5" data-claim={caveat.value ? undefined : ''}><Prose text={caveat.text} /></p>
                <p className="flex flex-wrap items-center gap-x-4 sm:mt-1"><Sources claim={findingClaim(r, caveat.finding)} only={caveat.id ? [caveat.id] : undefined} /><PointLink finding={caveat.finding}>Why it is flagged</PointLink></p>
              </div>
            )}

            {conclusion && (
              <div data-fact="conclusion" data-claim-area>
                <p data-claim className="font-serif text-conclusion text-pretty"><Prose text={conclusion.lead} /></p>
                {conclusion.rest && <p data-claim className="mt-1.5 leading-6 text-pretty lg:mt-3">{conclusion.rest}</p>}
                <p className="flex flex-wrap items-center gap-x-6 sm:mt-1 lg:mt-3">
                  {serious > 0 ? <a href="#checks" className="touch inline-flex min-h-8 items-center gap-1.5 font-medium text-doubt underline decoration-doubt/50 underline-offset-4 hover:decoration-doubt">Review {plural(serious, 'important finding')}<ArrowRight size={16} aria-hidden /></a>
                    : <span className="text-data text-muted">No serious inconsistencies were found between these filings.</span>}
                  <GroupedSources claim={conclusion.claim} />
                </p>
              </div>
            )}
          </div>

          <div data-record><FilingStrip report={r} record={record} /></div>
        </div>

        <svg aria-hidden data-hang-lines className="pointer-events-none absolute inset-0 size-full max-lg:hidden">
          {lines.latest && <path d={lines.latest.d} data-hang-line="latest" style={{ '--length': lines.latest.length } as CSSProperties} />}
          {lines.doubt && <path d={lines.doubt.d} data-hang-line="doubt" style={{ '--length': lines.doubt.length } as CSSProperties} />}
        </svg>
      </div>
    </section>
  )
}

function Fact({ name, label, value, note, loss, children }: { name: string; label: string; value: string; note?: string; loss?: boolean; children: ReactNode }) {
  return (
    <div data-fact={name} data-claim-area>
      <dt>{label}</dt>
      <dd data-second className={loss ? 'text-loss' : ''}><span data-claim className={loss ? 'text-loss' : ''}>{value}</span></dd>
      <dd data-note>{note && <span>{note}</span>}{children}</dd>
    </div>
  )
}

/** Measures where the marks and their facts are, so the lines always meet both. None on narrow screens, or when the strip scrolls. */
function useHangLines(area: { current: HTMLDivElement | null }, doubtId: string | null, latestId: string | null) {
  const [lines, setLines] = useState<ReturnType<typeof hangLines>>({ doubt: null, latest: null })
  useLayoutEffect(() => {
    const root = area.current!
    const measure = () => {
      const from = root.getBoundingClientRect()
      const scroller = root.querySelector('[data-scroller]')
      const hang = (id: string | null, name: string): Hang | null => {
        const mark = [...root.querySelectorAll<HTMLElement>('[data-mark]')].find((e) => e.dataset.mark === id)
        // The doubtful fact has a rule along its top, 2px thick. Its line runs into the middle of that.
        const fact = root.querySelector(`[data-hang="${name}"]`)?.getBoundingClientRect()
        if (!mark || !fact) return null
        // The latest figure is set to the right of a wider column, so its line runs to the words, not to the column's empty side.
        const words = document.createRange()
        words.selectNodeContents(root.querySelector(`[data-hang="${name}"] dt`) ?? root)
        const left = name === 'latest' ? Math.max(fact.left, words.getBoundingClientRect().left) : fact.left
        const bar = mark.querySelector('[data-bar] > i')!.getBoundingClientRect()
        // Below the year where the mark has one under it, otherwise below its ID.
        const first = mark === mark.parentElement!.firstElementChild
        const foot = (first ? mark.closest('[data-year]')! : mark).getBoundingClientRect().bottom
        return { x: bar.left + bar.width / 2 - from.left, y: foot + 6 - from.top, block: { left: left - from.left, right: fact.right - from.left, top: (name === 'doubt' ? Math.round(fact.top) + 1 : fact.top) - from.top } }
      }
      const fits = scroller && !scroller.closest('[data-scrolls]') && matchMedia('(width >= 64rem)').matches
      const next = fits ? hangLines(hang(doubtId, 'doubt'), hang(latestId, 'latest')) : { doubt: null, latest: null }
      setLines((was) => (was.doubt?.d === next.doubt?.d && was.latest?.d === next.latest?.d ? was : next))
    }
    measure()
    const sized = new ResizeObserver(measure)
    // Fonts arriving can move a fact without resizing the whole opening.
    for (const e of [root, ...root.querySelectorAll('[data-hang], [data-record], h1')]) sized.observe(e)
    return () => sized.disconnect()
  }, [area, doubtId, latestId])
  return lines
}
