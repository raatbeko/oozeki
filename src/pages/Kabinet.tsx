import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, navigate, useSearch, useTitle } from '../router'
import { PageHead } from '../components/Layout'
import { BackButton } from '../components/BackButton'
import { FinikReturn } from '../components/FinikPay'
import { useLang, useTr } from '../i18n'
import { authedFetch, useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { ADMIN_PATH } from '../lib/paths'
import { CopyButton } from '../components/Prompt'
import { DocIcon, lessonLabel, ProgramList } from '../components/Program'
import {
  canOpen,
  fmtDur,
  getCourse,
  getLessonContent,
  groupModule,
  listCourses,
  myEnrollment,
  myEnrollments,
  myPayments,
  myProgress,
  myTelegramLinked,
  setDone,
  type Course,
  type CourseFull,
  type Enrollment,
  type LessonContent,
  type Payment,
} from '../lib/courses'
import { Lock, PaidBadge, Soon } from './Kurstar'

/* ── Кирүү керек ───────────────────────────────────────── */
function NeedLogin() {
  const tr = useTr()
  const { signIn } = useAuth()
  return (
    <div className="mt-10 rounded-3xl border border-line bg-surface p-8 text-center">
      <p className="font-serif text-2xl font-bold">{tr('Кабинетке кириңиз', 'Войдите в кабинет')}</p>
      <p className="mt-2 text-ink-muted">{tr('Курстар жана төлөм кабинетте. Google аккаунт менен бир баскыч.', 'Курсы и оплата — в кабинете. Одна кнопка через Google.')}</p>
      <button type="button" onClick={() => signIn()} className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-md bg-accent px-7 font-semibold text-white">
        <GoogleG /> {tr('Google менен кирүү', 'Войти через Google')}
      </button>
      <p className="mt-5 text-[14px] text-ink-muted">
        {tr('Курсту Telegram-боттон сатып алсаңыз, ботто «Сайттан көрүү» баскычын басыңыз.', 'Если купили курс в Telegram-боте, нажмите в боте «Сайттан көрүү».')}
      </p>
    </div>
  )
}

export function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z" />
    </svg>
  )
}

/* ── /kabinet ──────────────────────────────────────────── */
export function KabinetHome() {
  const tr = useTr()
  const { lang } = useLang()
  const { ready, session, profile, signOut } = useAuth()
  const [courses, setCourses] = useState<Course[]>([])
  const [enr, setEnr] = useState<Enrollment[]>([])
  const [pays, setPays] = useState<Payment[]>([])
  const [tgLinked, setTgLinked] = useState(true)
  useTitle(tr('Кабинет', 'Кабинет'))
  useEffect(() => {
    if (!session) return
    myTelegramLinked().then(setTgLinked)
    Promise.all([listCourses(), myEnrollments(), myPayments()]).then(([c, e, p]) => {
      setCourses(c)
      setEnr(e)
      setPays(p)
    })
  }, [session])

  if (!supabase)
    return (
      <main className="mx-auto max-w-3xl px-4 pt-6 sm:px-6">
        <Soon />
      </main>
    )
  return (
    <main className="mx-auto max-w-3xl px-4 pt-6 pb-20 sm:px-6 md:pt-10">
      <PageHead kicker={tr('Кабинет', 'Кабинет')} title={profile?.full_name || tr('Менин курстарым', 'Мои курсы')} />
      {!ready ? null : !session ? (
        <NeedLogin />
      ) : (
        <>
          <div className="mt-8 grid gap-4">
            {courses.map((c) => {
              const e = enr.find((x) => x.course_id === c.id)
              const p = pays.find((x) => x.course_id === c.id && x.status === 'pending')
              return (
                <Link key={c.id} href={e ? `/kabinet/${c.id}` : `/kurstar/${c.id}`} className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-5 hover:border-accent/50">
                  <div className="min-w-0 flex-1">
                    <p className="font-serif text-xl font-bold">{lang === 'ru' ? c.title_ru : c.title_ky}</p>
                    <p className="mt-1 text-[14px] text-ink-muted">
                      {e ? `✓ ${tr('Төлөнгөн · ачык', 'Оплачено · открыт')}` : p ? tr('Чек текшерилүүдө', 'Чек на проверке') : tr('Жазыла элексиз', 'Вы ещё не записаны')}
                    </p>
                  </div>
                  <span className="text-accent">→</span>
                </Link>
              )
            })}
            {courses.length === 0 && <Soon />}
          </div>
          {!tgLinked && (
            <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-line p-5">
              <p className="min-w-0 flex-1 basis-60 text-[15px] text-ink-muted">
                {tr('Курсту Telegram-боттон сатып алдыңызбы? Байласаңыз, курс ушул аккаунтта да ачылат.', 'Купили курс в Telegram-боте? Привяжите Telegram, и курс откроется в этом аккаунте.')}
              </p>
              <TelegramButton label={tr('Telegram байлоо', 'Привязать Telegram')} />
            </div>
          )}
          <div className="mt-10 flex flex-wrap gap-3">
            {profile?.is_admin && (
              <Link href={ADMIN_PATH} className="inline-flex min-h-11 items-center rounded-md border border-line bg-surface px-5 font-semibold hover:border-accent/50">
                {tr('Админка', 'Админка')}
              </Link>
            )}
            <button type="button" onClick={() => signOut().then(() => navigate('/'))} className="inline-flex min-h-11 items-center rounded-md border border-line px-5 text-ink-muted hover:text-ink">
              {tr('Чыгуу', 'Выйти')}
            </button>
          </div>
        </>
      )}
    </main>
  )
}

