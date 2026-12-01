// External webhook: Stripe signs the body; there are no Supabase credentials.
// Requires verify_jwt = false. Set secrets with:
//   supabase secrets set STRIPE_SECRET_KEY=sk_... STRIPE_WEBHOOK_SECRET=whsec_...
import { withSupabase } from 'npm:@supabase/server@1'
import Stripe from 'npm:stripe'

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!)
const cryptoProvider = Stripe.createSubtleCryptoProvider() // Deno needs the async verifier

export default {
  fetch: withSupabase({ auth: 'none' }, async (req, ctx) => {
    const signature = req.headers.get('stripe-signature') ?? ''
    const body = await req.text()
    let event: Stripe.Event
    try {
      event = await stripe.webhooks.constructEventAsync(
        body,
        signature,
        Deno.env.get('STRIPE_WEBHOOK_SECRET')!,
        undefined,
        cryptoProvider,
      )
    } catch (err) {
      console.error('Stripe signature verification failed:', err)
      return new Response('bad signature', { status: 400 })
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object
      // Example: record the payment. Uses the admin client because no user is signed in.
      await ctx.supabaseAdmin.from('payments').insert({
        stripe_session_id: session.id,
        user_id: session.client_reference_id,
        amount_total: session.amount_total,
      })
    }
    return Response.json({ received: true })
  }),
}
