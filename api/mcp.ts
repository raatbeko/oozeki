// oozeki.app MCP сервери (окуу гана): Claude'го «Коннектор кошуу» → https://oozeki.app/mcp
// Streamable HTTP, stateless: ар бир POST — бир JSON-RPC билдирүү, жооп application/json менен.
// Кирүү — OAuth 2.1 (api/oauth.ts): oozeki аккаунту менен. Программа — кирген баарына;
// сабактын сүрөттөмөсү, таймкоддору жана курстан издөө — курсту сатып алгандарга гана.
// Эмне бербейт: видео, файлдар, сабактын толук тексти (сүрөттөмө 1500 белгиге чейин кыскартылат).
import { adminClient } from './_supa.js'
import { ISSUER, userFromBearer } from './_oauth.js'
import { SITE_MAP } from './_siteMap.js'

const SITE = 'https://oozeki.app'
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

type Lang = 'ky' | 'ru'
type Chapter = { t: number; ky: string; ru: string }
type LessonOut = {
  id: string
  num: string | null
  kind: string
  section: string | null
  title_ky: string
  title_ru: string
  duration_sec: number | null
  body_ky: string
  body_ru: string
  chapters: Chapter[]
}
type ModuleOut = { n: number; title_ky: string; title_ru: string; lessons: LessonOut[] }
type Ctx = { paid: Set<string>; admin: boolean }
const canSee = (ctx: Ctx, courseId: string) => ctx.admin || ctx.paid.has(courseId)

async function loadCtx(userId: string): Promise<Ctx> {
  const db = adminClient()
  const [{ data: enr }, { data: prof }] = await Promise.all([
    db.from('enrollments').select('course_id,level').eq('user_id', userId).gt('level', 0),
    db.from('profiles').select('is_admin').eq('id', userId).maybeSingle(),
  ])
  return { paid: new Set((enr ?? []).map((e) => e.course_id as string)), admin: Boolean(prof?.is_admin) }
}

type CourseOut = { id: string; title_ky: string; title_ru: string; description_ky: string; description_ru: string; price: string | null; modules: ModuleOut[] }

/* ── Маалымат (60 сек кэш) ───────────────────────────── */
let cache: { at: number; courses: CourseOut[] } | null = null

async function loadCourses(): Promise<CourseOut[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.courses
  const db = adminClient()
  const [{ data: courses }, { data: tariffs }, { data: modules }, { data: lessons }] = await Promise.all([
    db.from('courses').select('id,title_ky,title_ru,description_ky,description_ru,sort').eq('published', true).order('sort'),
    db.from('tariffs').select('course_id,level,price_som,active').eq('active', true).order('level'),
    db.from('modules').select('id,course_id,title_ky,title_ru,sort').order('sort'),
    db.from('lessons').select('id,module_id,title_ky,title_ru,duration_sec,duration_min,kind,section,sort,published').eq('published', true).order('sort'),
  ])
  const ids = (lessons ?? []).map((l) => l.id as string)
  const { data: content } = ids.length
    ? await db.from('lesson_content').select('lesson_id,body_ky,body_ru,chapters').in('lesson_id', ids)
    : { data: [] as { lesson_id: string; body_ky: string; body_ru: string; chapters: Chapter[] }[] }

  const out: CourseOut[] = (courses ?? []).map((c) => {
    const t = (tariffs ?? []).find((x) => x.course_id === c.id)
    const mods = (modules ?? []).filter((m) => m.course_id === c.id)
    return {
      id: c.id,
      title_ky: c.title_ky,
      title_ru: c.title_ru,
      description_ky: c.description_ky ?? '',
      description_ru: c.description_ru ?? '',
      price: t ? `${Number(t.price_som).toLocaleString('ru-RU')} сом` : null,
      modules: mods.map((m, mi) => {
        let n = 0
        return {
          n: mi + 1,
          title_ky: m.title_ky,
          title_ru: m.title_ru,
          lessons: (lessons ?? [])
            .filter((l) => l.module_id === m.id)
            .map((l) => {
              const main = l.kind === 'video' && !l.section
              const cc = (content ?? []).find((x) => x.lesson_id === l.id)
              return {
                id: l.id,
                num: main ? `${mi + 1}.${++n}` : null,
                kind: l.kind ?? 'video',
                section: l.section,
                title_ky: l.title_ky,
                title_ru: l.title_ru,
                duration_sec: l.duration_sec ?? (l.duration_min ? l.duration_min * 60 : null),
                body_ky: cc?.body_ky ?? '',
                body_ru: cc?.body_ru ?? '',
                chapters: Array.isArray(cc?.chapters) ? (cc!.chapters as Chapter[]) : [],
              }
            }),
        }
      }),
    }
  })
  cache = { at: Date.now(), courses: out }
  return out
}

