// Service-to-service function: called by pg_cron / pg_net with the secret key
// in the `apikey` header. Requires verify_jwt = false in supabase/config.toml.
import { withSupabase } from 'npm:@supabase/server@1'

export default {
  fetch: withSupabase({ auth: 'secret' }, async (_req, ctx) => {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    // supabaseAdmin bypasses RLS: always filter explicitly.
    const { count, error } = await ctx.supabaseAdmin
      .from('todos')
      .delete({ count: 'exact' })
      .eq('is_done', true)
      .lt('created_at', cutoff)
    if (error) return Response.json({ error: error.message }, { status: 500 })
    return Response.json({ deleted: count ?? 0 })
  }),
}
