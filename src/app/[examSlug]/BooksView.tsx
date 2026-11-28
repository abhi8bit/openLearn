'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useCatalogStore } from '@/stores/catalogStore'
import { useSessionStore } from '@/stores/sessionStore'
import { BookCard, BOOK_ACCENT_COUNT } from '@/components/catalog/BookCard'
import { MockSettingsModal, type SelectableItem } from '@/components/catalog/MockSettingsModal'
import { PracticeFilterModal } from '@/components/catalog/PracticeFilterModal'
import { SourceFilter } from '@/components/catalog/SourceFilter'
import {
  getCachedBooks,
  getCachedChapters,
  getBookProgress,
  getQuestionSourceRowsForChapters,
  type BookProgress,
} from '@/lib/dexie/cache'
import { fetchBooksByExam, fetchChaptersByBook, fetchQuestionsByIds } from '@/lib/supabase/queries'
import { startMistakesPractice } from '@/lib/session/practice'
import {
  buildSourceFacets,
  EMPTY_SOURCE_SELECTION,
  hasSourceSelection,
  matchingQuestionIds,
  type QuestionSourceMeta,
  type SourceSelection,
} from '@/lib/source-filter'
import { Skeleton } from '@/components/ui/skeleton'
import { AlertCircle, Loader2 } from 'lucide-react'
import Link from 'next/link'
import type { Exam, Book, Chapter, QuestionFilter, SessionSettings } from '@/types'

interface BooksViewProps {
  examSlug: string
  initialExam: Exam | null
  initialExams: Exam[]
  initialBooks: Book[]
  initialError?: string | null
}

/**
 * Interactive part of the books page. Catalog rows arrive pre-fetched from the
 * server (see ./page.tsx), so the first HTML paint already shows the books.
 * On mount we seed Zustand + Dexie with those rows, then fall back to the
 * normal offline-first loading path only when data is missing.
 */
