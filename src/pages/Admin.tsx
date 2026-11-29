import { useCallback, useEffect, useState } from 'react'
import { useTitle } from '../router'
import { PageHead } from '../components/Layout'
import { authedFetch, useAuth } from '../lib/auth'
import { som } from '../lib/courses'

interface Row {
  id: string
  course_id: string
  amount_expected: number
  receipt_url: string | null
  extracted: { amount?: number | null; currency?: string | null; date?: string | null; recipient?: string | null; sender?: string | null; bank?: string | null; txn_id?: string | null } | null
  ai_flags: string[]
  status: 'pending' | 'approved' | 'rejected'
  reject_reason: string | null
  created_at: string
  profile: { email: string | null; full_name: string | null; avatar_url: string | null } | null
  tariff: { title_ky: string; level: number; price_som: number } | null
}

const FLAG: Record<string, string> = {
  unreadable: 'начар окулат / чек эмес окшойт',
  amount_mismatch: 'сумма дал келбейт',
  no_amount: 'сумма табылган жок',
  duplicate_image: 'бул сүрөт мурун жиберилген',
  duplicate_txn: 'бул транзакция номери мурун болгон',
  user_insisted: 'колдонуучу «ошентсе да жөнөт» басты',
  recipient_mismatch: 'алуучу PAY_RECIPIENT менен дал келбейт',
  old_date: 'чектин күнү эски же келечекте',
}

/** ЖИ окуган маани — ар дайым жөн текст (объект келсе да бет кулабайт). */
const v = (x: unknown) => (x == null || x === '' ? '?' : typeof x === 'string' || typeof x === 'number' ? String(x) : '?')

