import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTitle } from '../router'
import { authedFetch, useAuth } from '../lib/auth'
import { som } from '../lib/courses'

import { ADMIN_PATH } from '../lib/paths'

/* ── API ─────────────────────────────────────────────── */
async function apiGet<T>(qs: string): Promise<T> {
  const r = await authedFetch(`/api/admin?${qs}`)
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as T
}
async function apiPost(body: Record<string, unknown>): Promise<{ ok?: boolean; error?: string; id?: string }> {
  const r = await authedFetch('/api/admin', { method: 'POST', body: JSON.stringify(body) })
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; id?: string }
  if (!r.ok) {
    const msg: Record<string, string> = {
      in_use: 'Колдонулуп жатат — өчүрүүгө болбойт (төлөмү бар). Анын ордуна жашыр.',
      no_user: 'Мындай почта менен колдонуучу жок. Адам адегенде сайтка Google менен бир жолу кириши керек.',
      already_reviewed_or_missing: 'Бул чек мурунтан каралган.',
      bad_id: 'ID: латын тамгалары, сандар жана «-» гана (мисалы: claude-code).',
    }
    notify(msg[j.error ?? ''] ?? `Ката: ${j.error ?? r.status}`)
  }
  return j
}

/* ── Түрлөр ──────────────────────────────────────────── */
interface Profile {
  id: string
  email: string | null
  full_name: string | null
  avatar_url: string | null
}
interface Stats {
  pending: number
  students: number
  revenueMonth: number
  newUsersWeek: number
}
interface PaymentRow {
  id: string
  user_id: string
  course_id: string
  amount_expected: number
  receipt_url: string | null
  txn_id: string | null
  extracted: Record<string, unknown> | null
  ai_flags: string[]
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  reject_reason: string | null
  created_at: string
  profile: Profile | null
  tariff: { title_ky: string; level: number; price_som: number } | null
}

