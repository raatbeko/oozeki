import { useEffect, useState } from 'react'
import { Link, navigate, useTitle } from '../router'
import { PageHead } from '../components/Layout'
import { BackButton } from '../components/BackButton'
import { useLang, useTr } from '../i18n'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { canOpen, getCourse, listCoursesWithPrice, myEnrollment, som, type Course, type CourseFull, type Tariff } from '../lib/courses'

export function Lock({ className = '' }: { className?: string }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="5" y="11" width="14" height="9" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

export function Soon() {
  const tr = useTr()
  return (
    <div className="mt-10 rounded-3xl border border-line bg-surface p-8 text-center">
      <p className="font-serif text-2xl font-bold">{tr('Жакында', 'Скоро')}</p>
      <p className="mt-2 text-ink-muted">{tr('Курстар даярдалып жатат. Instagram\'да жарыялайм.', 'Курсы готовятся. Объявлю в Instagram.')}</p>
    </div>
  )
}

/** Баа: эски баасы сызылган, жаңысы ири. */
export function Price({ t, size = 'lg' }: { t: Tariff; size?: 'lg' | 'md' }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-3">
      {t.old_price_som && t.old_price_som > t.price_som && (
        <s className={`text-ink-muted ${size === 'lg' ? 'text-xl' : 'text-lg'}`} aria-label={`${som(t.old_price_som)} ордуна`}>
          {som(t.old_price_som)}
        </s>
      )}
      <span className={`font-serif font-bold text-accent ${size === 'lg' ? 'text-4xl sm:text-5xl' : 'text-3xl'}`}>{som(t.price_som)}</span>
    </p>
  )
}

function useEnroll() {
  const { session, signIn } = useAuth()
  return (courseId: string, level: number) => {
    const to = `/kabinet/${courseId}?tariff=${level}`
    if (session) navigate(to)
    else signIn(to)
  }
}

