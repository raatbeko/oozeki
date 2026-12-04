// GET  /api/finik-pay            → { enabled, test } — баскычты көрсөтөбүзбү
// GET  /api/finik-pay?order=uuid → { status, test }  — өз заказынын абалы
// POST /api/finik-pay            → { url }           — төлөм барагынын дареги
import { randomUUID } from 'node:crypto'
import { adminClient, badOrigin, getUser, isAdmin, json } from './_supa.js'
import { createFinikPayment, finikConfig, keyFingerprint, pemShape } from './_finik.js'

const TTL_MS = 30 * 60_000
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** Бардык сатып алуучуларга ачыкпы: prod жана FINIK_PUBLIC=1. Болбосо админ гана. */
const isPublic = (env: string) => env === 'prod' && process.env.FINIK_PUBLIC?.trim() === '1'

export async function GET(request: Request): Promise<Response> {
  if (badOrigin(request)) return json(403, { error: 'forbidden' })
  const cfg = finikConfig()
  if (!cfg) return json(200, { enabled: false })
  const auth = await getUser(request)
  if (!auth) return json(401, { error: 'auth' })

  const order = new URL(request.url).searchParams.get('order')
  if (order === null) {
    // Сыноо режиминде же FINIK_PUBLIC=1 коюлганга чейин баскычты админ гана көрөт
    return json(200, { enabled: isPublic(cfg.env) || (await isAdmin(auth.user.id)), test: cfg.env === 'beta' })
  }
  if (!UUID.test(order)) return json(400, { error: 'bad_order' })
  const { data, error } = await adminClient().from('finik_orders').select('status,env').eq('id', order).eq('user_id', auth.user.id).maybeSingle()
  if (error) return json(500, { error: 'db' })
  if (!data) return json(404, { error: 'no_order' })
  return json(200, { status: data.status, test: data.env === 'beta' })
}

export async function POST(request: Request): Promise<Response> {
  if (badOrigin(request)) return json(403, { error: 'forbidden' })
  const cfg = finikConfig()
  if (!cfg) return json(503, { error: 'not_configured' })
  const [auth, body] = await Promise.all([
    getUser(request),
    request.json().catch(() => null) as Promise<{ course?: unknown; level?: unknown; lang?: unknown } | null>,
  ])
  if (!auth) return json(401, { error: 'auth' })
  if (!body) return json(400, { error: 'bad_json' })
  const uid = auth.user.id
  const courseId = String(body.course ?? '')
  const lang = body.lang === 'ru' ? 'ru' : 'ky'
  const db = adminClient()

  const [rate, admin] = await Promise.all([
    db.rpc('hit_rate', { p_user: uid, p_bucket: 'finik', p_window_sec: 600, p_limit: 10 }),
    isAdmin(uid),
  ])
  if (rate.error || rate.data !== true) return json(429, { error: 'rate_limited' })
  if (!isPublic(cfg.env) && !admin) return json(403, { error: 'test_mode' })

  const [courseRes, tariffsRes, enrRes, pendingRes] = await Promise.all([
    db.from('courses').select('id,title_ky,title_ru,published').eq('id', courseId).maybeSingle(),
    db.from('tariffs').select('id,level,price_som,active').eq('course_id', courseId),
    db.from('enrollments').select('level').eq('user_id', uid).eq('course_id', courseId).maybeSingle(),
    db.from('payments').select('id').eq('user_id', uid).eq('course_id', courseId).eq('status', 'pending').limit(1),
  ])
  // Бир суроо да катасыз өтүшү керек: болбосо баа же жеткиликтүүлүк туура эмес эсептелет
  if (courseRes.error || tariffsRes.error || enrRes.error || pendingRes.error) return json(500, { error: 'db' })
  const course = courseRes.data
  if (!course || (!course.published && !admin)) return json(404, { error: 'no_course' })
  const tariffs = tariffsRes.data
  const tariff = tariffs.find((x) => x.level === Number(body.level) && x.active)
  if (!tariff) return json(400, { error: 'no_tariff' })
  const currentLevel = enrRes.data?.level ?? 0
  if (currentLevel >= tariff.level) return json(409, { error: 'already_open' })
  if (pendingRes.data.length) return json(409, { error: 'receipt_pending' }) // чек менен да, Finik менен да төлөп койбосун
  const amount = tariff.price_som - (tariffs.find((x) => x.level === currentLevel)?.price_som ?? 0)
  if (amount <= 0) return json(400, { error: 'bad_amount' })

  // Кайра басса — ошол эле төлөм барагы (эки заказ ачылып, эки жолу төлөнбөсүн)
  const open = await db
    .from('finik_orders')
    .select('pay_url')
    .match({ user_id: uid, course_id: courseId, tariff_id: tariff.id, amount, env: cfg.env, status: 'created' })
    .not('pay_url', 'is', null)
    .gt('expires_at', new Date(Date.now() + 5 * 60_000).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
  if (open.error) return json(500, { error: 'db' })
  if (open.data[0]?.pay_url) return json(200, { url: open.data[0].pay_url })

  // Заказ адегенде базага жазылат: webhook андан мурун келе албайт
  const id = randomUUID()
  const expiresAt = Date.now() + TTL_MS
  const ins = await db.from('finik_orders').insert({
    id, user_id: uid, course_id: courseId, tariff_id: tariff.id, level: tariff.level, amount, env: cfg.env, expires_at: new Date(expiresAt).toISOString(),
  })
  if (ins.error) return json(500, { error: 'db' })
  try {
    const url = await createFinikPayment(cfg, { orderId: id, amount, courseId, description: lang === 'ru' ? course.title_ru : course.title_ky, lang, expiresAt })
    const upd = await db.from('finik_orders').update({ pay_url: url }).eq('id', id)
    if (upd.error) console.error('finik pay_url not saved', upd.error.code)
    return json(200, { url })
  } catch (e) {
    console.error('finik create failed', e instanceof Error ? e.message : 'unknown')
    if (e instanceof Error && e.message.includes('DECODER')) console.error('finik key shape', pemShape(process.env.FINIK_PRIVATE_PEM))
    if (e instanceof Error && e.message.includes('Permission Denied'))
      console.error('finik key id', keyFingerprint(cfg.privateKey), 'acc', cfg.accountId.length, cfg.accountId.slice(0, 4), 'apikey', cfg.apiKey.length)
    // Таймаутта төлөм Finik'те түзүлүп калышы мүмкүн, ошондуктан заказ өчпөйт: webhook келсе, иштетилет
    await db.from('finik_orders').update({ status: 'failed' }).eq('id', id).eq('status', 'created')
    return json(502, { error: 'finik_unavailable' })
  }
}
