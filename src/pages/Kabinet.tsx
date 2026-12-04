import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, navigate, useSearch, useTitle } from '../router'
import { PageHead } from '../components/Layout'
import { BackButton } from '../components/BackButton'
import { FinikButton, FinikReturn } from '../components/FinikPay'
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
  priceFor,
  som,
  type Course,
  type CourseFull,
  type Enrollment,
  type LessonContent,
  type Payment,
} from '../lib/courses'
import { Lock, Soon } from './Kurstar'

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
                      {e ? tr('Ачык', 'Открыт') : p ? tr('Чек текшерилүүдө', 'Чек на проверке') : tr('Жазыла элексиз', 'Вы ещё не записаны')}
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

/* ── Сүрөттү кичирейтүү (чек үчүн) ─────────────────────── */
// 1280px жана 0.8 — чек окулат, бирок салмагы ~150–300 КБ (мобилдик интернетте тез)
async function toJpegBase64(file: File, max = 1280): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8).split(',')[1]
}

interface ChatMsg {
  id: number
  role: 'user' | 'assistant'
  content: string
  attachment_path: string | null
  image?: string | null
}

/* ── Төлөм: тариф, QR жана жардамчы ────────────────────── */
function PayPanel({ data, level, target, payments, online, onChanged }: { data: CourseFull; level: number; target: number; payments: Payment[]; online: boolean; onChanged: () => void }) {
  const tr = useTr()
  const { lang } = useLang()
  const { session } = useAuth()
  const tt = (ky: string, ru: string) => (lang === 'ru' ? ru : ky)
  const options = data.tariffs.filter((t) => t.level > level)
  const [sel, setSel] = useState(options.find((t) => t.level === target)?.level ?? options[0]?.level ?? 1)
  const tariff = data.tariffs.find((t) => t.level === sel)
  const amount = tariff ? priceFor(data.tariffs, tariff, level) : 0
  const pending = payments.find((p) => p.status === 'pending')
  // Акыркы төлөм четке кагылган болсо гана себебин көрсөтөбүз (алмаштырылган/жокко чыгарылганда — жок)
  const rejected = !pending && payments[0]?.status === 'rejected' ? payments[0] : undefined

  const [msgs, setMsgs] = useState<ChatMsg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null) // акыркы сүрөт — «ошентсе да жөнөт»
  const [qrOk, setQrOk] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  const loadMsgs = useCallback(async () => {
    if (!supabase || !session) return
    const { data: rows } = await supabase
      .from('chat_messages')
      .select('id,role,content,attachment_path')
      .eq('user_id', session.user.id)
      .eq('course_id', data.course.id)
      .order('created_at')
      .limit(100)
    const list = (rows as ChatMsg[] | null) ?? []
    // Чектердин сүрөттөрү — жабык сактагычтан убактылуу шилтеме (өз папкасы гана)
    const paths = list.map((m) => m.attachment_path).filter((x): x is string => !!x)
    if (paths.length) {
      const { data: signed } = await supabase.storage.from('receipts').createSignedUrls(paths, 3600)
      const map = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]))
      list.forEach((m) => (m.image = m.attachment_path ? (map.get(m.attachment_path) ?? null) : null))
    }
    setMsgs(list)
  }, [data.course.id, session])

  useEffect(() => {
    loadMsgs()
  }, [loadMsgs])
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }, [msgs, busy])

  const tempId = useRef(-1)
  const push = (m: Omit<ChatMsg, 'id' | 'attachment_path'>) => {
    const id = tempId.current--
    setMsgs((list) => [...list, { id, attachment_path: null, ...m }])
    return id
  }
  const patch = (id: number, content: string) => setMsgs((list) => list.map((m) => (m.id === id ? { ...m, content } : m)))

  const send = async (payload: { text?: string; image?: string; force?: boolean; action?: 'cancel' }) => {
    // Өз билдирүүсү (жана чектин сүрөтү) дароо чатта көрүнөт
    if (!payload.force && !payload.action) {
      push({ role: 'user', content: payload.text ?? '📎 Чек', image: payload.image ? `data:image/jpeg;base64,${payload.image}` : null })
    }
    setBusy(true)
    try {
      const res = await authedFetch('/api/course-chat', {
        method: 'POST',
        body: JSON.stringify({ course: data.course.id, level: sel, lang, ...payload }),
      })
      // Текст суроо — жооп сөз-сөзү менен агат
      if (res.ok && (res.headers.get('content-type') ?? '').startsWith('text/plain') && res.body) {
        const id = push({ role: 'assistant', content: '' })
        setBusy(false)
        const reader = res.body.getReader()
        const dec = new TextDecoder()
        let acc = ''
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          acc += dec.decode(value, { stream: true })
          patch(id, acc)
        }
        return
      }
      const j = (await res.json().catch(() => ({}))) as { reply?: string; needsConfirm?: boolean; error?: string; status?: string }
      if (!res.ok) {
        push({
          role: 'assistant',
          content:
            j.error === 'rate_limited'
              ? tr('Өтө көп билдирүү. Бир аздан кийин жазыңыз.', 'Слишком много сообщений. Напишите чуть позже.')
              : j.error === 'image_too_big' || j.error === 'not_jpeg'
                ? tr('Бул сүрөттү ача албадым. Чектин скриншотун жибериңиз.', 'Не удалось открыть картинку. Отправьте скриншот чека.')
                : j.error === 'not_pending'
                  ? tr('Чек мурунтан каралып калыптыр. Барак жаңыланат.', 'Чек уже проверен. Страница обновится.')
                  : tr('Жардамчы азыр жооп бере албай жатат. Кийинчерээк кайра жазыңыз.', 'Помощник сейчас не отвечает. Попробуйте позже.'),
        })
        if (j.error === 'not_pending') onChanged()
        return
      }
      if (j.reply) push({ role: 'assistant', content: j.reply })
      setConfirm(j.needsConfirm && payload.image ? payload.image : null)
      if (j.status === 'pending' || j.status === 'unpaid') onChanged()
    } finally {
      setBusy(false)
    }
  }

  const onFile = async (f: File | undefined) => {
    if (!f) return
    const caption = text.trim() || undefined
    setText('')
    const b64 = await toJpegBase64(f)
    await send({ image: b64, text: caption })
  }

  if (!tariff) return null
  return (
    <section className="mx-auto mt-8 flex max-w-2xl flex-col rounded-3xl border border-line bg-surface" aria-label={tr('Төлөм', 'Оплата')}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <div>
          <p className="font-semibold">{tr('Жардамчы', 'Помощник')}</p>
          <p className="text-[13px] text-ink-muted">{tr('Төлөм боюнча суроо бериңиз же чекти жибериңиз', 'Спросите про оплату или отправьте чек')}</p>
        </div>
        <span className="shrink-0 rounded-md bg-accent/12 px-3 py-1 font-serif text-[17px] font-bold text-accent">{som(amount)}</span>
      </div>
      {options.length > 1 && (
        <div className="flex flex-wrap gap-2 border-b border-line px-5 py-3" role="radiogroup" aria-label={tr('Тариф', 'Тариф')}>
          {options.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={sel === t.level}
              onClick={() => setSel(t.level)}
              className={`min-h-10 rounded-md px-4 text-[14px] font-semibold ${sel === t.level ? 'bg-accent text-white' : 'border border-line bg-bg-soft'}`}
            >
              {tt(t.title_ky, t.title_ru)}
            </button>
          ))}
        </div>
      )}
      {online && !pending && <FinikButton courseId={data.course.id} level={sel} amount={som(amount)} />}
      <div className="max-h-[70dvh] min-h-[360px] flex-1 space-y-3 overflow-y-auto p-5" aria-live="polite">
        {(
          <AssistantCard>
            <p>
              {tr(
                `Салам! «${data.course.title_ky}» курсуна жазылуу үчүн:`,
                `Привет! Чтобы записаться на курс «${data.course.title_ru}»:`,
              )}
            </p>
            <ol className="mt-2 grid gap-1">
              <li>1. {tr('Банк тиркемесинде QR\'ды сканерлеңиз', 'Отсканируйте QR в банковском приложении')}</li>
              <li>
                2. {tr('Так', 'Переведите ровно')} <b className="text-accent">{som(amount)}</b> {tr('которуңуз', '')}
              </li>
              <li>3. {tr('Чектин скриншотун ушул жерге жибериңиз (📎)', 'Отправьте сюда скриншот чека (📎)')}</li>
            </ol>
            {qrOk ? (
              <img
                src="/pay/qr.webp"
                alt={tr('Төлөм үчүн QR', 'QR для оплаты')}
                onError={() => setQrOk(false)}
                className="mt-3 aspect-square w-full max-w-[240px] rounded-xl bg-white object-contain p-2.5"
              />
            ) : (
              <div className="mt-3 grid aspect-square w-full max-w-[240px] place-items-center rounded-xl border border-dashed border-line text-center text-[14px] text-ink-muted">
                {tr('QR жакында кошулат', 'QR скоро появится')}
              </div>
            )}
            <p className="mt-3 text-ink-muted">{tr('Суроо болсо — жазыңыз.', 'Если есть вопросы — пишите.')}</p>
          </AssistantCard>
        )}
        {rejected && !pending && (
          <Bubble role="assistant">
            ⚠️ {tr('Мурунку чек кабыл алынган жок', 'Прошлый чек не принят')}
            {rejected.reject_reason ? `: ${rejected.reject_reason}` : '.'}
          </Bubble>
        )}
          {msgs.map((m) => (
            <div key={m.id} className="grid gap-1.5">
              {m.image && (
                <div className={`flex ${m.role === 'user' ? 'justify-end' : ''}`}>
                  <a href={m.image} target="_blank" rel="noopener">
                    <img src={m.image} alt="Чек" loading="lazy" className="max-h-64 w-auto max-w-[220px] rounded-2xl border border-line object-cover" />
                  </a>
                </div>
              )}
              <Bubble role={m.role}>{m.content}</Bubble>
            </div>
          ))}
          {busy && <Bubble role="assistant">…</Bubble>}
          <div ref={endRef} />
        </div>
        {pending ? (
          <PendingPanel
            amount={amount}
            createdAt={pending.created_at}
            image={[...msgs].reverse().find((m) => m.role === 'user' && m.image)?.image ?? null}
            busy={busy}
            onReplace={() => (setConfirm(null), send({ action: 'cancel' }))}
          />
        ) : (
          <>
        {confirm && !busy && (
          <div className="flex flex-wrap gap-2 px-5 pb-3">
            <button type="button" onClick={() => send({ image: confirm, force: true })} className="min-h-10 rounded-md bg-accent px-4 text-[14px] font-semibold text-white">
              {tr('Ошентсе да жөнөт', 'Всё равно отправить')}
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="min-h-10 rounded-md border border-line px-4 text-[14px] font-semibold">
              {tr('Башка скриншот', 'Другой скриншот')}
            </button>
          </div>
        )}
        <form
          className="flex items-end gap-2 border-t border-line p-3"
          onSubmit={(e) => {
            e.preventDefault()
            const v = text.trim()
            if (!v || busy) return
            setText('')
            send({ text: v })
          }}
        >
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
          <button
            type="button"
            disabled={busy || !!pending}
            onClick={() => fileRef.current?.click()}
            aria-label={tr('Чек тиркөө', 'Прикрепить чек')}
            className="grid size-11 shrink-0 place-items-center rounded-md border border-line bg-bg-soft text-lg disabled:opacity-40"
          >
            📎
          </button>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 600))}
            rows={1}
            placeholder={tr('Билдирүү…', 'Сообщение…')}
            className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-line bg-bg px-4 py-2.5 text-[15px] outline-none focus:border-accent"
          />
          <button type="submit" disabled={busy || !text.trim()} className="min-h-11 shrink-0 rounded-md bg-accent px-5 font-semibold text-white disabled:opacity-40">
            {tr('Жөнөт', 'Отпр.')}
          </button>
        </form>
          </>
        )}
    </section>
  )
}

