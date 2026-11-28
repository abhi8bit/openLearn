'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Filter, Loader2, Search } from 'lucide-react'
import { compareNatural } from '@/lib/natural-sort'
import {
  describeSourceSelection,
  hasSourceSelection,
  type SourceFacets,
  type SourceSelection,
} from '@/lib/source-filter'

interface SourceFilterProps {
  facets: SourceFacets
  selection: SourceSelection
  onChange: (selection: SourceSelection) => void
  loading?: boolean
  disabled?: boolean
}

/**
 * Picks a source platform and/or specific attempted tests. The selection is
 * owned by the page so mocks and mistake practice can both consume it.
 */
export function SourceFilter({
  facets,
  selection,
  onChange,
  loading = false,
  disabled = false,
}: SourceFilterProps) {
  const [open, setOpen] = useState(false)
  const [testSearch, setTestSearch] = useState('')

  useEffect(() => {
    if (!open) setTestSearch('')
  }, [open])

  const description = describeSourceSelection(facets, selection)
  const active = hasSourceSelection(selection)

  const visibleTests = useMemo(() => {
    const q = testSearch.trim().toLowerCase()
    return facets.tests
      .filter((test) => !selection.platform || test.platform === selection.platform)
      .filter((test) => !q || test.label.toLowerCase().includes(q))
      .sort((a, b) => compareNatural(a.label, b.label))
  }, [facets.tests, selection.platform, testSearch])

  function togglePlatform(platform: string | null) {
    onChange({
      platform: selection.platform === platform ? null : platform,
      // Tests from another platform would silently disappear from the list.
      testKeys: [],
    })
  }

  function toggleTest(key: string) {
    const next = new Set(selection.testKeys)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    onChange({ ...selection, testKeys: Array.from(next) })
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="btn-secondary"
        style={{
          fontSize: 13,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          opacity: disabled ? 0.6 : 1,
          cursor: disabled ? 'not-allowed' : 'pointer',
        }}
        title="Filter questions by platform or attempted test"
      >
        {loading ? <Loader2 className="animate-spin" style={{ width: 14, height: 14 }} /> : <Filter style={{ width: 14, height: 14 }} />}
        {active ? `Source: ${description}` : 'All sources'}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Select source</DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            {active && (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Mocks and mistake practice will use only questions from this selection.
              </div>
            )}

            <div>
              <p className="modal-section-label">Platform</p>
              <div className="pill-group">
                <button
                  className={`pill ${selection.platform === null ? 'active' : ''}`}
                  onClick={() => togglePlatform(null)}
                >
                  All
                </button>
                {facets.platforms.map((platform) => (
                  <button
                    key={platform.key}
                    className={`pill ${selection.platform === platform.key ? 'active' : ''}`}
                    onClick={() => togglePlatform(platform.key)}
                  >
                    {platform.label} ({platform.count})
                  </button>
                ))}
              </div>
              {facets.platforms.length === 0 && !loading && (
                <p className="mt-2 text-xs" style={{ color: 'var(--text-tertiary)' }}>
                  No source information found for these chapters.
                </p>
              )}
            </div>

            <div>
              <p className="modal-section-label">
                Attempted tests {selection.platform ? `— ${selection.platform}` : ''}
              </p>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  className="text-xs"
                  style={{ color: 'var(--accent-text)' }}
                  onClick={() => onChange({ ...selection, testKeys: [] })}
                >
                  All tests
                </button>
                <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                  {selection.testKeys.length} selected
                </span>
              </div>

              <div className="mt-2 relative">
                <Search
                  style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, color: 'var(--text-tertiary)' }}
                />
                <input
                  type="text"
                  placeholder="Search tests..."
                  value={testSearch}
                  onChange={(e) => setTestSearch(e.target.value)}
                  className="search-input"
                  style={{ paddingLeft: 30 }}
                />
              </div>

              <div
                className="mt-2 max-h-52 overflow-y-auto rounded-md p-2 space-y-0.5"
                style={{ border: '1px solid var(--border-subtle)' }}
              >
                {visibleTests.length === 0 && (
                  <p className="text-xs py-2" style={{ color: 'var(--text-tertiary)' }}>
                    No tests found.
                  </p>
                )}
                {visibleTests.map((test) => (
                  <label
                    key={test.key}
                    className="flex items-center gap-2 py-0.5 text-sm cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selection.testKeys.includes(test.key)}
                      onChange={() => toggleTest(test.key)}
                      className="h-4 w-4 shrink-0 rounded"
                      style={{ accentColor: 'var(--accent)' }}
                    />
                    <span className="flex-1 truncate" style={{ color: 'var(--text-primary)' }} title={test.label}>
                      {test.label}
                    </span>
                    <span
                      className="text-xs shrink-0"
                      style={{ color: 'var(--text-tertiary)', fontFamily: "'DM Mono', monospace" }}
                    >
                      {test.count}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                disabled={!active}
                onClick={() => onChange({ platform: null, testKeys: [] })}
              >
                Clear
              </Button>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
