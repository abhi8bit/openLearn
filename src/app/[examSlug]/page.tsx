import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getServerBooks, getServerExams } from '@/lib/supabase/server-catalog'
import { BooksView } from './BooksView'
import type { Exam, Book } from '@/types'

// Always render on the server so crawlers and link previews get real catalog
// rows in the HTML instead of an empty client-side store.
export const dynamic = 'force-dynamic'

interface PageProps {
  params: Promise<{ examSlug: string }>
}

async function loadCatalog(examSlug: string): Promise<{
  exams: Exam[]
  exam: Exam | null
  books: Book[]
  error: string | null
}> {
  let exams: Exam[] = []
  let error: string | null = null

  try {
    exams = await getServerExams()
  } catch (e) {
    error = (e as Error).message || 'Failed to load exams.'
  }

  const exam = exams.find((e) => e.slug === examSlug) ?? null
  // Only treat a missing slug as a 404 when we actually have a catalog. If the
  // fetch failed, let the client fall back to Dexie instead of hiding the page.
  if (exams.length > 0 && !exam) notFound()

  let books: Book[] = []
  if (exam) {
    try {
      books = await getServerBooks(exam.id)
    } catch (e) {
      error = (e as Error).message || 'Failed to load books.'
    }
  }

  return { exams, exam, books, error }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { examSlug } = await params
  const { exam } = await loadCatalog(examSlug)
  if (!exam) return { title: 'Exam not found · openLearn' }
  return {
    title: `${exam.name} books · openLearn`,
    description: `Browse ${exam.name} books, chapters, practice questions and mock tests on openLearn.`,
  }
}

export default async function BooksPage({ params }: PageProps) {
  const { examSlug } = await params
  const { exams, exam, books, error } = await loadCatalog(examSlug)

  return (
    <BooksView
      examSlug={examSlug}
      initialExam={exam}
      initialExams={exams}
      initialBooks={books}
      initialError={error}
    />
  )
}