/** Чек текшерилип жатканда чат жабык: абалы, чектин сүрөтү жана «Чекти алмаштыруу». */
function PendingPanel({ amount, createdAt, image, busy, onReplace }: { amount: number; createdAt: string; image: string | null; busy: boolean; onReplace: () => void }) {
  const tr = useTr()
  const [sure, setSure] = useState(false)
  return (
    <div className="border-t border-line bg-bg-soft/60 p-4">
      <div className="flex gap-4">
        {image ? (
          <a href={image} target="_blank" rel="noopener" className="shrink-0">
            <img src={image} alt="Чек" className="h-28 w-20 rounded-xl border border-line object-cover" />
          </a>
        ) : (
          <span className="grid h-28 w-20 shrink-0 place-items-center rounded-xl border border-dashed border-line text-2xl">🧾</span>
        )}
        <div className="min-w-0">
          <p className="font-semibold">⏳ {tr('Төлөм чегиңиз текшерилүүдө', 'Ваш платёжный чек на проверке')}</p>
          <p className="mt-1 text-[14px] text-ink-muted">
            {som(amount)} · {new Date(createdAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
          </p>
          <p className="mt-1.5 text-[13.5px] text-ink-muted">
            {tr('Автор банктан текшерип, курсту ачат. Бул бетти жаап койсоңуз болот — ачылганда ушул жерде көрүнөт.', 'Автор сверит оплату в банке и откроет курс. Страницу можно закрыть — когда откроется, это будет видно здесь.')}
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!sure ? (
          <button type="button" disabled={busy} onClick={() => setSure(true)} className="min-h-10 rounded-md border border-line bg-surface px-4 text-[14px] font-semibold disabled:opacity-40">
            {tr('Чекти алмаштыруу', 'Заменить чек')}
          </button>
        ) : (
          <>
            <span className="text-[13.5px]">{tr('Бул чек жокко чыгат, жаңысын жибересиз. Макулсузбу?', 'Этот чек отменится, вы отправите новый. Продолжить?')}</span>
            <button type="button" disabled={busy} onClick={() => (setSure(false), onReplace())} className="min-h-10 rounded-md bg-accent px-4 text-[14px] font-semibold text-white disabled:opacity-40">
              {tr('Ооба, алмаштыруу', 'Да, заменить')}
            </button>
            <button type="button" onClick={() => setSure(false)} className="min-h-10 rounded-md border border-line px-4 text-[14px]">
              {tr('Жок', 'Нет')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

/** Жардамчынын «бай» билдирүүсү: тизме, QR ж.б. */
function AssistantCard({ children }: { children: ReactNode }) {
  return <div className="max-w-[88%] rounded-2xl bg-bg-soft px-4 py-3 text-[15px] leading-relaxed">{children}</div>
}

function Bubble({ role, children }: { role: 'user' | 'assistant'; children: ReactNode }) {
  return (
    <div className={`flex ${role === 'user' ? 'justify-end' : ''}`}>
      <p
        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap ${
          role === 'user' ? 'bg-accent text-white' : 'bg-bg-soft'
        }`}
      >
        {children}
      </p>
    </div>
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
  const target = Number(search.get('tariff') ?? 0)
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

  const canUpgrade = data.tariffs.some((t) => t.level > level)
  const showPay = level === 0 || (target > level && canUpgrade)

  return (
    <main className="mx-auto max-w-5xl px-4 pt-6 pb-20 sm:px-6 md:pt-10">
      <BackButton fallback="/kabinet" />
      <PageHead kicker={level > 0 ? tr('Менин курсум', 'Мой курс') : tr('Жазылуу', 'Запись на курс')} title={tt(data.course.title_ky, data.course.title_ru)} />
      {!session ? (
        <NeedLogin />
      ) : (
        <>
          {finikOrder && <FinikReturn order={finikOrder} onPaid={refresh} />}
          {showPay && <PayPanel data={data} level={level} target={target} payments={payments} online={!finikOrder} onChanged={refresh} />}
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
                    <Link href={`/kabinet/${id}?tariff=${m.required_level}`} className="mt-3 inline-flex text-[14px] font-semibold text-accent hover:underline">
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