/* ── Жардамчылар ─────────────────────────────────────── */
const tt = (lang: Lang, ky: string, ru: string) => (lang === 'ru' ? ru || ky : ky || ru)
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
const kindLabel = (k: string, lang: Lang) =>
  k === 'homework' ? tt(lang, 'үй тапшырма', 'домашнее задание') : k === 'qa' ? tt(lang, 'суроо-жооп', 'вопрос-ответ') : tt(lang, 'видео', 'видео')
const lessonUrl = (course: string) => `${SITE}/kurstar/${course}`
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s)
const words = (q: string) =>
  q
    .toLowerCase()
    .split(/[^\p{L}\p{N}.]+/u)
    .filter((w) => w.length > 1)

function lessonLine(l: LessonOut, lang: Lang) {
  const label = l.num ? `${l.num} ` : `[${kindLabel(l.kind, lang)}${l.section ? ` · ${l.section}` : ''}] `
  return `${label}${tt(lang, l.title_ky, l.title_ru)}${l.duration_sec ? ` (${mmss(l.duration_sec)})` : ''}`
}

function findCourse(all: CourseOut[], id?: string) {
  return id ? all.find((c) => c.id === id) : all[0]
}

function programText(c: CourseOut, lang: Lang, owned: boolean) {
  const lines = [
    `# ${tt(lang, c.title_ky, c.title_ru)}`,
    tt(lang, c.description_ky, c.description_ru),
    c.price ? `${tt(lang, 'Баасы', 'Цена')}: ${c.price} · ${lessonUrl(c.id)}` : lessonUrl(c.id),
    '',
  ]
  for (const m of c.modules) {
    lines.push(`## ${tt(lang, 'Модуль', 'Модуль')} ${m.n}: ${tt(lang, m.title_ky, m.title_ru)}`)
    if (!m.lessons.length) lines.push(tt(lang, '(видеолор даярдалып жатат)', '(видео готовятся)'))
    for (const l of m.lessons) lines.push(`- ${lessonLine(l, lang)}`)
    lines.push('')
  }
  lines.push(
    owned
      ? tt(lang, 'Сабактын сүрөттөмөсү жана таймкоддору: get_lesson. Видеолор: https://oozeki.app/kabinet', 'Описание и таймкоды урока: get_lesson. Видео: https://oozeki.app/kabinet')
      : tt(
          lang,
          `Бул курс сиздин аккаунтта сатылып алынган эмес — сабактардын сүрөттөмөсү жана таймкоддору сатып алгандан кийин ачылат: ${lessonUrl(c.id)}`,
          `Этот курс не куплен на вашем аккаунте — описания и таймкоды уроков откроются после покупки: ${lessonUrl(c.id)}`,
        ),
  )
  return lines.join('\n')
}

