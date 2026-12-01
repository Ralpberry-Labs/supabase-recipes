// Server Component: data is fetched on the server as the signed-in user.
import { redirect } from 'next/navigation'
import { createClient } from '../../lib/supabase/server.ts'

export default async function TodosPage() {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getClaims()
  if (!auth) redirect('/login')

  const { data: todos } = await supabase.from('todos').select('id, title, is_done').order('id')
  return (
    <ul>
      {(todos ?? []).map((t) => (
        <li key={t.id}>{t.is_done ? '✓' : '○'} {t.title}</li>
      ))}
    </ul>
  )
}
