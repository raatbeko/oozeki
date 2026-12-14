// Ботто курс сатуу: сайтсыз эле сатып алат, төлөйт жана жабык топко кирет.
// Баскычтар — кадимки билдирүүлөр (reply keyboard), ошондуктан webhook'ту кайра жөндөөнүн кереги жок.
import { randomBytes } from 'node:crypto'
import { adminClient } from './_supa.js'
import { createOrder } from './_order.js'
import { tg, type TgUser } from './_tg.js'

export const SITE = 'https://oozeki.app'
/** Ботто гана убактылуу баа (сом). null — тарифтин кадимки баасы. Сайттын баасына тийбейт. */
export const BOT_PRICE: number | null = null
export const BTN = {
  buy: '💳 Курсту сатып алуу',
  my: '▶ Менин курсум',
  site: '🌐 Сайттан көрүү',
  help: '❓ Жардам',
  yes: '✅ Ооба, байлоо',
  no: 'Жок',
} as const

export const menu = {
  reply_markup: { keyboard: [[{ text: BTN.buy }], [{ text: BTN.my }, { text: BTN.site }], [{ text: BTN.help }]], resize_keyboard: true, is_persistent: true },
}

/** Төлөгөндөрдүн менюсу: сатып алуу баскычы жок. */
export const paidMenu = {
  reply_markup: { keyboard: [[{ text: BTN.my }, { text: BTN.site }], [{ text: BTN.help }]], resize_keyboard: true, is_persistent: true },
}

export const APP_URL = `${SITE}/tgapp.html`

let menuSet = false
/** Чаттын ылдыйындагы «Курс» баскычы мини-колдонмону ачат. Ар бир сервер ойгонгондо бир жолу коюлат. */
export async function ensureMenuButton() {
  if (menuSet) return
  const r = await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Курс', web_app: { url: `${APP_URL}?pay=1` } } })
  menuSet = r.ok
  if (!r.ok) console.error('tg menu button failed', r.description)
}

let botName: string | null = null
export async function botUsername(): Promise<string | null> {
  if (botName) return botName
  const me = await tg<{ username: string }>('getMe', {})
  botName = me.ok && me.result ? me.result.username : null
  return botName
}

export const say = (chatId: number, text: string, extra: Record<string, unknown> = {}) =>
  tg('sendMessage', { chat_id: chatId, text, disable_web_page_preview: true, ...extra })

export const som = (n: number) => `${String(n).replace(/\B(?=(\d{3})+$)/g, ' ')} сом`

/** Ботто сатылган курс: жарыяланган, Telegram-тобу бар, эң төмөнкү активдүү тариф. */
export async function offer() {
  const db = adminClient()
  const { data: c, error } = await db.from('courses').select('id,title_ky,description_ky,tg_chat_id').eq('published', true).not('tg_chat_id', 'is', null).limit(1).maybeSingle()
  if (error) throw new Error(`offer_${error.code}`)
  if (!c) return null
  const { data: t, error: tErr } = await db
    .from('tariffs')
    .select('level,price_som,old_price_som,features_ky')
    .eq('course_id', c.id)
    .eq('active', true)
    .order('level')
    .limit(1)
    .maybeSingle()
  if (tErr) throw new Error(`offer_${tErr.code}`)
  if (!t) return null
  return {
    id: c.id as string,
    title: c.title_ky as string,
    about: (c.description_ky ?? '') as string,
    chat: c.tg_chat_id as number,
    level: t.level as number,
    price: BOT_PRICE ?? (t.price_som as number),
    old: t.old_price_som as number | null,
    features: (t.features_ky ?? []) as string[],
  }
}

export async function welcome(chatId: number) {
  const o = await offer()
  if (!o) {
    await say(chatId, `Салам! Азырынча сатылып жаткан курс жок.\n${SITE}`)
    return
  }
  const old = o.old && o.old > o.price ? ` (мурунку баасы ${som(o.old)})` : ''
  await say(
    chatId,
    `Салам! 👋\n\n«${o.title}» курсу\n${o.features.map((f) => `• ${f}`).join('\n')}\n\nБаасы: ${som(o.price)}${old}\n\n` +
      `Төмөнкү «${BTN.buy}» баскычын басып, төлөңүз — жабык топтун шилтемеси ушул жерге дароо келет.\n\n` +
      `Курсту мурун сайттан сатып алсаңыз, кайра төлөбөңүз: кабинетиңизден «Telegram'да көрүү» баскычын басыңыз.\n${SITE}/kabinet`,
    menu,
  )
}

