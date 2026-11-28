import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getServerBooks, getServerChapters, getServerExams } from '@/lib/supabase/server-catalog'
import { ChaptersView } from './ChaptersView'
import type { Exam, Book, Chapter } from '@/types'

export const dynamic = 'force-dynamic'

interface PageProps {
  params: Promise<{ examSlug: string; bookSlug: string }>
}

async function loadCatalog(examSlug: string, bookSlug: string): Promise<{
  exams: Exam[]
  books: Book[]
  chapters: Chapter[]
  exam: Exam | null
  book: Book | null
  error: string | null
}> {
  let exams: Exam[] = []
  let books: Book[] = []
  let chapters: Chapter[] = []
  let error: string | null = null

  try {
    exams = await getServerExams()
  } catch (e) {
    error = (e as Error).message || 'Failed to load exams.'
  }

  const exam = exams.find((e) => e.slug === examSlug) ?? null
  if (exams.length > 0 && !exam) notFound()

  if (exam) {
    try {
      books = await getServerBooks(exam.id)
    } catch (e) {
      error = (e as Error).message || 'Failed to load books.'
    }

    // Only 404 when we actually have this exam's book list. An empty list from
    // a failed fetch should fall back to the client's Dexie cache.
    const book = books.find((b) => b.slug === bookSlug) ?? null
    if (books.length > 0 && !book) notFound()

    if (book) {
      try {
        chapters = await getServerChapters(book.id)
      } catch (e) {
        error = (e as Error).message || 'Failed to load chapters.'
      }
    }

    return { exams, books, chapters, exam, book, error }
  }

  return { exams, books, chapters, exam, book: null, error }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { examSlug, bookSlug } = await params
  const { exam, book } = await loadCatalog(examSlug, bookSlug)
  if (!exam || !book) return { title: 'Not found · openLearn' }
  return {
    title: `${book.name} chapters · ${exam.name} · openLearn`,
    description: `Browse ${book.name} chapters, practice questions and mock tests for ${exam.name} on openLearn.`,
  }
}

export default async function ChaptersPage({ params }: PageProps) {
  const { examSlug, bookSlug } = await params
  const { exams, books, chapters, exam, book, error } = await loadCatalog(examSlug, bookSlug)

  return (
    <ChaptersView
      examSlug={examSlug}
      bookSlug={bookSlug}
      initialExam={exam}
      initialBook={book}
      initialExams={exams}
      initialBooks={books}
      initialChapters={chapters}
      initialError={error}
    />
  )
}
