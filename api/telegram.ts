// Курстун жабык Telegram-каналы.
// POST /api/telegram { course }        — кабинеттен: ботко шилтеме (бир жолку код менен) → { url }
// POST /api/telegram { link: true }    — кабинеттен: курсу жок аккаунтту Telegram'га байлоо (боттон сатып алгандар үчүн)
// POST /api/telegram (Telegram webhook) — сатып алуу, /start <код>, каналга арыздар, бот каналга админ болгондо
// POST /api/telegram + x-drip-secret   — pg_cron: гайддан кийинки билдирүүлөр (_drip.ts)
// Каналга кирүү арыз аркылуу гана: бот арыз берген адам курсту сатып алганын текшерип, кабыл алат же четке кагат.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { adminClient, badOrigin, getUser, json } from './_supa.js'
import { waitUntil } from '@vercel/functions'
import { BTN, botUsername, buy, ensureMenuButton, isBotAccount, linkedUser, menu, paidChannels, paidMenu, say, sendInvites, SITE, siteLogin, welcome } from './_bot.js'
import { dripAllowed, runDrip } from './_drip.js'
import { onButton, sendGuide } from './_guide.js'
import { tg, tgSecret, type TgUser } from './_tg.js'

type Update = {
  message?: { chat: { id: number; type: string }; from?: TgUser; text?: string }
  chat_join_request?: { chat: { id: number; title?: string }; from: { id: number; username?: string }; user_chat_id?: number }
  callback_query?: Parameters<typeof onButton>[0]
  my_chat_member?: { chat: { id: number; type: string; title?: string }; new_chat_member: { status: string } }
}

/** Бот ачкан аккаунтту күтүп турган код боюнча сайттагы аккаунтка кошот. */
async function mergeInto(chatId: number, telegramId: number, done: string) {
  const db = adminClient()
  const { data: wait } = await db.from('tg_tokens').select('token,user_id').eq('telegram_id', telegramId).maybeSingle()
  const r = wait ? await db.rpc('tg_merge', { p_token: wait.token, p_tg: telegramId }) : { data: 'expired', error: null }
  if (r.error) throw new Error(`merge_${r.error.code}`)
  if (wait && (r.data === 'merged' || r.data === 'same')) await sendInvites(wait.user_id, chatId, done)
  else if (r.data === 'has_tg') await say(chatId, 'Ал аккаунтка башка Telegram байланган. Авторго жазыңыз.')
  else await say(chatId, `Убакыт өтүп кетти. Кабинеттен баскычты кайра басыңыз.\n${SITE}/kabinet`)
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
          : `Курсту сайттан сатып алсаңыз — кабинетиңизден «Telegram'да көрүү» баскычын басыңыз, бот сизди тааныйт:\n${SITE}/kabinet\n\nАли ала элек болсоңуз — «${BTN.buy}» баскычын басыңыз.`,
        link ? {} : menu,
      )
    }
    return
  }

  if (u.callback_query) return onButton(u.callback_query)

  const m = u.message
  if (!m || m.chat.type !== 'private' || !m.from) return
  waitUntil(ensureMenuButton())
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
      if (!(await isBotAccount(byTg.user_id))) {
        await say(m.chat.id, 'Бул Telegram башка сайт аккаунтуна байланган. Бир Telegram — бир аккаунт.\nАлмаштыруу керек болсо, авторго жазыңыз.')
        return
      }
      await db.from('tg_tokens').delete().eq('telegram_id', m.from.id)
      const { error } = await db
        .from('tg_tokens')
        .insert({ token: code, user_id: tok.user_id, telegram_id: m.from.id, expires_at: new Date(Date.now() + 10 * 60_000).toISOString() })
      if (error) throw new Error(`merge_token_${error.code}`)
      // Ботту жөн гана ачып көргөн (эч нерсе албаган) — суроосуз байланат
      if (!(await paidChannels(byTg.user_id)).length) {
        await mergeInto(m.chat.id, m.from.id, 'Аккаунтуңуз байланды.')
        return
      }
      // Боттон сатып алган адам сайтка почтасы менен кирди: курс ошол аккаунтка өтөт. Адегенде макулдугун сурайбыз —
      // болбосо бирөөнүн шилтемесин баскан адам курсун башкага берип коёт.
      const { data: target } = await db.from('profiles').select('email').eq('id', tok.user_id).maybeSingle()
      await say(m.chat.id, `Курсуңуз сайттагы ушул аккаунтка өтөт:\n${target?.email ?? '—'}\n\nБул сиздин почтаңызбы? Сиздики болсо гана макул болуңуз.`, {
        reply_markup: { keyboard: [[{ text: BTN.yes }], [{ text: BTN.no }]], resize_keyboard: true, one_time_keyboard: true },
      })
      return
    }
    if (!byUser) {
      const { error } = await db.from('tg_links').insert({ user_id: tok.user_id, telegram_id: m.from.id, username: m.from.username ?? null })
      if (error) throw new Error(`link_${error.code}`)
    }
    await sendInvites(tok.user_id, m.chat.id, 'Аккаунтуңуз байланды.')
    return
  }

  if (text === BTN.no) {
    await db.from('tg_tokens').delete().eq('telegram_id', m.from.id)
    await say(m.chat.id, 'Макул, эч нерсе өзгөргөн жок.', paidMenu)
    return
  }
  if (text === BTN.yes) {
    await mergeInto(m.chat.id, m.from.id, `Даяр. Эми курс сайттагы аккаунтуңузда: ${SITE}/kabinet`)
    return
  }

  if (text === '/start bashtoo') return sendGuide(m.chat.id)

  const uid = await linkedUser(m.from.id)
  if (text === BTN.buy || text === '/buy' || text === '/start buy') await buy(m.chat.id, m.from, uid)
  else if (text === BTN.site) await siteLogin(m.chat.id, uid)
  else if (uid && (text !== BTN.help || (await paidChannels(uid)).length)) {
    if (/^\/start\b/.test(text) && !(await paidChannels(uid)).length) return plainStart(m.chat.id)
    await sendInvites(uid, m.chat.id)
  } else if (/^\/start\b/.test(text)) await plainStart(m.chat.id)
  else await welcome(m.chat.id)
}