/* ── /kabinet/:course ──────────────────────────────────── */
export function KabinetCourse({ id }: { id: string }) {
  const tr = useTr()
  const { lang } = useLang()
  const { ready, session } = useAuth()
  const [data, setData] = useState<CourseFull | null | undefined>(undefined)
  const [level, setLevel] = useState(0)
  const [payments, setPayments] = useState<Payment[]>([])
  const search = useSearch()
  const finikOrder = search.get('finik')
  const tt = (ky: string, ru: string) => (lang === 'ru' ? ru : ky)
  useTitle(data ? tt(data.course.title_ky, data.course.title_ru) : tr('Кабинет', 'Кабинет'))

  const refresh = useCallback(() => {
    myEnrollment(id).then((e) => setLevel(e?.level ?? 0))
    myPayments(id).then(setPayments)
  }, [id])

  useEffect(() => {
    getCourse(id).then(setData)
  }, [id])
  useEffect(() => {
    if (session) refresh()
  }, [session, refresh])
  // Чек текшерилип жатканда — ар 30 секундда абалын жаңыртабыз
  const hasPending = payments.some((p) => p.status === 'pending')
  useEffect(() => {
    if (!hasPending) return
    const t = window.setInterval(refresh, 30_000)
    return () => window.clearInterval(t)
  }, [hasPending, refresh])

  if (data === undefined || !ready) return <main className="mx-auto max-w-5xl px-4 py-16 text-ink-muted">…</main>
  if (data === null)
    return (
      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">
        <Soon />
      </main>
    )

  return (
    <main className="mx-auto max-w-5xl px-4 pt-6 pb-20 sm:px-6 md:pt-10">
      <BackButton fallback="/kabinet" />
      <PageHead kicker={level > 0 ? tr('Менин курсум', 'Мой курс') : tr('Курс', 'Курс')} title={tt(data.course.title_ky, data.course.title_ru)} />
      {!session ? (
        <NeedLogin />
      ) : (
        <>
          {finikOrder && <FinikReturn order={finikOrder} onPaid={refresh} owned={level > 0} />}
          {level > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <PaidBadge />
              {data.course.tg_chat_id && <TelegramButton courseId={id} />}
            </div>
          )}
          {level === 0 && !finikOrder && (
            <div className="mt-8 rounded-lg border border-line p-6 text-center">
              {hasPending ? (
                <p className="text-[16px]">⏳ {tr('Чегиңиз текшерилүүдө. Автор текшерип, курсту ачат.', 'Ваш чек на проверке. Автор проверит и откроет курс.')}</p>
              ) : (
                <>
                  <p className="text-[16px] text-ink-muted">{tr('Бул курс сизде али ачыла элек.', 'Этот курс у вас ещё не открыт.')}</p>
                  <Link href={`/kurstar/${id}`} className="mt-4 inline-flex min-h-12 items-center rounded-md bg-accent px-6 font-semibold text-white">
                    {tr('Курсту сатып алуу', 'Купить курс')} →
                  </Link>
                </>
              )}
            </div>
          )}
          {level > 0 && <CourseProgress courseId={id} data={data} level={level} />}
        </>
      )}
    </main>
  )
}

