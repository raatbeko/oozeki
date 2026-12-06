// Курстун жабык Telegram-каналы.
// POST /api/telegram { course }        — кабинеттен: ботко шилтеме (бир жолку код менен) → { url }
// POST /api/telegram (Telegram webhook) — /start <код>, каналга арыздар, бот каналга админ болгондо
// Каналга кирүү арыз аркылуу гана: бот арыз берген адам курсту сатып алганын текшерип, кабыл алат же четке кагат.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { adminClient, badOrigin, getUser, json } from './_supa.js'
import { tg, tgSecret } from './_tg.js'

const SITE = 'https://oozeki.app'
let botName: string | null = null

async function botUsername(): Promise<string | null> {
  if (botName) return botName
  const me = await tg<{ username: string }>('getMe', {})
  botName = me.ok && me.result ? me.result.username : null
  return botName
}

const say = (chatId: number, text: string, extra: Record<string, unknown> = {}) =>
  tg('sendMessage', { chat_id: chatId, text, disable_web_page_preview: true, ...extra })

/** Колдонуучунун Telegram-каналы бар курстары (төлөнгөн). */
async function paidChannels(userId: string) {
  const db = adminClient()
  const { data } = await db.from('enrollments').select('level, courses!inner(id,title_ky,tg_chat_id)').eq('user_id', userId).gt('level', 0)
  return (data ?? [])
    .map((e) => (Array.isArray(e.courses) ? e.courses[0] : e.courses) as { id: string; title_ky: string; tg_chat_id: number | null } | null)
    .filter((c): c is { id: string; title_ky: string; tg_chat_id: number } => !!c?.tg_chat_id)
}

/** Ар бир каналга жеке шилтеме: арыз аркылуу гана, 1 күн жарактуу. */
async function sendInvites(userId: string, chatId: number) {
  const courses = await paidChannels(userId)
  if (!courses.length) {
    await say(chatId, `Сизде Telegram-каналы бар төлөнгөн курс азырынча жок.\nКурстар: ${SITE}/kurstar`)
    return
  }
  const buttons: { text: string; url: string }[][] = []
  for (const c of courses) {
    const link = await tg<{ invite_link: string }>('createChatInviteLink', {
      chat_id: c.tg_chat_id,
      name: `oozeki ${userId.slice(0, 8)}`,
      creates_join_request: true,
      expire_date: Math.floor(Date.now() / 1000) + 86400,
    })
    if (link.ok && link.result) buttons.push([{ text: `▶ ${c.title_ky}`, url: link.result.invite_link }])
    else console.error('tg invite failed', c.id, link.description)
  }
  if (!buttons.length) {
    await say(chatId, 'Шилтеме түзүлгөн жок. Бир аздан кийин кайра /start басыңыз же авторго жазыңыз.')
    return
  }
  await say(chatId, 'Аккаунтуңуз байланды ✓\nТөмөнкү баскычты басып, «Кошулууга арыз» жөнөтүңүз — бот дароо кабыл алат.', {
    reply_markup: { inline_keyboard: buttons },
  })
}

type Update = {
  message?: { chat: { id: number; type: string }; from?: { id: number; username?: string }; text?: string }
  chat_join_request?: { chat: { id: number; title?: string }; from: { id: number; username?: string }; user_chat_id?: number }
  my_chat_member?: { chat: { id: number; type: string; title?: string }; new_chat_member: { status: string } }
}

