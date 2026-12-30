import { Children, type ReactNode } from 'react'
import type { CompanyReport } from '../pipeline'
import { filedOn, formatDate, formatInr, formatInrExact, plural } from '../pipeline/format'
import { perShareWorking, personClaim, plainClaim, rowFor, type Claim } from './claims'
import { Sources } from './common'

export function People({ report: r }: { report: CompanyReport }) {
  const start = r.filings.find((f) => f.kind === 'incorporation' && f.status === 'active')
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-12 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
      <div className="flex flex-col gap-10">
        <Ledger title="Directors" note="What these filings record. They do not confirm who is a director today.">
          {r.directors.map((d) => <Row key={d.name} text={d.name} sub={roleText(r, d.sources)} claim={personClaim(r, d.name, d.sources, false)} />)}
          {r.formerDirectors.map((d) => <Row key={`${d.name}-${d.sources.at(-1)}`} text={d.name} sub={roleText(r, d.sources)} claim={personClaim(r, d.name, d.sources, true)} />)}
        </Ledger>
        <Ledger title="Shareholders" note="Counts from annual returns. The filings do not name shareholders or say what they own.">
          {r.shareholders.map((s) => <Row key={s.source} text={plural(s.count, 'shareholder')} sub={`FY ${s.fy}`} claim={plainClaim(r, 'Shareholders', `${plural(s.count, 'shareholder')} in FY ${s.fy}`, [s.source])} />)}
        </Ledger>
      </div>
      <div className="flex flex-col gap-10">
        <Ledger title="Capital" note="Face value is not given, so ownership and paid-up capital cannot be worked out.">
          {start?.amount?.inr != null && <Row text={formatInr(start.amount.inr)} sub="Capital stated in the incorporation filing" claim={plainClaim(r, 'Capital', `${formatInr(start.amount.inr)} stated in the incorporation filing`, [start.id])} />}
          {r.allotments.map(({ filing: f, perShare }) => (
            <Row key={f.row} text={f.amount?.inr != null ? `${formatInr(f.amount.inr)} raised` : 'Amount not readable'} claim={plainClaim(r, 'Capital', `${f.amount?.inr != null ? formatInr(f.amount.inr) : 'An unreadable amount'} raised by a share allotment`, [f.id], perShareWorking(f, perShare))}
              sub={`${f.shares?.toLocaleString('en-IN') ?? 'Unknown number of'} shares${perShare.ok ? `, ${formatInrExact(perShare.value)} each on average` : ''}. ${filedOn(f.filed.iso)}`} />
          ))}
        </Ledger>
        <Ledger title="Loans" note="Filing dates only. Transaction dates are not in the records.">
          {r.loans.map((l, i) => {
            const main = l.registered ?? l.repayments[0]!
            return (
              <Row key={i} text={`${main.amount?.inr != null ? formatInr(main.amount.inr) : 'Amount not readable'}, ${l.lender}`} sub={l.summary}
                doubt={l.state === 'out-of-sequence' || l.state === 'undetermined'}
                claim={plainClaim(r, `Loan, ${l.lender}`, l.summary, [l.registered, ...l.repayments].flatMap((f) => (f ? [f.id] : [])))} />
            )
          })}
        </Ledger>
      </div>
    </div>
  )
}

/** What each filing records about a director, in order: "Named in the incorporation filing, 11 Jul 2016. Departure filed 2 Dec 2020." */
function roleText(r: CompanyReport, sources: string[]): string {
  return sources.flatMap((id) => {
    const f = rowFor(r, id)
    if (!f) return []
    const what = f.kind === 'incorporation' ? 'Named in the incorporation filing,' : f.kind === 'director-left' ? 'Departure filed' : 'Appointment filed'
    return f.filed.iso ? `${what} ${formatDate(f.filed.iso)}.` : `${what.replace(/,$/, '')}, date not readable.`
  }).join(' ')
}

function Ledger({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="font-serif text-item">{title}</h3>
      <p className="mt-1 text-note text-pretty text-muted">{note}</p>
      <div className="mt-3 border-y border-line">
        {Children.toArray(children).length ? <ul className="divide-y divide-line">{children}</ul> : <p className="py-3 text-data">Nothing filed.</p>}
      </div>
    </div>
  )
}

function Row({ text, sub, claim, doubt }: { text: string; sub?: string; claim: Claim; doubt?: boolean }) {
  return (
    <li data-claim-area className="beside items-start py-2.5">
      <span className="pt-1 font-medium"><span data-claim>{text}</span>{sub && <span data-claim className={`block text-data font-normal text-pretty ${doubt ? 'text-doubt' : 'text-muted'}`}>{sub}</span>}</span>
      <span><Sources claim={claim} /></span>
    </li>
  )
}
