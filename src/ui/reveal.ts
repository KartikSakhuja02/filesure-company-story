import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { fragmentId } from './fragment'

/** Asks whatever holds a target to open. It is open by the time this returns, so the page can scroll to it at once. */
export const reveal = (id: string) => { dispatchEvent(new CustomEvent('reveal', { detail: id })) }

/** Opens a closed part of the page when something inside it, or the part itself, is asked for. */
export function useReveal(holds: (id: string) => boolean, open: (id: string) => void) {
  const now = useRef({ holds, open })
  now.current = { holds, open }
  useEffect(() => {
    const on = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (now.current.holds(id)) flushSync(() => now.current.open(id)) }
    addEventListener('reveal', on)
    return () => removeEventListener('reveal', on)
  }, [])
}

/** Every link within the page, and the Back button, opens its target first. The browser then scrolls there itself. */
export function useRevealingLinks() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]')
      if (!link) return
      const id = fragmentId(link.hash)
      reveal(id)
      // Once the browser has gone there, so does the keyboard. A finding or a year takes care of its own.
      setTimeout(() => { const to = document.getElementById(id); if (to?.matches('section')) to.querySelector<HTMLElement>('h1[tabindex], h2[tabindex]')?.focus({ preventScroll: true }) })
    }
    const onBack = () => reveal(fragmentId(location.hash))
    // Before the browser acts on the click.
    document.addEventListener('click', onClick, { capture: true })
    addEventListener('popstate', onBack)
    return () => { document.removeEventListener('click', onClick, { capture: true }); removeEventListener('popstate', onBack) }
  }, [])
}
