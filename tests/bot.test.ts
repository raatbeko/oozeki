// npx tsx --test tests/bot.test.ts
// Telegram, Supabase жана Finik — баары алмаштырылган fetch; чыныгы сервиске эч нерсе кетпейт.
import assert from 'node:assert/strict'
import { createHmac, generateKeyPairSync } from 'node:crypto'
import { beforeEach, test } from 'node:test'

Object.assign(process.env, {
  SUPABASE_URL: 'https://db.test',
  VITE_SUPABASE_URL: 'https://db.test',
  SUPABASE_SECRET_KEY: 'secret',
  TELEGRAM_BOT_TOKEN: 'T',
  FINIK_ENV: 'prod',
  FINIK_PUBLIC: '1',
  FINIK_API_KEY: 'k',
  FINIK_ACCOUNT_ID: 'acc',
  FINIK_PRIVATE_PEM: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
})
const { POST } = await import('../api/telegram.ts')
const { sendPaidInvite, BTN, BOT_PRICE } = await import('../api/_bot.ts')
const { tgSecret, verifyInitData } = await import('../api/_tg.ts')
const { POST: MINI } = await import('../api/miniapp.ts')

type Row = Record<string, unknown>
const U1 = '00000000-0000-4000-8000-000000000001'
let t: Record<string, Row[]>
let users: { id: string; email: string; app_metadata: Row }[]
let sent: { method: string; body: Row }[]
let finik: Row[]
let rpcs: { name: string; body: Row }[]
let failPhoto: boolean
let due: Row[] = []
let refuse: Record<number, number> = {}
let rejectTgRedirect: boolean
const pay = 'https://qr.finik.kg/abc'
let finikHtml = ''
const bankHtml = `<a id="MBANK" href="https://app.mbank.kg/qr/#0002x&amp;y" class="service-link" data-has-custom-schema="false">
  <img class="logo" src="https://images.averspay.kg/images/services/mbank-90-90.png" alt="" /> MBANK <img class="icon" src="/images/icon.png" /></a>
  <a id="X" href="javascript:alert(1)#" class="service-link"><img src="https://images.averspay.kg/x.png" /></a>
  <img data-qr-image-url="/qr?data=abc">`

beforeEach(() => {
  t = {
    courses: [{ id: 'cc', title_ky: 'Курс', title_ru: 'Курс', published: true, tg_chat_id: -100 }],
    tariffs: [{ id: 'tar', course_id: 'cc', level: 1, price_som: 1990, old_price_som: 3000, features_ky: ['Сабактар'], active: true }],
    modules: [{ course_id: 'cc', title_ky: 'М1', lessons: [{ kind: 'video' }, { kind: 'homework' }] }], tg_links: [], tg_tokens: [], enrollments: [], payments: [], finik_orders: [], profiles: [], tg_subs: [],
  }
  users = []
  sent = []
  rpcs = []
  failPhoto = false
  due = []
  refuse = {}
  finik = []
  rejectTgRedirect = false
  finikHtml = bankHtml
})

const res = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(b === null ? null : JSON.stringify(b), { status, headers: { 'content-type': 'application/json', ...headers } })

globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  const method = init.method ?? 'GET'
  const body = init.body ? (JSON.parse(String(init.body)) as Row) : {}
  if (url.host === 'api.telegram.org') {
    const m = url.pathname.split('/').pop()!
    sent.push({ method: m, body })
    const no = refuse[Number(body.chat_id)]
    if (no) return res({ ok: false, error_code: no, description: 'no' }, no)
    if (m === 'sendPhoto' && failPhoto) return res({ ok: false, error_code: 400, description: 'bad photo' }, 400)
    return res({ ok: true, result: m === 'getMe' ? { username: 'oz_bot' } : { invite_link: 'https://t.me/+inv' } })
  }
  if (url.host.endsWith('averspay.kg')) {
    finik.push(body)
    if (rejectTgRedirect && String(body.RedirectUrl).includes('t.me')) return res({ message: 'bad redirect' }, 400)
    return new Response(null, { status: 302, headers: { location: pay } })
  }
  if (url.host === 'qr.finik.kg') return new Response(finikHtml)
  assert.equal(url.host, 'db.test')
  if (url.pathname === '/auth/v1/admin/users') {
    const u = { id: U1.replace(/1$/, String(users.length + 1)), email: String(body.email), app_metadata: body.app_metadata as Row }
    users.push(u)
    return res(u)
  }
  if (url.pathname.startsWith('/auth/v1/admin/users/')) {
    const id = url.pathname.split('/').pop()
    const u = users.find((x) => x.id === id)
    if (method === 'DELETE') users = users.filter((x) => x.id !== id)
    return u ? res(u) : res({ message: 'nf' }, 404)
  }
  if (url.pathname === '/auth/v1/admin/generate_link') return res({ id: U1, email: body.email, hashed_token: 'h'.repeat(40), action_link: 'x', email_otp: '1', redirect_to: '', verification_type: 'magiclink' })
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    rpcs.push({ name: url.pathname.split('/').pop()!, body })
    if (url.pathname.endsWith('tg_drip_ok')) return res(body.p_secret === 'good')
    if (url.pathname.endsWith('tg_drip_claim')) return res(due.splice(0, Number(body.p_limit)))
    if (url.pathname.endsWith('tg_merge')) {
      const w = t.tg_tokens.find((x) => x.token === body.p_token)!
      t.tg_links[0].user_id = w.user_id
      if (t.enrollments[0]?.user_id === U1) t.enrollments[0].user_id = w.user_id
      t.tg_tokens = []
      return res('merged')
    }
    return res(true)
  }
  const table = url.pathname.split('/').pop()!
  assert.ok(t[table], `белгисиз таблица ${table}`)
  const match = (r: Row) =>
    [...url.searchParams].every(([k, v]) => {
      if (['select', 'limit', 'order'].includes(k)) return true
      if (v.startsWith('eq.')) return String(r[k]) === v.slice(3)
      if (v === 'not.is.null') return r[k] != null
      if (v.startsWith('gt.')) return String(r[k]) > v.slice(3)
      throw new Error(`чыпка ${k}=${v}`)
    })
  if (method === 'POST') {
    if (table === 'tg_links' && t.tg_links.some((x) => x.telegram_id === body.telegram_id)) return res({ code: '23505', message: 'dup' }, 409)
    t[table].push(table === 'finik_orders' ? { status: 'created', ...body } : body)
    return res(null, 201)
  }
  const rows = t[table].filter(match)
  if (method === 'PATCH') rows.forEach((r) => Object.assign(r, body))
  if (method === 'DELETE') t[table] = t[table].filter((r) => !match(r))
  const out = table === 'enrollments' ? rows.map((r) => ({ ...r, courses: t.courses[0] })) : rows
  const one = new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object')
  return one ? (out[0] ? res(out[0]) : res({ code: 'PGRST116', details: '0 rows', message: '' }, 406)) : res(out)
}) as typeof fetch

const update = (u: Row) =>
  POST(new Request('https://oozeki.app/api/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': tgSecret() }, body: JSON.stringify(u) }))
const msg = (text: string, id = 7) => update({ message: { chat: { id, type: 'private' }, from: { id, first_name: 'Айбек' }, text } })
const last = () => sent.filter((s) => s.method === 'sendMessage').at(-1)!.body
const lastJson = () => JSON.stringify(last())

test('/start: баасы жана сатып алуу баскычы', async () => {
  await msg('/start')
  const menu = JSON.stringify(sent.find((s) => s.method === 'sendMessage')!.body) // андан кийин гайд келет
  assert.ok(menu.includes(BOT_PRICE ? `${BOT_PRICE} сом` : '1 990 сом'))
  assert.match(menu, /Курсту сатып алуу/)
  assert.equal(users.length, 0)
})

test('сатып алуу: аккаунт ачылат, Finik шилтемеси келет, кайра басса экинчи заказ түзүлбөйт', async () => {
  await msg(BTN.buy)
  assert.equal(users.length, 1)
  assert.equal(users[0].app_metadata.tg_bot, true)
  assert.equal(t.tg_links[0].telegram_id, 7)
  assert.match(lastJson(), /qr\.finik\.kg\/abc/)
  assert.equal(finik[0].Amount, BOT_PRICE ?? 1990)
  assert.equal(finik[0].RedirectUrl, 'https://t.me/oz_bot')
  await msg('/start buy')
  assert.equal(finik.length, 1)
  assert.equal(users.length, 1)
})

