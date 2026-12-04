import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearch, useTitle } from '../router'
import { useFinikBuy, type FinikBuy } from '../components/FinikPay'
import { PageHead } from '../components/Layout'
import { useLang, useTr } from '../i18n'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { canOpen, getCourse, listCoursesWithPrice, myEnrollment, myEnrollments, som, type Course, type CourseFull, type Enrollment, type Tariff } from '../lib/courses'

/* ── Жалпы баскычтар (минималдуу дизайн) ─────────────────── */
export const btnPrimary = 'inline-flex h-12 items-center justify-center rounded-md bg-accent px-6 text-[16px] font-semibold text-white transition-colors hover:bg-[#a83a26]'
export const btnSecondary =
  'oz-btn-secondary inline-flex h-12 items-center justify-center rounded-md border px-6 text-[16px] font-semibold text-ink transition-colors hover:border-ink hover:bg-bg-soft'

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
    <div className="mt-10 rounded-lg border border-line p-8 text-center">
      <p className="font-serif text-2xl font-bold">{tr('Жакында', 'Скоро')}</p>
      <p className="mt-2 text-ink-muted">{tr("Курстар даярдалып жатат. Instagram'да жарыялайм.", 'Курсы готовятся. Объявлю в Instagram.')}</p>
    </div>
  )
}

/** Баа: эски баасы сызылган, жаңысы ири. */
export function Price({ t, size = 'lg' }: { t: Tariff; size?: 'lg' | 'md' }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-3">
      {t.old_price_som && t.old_price_som > t.price_som && (
        <s className={`text-ink-muted ${size === 'lg' ? 'text-lg' : 'text-base'}`} aria-label={`${som(t.old_price_som)} ордуна`}>
          {som(t.old_price_som)}
        </s>
      )}
      <span className={`font-serif font-bold text-ink ${size === 'lg' ? 'text-[40px] leading-none' : 'text-3xl'}`}>{som(t.price_som)}</span>
    </p>
  )
}


/** «Эмнелерди үйрөнөсүз» — бир булак (courses.highlights): карточкада да, курстун барагында да. */
export function useHighlights(course: Course) {
  const { lang } = useLang()
  return lang === 'ru' ? course.highlights_ru : course.highlights_ky
}

/** «[Бонус: ]Аталышы — сүрөттөмө | жыйынтык» → бөлүктөр. Сүрөттөмөнүн аягындагы (14–17 мүн) — убакыт.
 *  Аталышта « — » болушу мүмкүн («Биринчи долбоор — сайт»), ошондуктан сүрөттөмө акыркы « — » белгисинен кийин башталат. */
export function parseHighlight(h: string) {
  const m = /^Бонус:\s*(.+)$/i.exec(h.trim())
  const [main, ...resultParts] = (m ? m[1] : h.trim()).split(' | ')
  let rest = main
  let dur = ''
  const d = m && /\s*\(([^()]+)\)\s*$/.exec(rest)
  if (d) {
    dur = d[1]
    rest = rest.slice(0, d.index)
  }
  const cut = rest.lastIndexOf(' — ')
  return {
    bonus: !!m,
    title: (cut < 0 ? rest : rest.slice(0, cut)).trim(),
    desc: cut < 0 ? '' : rest.slice(cut + 3).trim(),
    result: resultParts.join(' | ').trim(),
    dur,
  }
}

function BonusTag() {
  const tr = useTr()
  return <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-accent uppercase">{tr('Бонус', 'Бонус')}</span>
}

/** «✓ Төлөнгөн» белгиси */
export function PaidBadge() {
  const tr = useTr()
  return <span className="inline-flex items-center gap-1 rounded bg-accent-soft px-2 py-1 text-[12px] font-semibold tracking-wide text-accent uppercase">✓ {tr('Төлөнгөн', 'Оплачено')}</span>
}

