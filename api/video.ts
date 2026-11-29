// Сабактын видеосу: GET /api/video?lesson=<id>
// Жеткиликтүүлүк RLS аркылуу (can_view_lesson) текшерилет, анан Bunny Stream'дин убактылуу шилтемеси берилет.
import { createHash } from 'node:crypto'
import { badOrigin, getUser, json, userClient } from './_supa.js'

const TTL = 60 * 60 // 1 саат

export async function GET(request: Request): Promise<Response> {
  if (badOrigin(request)) return json(403, { error: 'forbidden' })
  const lesson = new URL(request.url).searchParams.get('lesson') ?? ''
  const auth = await getUser(request).catch(() => null)
  // Бекер превью кирбей туруп да ачылат — анда анонимдүү кардар.
  const db = userClient(auth?.token ?? process.env.VITE_SUPABASE_ANON_KEY ?? '')
  const { data } = await db.from('lesson_content').select('video_id,video_provider').eq('lesson_id', lesson).maybeSingle()
  if (!data?.video_id) return json(404, { error: 'no_video' })

  if (data.video_provider === 'youtube') {
    return json(200, { url: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(data.video_id)}?rel=0&modestbranding=1` })
  }

  const library = process.env.BUNNY_LIBRARY_ID
  const key = process.env.BUNNY_TOKEN_KEY
  // Ачкычсыз кол коюлбаган (түбөлүк) шилтеме бербейбиз
  if (!library || !key) return json(503, { error: 'bunny_not_configured' })
  const base = `https://iframe.mediadelivery.net/embed/${library}/${encodeURIComponent(data.video_id)}`
  const expires = Math.floor(Date.now() / 1000) + TTL
  const token = createHash('sha256').update(key + data.video_id + expires).digest('hex')
  return json(200, { url: `${base}?token=${token}&expires=${expires}` })
}