export function BooksView({
  examSlug,
  initialExam,
  initialExams,
  initialBooks,
  initialError,
}: BooksViewProps) {
  const router = useRouter()
  const {
    exams,
    books,
    chapters,
    isLoading,
    error,
    loadExams,
    loadBooks,
    hydrateCatalog,
  } = useCatalogStore()
  const initSession = useSessionStore((s) => s.initSession)

  // Track *which* slug has been seeded so client-side navigation between exams
  // never briefly renders the previous exam's store data.
  const [hydratedSlug, setHydratedSlug] = useState<string | null>(null)
  const hydrated = hydratedSlug === examSlug
  const [mockSettingsOpen, setMockSettingsOpen] = useState(false)
  const [mockBookId, setMockBookId] = useState<string | null>(null)
  const [mockLoading, setMockLoading] = useState(false)
  const [mockChapters, setMockChapters] = useState<SelectableItem[]>([])
  const [bookProgressMap, setBookProgressMap] = useState<Record<string, BookProgress>>({})
  const [mistakesOpen, setMistakesOpen] = useState(false)
  const [mistakesLoading, setMistakesLoading] = useState(false)
  const [mistakeChapterIds, setMistakeChapterIds] = useState<string[]>([])
  const [mistakeCounts, setMistakeCounts] = useState({ correct: 0, incorrect: 0, skipped: 0, unseen: 0, all: 0 })
  const [sourceSelection, setSourceSelection] = useState<SourceSelection>(EMPTY_SOURCE_SELECTION)
  const [sourceRows, setSourceRows] = useState<QuestionSourceMeta[]>([])
  const [sourcesLoading, setSourcesLoading] = useState(false)
  const [examChapters, setExamChapters] = useState<Chapter[]>([])

  useEffect(() => {
    let cancelled = false
    hydrateCatalog({ exams: initialExams, books: initialBooks }).finally(() => {
      if (!cancelled) setHydratedSlug(examSlug)
    })
    return () => { cancelled = true }
  }, [examSlug, initialExams, initialBooks, hydrateCatalog])

  // Render SSR props until the store has been seeded. This keeps the server
  // HTML and the first client render identical (no hydration mismatch), and
  // avoids a skeleton/"not found" flash while Dexie opens.
  const displayExams = hydrated ? exams : initialExams
  const displayBooks = hydrated ? books : initialBooks
  const exam = displayExams.find((e) => e.slug === examSlug) ?? (!hydrated ? initialExam : undefined)
  const examId = exam?.id

  const effectiveLoading = hydrated ? isLoading : false
  const effectiveError = hydrated ? (error ?? initialError) : initialError

  useEffect(() => {
    if (!hydrated || displayExams.length > 0) return
    loadExams()
  }, [hydrated, displayExams.length, loadExams])

  useEffect(() => {
    if (!hydrated || !examId) return
    // SSR already provided this exam's books (now in Dexie) — don't trigger a
    // second load that would replace them with a loading skeleton.
    const alreadyLoaded = displayBooks.length > 0 && displayBooks.every((b) => b.exam_id === examId)
    if (!alreadyLoaded) loadBooks(examId)
  }, [hydrated, examId, displayBooks, loadBooks])

  useEffect(() => {
    if (displayBooks.length === 0) return
    let cancelled = false
    async function loadProgress() {
      const map: Record<string, BookProgress> = {}
      for (const book of displayBooks) {
        map[book.id] = await getBookProgress(book.id)
      }
      if (!cancelled) setBookProgressMap(map)
    }
    loadProgress()
    return () => { cancelled = true }
  }, [displayBooks])

  const bookIdsKey = displayBooks.map((b) => b.id).join(',')
  useEffect(() => {
    if (!hydrated || !examId || displayBooks.length === 0) return
    let cancelled = false
    ;(async () => {
      setSourcesLoading(true)
      try {
        const allChapters: Chapter[] = []
        for (const book of displayBooks) {
          let bookChapters = await getCachedChapters(book.id)
          if (bookChapters.length === 0) bookChapters = await fetchChaptersByBook(book.id)
          allChapters.push(...bookChapters)
        }
        if (cancelled) return
        setExamChapters(allChapters)
        const rows = await getQuestionSourceRowsForChapters(allChapters.map((c) => c.id))
        if (!cancelled) setSourceRows(rows)
      } finally {
        if (!cancelled) setSourcesLoading(false)
      }
    })().catch(() => {
      if (!cancelled) setSourcesLoading(false)
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, examId, bookIdsKey])

  const sourceFacets = useMemo(() => buildSourceFacets(sourceRows), [sourceRows])
  const sourceActive = hasSourceSelection(sourceSelection)
  const allowedQuestionIds = useMemo(
    () => matchingQuestionIds(sourceRows, sourceSelection),
    [sourceRows, sourceSelection],
  )
  const matchingChapterIds = useMemo(
    () => new Set(sourceRows.filter((r) => allowedQuestionIds.has(r.id)).map((r) => r.chapterId)),
    [sourceRows, allowedQuestionIds],
  )
  const chapterIdsByBook = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const chapter of examChapters) {
      const ids = map.get(chapter.book_id) ?? []
      ids.push(chapter.id)
      map.set(chapter.book_id, ids)
    }
    return map
  }, [examChapters])
  const visibleBooks = sourceActive
    ? displayBooks.filter((book) =>
        (chapterIdsByBook.get(book.id) ?? []).some((id) => matchingChapterIds.has(id)))
    : displayBooks

  async function openExamMistakes() {
    if (!exam) return
    setMistakesLoading(true)
    try {
      let examBooks = displayBooks.length > 0 ? displayBooks : await getCachedBooks(exam.id)
      if (examBooks.length === 0) examBooks = await fetchBooksByExam(exam.id)

      const chapterIds: string[] = []
      const counts = { correct: 0, incorrect: 0, skipped: 0, unseen: 0, all: 0 }
      const chapters: Chapter[] = []
      for (const b of examBooks) {
        let bookChapters = await getCachedChapters(b.id)
        if (bookChapters.length === 0) bookChapters = await fetchChaptersByBook(b.id)
        chapters.push(...bookChapters)
        for (const c of bookChapters) {
          chapterIds.push(c.id)
          counts.correct += c.source_correct_count ?? 0
          counts.incorrect += c.source_incorrect_count ?? 0
          counts.skipped += c.source_skipped_count ?? 0
          counts.unseen += c.source_unknown_count ?? 0
          counts.all += c.question_count ?? 0
        }
      }
      if (chapters.length > 0) setExamChapters(chapters)
      setMistakeChapterIds(chapterIds)
      setMistakeCounts(counts)
      setMistakesOpen(true)
    } finally {
      setMistakesLoading(false)
    }
  }

  async function handleMistakesStart(filter: QuestionFilter, ids: string[], filters?: QuestionFilter[]) {
    await startMistakesPractice({
      scope: 'exam',
      examId: exam?.id ?? '',
      bookId: null,
      chapterId: null,
      ids,
      filter,
      filters,
      router,
      initSession,
    })
  }

  const handleBookMockClick = async (bookId: string) => {
    setMockBookId(bookId)
    setMockSettingsOpen(true)

    let bookChapters = await getCachedChapters(bookId)
    if (bookChapters.length === 0) {
      bookChapters = await fetchChaptersByBook(bookId)
    }

    let rows = sourceRows.filter((row) => bookChapters.some((ch) => ch.id === row.chapterId))
    if (sourceActive && rows.length === 0) {
      rows = await getQuestionSourceRowsForChapters(bookChapters.map((ch) => ch.id))
    }
    const allowed = matchingQuestionIds(rows, sourceSelection)

    setMockChapters(
      bookChapters.map((ch) => ({
        id: ch.id,
        name: ch.name,
        questionCount: sourceActive
          ? rows.filter((row) => row.chapterId === ch.id && allowed.has(row.id)).length
          : ch.question_count ?? 0,
      }))
    )
  }

  async function handleBookMockStart(settings: SessionSettings, selectedChapterIds: string[]) {
    if (!mockBookId) return
    setMockLoading(true)
    try {
      const rows = await getQuestionSourceRowsForChapters(selectedChapterIds)
      const allowed = matchingQuestionIds(rows, sourceSelection)
      const allIds = rows.filter((row) => allowed.has(row.id))

      let selected = [...allIds]
      if (settings.shuffle) {
        for (let i = selected.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[selected[i], selected[j]] = [selected[j], selected[i]]
        }
      }
      selected = selected.slice(0, settings.questionCount)

      const selectedIdSet = new Set(selected.map((q) => q.id))
      const selectedQuestions = await fetchQuestionsByIds(Array.from(selectedIdSet))

      const sessionId = crypto.randomUUID()
      initSession(sessionId, {
        scope: 'book',
        sessionType: 'mock',
        examId: exam?.id ?? '',
        bookId: mockBookId,
        chapterId: null,
        questionIds: selected.map((q) => q.id),
        questionCount: settings.questionCount,
        timeLimitMinutes: settings.timeLimitMinutes ?? undefined,
        shuffle: settings.shuffle,
        sectionalTiming: settings.sectionalTiming,
        settings,
      }, {
        chapterId: '',
        concepts: [],
        questions: selectedQuestions,
        contentVersion: null,
        cachedAt: Date.now(),
      })

      setMockLoading(false)
      setMockSettingsOpen(false)
      setMockBookId(null)
      router.push(`/session/${sessionId}`)
    } catch {
      setMockLoading(false)
      setMockSettingsOpen(false)
      setMockBookId(null)
    }
  }

  const chapterCounts: Record<string, number> = {}
  if (exam) {
    for (const book of displayBooks) {
      const bookChapters = chapters.filter((c) => c.book_id === book.id)
      chapterCounts[book.id] = bookChapters.length
    }
  }

  return (
    <main style={{ minHeight: '100vh', background: 'var(--bg-primary)' }}>
      <section
        className="mx-auto max-w-6xl px-4"
        style={{ paddingTop: 32, paddingBottom: 32, animation: 'fadeIn 180ms ease-out' }}
      >
        {/* Breadcrumb */}
        <nav className="breadcrumb">
          <Link href="/">Home</Link>
          <span>›</span>
          <span style={{ color: 'var(--text-primary)' }}>{exam?.name ?? examSlug}</span>
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.5px', color: 'var(--text-primary)' }}>
            {exam?.name ?? examSlug}
          </h1>
          {exam && (
            <button
              className="btn-secondary"
              style={{ marginLeft: 'auto', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}
              disabled={mistakesLoading}
              onClick={openExamMistakes}
            >
              {mistakesLoading && <Loader2 style={{ width: 14, height: 14 }} className="animate-spin" />}
              Practice mistakes
            </button>
          )}
        </div>
        <p style={{ marginTop: 4, fontSize: 14, color: 'var(--text-secondary)' }}>
          Select a book to view chapters.
        </p>

        {!effectiveLoading && !effectiveError && exam && displayBooks.length > 0 && (
          <div className="mt-4" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <SourceFilter
              facets={sourceFacets}
              selection={sourceSelection}
              onChange={setSourceSelection}
              loading={sourcesLoading}
            />
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Applies to mocks and mistake practice in this exam.
            </span>
          </div>
        )}

        {!exam && hydrated && !effectiveLoading && (
          <div
            className="mt-4 flex items-center gap-2 rounded-lg p-4 text-sm"
            style={{ border: '1px solid var(--danger)', background: 'var(--danger-subtle)', color: 'var(--danger)' }}
          >
            <AlertCircle style={{ width: 16, height: 16 }} />
            Exam not found.
          </div>
        )}

        {effectiveLoading && (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-32 rounded-lg" />
            ))}
          </div>
        )}

        {effectiveError && (
          <div
            className="mt-6 flex items-center gap-2 rounded-lg p-4 text-sm"
            style={{ border: '1px solid var(--danger)', background: 'var(--danger-subtle)', color: 'var(--danger)' }}
          >
            <AlertCircle style={{ width: 16, height: 16 }} />
            {effectiveError}
          </div>
        )}

        {!effectiveLoading && !effectiveError && exam && displayBooks.length === 0 && (
          <p className="mt-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
            No books available for this exam yet.
          </p>
        )}

        {!effectiveLoading && !effectiveError && displayBooks.length > 0 && visibleBooks.length === 0 && !sourcesLoading && (
          <p className="mt-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
            No books contain questions from this source selection.
          </p>
        )}

        {!effectiveLoading && !effectiveError && visibleBooks.length > 0 && (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleBooks.map((book, i) => {
              const bp = bookProgressMap[book.id]
              return (
                <BookCard
                  key={book.id}
                  book={book}
                  examSlug={examSlug}
                  chapterCount={bp?.chapterCount || chapterCounts[book.id] || undefined}
                  questionCount={bp?.totalQuestions || undefined}
                  progressPercent={bp?.percent || 0}
                  accentIndex={i % BOOK_ACCENT_COUNT}
                  onMockClick={handleBookMockClick}
                />
              )
            })}
          </div>
        )}

        <PracticeFilterModal
          open={mistakesOpen}
          onOpenChange={setMistakesOpen}
          scope="exam"
          title={exam?.name ?? examSlug}
          chapterIds={mistakeChapterIds}
          examId={exam?.id ?? ''}
          bookId={null}
          chapterId={null}
          counts={mistakeCounts}
          sourceSelection={sourceSelection}
          onStart={handleMistakesStart}
        />

        <MockSettingsModal
          open={mockSettingsOpen}
          onOpenChange={(open) => {
            setMockSettingsOpen(open)
            if (!open) setMockBookId(null)
          }}
          scope="book"
          items={mockChapters}
          isLoading={mockLoading}
          onStart={handleBookMockStart}
        />
      </section>
    </main>
  )
}