/** Сатып алуу блогу: баа, баскыч. Төлөм ушул жерден дароо Finik'ке өтөт. */
function BuyBox({ course, tariff, owned, compact, pay, children }: { course: Course; tariff: Tariff; owned?: boolean; compact?: boolean; pay?: FinikBuy; children?: ReactNode }) {
  const tr = useTr()
  const own = useFinikBuy()
  const p = pay ?? own
  return (
    <div className="flex flex-col gap-4 rounded-lg bg-bg-soft p-6">
      {owned ? (
        <div>
          <PaidBadge />
          <p className="mt-3 text-[15px] text-ink-muted">{tr('Курс сизде ачык. Каалаган убакта көрө бериңиз.', 'Курс у вас открыт. Смотрите в любое время.')}</p>
        </div>
      ) : (
        <>
          <Price t={tariff} />
          <p className="text-[14px] text-ink-muted">{tr('Бир жолу төлөйсүң · банк тиркемеси аркылуу · курс дароо ачылат', 'Оплата один раз · через банковское приложение · курс откроется сразу')}</p>
        </>
      )}
      {owned ? (
        <Link href={`/kabinet/${course.id}`} className={btnPrimary}>
          {tr('Курска өтүү', 'Перейти к курсу')} →
        </Link>
      ) : (
        <button type="button" disabled={p.busy} onClick={() => p.buy(course.id, tariff.level)} className={`${btnPrimary} disabled:opacity-60`}>
          {p.busy ? tr('Төлөм ачылып жатат…', 'Открываем оплату…') : tr('Курсту сатып алуу', 'Купить курс')}
        </button>
      )}
      {p.err && (
        <p role="alert" className="text-[14px] text-accent">
          {p.err}
        </p>
      )}
      {!compact && (
        <Link href={`/kurstar/${course.id}`} className={btnSecondary}>
          {tr('Программаны көрүү', 'Смотреть программу')}
        </Link>
      )}
      {children}
    </div>
  )
}

/** Курстун карточкасы: сол жакта эмне бар, оң жакта сатып алуу. */
export function CourseCard({ course, tariff, owned }: { course: Course; tariff: Tariff | null; owned?: boolean }) {
  const tr = useTr()
  const { lang } = useLang()
  const tt = (ky: string, ru: string) => (lang === 'ru' ? ru : ky)
  const highlights = useHighlights(course)
  return (
    <article className="grid gap-6 rounded-lg border border-line p-5 sm:p-8 md:grid-cols-[minmax(0,1fr)_320px] md:gap-10">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-accent-soft px-2 py-1 text-[12px] font-semibold tracking-wide text-accent uppercase">{tr('Негизги курс', 'Основной курс')}</span>
          {!course.published && <span className="rounded bg-bg-soft px-2 py-1 text-[12px] font-semibold text-ink-muted">{tr('Жашыруун', 'Скрыт')}</span>}
        </div>
        <h2 className="mt-3 font-serif text-[clamp(1.75rem,4.4vw,2.5rem)] leading-tight font-bold tracking-tight">{tt(course.title_ky, course.title_ru)}</h2>
        {highlights.length > 0 && (
          <ul className="mt-5 grid gap-2.5">
            {highlights.slice(0, 4).map((h) => (
              <li key={h} className="flex gap-3 text-[15.5px] leading-snug">
                <span className="mt-0.5 shrink-0 font-semibold text-accent">✓</span>
                {parseHighlight(h).title}
              </li>
            ))}
          </ul>
        )}
        {highlights.length > 4 &&
          (() => {
            const rest = highlights.slice(4)
            const bonus = rest.filter((h) => parseHighlight(h).bonus).length
            const topics = rest.length - bonus
            const ky = [topics && `${topics} тема`, bonus && `${bonus} бонус сабак`].filter(Boolean).join(' + ')
            const ru = [topics && `${topics} ${topics === 1 ? 'тема' : 'темы'}`, bonus && `${bonus} ${bonus === 1 ? 'бонус-урок' : 'бонус-урока'}`].filter(Boolean).join(' + ')
            return (
              <Link href={`/kurstar/${course.id}`} className="mt-4 inline-flex text-[15px] font-semibold text-accent hover:underline">
                {tr(`Дагы ${ky}`, `Ещё ${ru}`)} →
              </Link>
            )
          })()}
      </div>
      {tariff && <BuyBox course={course} tariff={tariff} owned={owned} />}
    </article>
  )
}

