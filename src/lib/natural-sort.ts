/**
 * Human-friendly string comparison: "Mock 2" sorts before "Mock 10".
 * Used by both the source filter and the session navigation sort.
 */
export function compareNatural(a?: string | null, b?: string | null): number {
  const left = (a ?? '').trim()
  const right = (b ?? '').trim()

  if (!left && !right) return 0
  if (!left) return 1
  if (!right) return -1

  return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' })
}
