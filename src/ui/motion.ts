import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export type Draw = 'done' | 'waiting' | 'drawing'

/**
 * Draws something once, when it first comes into view. It starts as 'done', so without motion, or if this
 * never runs, the finished state shows. Only lines and shapes may wait: text, values and links never do.
 */
export function useDrawOnce<T extends Element>(ms: number, seenWhen: IntersectionObserverInit = {}, still = false) {
  const ref = useRef<T>(null)
  const [draw, setDraw] = useState<Draw>('done')
  const options = useRef({ seenWhen, still })
  useLayoutEffect(() => {
    if (options.current.still || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return
    setDraw('waiting')
    const seen = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { seen.disconnect(); setDraw('drawing') } }, options.current.seenWhen)
    seen.observe(ref.current!)
    return () => seen.disconnect()
  }, [])
  // Afterwards it is still, so resizing or later changes never replay it.
  useEffect(() => {
    if (draw !== 'drawing') return
    const end = setTimeout(() => setDraw('done'), ms)
    return () => clearTimeout(end)
  }, [draw, ms])
  return { ref, draw }
}
