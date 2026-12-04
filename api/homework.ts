// Үй тапшырма: GET /api/homework?lesson=<id> → { homework } — өз жообу
//              POST /api/homework { lesson, body, image? } → { homework } — жөнөтүү / кайра жөнөтүү
// Сабакка жеткиликтүүлүк RLS аркылуу текшерилет (can_view_lesson). Скриншот жабык 'homework' bucket'ке түшөт.
import { waitUntil } from '@vercel/functions'
import { adminClient, badOrigin, getUser, json, notifyAdmin, userClient } from './_supa.js'

const MAX_IMAGE_B64 = 4_000_000 // ~3 МБ (браузер мурун эле кичирейтет)
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const TTL = 60 * 60

type Row = { body: string; status: string; comment: string | null; image_path: string | null; updated_at: string }

async function present(row: Row | null) {
  if (!row) return null
  let image_url: string | null = null
  if (row.image_path) {
    const { data } = await adminClient().storage.from('homework').createSignedUrl(row.image_path, TTL)
    image_url = data?.signedUrl ?? null
  }
  return { body: row.body, status: row.status, comment: row.comment, image_url, updated_at: row.updated_at }
}

/** Колдонуучу бул сабакты көрө алабы жана ал үй тапшырмабы. */
async function homeworkLesson(token: string, lesson: string) {
  const db = userClient(token)
  const [content, meta] = await Promise.all([
    db.from('lesson_content').select('lesson_id').eq('lesson_id', lesson).maybeSingle(),
    db.from('lessons').select('id,kind,title_ky,module_id').eq('id', lesson).maybeSingle(),
  ])
  if (!content.data || !meta.data || meta.data.kind !== 'homework') return null
  return meta.data
}

export async function GET(request: Request): Promise<Response> {
  if (badOrigin(request)) return json(403, { error: 'forbidden' })
  const auth = await getUser(request)
  if (!auth) return json(401, { error: 'auth' })
  const lesson = new URL(request.url).searchParams.get('lesson') ?? ''
  if (!UUID.test(lesson)) return json(400, { error: 'bad_lesson' })
  const { data, error } = await adminClient()
    .from('homework')
    .select('body,status,comment,image_path,updated_at')
    .eq('user_id', auth.user.id)
    .eq('lesson_id', lesson)
    .maybeSingle()
  if (error) return json(500, { error: 'db' })
  return json(200, { homework: await present(data as Row | null) })
}

export async function POST(request: Request): Promise<Response> {
  if (badOrigin(request)) return json(403, { error: 'forbidden' })
  const [auth, body] = await Promise.all([
    getUser(request),
    request.json().catch(() => null) as Promise<{ lesson?: unknown; body?: unknown; image?: unknown } | null>,
  ])
  if (!auth) return json(401, { error: 'auth' })
  if (!body) return json(400, { error: 'bad_json' })
  const uid = auth.user.id
  const lesson = String(body.lesson ?? '')
  if (!UUID.test(lesson)) return json(400, { error: 'bad_lesson' })
  const text = typeof body.body === 'string' ? body.body.trim().slice(0, 4000) : ''
  const image = typeof body.image === 'string' && body.image ? body.image : null
  if (image && image.length > MAX_IMAGE_B64) return json(413, { error: 'too_big' })
  if (!text && !image) return json(400, { error: 'empty' })

  const db = adminClient()
  const rate = await db.rpc('hit_rate', { p_user: uid, p_bucket: 'homework', p_window_sec: 600, p_limit: 10 })
  if (rate.error || rate.data !== true) return json(429, { error: 'rate_limited' })
  const meta = await homeworkLesson(auth.token, lesson)
  if (!meta) return json(403, { error: 'no_access' })

  const prev = await db.from('homework').select('image_path,status').eq('user_id', uid).eq('lesson_id', lesson).maybeSingle()
  if (prev.error) return json(500, { error: 'db' })
  if (prev.data?.status === 'accepted') return json(409, { error: 'already_accepted' })

  let image_path = prev.data?.image_path ?? null
  if (image) {
    const bytes = Buffer.from(image, 'base64')
    // JPEG/PNG/WebP гана: биринчи байттарын текшеребиз
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50
    const isWebp = bytes.subarray(8, 12).toString('ascii') === 'WEBP'
    if (!isJpeg && !isPng && !isWebp) return json(400, { error: 'bad_image' })
    const type = isJpeg ? 'image/jpeg' : isPng ? 'image/png' : 'image/webp'
    const path = `${uid}/${lesson}-${Date.now()}.${type.split('/')[1]}`
    const up = await db.storage.from('homework').upload(path, bytes, { contentType: type, upsert: false })
    if (up.error) return json(500, { error: 'upload' })
    if (image_path) await db.storage.from('homework').remove([image_path])
    image_path = path
  }

  const now = new Date().toISOString()
  const { data, error } = await db
    .from('homework')
    .upsert(
      { user_id: uid, lesson_id: lesson, body: text, image_path, status: 'sent', comment: null, updated_at: now, reviewed_at: null },
      { onConflict: 'user_id,lesson_id' },
    )
    .select('body,status,comment,image_path,updated_at')
    .single()
  if (error) return json(500, { error: 'db' })
  // Жөнөткөн тапшырма прогресске кирет
  await db.from('lesson_progress').upsert({ user_id: uid, lesson_id: lesson }, { ignoreDuplicates: true })
  waitUntil(notifyAdmin(`📄 Үй тапшырма: «${meta.title_ky}» — ${auth.user.email ?? uid}`))
  return json(200, { homework: await present(data as Row) })
}
