// GET  /api/finik-pay            → { enabled, test } — баскычты көрсөтөбүзбү
// GET  /api/finik-pay?order=uuid → { status, test }  — өз заказынын абалы
// POST /api/finik-pay            → { url }           — төлөм барагынын дареги
import { adminClient, badOrigin, getUser, isAdmin, json } from './_supa.js'
import { finikConfig } from './_finik.js'
import { createOrder, isPublic } from './_order.js'

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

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
  if (!finikConfig()) return json(503, { error: 'not_configured' })
  const [auth, body] = await Promise.all([
    getUser(request),
    request.json().catch(() => null) as Promise<{ course?: unknown; level?: unknown; lang?: unknown } | null>,
  ])
  if (!auth) return json(401, { error: 'auth' })
  if (!body) return json(400, { error: 'bad_json' })
  const r = await createOrder({ uid: auth.user.id, courseId: String(body.course ?? ''), level: Number(body.level), lang: body.lang === 'ru' ? 'ru' : 'ky' })
  return json(r.status, r.body)
}
