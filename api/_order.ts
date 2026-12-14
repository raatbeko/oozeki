// Finik заказын түзүү: сайт (finik-pay.ts) жана Telegram-бот (_bot.ts) бир эле эрежени колдонот.
import { randomUUID } from 'node:crypto'
import { adminClient, isAdmin } from './_supa.js'
import { createFinikPayment, finikConfig, keyFingerprint, pemShape } from './_finik.js'

const TTL_MS = 30 * 60_000

/** Бардык сатып алуучуларга ачыкпы: prod жана FINIK_PUBLIC=1. Болбосо админ гана. */
export const isPublic = (env: string) => env === 'prod' && process.env.FINIK_PUBLIC?.trim() === '1'

export interface OrderResult {
  status: number
  body: { url?: string; error?: string }
}
const reply = (status: number, body: OrderResult['body']): OrderResult => ({ status, body })

/** Төлөм барагынын дареги. price — тарифтин баасынын ордуна (бот гана берет, сайттан келбейт). redirect — төлөгөндөн кийин кайда кайтат (жок болсо — сайттагы кабинет). */
export async function createOrder(p: { uid: string; courseId: string; level: number; lang: 'ky' | 'ru'; redirect?: string; price?: number }): Promise<OrderResult> {
  const cfg = finikConfig()
  if (!cfg) return reply(503, { error: 'not_configured' })
  const { uid, courseId, lang } = p
  const db = adminClient()

  const [rate, admin] = await Promise.all([
    db.rpc('hit_rate', { p_user: uid, p_bucket: 'finik', p_window_sec: 600, p_limit: 10 }),
    isAdmin(uid),
  ])
  if (rate.error || rate.data !== true) return reply(429, { error: 'rate_limited' })
  if (!isPublic(cfg.env) && !admin) return reply(403, { error: 'test_mode' })

  const [courseRes, tariffsRes, enrRes, pendingRes] = await Promise.all([
    db.from('courses').select('id,title_ky,title_ru,published').eq('id', courseId).maybeSingle(),
    db.from('tariffs').select('id,level,price_som,active').eq('course_id', courseId),
    db.from('enrollments').select('level').eq('user_id', uid).eq('course_id', courseId).maybeSingle(),
    db.from('payments').select('id').eq('user_id', uid).eq('course_id', courseId).eq('status', 'pending').limit(1),
  ])
  // Бир суроо да катасыз өтүшү керек: болбосо баа же жеткиликтүүлүк туура эмес эсептелет
  if (courseRes.error || tariffsRes.error || enrRes.error || pendingRes.error) return reply(500, { error: 'db' })
  const course = courseRes.data
  if (!course || (!course.published && !admin)) return reply(404, { error: 'no_course' })
  const tariffs = tariffsRes.data
  const tariff = tariffs.find((x) => x.level === p.level && x.active)
  if (!tariff) return reply(400, { error: 'no_tariff' })
  const currentLevel = enrRes.data?.level ?? 0
  if (currentLevel >= tariff.level) return reply(409, { error: 'already_open' })
  if (pendingRes.data.length) return reply(409, { error: 'receipt_pending' }) // чек менен да, Finik менен да төлөп койбосун
  const amount = (p.price ?? tariff.price_som) - (tariffs.find((x) => x.level === currentLevel)?.price_som ?? 0)
  if (amount <= 0) return reply(400, { error: 'bad_amount' })

  // Кайра басса — ошол эле төлөм барагы (эки заказ ачылып, эки жолу төлөнбөсүн)
  const open = await db
    .from('finik_orders')
    .select('pay_url')
    .match({ user_id: uid, course_id: courseId, tariff_id: tariff.id, amount, env: cfg.env, status: 'created' })
    .not('pay_url', 'is', null)
    .gt('expires_at', new Date(Date.now() + 5 * 60_000).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
  if (open.error) return reply(500, { error: 'db' })
  if (open.data[0]?.pay_url) return reply(200, { url: open.data[0].pay_url })

  // Заказ адегенде базага жазылат: webhook андан мурун келе албайт
  const id = randomUUID()
  const expiresAt = Date.now() + TTL_MS
  const ins = await db.from('finik_orders').insert({
    id, user_id: uid, course_id: courseId, tariff_id: tariff.id, level: tariff.level, amount, env: cfg.env, expires_at: new Date(expiresAt).toISOString(),
  })
  if (ins.error) return reply(500, { error: 'db' })
  try {
    const pay = { orderId: id, amount, courseId, description: lang === 'ru' ? course.title_ru : course.title_ky, lang, expiresAt }
    const url = await createFinikPayment(cfg, { ...pay, redirect: p.redirect }).catch((e: unknown) => {
      // Finik башка доменге кайтарууга макул болбосо — кадимки сайттагы дарек менен
      if (!p.redirect || !(e instanceof Error) || !/^finik_http_4/.test(e.message)) throw e
      console.error('finik redirect rejected', e.message)
      return createFinikPayment(cfg, pay)
    })
    const upd = await db.from('finik_orders').update({ pay_url: url }).eq('id', id)
    if (upd.error) console.error('finik pay_url not saved', upd.error.code)
    return reply(200, { url })
  } catch (e) {
    console.error('finik create failed', e instanceof Error ? e.message : 'unknown')
    if (e instanceof Error && e.message.includes('DECODER')) console.error('finik key shape', pemShape(process.env.FINIK_PRIVATE_PEM))
    if (e instanceof Error && e.message.includes('Permission Denied'))
      console.error('finik key id', keyFingerprint(cfg.privateKey), 'acc', cfg.accountId.length, cfg.accountId.slice(0, 4), 'apikey', cfg.apiKey.length)
    // Таймаутта төлөм Finik'те түзүлүп калышы мүмкүн, ошондуктан заказ өчпөйт: webhook келсе, иштетилет
    await db.from('finik_orders').update({ status: 'failed' }).eq('id', id).eq('status', 'created')
    return reply(502, { error: 'finik_unavailable' })
  }
}