test("Finik t.me'ге кайтарбаса — сайттагы дарек менен кайра түзүлөт", async () => {
  rejectTgRedirect = true
  await msg(BTN.buy)
  assert.equal(finik.length, 2)
  assert.match(String(finik[1].RedirectUrl), /^https:\/\/oozeki\.app\/kabinet\/cc\?finik=/)
  assert.match(lastJson(), /qr\.finik\.kg\/abc/)
})

test('төлөм өткөндө топтун шилтемеси келет, арыз кабыл алынат; төлөбөгөндүкү четке кагылат', async () => {
  await msg(BTN.buy)
  const join = { chat_join_request: { chat: { id: -100 }, from: { id: 7 } } }
  await update(join)
  assert.ok(sent.some((s) => s.method === 'declineChatJoinRequest'))
  t.enrollments.push({ user_id: U1, course_id: 'cc', level: 1 })
  await sendPaidInvite(String(t.finik_orders[0].id))
  assert.equal(last().chat_id, 7)
  assert.match(lastJson(), /t\.me\/\+inv/)
  await update(join)
  assert.ok(sent.some((s) => s.method === 'approveChatJoinRequest'))
  await msg(BTN.buy) // кайра төлөтпөйт
  assert.ok(sent.some((x) => /кайра төлөбөңүз/.test(String(x.body.text)) && /Төлөнгөн/.test(String(x.body.text))))
  assert.equal(finik.length, 1)
})

test('сайтка кирүү: бот аккаунтуна гана бир жолку шилтеме', async () => {
  await msg(BTN.buy)
  await msg(BTN.site)
  assert.match(lastJson(), /oozeki\.app\/tg#h{40}/)
  users[0].app_metadata = {}
  await msg(BTN.site)
  assert.doesNotMatch(lastJson(), /\/tg#/)
})

test('почтага байлоо: макулдуксуз өтпөйт, «Ооба» басканда гана өтөт', async () => {
  await msg(BTN.buy)
  t.enrollments.push({ user_id: U1, course_id: 'cc', level: 1 })
  t.profiles.push({ id: 'g1', email: 'a@gmail.com' })
  const code = 'c'.repeat(24)
  t.tg_tokens.push({ token: code, user_id: 'g1', expires_at: new Date(Date.now() + 1e6).toISOString() })
  await msg(`/start ${code}`)
  assert.match(lastJson(), /a@gmail\.com/)
  assert.equal(t.tg_links[0].user_id, U1)
  await msg(BTN.no)
  assert.equal(t.tg_tokens.length, 0)
  await msg(BTN.yes)
  assert.equal(t.tg_links[0].user_id, U1)
  t.tg_tokens.push({ token: code, user_id: 'g1', expires_at: new Date(Date.now() + 1e6).toISOString() })
  await msg(`/start ${code}`)
  await msg(BTN.yes)
  assert.equal(t.tg_links[0].user_id, 'g1')
})

test('туура эмес сыр — 401', async () => {
  const r = await POST(new Request('https://oozeki.app/api/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 'x' }, body: '{}' }))
  assert.equal(r.status, 401)
})

const sign = (id: number, age = 0, token = 'T') => {
  const q = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000) - age), query_id: 'q', user: JSON.stringify({ id, first_name: 'Айбек' }) })
  const key = createHmac('sha256', 'WebAppData').update(token).digest()
  q.set('hash', createHmac('sha256', key).update([...q].map(([k, v]) => `${k}=${v}`).sort().join('\n')).digest('hex'))
  return q.toString()
}
const mini = async (op: string, initData = sign(7)) => {
  const r = await MINI(new Request('https://oozeki.app/api/miniapp', { method: 'POST', body: JSON.stringify({ op, initData }) }))
  return { status: r.status, body: (await r.json()) as Record<string, unknown> }
}

test('initData: жалган, эскирген жана өзгөртүлгөн кол тамга өтпөйт', async () => {
  assert.equal(verifyInitData(sign(7))?.id, 7)
  assert.equal(verifyInitData(sign(7, 0, 'башка')), null)
  assert.equal(verifyInitData(sign(7, 90_000)), null)
  assert.equal(verifyInitData(sign(7).replace('%22id%22%3A7', '%22id%22%3A8')), null)
  assert.equal(verifyInitData(''), null)
  assert.equal((await mini('state', 'x')).status, 401)
})