function lessonText(c: CourseOut, m: ModuleOut, l: LessonOut, lang: Lang) {
  const lines = [
    `# ${lessonLine(l, lang)}`,
    `${tt(lang, 'Курс', 'Курс')}: ${tt(lang, c.title_ky, c.title_ru)} · ${tt(lang, 'Модуль', 'Модуль')} ${m.n}: ${tt(lang, m.title_ky, m.title_ru)}`,
    '',
    short(tt(lang, l.body_ky, l.body_ru), 1500) || tt(lang, '(сүрөттөмө азырынча жок)', '(описания пока нет)'),
  ]
  if (l.chapters.length) {
    lines.push('', tt(lang, 'Таймкоддор:', 'Таймкоды:'))
    for (const ch of l.chapters) lines.push(`${mmss(ch.t)} — ${tt(lang, ch.ky, ch.ru)}`)
  }
  lines.push('', `${tt(lang, 'Көрүү', 'Смотреть')}: ${lessonUrl(c.id)}`)
  return lines.join('\n')
}

function searchCourses(all: CourseOut[], query: string, lang: Lang) {
  const ws = words(query)
  if (!ws.length) return []
  const hits: { score: number; text: string }[] = []
  for (const c of all)
    for (const m of c.modules)
      for (const l of m.lessons) {
        const title = `${l.title_ky} ${l.title_ru}`.toLowerCase()
        const body = `${l.body_ky} ${l.body_ru}`.toLowerCase()
        let score = 0
        for (const w of ws) score += (title.includes(w) ? 5 : 0) + (body.includes(w) ? 2 : 0)
        const chs = l.chapters.filter((ch) => ws.some((w) => `${ch.ky} ${ch.ru}`.toLowerCase().includes(w)))
        score += chs.length * 3
        if (!score) continue
        const at = chs.map((ch) => `  ${mmss(ch.t)} — ${tt(lang, ch.ky, ch.ru)}`).join('\n')
        hits.push({
          score,
          text: `- ${tt(lang, c.title_ky, c.title_ru)} → ${tt(lang, 'Модуль', 'Модуль')} ${m.n} → ${lessonLine(l, lang)}${at ? `\n${at}` : ''}`,
        })
      }
  return hits.sort((a, b) => b.score - a.score).slice(0, 8)
}

