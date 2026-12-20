import { useEffect, useRef, useState, type ReactNode } from 'react'
import { PageHead } from '../components/Layout'
import { useLang, useTr } from '../i18n'
import { Link, navigate, useSearch, useTitle } from '../router'
import { baseBlock, itemIndex, shelves, tickerRows, type L, type VItem, type VShelf } from '../content/vitrina'
import { btnPrimary, btnSecondary } from './Kurstar'

/* ── Витрина: адам дүкөндөгүдөй плашкаларды басып тандайт. Чөйрө → бөлүм → блок: басылганы күйөт,
      жанына кийинкилери чыгат. Тандалган блоктор «Сенин курсуң» себетине түшөт: негиз + блоктор. ── */

const KEY = 'oozeki:vitrina'

function load(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string' && id in itemIndex) : []
  } catch {
    return [] // localStorage жок же бузулган — бош тандоо
  }
}

type Store = { picked: string[]; toggle: (id: string) => void; clear: () => void }

function usePicked(): Store {
  const [picked, setPicked] = useState<string[]>(load)
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(picked))
    } catch {
      /* жок болсо — тандоо ушул бетте гана жашайт */
    }
  }, [picked])
  return {
    picked,
    toggle: (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])),
    clear: () => setPicked([]),
  }
}

/** Тандалган блоктор — текчелердин тартиби менен (курстун программасы ушул тартипте). */
function byShelf(picked: string[]): { shelf: VShelf; items: VItem[] }[] {
  return shelves
    .map((shelf) => ({ shelf, items: shelf.groups.flatMap((g) => g.items).filter((i) => picked.includes(i.id)) }))
    .filter((x) => x.items.length > 0)
}

function useT() {
  const { lang } = useLang()
  return (x: L) => x[lang]
}

const ruBlocks = (n: number) => {
  const a = n % 10
  const b = n % 100
  return a === 1 && b !== 11 ? 'блок' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'блока' : 'блоков'
}

function useSummary(n: number) {
  const tr = useTr()
  return n === 0 ? tr('Азырынча негиз гана', 'Пока только база') : tr(`Негиз + ${n} блок`, `База + ${n} ${ruBlocks(n)}`)
}

const PLUS = 'M12 5v14M5 12h14'
const CHECK = 'M5 12.5l4.5 4.5L19 7.5'
const CROSS = 'M6 6l12 12M18 6L6 18'
const ELBOW = 'M6 5v6a4 4 0 0 0 4 4h8M14 11l4 4-4 4'