/** «Кантип сатып алам» — 3 кадам */
export function HowToBuy() {
  const tr = useTr()
  const steps = [
    [tr('«Сатып алуу» бас', 'Нажми «Купить»'), tr('Google аркылуу кирип, курстун барагынан.', 'Войди через Google — прямо на странице курса.')],
    [tr('Төлө', 'Оплати'), tr('Каалаган банк тиркемесинен, QR же шилтеме аркылуу.', 'Из любого банковского приложения, по QR или ссылке.')],
    [tr('Көрө бер', 'Смотри'), tr('Төлөм ырасталганда курс өзү ачылат — дароо.', 'После оплаты курс откроется сам — сразу.')],
  ]
  return (
    <section className="mt-14 border-t border-line pt-10" aria-labelledby="howto">
      <h2 id="howto" className="font-serif text-2xl font-bold tracking-tight sm:text-3xl">
        {tr('Кантип сатып алам', 'Как купить')}
      </h2>
      <ol className="mt-6 grid gap-6 sm:grid-cols-3">
        {steps.map(([title, text], i) => (
          <li key={title}>
            <span className="font-serif text-[15px] font-bold text-accent">{String(i + 1).padStart(2, '0')}</span>
            <p className="mt-1 font-semibold">{title}</p>
            <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function CoursesList() {
  const tr = useTr()
  const { session } = useAuth()
  const [items, setItems] = useState<{ course: Course; tariff: Tariff | null }[] | null>(null)
  const [enr, setEnr] = useState<Enrollment[]>([])
  useTitle(tr('Курстар', 'Курсы'))
  useEffect(() => {
    listCoursesWithPrice().then(setItems)
  }, [])
  useEffect(() => {
    if (session) myEnrollments().then(setEnr)
    else setEnr([])
  }, [session])
  const isOwned = (c: Course, t: Tariff | null) => {
    const e = enr.find((x) => x.course_id === c.id)
    return !!e && e.level >= (t?.level ?? 1)
  }
  const mine = (items ?? []).filter((i) => isOwned(i.course, i.tariff))
  const rest = (items ?? []).filter((i) => !isOwned(i.course, i.tariff))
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
        <>
          {mine.length > 0 && (
            <section className="sm:mt-10" aria-labelledby="mine">
              <h2 id="mine" className="font-serif text-2xl font-bold tracking-tight">
                {tr('Менин курстарым', 'Мои курсы')}
              </h2>
              <div className="mt-5 grid gap-8">
                {mine.map(({ course, tariff }) => (
                  <CourseCard key={course.id} course={course} tariff={tariff} owned />
                ))}
              </div>
            </section>
          )}
          {rest.length > 0 && (
            <section className={mine.length > 0 ? 'mt-14' : 'sm:mt-10'} aria-labelledby={mine.length > 0 ? 'more' : undefined}>
              {mine.length > 0 && (
                <h2 id="more" className="font-serif text-2xl font-bold tracking-tight">
                  {tr('Башка курстар', 'Другие курсы')}
                </h2>
              )}
              <div className={`grid gap-8 ${mine.length > 0 ? 'mt-5' : ''}`}>
                {rest.map(({ course, tariff }) => (
                  <CourseCard key={course.id} course={course} tariff={tariff} />
                ))}
              </div>
            </section>
          )}
          <HowToBuy />
        </>
      )}
    </main>
  )
}

function Crumbs({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-[14px] text-ink-muted">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-2">
          {i > 0 && <span aria-hidden="true">/</span>}
          {it.href ? (
            <Link href={it.href} className="hover:text-ink">
              {it.label}
            </Link>
          ) : (
            <span className="text-ink" aria-current="page">
              {it.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  )
}

export function CoursePage({ id }: { id: string }) {
  const tr = useTr()
  const { lang } = useLang()
  const { session } = useAuth()
  const pay = useFinikBuy()
  const buyAfterLogin = Number(useSearch().get('buy') ?? 0)
  const [data, setData] = useState<CourseFull | null | undefined>(undefined)
  const [level, setLevel] = useState<number | null>(null)
  const autoBuy = useRef(false)
  useTitle(data ? (lang === 'ru' ? data.course.title_ru : data.course.title_ky) : tr('Курс', 'Курс'))

  useEffect(() => {
    getCourse(id).then(setData)
  }, [id])
  useEffect(() => {
    if (session) myEnrollment(id).then((e) => setLevel(e?.level ?? 0))
    else setLevel(0)
  }, [id, session])
  // Google'дан кайткандан кийин (?buy=1) — төлөм өзү башталат, эгер курс али ачык эмес болсо
  useEffect(() => {
    if (!buyAfterLogin || !session || level === null || autoBuy.current) return
    autoBuy.current = true
    history.replaceState(null, '', `/kurstar/${id}`)
    if (level < buyAfterLogin) pay.buy(id, buyAfterLogin)
  }, [buyAfterLogin, session, level, id, pay])

  const highlights = data ? (lang === 'ru' ? data.course.highlights_ru : data.course.highlights_ky) : []
  if (data === undefined) return <main className="mx-auto max-w-5xl px-4 py-16 text-ink-muted">…</main>
  if (data === null)
    return (
      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">
        <Crumbs items={[{ href: '/kurstar', label: tr('Курстар', 'Курсы') }]} />
        <Soon />
      </main>
    )

  const { course, tariffs, modules } = data
  const tt = (ky: string, ru: string) => (lang === 'ru' ? ru : ky)
  const base = tariffs[0]
  const lvl = level ?? 0
  const owned = !!base && lvl >= base.level
  const facts = [
    [tr('Формат', 'Формат'), tr('Видео сабактар + текст', 'Видеоуроки + текст')],
    [tr('Колдоо', 'Поддержка'), tr('Жабык Telegram-топ', 'Закрытая Telegram-группа')],
    [tr('Төлөм', 'Оплата'), tr('Онлайн · курс дароо ачылат', 'Онлайн · курс открывается сразу')],
  ]

  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 md:pt-10 md:pb-20">
      <Crumbs items={[{ href: '/kurstar', label: tr('Курстар', 'Курсы') }, { label: tt(course.title_ky, course.title_ru) }]} />
      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div>
          <h1 className="font-serif text-[clamp(2.1rem,5vw,3.2rem)] leading-[1.08] font-bold tracking-tight text-balance">{tt(course.title_ky, course.title_ru)}</h1>
          {tt(course.description_ky, course.description_ru) && (
            <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-ink-muted">{tt(course.description_ky, course.description_ru)}</p>
          )}
          <dl className="mt-6 grid gap-4 border-y border-line py-4 sm:grid-cols-3">
            {facts.map(([k, val]) => (
              <div key={k}>
                <dt className="text-[12px] font-semibold tracking-wide text-ink-muted uppercase">{k}</dt>
                <dd className="mt-0.5 text-[15px] font-medium">{val}</dd>
              </div>
            ))}
          </dl>

          {highlights.length > 0 && (
            <section className="mt-10" aria-labelledby="learn">
              <h2 id="learn" className="font-serif text-2xl font-bold tracking-tight">
                {modules.length === 0 ? tr('Программа', 'Программа') : tr('Эмнелерди үйрөнөсүз', 'Что будем изучать')}
              </h2>
              <ol className="mt-4 grid">
                {highlights.map((h, i) => {
                  const p = parseHighlight(h)
                  return (
                    <li key={h} className="flex gap-4 border-b border-line py-3 text-[16px]">
                      <span className="w-6 shrink-0 font-serif font-bold text-accent">{String(i + 1).padStart(2, '0')}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {p.bonus && <BonusTag />}
                          <span className={p.desc ? 'font-semibold' : undefined}>{p.title}</span>
                          {p.dur && <span className="ml-auto text-[13px] whitespace-nowrap text-ink-muted">{p.dur}</span>}
                        </div>
                        {p.desc && <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">{p.desc}</p>}
                        {p.result && (
                          <p className="mt-1.5 text-[15px] leading-relaxed">
                            <span className="font-semibold text-accent">{tr('Жыйынтыгы:', 'Результат:')}</span> {p.result}
                          </p>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>
            </section>
          )}

          {(modules.length > 0 || highlights.length === 0) && (
          <section className="mt-10" aria-labelledby="program">
            <h2 id="program" className="font-serif text-2xl font-bold tracking-tight">
              {tr('Программа', 'Программа')}
            </h2>
            {modules.length === 0 ? (
              <p className="mt-3 text-ink-muted">{tr('Программа жакында чыгат.', 'Программа скоро появится.')}</p>
            ) : (
              <div className="mt-4 grid gap-6">
                {modules.map((m, i) => {
                  const tariff = tariffs.find((t) => t.level === m.required_level)
                  return (
                    <div key={m.id}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="font-serif text-lg font-bold">
                          {i + 1}. {tt(m.title_ky, m.title_ru)}
                        </h3>
                        {m.required_level > 1 && tariff && (
                          <span className="rounded bg-bg-soft px-2 py-0.5 text-[12px] font-semibold text-ink-muted">
                            «{tt(tariff.title_ky, tariff.title_ru)}» {tr('тарифинде', 'в тарифе')}
                          </span>
                        )}
                      </div>
                      <ul className="mt-2 grid">
                        {m.lessons.map((l) => {
                          const open = canOpen(m, l, lvl)
                          const label = (
                            <>
                              {!open && <Lock className="shrink-0 text-ink-muted" />}
                              <span>{tt(l.title_ky, l.title_ru)}</span>
                              {l.is_free_preview && <span className="rounded bg-accent-soft px-1.5 text-[12px] font-semibold text-accent">{tr('бекер', 'бесплатно')}</span>}
                              {l.duration_min && <span className="ml-auto text-[13px] text-ink-muted">{l.duration_min} {tr('мүн', 'мин')}</span>}
                            </>
                          )
                          return (
                            <li key={l.id} className="border-b border-line last:border-0">
                              {open ? (
                                <Link href={`/kabinet/${course.id}/${l.id}`} className="flex min-h-11 items-center gap-2 text-[15px] hover:text-accent">
                                  {label}
                                </Link>
                              ) : (
                                <div className="flex min-h-11 items-center gap-2 text-[15px] text-ink-muted">{label}</div>
                              )}
                            </li>
                          )
                        })}
                        {m.lessons.length === 0 && <li className="py-2 text-[14px] text-ink-muted">{tr('Сабактар даярдалып жатат', 'Уроки готовятся')}</li>}
                      </ul>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
          )}
        </div>

        {/* Оң жак: сатып алуу (телефондо — ылдый) */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          {base && (
            <BuyBox course={course} tariff={base} owned={owned} compact pay={pay}>
              {tariffs.length > 1 && (
                <div className="grid gap-2 border-t border-line pt-4">
                  {tariffs.slice(1).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      disabled={lvl >= t.level || pay.busy}
                      onClick={() => pay.buy(course.id, t.level)}
                      className="flex items-center justify-between rounded-md border border-line px-3 py-2.5 text-left text-[14px] hover:border-ink disabled:opacity-50"
                    >
                      <span className="font-semibold">{tt(t.title_ky, t.title_ru)}</span>
                      <span>{som(t.price_som)}</span>
                    </button>
                  ))}
                </div>
              )}
              {!session && <p className="text-[13px] text-ink-muted">{tr('Сатып алуу үчүн Google аркылуу кирүү керек.', 'Для покупки нужно войти через Google.')}</p>}
            </BuyBox>
          )}
        </aside>
      </div>

      {/* Телефон: ылдыйкы панелдин үстүндө жабышчаак сатып алуу тилкеси */}
      {base && level !== null && !owned && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-[44] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line bg-bg/95 px-4 py-2.5 backdrop-blur-md lg:hidden">
          {pay.err && (
            <p role="alert" className="w-full text-[13px] text-accent">
              {pay.err}
            </p>
          )}
          <span className="font-serif text-[20px] font-bold">{som(base.price_som)}</span>
          <button type="button" disabled={pay.busy} onClick={() => pay.buy(course.id, base.level)} className="inline-flex h-10 items-center rounded-md bg-accent px-[18px] font-semibold text-white disabled:opacity-60">
            {pay.busy ? tr('Ачылып жатат…', 'Открываем…') : tr('Сатып алуу', 'Купить')}
          </button>
        </div>
      )}
    </main>
  )
}
