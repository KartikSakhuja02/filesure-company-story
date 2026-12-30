/** Roughly how wide a character is in the display serif, in ems. */
const width = (c: string) => (/[iljft.,'’()|!:;\- ]/.test(c) ? 0.27 : /[mwMW&@]/.test(c) ? 0.75 : /[A-Z0-9]/.test(c) ? 0.56 : c > '\u024f' ? 0.75 : 0.43)
const widthOf = (text: string) => [...text].reduce((sum, c) => sum + width(c), 0)

/** Kept together, so a line never breaks inside the legal form. */
const LEGAL = /\s+((?:\(\w+\)\s+)?(?:private|pvt\.?)\s+(?:limited|ltd\.?)|limited|ltd\.?|llp)$/i

export function legalName(name: string): { main: string; form: string | null } {
  const form = LEGAL.exec(name)
  return form && form.index > 0 ? { main: name.slice(0, form.index), form: form[1]!.replace(/\s+/g, ' ') } : { main: name, form: null }
}

/** The widest line, in ems, when a name is set in this many lines as evenly as it can be. */
export function longestLine(name: string, lines: number): number {
  const { main, form } = legalName(name.trim())
  const parts = [...main.split(/\s+/), ...(form ? [form] : [])].map(widthOf)
  const fits = (limit: number) => {
    let used = 1, at = 0
    for (const p of parts) {
      if (p > limit) return false
      if (at && at + 0.25 + p > limit) { used++; at = p } else at += (at ? 0.25 : 0) + p
    }
    return used <= lines
  }
  const total = parts.reduce((a, b) => a + b + 0.25, 0)
  let limit = Math.max(...parts)
  while (!fits(limit) && limit < total) limit += 0.1
  return Math.max(1, Math.round(limit * 100) / 100)
}