function searchSite(query: string, lang: Lang) {
  const map = SITE_MAP[lang]
  const blocks = map.split(/\n(?=#{2,3} )/)
  const ws = words(query)
  if (!ws.length) return []
  return blocks
    .map((b) => {
      const low = b.toLowerCase()
      const head = low.split('\n')[0]
      let score = 0
      for (const w of ws) score += (head.includes(w) ? 5 : 0) + (low.includes(w) ? 1 : 0)
      return { score, text: short(b.trim(), 2500) }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
}

/* ── MCP ─────────────────────────────────────────────── */
const langProp = { type: 'string', enum: ['ky', 'ru'], description: 'Жооптун тили: ky — кыргызча (демейки), ru — орусча' }
const TOOLS = [
  {
    name: 'get_course_program',
    title: 'Курстун программасы',
    description:
      'oozeki.app курстарынын программасы: модулдар, сабактар (1.1, 1.2…), узактыгы, баасы. Колдонуучу «курста эмне бар», «эмнени үйрөнөм», «кайсы сабактан баштайм» десе — ушуну чакыр. Program of the oozeki.app courses (Claude, AI) in Kyrgyz.',
    inputSchema: { type: 'object', properties: { course: { type: 'string', description: 'Курстун id (мисалы claude-code). Бош болсо — биринчи курс.' }, lang: langProp } },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_lesson',
    title: 'Сабак: сүрөттөмө жана таймкоддор',
    description: 'Бир сабактын сүрөттөмөсү, жыйынтыгы жана таймкоддору (видеодо эмне кайсы мүнөттө айтылат). lesson — сабактын номери, мисалы "2.1", же аталышынан сөз.',
    inputSchema: {
      type: 'object',
      properties: { lesson: { type: 'string', description: 'Номери ("1.3") же аталышы' }, course: { type: 'string' }, lang: langProp },
      required: ['lesson'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'search',
    title: 'Курстан жана сайттан издөө',
    description:
      'Тема боюнча издөө: кайсы сабакта жана кайсы мүнөттө айтылат (мисалы «MCP», «CLAUDE.md», «промпт», «монтаж»), ошондой эле сайттагы гайддар, промпттор жана сөздүк. Колдонуучуга эмнени окуп/көрүш керек экенин сунуштоо үчүн колдон.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Эмне изделет' }, lang: langProp }, required: ['query'] },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'get_site_overview',
    title: 'Сайттын бөлүмдөрү',
    description: 'oozeki.app сайтынын бөлүмдөрү: гайддар, промпттор, ЖИ эмне кыла алат, сөздүк, консультация, автордун байланыштары.',
    inputSchema: { type: 'object', properties: { lang: langProp } },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
]

const notPaid = (lang: Lang) =>
  tt(
    lang,
    `Сабактардын сүрөттөмөсү жана таймкоддору курсту сатып алгандарга гана ачык. Курстар: ${SITE}/kurstar`,
    `Описания и таймкоды уроков доступны только купившим курс. Курсы: ${SITE}/kurstar`,
  )

const INSTRUCTIONS =
  'oozeki.app — кыргызча ЖИ (Claude) боюнча сайт жана курстар. Автор — Раатбек. Колдонуучуга кыргызча жөнөкөй сөз менен жооп бер. ' +
  'Курс боюнча суроодо get_course_program жана search колдон, сабакты номери жана таймкоду менен сунушта, шилтемени кошуп бер. ' +
  'Видеолорду жана толук тексттерди бул сервер бербейт — алар сайтта, курсту сатып алгандан кийин ачылат.'

async function callTool(name: string, args: Record<string, unknown>, ctx: Ctx) {
  const lang: Lang = args.lang === 'ru' ? 'ru' : 'ky'
  const text = (s: string) => ({ content: [{ type: 'text', text: s }] })
  switch (name) {
    case 'get_course_program': {
      const all = await loadCourses()
      const c = findCourse(all, typeof args.course === 'string' ? args.course : undefined)
      if (!c) return text(tt(lang, 'Курс табылган жок.', 'Курс не найден.'))
      const others = all.filter((x) => x.id !== c.id).map((x) => `${x.id} — ${tt(lang, x.title_ky, x.title_ru)}`)
      return text(programText(c, lang, canSee(ctx, c.id)) + (others.length ? `\n\n${tt(lang, 'Башка курстар', 'Другие курсы')}: ${others.join('; ')}` : ''))
    }
    case 'get_lesson': {
      const all = await loadCourses()
      const q = String(args.lesson ?? '').trim().toLowerCase()
      const mine = all.filter((c) => canSee(ctx, c.id))
      if (!mine.length) return text(notPaid(lang))
      const pool = (typeof args.course === 'string' ? mine.filter((c) => c.id === args.course) : mine).flatMap((c) =>
        c.modules.flatMap((m) => m.lessons.map((l) => ({ c, m, l }))),
      )
      const hit =
        pool.find((x) => x.l.num === q) ??
        pool.find((x) => `${x.l.title_ky} ${x.l.title_ru}`.toLowerCase().includes(q)) ??
        pool.find((x) => words(q).every((w) => `${x.l.title_ky} ${x.l.title_ru}`.toLowerCase().includes(w)))
      if (!hit) return text(tt(lang, 'Сабак табылган жок. Программаны get_course_program менен көр.', 'Урок не найден. Смотри программу через get_course_program.'))
      return text(lessonText(hit.c, hit.m, hit.l, lang))
    }
    case 'search': {
      const query = String(args.query ?? '').slice(0, 200)
      const course = searchCourses((await loadCourses()).filter((c) => canSee(ctx, c.id)), query, lang)
      const site = searchSite(query, lang)
      if (!course.length && !site.length) return text(tt(lang, 'Эч нерсе табылган жок.', 'Ничего не найдено.') + (ctx.paid.size || ctx.admin ? '' : `\n${notPaid(lang)}`))
      const parts: string[] = []
      if (course.length) parts.push(`## ${tt(lang, 'Курста', 'В курсе')}\n${course.map((h) => h.text).join('\n')}`)
      if (site.length) parts.push(`## ${tt(lang, 'Сайтта', 'На сайте')} (${SITE})\n${site.map((h) => h.text).join('\n\n')}`)
      return text(parts.join('\n\n'))
    }
    case 'get_site_overview': {
      const map = SITE_MAP[lang]
      // Бөлүмдөр жана гайддардын аталыштары гана — толугу search аркылуу
      const lines = map.split('\n').filter((l) => /^#{1,3} /.test(l) || /^- [^0-9]/.test(l))
      return text(short(lines.join('\n'), 12000))
    }
  }
  return null
}

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }

async function handle(msg: Rpc, ctx: Ctx): Promise<Record<string, unknown> | null> {
  const id = msg.id ?? null
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id, result })
  const err = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } })
  if (!msg || typeof msg.method !== 'string') return err(-32600, 'Invalid Request')
  if (msg.id === undefined) return null // notification (notifications/initialized ж.б.)

  switch (msg.method) {
    case 'initialize': {
      const asked = String(msg.params?.protocolVersion ?? '')
      return ok({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'oozeki', title: 'oozeki.app — ИИ кыргызча', version: '1.0.0', websiteUrl: SITE },
        instructions: INSTRUCTIONS,
      })
    }
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({ tools: TOOLS })
    case 'tools/call': {
      const name = String(msg.params?.name ?? '')
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>
      try {
        const r = await callTool(name, args, ctx)
        return r ? ok(r) : err(-32602, `Unknown tool: ${name}`)
      } catch (e) {
        console.error('mcp tool failed', name, e instanceof Error ? e.message : e)
        return ok({ content: [{ type: 'text', text: 'Сервердеги ката. Бир аздан кийин кайра аракет кыл.' }], isError: true })
      }
    }
    case 'resources/list':
      return ok({ resources: [] })
    case 'prompts/list':
      return ok({ prompts: [] })
  }
  return err(-32601, `Method not found: ${msg.method}`)
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, GET, OPTIONS',
  'access-control-allow-headers': 'content-type, mcp-protocol-version, mcp-session-id, authorization',
  'access-control-expose-headers': 'www-authenticate',
}