/** Жөн эле «Старт» (төлөбөгөн адам): меню, анан ошол эле гайд жана 5 билдирүүлүк чынжыр. */
async function plainStart(chatId: number) {
  await welcome(chatId)
  await sendGuide(chatId, 'start')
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

  // Supabase pg_cron: кезеги келген билдирүүлөр
  const drip = request.headers.get('x-drip-secret')
  if (drip !== null) {
    if (!(await dripAllowed(drip))) return json(401, { error: 'bad_secret' })
    try {
      return json(200, await runDrip())
    } catch (e) {
      console.error('drip failed', e instanceof Error ? e.message : 'unknown')
      return json(500, { error: 'drip' })
    }
  }

  // Кабинеттен: ботко шилтеме
  if (badOrigin(request)) return json(403, { error: 'forbidden' })
  const [auth, body] = await Promise.all([getUser(request), request.json().catch(() => null) as Promise<{ course?: unknown; link?: unknown } | null>])
  if (!auth) return json(401, { error: 'auth' })
  const db = adminClient()
  if (body?.link === true) {
    const rate = await db.rpc('hit_rate', { p_user: auth.user.id, p_bucket: 'tg_link', p_window_sec: 600, p_limit: 10 })
    if (rate.error || rate.data !== true) return json(429, { error: 'rate_limited' })
  } else {
    const courseId = String(body?.course ?? '')
    const [{ data: course }, { data: enr }] = await Promise.all([
      db.from('courses').select('tg_chat_id').eq('id', courseId).maybeSingle(),
      db.from('enrollments').select('level').eq('user_id', auth.user.id).eq('course_id', courseId).maybeSingle(),
    ])
    if (!enr || enr.level < 1) return json(403, { error: 'not_enrolled' })
    if (!course?.tg_chat_id) return json(404, { error: 'no_channel' })
  }
  const bot = await botUsername()
  if (!bot) return json(503, { error: 'no_bot' })
  const token = randomBytes(18).toString('base64url')
  const { error } = await db.from('tg_tokens').insert({ token, user_id: auth.user.id, expires_at: new Date(Date.now() + 3600_000).toISOString() })
  if (error) return json(500, { error: 'db' })
  return json(200, { url: `https://t.me/${bot}?start=${token}` })
}