/* ── Telegram'дагы жабык канал ────────────────────────── */
/** courseId жок болсо — аккаунтту гана байлайт. */
function TelegramButton({ courseId, label }: { courseId?: string; label?: string }) {
  const tr = useTr()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const open = async () => {
    setBusy(true)
    setErr('')
    try {
      const r = await authedFetch('/api/telegram', { method: 'POST', body: JSON.stringify(courseId ? { course: courseId } : { link: true }) })
      const j = (await r.json().catch(() => ({}))) as { url?: string }
      if (r.ok && j.url) {
        window.location.assign(j.url)
        return
      }
      setErr(tr('Telegram азыр ачылган жок. Бир аздан кийин кайра басыңыз.', 'Telegram сейчас не открылся. Попробуйте чуть позже.'))
    } catch {
      setErr(tr('Байланыш жок. Интернетти текшериңиз.', 'Нет связи. Проверьте интернет.'))
    }
    setBusy(false)
  }
  return (
    <>
      <button type="button" disabled={busy} onClick={open} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-line bg-surface px-4 text-[14px] font-semibold hover:border-accent/50 disabled:opacity-60">
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className="text-[#2aa3df]">
          <path fill="currentColor" d="M21.9 4.6 18.7 19.7c-.2 1.1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.4-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.2 13.4l-4.8-1.5c-1-.3-1.1-1 .2-1.5L20.5 3.1c.9-.3 1.7.2 1.4 1.5z" />
        </svg>
        {busy ? tr('Ачылып жатат…', 'Открываем…') : (label ?? tr("Telegram'да көрүү", 'Смотреть в Telegram'))}
      </button>
      {err && (
        <p role="alert" className="w-full text-[13px] text-accent">
          {err}
        </p>
      )}
    </>
  )
}

/* ── Курстагы прогресс + программа ───────────────────── */
function CourseProgress({ courseId, data, level }: { courseId: string; data: CourseFull; level: number }) {
  const tr = useTr()
  const { lang } = useLang()
  const tt = (ky: string, ru: string) => (lang === 'ru' ? ru : ky)
  const [done, setDone] = useState<Set<string> | null>(null)
  const all = data.modules.flatMap((m, mi) => groupModule(m, mi).flatMap((g) => g.items.map((it) => ({ m, ...it }))))
  const ids = all.map((x) => x.lesson.id).join(',')
  useEffect(() => {
    myProgress(ids ? ids.split(',') : []).then(setDone)
  }, [ids])
  const openItems = all.filter((x) => canOpen(x.m, x.lesson, level))
  const next = done ? openItems.find((x) => !done.has(x.lesson.id)) : undefined
  const count = done ? all.filter((x) => done.has(x.lesson.id)).length : 0
  return (
    <section className="mt-8" aria-label={tr('Программа', 'Программа')}>
      {all.length > 0 && (
        <div className="rounded-2xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px]">
              <span className="font-semibold">{tr('Прогресс', 'Прогресс')}:</span> {count} / {all.length}
            </p>
            {next && (
              <Link href={`/kabinet/${courseId}/${next.lesson.id}`} className="inline-flex min-h-11 items-center rounded-md bg-accent px-5 font-semibold text-white">
                {count ? tr('Улантуу', 'Продолжить') : tr('Баштоо', 'Начать')}: {lessonLabel(next.lesson, next.num, tt)} →
              </Link>
            )}
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-bg-soft" aria-hidden="true">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${all.length ? (count / all.length) * 100 : 0}%` }} />
          </div>
        </div>
      )}
      <div className="mt-8">
        <ProgramList courseId={courseId} modules={data.modules} level={level} done={done ?? new Set()} />
      </div>
    </section>
  )
}

