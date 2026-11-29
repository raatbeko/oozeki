// Админка: GET /api/admin — төлөмдөр тизмеси; POST /api/admin — бекитүү же четке кагуу.
// Ар бир суроодо колдонуучунун is_admin белгиси серверде текшерилет.
import { adminClient, badOrigin, getUser, isAdmin, json } from './_supa.js'

async function guard(request: Request) {
  if (badOrigin(request)) return { error: json(403, { error: 'forbidden' }) }
  try {
    adminClient()
  } catch {
    return { error: json(503, { error: 'not_configured' }) }
  }
  const auth = await getUser(request)
  if (!auth) return { error: json(401, { error: 'auth' }) }
  if (!(await isAdmin(auth.user.id))) return { error: json(403, { error: 'not_admin' }) }
  return { uid: auth.user.id }
}

export async function GET(request: Request): Promise<Response> {
  const g = await guard(request)
  if (g.error) return g.error
  const db = adminClient()
  const filter = new URL(request.url).searchParams.get('status') ?? 'pending'
  let q = db
    .from('payments')
    .select('id,user_id,course_id,tariff_id,amount_expected,receipt_path,extracted,ai_flags,txn_id,status,reject_reason,created_at,reviewed_at')
    .order('created_at', { ascending: false })
    .limit(100)
  if (filter !== 'all') q = q.eq('status', filter)
  const { data: payments, error } = await q
  if (error) return json(500, { error: 'db' })

  const userIds = [...new Set((payments ?? []).map((p) => p.user_id))]
  const tariffIds = [...new Set((payments ?? []).map((p) => p.tariff_id))]
  const [{ data: profiles }, { data: tariffs }] = await Promise.all([
    userIds.length ? db.from('profiles').select('id,email,full_name,avatar_url').in('id', userIds) : Promise.resolve({ data: [] }),
    tariffIds.length ? db.from('tariffs').select('id,title_ky,level,price_som').in('id', tariffIds) : Promise.resolve({ data: [] }),
  ])

  const rows = await Promise.all(
    (payments ?? []).map(async (p) => {
      let receipt_url: string | null = null
      if (p.receipt_path) {
        const s = await db.storage.from('receipts').createSignedUrl(p.receipt_path, 60 * 15)
        receipt_url = s.data?.signedUrl ?? null
      }
      return {
        ...p,
        receipt_url,
        profile: (profiles ?? []).find((x) => x.id === p.user_id) ?? null,
        tariff: (tariffs ?? []).find((x) => x.id === p.tariff_id) ?? null,
      }
    }),
  )
  return json(200, { payments: rows })
}

interface Body {
  paymentId?: string
  action?: 'approve' | 'reject'
  reason?: string
}

export async function POST(request: Request): Promise<Response> {
  const g = await guard(request)
  if (g.error) return g.error
  const db = adminClient()
  let body: Body
  try {
    body = (await request.json()) as Body
  } catch {
    return json(400, { error: 'bad_json' })
  }
  if (body.action !== 'approve' && body.action !== 'reject') return json(400, { error: 'bad_action' })
  const now = new Date().toISOString()
  const reason = body.action === 'reject' ? (body.reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || null : null

  // Абалын атомардуу алмаштырабыз: «pending» болсо гана. Эки баскыч катар басылса — экинчиси 409.
  const { data: rows, error: upErr } = await db
    .from('payments')
    .update({
      status: body.action === 'approve' ? 'approved' : 'rejected',
      reject_reason: reason,
      reviewed_by: g.uid,
      reviewed_at: now,
    })
    .eq('id', body.paymentId ?? '')
    .eq('status', 'pending')
    .select('id,user_id,course_id,tariff_id')
  if (upErr) return json(500, { error: 'db' })
  const p = rows?.[0]
  if (!p) return json(409, { error: 'already_reviewed_or_missing' })

  if (body.action === 'approve') {
    const { data: tariff } = await db.from('tariffs').select('level').eq('id', p.tariff_id).single()
    const { data: enr } = await db.from('enrollments').select('level').eq('user_id', p.user_id).eq('course_id', p.course_id).maybeSingle()
    const level = Math.max(enr?.level ?? 0, tariff?.level ?? 1)
    const up = await db
      .from('enrollments')
      .upsert({ user_id: p.user_id, course_id: p.course_id, level, payment_id: p.id, granted_by: g.uid, granted_at: now })
    if (up.error) {
      // Доступ берилбеди — төлөмдү кайра «pending» кылабыз, админ кайра басат
      await db.from('payments').update({ status: 'pending', reviewed_by: null, reviewed_at: null }).eq('id', p.id)
      return json(500, { error: 'enroll_failed' })
    }
    await db.from('chat_messages').insert({
      user_id: p.user_id,
      course_id: p.course_id,
      role: 'assistant',
      content: '🎉 Төлөм ырасталды — курс ачылды! / Оплата подтверждена — курс открыт!',
    })
    return json(200, { ok: true })
  }

  await db.from('chat_messages').insert({
    user_id: p.user_id,
    course_id: p.course_id,
    role: 'assistant',
    content: `Чек кабыл алынган жок / Чек не принят${reason ? `: ${reason}` : '.'} Суроо болсо — ушул жерге жазыңыз.`,
  })
  return json(200, { ok: true })
}
