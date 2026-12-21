// Башкаруу панели: GET /api/admin?view=… жана POST /api/admin { action, … }.
// Ар бир суроодо колдонуучунун is_admin белгиси серверде текшерилет. Браузер базага түз жаза албайт.
import { createHash } from 'node:crypto'
import { adminClient, badOrigin, getUser, isAdmin, json } from './_supa.js'
import { tg, tgKick, tgSecret, tgToken } from './_tg.js'
import { groupLink } from './_bot.js'

type DB = ReturnType<typeof adminClient>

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

/* ── жардамчы функциялар ─────────────────────────────── */
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const optStr = (v: unknown, max = 200) => str(v, max) || null
const int = (v: unknown, min = 0, max = 1_000_000) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min
}
const bool = (v: unknown) => v === true
const strArr = (v: unknown, max = 200) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, 30) : [])
const isUuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)

async function profilesById(db: DB, ids: string[]) {
  if (!ids.length) return []
  const { data } = await db.from('profiles').select('id,email,full_name,avatar_url,created_at').in('id', ids)
  return data ?? []
}

/* ── GET ─────────────────────────────────────────────── */
export async function GET(request: Request): Promise<Response> {
  const g = await guard(request)
  if (g.error) return g.error
  const db = adminClient()
  const q = new URL(request.url).searchParams
  const view = q.get('view') ?? 'payments'
  const PAGE = 20
  const page = Math.max(0, Math.min(500, Number(q.get('page')) || 0))
  const from = page * PAGE
  const signMany = async (paths: string[], ttl: number) => {
    if (!paths.length) return new Map<string, string>()
    const { data } = await db.storage.from('receipts').createSignedUrls(paths, ttl)
    return new Map((data ?? []).filter((s) => s.path && s.signedUrl).map((s) => [s.path as string, s.signedUrl]))
  }

  if (view === 'stats') {
    const monthStart = new Date()
    monthStart.setDate(1)
    monthStart.setHours(0, 0, 0, 0)
    const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString()
    const [pending, students, approved, newUsers] = await Promise.all([
      db.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      db.from('enrollments').select('user_id', { count: 'exact', head: true }),
      db.from('payments').select('amount_expected').eq('status', 'approved').gte('reviewed_at', monthStart.toISOString()),
      db.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', weekAgo),
    ])
    return json(200, {
      pending: pending.count ?? 0,
      students: students.count ?? 0,
      revenueMonth: (approved.data ?? []).reduce((s, p) => s + (p.amount_expected ?? 0), 0),
      newUsersWeek: newUsers.count ?? 0,
    })
  }

  // Finik: көңүл бурчу төлөмдөр (таблица али жок болсо — бош тизме)
  if (view === 'finik') {
    const { data } = await db
      .from('finik_events')
      .select('env,event_id,order_id,transaction_id,amount,result,created_at')
      .in('result', ['unknown_order', 'amount_mismatch', 'account_missing', 'double_paid', 'already_open'])
      .order('created_at', { ascending: false })
      .limit(20)
    const ids = [...new Set((data ?? []).map((e) => e.order_id as string))]
    const { data: orders } = ids.length ? await db.from('finik_orders').select('id,user_id,amount').in('id', ids) : { data: [] }
    const profiles = await profilesById(db, [...new Set((orders ?? []).map((o) => o.user_id as string))])
    return json(200, {
      events: (data ?? []).map((e) => {
        const order = (orders ?? []).find((o) => o.id === e.order_id)
        return { ...e, expected: order?.amount ?? null, profile: profiles.find((x) => x.id === order?.user_id) ?? null }
      }),
    })
  }

  if (view === 'payments') {
    const status = q.get('status') ?? 'pending'
    let sel = db
      .from('payments')
      .select('id,user_id,course_id,tariff_id,amount_expected,receipt_path,extracted,ai_flags,txn_id,status,reject_reason,created_at,reviewed_at')
      .order('created_at', { ascending: status === 'pending' })
      .range(from, from + PAGE) // бир ашык — кийинки барак барбы
    if (status !== 'all') sel = sel.eq('status', status)
    const { data: payments, error } = await sel
    if (error) return json(500, { error: 'db' })
    const tariffIds = [...new Set((payments ?? []).map((p) => p.tariff_id))]
    const [profiles, { data: tariffs }] = await Promise.all([
      profilesById(db, [...new Set((payments ?? []).map((p) => p.user_id))]),
      tariffIds.length ? db.from('tariffs').select('id,title_ky,level,price_som').in('id', tariffIds) : Promise.resolve({ data: [] }),
    ])
    const list = (payments ?? []).slice(0, PAGE)
    const urls = await signMany(list.map((p) => p.receipt_path).filter((x): x is string => !!x), 60 * 15)
    const rows = list.map((p) => ({
      ...p,
      receipt_url: p.receipt_path ? (urls.get(p.receipt_path) ?? null) : null,
      profile: profiles.find((x) => x.id === p.user_id) ?? null,
      tariff: (tariffs ?? []).find((x) => x.id === p.tariff_id) ?? null,
    }))
    return json(200, { payments: rows, hasMore: (payments ?? []).length > PAGE })
  }

  if (view === 'telegram') {
    if (!tgToken()) return json(200, { configured: false, chats: [] })
    const [me, hook, chats] = await Promise.all([
      tg<{ username: string }>('getMe', {}),
      tg<{ url: string; pending_update_count: number; last_error_message?: string }>('getWebhookInfo', {}),
      db.from('tg_chats').select('id,title,is_admin').order('updated_at', { ascending: false }),
    ])
    return json(200, {
      configured: true,
      bot: me.result?.username ?? null,
      webhook: hook.result?.url ?? '',
      webhookError: hook.result?.last_error_message ?? null,
      chats: chats.data ?? [],
    })
  }

  if (view === 'homework') {
    const status = q.get('status') ?? 'sent'
    let hq = db
      .from('homework')
      .select('id,user_id,lesson_id,body,image_path,status,comment,updated_at,lessons(title_ky,modules(title_ky,course_id))')
      .order('updated_at', { ascending: status === 'sent' })
      .range(from, from + PAGE)
    if (status !== 'all') hq = hq.eq('status', status)
    const { data, error } = await hq
    if (error) return json(500, { error: 'db' })
    const rows = (data ?? []).slice(0, PAGE)
    const [profiles, signed] = await Promise.all([
      profilesById(db, [...new Set(rows.map((r) => r.user_id as string))]),
      (async () => {
        const paths = rows.map((r) => r.image_path as string | null).filter((x): x is string => !!x)
        if (!paths.length) return new Map<string, string>()
        const { data: s } = await db.storage.from('homework').createSignedUrls(paths, 3600)
        return new Map((s ?? []).filter((x) => x.path && x.signedUrl).map((x) => [x.path as string, x.signedUrl]))
      })(),
    ])
    return json(200, {
      hasMore: (data ?? []).length > PAGE,
      homework: rows.map((r) => {
        const l = (Array.isArray(r.lessons) ? r.lessons[0] : r.lessons) as { title_ky?: string; modules?: unknown } | null
        const m = (Array.isArray(l?.modules) ? l?.modules[0] : l?.modules) as { title_ky?: string; course_id?: string } | null
        return {
          id: r.id,
          body: r.body,
          status: r.status,
          comment: r.comment,
          updated_at: r.updated_at,
          image_url: r.image_path ? (signed.get(r.image_path as string) ?? null) : null,
          lesson: l?.title_ky ?? '',
          module: m?.title_ky ?? '',
          course_id: m?.course_id ?? '',
          profile: profiles.find((p) => p.id === r.user_id) ?? null,
        }
      }),
    })
  }

  if (view === 'students') {
    let sel = db.from('enrollments').select('user_id,course_id,level,granted_at,payment_id').order('granted_at', { ascending: false })
    const search = str(q.get('q'), 80).replace(/[%,()]/g, '')
    if (search) {
      const { data: found } = await db.from('profiles').select('id').or(`email.ilike.%${search}%,full_name.ilike.%${search}%`).limit(200)
      const ids = (found ?? []).map((x) => x.id as string)
      if (!ids.length) return json(200, { students: [], hasMore: false })
      sel = sel.in('user_id', ids)
    }
    const { data: enr } = await sel.range(from, from + PAGE)
    const list = (enr ?? []).slice(0, PAGE)
    const uids = [...new Set(list.map((e) => e.user_id))]
    const [profiles, { data: links }] = await Promise.all([
      profilesById(db, uids),
      uids.length ? db.from('tg_links').select('user_id,telegram_id,username').in('user_id', uids) : Promise.resolve({ data: [] as { user_id: string; telegram_id: number; username: string | null }[] }),
    ])
    return json(200, {
      students: list.map((e) => {
        const l = (links ?? []).find((x) => x.user_id === e.user_id)
        return { ...e, profile: profiles.find((p) => p.id === e.user_id) ?? null, tg: l ? { id: l.telegram_id, username: l.username } : null }
      }),
      hasMore: (enr ?? []).length > PAGE,
    })
  }

  if (view === 'chats') {
    const { data: msgs } = await db.from('chat_messages').select('user_id,course_id,role,content,created_at').order('created_at', { ascending: false }).limit(1000)
    const seen = new Map<string, { user_id: string; course_id: string; last: string; at: string; count: number }>()
    for (const m of msgs ?? []) {
      const k = `${m.user_id}|${m.course_id}`
      const cur = seen.get(k)
      if (cur) cur.count++
      else seen.set(k, { user_id: m.user_id, course_id: m.course_id, last: m.content.slice(0, 140), at: m.created_at, count: 1 })
    }
    const all = [...seen.values()]
    const threads = all.slice(from, from + PAGE)
    const profiles = await profilesById(db, [...new Set(threads.map((t) => t.user_id))])
    return json(200, { threads: threads.map((t) => ({ ...t, profile: profiles.find((p) => p.id === t.user_id) ?? null })), hasMore: all.length > from + PAGE })
  }

  if (view === 'chat') {
    const user = q.get('user') ?? ''
    if (!isUuid(user)) return json(400, { error: 'bad_user' })
    const { data } = await db
      .from('chat_messages')
      .select('id,role,content,attachment_path,created_at')
      .eq('user_id', user)
      .eq('course_id', q.get('course') ?? '')
      .order('created_at')
      .limit(300)
    const map = await signMany((data ?? []).map((m) => m.attachment_path).filter((x): x is string => !!x), 900)
    return json(200, { messages: (data ?? []).map((m) => ({ ...m, image: m.attachment_path ? (map.get(m.attachment_path) ?? null) : null })) })
  }

  if (view === 'videoStatus') {
    // Bunny видеонун абалы: 0 түзүлдү, 1 жүктөлдү, 2 иштетилүүдө, 3 транскоддолууда, 4 даяр, 5 ката
    const lib = process.env.BUNNY_LIBRARY_ID
    const key = process.env.BUNNY_API_KEY
    const vid = str(q.get('id'), 80)
    if (!lib || !key) return json(503, { error: 'bunny_not_configured' })
    if (!/^[0-9a-f-]{36}$/i.test(vid)) return json(400, { error: 'bad_id' })
    const r = await fetch(`https://video.bunnycdn.com/library/${lib}/videos/${vid}`, { headers: { AccessKey: key, accept: 'application/json' } })
    if (!r.ok) return json(r.status === 404 ? 404 : 502, { error: 'bunny' })
    const v = (await r.json()) as { status?: number; encodeProgress?: number; length?: number }
    return json(200, { status: v.status ?? 0, progress: v.encodeProgress ?? 0, length: v.length ?? 0 })
  }

  if (view === 'courses') {
    const { data } = await db.from('courses').select('id,title_ky,title_ru,published,sort').order('sort')
    return json(200, { courses: data ?? [] })
  }

  if (view === 'course') {
    const id = q.get('id') ?? ''
    const [c, t, m] = await Promise.all([
      db.from('courses').select('*').eq('id', id).maybeSingle(),
      db.from('tariffs').select('*').eq('course_id', id).order('level'),
      db.from('modules').select('*, lessons(*, lesson_content(*))').eq('course_id', id).order('sort'),
    ])
    if (!c.data) return json(404, { error: 'no_course' })
    const modules = (m.data ?? []).map((mod) => ({
      ...mod,
      lessons: [...(mod.lessons ?? [])]
        .sort((a, b) => a.sort - b.sort)
        .map((l) => ({ ...l, content: Array.isArray(l.lesson_content) ? (l.lesson_content[0] ?? null) : (l.lesson_content ?? null), lesson_content: undefined })),
    }))
    return json(200, { course: c.data, tariffs: t.data ?? [], modules })
  }

  return json(400, { error: 'bad_view' })
}