/* ── Сабактын тексти: # аталыш, - тизме, **калың**, [шилтеме](https://…) ── */
function inline(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /\[([^\]]+)\]\((https:\/\/[^)\s]+|\/(?!\/)[^)\s]*)\)|\*\*([^*]+)\*\*/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index))
    if (m[1]) {
      out.push(
        m[2].startsWith('/') ? (
          <Link key={`${key}${i++}`} href={m[2]} className="font-semibold text-accent underline">
            {m[1]}
          </Link>
        ) : (
          <a key={`${key}${i++}`} href={m[2]} target="_blank" rel="noopener" className="font-semibold text-accent underline">
            {m[1]}
          </a>
        ),
      )
    } else out.push(<strong key={`${key}${i++}`}>{m[3]}</strong>)
    last = re.lastIndex
  }
  if (last < s.length) out.push(s.slice(last))
  return out
}

/** ``` менен курчалган бөлүк — көчүрүү баскычы бар промпт, калганы кадимки текст. */
function Body({ text }: { text: string }) {
  const parts = text.replace(/\r\n/g, '\n').split(/^```[^\n]*\n([\s\S]*?)\n```[ \t]*$/m)
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 text-[17px] leading-relaxed">
      {parts.map((part, i) => (i % 2 ? <PromptBlock key={i} text={part} /> : <TextLines key={i} text={part} />))}
    </div>
  )
}

function PromptBlock({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-line bg-bg-soft p-4">
      <p className="whitespace-pre-wrap break-words font-mono text-[14px] leading-relaxed">{text}</p>
      <CopyButton text={text} className="mt-3" />
    </div>
  )
}

function TextLines({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, i) => {
        if (!line.trim()) return null
        const h = /^(#{1,3})\s+(.*)$/.exec(line)
        if (h) return <h2 key={i} className="mt-4 font-serif text-2xl font-bold">{inline(h[2], `h${i}`)}</h2>
        const b = /^\s*[-*•]\s+(.*)$/.exec(line)
        if (b)
          return (
            <p key={i} className="flex gap-2 pl-1">
              <span className="text-accent">•</span>
              <span>{inline(b[1], `b${i}`)}</span>
            </p>
          )
        return <p key={i}>{inline(line, `p${i}`)}</p>
      })}
    </>
  )
}

/* ── /kabinet/:course/:lesson ──────────────────────────── */
/** Видеону белгилүү секунддан баштоо: iframe'дин дарегине баштоо убактысын кошобуз. */
function withStart(url: string, provider: string, t: number) {
  const u = new URL(url)
  if (provider === 'youtube') {
    u.searchParams.set('start', String(t))
    u.searchParams.set('autoplay', '1')
  } else {
    u.searchParams.set('t', String(t))
    u.searchParams.set('autoplay', 'true')
  }
  return u.toString()
}