const FLAG: Record<string, string> = {
  unreadable: 'Начар окулат же чек эмес',
  amount_mismatch: 'Сумма дал келбейт',
  no_amount: 'Сумма табылган жок',
  duplicate_image: 'Бул сүрөт мурун жиберилген',
  duplicate_txn: 'Транзакция номери мурун болгон',
  user_insisted: '«Ошентсе да жөнөт» басылган',
  recipient_mismatch: 'Алуучу дал келбейт',
  old_date: 'Күнү эски же келечекте',
  amount_more: 'Сумма күтүлгөндөн көп',
  currency: 'Валютасы сом эмес окшойт',
  ai_failed: 'ЖИ чекти окуй алган жок — колго текшер',
}
const v = (x: unknown) => (x == null || x === '' ? '—' : typeof x === 'string' || typeof x === 'number' ? String(x) : '—')
const when = (s: string) => new Date(s).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/* ── Жалпы UI ────────────────────────────────────────── */
const input = 'min-h-10 w-full rounded-xl border border-line bg-bg px-3 text-[14px] outline-none focus:border-accent'
const btn = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-[14px] font-semibold transition disabled:opacity-40'
const btnMain = `${btn} bg-accent text-white hover:brightness-110`
const btnGhost = `${btn} border border-line bg-bg-soft hover:border-accent/50`

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-surface ${className}`}>{children}</div>
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="text-[12px] font-semibold tracking-wide text-ink-muted uppercase">{label}</span>
      {children}
    </label>
  )
}
function Avatar({ p, size = 36 }: { p: Profile | null; size?: number }) {
  return p?.avatar_url ? (
    <img src={p.avatar_url} alt="" referrerPolicy="no-referrer" className="shrink-0 rounded-md" style={{ width: size, height: size }} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-md bg-bg-soft text-[13px] font-bold text-ink-muted" style={{ width: size, height: size }}>
      {(p?.full_name ?? p?.email ?? '?').slice(0, 1).toUpperCase()}
    </span>
  )
}

/* ── Статистика ──────────────────────────────────────── */
function StatsBar({ stats }: { stats: Stats | null }) {
  const items = [
    { label: 'Текшерүүдө', value: stats?.pending ?? '…', accent: (stats?.pending ?? 0) > 0 },
    { label: 'Окуучулар', value: stats?.students ?? '…' },
    { label: 'Ай ичинде', value: stats ? som(stats.revenueMonth) : '…' },
    { label: 'Жаңы (7 күн)', value: stats?.newUsersWeek ?? '…' },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((s) => (
        <Card key={s.label} className={`p-4 ${s.accent ? 'border-accent/60' : ''}`}>
          <p className="text-[12px] font-semibold tracking-wide text-ink-muted uppercase">{s.label}</p>
          <p className={`mt-1 font-serif text-[26px] leading-tight font-bold ${s.accent ? 'text-accent' : ''}`}>{s.value}</p>
        </Card>
      ))}
    </div>
  )
}

/* ── Төлөмдөр ────────────────────────────────────────── */
function Payments({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<PaymentRow[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => {
    setRows(null)
    apiGet<{ payments: PaymentRow[]; hasMore: boolean }>(`view=payments&status=${status}&page=${page}`)
      .then((j) => (setRows(j.payments), setHasMore(j.hasMore)))
      .catch(() => setRows([]))
  }, [status, page])
  useEffect(load, [load])
  useEffect(() => setPage(0), [status])

  const decide = async (p: PaymentRow, decision: 'approve' | 'reject') => {
    let reason: string | undefined
    if (decision === 'reject') {
      const r = await askText('Четке кагуунун себеби', 'Окуучуга чатта көрүнөт.', 'Төлөм банкта табылган жок')
      if (r === null) return
      reason = r
    } else if (!(await ask('Курсту ачуу', `${som(p.amount_expected)} банкка келгенин текшердиңизби?`, 'Ооба, ачуу'))) return

    setBusy(true)
    await apiPost({ action: 'payment', paymentId: p.id, decision, reason })
    setBusy(false)
    load()
    onChanged()
  }

  const [head, ...rest] = rows ?? []
  return (
    <div className="grid gap-4">
      <FinikIssues />
      <div className="flex flex-wrap gap-2">
        {(['pending', 'approved', 'rejected', 'all'] as const).map((s) => (
          <button key={s} type="button" onClick={() => setStatus(s)} className={status === s ? btnMain : btnGhost}>
            {{ pending: 'Кезек', approved: 'Бекитилген', rejected: 'Четке кагылган', all: 'Баары' }[s]}
          </button>
        ))}
      </div>
      {rows === null ? (
        <p className="text-ink-muted">Жүктөлүүдө…</p>
      ) : rows.length === 0 ? (
        <Card className="p-10 text-center text-ink-muted">{status === 'pending' ? '🎉 Кезек бош — текшере турган чек жок' : 'Бош'}</Card>
      ) : status === 'pending' ? (
        <>
          <PaymentFocus p={head} busy={busy} onDecide={decide} />
          {rest.length > 0 && (
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ink-muted">Кезекте дагы {rest.length}</p>
              <div className="grid gap-2">
                {rest.map((p) => (
                  <PaymentLine key={p.id} p={p} />
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="grid gap-2">
          {rows.map((p) => (
            <PaymentLine key={p.id} p={p} />
          ))}
        </div>
      )}
      <Pager page={page} hasMore={hasMore} onPage={setPage} />
    </div>
  )
}

/* ── Finik: автор өзү карашы керек болгон төлөмдөр ───── */
interface FinikEvent {
  env: 'beta' | 'prod'
  event_id: string
  order_id: string
  transaction_id: string
  amount: number
  expected: number | null
  result: string
  created_at: string
  profile: Profile | null
}
const FINIK_RESULT: Record<string, string> = {
  unknown_order: 'Белгисиз заказ',
  amount_mismatch: 'Сумма дал келбейт, курс ачылган жок',
  account_missing: 'Эсептин номери келген жок, курс ачылган жок',
  double_paid: 'Бир заказ эки жолу төлөндү',
  already_open: 'Курс мурунтан ачык болчу',
}
function FinikIssues() {
  const [events, setEvents] = useState<FinikEvent[]>([])
  useEffect(() => {
    apiGet<{ events: FinikEvent[] }>('view=finik')
      .then((j) => setEvents(j.events))
      .catch(() => setEvents([]))
  }, [])
  if (!events.length) return null
  return (
    <Card className="border-accent/50 p-4">
      <p className="font-semibold">⚠️ Finik: текшерүү керек</p>
      <p className="mt-1 text-[13px] text-ink-muted">Finik кабинетинен транзакцияны таап текшериңиз. Бул тизме акыркы 20 окуяны сактайт.</p>
      <ul className="mt-3 grid gap-2">
        {events.map((e) => (
          <li key={`${e.env}${e.event_id}`} className="border-t border-line pt-2 text-[14px]">
            <p className="font-semibold">
              {e.env === 'beta' ? '🧪 ' : ''}
              {FINIK_RESULT[e.result] ?? e.result}
            </p>
            <p className="text-[13px] break-all text-ink-muted">
              {e.profile?.full_name ?? e.profile?.email ?? '—'} · {som(Number(e.amount))}
              {e.expected !== null && Number(e.amount) !== e.expected ? ` (күтүлгөнү ${som(e.expected)})` : ''} · {when(e.created_at)} · {e.transaction_id}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Барактар: ← 1 2 3 → (серверден 20дан келет) */
function Pager({ page, hasMore, onPage }: { page: number; hasMore: boolean; onPage: (p: number) => void }) {
  if (page === 0 && !hasMore) return null
  return (
    <div className="flex items-center justify-center gap-2 pt-2">
      <button type="button" disabled={page === 0} onClick={() => onPage(page - 1)} className={`${btnGhost} px-3`} aria-label="Мурунку барак">
        ←
      </button>
      <span className="min-w-16 text-center text-[14px] font-semibold">{page + 1}-барак</span>
      <button type="button" disabled={!hasMore} onClick={() => onPage(page + 1)} className={`${btnGhost} px-3`} aria-label="Кийинки барак">
        →
      </button>
    </div>
  )
}

/* ── Өз диалог терезелери (браузердин confirm/prompt ордуна) ── */
interface DialogReq {
  title: string
  text?: string
  input?: string
  ok?: string
  danger?: boolean
  alertOnly?: boolean
  resolve: (v: string | boolean | null) => void
}
let openDialog: ((r: DialogReq) => void) | null = null
const dialog = (o: Omit<DialogReq, 'resolve'>) =>
  new Promise<string | boolean | null>((resolve) => (openDialog ? openDialog({ ...o, resolve }) : resolve(null)))
const ask = (title: string, text?: string, ok = 'Ооба', danger = false) => dialog({ title, text, ok, danger }).then((v) => v === true)
const askText = (title: string, text: string, input: string) => dialog({ title, text, input, ok: 'Сактоо' }).then((v) => (typeof v === 'string' ? v : null))
const notify = (title: string) => void dialog({ title, alertOnly: true })

function DialogHost() {
  const [req, setReq] = useState<DialogReq | null>(null)
  const [val, setVal] = useState('')
  useEffect(() => {
    openDialog = (r) => (setVal(r.input ?? ''), setReq(r))
    return () => {
      openDialog = null
    }
  }, [])
  useEffect(() => {
    if (!req) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(null)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })
  if (!req) return null
  const close = (v: string | boolean | null) => {
    req.resolve(v)
    setReq(null)
  }
  const submit = () => close(req.input !== undefined ? val.trim() : true)
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/55 p-4 backdrop-blur-sm" onClick={() => close(null)}>
      <div role="dialog" aria-modal="true" aria-label={req.title} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl border border-line bg-surface p-5">
        <p className="font-serif text-[20px] font-bold">{req.title}</p>
        {req.text && <p className="mt-1.5 text-[14px] text-ink-muted">{req.text}</p>}
        {req.input !== undefined && (
          <input
            autoFocus
            className={`${input} mt-4`}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
        )}
        <div className="mt-5 flex justify-end gap-2">
          {!req.alertOnly && (
            <button type="button" onClick={() => close(null)} className={btnGhost}>
              Жокко чыгаруу
            </button>
          )}
          <button
            type="button"
            autoFocus={req.input === undefined}
            onClick={submit}
            className={req.danger ? `${btn} bg-red-600 text-white hover:brightness-110` : btnMain}
          >
            {req.alertOnly ? 'Түшүндүм' : (req.ok ?? 'Ооба')}
          </button>
        </div>
      </div>
    </div>
  )
}

function PaymentFocus({ p, busy, onDecide }: { p: PaymentRow; busy: boolean; onDecide: (p: PaymentRow, d: 'approve' | 'reject') => void }) {
  const ex = p.extracted ?? {}
  return (
    <Card className="grid overflow-hidden md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="grid place-items-center bg-black/30 p-3">
        {p.receipt_url ? (
          <a href={p.receipt_url} target="_blank" rel="noopener" title="Толук көрүү">
            <img src={p.receipt_url} alt="Чек" className="max-h-[62vh] w-auto rounded-lg object-contain" />
          </a>
        ) : (
          <p className="py-20 text-ink-muted">Чек жок</p>
        )}
      </div>
      <div className="flex flex-col p-5">
        <div className="flex items-center gap-3">
          <Avatar p={p.profile} size={44} />
          <div className="min-w-0">
            <p className="truncate font-semibold">{p.profile?.full_name ?? '—'}</p>
            <p className="truncate text-[13px] text-ink-muted">{p.profile?.email}</p>
          </div>
          <span className="ml-auto text-[12px] text-ink-muted">{when(p.created_at)}</span>
        </div>
        <div className="mt-5 rounded-xl bg-bg-soft p-4">
          <p className="text-[12px] font-semibold tracking-wide text-ink-muted uppercase">Күтүлгөн сумма</p>
          <p className="font-serif text-[32px] leading-tight font-bold text-accent">{som(p.amount_expected)}</p>
          <p className="text-[13px] text-ink-muted">
            {p.course_id} · {p.tariff?.title_ky}
          </p>
        </div>
        <p className="mt-5 text-[12px] font-semibold tracking-wide text-accent uppercase">ЖИ окуду — банктан текшер</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[14px]">
          <dt className="text-ink-muted">Сумма</dt>
          <dd className="font-semibold">
            {v(ex.amount)} {ex.currency ? v(ex.currency) : ''}
          </dd>
          <dt className="text-ink-muted">Алуучу</dt>
          <dd>{v(ex.recipient)}</dd>
          <dt className="text-ink-muted">Жөнөтүүчү</dt>
          <dd>{v(ex.sender)}</dd>
          <dt className="text-ink-muted">Күнү</dt>
          <dd>{v(ex.date)}</dd>
          <dt className="text-ink-muted">Банк</dt>
          <dd>{v(ex.bank)}</dd>
          <dt className="text-ink-muted">Транзакция</dt>
          <dd className="break-all">{v(ex.txn_id)}</dd>
        </dl>
        {p.ai_flags.length > 0 && (
          <ul className="mt-4 grid gap-1.5">
            {p.ai_flags.map((f) => (
              <li key={f} className="rounded-lg bg-accent/10 px-3 py-1.5 text-[13px] font-semibold text-accent">
                ⚠ {FLAG[f] ?? v(f)}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-auto grid grid-cols-[1fr_auto] gap-2 pt-6">
          <button type="button" disabled={busy} onClick={() => onDecide(p, 'approve')} className={`${btnMain} min-h-13 text-[16px]`}>
            ✓ Төлөдү — курсту ачуу
          </button>
          <button type="button" disabled={busy} onClick={() => onDecide(p, 'reject')} className={`${btnGhost} min-h-13`}>
            Четке кагуу
          </button>
        </div>
      </div>
    </Card>
  )
}

function PaymentLine({ p }: { p: PaymentRow }) {
  return (
    <Card className="flex items-center gap-3 p-3">
      {p.receipt_url ? (
        <a href={p.receipt_url} target="_blank" rel="noopener">
          <img src={p.receipt_url} alt="Чек" className="size-12 rounded-lg object-cover" />
        </a>
      ) : (
        <span className="grid size-12 place-items-center rounded-lg bg-bg-soft text-[12px] font-semibold text-ink-muted">{p.txn_id?.startsWith('finik:') ? 'Finik' : ''}</span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold">{p.profile?.full_name ?? p.profile?.email ?? '—'}</p>
        <p className="truncate text-[12.5px] text-ink-muted">
          {som(p.amount_expected)} · {p.tariff?.title_ky} · {when(p.created_at)}
        </p>
      </div>
      <span
        className={`shrink-0 rounded-md px-2.5 py-0.5 text-[12px] font-semibold ${
          p.status === 'approved' ? 'bg-emerald-500/15 text-emerald-500' : p.status === 'rejected' ? 'bg-bg-soft text-ink-muted' : 'bg-accent/15 text-accent'
        }`}
        title={p.reject_reason ?? undefined}
      >
        {{ pending: 'кезекте', approved: 'бекитилди', rejected: 'четке кагылды', cancelled: 'алмаштырылды' }[p.status]}
      </span>
    </Card>
  )
}

/* ── Окуучулар ───────────────────────────────────────── */
interface StudentRow {
  user_id: string
  course_id: string
  level: number
  granted_at: string
  payment_id: string | null
  profile: Profile | null
  tg: { id: number; username: string | null } | null
}
function Students({ courses, onChanged }: { courses: { id: string; title_ky: string }[]; onChanged: () => void }) {
  const [rows, setRows] = useState<StudentRow[] | null>(null)
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [email, setEmail] = useState('')
  const [course, setCourse] = useState(courses[0]?.id ?? '')
  const [level, setLevel] = useState(1)
  const load = useCallback(() => {
    setRows(null)
    apiGet<{ students: StudentRow[]; hasMore: boolean }>(`view=students&page=${page}&q=${encodeURIComponent(query)}`)
      .then((j) => (setRows(j.students), setHasMore(j.hasMore)))
      .catch(() => setRows([]))
  }, [page, query])
  useEffect(load, [load])
  // Издөө — терип бүткөндөн 400 мс кийин серверде
  useEffect(() => {
    const id = window.setTimeout(() => (setQuery(q.trim()), setPage(0)), 400)
    return () => window.clearTimeout(id)
  }, [q])
  useEffect(() => {
    if (!course && courses[0]) setCourse(courses[0].id)
  }, [courses, course])

  const grant = async () => {
    if (!email.trim() || !course) return
    const j = await apiPost({ action: 'grant', email, courseId: course, level })
    if (j.ok) {
      setEmail('')
      load()
      onChanged()
    }
  }
  const revoke = async (r: StudentRow) => {
    if (!(await ask('Жеткиликтүүлүктү жабуу', `${r.profile?.email} — «${r.course_id}» курсу жабылат.`, 'Жабуу', true))) return
    const j = await apiPost({ action: 'revoke', userId: r.user_id, courseId: r.course_id })
    if (j.ok) {
      load()
      onChanged()
    }
  }
  const unlinkTg = async (r: StudentRow) => {
    if (!(await ask("Telegram'ды ажыратуу", `${r.profile?.email} — Telegram байланышы өчөт жана курстун тобунан чыгат. Кийин башка Telegram байлай алат.`, 'Ажыратуу', true))) return
    const j = await apiPost({ action: 'telegram.unlink', userId: r.user_id })
    if (j.ok) load()
  }
  const shown = rows ?? []

  return (
    <div className="grid gap-4">
      <Card className="p-4">
        <p className="font-semibold">Колго ачуу</p>
        <p className="mt-0.5 text-[13px] text-ink-muted">Досуңа же ката болсо. Адам сайтка Google менен бир жолу кирген болушу керек.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
          <input className={input} type="email" placeholder="почта@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className={input} value={course} onChange={(e) => setCourse(e.target.value)}>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title_ky}
              </option>
            ))}
          </select>
          <select className={input} value={level} onChange={(e) => setLevel(Number(e.target.value))}>
            {[1, 2, 3].map((l) => (
              <option key={l} value={l}>
                Деңгээл {l}
              </option>
            ))}
          </select>
          <button type="button" onClick={grant} className={btnMain}>
            Ачуу
          </button>
        </div>
      </Card>
      <input className={input} placeholder="Издөө: аты же почта" value={q} onChange={(e) => setQ(e.target.value)} />
      {rows === null ? (
        <p className="text-ink-muted">Жүктөлүүдө…</p>
      ) : shown.length === 0 ? (
        <Card className="p-8 text-center text-ink-muted">Азырынча окуучу жок</Card>
      ) : (
        <div className="grid gap-2">
          {shown.map((r) => (
            <Card key={`${r.user_id}-${r.course_id}`} className="flex items-center gap-3 p-3">
              <Avatar p={r.profile} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{r.profile?.full_name ?? '—'}</p>
                <p className="truncate text-[12.5px] text-ink-muted">
                  {r.profile?.email} · {r.course_id} · деңгээл {r.level} · {when(r.granted_at)} {r.payment_id ? '' : '· колго'}
                </p>
              </div>
              {r.tg && (
                <button
                  type="button"
                  onClick={() => unlinkTg(r)}
                  title="Telegram байланышын өчүрүү (башка Telegram байлай алат)"
                  className={`${btnGhost} min-h-9 px-3 text-[13px]`}
                >
                  TG{r.tg.username ? ` @${r.tg.username}` : ''} ✕
                </button>
              )}
              <button type="button" onClick={() => revoke(r)} className={`${btnGhost} min-h-9 px-3 text-[13px]`}>
                Жабуу
              </button>
            </Card>
          ))}
        </div>
      )}
      <Pager page={page} hasMore={hasMore} onPage={setPage} />
    </div>
  )
}

/* ── Чаттар ──────────────────────────────────────────── */
interface Thread {
  user_id: string
  course_id: string
  last: string
  at: string
  count: number
  profile: Profile | null
}
function Chats() {
  const [threads, setThreads] = useState<Thread[] | null>(null)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [open, setOpen] = useState<Thread | null>(null)
  const [msgs, setMsgs] = useState<{ id: number; role: string; content: string; created_at: string; image?: string | null }[]>([])
  useEffect(() => {
    setThreads(null)
    apiGet<{ threads: Thread[]; hasMore: boolean }>(`view=chats&page=${page}`)
      .then((j) => (setThreads(j.threads), setHasMore(j.hasMore)))
      .catch(() => setThreads([]))
  }, [page])
  useEffect(() => {
    if (!open) return
    setMsgs([])
    apiGet<{ messages: typeof msgs }>(`view=chat&user=${open.user_id}&course=${encodeURIComponent(open.course_id)}`).then((j) => setMsgs(j.messages))
  }, [open])

  if (threads === null) return <p className="text-ink-muted">Жүктөлүүдө…</p>
  if (threads.length === 0 && page === 0) return <Card className="p-8 text-center text-ink-muted">Азырынча чат жок</Card>
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div className={`grid content-start gap-2 ${open ? 'hidden lg:grid' : ''}`}>
        {threads.map((t) => (
          <button
            key={`${t.user_id}|${t.course_id}`}
            type="button"
            onClick={() => setOpen(t)}
            className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${open === t ? 'border-accent/60 bg-surface' : 'border-line bg-surface hover:border-accent/40'}`}
          >
            <Avatar p={t.profile} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold">{t.profile?.full_name ?? t.profile?.email ?? '—'}</p>
              <p className="truncate text-[12.5px] text-ink-muted">{t.last}</p>
            </div>
            <span className="shrink-0 text-[11.5px] text-ink-muted">{when(t.at)}</span>
          </button>
        ))}
        <Pager page={page} hasMore={hasMore} onPage={(n) => (setOpen(null), setPage(n))} />
      </div>
      {open && (
        <Card className="flex max-h-[75vh] flex-col">
          <div className="flex items-center gap-3 border-b border-line p-3">
            <button type="button" onClick={() => setOpen(null)} className={`${btnGhost} min-h-9 px-3 lg:hidden`}>
              ←
            </button>
            <Avatar p={open.profile} size={32} />
            <p className="truncate font-semibold">{open.profile?.full_name ?? open.profile?.email}</p>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-4">
            {msgs.map((m) => (
              <div key={m.id} className={`flex flex-col gap-1 ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                {m.image && (
                  <a href={m.image} target="_blank" rel="noopener">
                    <img src={m.image} alt="Чек" loading="lazy" className="max-h-56 w-auto max-w-[200px] rounded-xl border border-line object-cover" />
                  </a>
                )}
                <p className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[14px] whitespace-pre-wrap ${m.role === 'user' ? 'bg-accent text-white' : 'bg-bg-soft'}`}>{m.content}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

/* ── Курстар (редактор) ──────────────────────────────── */
interface CourseRow {
  id: string
  title_ky: string
  title_ru: string
  description_ky: string
  description_ru: string
  highlights_ky: string[]
  highlights_ru: string[]
  cover_url: string | null
  published: boolean
  sort: number
  tg_chat_id: number | null
}
interface TariffRow {
  id?: string
  course_id: string
  level: number
  title_ky: string
  title_ru: string
  price_som: number
  old_price_som: number | null
  features_ky: string[]
  features_ru: string[]
  active: boolean
}
interface LessonRow {
  id?: string
  module_id: string
  title_ky: string
  title_ru: string
  duration_min: number | null
  duration_sec: number | null
  kind: 'video' | 'homework' | 'qa'
  section: string | null
  is_free_preview: boolean
  published: boolean
  content: {
    body_ky: string
    body_ru: string
    video_id: string | null
    video_provider: 'bunny' | 'youtube'
    files: { name: string; url: string }[]
    chapters?: { t: number; ky: string; ru: string }[]
  } | null
}
interface ModuleRow {
  id?: string
  course_id: string
  title_ky: string
  title_ru: string
  required_level: number
  lessons: LessonRow[]
}
interface CourseFullRow {
  course: CourseRow
  tariffs: TariffRow[]
  modules: ModuleRow[]
}

const lines = (a: string[]) => a.join('\n')
const unlines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)
const secToStr = (sec: number) => {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const ss = String(Math.floor(sec % 60)).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`
}
/** «4:12» / «1:04:12» → секунд; туура эмес болсо null. */
const strToSec = (s: string): number | null => {
  const m = /^\s*(?:(\d+):)?(\d{1,2}):(\d{2})\s*$/.exec(s)
  if (!m) return null
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])
}
/** «02:15 — Аталышы | Название» */
const parseChapter = (line: string) => {
  const m = /^(\d{1,2}:\d{2}(?::\d{2})?)\s*[—–-]?\s*(.+)$/.exec(line)
  if (!m) return null
  const t = strToSec(m[1])
  if (t === null) return null
  const [ky, ru] = m[2].split('|').map((x) => x.trim())
  return { t, ky, ru: ru ?? '' }
}

function Courses({ courses, reloadCourses }: { courses: { id: string; title_ky: string; published: boolean }[]; reloadCourses: () => void }) {
  const [id, setId] = useState<string | null>(courses[0]?.id ?? null)
  const [data, setData] = useState<CourseFullRow | null>(null)
  const [lesson, setLesson] = useState<LessonRow | null>(null)
  useEffect(() => {
    if (!id && courses[0]) setId(courses[0].id)
  }, [courses, id])
  const load = useCallback(() => {
    if (!id) return
    apiGet<CourseFullRow>(`view=course&id=${encodeURIComponent(id)}`).then(setData)
  }, [id])
  useEffect(load, [load])

  const newCourse = async () => {
    const nid = await askText('Жаңы курс', 'ID — латынча, мисалы: montaj-pro', '')
    if (!nid) return
    const j = await apiPost({ action: 'course.save', course: { id: nid, title_ky: nid, published: false, sort: courses.length + 1 } })
    if (j.ok) {
      reloadCourses()
      setId(j.id ?? nid)
    }
  }

  if (lesson) return <LessonEditor lesson={lesson} onClose={(changed) => (setLesson(null), changed && load())} />

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {courses.map((c) => (
          <button key={c.id} type="button" onClick={() => setId(c.id)} className={id === c.id ? btnMain : btnGhost}>
            {c.title_ky} {!c.published && <span className="text-[11px] opacity-70">(жашыруун)</span>}
          </button>
        ))}
        <button type="button" onClick={newCourse} className={btnGhost}>
          + Жаңы курс
        </button>
      </div>
      {!data ? (
        <p className="text-ink-muted">Жүктөлүүдө…</p>
      ) : (
        <>
          <CourseInfo key={`c-${data.course.id}`} c={data.course} onSaved={() => (load(), reloadCourses())} />
          <TariffsEditor key={`t-${data.course.id}`} courseId={data.course.id} tariffs={data.tariffs} onSaved={load} />
          <ModulesEditor courseId={data.course.id} modules={data.modules} onSaved={load} onLesson={setLesson} />
        </>
      )}
    </div>
  )
}

function Section({ title, hint, children, right }: { title: string; hint?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="font-serif text-[20px] font-bold">{title}</p>
          {hint && <p className="mt-0.5 text-[13px] text-ink-muted">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </Card>
  )
}

/* ── Курстун жабык Telegram-каналы ───────────────────── */
interface TgInfo {
  configured: boolean
  bot?: string | null
  webhook?: string
  webhookError?: string | null
  chats: { id: number; title: string | null; is_admin: boolean }[]
}
function TelegramChannel({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [info, setInfo] = useState<TgInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => {
    apiGet<TgInfo>('view=telegram').then(setInfo).catch(() => setInfo(null))
  }, [])
  useEffect(load, [load])
  const connected = !!info?.webhook?.endsWith('/api/telegram')
  const setup = async () => {
    setBusy(true)
    const j = await apiPost({ action: 'telegram.setup' })
    setBusy(false)
    if (j.ok) load()
  }
  const chats = (info?.chats ?? []).filter((c) => c.is_admin)
  return (
    <div className="grid gap-2 rounded-xl border border-line p-3 md:col-span-2">
      <p className="text-[13px] font-semibold">Жабык Telegram-канал</p>
      {!info ? (
        <p className="text-[13px] text-ink-muted">…</p>
      ) : !info.configured ? (
        <p className="text-[13px] text-ink-muted">Vercel'де TELEGRAM_COURSE_BOT_TOKEN (же TELEGRAM_BOT_TOKEN) жок.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <span>
              Бот: <b>@{info.bot ?? '?'}</b> · {connected ? <span className="text-emerald-600">туташкан ✓</span> : <span className="text-ink-muted">туташа элек</span>}
            </span>
            <button type="button" disabled={busy} onClick={setup} className={`${btnGhost} min-h-8 text-[13px]`}>
              {connected ? 'Кайра туташтыруу' : 'Ботту туташтыруу'}
            </button>
            <button type="button" onClick={load} className="text-ink-muted hover:text-ink">
              ↻
            </button>
          </div>
          {info.webhookError && <p className="text-[12px] text-red-500">Telegram: {info.webhookError}</p>}
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Канал">
              <select className={`${input} w-64`} value={chats.some((c) => String(c.id) === value) ? value : ''} onChange={(e) => onChange(e.target.value)}>
                <option value="">{chats.length ? '— тандаңыз —' : 'Ботту каналга админ кылып кошуңуз'}</option>
                {chats.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.title ?? c.id}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="же ID (−100…)">
              <input className={`${input} w-48`} value={value} onChange={(e) => onChange(e.target.value)} placeholder="-1001234567890" />
            </Field>
          </div>
          <p className="text-[12px] text-ink-muted">
            1) «Ботту туташтыруу» бас. 2) Ботту каналга админ кыл (пригласительные ссылки + блокировка). 3) ↻ бас, каналды танда, «Сактоо».
          </p>
        </>
      )}
    </div>
  )
}

function CourseInfo({ c, onSaved }: { c: CourseRow; onSaved: () => void }) {
  const [f, setF] = useState({ ...c, tg_chat_id: c.tg_chat_id == null ? '' : String(c.tg_chat_id), hk: lines(c.highlights_ky), hr: lines(c.highlights_ru) })
  const [busy, setBusy] = useState(false)
  const set = (k: string, val: unknown) => setF((x) => ({ ...x, [k]: val }))
  const save = async () => {
    setBusy(true)
    const j = await apiPost({ action: 'course.save', course: { ...f, highlights_ky: unlines(f.hk), highlights_ru: unlines(f.hr) } })
    setBusy(false)
    if (j.ok) onSaved()
  }
  return (
    <Section
      title="Курс"
      hint="Карточкада көрүнгөн маалымат"
      right={
        <label className="flex cursor-pointer items-center gap-2 text-[14px] font-semibold">
          <input type="checkbox" checked={f.published} onChange={(e) => set('published', e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
          Сайтта көрүнөт
        </label>
      }
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Аталышы (KY)">
          <input className={input} value={f.title_ky} onChange={(e) => set('title_ky', e.target.value)} />
        </Field>
        <Field label="Название (RU)">
          <input className={input} value={f.title_ru} onChange={(e) => set('title_ru', e.target.value)} />
        </Field>
        <Field label="Кыска сүрөттөмө (KY)">
          <textarea className={`${input} min-h-24 py-2`} value={f.description_ky} onChange={(e) => set('description_ky', e.target.value)} />
        </Field>
        <Field label="Описание (RU)">
          <textarea className={`${input} min-h-24 py-2`} value={f.description_ru} onChange={(e) => set('description_ru', e.target.value)} />
        </Field>
        <Field label="Программа (KY): ар бир сабак жаңы саптан. Аталышы — сүрөттөмө | жыйынтык">
          <textarea className={`${input} min-h-36 py-2`} value={f.hk} onChange={(e) => set('hk', e.target.value)} />
        </Field>
        <Field label="Программа (RU): каждый урок с новой строки. Название — описание | результат">
          <textarea className={`${input} min-h-36 py-2`} value={f.hr} onChange={(e) => set('hr', e.target.value)} />
        </Field>
        <Field label="Обложка (https://… сүрөт шилтемеси, милдеттүү эмес)">
          <input className={input} value={f.cover_url ?? ''} onChange={(e) => set('cover_url', e.target.value)} />
        </Field>
        <TelegramChannel value={f.tg_chat_id} onChange={(v) => set('tg_chat_id', v)} />
      </div>
      <div className="mt-4 flex justify-end">
        <button type="button" disabled={busy} onClick={save} className={btnMain}>
          Сактоо
        </button>
      </div>
    </Section>
  )
}

function TariffsEditor({ courseId, tariffs, onSaved }: { courseId: string; tariffs: TariffRow[]; onSaved: () => void }) {
  const add = async () => {
    const level = Math.max(0, ...tariffs.map((t) => t.level)) + 1
    const j = await apiPost({ action: 'tariff.save', tariff: { course_id: courseId, level, title_ky: `Тариф ${level}`, price_som: 0, active: false } })
    if (j.ok) onSaved()
  }
  return (
    <Section
      title="Тарифтер"
      hint="Деңгээл 1 — негизги. Жогорку деңгээл кошумча модулдарды ачат."
      right={
        <button type="button" onClick={add} className={btnGhost}>
          + Тариф
        </button>
      }
    >
      <div className="grid gap-3">
        {tariffs.map((t) => (
          <TariffForm key={t.id} t={t} onSaved={onSaved} />
        ))}
      </div>
    </Section>
  )
}

function TariffForm({ t, onSaved }: { t: TariffRow; onSaved: () => void }) {
  const [f, setF] = useState({ ...t, fk: lines(t.features_ky), fr: lines(t.features_ru) })
  const set = (k: string, val: unknown) => setF((x) => ({ ...x, [k]: val }))
  const save = async () => {
    const j = await apiPost({ action: 'tariff.save', tariff: { ...f, features_ky: unlines(f.fk), features_ru: unlines(f.fr) } })
    if (j.ok) onSaved()
  }
  const del = async () => {
    if (!(await ask('Тарифти өчүрүү', `«${t.title_ky}» өчүрүлөт.`, 'Өчүрүү', true))) return
    const j = await apiPost({ action: 'tariff.delete', id: t.id })
    if (j.ok) onSaved()
  }
  return (
    <div className="rounded-xl border border-line bg-bg-soft/50 p-3">
      <div className="grid gap-2 sm:grid-cols-[70px_1fr_1fr_110px_110px]">
        <Field label="Деңгээл">
          <input className={input} type="number" min={1} max={9} value={f.level} onChange={(e) => set('level', Number(e.target.value))} />
        </Field>
        <Field label="Аталышы KY">
          <input className={input} value={f.title_ky} onChange={(e) => set('title_ky', e.target.value)} />
        </Field>
        <Field label="Название RU">
          <input className={input} value={f.title_ru} onChange={(e) => set('title_ru', e.target.value)} />
        </Field>
        <Field label="Баасы, сом">
          <input className={input} type="number" min={0} value={f.price_som} onChange={(e) => set('price_som', Number(e.target.value))} />
        </Field>
        <Field label="Эски баа">
          <input className={input} type="number" min={0} value={f.old_price_som ?? ''} onChange={(e) => set('old_price_som', e.target.value === '' ? null : Number(e.target.value))} />
        </Field>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <Field label="Эмне кирет (KY, саптан)">
          <textarea className={`${input} min-h-20 py-2`} value={f.fk} onChange={(e) => set('fk', e.target.value)} />
        </Field>
        <Field label="Что входит (RU, по строке)">
          <textarea className={`${input} min-h-20 py-2`} value={f.fr} onChange={(e) => set('fr', e.target.value)} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-[14px]">
          <input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} className="size-5" /> Сатыкта (активдүү)
        </label>
        <div className="flex gap-2">
          <button type="button" onClick={del} className={`${btnGhost} text-[13px]`}>
            Өчүрүү
          </button>
          <button type="button" onClick={save} className={btnMain}>
            Сактоо
          </button>
        </div>
      </div>
    </div>
  )
}

function ModulesEditor({ courseId, modules, onSaved, onLesson }: { courseId: string; modules: ModuleRow[]; onSaved: () => void; onLesson: (l: LessonRow) => void }) {
  const add = async () => {
    const title = await askText('Жаңы модуль', 'Модулдун аталышы (KY)', '')
    if (!title) return
    const j = await apiPost({ action: 'module.save', module: { course_id: courseId, title_ky: title, required_level: 1 } })
    if (j.ok) onSaved()
  }
  return (
    <Section
      title="Программа"
      hint="Модулдар жана сабактар. Тартибин ↑ ↓ менен өзгөрт."
      right={
        <button type="button" onClick={add} className={btnGhost}>
          + Модуль
        </button>
      }
    >
      <div className="grid gap-3">
        {modules.map((m, i) => (
          <ModuleCard key={m.id} m={m} index={i} total={modules.length} onSaved={onSaved} onLesson={onLesson} />
        ))}
        {modules.length === 0 && <p className="text-ink-muted">Азырынча модуль жок. «+ Модуль» бас.</p>}
      </div>
    </Section>
  )
}

function ModuleCard({ m, index, total, onSaved, onLesson }: { m: ModuleRow; index: number; total: number; onSaved: () => void; onLesson: (l: LessonRow) => void }) {
  const [f, setF] = useState({ title_ky: m.title_ky, title_ru: m.title_ru, required_level: m.required_level })
  const dirty = f.title_ky !== m.title_ky || f.title_ru !== m.title_ru || f.required_level !== m.required_level
  const save = async () => {
    const j = await apiPost({ action: 'module.save', module: { id: m.id, course_id: m.course_id, ...f } })
    if (j.ok) onSaved()
  }
  const move = async (table: 'modules' | 'lessons', id: string | undefined, dir: number) => {
    const j = await apiPost({ action: 'move', table, id, dir })
    if (j.ok) onSaved()
  }
  const del = async () => {
    if (!(await ask('Модулду өчүрүү', `«${m.title_ky}» жана анын бардык сабактары өчүрүлөт.`, 'Өчүрүү', true))) return
    const j = await apiPost({ action: 'module.delete', id: m.id })
    if (j.ok) onSaved()
  }
  const newLesson = () =>
    onLesson({ module_id: m.id!, title_ky: '', title_ru: '', duration_min: null, duration_sec: null, kind: 'video', section: null, is_free_preview: false, published: true, content: null })

  return (
    <div className="rounded-xl border border-line bg-bg-soft/50 p-3">
      <div className="flex flex-wrap items-end gap-2">
        <span className="pb-2 font-serif text-[18px] font-bold text-accent">{index + 1}.</span>
        <div className="min-w-[180px] flex-1">
          <Field label="Модуль KY">
            <input className={input} value={f.title_ky} onChange={(e) => setF({ ...f, title_ky: e.target.value })} />
          </Field>
        </div>
        <div className="min-w-[180px] flex-1">
          <Field label="Модуль RU">
            <input className={input} value={f.title_ru} onChange={(e) => setF({ ...f, title_ru: e.target.value })} />
          </Field>
        </div>
        <div className="w-28">
          <Field label="Тариф деңг.">
            <input className={input} type="number" min={1} max={9} value={f.required_level} onChange={(e) => setF({ ...f, required_level: Number(e.target.value) })} />
          </Field>
        </div>
        <div className="flex gap-1">
          <button type="button" disabled={index === 0} onClick={() => move('modules', m.id, -1)} className={`${btnGhost} px-3`} aria-label="Жогору">
            ↑
          </button>
          <button type="button" disabled={index === total - 1} onClick={() => move('modules', m.id, 1)} className={`${btnGhost} px-3`} aria-label="Ылдый">
            ↓
          </button>
          {dirty && (
            <button type="button" onClick={save} className={btnMain}>
              Сактоо
            </button>
          )}
          <button type="button" onClick={del} className={`${btnGhost} px-3`} aria-label="Өчүрүү">
            🗑
          </button>
        </div>
      </div>
      <ul className="mt-3 grid gap-1.5">
        {m.lessons.map((l, j) => (
          <li key={l.id} className="flex items-center gap-2 rounded-lg bg-surface px-3 py-2">
            <span className="w-6 text-[13px] text-ink-muted">{l.kind === 'homework' ? '📄' : l.kind === 'qa' ? '💬' : j + 1}</span>
            <button type="button" onClick={() => onLesson(l)} className="min-w-0 flex-1 truncate text-left text-[14px] font-semibold hover:text-accent">
              {l.title_ky || '(аталышсыз)'}
            </button>
            {l.section && <span className="rounded-md bg-bg-soft px-2 text-[11px] text-ink-muted">{l.section}</span>}
            {l.is_free_preview && <span className="rounded-md bg-accent/15 px-2 text-[11px] font-semibold text-accent">бекер</span>}
            {!l.published && <span className="rounded-md bg-bg-soft px-2 text-[11px] text-ink-muted">жашыруун</span>}
            {l.content?.video_id ? <span title="Видео бар">🎬</span> : <span title="Видео жок" className="opacity-40">🎬</span>}
            {l.id && l.published && (
              <button type="button" onClick={() => notifyLesson(l.id!, l.title_ky)} title="Окуучуларга Telegram'да билдирүү" className="px-1.5 hover:opacity-70">
                📢
              </button>
            )}
            <button type="button" disabled={j === 0} onClick={() => move('lessons', l.id, -1)} className="px-1.5 text-ink-muted hover:text-ink disabled:opacity-30">
              ↑
            </button>
            <button type="button" disabled={j === m.lessons.length - 1} onClick={() => move('lessons', l.id, 1)} className="px-1.5 text-ink-muted hover:text-ink disabled:opacity-30">
              ↓
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={newLesson} className={`${btnGhost} mt-2 min-h-9 text-[13px]`}>
        + Сабак
      </button>
    </div>
  )
}

/** Жаңы сабак тууралуу Telegram аркылуу билдирүү (жеке + курстун тобу, General) */
async function notifyLesson(id: string, title: string) {
  const ok = await ask(
    'Окуучуларга билдирүү',
    `«${title}» тууралуу бот Telegram'ын байлаган окуучуларга жеке жазат жана курстун тобуна (General) пост салат. Бир сабакка бир жолу басыңыз.`,
    'Жөнөтүү',
  )
  if (!ok) return
  const j = (await apiPost({ action: 'lesson.notify', id })) as { ok?: boolean; sent?: number; total?: number; group?: boolean }
  if (j.ok) notify(`Жөнөтүлдү: ${j.sent ?? 0} / ${j.total ?? 0} окуучуга${j.group ? ' + топко' : ' (топко кеткен жок)'}`)
}

/* ── Видеону түз Bunny'ге жүктөө (TUS) ───────────────────
   1) Сервер Bunny'де бош видео түзүп, ушул бир видеого гана кол тамга берет (API ачкыч серверде калат).
   2) Файл компьютерден/телефондон түз Bunny'ге агат — биздин серверден өтпөйт, чоң файлдар да болот.
   3) Интернет үзүлсө — уланат. Жүктөлгөндөн кийин Bunny иштетет; абалын ар 5 секундда текшеребиз. */
const BUNNY_STATUS: Record<number, string> = {
  0: 'Күтүүдө',
  1: 'Жүктөлдү',
  2: 'Иштетилүүдө',
  3: 'Сапаттарга бөлүнүүдө',
  4: 'Даяр ✓',
  5: 'Ката — кайра жүктөп көр',
  6: 'Жүктөө бузулду',
}
const isGuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

function VideoUpload({ title, videoId, onVideoId }: { title: string; videoId: string; onVideoId: (id: string, seconds?: number) => void }) {
  const [pct, setPct] = useState<number | null>(null)
  const [state, setState] = useState<{ status: number; progress: number } | null>(null)
  const [err, setErr] = useState('')
  const uploadRef = useRef<{ abort: () => Promise<void> } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const cb = useRef(onVideoId)
  cb.current = onVideoId

  // Bunny абалын көзөмөлдөө (даяр болгончо)
  useEffect(() => {
    setState(null)
    if (!isGuid(videoId) || pct !== null) return
    let stop = false
    let timer = 0
    const tick = async () => {
      try {
        const s = await apiGet<{ status: number; progress: number; length: number }>(`view=videoStatus&id=${videoId}`)
        if (stop) return
        setState(s)
        if (s.length) cb.current(videoId, Math.round(s.length))
        if (s.status < 4) timer = window.setTimeout(tick, 5000)
      } catch {
        if (!stop) setState(null)
      }
    }
    tick()
    return () => {
      stop = true
      window.clearTimeout(timer)
    }
  }, [videoId, pct])

  const start = async (file: File | undefined) => {
    if (!file) return
    setErr('')
    const j = (await apiPost({ action: 'video.create', title })) as { ok?: boolean; videoId?: string; libraryId?: string; expire?: number; signature?: string }
    if (!j.ok || !j.videoId) return
    const { Upload } = await import('tus-js-client')
    setPct(0)
    const id = j.videoId
    const up = new Upload(file, {
      endpoint: 'https://video.bunnycdn.com/tusupload',
      retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
      headers: {
        AuthorizationSignature: j.signature!,
        AuthorizationExpire: String(j.expire),
        VideoId: id,
        LibraryId: String(j.libraryId),
      },
      metadata: { filetype: file.type || 'video/mp4', title },
      onProgress: (sent, total) => setPct(Math.floor((sent / total) * 100)),
      onError: (e) => {
        setPct(null)
        setErr(`Жүктөө бузулду: ${String((e as Error).message ?? e).slice(0, 120)}`)
      },
      onSuccess: () => {
        setPct(null)
        cb.current(id)
      },
    })
    uploadRef.current = up
    up.start()
  }

  return (
    <div className="mt-2 rounded-xl border border-dashed border-line p-3">
      <input ref={fileRef} type="file" accept="video/*" className="hidden" onChange={(e) => start(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
      {pct !== null ? (
        <div>
          <div className="flex items-center justify-between text-[13px]">
            <span className="font-semibold">Жүктөлүүдө… {pct}%</span>
            <button type="button" onClick={() => (uploadRef.current?.abort(), setPct(null))} className="text-ink-muted hover:text-ink">
              Токтотуу
            </button>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-md bg-bg-soft">
            <div className="h-full rounded-md bg-accent transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-[12px] text-ink-muted">Бул бетти жаппа. Интернет үзүлсө — өзү уланат.</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => fileRef.current?.click()} className={btnGhost}>
            ⬆ {videoId ? 'Башка видео жүктөө' : 'Видео жүктөө'}
          </button>
          {state && (
            <span className={`text-[13px] font-semibold ${state.status === 4 ? 'text-emerald-500' : state.status >= 5 ? 'text-red-500' : 'text-ink-muted'}`}>
              {BUNNY_STATUS[state.status] ?? `Абалы: ${state.status}`}
              {state.status >= 2 && state.status < 4 && state.progress ? ` · ${state.progress}%` : ''}
            </span>
          )}
          {err && <span className="text-[13px] text-red-500">{err}</span>}
        </div>
      )}
      <p className="mt-2 text-[12px] text-ink-muted">Жүктөлгөндөн кийин «Сактоо» бас — видео сабакка бекитилет.</p>
    </div>
  )
}

function LessonEditor({ lesson, onClose }: { lesson: LessonRow; onClose: (changed: boolean) => void }) {
  const c = lesson.content
  const [f, setF] = useState({
    title_ky: lesson.title_ky,
    title_ru: lesson.title_ru,
    duration: lesson.duration_sec != null ? secToStr(lesson.duration_sec) : lesson.duration_min ? `${lesson.duration_min}:00` : '',
    kind: lesson.kind ?? 'video',
    section: lesson.section ?? '',
    chapters: (c?.chapters ?? []).map((x) => `${secToStr(x.t)} — ${x.ky}${x.ru ? ` | ${x.ru}` : ''}`).join('\n'),
    is_free_preview: lesson.is_free_preview,
    published: lesson.published,
    body_ky: c?.body_ky ?? '',
    body_ru: c?.body_ru ?? '',
    video_id: c?.video_id ?? '',
    video_provider: c?.video_provider ?? 'bunny',
    files: (c?.files ?? []).map((x) => `${x.name} | ${x.url}`).join('\n'),
  })
  const [busy, setBusy] = useState(false)
  const set = (k: string, val: unknown) => setF((x) => ({ ...x, [k]: val }))
  const save = async () => {
    if (!f.title_ky.trim()) return notify('Сабактын аталышын жаз')
    setBusy(true)
    const files = unlines(f.files).map((line) => {
      const [name, url] = line.split('|').map((x) => x.trim())
      return { name, url }
    })
    const sec = strToSec(f.duration)
    if (f.duration.trim() && sec === null) {
      setBusy(false)
      return notify('Узактыгын «4:12» түрүндө жаз')
    }
    const chapters = unlines(f.chapters).map(parseChapter)
    if (chapters.some((x) => !x)) {
      setBusy(false)
      return notify('Таймкод: ар бир сапта «02:15 — аталышы» же «02:15 — аталышы | название»')
    }
    const j = await apiPost({
      action: 'lesson.save',
      lesson: {
        id: lesson.id,
        module_id: lesson.module_id,
        title_ky: f.title_ky,
        title_ru: f.title_ru,
        duration_sec: sec,
        duration_min: sec === null ? null : Math.max(1, Math.round(sec / 60)),
        kind: f.kind,
        section: f.section,
        is_free_preview: f.is_free_preview,
        published: f.published,
      },
      content: { body_ky: f.body_ky, body_ru: f.body_ru, video_id: f.video_id, video_provider: f.video_provider, files, chapters },
    })
    setBusy(false)
    if (j.ok) onClose(true)
  }
  const del = async () => {
    if (!lesson.id || !(await ask('Сабакты өчүрүү', 'Бул сабак биротоло өчүрүлөт.', 'Өчүрүү', true))) return
    const j = await apiPost({ action: 'lesson.delete', id: lesson.id })
    if (j.ok) onClose(true)
  }
  const tgNotify = async () => {
    if (!lesson.id) return
    setBusy(true)
    await notifyLesson(lesson.id, lesson.title_ky)
    setBusy(false)
  }
  return (
    <Section
      title={lesson.id ? 'Сабакты түзөтүү' : 'Жаңы сабак'}
      right={
        <button type="button" onClick={() => onClose(false)} className={btnGhost}>
          ← Артка
        </button>
      }
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Аталышы (KY)">
          <input className={input} value={f.title_ky} onChange={(e) => set('title_ky', e.target.value)} />
        </Field>
        <Field label="Название (RU)">
          <input className={input} value={f.title_ru} onChange={(e) => set('title_ru', e.target.value)} />
        </Field>
        <div>
          <Field label="Видео">
            <div className="flex gap-2">
              <select className={`${input} w-32`} value={f.video_provider} onChange={(e) => set('video_provider', e.target.value)}>
                <option value="bunny">Bunny</option>
                <option value="youtube">YouTube</option>
              </select>
              <input
                className={input}
                placeholder={f.video_provider === 'bunny' ? 'Video ID — же төмөнкү баскыч менен жүктө' : 'YouTube ID (v= кийинки бөлүгү)'}
                value={f.video_id}
                onChange={(e) => set('video_id', e.target.value)}
              />
            </div>
          </Field>
          {f.video_provider === 'bunny' && (
            <VideoUpload
              title={f.title_ky || 'oozeki'}
              videoId={f.video_id}
              onVideoId={(id, seconds) => setF((x) => ({ ...x, video_id: id, duration: x.duration || (seconds ? secToStr(seconds) : '') }))}
            />
          )}
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Түрү">
            <select className={`${input} w-40`} value={f.kind} onChange={(e) => set('kind', e.target.value)}>
              <option value="video">▶ Видео</option>
              <option value="homework">📄 Үй тапшырма</option>
              <option value="qa">💬 Суроо-жооп</option>
            </select>
          </Field>
          <Field label="Подгруппа (бош = негизги)">
            <input className={`${input} w-48`} list="lesson-sections" placeholder="Кошумча сабактар" value={f.section} onChange={(e) => set('section', e.target.value)} />
            <datalist id="lesson-sections">
              <option value="Кошумча сабактар" />
              <option value="Жаңыртуу" />
            </datalist>
          </Field>
          <Field label="Узактыгы (4:12)">
            <input className={`${input} w-24`} placeholder="4:12" value={f.duration} onChange={(e) => set('duration', e.target.value)} />
          </Field>
          <label className="flex min-h-10 items-center gap-2 text-[14px]">
            <input type="checkbox" checked={f.is_free_preview} onChange={(e) => set('is_free_preview', e.target.checked)} className="size-5" /> Бекер (баарына)
          </label>
          <label className="flex min-h-10 items-center gap-2 text-[14px]">
            <input type="checkbox" checked={f.published} onChange={(e) => set('published', e.target.checked)} className="size-5" /> Көрүнөт
          </label>
        </div>
        <Field label="Текст (KY) — # аталыш, - тизме, **калың**, [шилтеме](https://…)">
          <textarea className={`${input} min-h-64 py-2 font-mono text-[13px]`} value={f.body_ky} onChange={(e) => set('body_ky', e.target.value)} />
        </Field>
        <Field label="Текст (RU)">
          <textarea className={`${input} min-h-64 py-2 font-mono text-[13px]`} value={f.body_ru} onChange={(e) => set('body_ru', e.target.value)} />
        </Field>
        <Field label="Таймкоддор: ар бир сапта «02:15 — аталышы | название»">
          <textarea className={`${input} min-h-40 py-2 font-mono text-[13px]`} value={f.chapters} onChange={(e) => set('chapters', e.target.value)} />
        </Field>
        <Field label="Файлдар: ар бир сапта «Аты | https://шилтеме»">
          <textarea className={`${input} min-h-20 py-2 font-mono text-[13px]`} value={f.files} onChange={(e) => set('files', e.target.value)} />
        </Field>
      </div>
      <div className="mt-4 flex justify-between gap-2">
        {lesson.id ? (
          <button type="button" onClick={del} className={btnGhost}>
            Өчүрүү
          </button>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {lesson.id && lesson.published && (
            <button type="button" disabled={busy} onClick={tgNotify} className={btnGhost}>
              📢 Окуучуларга билдирүү
            </button>
          )}
          <button type="button" disabled={busy} onClick={save} className={btnMain}>
            Сактоо
          </button>
        </div>
      </div>
    </Section>
  )
}

/* ── Үй тапшырмаларды текшерүү ───────────────────────── */
interface HomeworkRow {
  id: string
  body: string
  status: 'sent' | 'accepted' | 'returned'
  comment: string | null
  updated_at: string
  image_url: string | null
  lesson: string
  module: string
  course_id: string
  profile: Profile | null
}
const HW_STATUS: Record<HomeworkRow['status'], string> = { sent: 'Жаңы', accepted: 'Кабыл алынды', returned: 'Кайтарылды' }

function HomeworkReview() {
  const [status, setStatus] = useState<'sent' | 'accepted' | 'returned' | 'all'>('sent')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<HomeworkRow[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const load = useCallback(() => {
    apiGet<{ homework: HomeworkRow[]; hasMore: boolean }>(`view=homework&status=${status}&page=${page}`).then((j) => {
      setRows(j.homework)
      setHasMore(j.hasMore)
    })
  }, [status, page])
  useEffect(load, [load])

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {(['sent', 'returned', 'accepted', 'all'] as const).map((s) => (
          <button key={s} type="button" onClick={() => (setStatus(s), setPage(0))} className={status === s ? btnMain : btnGhost}>
            {s === 'all' ? 'Баары' : HW_STATUS[s]}
          </button>
        ))}
      </div>
      {rows === null ? (
        <p className="text-ink-muted">…</p>
      ) : rows.length === 0 ? (
        <Card>
          <p className="text-ink-muted">Бул жерде азырынча эч нерсе жок.</p>
        </Card>
      ) : (
        rows.map((r) => <HomeworkCard key={r.id} r={r} onDone={load} />)
      )}
      <Pager page={page} hasMore={hasMore} onPage={setPage} />
    </div>
  )
}

function HomeworkCard({ r, onDone }: { r: HomeworkRow; onDone: () => void }) {
  const [comment, setComment] = useState(r.comment ?? '')
  const [busy, setBusy] = useState(false)
  const decide = async (status: 'accepted' | 'returned') => {
    if (status === 'returned' && !comment.trim()) return notify('Эмнени оңдоо керек экенин комментарийге жаз')
    setBusy(true)
    const j = await apiPost({ action: 'homework.review', id: r.id, status, comment })
    setBusy(false)
    if (j.ok) onDone()
  }
  const linkify = (t: string) =>
    t.split(/(https:\/\/\S+)/g).map((part, i) =>
      /^https:\/\//.test(part) ? (
        <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="break-all text-accent underline">
          {part}
        </a>
      ) : (
        part
      ),
    )
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        <Avatar p={r.profile} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{r.profile?.full_name || r.profile?.email || '—'}</p>
          <p className="truncate text-[13px] text-ink-muted">
            {r.module} · {r.lesson} · {when(r.updated_at)}
          </p>
        </div>
        <span className="rounded-md bg-bg-soft px-2 py-0.5 text-[12px] font-semibold">{HW_STATUS[r.status]}</span>
      </div>
      {r.body && <p className="mt-3 text-[15px] whitespace-pre-wrap">{linkify(r.body)}</p>}
      {r.image_url && (
        <a href={r.image_url} target="_blank" rel="noopener noreferrer" className="mt-3 block w-fit">
          <img src={r.image_url} alt="Скриншот" className="max-h-72 rounded-xl border border-line" />
        </a>
      )}
      <textarea className={`${input} mt-3 min-h-20 py-2`} placeholder="Комментарий (кайтарсаң — милдеттүү)" value={comment} onChange={(e) => setComment(e.target.value)} />
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => decide('accepted')} className={btnMain}>
          ✓ Кабыл алуу
        </button>
        <button type="button" disabled={busy} onClick={() => decide('returned')} className={btnGhost}>
          ↺ Оңдоого кайтаруу
        </button>
      </div>
    </Card>
  )
}

/* ── Панель ──────────────────────────────────────────── */
type Tab = 'payments' | 'students' | 'courses' | 'homework' | 'chats'
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'payments', label: 'Төлөмдөр', icon: '🧾' },
  { id: 'students', label: 'Окуучулар', icon: '👥' },
  { id: 'courses', label: 'Курстар', icon: '📚' },
  { id: 'homework', label: 'Тапшырмалар', icon: '📄' },
  { id: 'chats', label: 'Чаттар', icon: '💬' },
]

export function Admin() {
  const { ready, session, profile, signIn } = useAuth()
  const [tab, setTab] = useState<Tab>('payments')
  const [stats, setStats] = useState<Stats | null>(null)
  const [courses, setCourses] = useState<{ id: string; title_ky: string; published: boolean }[]>([])
  const [err, setErr] = useState('')
  useTitle('Башкаруу')

  const loadStats = useCallback(() => {
    apiGet<Stats>('view=stats')
      .then(setStats)
      .catch((e: Error) => setErr(e.message === '403' ? 'Админ укугу жок.' : e.message === '503' ? 'Сервер жөндөлө элек.' : `Ката: ${e.message}`))
  }, [])
  const loadCourses = useCallback(() => {
    apiGet<{ courses: typeof courses }>('view=courses').then((j) => setCourses(j.courses))
  }, [])
  useEffect(() => {
    if (session && profile?.is_admin) {
      loadStats()
      loadCourses()
    }
  }, [session, profile, loadStats, loadCourses])

  if (!ready) return null
  if (!session)
    return (
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <button type="button" onClick={() => signIn(ADMIN_PATH)} className={`${btnMain} min-h-12 px-7`}>
          Google менен кирүү
        </button>
      </main>
    )
  if (!profile) return <main className="py-24 text-center text-ink-muted">…</main>
  if (!profile.is_admin) return <main className="mx-auto max-w-md px-4 py-24 text-center text-ink-muted">Бет табылган жок.</main>

  return (
    <main className="mx-auto max-w-7xl px-4 pt-6 pb-28 sm:px-6 md:pt-8">
      <DialogHost />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-semibold tracking-[0.18em] text-accent uppercase">Башкаруу</p>
          <h1 className="font-serif text-3xl font-bold tracking-tight">{TABS.find((t) => t.id === tab)?.label}</h1>
        </div>
        <button type="button" onClick={() => (loadStats(), loadCourses())} className={btnGhost}>
          ↻ Жаңыртуу
        </button>
      </div>
      {err && <p className="mt-4 rounded-xl bg-bg-soft p-3">{err}</p>}
      <div className="mt-5">
        <StatsBar stats={stats} />
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
        <nav className="fixed inset-x-0 bottom-0 z-[49] flex border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:static md:z-auto md:flex-col md:gap-1 md:border-0 md:bg-transparent md:pb-0 md:backdrop-blur-none">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold md:min-h-11 md:flex-none md:flex-row md:justify-start md:gap-2.5 md:rounded-xl md:px-3 md:text-[14.5px] ${
                tab === t.id ? 'text-accent md:bg-surface md:ring-1 md:ring-line' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <span className="text-[18px] md:text-[16px]">{t.icon}</span>
              {t.label}
              {t.id === 'payments' && (stats?.pending ?? 0) > 0 && (
                <span className="rounded-md bg-accent px-1.5 text-[11px] leading-[18px] text-white md:ml-auto">{stats?.pending}</span>
              )}
            </button>
          ))}
        </nav>
        <section>
          {tab === 'payments' && <Payments onChanged={loadStats} />}
          {tab === 'students' && <Students courses={courses} onChanged={loadStats} />}
          {tab === 'courses' && <Courses courses={courses} reloadCourses={loadCourses} />}
          {tab === 'homework' && <HomeworkReview />}
          {tab === 'chats' && <Chats />}
        </section>
      </div>
    </main>
  )
}