/* ── POST ────────────────────────────────────────────── */
type Body = Record<string, unknown> & { action?: string }

async function decidePayment(db: DB, uid: string, body: Body) {
  const action = body.decision
  if (action !== 'approve' && action !== 'reject') return json(400, { error: 'bad_action' })
  const now = new Date().toISOString()
  const reason = action === 'reject' ? str(body.reason, 300).replace(/\s+/g, ' ') || null : null
  // Абалын атомардуу алмаштырабыз: «pending» болсо гана.
  const { data: rows, error } = await db
    .from('payments')
    .update({ status: action === 'approve' ? 'approved' : 'rejected', reject_reason: reason, reviewed_by: uid, reviewed_at: now })
    .eq('id', str(body.paymentId, 40))
    .eq('status', 'pending')
    .select('id,user_id,course_id,tariff_id')
  if (error) return json(500, { error: 'db' })
  const p = rows?.[0]
  if (!p) return json(409, { error: 'already_reviewed_or_missing' })

  if (action === 'approve') {
    const { data: tariff } = await db.from('tariffs').select('level').eq('id', p.tariff_id).single()
    const { data: enr } = await db.from('enrollments').select('level').eq('user_id', p.user_id).eq('course_id', p.course_id).maybeSingle()
    const level = Math.max(enr?.level ?? 0, tariff?.level ?? 1)
    const up = await db.from('enrollments').upsert({ user_id: p.user_id, course_id: p.course_id, level, payment_id: p.id, granted_by: uid, granted_at: now })
    if (up.error) {
      await db.from('payments').update({ status: 'pending', reviewed_by: null, reviewed_at: null }).eq('id', p.id)
      return json(500, { error: 'enroll_failed' })
    }
  }
  await db.from('chat_messages').insert({
    user_id: p.user_id,
    course_id: p.course_id,
    role: 'assistant',
    content:
      action === 'approve'
        ? '🎉 Төлөм ырасталды — курс ачылды! / Оплата подтверждена — курс открыт!'
        : `Чек кабыл алынган жок / Чек не принят${reason ? `: ${reason}` : '.'} Суроо болсо — ушул жерге жазыңыз.`,
  })
  return json(200, { ok: true })
}