/** Колдонуучунун Telegram-каналы бар курстары (төлөнгөн). */
export async function paidChannels(userId: string) {
  const { data, error } = await adminClient().from('enrollments').select('level, courses!inner(id,title_ky,tg_chat_id)').eq('user_id', userId).gt('level', 0)
  if (error) throw new Error(`enrollments_${error.code}`)
  return (data ?? [])
    .map((e) => (Array.isArray(e.courses) ? e.courses[0] : e.courses) as { id: string; title_ky: string; tg_chat_id: number | null } | null)
    .filter((c): c is { id: string; title_ky: string; tg_chat_id: number } => !!c?.tg_chat_id)
}

/** Жабык топко жеке шилтеме: арыз аркылуу гана, 1 күн жарактуу. */
export async function groupLink(userId: string, chat: number): Promise<string | null> {
  const r = await tg<{ invite_link: string }>('createChatInviteLink', {
    chat_id: chat,
    name: `oozeki ${userId.slice(0, 8)}`,
    creates_join_request: true,
    expire_date: Math.floor(Date.now() / 1000) + 86400,
  })
  if (!r.ok) console.error('tg invite failed', chat, r.description)
  return r.result?.invite_link ?? null
}

export async function sendInvites(userId: string, chatId: number, intro = '') {
  const courses = await paidChannels(userId)
  if (!courses.length) {
    await say(chatId, `${intro ? `${intro}\n\n` : ''}Сизде төлөнгөн курс азырынча жок. Сатып алуу үчүн «${BTN.buy}» баскычын басыңыз.`, menu)
    return
  }
  // Өзүнчө билдирүү: менюну алмаштырат (бир билдирүүдө меню менен шилтеме баскычы чогуу болбойт)
  await say(chatId, `${intro ? `${intro}\n` : ''}✅ Төлөнгөн: ${courses.map((c) => `«${c.title_ky}»`).join(', ')}`, paidMenu)
  const buttons: { text: string; url: string }[][] = []
  for (const c of courses) {
    const url = await groupLink(userId, c.tg_chat_id)
    if (url) buttons.push([{ text: `▶ ${c.title_ky}`, url }])
  }
  if (!buttons.length) {
    await say(chatId, `Топтун шилтемеси түзүлгөн жок. Бир аздан кийин «${BTN.my}» баскычын басыңыз же авторго жазыңыз.`, paidMenu)
    return
  }
  const sent = await say(chatId, `Топко кирүү үчүн төмөнкү баскычты басып, «Кошулууга арыз» жөнөтүңүз — бот дароо кабыл алат.`, {
    reply_markup: { inline_keyboard: buttons },
  })
  if (!sent.ok) console.error('tg invite not sent', sent.description)
}

/** Бот өзү ачкан (почтасыз) аккаунтпу. Белгини сервер гана коёт. */
export async function isBotAccount(userId: string): Promise<boolean> {
  const { data } = await adminClient().auth.admin.getUserById(userId)
  return data.user?.app_metadata?.tg_bot === true
}

export async function linkedUser(telegramId: number): Promise<string | null> {
  const { data, error } = await adminClient().from('tg_links').select('user_id').eq('telegram_id', telegramId).maybeSingle()
  if (error) throw new Error(`link_read_${error.code}`)
  return (data?.user_id as string | undefined) ?? null
}

/** Telegram'дан жаңы аккаунт. Эки билдирүү катар келсе — биринчиси калат (tg_links.telegram_id уникалдуу). */
export async function ensureUser(u: TgUser): Promise<string> {
  const db = adminClient()
  // Кокус бөлүк керек: болбосо бирөө ушул даректи алдын ала каттап коюшу мүмкүн
  const { data, error } = await db.auth.admin.createUser({
    email: `tg-${u.id}-${randomBytes(6).toString('hex')}@tg.oozeki.app`,
    email_confirm: true,
    app_metadata: { tg_bot: true },
    user_metadata: { full_name: [u.first_name, u.last_name].filter(Boolean).join(' ') || u.username || `Telegram ${u.id}` },
  })
  if (error || !data.user) throw new Error(`tg_account_${error?.code ?? 'empty'}`)
  const ins = await db.from('tg_links').insert({ user_id: data.user.id, telegram_id: u.id, username: u.username ?? null })
  if (!ins.error) return data.user.id
  await db.auth.admin.deleteUser(data.user.id)
  const { data: other } = await db.from('tg_links').select('user_id').eq('telegram_id', u.id).maybeSingle()
  if (!other) throw new Error(`tg_link_${ins.error.code}`)
  return other.user_id as string
}