export function LessonPage({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const tr = useTr()
  const { lang } = useLang()
  const { session } = useAuth()
  const [data, setData] = useState<CourseFull | null>(null)
  const [content, setContent] = useState<LessonContent | null | undefined>(undefined)
  const [video, setVideo] = useState<string | null>(null)
  const [start, setStart] = useState<number | null>(null)
  const [level, setLevel] = useState(0)
  const [done, setDoneSet] = useState<Set<string>>(new Set())
  const tt = (ky: string, ru: string) => (lang === 'ru' ? ru : ky)

  useEffect(() => {
    getCourse(courseId).then(setData)
  }, [courseId])
  useEffect(() => {
    if (session) myEnrollment(courseId).then((e) => setLevel(e?.level ?? 0))
  }, [courseId, session])
  useEffect(() => {
    setContent(undefined)
    setVideo(null)
    setStart(null)
    getLessonContent(lessonId).then((c) => {
      setContent(c)
      if (c?.video_id)
        authedFetch(`/api/video?lesson=${encodeURIComponent(lessonId)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { url?: string } | null) => setVideo(j?.url ?? null))
    })
  }, [lessonId, session])

  const flat = (data?.modules ?? []).flatMap((m, mi) => groupModule(m, mi).flatMap((g) => g.items.map((it) => ({ m, mi, ...it }))))
  const ids = flat.map((x) => x.lesson.id).join(',')
  useEffect(() => {
    if (session) myProgress(ids ? ids.split(',') : []).then(setDoneSet)
  }, [ids, session])

  const idx = flat.findIndex((x) => x.lesson.id === lessonId)
  const cur = flat[idx]
  const prev = flat[idx - 1]
  const next = flat[idx + 1]
  const isDone = done.has(lessonId)
  useTitle(cur ? tt(cur.lesson.title_ky, cur.lesson.title_ru) : tr('Сабак', 'Урок'))

  const mark = async (id: string, v: boolean) => {
    if (await setDone(id, v))
      setDoneSet((s) => {
        const n = new Set(s)
        if (v) n.add(id)
        else n.delete(id)
        return n
      })
  }
  const goNext = () => {
    if (!next) return
    if (cur && cur.lesson.kind !== 'homework' && !isDone) void mark(lessonId, true)
    navigate(`/kabinet/${courseId}/${next.lesson.id}`)
  }
  const chapters = content?.chapters ?? []

  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 pb-20 sm:px-6 md:pt-10">
      <BackButton fallback={`/kabinet/${courseId}`} label={data ? tt(data.course.title_ky, data.course.title_ru) : undefined} />
      <div className="mt-4 grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {cur && (
            <>
              <p className="text-[13px] font-semibold tracking-[0.14em] text-accent uppercase">
                {tr('Модуль', 'Модуль')} {cur.mi + 1} · {tt(cur.m.title_ky, cur.m.title_ru)}
              </p>
              <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight sm:text-4xl">{lessonLabel(cur.lesson, cur.num, tt)}</h1>
            </>
          )}
          {content === undefined ? (
            <p className="mt-10 text-ink-muted">…</p>
          ) : content === null ? (
            <div className="mt-10 rounded-3xl border border-line bg-surface p-8 text-center">
              <Lock className="mx-auto text-ink-muted" />
              <p className="mt-3 font-semibold">{tr('Бул сабак жабык', 'Этот урок закрыт')}</p>
              <Link href={`/kurstar/${courseId}`} className="mt-5 inline-flex min-h-11 items-center rounded-md bg-accent px-6 font-semibold text-white">
                {tr('Курсту сатып алуу', 'Купить курс')}
              </Link>
            </div>
          ) : (
            <>
              {content.video_id && (
                <div className="mt-8 aspect-video overflow-hidden rounded-2xl border border-line bg-black">
                  {video ? (
                    <iframe
                      key={start ?? 'v'}
                      src={start === null ? video : withStart(video, content.video_provider, start)}
                      title={cur ? tt(cur.lesson.title_ky, cur.lesson.title_ru) : 'video'}
                      allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
                      allowFullScreen
                      className="size-full"
                    />
                  ) : (
                    <div className="grid size-full place-items-center text-white/60">…</div>
                  )}
                </div>
              )}
              {cur && cur.lesson.kind !== 'homework' && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => mark(lessonId, !isDone)}
                    aria-pressed={isDone}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-5 font-semibold ${isDone ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface hover:border-accent/50'}`}
                  >
                    {isDone ? `✓ ${tr('Көрүлдү', 'Просмотрено')}` : tr('Көрдүм ✓', 'Посмотрел ✓')}
                  </button>
                  {next && (
                    <button type="button" onClick={goNext} className="inline-flex min-h-11 items-center rounded-md bg-accent px-5 font-semibold text-white">
                      {tr('Кийинки', 'Следующее')}: {lessonLabel(next.lesson, next.num, tt)} →
                    </button>
                  )}
                </div>
              )}
              {chapters.length > 0 && (
                <section className="mt-8" aria-labelledby="chapters">
                  <h2 id="chapters" className="text-[13px] font-bold tracking-wide text-ink-muted uppercase">
                    {tr('Таймкоддор', 'Таймкоды')}
                  </h2>
                  <ol className="mt-2 grid">
                    {chapters.map((c) => (
                      <li key={c.t}>
                        <button
                          type="button"
                          disabled={!video}
                          onClick={() => {
                            setStart(c.t)
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                          }}
                          className="flex min-h-10 w-full items-baseline gap-3 rounded-md px-2 text-left text-[15px] hover:bg-bg-soft"
                        >
                          <span className="w-12 shrink-0 font-semibold tabular-nums text-accent">{fmtDur(c.t)}</span>
                          <span>{tt(c.ky, c.ru || c.ky)}</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              {tt(content.body_ky, content.body_ru) && (
                <div className="mt-8">
                  <Body text={tt(content.body_ky, content.body_ru)} />
                </div>
              )}
              {cur?.lesson.kind === 'homework' && <HomeworkBox lessonId={lessonId} onSent={() => setDoneSet((s) => new Set(s).add(lessonId))} />}
              {content.files.length > 0 && (
                <ul className="mt-8 grid gap-2">
                  {content.files.map((f) => (
                    <li key={f.url}>
                      <a href={f.url} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line bg-surface px-5 font-semibold hover:border-accent/50">
                        📄 {f.name}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <nav className="mt-12 flex flex-wrap justify-between gap-3" aria-label={tr('Сабактар', 'Уроки')}>
            {prev ? (
              <Link href={`/kabinet/${courseId}/${prev.lesson.id}`} className="inline-flex min-h-11 items-center rounded-md border border-line px-5 font-semibold">
                ← {lessonLabel(prev.lesson, prev.num, tt)}
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <button type="button" onClick={goNext} className="inline-flex min-h-11 items-center rounded-md border border-line px-5 font-semibold hover:border-accent/50">
                {lessonLabel(next.lesson, next.num, tt)} →
              </button>
            )}
          </nav>
        </div>
        {data && (
          <aside className="lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
            <ProgramList courseId={courseId} modules={data.modules} level={level} done={done} current={lessonId} />
          </aside>
        )}
      </div>
    </main>
  )
}

/* ── Үй тапшырма: текст же шилтеме + бир скриншот ────────── */
interface Homework {
  body: string
  status: 'sent' | 'accepted' | 'returned'
  comment: string | null
  image_url: string | null
  updated_at: string
}

/** Сүрөттү браузерде кичирейтебиз (≤1600 px, JPEG): жүктөө тез, сактагычка аз орун. */
async function compressImage(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * k)
  canvas.height = Math.round(bmp.height * k)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.8).split(',')[1]
}

function HomeworkBox({ lessonId, onSent }: { lessonId: string; onSent: () => void }) {
  const tr = useTr()
  const [hw, setHw] = useState<Homework | null | undefined>(undefined)
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    setHw(undefined)
    authedFetch(`/api/homework?lesson=${encodeURIComponent(lessonId)}`)
      .then((r) => (r.ok ? r.json() : { homework: null }))
      .then((j: { homework: Homework | null }) => {
        setHw(j.homework)
        setText(j.homework?.body ?? '')
      })
      .catch(() => setHw(null))
  }, [lessonId])

  const send = async () => {
    if (!text.trim() && !file) return setErr(tr('Жоопту жаз же скриншот кош.', 'Напишите ответ или добавьте скриншот.'))
    setBusy(true)
    setErr('')
    try {
      const image = file ? await compressImage(file) : undefined
      const r = await authedFetch('/api/homework', { method: 'POST', body: JSON.stringify({ lesson: lessonId, body: text, image }) })
      const j = (await r.json().catch(() => ({}))) as { homework?: Homework; error?: string }
      if (r.ok && j.homework) {
        setHw(j.homework)
        setFile(null)
        setEditing(false)
        onSent()
      } else
        setErr(
          j.error === 'rate_limited'
            ? tr('Өтө көп аракет. Бир аздан кийин кайра жөнөтүңүз.', 'Слишком много попыток. Попробуйте чуть позже.')
            : j.error === 'too_big'
              ? tr('Сүрөт өтө чоң.', 'Картинка слишком большая.')
              : tr('Жөнөтүлгөн жок. Кайра аракет кылыңыз.', 'Не отправилось. Попробуйте ещё раз.'),
        )
    } catch {
      setErr(tr('Байланыш жок. Интернетти текшериңиз.', 'Нет связи. Проверьте интернет.'))
    }
    setBusy(false)
  }

  if (hw === undefined) return <p className="mt-8 text-ink-muted">…</p>
  const statusText = hw && {
    sent: tr('⏳ Жөнөтүлдү. Автор текшерет.', '⏳ Отправлено. Автор проверит.'),
    accepted: tr('✓ Кабыл алынды', '✓ Принято'),
    returned: tr('↺ Оңдоп кайра жөнөтүңүз', '↺ Исправьте и отправьте снова'),
  }[hw.status]
  const showForm = !hw || editing || hw.status === 'returned'

  return (
    <section className="mt-10 rounded-2xl border border-line bg-surface p-5" aria-labelledby="hw">
      <h2 id="hw" className="flex items-center gap-2 font-serif text-xl font-bold">
        <DocIcon className="text-accent" /> {tr('Жообуңуз', 'Ваш ответ')}
      </h2>
      {hw && (
        <div className="mt-3 grid gap-3">
          <p className={`text-[15px] font-semibold ${hw.status === 'accepted' ? 'text-accent' : ''}`}>{statusText}</p>
          {hw.comment && (
            <p className="rounded-lg bg-bg-soft p-3 text-[15px]">
              <span className="font-semibold">{tr('Автордун комментарийи', 'Комментарий автора')}:</span> {hw.comment}
            </p>
          )}
          {!showForm && hw.body && <p className="text-[15px] whitespace-pre-wrap text-ink-muted">{hw.body}</p>}
          {!showForm && hw.image_url && <img src={hw.image_url} alt={tr('Жиберилген скриншот', 'Отправленный скриншот')} className="max-h-80 w-auto rounded-lg border border-line" />}
          {!showForm && hw.status === 'sent' && (
            <button type="button" onClick={() => setEditing(true)} className="justify-self-start text-[14px] font-semibold text-accent hover:underline">
              {tr('Өзгөртүү', 'Изменить')}
            </button>
          )}
        </div>
      )}
      {showForm && (
        <div className="mt-4 grid gap-3">
          <label className="grid gap-1.5 text-[14px] font-semibold">
            {tr('Текст же шилтеме (Google Docs, сайт…)', 'Текст или ссылка (Google Docs, сайт…)')}
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} rows={5} className="rounded-lg border border-line bg-bg p-3 text-[15px] font-normal outline-none focus:border-accent" />
          </label>
          <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-md border border-line bg-bg-soft px-4 text-[14px] font-semibold hover:border-accent/50">
            📎 {file ? file.name : tr('Скриншот кошуу', 'Добавить скриншот')}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          {err && (
            <p role="alert" className="text-[14px] text-accent">
              {err}
            </p>
          )}
          <button type="button" disabled={busy} onClick={send} className="inline-flex min-h-12 w-fit items-center rounded-md bg-accent px-6 font-semibold text-white disabled:opacity-60">
            {busy ? tr('Жөнөтүлүүдө…', 'Отправляем…') : tr('Жөнөтүү', 'Отправить')}
          </button>
        </div>
      )}
    </section>
  )
}