test('мини-колдонмо: көрүү → сатып алуу (банктар) → төлөнгөндө топ', async () => {
  const s = await mini('state')
  assert.equal(s.body.paid, false)
  assert.equal(s.body.price, BOT_PRICE ?? 1990)
  assert.deepEqual(s.body.modules, [{ title: 'М1', videos: 1 }])
  assert.equal(users.length, 0) // көрүү эле аккаунт ачпайт
  assert.equal((await mini('join')).status, 403)
  const b = await mini('buy')
  assert.deepEqual(b.body.banks, [{ name: 'MBANK', url: 'https://app.mbank.kg/qr/#0002x&y', icon: 'https://images.averspay.kg/images/services/mbank-90-90.png' }])
  assert.equal(b.body.qr, 'https://qr.finik.kg/qr?data=abc')
  t.enrollments.push({ user_id: U1, course_id: 'cc', level: 1 })
  assert.equal((await mini('state')).body.paid, true)
  assert.equal((await mini('state', sign(8))).body.paid, false)
  assert.equal((await mini('join')).body.url, 'https://t.me/+inv')
  assert.match(String((await mini('site')).body.url), /\/tg#h{40}/)
  assert.equal((await mini('buy')).body.error, 'already_open')
})

test('Finik барагы өзгөрсө — банксыз, бирок төлөм барагы калат', async () => {
  finikHtml = '<html></html>'
  const b = await mini('buy')
  assert.deepEqual([b.status, b.body.banks, b.body.qr, b.body.url], [200, [], null, pay])
})

test('сайттан алган адам ботту мурун ачып көрсө да суроосуз байланат жана «Төлөнгөн» көрөт', async () => {
  await msg(BTN.buy) // бош бот аккаунту
  t.enrollments.push({ user_id: 'g1', course_id: 'cc', level: 1 })
  const code = 'd'.repeat(24)
  t.tg_tokens.push({ token: code, user_id: 'g1', expires_at: new Date(Date.now() + 1e6).toISOString() })
  sent = []
  await msg(`/start ${code}`)
  assert.equal(t.tg_links[0].user_id, 'g1')
  const texts = sent.filter((s) => s.method === 'sendMessage').map((s) => JSON.stringify(s.body))
  assert.equal(texts.length, 2)
  assert.match(texts[0], /✅ Төлөнгөн/)
  assert.doesNotMatch(texts[0], /сатып алуу/) // төлөгөндүн менюсунда сатып алуу жок
  assert.match(texts[1], /t\.me\/\+inv/)
  assert.equal((await mini('state')).body.paid, true)
  await msg(BTN.help)
  assert.doesNotMatch(lastJson(), /сатып алуу/)
})

const press = (data: string, id = 7) => update({ callback_query: { id: 'q1', from: { id, first_name: 'Айбек' }, data, message: { chat: { id, type: 'private' } } } })

test('/start bashtoo: сүрөт, сөздөр, промпт көчүрүлөт; аккаунт ачылбайт', async () => {
  await msg('/start bashtoo')
  const out = sent.filter((s) => /^send/.test(s.method))
  assert.deepEqual(out.map((s) => s.method), ['sendPhoto', 'sendMessage', 'sendMessage'])
  assert.match(String(out[0].body.photo), /\/bot\/bashtoo\.jpg$/)
  assert.match(String(out[2].body.text), /<code>Мен \[кесибиңиз\]/)
  for (const s of out) assert.ok(String(s.body.text ?? s.body.caption).length < (s.body.caption ? 1024 : 4096))
  assert.deepEqual(rpcs, [{ name: 'tg_sub_start', body: { p_tg: 7, p_source: 'bashtoo' } }])
  assert.equal(users.length, 0)
})

test('гайддын сүрөтү кетпесе — текст баары бир келет', async () => {
  failPhoto = true
  await msg('/start bashtoo')
  assert.equal(sent.filter((s) => s.method === 'sendMessage').length, 3)
})

test('жөн эле /start: меню, анан гайд («БАШТОО» сөзүсүз) жана чынжыр', async () => {
  for (const cmd of ['/start', '/start ig']) {
    sent = []
    rpcs = []
    await msg(cmd)
    const out = sent.filter((s) => /^send/.test(s.method))
    assert.deepEqual(out.map((s) => s.method), ['sendMessage', 'sendPhoto', 'sendMessage', 'sendMessage'])
    assert.match(JSON.stringify(out[0].body), /Курсту сатып алуу/)
    assert.doesNotMatch(String(out[1].body.caption), /БАШТОО/)
    assert.match(String(out[1].body.caption), /^Салам! 👋\n\nБул гайдды/)
    assert.deepEqual(rpcs, [{ name: 'tg_sub_start', body: { p_tg: 7, p_source: 'start' } }])
  }
})

test('/start bashtoo: гайдда «БАШТОО» деп жаздыңыз сакталат', async () => {
  await msg('/start bashtoo')
  assert.match(String(sent.find((s) => s.method === 'sendPhoto')!.body.caption), /Сиз «БАШТОО» деп жаздыңыз/)
})

test('төлөгөн адам /start басса — гайд жок, шилтеме келет', async () => {
  t.tg_links.push({ user_id: U1, telegram_id: 7 })
  t.enrollments.push({ user_id: U1, course_id: 'cc', level: 1 })
  await msg('/start')
  assert.equal(sent.filter((s) => s.method === 'sendPhoto').length, 0)
  assert.equal(rpcs.length, 0)
  assert.match(lastJson(), /t\.me\/\+inv/)
})

test('баскычтар: курс, сатып алуу, байкап көрдүм, жазбай кой', async () => {
  t.tg_subs.push({ telegram_id: 7, status: 'active', next_at: 'x' }, { telegram_id: 8, status: 'active', next_at: 'x' })
  await press('course')
  assert.match(lastJson(), /1 990 сом/)
  await press('tried')
  assert.ok(t.tg_subs[0].tried_at)
  await press('buy')
  assert.match(lastJson(), /qr\.finik\.kg\/abc/)
  await press('stop')
  assert.deepEqual([t.tg_subs[0].status, t.tg_subs[0].next_at, t.tg_subs[1].status], ['stopped', null, 'active'])
  assert.equal(sent.filter((s) => s.method === 'answerCallbackQuery').length, 4)
  t.enrollments.push({ user_id: U1, course_id: 'cc', level: 1 })
  await press('course')
  assert.match(lastJson(), /t\.me\/\+inv/)
})

const drip = (secret: string) => POST(new Request('https://oozeki.app/api/telegram', { method: 'POST', headers: { 'x-drip-secret': secret }, body: '{}' }))

test('чынжыр: туура эмес сыр — 401, эч нерсе кетпейт', async () => {
  due = [{ telegram_id: 1, step: 1 }]
  assert.equal((await drip('bad')).status, 401)
  assert.equal(sent.length, 0)
})

test('чынжыр: ар бир кадам өз тексти жана баскычы менен, баасы тарифтен', async () => {
  t.tariffs[0].price_som = 2500
  due = [1, 2, 3, 4, 5].map((step) => ({ telegram_id: step, step }))
  assert.deepEqual(await (await drip('good')).json(), { sent: 5, blocked: 0, retry: 0, failed: 0 })
  const by = (id: number) => JSON.stringify(sent.find((s) => s.body.chat_id === id)!.body)
  for (let i = 1; i <= 5; i++) assert.match(by(i), /🔕 Жазбай кой/)
  assert.match(by(1), /<code>Бул документти/)
  assert.doesNotMatch(by(1), /"buy"/)
  assert.match(by(2), /Муну кантип үйрөнөм/)
  assert.match(by(3), /Баасы 2 500 сом/)
  assert.match(by(4), /t\.me\/\+996707900536/)
  assert.match(by(5), /акыркы билдирүүм.*"buy"/)
})

test('чынжыр: 403 — жапкан, 429/500 — кайра, калганы — ката; жыйынтык базага жазылат', async () => {
  due = [1, 2, 3, 4, 5].map((id) => ({ telegram_id: id, step: 1 }))
  refuse = { 2: 403, 3: 429, 4: 500, 5: 400 }
  assert.deepEqual(await (await drip('good')).json(), { sent: 1, blocked: 1, retry: 2, failed: 1 })
  const saved = rpcs.filter((r) => r.name === 'tg_drip_result').sort((a, b) => Number(a.body.p_tg) - Number(b.body.p_tg))
  assert.deepEqual(saved.map((r) => r.body.p_result), ['sent', 'blocked', 'retry', 'retry', 'failed'])
})

test('чынжыр: көп адам — топ-топ менен, ар бирине бирден', async () => {
  due = Array.from({ length: 45 }, (_, i) => ({ telegram_id: i + 1, step: 1 }))
  assert.equal(((await (await drip('good')).json()) as Row).sent, 45)
  assert.equal(new Set(sent.map((s) => s.body.chat_id)).size, 45)
})
