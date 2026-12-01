// Browser client for Client Components ('use client'). createBrowserClient is a singleton.
import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '../../../database.types.ts'

export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  )
}
