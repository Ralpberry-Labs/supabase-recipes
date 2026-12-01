// Runs every migration in supabase/migrations against PGlite (Postgres compiled to
// WebAssembly) on top of a small Supabase stub, then checks the RLS policies by
// acting as different users. No Docker, no Supabase account needed.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const root = new URL('..', import.meta.url)
const read = (p) => readFileSync(new URL(p, root), 'utf8')
let db
const ALICE = '11111111-1111-4111-8111-111111111111'
const BOB = '22222222-2222-4222-8222-222222222222'

before(async () => {
  db = new PGlite()
  await db.exec(read('tests/supabase_stub.sql'))
  for (const f of readdirSync(new URL('supabase/migrations/', root)).sort()) {
    await db.exec(read(`supabase/migrations/${f}`))
  }
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values
       ($1, 'alice@example.com', '{"username":"alice","full_name":"Alice A"}'),
       ($2, 'bob@example.com',   '{"username":"bob"}')`,
    [ALICE, BOB],
  )
})

/** Run `fn` as a signed-in user (role authenticated + JWT claims), then reset. */
async function as(userId, fn, extra = {}) {
  return db.transaction(async (tx) => {
    const claims = userId ? { sub: userId, role: 'authenticated' } : { role: 'anon' }
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
    for (const [k, v] of Object.entries(extra)) await tx.query(`select set_config($1, $2, true)`, [k, v])
    await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`)
    return fn(tx)
  })
}
const rows = async (tx, sql, params) => (await tx.query(sql, params)).rows

test('profile is created on sign-up and readable by anyone', async () => {
  const anonView = await as(null, (tx) => rows(tx, 'select username, full_name from public.profiles order by username'))
  assert.deepEqual(anonView, [{ username: 'alice', full_name: 'Alice A' }, { username: 'bob', full_name: null }])
})

test('users can update only their own profile', async () => {
  await as(ALICE, (tx) => tx.query(`update public.profiles set full_name = 'Alice B' where id = $1`, [ALICE]))
  const hijack = await as(ALICE, (tx) => tx.query(`update public.profiles set full_name = 'pwned' where id = $1`, [BOB]))
  assert.equal(hijack.affectedRows, 0)
  const [bob] = await as(null, (tx) => rows(tx, `select full_name from public.profiles where id = $1`, [BOB]))
  assert.equal(bob.full_name, null)
})

test('todos are private per user', async () => {
  await as(ALICE, (tx) => tx.query(`insert into public.todos (title) values ('alice 1'), ('alice 2')`))
  await as(BOB, (tx) => tx.query(`insert into public.todos (title) values ('bob 1')`))

  const aliceTodos = await as(ALICE, (tx) => rows(tx, 'select title from public.todos order by id'))
  assert.deepEqual(aliceTodos.map((r) => r.title), ['alice 1', 'alice 2'])

  // Bob cannot update or delete Alice's rows: they are invisible to him.
  const upd = await as(BOB, (tx) => tx.query(`update public.todos set title = 'x' where title like 'alice%'`))
  assert.equal(upd.affectedRows, 0)

  // Bob cannot insert a row owned by Alice (WITH CHECK fails).
  await assert.rejects(
    as(BOB, (tx) => tx.query(`insert into public.todos (title, user_id) values ('fake', $1)`, [ALICE])),
    /row-level security/,
  )

  // Signed-out visitors have no grant at all.
  await assert.rejects(as(null, (tx) => tx.query('select * from public.todos')), /permission denied/)
})

test('security_invoker view and RPC respect RLS', async () => {
  const stats = await as(ALICE, (tx) => rows(tx, 'select total::int, done::int from public.todo_stats'))
  assert.deepEqual(stats, [{ total: 2, done: 0 }])

  const [{ id }] = await as(ALICE, (tx) => rows(tx, `select id from public.todos where title = 'alice 1'`))
  const toggled = await as(ALICE, (tx) => rows(tx, 'select is_done from public.toggle_todo($1)', [id]))
  assert.equal(toggled[0].is_done, true)

  const bobToggle = await as(BOB, (tx) => rows(tx, 'select id from public.toggle_todo($1)', [id]))
  assert.equal(bobToggle[0].id, null) // no row updated: returns an all-null record
})

