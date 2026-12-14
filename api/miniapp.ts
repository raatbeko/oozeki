// POST /api/miniapp { initData, op } — боттогу мини-колдонмо (public/tgapp.html).
//   state → курс, баасы, модулдар, төлөнгөнбү
//   buy   → Finik заказы + банктардын шилтемелери
//   join  → жабык топтун шилтемеси;  site → сайтка бир жолку кирүү
// Ким экенин Telegram'дын кол тамгасы айтат (initData), сайттагы сессия керек эмес.
import { adminClient, badOrigin, json } from './_supa.js'
import { botUsername, ensureUser, groupLink, linkedUser, loginLink, offer } from './_bot.js'
import { createOrder } from './_order.js'
import { parseBanks } from './_finik.js'
import { verifyInitData } from './_tg.js'

async function isPaid(uid: string | null, courseId: string): Promise<boolean> {
  if (!uid) return false
  const { data, error } = await adminClient().from('enrollments').select('level').eq('user_id', uid).eq('course_id', courseId).maybeSingle()
  if (error) throw new Error(`enrollment_${error.code}`)
  return (data?.level ?? 0) > 0
}

async function banksOf(url: string) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) })
    return r.ok ? parseBanks(await r.text()) : { banks: [], qr: null }
  } catch {
    return { banks: [], qr: null } // тизме жок болсо — колдонмо Finik барагын өзүн ачат
  }
}

export async function POST(request: Request): Promise<Response> {
  if (badOrigin(request)) return json(403, { error: 'forbidden' })
  const body = (await request.json().catch(() => null)) as { initData?: unknown; op?: unknown } | null
  const user = typeof body?.initData === 'string' ? verifyInitData(body.initData) : null
  if (!user) return json(401, { error: 'auth' })
  try {
    const [o, uid] = await Promise.all([offer(), linkedUser(user.id)])
    if (!o) return json(404, { error: 'no_course' })

    switch (body?.op) {
      case 'state': {
        const [paid, mods] = await Promise.all([
          isPaid(uid, o.id),
          adminClient().from('modules').select('title_ky,lessons(kind)').eq('course_id', o.id).order('sort'),
        ])
        const modules = (mods.data ?? []).map((m) => ({ title: m.title_ky as string, videos: (m.lessons as { kind: string }[]).filter((l) => l.kind === 'video').length }))
        return json(200, { paid, title: o.title, about: o.about, price: o.price, old: o.old, features: o.features, modules })
      }
      case 'buy': {
        const id = uid ?? (await ensureUser(user))
        const bot = await botUsername()
        const r = await createOrder({ uid: id, courseId: o.id, level: o.level, price: o.price, lang: 'ky', redirect: bot ? `https://t.me/${bot}` : undefined })
        if (!r.body.url) return json(r.status, r.body)
        return json(200, { url: r.body.url, ...(await banksOf(r.body.url)) })
      }
      case 'join': {
        if (!uid || !(await isPaid(uid, o.id))) return json(403, { error: 'not_paid' })
        const url = await groupLink(uid, o.chat)
        return url ? json(200, { url }) : json(502, { error: 'telegram' })
      }
      case 'site': {
        if (!uid) return json(403, { error: 'not_paid' })
        const url = await loginLink(uid)
        return url ? json(200, { url }) : json(502, { error: 'login' })
      }
      default:
        return json(400, { error: 'bad_op' })
    }
  } catch (e) {
    console.error('miniapp failed', String(body?.op), e instanceof Error ? e.message : 'unknown')
    return json(500, { error: 'server' })
  }
}