async function moveSort(db: DB, table: 'modules' | 'lessons', id: string, dir: number) {
  const parentKey = table === 'modules' ? 'course_id' : 'module_id'
  const { data: row } = await db.from(table).select(`id,sort,${parentKey}`).eq('id', id).maybeSingle()
  if (!row) return json(404, { error: 'not_found' })
  const parent = (row as Record<string, unknown>)[parentKey] as string
  const { data: siblings } = await db.from(table).select('id,sort').eq(parentKey, parent).order('sort').order('id')
  const list = (siblings ?? []).map((s, i) => ({ id: s.id as string, sort: i }))
  const i = list.findIndex((s) => s.id === id)
  const j = i + (dir < 0 ? -1 : 1)
  if (i < 0 || j < 0 || j >= list.length) return json(200, { ok: true })
  ;[list[i], list[j]] = [list[j], list[i]]
  await Promise.all(list.map((s, k) => db.from(table).update({ sort: k }).eq('id', s.id)))
  return json(200, { ok: true })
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
  const done = (error: { message?: string; code?: string } | null, extra: Record<string, unknown> = {}) =>
    error ? json(error.code === '23503' ? 409 : 500, { error: error.code === '23503' ? 'in_use' : 'db' }) : json(200, { ok: true, ...extra })

  switch (body.action) {
    case 'payment':
      return decidePayment(db, g.uid!, body)

    /* окуучулар */
    case 'grant': {
      const email = str(body.email, 200).toLowerCase()
      const courseId = str(body.courseId, 60)
      const { data: prof } = await db.from('profiles').select('id').eq('email', email).maybeSingle()
      if (!prof) return json(404, { error: 'no_user' }) // адам адегенде сайтка Google менен бир жолу кириши керек
      const { error } = await db
        .from('enrollments')
        .upsert({ user_id: prof.id, course_id: courseId, level: int(body.level, 1, 9), granted_by: g.uid, granted_at: new Date().toISOString(), payment_id: null })
      return done(error)
    }
    case 'revoke': {
      if (!isUuid(body.userId)) return json(400, { error: 'bad_user' })
      const courseId = str(body.courseId, 60)
      const { error } = await db.from('enrollments').delete().eq('user_id', body.userId as string).eq('course_id', courseId)
      if (!error) {
        // Жабык Telegram-каналдан да чыгарабыз
        const [{ data: c }, { data: link }] = await Promise.all([
          db.from('courses').select('tg_chat_id').eq('id', courseId).maybeSingle(),
          db.from('tg_links').select('telegram_id').eq('user_id', body.userId as string).maybeSingle(),
        ])
        if (c?.tg_chat_id && link) await tgKick(c.tg_chat_id, link.telegram_id)
      }
      return done(error)
    }

    case 'telegram.unlink': {
      // Telegram'ды алмаштыруу: эски Telegram'ды курстардын топторунан чыгарып, байланышты өчүрөбүз
      if (!isUuid(body.userId)) return json(400, { error: 'bad_user' })
      const { data: link } = await db.from('tg_links').select('telegram_id').eq('user_id', body.userId as string).maybeSingle()
      if (link) {
        const { data: cs } = await db.from('courses').select('tg_chat_id').not('tg_chat_id', 'is', null)
        await Promise.all((cs ?? []).map((c) => tgKick(c.tg_chat_id as number, link.telegram_id)))
      }
      return done((await db.from('tg_links').delete().eq('user_id', body.userId as string)).error)
    }

    /* курс */
    case 'course.save': {
      const c = (body.course ?? {}) as Record<string, unknown>
      const id = str(c.id, 60).toLowerCase()
      if (!/^[a-z0-9-]{2,60}$/.test(id)) return json(400, { error: 'bad_id' })
      const { error } = await db.from('courses').upsert({
        id,
        title_ky: str(c.title_ky) || id,
        title_ru: str(c.title_ru) || str(c.title_ky) || id,
        description_ky: str(c.description_ky, 2000),
        description_ru: str(c.description_ru, 2000),
        highlights_ky: strArr(c.highlights_ky, 600),
        highlights_ru: strArr(c.highlights_ru, 600),
        cover_url: optStr(c.cover_url, 500),
        tg_chat_id: /^-?\d{5,20}$/.test(String(c.tg_chat_id ?? '').trim()) ? Number(String(c.tg_chat_id).trim()) : null,
        published: bool(c.published),
        sort: int(c.sort, 0, 999),
      })
      return done(error, { id })
    }
    case 'tariff.save': {
      const t = (body.tariff ?? {}) as Record<string, unknown>
      const row = {
        course_id: str(t.course_id, 60),
        level: int(t.level, 1, 9),
        title_ky: str(t.title_ky) || 'Тариф',
        title_ru: str(t.title_ru) || str(t.title_ky) || 'Тариф',
        price_som: int(t.price_som, 0, 10_000_000),
        old_price_som: t.old_price_som === null || t.old_price_som === '' || t.old_price_som === undefined ? null : int(t.old_price_som, 0, 10_000_000),
        features_ky: strArr(t.features_ky),
        features_ru: strArr(t.features_ru),
        active: bool(t.active),
      }
      const { error } = isUuid(t.id) ? await db.from('tariffs').update(row).eq('id', t.id as string) : await db.from('tariffs').insert(row)
      return done(error)
    }
    case 'tariff.delete': {
      const { error } = await db.from('tariffs').delete().eq('id', str(body.id, 40))
      return done(error) // төлөмү бар тарифти өчүрүүгө болбойт → 409 in_use (анда «active» өчүр)
    }
    case 'module.save': {
      const m = (body.module ?? {}) as Record<string, unknown>
      const row = {
        course_id: str(m.course_id, 60),
        title_ky: str(m.title_ky) || 'Модуль',
        title_ru: str(m.title_ru) || str(m.title_ky) || 'Модуль',
        required_level: int(m.required_level, 1, 9),
      }
      if (isUuid(m.id)) return done((await db.from('modules').update(row).eq('id', m.id as string)).error)
      const { count } = await db.from('modules').select('id', { count: 'exact', head: true }).eq('course_id', row.course_id)
      return done((await db.from('modules').insert({ ...row, sort: count ?? 0 })).error)
    }
    case 'module.delete':
      return done((await db.from('modules').delete().eq('id', str(body.id, 40))).error)
    case 'lesson.save': {
      const l = (body.lesson ?? {}) as Record<string, unknown>
      const c = (body.content ?? {}) as Record<string, unknown>
      const row = {
        module_id: str(l.module_id, 40),
        title_ky: str(l.title_ky) || 'Сабак',
        title_ru: str(l.title_ru) || str(l.title_ky) || 'Урок',
        duration_min: l.duration_min === '' || l.duration_min == null ? null : int(l.duration_min, 0, 600),
        duration_sec: l.duration_sec === '' || l.duration_sec == null ? null : int(l.duration_sec, 0, 36000),
        kind: l.kind === 'homework' || l.kind === 'qa' ? l.kind : 'video',
        section: optStr(l.section, 60),
        is_free_preview: bool(l.is_free_preview),
        published: l.published === undefined ? true : bool(l.published),
      }
      let id = isUuid(l.id) ? (l.id as string) : null
      if (id) {
        const { error } = await db.from('lessons').update(row).eq('id', id)
        if (error) return done(error)
      } else {
        const { count } = await db.from('lessons').select('id', { count: 'exact', head: true }).eq('module_id', row.module_id)
        const { data, error } = await db.from('lessons').insert({ ...row, sort: count ?? 0 }).select('id').single()
        if (error) return done(error)
        id = data.id as string
      }
      const files = Array.isArray(c.files)
        ? (c.files as Record<string, unknown>[])
            .map((f) => ({ name: str(f.name, 120), url: str(f.url, 500) }))
            .filter((f) => f.name && /^https:\/\//.test(f.url))
            .slice(0, 20)
        : []
      const { error } = await db.from('lesson_content').upsert({
        lesson_id: id,
        body_ky: str(c.body_ky, 50_000),
        body_ru: str(c.body_ru, 50_000),
        video_id: optStr(c.video_id, 120),
        video_provider: c.video_provider === 'youtube' ? 'youtube' : 'bunny',
        files,
        chapters: Array.isArray(c.chapters)
          ? (c.chapters as Record<string, unknown>[])
              .map((x) => ({ t: int(x.t, 0, 36000), ky: str(x.ky, 200), ru: str(x.ru, 200) }))
              .filter((x) => x.ky)
              .sort((a, b) => a.t - b.t)
              .slice(0, 60)
          : [],
      })
      return done(error, { id })
    }
    case 'video.create': {
      // Bunny'де бош видео түзүп, браузерге ушул бир видеого гана жүктөө уруксатын беребиз.
      // API ачкыч серверде калат; браузер кол тамганы гана алат (TUS, 6 саатка).
      const lib = process.env.BUNNY_LIBRARY_ID
      const key = process.env.BUNNY_API_KEY
      if (!lib || !key) return json(503, { error: 'bunny_not_configured' })
      const title = str(body.title, 200) || 'oozeki lesson'
      const r = await fetch(`https://video.bunnycdn.com/library/${lib}/videos`, {
        method: 'POST',
        headers: { AccessKey: key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ title }),
      })
      if (!r.ok) {
        console.error('bunny create failed', r.status, await r.text().catch(() => ''))
        return json(502, { error: 'bunny' })
      }
      const { guid } = (await r.json()) as { guid: string }
      const expire = Math.floor(Date.now() / 1000) + 6 * 3600
      const signature = createHash('sha256').update(`${lib}${key}${expire}${guid}`).digest('hex')
      return json(200, { ok: true, videoId: guid, libraryId: lib, expire, signature })
    }

    case 'telegram.setup': {
      if (!tgToken()) return json(503, { error: 'no_bot' })
      const r = await tg('setWebhook', {
        url: 'https://oozeki.app/api/telegram',
        secret_token: tgSecret(),
        allowed_updates: ['message', 'callback_query', 'chat_join_request', 'my_chat_member'],
      })
      return r.ok ? json(200, { ok: true }) : json(502, { error: 'telegram', detail: r.description })
    }

    case 'lesson.notify': {
      // Жаңы сабак тууралуу: Telegram'ын байлаган окуучуларга жекеме-жеке + курстун тобуна (General)
      if (!isUuid(body.id)) return json(400, { error: 'bad_id' })
      if (!tgToken()) return json(503, { error: 'no_bot' })
      const { data: lesson } = await db.from('lessons').select('id,title_ky,kind,section,module_id,sort').eq('id', body.id as string).maybeSingle()
      if (!lesson) return json(404, { error: 'no_lesson' })
      const { data: mod } = await db.from('modules').select('id,course_id,title_ky,required_level').eq('id', lesson.module_id).maybeSingle()
      if (!mod) return json(404, { error: 'no_module' })
      const [{ data: course }, { data: mods }, { data: siblings }] = await Promise.all([
        db.from('courses').select('id,title_ky,tg_chat_id').eq('id', mod.course_id).maybeSingle(),
        db.from('modules').select('id').eq('course_id', mod.course_id).order('sort'),
        db.from('lessons').select('id,kind,section').eq('module_id', mod.id).order('sort'),
      ])
      if (!course) return json(404, { error: 'no_course' })
      const mi = (mods ?? []).findIndex((m) => m.id === mod.id) + 1
      const vids = (siblings ?? []).filter((l) => l.kind === 'video' && !l.section)
      const li = vids.findIndex((l) => l.id === lesson.id) + 1
      const num = li > 0 ? `${mi}.${li} ` : ''
      const icon = lesson.kind === 'homework' ? '📄' : '▶'
      const text = `🆕 Жаңы сабак — «${course.title_ky}»\n\nМодуль ${mi}: ${mod.title_ky}\n${icon} ${num}${lesson.title_ky}`
      const markup = { inline_keyboard: [[{ text: 'Сайтта көрүү', url: `https://oozeki.app/kabinet/${course.id}/${lesson.id}` }]] }

      // Бул модулду көрө алгандар (деңгээли жетет) жана Telegram'ын байлагандар
      const { data: enr } = await db.from('enrollments').select('user_id').eq('course_id', course.id).gte('level', Math.max(1, mod.required_level ?? 1))
      const ids = (enr ?? []).map((e) => e.user_id as string)
      const { data: links } = ids.length ? await db.from('tg_links').select('telegram_id').in('user_id', ids) : { data: [] as { telegram_id: number }[] }
      let sent = 0
      const all = links ?? []
      for (let i = 0; i < all.length; i += 25) {
        const res = await Promise.all(all.slice(i, i + 25).map((l) => tg('sendMessage', { chat_id: l.telegram_id, text, reply_markup: markup, disable_web_page_preview: true })))
        sent += res.filter((r) => r.ok).length
        if (i + 25 < all.length) await new Promise((r) => setTimeout(r, 1100)) // Telegram: ~30 билдирүү/сек
      }
      let group = false
      if (course.tg_chat_id) {
        const r = await tg('sendMessage', { chat_id: course.tg_chat_id, text, reply_markup: markup, disable_web_page_preview: true }) // темасыз = General
        group = r.ok
        if (!r.ok) console.error('tg group notify failed', r.description)
      }
      return json(200, { ok: true, sent, total: all.length, group })
    }

    case 'buyers.broadcast': {
      // Курсту САТЫП АЛГАНДАРГА (төлөмү бар) бот аркылуу сүрөт + жазуу. mode 'self' — адегенде админдин өзүнө сыноо.
      // Топто жок болсо — жеке чакыруу баскычы кошулат. Бөлүк-бөлүк: offset/limit (Telegram лимити жана функциянын убактысы үчүн).
      if (!tgToken()) return json(503, { error: 'no_bot' })
      const caption = str(body.caption, 1000)
      const photo = str(body.photo, 300)
      const btnText = str(body.button_text, 60)
      const btnUrl = str(body.button_url, 300)
      const joinText = str(body.join_text, 300)
      if (!caption || !/^https:\/\/oozeki\.app\//.test(photo) || !btnText || !/^https:\/\/t\.me\//.test(btnUrl)) return json(400, { error: 'bad_input' })
      const { data: course } = await db.from('courses').select('id,title_ky,tg_chat_id').not('tg_chat_id', 'is', null).limit(1).maybeSingle()
      if (!course?.tg_chat_id) return json(404, { error: 'no_course' })
      let ids: string[]
      if (body.mode === 'self') ids = [g.uid!]
      else {
        const { data: enr } = await db.from('enrollments').select('user_id').eq('course_id', course.id).not('payment_id', 'is', null)
        ids = [...new Set((enr ?? []).map((e) => e.user_id as string))].sort()
      }
      const { data: links } = ids.length ? await db.from('tg_links').select('user_id,telegram_id').in('user_id', ids).order('user_id') : { data: [] as { user_id: string; telegram_id: number }[] }
      const all = links ?? []
      const offset = int(body.offset, 0, 10_000)
      const part = all.slice(offset, offset + int(body.limit ?? 8, 1, 10))
      let sent = 0, failed = 0, notInGroup = 0
      const errors: string[] = []
      for (const [k, l] of part.entries()) {
        const m = await tg<{ status: string }>('getChatMember', { chat_id: course.tg_chat_id, user_id: l.telegram_id })
        const member = m.ok && !['left', 'kicked'].includes(m.result?.status ?? 'left')
        const kb: { text: string; url: string }[][] = []
        let text = caption
        if (!member) {
          notInGroup++
          const url = await groupLink(l.user_id as string, course.tg_chat_id as number)
          if (url) {
            kb.push([{ text: '▶ Топко кирүү', url }])
            if (joinText) text = `${caption}\n\n${joinText}`
          }
        }
        kb.push([{ text: btnText, url: btnUrl }])
        let r = await tg<{ message_id: number }>('sendPhoto', { chat_id: l.telegram_id, photo, caption: text, reply_markup: { inline_keyboard: kb } })
        const wait = (r as { parameters?: { retry_after?: number } }).parameters?.retry_after
        if (!r.ok && r.error_code === 429 && wait) {
          await new Promise((res) => setTimeout(res, (wait + 1) * 1000))
          r = await tg('sendPhoto', { chat_id: l.telegram_id, photo, caption: text, reply_markup: { inline_keyboard: kb } })
        }
        if (r.ok) sent++
        else { failed++; errors.push(String(r.description ?? 'error').slice(0, 80)) }
        if (k < part.length - 1) await new Promise((res) => setTimeout(res, 1500))
      }
      const next = offset + part.length < all.length ? offset + part.length : null
      return json(200, { ok: true, total: all.length, buyers: ids.length, sent, failed, notInGroup, errors, next })
    }

    case 'homework.review': {
      if (!isUuid(body.id)) return json(400, { error: 'bad_id' })
      const status = body.status === 'accepted' ? 'accepted' : body.status === 'returned' ? 'returned' : null
      if (!status) return json(400, { error: 'bad_status' })
      const { error } = await db
        .from('homework')
        .update({ status, comment: optStr(body.comment, 2000), reviewed_at: new Date().toISOString() })
        .eq('id', body.id as string)
      return done(error)
    }

    case 'lesson.delete':
      return done((await db.from('lessons').delete().eq('id', str(body.id, 40))).error)
    case 'move': {
      const table = body.table === 'modules' ? 'modules' : body.table === 'lessons' ? 'lessons' : null
      if (!table || !isUuid(body.id)) return json(400, { error: 'bad_move' })
      return moveSort(db, table, body.id as string, Number(body.dir))
    }
  }
  return json(400, { error: 'bad_action' })
}