function Icon({ d, size = 16, className = '' }: { d: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d={d} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/* ── Плашкалар. Багыт берүүчүсү «күйөт» (жумшак фон), товары себетке түшкөндө толук боёлот. ── */
const chip = 'inline-flex shrink-0 items-center gap-2 rounded-md border font-semibold whitespace-nowrap transition-colors'
const chipIdle = 'border-line bg-surface hover:border-ink'
const chipLit = 'border-accent bg-accent-soft'
const chipPicked = 'border-accent bg-accent text-white'
const sizeTop = 'h-11 px-3.5 text-[15px] sm:h-13 sm:px-5 sm:text-[17px]'
const sizeSub = 'h-11 px-3.5 text-[15px] sm:h-12 sm:px-4 sm:text-[16px]'
const sizeLine = 'h-10 px-3 text-[14.5px] sm:h-11 sm:px-3.5 sm:text-[15px]'

/** Багыт берүүчү плашка: басканда күйөт жана жанына кийинки катар чыгат. Ичинде тандалганы болсо — саны көрүнөт. */
function NavChip({ label, active, count, size, controls, onClick }: { label: string; active: boolean; count: number; size: string; controls: string; onClick: () => void }) {
  const tr = useTr()
  return (
    <button type="button" aria-expanded={active} aria-controls={active ? controls : undefined} onClick={onClick} className={`${chip} ${size} ${active ? chipLit : chipIdle}`}>
      {label}
      {count > 0 && (
        <span className="grid h-5 min-w-5 place-items-center rounded bg-accent px-1 text-[12px] leading-none font-bold text-white tabular-nums">
          {count}
          <span className="sr-only"> {tr('тандалды', 'выбрано')}</span>
        </span>
      )}
    </button>
  )
}

/** Товар-плашка: басканда курска кошулат. */
function PickChip({ label, on, onClick, size = sizeSub, tabIndex }: { label: string; on: boolean; onClick: () => void; size?: string; tabIndex?: number }) {
  return (
    <button type="button" aria-pressed={on} tabIndex={tabIndex} onClick={onClick} className={`${chip} ${size} ${on ? chipPicked : chipIdle}`}>
      <Icon d={on ? CHECK : PLUS} size={15} className={on ? '' : 'text-ink-muted'} />
      {label}
    </button>
  )
}

/** Чуркама сап: бардык блоктор көз алдыда өтүп турат. Блокту бассаң — курска кошулат жана ылдыйкы тандоо өзү толот.
 *  Эки бирдей тасма катар жылат — айлануу тигишсиз. Экинчиси көчүрмө: окугучтар жана Tab үчүн жок. */
function Ticker({ items, toRight, seconds, picked, onPick, label }: { items: VItem[]; toRight: boolean; seconds: number; picked: string[]; onPick: (item: VItem) => void; label: string }) {
  const t = useT()
  return (
    <div role="group" aria-label={label} className="oz-ticker">
      {[0, 1].map((copy) => (
        <ul key={copy} aria-hidden={copy === 1} className="oz-ticker-track" style={{ animationDuration: `${seconds}s`, animationDirection: toRight ? 'reverse' : 'normal' }}>
          {items.map((i) => (
            <li key={i.id}>
              <PickChip label={t(i.title)} size={sizeLine} on={picked.includes(i.id)} tabIndex={copy === 1 ? -1 : undefined} onClick={() => onPick(i)} />
            </li>
          ))}
        </ul>
      ))}
    </div>
  )
}

/** Кийинки катар: күйгөн плашкага тиешелүү экенин бурчтук жебе көрсөтөт. */
function NextRow({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div id={id} role="group" aria-label={label} className="flex animate-[oz-reveal_0.45s_var(--oz-ease)_both] items-start gap-2.5">
      <Icon d={ELBOW} size={18} className="mt-3 shrink-0 text-ink-muted sm:mt-3.5" />
      <div className="flex min-w-0 flex-wrap gap-2">{children}</div>
    </div>
  )
}

/** «Сенин курсуң» — себет: негиз ар дайым ичинде, тандалгандары плашка болуп кошулат. */
function YourCourse({ picked, toggle, clear, onShow }: Store & { onShow: () => void }) {
  const tr = useTr()
  const t = useT()
  const items = byShelf(picked).flatMap((g) => g.items)
  const n = picked.length
  const summary = useSummary(n)
  return (
    <div className="flex max-h-[calc(100dvh-7.5rem)] flex-col rounded-lg bg-bg-soft p-6">
      <h2 className="font-serif text-2xl font-bold tracking-tight">{tr('Сенин курсуң', 'Твой курс')}</h2>
      <p aria-live="polite" className="mt-1 text-[14px] text-ink/70">
        {summary}
      </p>
      <ul className="-mr-2 mt-4 flex min-h-0 flex-wrap gap-2 overflow-y-auto pr-2 [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]">
        <li>
          <span className="inline-flex h-9 items-center gap-1.5 rounded-md bg-accent px-3 text-[14px] font-semibold text-white">
            <Icon d={CHECK} size={13} />
            {t(baseBlock.title)}
          </span>
        </li>
        {items.map((i) => (
          <li key={i.id} className="animate-[oz-reveal_0.45s_var(--oz-ease)_both]">
            <button
              type="button"
              onClick={() => toggle(i.id)}
              aria-label={`${tr('Алып салуу', 'Убрать')}: ${t(i.title)}`}
              className="group inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-surface pr-2 pl-3 text-[14px] font-semibold transition-colors hover:border-ink"
            >
              {t(i.title)}
              <Icon d={CROSS} size={13} className="text-ink-muted transition-colors group-hover:text-ink" />
            </button>
          </li>
        ))}
      </ul>
      {n === 0 && <p className="mt-3 text-[14px] leading-relaxed text-ink/70">{tr('Тандаганың ушул жерге түшөт.', 'Сюда попадёт то, что выберешь.')}</p>}
      <button type="button" onClick={onShow} className={`${btnPrimary} mt-5 shrink-0`}>
        {tr('Курсумду көрүү', 'Показать мой курс')}
      </button>
      {n > 0 && (
        <button type="button" onClick={clear} className="mt-3 shrink-0 self-center text-[14px] font-semibold text-ink/70 transition-colors hover:text-ink">
          {tr('Тандоону тазалоо', 'Сбросить выбор')}
        </button>
      )}
    </div>
  )
}

function PickView({ picked, toggle, clear }: Store) {
  const tr = useTr()
  const t = useT()
  // Башында 7 чөйрө гана. Чөйрөнү бассаң — бөлүмдөрү, бөлүмдү бассаң — тандала турган блоктору чыгат.
  const [shelfId, setShelfId] = useState<string | null>(null)
  const [groupId, setGroupId] = useState<string | null>(null)
  const shelf = shelves.find((s) => s.id === shelfId)
  const group = shelf?.groups.find((g) => g.id === groupId)
  const countIn = (items: VItem[]) => items.filter((i) => picked.includes(i.id)).length
  const summary = useSummary(picked.length)
  const showCourse = () => navigate('/kurstar?kurs=1')
  // Плашканы басканда чыккан жаңы катар экранга батпаса (телефондо себеттин тилкеси жаап калса) — бет өзү бир аз жылат,
  // адам өзү ылдый сыдырбайт. Чуркама саптан басканда жылдырбайбыз: ал жерден катары менен бир нече блок тандашат.
  const follow = useRef(false)
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!follow.current) return
    follow.current = false
    const row = document.getElementById(groupId ? 'vit-items' : 'vit-groups')
    if (!row) return
    const b = bar.current?.getBoundingClientRect()
    const limit = b && b.height > 0 ? b.top : window.innerHeight
    const over = row.getBoundingClientRect().bottom + 20 - limit
    if (over > 0) window.scrollBy({ top: over, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [shelfId, groupId])
  // Чуркама саптан басканда: блок курска кошулат (же алынат), ылдыйда анын чөйрөсү менен бөлүмү өзү күйөт
  const pickFromLine = (item: VItem) => {
    const { shelf: sh, group: gr } = itemIndex[item.id]
    toggle(item.id)
    setShelfId(sh.id)
    setGroupId(gr.id)
  }
  const title = tr('Эмнени үйрөнгүң келет?', 'Чему хочешь научиться?')
  const hint = tr('Бас. Курс сага ылайыкташат.', 'Нажимай. Курс соберётся под тебя.')
  return (
    <main className="mx-auto min-h-[calc(100dvh-4.5rem)] max-w-6xl px-4 pt-6 pb-36 sm:px-6 md:pt-10 md:pb-20">
      <div className="hidden sm:block">
        <PageHead kicker={tr('Курстар', 'Курсы')} title={title}>
          <p>{hint}</p>
        </PageHead>
      </div>
      <div className="sm:hidden">
        <h1 className="font-serif text-[1.625rem] leading-tight font-bold tracking-tight text-balance">{title}</h1>
        <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">{hint}</p>
      </div>

      {/* Үч чуркама сап: үстүнкүсү менен астыңкысы оңго, ортоңкусу солго жылат */}
      <div className="mt-5 grid gap-2 sm:mt-8">
        {tickerRows.map((row, r) => (
          <Ticker key={r} items={row} toRight={r !== 1} seconds={[64, 72, 68][r]} picked={picked} onPick={pickFromLine} label={`${tr('Бардык блоктор', 'Все блоки')} ${r + 1}`} />
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-8 sm:mt-8 md:grid-cols-[minmax(0,1fr)_300px] lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
        <div>
          <div className="grid gap-4 sm:gap-5">
            <div role="group" aria-label={tr('Чөйрөлөр', 'Сферы')} className="flex flex-wrap gap-2">
              {shelves.map((s) => (
                <NavChip
                  key={s.id}
                  label={t(s.title)}
                  size={sizeTop}
                  active={s.id === shelfId}
                  count={countIn(s.groups.flatMap((g) => g.items))}
                  controls="vit-groups"
                  onClick={() => {
                    follow.current = true
                    setShelfId(s.id === shelfId ? null : s.id)
                    setGroupId(null)
                  }}
                />
              ))}
            </div>
            {shelf && (
              <NextRow key={shelf.id} id="vit-groups" label={t(shelf.title)}>
                {shelf.groups.map((g) => (
                  <NavChip
                    key={g.id}
                    label={t(g.title)}
                    size={sizeSub}
                    active={g.id === groupId}
                    count={countIn(g.items)}
                    controls="vit-items"
                    onClick={() => {
                      follow.current = true
                      setGroupId(g.id === groupId ? null : g.id)
                    }}
                  />
                ))}
              </NextRow>
            )}
            {group && (
              <NextRow key={group.id} id="vit-items" label={t(group.title)}>
                {group.items.map((i) => (
                  <PickChip key={i.id} label={t(i.title)} on={picked.includes(i.id)} onClick={() => toggle(i.id)} />
                ))}
              </NextRow>
            )}
          </div>
        </div>

        <aside className="hidden md:sticky md:top-24 md:block md:self-start" aria-label={tr('Сенин курсуң', 'Твой курс')}>
          <YourCourse picked={picked} toggle={toggle} clear={clear} onShow={showCourse} />
        </aside>
      </div>

      {/* Телефон: себет — ылдыйкы тилке (сайттын менюсунун үстүндө) */}
      <div ref={bar} className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-[44] flex items-center justify-between gap-3 border-t border-line bg-bg/95 px-4 py-2.5 backdrop-blur-md md:hidden">
        <p className="min-w-0 leading-tight">
          <span className="block text-[15px] font-semibold">{tr('Сенин курсуң', 'Твой курс')}</span>
          <span aria-live="polite" className="block truncate text-[13.5px] text-ink-muted">
            {summary}
          </span>
        </p>
        <button type="button" onClick={showCourse} className="inline-flex h-10 shrink-0 items-center rounded-md bg-accent px-[18px] font-semibold text-white">
          {tr('Көрүү', 'Показать')}
        </button>
      </div>
    </main>
  )
}

/** Чогулган курс: окуунун тартиби — негиз, андан кийин тандалган блоктор. */
function CourseView({ picked }: Store) {
  const tr = useTr()
  const t = useT()
  const groups = byShelf(picked)
  const rows = groups.flatMap(({ shelf, items }) => items.map((item) => ({ item, shelf })))
  const n = picked.length
  const summary = useSummary(n)
  const spheres = groups.map((g) => t(g.shelf.title)).join(', ')
  const facts = [
    [tr('Курамы', 'Состав'), summary],
    [tr('Формат', 'Формат'), tr('Видео сабактар + текст', 'Видеоуроки + текст')],
    [tr('Колдоо', 'Поддержка'), tr('Жабык Telegram-топ', 'Закрытая Telegram-группа')],
  ]
  const num = (i: number) => String(i).padStart(2, '0')
  return (
    <main className="mx-auto max-w-3xl px-4 pt-6 pb-20 sm:px-6 md:pt-10">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-[14px] text-ink-muted">
        <Link href="/kurstar" className="hover:text-ink">
          {tr('Курстар', 'Курсы')}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-ink" aria-current="page">
          {tr('Сенин курсуң', 'Твой курс')}
        </span>
      </nav>
      <h1 className="mt-6 font-serif text-[clamp(2.1rem,5vw,3.2rem)] leading-[1.08] font-bold tracking-tight text-balance">{tr('Сенин курсуң', 'Твой курс')}</h1>
      <p className="mt-4 max-w-2xl text-[17px] leading-relaxed text-ink-muted">
        {n === 0
          ? tr('Азырынча негиз гана. Тандоого кайтып, керектүү блокторду кош.', 'Пока только база. Вернись к выбору и добавь нужные блоки.')
          : tr(
              `Негизден баштайсың, анан өзүң тандаган ${n} блокко өтөсүң. Негиздеги мисалдар жана тапшырмалар сенин тармагыңдан болот: ${spheres}.`,
              `Начинаешь с базы, потом проходишь ${n} ${ruBlocks(n)} по своему выбору. Примеры и задания в базе будут из твоей сферы: ${spheres}.`,
            )}
      </p>
      <dl className="mt-6 grid gap-4 border-y border-line py-4 sm:grid-cols-3">
        {facts.map(([k, val]) => (
          <div key={k}>
            <dt className="text-[12px] font-semibold tracking-wide text-ink-muted uppercase">{k}</dt>
            <dd className="mt-0.5 text-[15px] font-medium">{val}</dd>
          </div>
        ))}
      </dl>

      <ol className="mt-6 grid">
        <li className="flex gap-4 border-b border-line py-4 text-[16px]">
          <span className="w-6 shrink-0 font-serif font-bold text-accent">{num(1)}</span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold">{t(baseBlock.title)}</span>
              <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-accent uppercase">{tr('Негиз', 'База')}</span>
              <span className="ml-auto text-[13px] whitespace-nowrap text-ink-muted">{t(baseBlock.note)}</span>
            </div>
            <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">{t(baseBlock.result)}</p>
          </div>
        </li>
        {rows.map(({ item, shelf }, i) => (
          <li key={item.id} className="flex gap-4 border-b border-line py-4 text-[16px]">
            <span className="w-6 shrink-0 font-serif font-bold text-accent">{num(i + 2)}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold">{t(item.title)}</span>
                <span className="ml-auto text-[13px] whitespace-nowrap text-ink-muted">{t(shelf.title)}</span>
              </div>
              <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">{t(item.result)}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-8">
        <Link href="/kurstar" className={btnSecondary}>
          {tr('Тандоону өзгөртүү', 'Изменить выбор')}
        </Link>
      </div>
    </main>
  )
}

export function Vitrina() {
  const tr = useTr()
  const course = !!useSearch().get('kurs')
  const store = usePicked()
  useTitle(course ? tr('Сенин курсуң', 'Твой курс') : tr('Курстар', 'Курсы'))
  return course ? <CourseView {...store} /> : <PickView {...store} />
}
