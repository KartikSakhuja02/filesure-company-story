/** The ID in a URL fragment. A badly encoded one is returned as written, so it matches nothing instead of throwing. */
export function fragmentId(hash: string): string {
  const id = hash.replace(/^#/, '')
  try {
    return decodeURIComponent(id)
  } catch {
    return id
  }
}
