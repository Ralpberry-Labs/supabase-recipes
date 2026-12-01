// The same "my todos" endpoint without @supabase/server, using only supabase-js.
// Useful when you need full control or run outside the Supabase platform.
import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*', // restrict to your site's origin in production
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return new Response('Unauthorized', { status: 401, headers: corsHeaders })

  // Publishable key + the caller's JWT: queries run as that user, under RLS.
  const publishableKey =
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ??
    JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, publishableKey, {
    global: { headers: { Authorization: authHeader } },
  })

  // Verify the JWT (locally against the project's public keys when asymmetric keys are used).
  const token = authHeader.replace(/^Bearer /i, '')
  const { data: claims, error: authError } = await supabase.auth.getClaims(token)
  if (authError || !claims) return new Response('Unauthorized', { status: 401, headers: corsHeaders })

  const { data, error } = await supabase.from('todos').select('id, title, is_done')
  if (error) return Response.json({ error: error.message }, { status: 500, headers: corsHeaders })
  return Response.json({ user: claims.claims.sub, todos: data }, { headers: corsHeaders })
})
