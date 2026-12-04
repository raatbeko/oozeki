import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, navigate, useSearch, useTitle } from '../router'
import { PageHead } from '../components/Layout'
import { BackButton } from '../components/BackButton'
import { FinikReturn } from '../components/FinikPay'
import { useLang, useTr } from '../i18n'
import { authedFetch, useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { ADMIN_PATH } from '../lib/paths'
import {
  canOpen,
  getCourse,
  getLessonContent,
  listCourses,
  myEnrollment,
  myEnrollments,
  myPayments,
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
  useTitle(tr('Кабинет', 'Кабинет'))
  useEffect(() => {
    if (!session) return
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
          {finikOrder && <FinikReturn order={finikOrder} onPaid={refresh} />}
          {level > 0 && (
            <div className="mt-6">
              <PaidBadge />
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
          {level > 0 && (
            <section className="mt-10 grid gap-4" aria-label={tr('Сабактар', 'Уроки')}>
              {data.modules.map((m, i) => (
                <div key={m.id} className="rounded-2xl border border-line bg-surface p-5">
                  <h2 className="font-serif text-xl font-bold">
                    {i + 1}. {tt(m.title_ky, m.title_ru)}
                  </h2>
                  <ul className="mt-3 grid gap-1">
                    {m.lessons.map((l) => {
                      const open = canOpen(m, l, level)
                      return (
                        <li key={l.id}>
                          {open ? (
                            <Link href={`/kabinet/${id}/${l.id}`} className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-[15px] hover:bg-bg-soft">
                              <span className="text-accent">▶</span> {tt(l.title_ky, l.title_ru)}
                              {l.duration_min && <span className="ml-auto text-[13px] text-ink-muted">{l.duration_min} {tr('мүн', 'мин')}</span>}
                            </Link>
                          ) : (
                            <div className="flex min-h-11 items-center gap-2 px-2 text-[15px] text-ink-muted">
                              <Lock /> {tt(l.title_ky, l.title_ru)}
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  {m.required_level > level && (
                    <Link href={`/kurstar/${id}`} className="mt-3 inline-flex text-[14px] font-semibold text-accent hover:underline">
                      {tr('Тарифти көтөрүп ачуу', 'Открыть, повысив тариф')} →
                    </Link>
                  )}
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </main>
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

function Body({ text }: { text: string }) {
  return (
    <div className="grid gap-3 text-[17px] leading-relaxed">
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
    </div>
  )
}

/* ── /kabinet/:course/:lesson ──────────────────────────── */
export function LessonPage({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const tr = useTr()
  const { lang } = useLang()
  const { session } = useAuth()
  const [data, setData] = useState<CourseFull | null>(null)
  const [content, setContent] = useState<LessonContent | null | undefined>(undefined)
  const [video, setVideo] = useState<string | null>(null)
  const tt = (ky: string, ru: string) => (lang === 'ru' ? ru : ky)

  useEffect(() => {
    getCourse(courseId).then(setData)
  }, [courseId])
  useEffect(() => {
    setContent(undefined)
    setVideo(null)
    getLessonContent(lessonId).then((c) => {
      setContent(c)
      if (c?.video_id)
        authedFetch(`/api/video?lesson=${encodeURIComponent(lessonId)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { url?: string } | null) => setVideo(j?.url ?? null))
    })
  }, [lessonId, session])

  const flat = (data?.modules ?? []).flatMap((m) => m.lessons.map((l) => ({ m, l })))
  const idx = flat.findIndex((x) => x.l.id === lessonId)
  const cur = flat[idx]
  const prev = flat[idx - 1]
  const next = flat[idx + 1]
  useTitle(cur ? tt(cur.l.title_ky, cur.l.title_ru) : tr('Сабак', 'Урок'))

  return (
    <main className="mx-auto max-w-4xl px-4 pt-6 pb-20 sm:px-6 md:pt-10">
      <BackButton fallback={`/kabinet/${courseId}`} label={data ? tt(data.course.title_ky, data.course.title_ru) : undefined} />
      {cur && (
        <>
          <p className="mt-4 text-[13px] font-semibold tracking-[0.18em] text-accent uppercase">{tt(cur.m.title_ky, cur.m.title_ru)}</p>
          <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight sm:text-4xl">{tt(cur.l.title_ky, cur.l.title_ru)}</h1>
        </>
      )}
      {content === undefined ? (
        <p className="mt-10 text-ink-muted">…</p>
      ) : content === null ? (
        <div className="mt-10 rounded-3xl border border-line bg-surface p-8 text-center">
          <Lock className="mx-auto text-ink-muted" />
          <p className="mt-3 font-semibold">{tr('Бул сабак жабык', 'Этот урок закрыт')}</p>
          <Link href={`/kurstar/${courseId}`} className="mt-5 inline-flex min-h-11 items-center rounded-md bg-accent px-6 font-semibold text-white">
            {tr('Тарифтерди көрүү', 'Посмотреть тарифы')}
          </Link>
        </div>
      ) : (
        <>
          {content.video_id && (
            <div className="mt-8 aspect-video overflow-hidden rounded-2xl border border-line bg-black">
              {video ? (
                <iframe src={video} title={cur ? tt(cur.l.title_ky, cur.l.title_ru) : 'video'} allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen className="size-full" loading="lazy" />
              ) : (
                <div className="grid size-full place-items-center text-white/60">…</div>
              )}
            </div>
          )}
          <div className="mt-8">
            <Body text={tt(content.body_ky, content.body_ru)} />
          </div>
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
          <Link href={`/kabinet/${courseId}/${prev.l.id}`} className="inline-flex min-h-11 items-center rounded-md border border-line px-5 font-semibold">
            ← {tt(prev.l.title_ky, prev.l.title_ru)}
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link href={`/kabinet/${courseId}/${next.l.id}`} className="inline-flex min-h-11 items-center rounded-md bg-accent px-5 font-semibold text-white">
            {tt(next.l.title_ky, next.l.title_ru)} →
          </Link>
        )}
      </nav>
    </main>
  )
}
