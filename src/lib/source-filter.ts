import { compareNatural } from '@/lib/natural-sort'

/** Lightweight question metadata used for platform / attempted-test faceting. */
export interface QuestionSourceMeta {
  id: string
  chapterId: string
  platform: string | null
  testId: string | null
  testTitle: string | null
  questionSource: string | null
}

export interface SourceSelection {
  /** Single platform ("Testbook", "BYJU'S", ...). null means every platform. */
  platform: string | null
  /** Specific attempted tests. Empty means every test (within the platform). */
  testKeys: string[]
}

export const EMPTY_SOURCE_SELECTION: SourceSelection = { platform: null, testKeys: [] }

export interface SourceFacet {
  key: string
  label: string
  count: number
  platform: string
}

export interface SourceFacets {
  platforms: SourceFacet[]
  tests: SourceFacet[]
}

export function hasSourceSelection(selection?: SourceSelection | null): boolean {
  return Boolean(selection && (selection.platform || selection.testKeys.length > 0))
}

export function platformOf(row: QuestionSourceMeta): string {
  return row.platform?.trim() || row.questionSource?.trim() || 'Unknown platform'
}

export function testKeyOf(row: QuestionSourceMeta): string {
  return row.testId?.trim() || row.testTitle?.trim() || row.questionSource?.trim() || row.id
}

export function testLabelOf(row: QuestionSourceMeta): string {
  return row.testTitle?.trim() || row.testId?.trim() || row.questionSource?.trim() || 'Unknown test'
}

export function matchesQuestionSource(
  row: QuestionSourceMeta,
  selection?: SourceSelection | null,
): boolean {
  if (!hasSourceSelection(selection)) return true
  const selected = selection as SourceSelection
  if (selected.platform && platformOf(row) !== selected.platform) return false
  if (selected.testKeys.length > 0 && !selected.testKeys.includes(testKeyOf(row))) return false
  return true
}

export function matchingQuestionIds(
  rows: QuestionSourceMeta[],
  selection?: SourceSelection | null,
): Set<string> {
  return new Set(rows.filter((row) => matchesQuestionSource(row, selection)).map((row) => row.id))
}

export function buildSourceFacets(rows: QuestionSourceMeta[]): SourceFacets {
  const platformCounts = new Map<string, number>()
  const testCounts = new Map<string, SourceFacet>()

  for (const row of rows) {
    const platform = platformOf(row)
    platformCounts.set(platform, (platformCounts.get(platform) ?? 0) + 1)

    const key = testKeyOf(row)
    const existing = testCounts.get(key)
    if (existing) {
      existing.count++
    } else {
      testCounts.set(key, {
        key,
        label: testLabelOf(row),
        platform,
        count: 1,
      })
    }
  }

  return {
    platforms: Array.from(platformCounts, ([key, count]) => ({ key, label: key, platform: key, count }))
      .sort((a, b) => compareNatural(a.label, b.label)),
    tests: Array.from(testCounts.values())
      .sort((a, b) => compareNatural(a.platform, b.platform) || compareNatural(a.label, b.label)),
  }
}

export function describeSourceSelection(
  facets: SourceFacets,
  selection?: SourceSelection | null,
): string | null {
  if (!hasSourceSelection(selection)) return null
  const selected = selection as SourceSelection

  if (selected.testKeys.length === 1) {
    const test = facets.tests.find((t) => t.key === selected.testKeys[0])
    if (test) return test.label
  }
  if (selected.testKeys.length > 1) {
    return `${selected.testKeys.length} tests selected`
  }
  return selected.platform
}