function CourseCard({ course, tariff }: { course: Course; tariff: Tariff | null }) {
  const tr = useTr()
  const { lang } = useLang()
  const enroll = useEnroll()
  const tt = (ky: string, ru: string) => (lang === 'ru' ? ru : ky)
  const highlights = lang === 'ru' ? course.highlights_ru : course.highlights_ky
  return (
    <article className="overflow-hidden rounded-3xl border border-line bg-surface">
      {course.cover_url && <img src={course.cover_url} alt="" className="aspect-[21/9] w-full object-cover" loading="lazy" />}
      <div className="p-6 sm:p-10">
        {!course.published && (
          <span className="mb-3 inline-block rounded-full bg-bg-soft px-2.5 py-0.5 text-[12px] font-semibold text-ink-muted">
            {tr('Жашыруун (админ гана көрөт)', 'Скрыт (видит только админ)')}
          </span>
        )}
        <p className="text-[13px] font-semibold tracking-[0.18em] text-accent uppercase">{tr('Негизги курс', 'Основной курс')}</p>
        <h2 className="mt-2 font-serif text-[clamp(1.9rem,5vw,2.8rem)] leading-tight font-bold tracking-tight">{tt(course.title_ky, course.title_ru)}</h2>

        {highlights.length > 0 && (
          <>
            <h3 className="mt-8 font-serif text-xl font-bold">{tr('Эмнелерди үйрөнөсүз', 'Что будем изучать')}</h3>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {highlights.map((h) => (
                <li key={h} className="flex gap-3 text-[15.5px] leading-snug">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent/15 text-[12px] font-bold text-accent">✓</span>
                  {h}
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="mt-6 flex flex-col gap-4 border-t border-line pt-5 sm:mt-10 sm:flex-row sm:items-end sm:justify-between sm:pt-8">
          {tariff && <Price t={tariff} />}
          <div className="grid gap-2.5 sm:flex sm:flex-wrap sm:gap-3">
            {tariff && (
              <button
                type="button"
                onClick={() => enroll(course.id, tariff.level)}
                className="inline-flex min-h-13 items-center justify-center rounded-full bg-accent px-8 text-[17px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(194,69,47,.6)] transition hover:brightness-110"
              >
                {tr('Курсту сатып алуу', 'Купить курс')}
              </button>
            )}
            <Link href={`/kurstar/${course.id}`} className="inline-flex min-h-12 items-center justify-center rounded-full border border-line px-6 font-semibold hover:border-accent/50">
              {tr('Толук программа', 'Вся программа')}
            </Link>
          </div>
        </div>
      </div>
    </article>
  )
}

export function CoursesList() {
  const tr = useTr()
  const [items, setItems] = useState<{ course: Course; tariff: Tariff | null }[] | null>(null)
  useTitle(tr('Курстар', 'Курсы'))
  useEffect(() => {
    listCoursesWithPrice().then(setItems)
  }, [])
  return (
    <main className="mx-auto max-w-5xl px-4 pt-6 pb-20 sm:px-6 md:pt-10">
      <div className="hidden sm:block">
        <PageHead kicker={tr('Окуу', 'Обучение')} title={tr('Курстар', 'Курсы')}>
          <p>{tr('Кадам-кадам видео сабактар, тапшырмалар жана жабык топ.', 'Пошаговые видеоуроки, задания и закрытая группа.')}</p>
        </PageHead>
      </div>
      <h1 className="sr-only sm:hidden">{tr('Курстар', 'Курсы')}</h1>
      {items === null ? (
        <p className="mt-10 text-ink-muted">…</p>
      ) : !supabase || items.length === 0 ? (
        <Soon />
      ) : (
        <div className="grid gap-8 sm:mt-10">
          {items.map(({ course, tariff }) => (
            <CourseCard key={course.id} course={course} tariff={tariff} />
          ))}
        </div>
      )}
    </main>
  )
}

export function CoursePage({ id }: { id: string }) {
  const tr = useTr()
  const { lang } = useLang()
  const { session, signIn } = useAuth()
  const [data, setData] = useState<CourseFull | null | undefined>(undefined)
  const [level, setLevel] = useState(0)
  useTitle(data ? (lang === 'ru' ? data.course.title_ru : data.course.title_ky) : tr('Курс', 'Курс'))

  useEffect(() => {
    getCourse(id).then(setData)
  }, [id])
  useEffect(() => {
    if (session) myEnrollment(id).then((e) => setLevel(e?.level ?? 0))
    else setLevel(0)
  }, [id, session])

  if (data === undefined) return <main className="mx-auto max-w-5xl px-4 py-16 text-ink-muted">…</main>
  if (data === null)
    return (
      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">
        <BackButton fallback="/kurstar" />
        <Soon />
      </main>
    )

  const { course, tariffs, modules } = data
  const tt = (ky: string, ru: string) => (lang === 'ru' ? ru : ky)
  const enroll = (lvl: number) => {
    const to = `/kabinet/${course.id}?tariff=${lvl}`
    if (session) navigate(to)
    else signIn(to)
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pt-6 pb-20 sm:px-6 md:pt-10">
      <BackButton fallback="/kurstar" />
      <PageHead kicker={tr('Курс', 'Курс')} title={tt(course.title_ky, course.title_ru)}>
        <p>{tt(course.description_ky, course.description_ru)}</p>
      </PageHead>

      {level > 0 && (
        <Link href={`/kabinet/${course.id}`} className="mt-6 inline-flex min-h-12 items-center rounded-full bg-accent px-7 font-semibold text-white">
          {tr('Курска өтүү', 'Перейти к курсу')} →
        </Link>
      )}

      <section className="mt-12" aria-labelledby="tariffs">
        <h2 id="tariffs" className="font-serif text-3xl font-bold tracking-tight">{tr('Тарифтер', 'Тарифы')}</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tariffs.map((t) => {
            const owned = level >= t.level
            return (
              <article key={t.id} className="flex flex-col rounded-3xl border border-line bg-surface p-6">
                <h3 className="font-serif text-xl font-bold">{tt(t.title_ky, t.title_ru)}</h3>
                <div className="mt-2">
                  <Price t={t} size="md" />
                </div>
                <ul className="mt-4 grid gap-2 text-[15px] text-ink-muted">
                  {(lang === 'ru' ? t.features_ru : t.features_ky).map((f) => (
                    <li key={f} className="flex gap-2">
                      <span className="text-accent">✓</span>
                      {f}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={owned}
                  onClick={() => enroll(t.level)}
                  className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-accent px-6 font-semibold text-white transition hover:brightness-110 disabled:bg-bg-soft disabled:text-ink-muted"
                >
                  {owned ? tr('Сизде ачык', 'У вас открыт') : level > 0 ? tr('Тарифти көтөрүү', 'Повысить тариф') : tr('Курсту сатып алуу', 'Купить курс')}
                </button>
              </article>
            )
          })}
        </div>
        {!session && <p className="mt-4 text-[14px] text-ink-muted">{tr('Жазылуу үчүн Google аркылуу кирүү керек.', 'Для записи нужно войти через Google.')}</p>}
      </section>

      <section className="mt-16" aria-labelledby="program">
        <h2 id="program" className="font-serif text-3xl font-bold tracking-tight">{tr('Программа', 'Программа')}</h2>
        <div className="mt-6 grid gap-4">
          {modules.map((m, i) => {
            const tariff = tariffs.find((t) => t.level === m.required_level)
            return (
              <div key={m.id} className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-serif text-xl font-bold">
                    {i + 1}. {tt(m.title_ky, m.title_ru)}
                  </h3>
                  {m.required_level > 1 && tariff && (
                    <span className="rounded-full bg-bg-soft px-2.5 py-0.5 text-[12.5px] font-semibold text-ink-muted">
                      «{tt(tariff.title_ky, tariff.title_ru)}» {tr('тарифинде', 'в тарифе')}
                    </span>
                  )}
                </div>
                <ul className="mt-3 grid gap-1.5">
                  {m.lessons.map((l) => {
                    const open = canOpen(m, l, level)
                    const label = (
                      <>
                        {!open && <Lock className="shrink-0 text-ink-muted" />}
                        <span>{tt(l.title_ky, l.title_ru)}</span>
                        {l.is_free_preview && <span className="rounded-full bg-accent/10 px-2 text-[12px] font-semibold text-accent">{tr('бекер', 'бесплатно')}</span>}
                        {l.duration_min && <span className="ml-auto text-[13px] text-ink-muted">{l.duration_min} {tr('мүн', 'мин')}</span>}
                      </>
                    )
                    return (
                      <li key={l.id}>
                        {open ? (
                          <Link href={`/kabinet/${course.id}/${l.id}`} className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-[15px] hover:bg-bg-soft">
                            {label}
                          </Link>
                        ) : (
                          <div className="flex min-h-10 items-center gap-2 px-2 text-[15px] text-ink-muted">{label}</div>
                        )}
                      </li>
                    )
                  })}
                  {m.lessons.length === 0 && <li className="px-2 text-[14px] text-ink-muted">{tr('Сабактар даярдалып жатат', 'Уроки готовятся')}</li>}
                </ul>
              </div>
            )
          })}
          {modules.length === 0 && <p className="text-ink-muted">{tr('Программа жакында чыгат.', 'Программа скоро появится.')}</p>}
        </div>
      </section>
    </main>
  )
}