async function onUpdate(u: Update) {
  const db = adminClient()

  if (u.my_chat_member) {
    const { chat, new_chat_member } = u.my_chat_member
    if (chat.type === 'channel' || chat.type === 'supergroup') {
      await db.from('tg_chats').upsert({ id: chat.id, title: chat.title ?? null, is_admin: new_chat_member.status === 'administrator', updated_at: new Date().toISOString() })
    }
    return
  }

  if (u.chat_join_request) {
    const r = u.chat_join_request
    const dm = r.user_chat_id ?? r.from.id
    const [{ data: link }, { data: course }] = await Promise.all([
      db.from('tg_links').select('user_id').eq('telegram_id', r.from.id).maybeSingle(),
      db.from('courses').select('id,title_ky').eq('tg_chat_id', r.chat.id).maybeSingle(),
    ])
    let ok = false
    if (link && course) {
      const { data: enr } = await db.from('enrollments').select('level').eq('user_id', link.user_id).eq('course_id', course.id).maybeSingle()
      ok = (enr?.level ?? 0) > 0
    }
    if (ok) {
      await tg('approveChatJoinRequest', { chat_id: r.chat.id, user_id: r.from.id })
      await say(dm, `Кош келиңиз! «${course!.title_ky}» каналы ачылды 🎉`)
    } else {
      await tg('declineChatJoinRequest', { chat_id: r.chat.id, user_id: r.from.id })
      await say(
        dm,
        link
          ? `Бул курс сиздин аккаунтта сатылып алынган эмес.\n${SITE}/kurstar${course ? `/${course.id}` : ''}`
          : `Адегенде сайттагы кабинетиңизден «Telegram'да көрүү» баскычын басыңыз — ошондо бот сизди тааныйт.\n${SITE}/kabinet`,
      )
    }
    return
  }

  const m = u.message
  if (!m || m.chat.type !== 'private' || !m.from) return
  const text = (m.text ?? '').trim()
  const start = /^\/start(?:\s+([A-Za-z0-9_-]{16,64}))?$/.exec(text)
  const code = start?.[1]

  if (code) {
    const { data: tok } = await db.from('tg_tokens').select('user_id,expires_at').eq('token', code).maybeSingle()
    await db.from('tg_tokens').delete().eq('token', code)
    if (!tok || new Date(tok.expires_at).getTime() < Date.now()) {
      await say(m.chat.id, `Шилтеменин мөөнөтү бүттү. Кабинеттен «Telegram'да көрүү» баскычын кайра басыңыз.\n${SITE}/kabinet`)
      return
    }
    // Бир аккаунт — бир Telegram, биринчи байланган калат (шилтемени досуна берип коюуга болбосун)
    const [{ data: byUser }, { data: byTg }] = await Promise.all([
      db.from('tg_links').select('telegram_id').eq('user_id', tok.user_id).maybeSingle(),
      db.from('tg_links').select('user_id').eq('telegram_id', m.from.id).maybeSingle(),
    ])
    if (byUser && byUser.telegram_id !== m.from.id) {
      await say(m.chat.id, 'Бул сайт аккаунту башка Telegram\'га байланган. Бир аккаунт — бир Telegram.\nTelegram\'ды алмаштыруу керек болсо, авторго жазыңыз.')
      return
    }
    if (byTg && byTg.user_id !== tok.user_id) {
      await say(m.chat.id, 'Бул Telegram башка сайт аккаунтуна байланган. Бир Telegram — бир аккаунт.\nАлмаштыруу керек болсо, авторго жазыңыз.')
      return
    }
    if (!byUser) await db.from('tg_links').insert({ user_id: tok.user_id, telegram_id: m.from.id, username: m.from.username ?? null })
    await sendInvites(tok.user_id, m.chat.id)
    return
  }

  const { data: link } = await db.from('tg_links').select('user_id').eq('telegram_id', m.from.id).maybeSingle()
  if (link) await sendInvites(link.user_id, m.chat.id)
  else await say(m.chat.id, `Салам! Курстун каналына кирүү үчүн сайттагы кабинетиңизден «Telegram'да көрүү» баскычын басыңыз.\n${SITE}/kabinet`)
}

export async function POST(request: Request): Promise<Response> {
  const header = request.headers.get('x-telegram-bot-api-secret-token')
  if (header !== null) {
    const a = Buffer.from(header)
    const b = Buffer.from(tgSecret())
    if (a.length !== b.length || !timingSafeEqual(a, b)) return json(401, { error: 'bad_secret' })
    const update = (await request.json().catch(() => null)) as Update | null
    if (update) {
      try {
        await onUpdate(update)
      } catch (e) {
        console.error('tg update failed', e instanceof Error ? e.message : e)
      }
    }
    return json(200, { ok: true }) // Telegram кайра жөнөтпөсүн
  }

  // Кабинеттен: ботко шилтеме
  if (badOrigin(request)) return json(403, { error: 'forbidden' })
  const [auth, body] = await Promise.all([getUser(request), request.json().catch(() => null) as Promise<{ course?: unknown } | null>])
  if (!auth) return json(401, { error: 'auth' })
  const courseId = String(body?.course ?? '')
  const db = adminClient()
  const [{ data: course }, { data: enr }] = await Promise.all([
    db.from('courses').select('tg_chat_id').eq('id', courseId).maybeSingle(),
    db.from('enrollments').select('level').eq('user_id', auth.user.id).eq('course_id', courseId).maybeSingle(),
  ])
  if (!enr || enr.level < 1) return json(403, { error: 'not_enrolled' })
  if (!course?.tg_chat_id) return json(404, { error: 'no_channel' })
  const bot = await botUsername()
  if (!bot) return json(503, { error: 'no_bot' })
  const token = randomBytes(18).toString('base64url')
  const { error } = await db.from('tg_tokens').insert({ token, user_id: auth.user.id, expires_at: new Date(Date.now() + 3600_000).toISOString() })
  if (error) return json(500, { error: 'db' })
  return json(200, { url: `https://t.me/${bot}?start=${token}` })
}
