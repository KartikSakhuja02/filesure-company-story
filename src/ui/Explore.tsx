import { useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Chevron } from './common'
import { useReveal } from './reveal'

export interface Panel { id: string; title: string; about: string; body: ReactNode }

/** The panel that holds a link's target. Findings and years are listed inside theirs. */
const holder = (panels: Panel[], id: string) => (id === 'years' ? 'yearly-figures' : id.startsWith('finding-') ? 'checks' : id.startsWith('filed-') ? 'timeline' : panels.find((p) => p.id === id)?.id)

/**
 * The detail, out of sight until it is asked for. One part shows at a time, so the page stays short, and any link, search or story
 * that leads into a part opens it first. "Show everything" lays the whole report out, to read through, print or search with the browser.
 */
export function Explore({ panels }: { panels: Panel[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const [asked, setAsked] = useState(false)
  const all = open === 'all'
  const bring = (id: string) => { setAsked(true); setOpen((was) => (was === 'all' ? was : holder(panels, id) ?? was)) }
  useReveal((id) => id === 'report' || !!holder(panels, id), bring)
  return (
    <section id="report" aria-labelledby="explore-title" data-explore hidden={!asked && open === null}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
        <h2 id="explore-title" tabIndex={-1} data-landing className="font-serif text-second">Full report</h2>
        <button type="button" data-show-all aria-pressed={all} onClick={() => flushSync(() => setOpen(all ? null : 'all'))} className="touch min-h-9 text-data font-medium underline decoration-control underline-offset-4 hover:decoration-ink">{all ? 'Hide everything' : 'Show everything'}</button>
      </div>
      <ul data-parts>
        {panels.map((p) => {
          const on = all || open === p.id
          return (
            <li key={p.id}>
              <button type="button" data-part={p.id} aria-expanded={on} aria-controls={`part-${p.id}`} onClick={() => setOpen(!all && on ? null : p.id)}>
                <span><strong>{p.title}</strong><small>{p.about}</small></span><Chevron open={on} size={18} />
              </button>
            </li>
          )
        })}
      </ul>
      {panels.map((p) => <div key={p.id} id={`part-${p.id}`} data-panel hidden={!all && open !== p.id}>{p.body}</div>)}
      <p className="mt-10"><a href="#overview" className="touch inline-flex min-h-9 items-center text-data font-medium text-evidence underline decoration-evidence/50 underline-offset-4 hover:decoration-evidence">Back to the overview</a></p>
    </section>
  )
}