export function Admin() {
  const { ready, session, profile, signIn } = useAuth()
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  useTitle('Админка')

  const load = useCallback(async () => {
    setErr('')
    const res = await authedFetch(`/api/admin?status=${status}`)
    if (!res.ok) {
      setErr(res.status === 403 ? 'Админ укугу жок.' : res.status === 503 ? 'Сервер жөндөлө элек (SUPABASE_SECRET_KEY).' : `Ката: ${res.status}`)
      setRows([])
      return
    }
    setRows(((await res.json()) as { payments: Row[] }).payments)
  }, [status])

  useEffect(() => {
    if (session) load()
  }, [session, load])

  const act = async (id: string, action: 'approve' | 'reject') => {
    let reason: string | undefined
    if (action === 'reject') {
      const r = window.prompt('Себеби (колдонуучуга көрүнөт):', 'Төлөм банкта табылган жок')
      if (r === null) return
      reason = r
    } else if (!window.confirm('Төлөм банкта бар экенин текшердиңизби? Курс ачылат.')) return
    setBusy(id)
    const res = await authedFetch('/api/admin', { method: 'POST', body: JSON.stringify({ paymentId: id, action, reason }) })
    setBusy(null)
    if (!res.ok) window.alert(`Ката: ${res.status}`)
    load()
  }

  if (!ready) return null
  if (!session)
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <button type="button" onClick={() => signIn('/admin')} className="min-h-12 rounded-full bg-accent px-7 font-semibold text-white">
          Google менен кирүү
        </button>
      </main>
    )
  if (profile && !profile.is_admin) return <main className="mx-auto max-w-3xl px-4 py-16 text-center text-ink-muted">Бул бет админ үчүн гана.</main>

  return (
    <main className="mx-auto max-w-5xl px-4 pt-6 pb-20 sm:px-6 md:pt-10">
      <PageHead kicker="Админка" title="Төлөмдөр" />
      <div className="mt-6 flex flex-wrap gap-2">
        {(['pending', 'approved', 'rejected', 'all'] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={`min-h-10 rounded-full px-4 text-[14px] font-semibold ${status === s ? 'bg-accent text-white' : 'border border-line bg-surface'}`}
          >
            {{ pending: 'Текшерүүдө', approved: 'Бекитилген', rejected: 'Четке кагылган', all: 'Баары' }[s]}
          </button>
        ))}
        <button type="button" onClick={load} className="min-h-10 rounded-full border border-line px-4 text-[14px]">
          ↻
        </button>
      </div>
      {err && <p className="mt-6 rounded-2xl bg-bg-soft p-4">{err}</p>}
      {rows === null ? (
        <p className="mt-8 text-ink-muted">…</p>
      ) : rows.length === 0 ? (
        <p className="mt-8 text-ink-muted">Бош.</p>
      ) : (
        <div className="mt-8 grid gap-5">
          {rows.map((r) => (
            <article key={r.id} className="grid gap-5 rounded-3xl border border-line bg-surface p-5 md:grid-cols-[220px_1fr]">
              {r.receipt_url ? (
                <a href={r.receipt_url} target="_blank" rel="noopener">
                  <img src={r.receipt_url} alt="Чек" className="max-h-[420px] w-full rounded-xl border border-line object-contain" />
                </a>
              ) : (
                <div className="grid h-40 place-items-center rounded-xl bg-bg-soft text-ink-muted">чек жок</div>
              )}
              <div>
                <div className="flex items-center gap-3">
                  {r.profile?.avatar_url && <img src={r.profile.avatar_url} alt="" className="size-10 rounded-full" referrerPolicy="no-referrer" />}
                  <div>
                    <p className="font-semibold">{r.profile?.full_name ?? '—'}</p>
                    <p className="text-[14px] text-ink-muted">{r.profile?.email}</p>
                  </div>
                </div>
                <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[15px]">
                  <dt className="text-ink-muted">Курс</dt>
                  <dd>
                    {r.course_id} · {r.tariff?.title_ky}
                  </dd>
                  <dt className="text-ink-muted">Күтүлгөн</dt>
                  <dd className="font-semibold">{som(r.amount_expected)}</dd>
                  <dt className="col-span-2 mt-2 text-[12.5px] font-semibold tracking-wide text-accent uppercase">ЖИ окуду — банктан текшер</dt>
                  <dt className="text-ink-muted">Чекте</dt>
                  <dd>
                    {v(r.extracted?.amount)} {r.extracted?.currency ? v(r.extracted.currency) : ''}
                  </dd>
                  <dt className="text-ink-muted">Алуучу</dt>
                  <dd>{v(r.extracted?.recipient)}</dd>
                  <dt className="text-ink-muted">Жөнөтүүчү</dt>
                  <dd>{v(r.extracted?.sender)}</dd>
                  <dt className="text-ink-muted">Күнү</dt>
                  <dd>{v(r.extracted?.date)}</dd>
                  <dt className="text-ink-muted">Транзакция</dt>
                  <dd className="break-all">{v(r.extracted?.txn_id)}</dd>
                  <dt className="mt-2 text-ink-muted">Жиберилди</dt>
                  <dd className="mt-2">{new Date(r.created_at).toLocaleString('ru-RU')}</dd>
                </dl>
                {r.ai_flags.length > 0 && (
                  <ul className="mt-3 grid gap-1 text-[14px]">
                    {r.ai_flags.map((f) => (
                      <li key={f}>⚠️ {FLAG[f] ?? v(f)}</li>
                    ))}
                  </ul>
                )}
                {r.status === 'pending' ? (
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button type="button" disabled={busy === r.id} onClick={() => act(r.id, 'approve')} className="min-h-11 rounded-full bg-accent px-6 font-semibold text-white disabled:opacity-50">
                      ✓ Төлөдү — курсту ачуу
                    </button>
                    <button type="button" disabled={busy === r.id} onClick={() => act(r.id, 'reject')} className="min-h-11 rounded-full border border-line px-6 font-semibold disabled:opacity-50">
                      Четке кагуу
                    </button>
                  </div>
                ) : (
                  <p className="mt-5 text-[14px] text-ink-muted">
                    {r.status === 'approved' ? '✓ Бекитилген' : `✗ Четке кагылган${r.reject_reason ? `: ${r.reject_reason}` : ''}`}
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  )
}
