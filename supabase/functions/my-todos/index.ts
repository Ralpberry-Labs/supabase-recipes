// GET  /functions/v1/my-todos        -> the caller's todos
// POST /functions/v1/my-todos {title} -> create a todo for the caller
// Called from the app with supabase.functions.invoke('my-todos', ...); the user's
// session JWT is forwarded automatically. ctx.supabase applies the caller's RLS.
import { withSupabase } from 'npm:@supabase/server@1'

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method === 'GET') {
      const { data, error } = await ctx.supabase
        .from('todos')
        .select('id, title, is_done, created_at')
        .order('created_at', { ascending: false })
      if (error) return Response.json({ error: error.message }, { status: 500 })
      return Response.json(data)
    }

    if (req.method === 'POST') {
      const body = await req.json().catch(() => null)
      const title = typeof body?.title === 'string' ? body.title.trim() : ''
      if (!title) return Response.json({ error: 'title is required' }, { status: 400 })
      const { data, error } = await ctx.supabase.from('todos').insert({ title }).select().single()
      if (error) return Response.json({ error: error.message }, { status: 400 })
      return Response.json(data, { status: 201 })
    }

    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, POST' } })
  }),
}
