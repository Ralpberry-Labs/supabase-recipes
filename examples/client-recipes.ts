// supabase-js v2 recipes for the browser or any JS runtime. Type-checked, not executed
// (they need a running Supabase project). Run `npm run typecheck`.
import { createClient, type RealtimeChannel } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'

// Publishable key (sb_publishable_...): safe to ship in client code. RLS protects the data.
export const supabase = createClient<Database>(
  'https://your-project-ref.supabase.co',
  'sb_publishable_your_key',
)

// ---------------------------------------------------------------- Auth
export async function signUp(email: string, password: string, username: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { username },                                  // -> raw_user_meta_data -> profiles trigger
      emailRedirectTo: 'https://example.com/auth/callback',
    },
  })
  if (error) throw error
  return data.user
}

export const signIn = (email: string, password: string) =>
  supabase.auth.signInWithPassword({ email, password })

export const magicLink = (email: string) =>
  supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: 'https://example.com/auth/callback' } })

export const signInWithGitHub = () =>
  supabase.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: 'https://example.com/auth/callback' } })

export async function currentUserId(): Promise<string | null> {
  // getClaims() verifies the JWT; prefer it over getSession() for authorization decisions.
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data) return null
  return data.claims.sub
}

export function watchAuth(onChange: (signedIn: boolean) => void) {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    onChange(session !== null && event !== 'SIGNED_OUT')
  })
  return () => data.subscription.unsubscribe()
}

export const signOut = () => supabase.auth.signOut()

// ---------------------------------------------------------------- Database
export async function listTodos(page = 0, pageSize = 20) {
  const from = page * pageSize
  const { data, error, count } = await supabase
    .from('todos')
    .select('id, title, is_done', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1)
  if (error) throw error
  return { todos: data, total: count ?? 0 }
}

export async function searchOpenTodos(term: string) {
  const { data, error } = await supabase
    .from('todos')
    .select('id, title')
    .eq('is_done', false)
    .ilike('title', `%${term}%`)
    .limit(10)
  if (error) throw error
  return data
}

export async function addTodo(title: string) {
  // user_id defaults to auth.uid() in the database
  const { data, error } = await supabase.from('todos').insert({ title }).select().single()
  if (error) throw error
  return data
}

export async function renameTodo(id: number, title: string) {
  const { error } = await supabase.from('todos').update({ title }).eq('id', id)
  if (error) throw error
}

export async function deleteDone() {
  const { error } = await supabase.from('todos').delete().eq('is_done', true)
  if (error) throw error
}

export async function toggle(todoId: number) {
  const { data, error } = await supabase.rpc('toggle_todo', { todo_id: todoId })
  if (error) throw error
  return data
}

export async function teamProjects(teamId: string) {
  // Embedded resource: projects with their team's name in one request (uses the FK)
  const { data, error } = await supabase
    .from('projects')
    .select('id, name, teams ( name )')
    .eq('team_id', teamId)
  if (error) throw error
  return data
}

export async function updateProfile(userId: string, fullName: string) {
  const { error } = await supabase.from('profiles').update({ full_name: fullName }).eq('id', userId)
  if (error) throw error
}

// ---------------------------------------------------------------- Storage
export async function uploadAvatar(userId: string, file: Blob) {
  const path = `${userId}/avatar.png`                     // folder = user id (see storage policies)
  const { error } = await supabase.storage
    .from('avatars')
    .upload(path, file, { upsert: true, contentType: 'image/png', cacheControl: '3600' })
  if (error) throw error
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
}

export async function documentLink(userId: string, name: string) {
  // Private bucket: time-limited signed URL instead of a public URL
  const { data, error } = await supabase.storage
    .from('documents')
    .createSignedUrl(`${userId}/${name}`, 60 * 10)
  if (error) throw error
  return data.signedUrl
}

export async function listDocuments(userId: string) {
  const { data, error } = await supabase.storage
    .from('documents')
    .list(userId, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } })
  if (error) throw error
  return data.map((f) => f.name)
}

export const removeDocument = (userId: string, name: string) =>
  supabase.storage.from('documents').remove([`${userId}/${name}`])

// ---------------------------------------------------------------- Realtime
export function watchMyTodos(onChange: (title: string, event: string) => void): RealtimeChannel {
  // Postgres Changes: needs the table in the supabase_realtime publication; RLS filters rows.
  return supabase
    .channel('my-todos')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'todos' }, (payload) => {
      const row = (payload.new ?? payload.old) as { title?: string }
      onChange(row.title ?? '', payload.eventType)
    })
    .subscribe()
}

export async function joinTeamRoom(teamId: string, me: { id: string; name: string }) {
  // Private channel: authorized by the RLS policies on realtime.messages.
  await supabase.realtime.setAuth()
  const room = supabase.channel(`team:${teamId}`, { config: { private: true, presence: { key: me.id } } })

  room
    .on('broadcast', { event: 'cursor' }, ({ payload }) => console.log('cursor', payload))
    .on('presence', { event: 'sync' }, () => console.log('online', Object.keys(room.presenceState())))
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') await room.track({ name: me.name, online_at: new Date().toISOString() })
    })

  const sendCursor = (x: number, y: number) =>
    room.send({ type: 'broadcast', event: 'cursor', payload: { x, y, user: me.id } })
  const leave = () => supabase.removeChannel(room)
  return { sendCursor, leave }
}

// ---------------------------------------------------------------- Edge Functions
export async function callMyTodos() {
  // The user's session JWT is sent automatically
  const { data, error } = await supabase.functions.invoke('my-todos', { method: 'POST', body: { title: 'from edge' } })
  if (error) throw error
  return data
}