const unauthorized = () =>
  new Response(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized: sign in with your oozeki.app account' } }), {
    status: 401,
    headers: {
      ...CORS,
      'content-type': 'application/json; charset=utf-8',
      'www-authenticate': `Bearer resource_metadata="${ISSUER}/.well-known/oauth-protected-resource"`,
    },
  })

export async function POST(request: Request): Promise<Response> {
  const uid = await userFromBearer(request)
  if (!uid) return unauthorized()
  const ctx = await loadCtx(uid)
  const body = (await request.json().catch(() => null)) as Rpc | Rpc[] | null
  const reply = (status: number, data: unknown) =>
    new Response(data === null ? null : JSON.stringify(data), {
      status,
      headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })
  if (!body) return reply(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.slice(0, 20).map((m) => handle(m, ctx)))).filter(Boolean)
    return out.length ? reply(200, out) : reply(202, null)
  }
  const out = await handle(body, ctx)
  return out ? reply(200, out) : reply(202, null)
}

export function GET(): Response {
  // SSE агымы жок (stateless сервер)
  return new Response('oozeki MCP: POST JSON-RPC to this URL. Add it in Claude → Connectors → Add custom connector.', {
    status: 405,
    headers: { ...CORS, allow: 'POST, OPTIONS', 'content-type': 'text/plain; charset=utf-8' },
  })
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS })
}

export function DELETE(): Response {
  return new Response(null, { status: 405, headers: CORS })
}