test('teams: creator becomes owner, non-members see nothing, admins add members', async () => {
  const [team] = await as(ALICE, (tx) => rows(tx, `insert into public.teams (name) values ('Acme') returning id`))
  const [owner] = await as(ALICE, (tx) => rows(tx, 'select role from public.team_members where team_id = $1', [team.id]))
  assert.equal(owner.role, 'owner')

  await as(ALICE, (tx) => tx.query(`insert into public.projects (team_id, name) values ($1, 'Website')`, [team.id]))

  assert.equal((await as(BOB, (tx) => rows(tx, 'select * from public.teams'))).length, 0)
  assert.equal((await as(BOB, (tx) => rows(tx, 'select * from public.projects'))).length, 0)

  // Bob cannot add himself.
  await assert.rejects(
    as(BOB, (tx) => tx.query(`insert into public.team_members (team_id, user_id) values ($1, $2)`, [team.id, BOB])),
    /row-level security/,
  )
  // Alice (owner) adds Bob as a member; now Bob sees the project.
  await as(ALICE, (tx) => tx.query(`insert into public.team_members (team_id, user_id) values ($1, $2)`, [team.id, BOB]))
  const projects = await as(BOB, (tx) => rows(tx, 'select name from public.projects'))
  assert.deepEqual(projects, [{ name: 'Website' }])

  // Members cannot promote anyone to owner, or rename the team.
  await assert.rejects(
    as(BOB, (tx) => tx.query(`insert into public.team_members (team_id, user_id, role) values ($1, $2, 'owner')`, [team.id, ALICE])),
    /row-level security|duplicate key/,
  )
  const rename = await as(BOB, (tx) => tx.query(`update public.teams set name = 'Bob Corp' where id = $1`, [team.id]))
  assert.equal(rename.affectedRows, 0)

  // Realtime: Bob may join the team's private channel, but not a random one.
  const canJoin = await as(BOB, async (tx) => {
    await tx.query(`insert into realtime.messages (topic, extension) values ($1, 'broadcast')`, [`team:${team.id}`])
    return true
  }, { 'realtime.topic': `team:${team.id}` })
  assert.equal(canJoin, true)
  await assert.rejects(
    as(BOB, (tx) => tx.query(`insert into realtime.messages (topic, extension) values ('team:x', 'broadcast')`),
      { 'realtime.topic': 'team:not-a-uuid' }),
    /row-level security/,
  )

  // Bob leaves; access disappears.
  await as(BOB, (tx) => tx.query('delete from public.team_members where user_id = $1', [BOB]))
  assert.equal((await as(BOB, (tx) => rows(tx, 'select * from public.projects'))).length, 0)
})

test('storage: users write only to their own folder', async () => {
  await as(ALICE, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [`${ALICE}/tax.pdf`]))
  await assert.rejects(
    as(ALICE, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [`${BOB}/evil.pdf`])),
    /row-level security/,
  )
  await assert.rejects(
    as(ALICE, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('avatars', 'shared/logo.png')`)),
    /row-level security/,
  )
  const bobSees = await as(BOB, (tx) => rows(tx, `select name from storage.objects where bucket_id = 'documents'`))
  assert.equal(bobSees.length, 0)
  const aliceSees = await as(ALICE, (tx) => rows(tx, `select name from storage.objects where bucket_id = 'documents'`))
  assert.deepEqual(aliceSees, [{ name: `${ALICE}/tax.pdf` }])
})

test('payments: written by the server, read-only for users', async () => {
  await db.transaction(async (tx) => {
    await tx.exec('set local role service_role') // what a secret key maps to: bypasses RLS
    await tx.query(`insert into public.payments (user_id, stripe_session_id, amount_total) values ($1, 'cs_1', 1999)`, [ALICE])
  })
  const mine = await as(ALICE, (tx) => rows(tx, 'select amount_total::int from public.payments'))
  assert.deepEqual(mine, [{ amount_total: 1999 }])
  assert.equal((await as(BOB, (tx) => rows(tx, 'select * from public.payments'))).length, 0)
  await assert.rejects(
    as(ALICE, (tx) => tx.query(`insert into public.payments (user_id, stripe_session_id) values ($1, 'cs_fake')`, [ALICE])),
    /permission denied/,
  )
})

test('todos table is in the realtime publication', async () => {
  const pub = await db.query(`select tablename from pg_publication_tables where pubname = 'supabase_realtime'`)
  assert.deepEqual(pub.rows, [{ tablename: 'todos' }])
})