const BUY_ERRORS: Record<string, string> = {
  receipt_pending: 'Сиздин чегиңиз текшерилип жатат. Кайра төлөбөңүз.',
  rate_limited: 'Өтө көп аракет. 10 мүнөттөн кийин кайра басыңыз.',
}
const BUY_RETRY = 'Төлөм азыр ачылган жок. Бир аздан кийин кайра басыңыз.'

export async function buy(chatId: number, from: TgUser, linked: string | null): Promise<void> {
  try {
    const o = await offer()
    if (!o) return await welcome(chatId)
    const uid = linked ?? (await ensureUser(from))
    const bot = await botUsername()
    const r = await createOrder({ uid, courseId: o.id, level: o.level, price: o.price, lang: 'ky', redirect: bot ? `https://t.me/${bot}` : undefined })
    if (r.body.url) {
      await say(
        chatId,
        `«${o.title}» — ${som(o.price)}\n\n1. Төмөнкү баскычты басып, банкыңызды тандап төлөңүз. Баары ушул Telegram'дын ичинде ачылат.\n2. Төлөгөндөн кийин ушул чатка кайтыңыз — топтун шилтемеси өзү келет.\n\n` +
          `Шилтеме 30 мүнөт жарактуу. Убакыт өтүп кетсе, «${BTN.buy}» баскычын кайра басыңыз.`,
        { reply_markup: { inline_keyboard: [[{ text: `Төлөө · ${som(o.price)}`, web_app: { url: `${APP_URL}?pay=1` } }], [{ text: 'Ачылбаса: Finik барагы', url: r.body.url }]] } },
      )
      return
    }
    if (r.body.error === 'already_open') return await sendInvites(uid, chatId, 'Бул курс сизде ачык, кайра төлөбөңүз.')
    await say(chatId, BUY_ERRORS[r.body.error ?? ''] ?? BUY_RETRY, menu)
  } catch (e) {
    console.error('bot buy failed', e instanceof Error ? e.message : 'unknown')
    await say(chatId, BUY_RETRY, menu)
  }
}

/** Бот ачкан аккаунтка — бир жолку кирүү шилтемеси. Google аккаунту барларга — кадимки кабинет. Ката болсо — null. */
export async function loginLink(userId: string): Promise<string | null> {
  const db = adminClient()
  const { data } = await db.auth.admin.getUserById(userId)
  const u = data.user
  if (!u?.email) return null
  if (u.app_metadata?.tg_bot !== true) return `${SITE}/kabinet`
  const link = await db.auth.admin.generateLink({ type: 'magiclink', email: u.email })
  const hash = link.data?.properties?.hashed_token
  if (link.error || !hash) {
    console.error('tg site login failed', link.error?.code)
    return null
  }
  return `${SITE}/tg#${hash}`
}

export async function siteLogin(chatId: number, userId: string | null) {
  if (!userId) {
    await say(chatId, 'Адегенде курсту сатып алыңыз — анан сайтка ушул жерден кире аласыз.', menu)
    return
  }
  const url = await loginLink(userId)
  if (!url) {
    await say(chatId, 'Шилтеме түзүлгөн жок. Бир аздан кийин кайра басыңыз.', menu)
    return
  }
  if (!url.includes('#')) {
    await say(chatId, `Сайтка Google аккаунтуңуз менен кириңиз:\n${url}`, menu)
    return
  }
  await say(
    chatId,
    'Сайтка эки жол менен кирсе болот.\n\n1. Telegram аркылуу: төмөнкү баскычты басыңыз. Шилтеме бир жолку, башкага бербеңиз.\n\n' +
      `2. Почта аркылуу: ${SITE}/kabinet барагына Google менен кирип, «Telegram байлоо» баскычын басыңыз. Курс почтаңыздагы аккаунтка өтөт.`,
    { reply_markup: { inline_keyboard: [[{ text: '🌐 Сайтка кирүү', url }]] } },
  )
}

/** Finik төлөмү өткөндөн кийин: Telegram'ы байланган болсо, топтун шилтемеси дароо келет. */
export async function sendPaidInvite(orderId: string): Promise<void> {
  try {
    const db = adminClient()
    const { data: o } = await db.from('finik_orders').select('user_id').eq('id', orderId).maybeSingle()
    if (!o) return
    const { data: l } = await db.from('tg_links').select('telegram_id').eq('user_id', o.user_id).maybeSingle()
    if (l) await sendInvites(o.user_id as string, l.telegram_id as number, '🎉 Төлөм келди, курс ачылды!')
  } catch (e) {
    console.error('paid invite failed', e instanceof Error ? e.message : 'unknown')
  }
}
