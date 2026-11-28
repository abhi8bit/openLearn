import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/../database.types'
import type { Exam, Book, Chapter } from '@/types'

/**
 * Public, read-only catalog queries for Server Components.
 *
 * These deliberately do NOT use the browser client or Dexie: the point is to
 * put real catalog rows in the first HTML response so crawlers (ChatGPT,
 * search engines, link previews) see the exam/books instead of an empty
 * client-side store. The client still seeds Dexie from these rows on hydrate.
 */
function getClient(): SupabaseClient<Database> | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) return null

  return createClient<Database>(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}

export async function getServerExams(): Promise<Exam[]> {
  const supabase = getClient()
  if (!supabase) return []
  const { data, error } = await supabase
    .from('exams')
    .select('*')
    .order('display_order')
  if (error) throw error
  return (data ?? []) as Exam[]
}

export async function getServerBooks(examId: string): Promise<Book[]> {
  const supabase = getClient()
  if (!supabase) return []
  const { data, error } = await supabase
    .from('books')
    .select('*')
    .eq('exam_id', examId)
    .eq('is_active', true)
    .order('display_order')
  if (error) throw error
  return (data ?? []) as Book[]
}

export async function getServerChapters(bookId: string): Promise<Chapter[]> {
  const supabase = getClient()
  if (!supabase) return []
  const { data, error } = await supabase
    .from('chapters')
    .select('*')
    .eq('book_id', bookId)
    .eq('is_active', true)
    .order('display_order')
  if (error) throw error
  return (data ?? []) as Chapter[]
}
