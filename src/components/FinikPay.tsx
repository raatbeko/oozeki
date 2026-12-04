import { useEffect, useRef, useState } from 'react'
import { useLang, useTr } from '../i18n'
import { authedFetch } from '../lib/auth'

/** Онлайн-төлөм баскычы. Сервер «күйгүзүлгөн» дегенде гана көрүнөт — болбосо чек менен төлөм мурдагыдай. */
export function FinikButton({ courseId, level, amount }: { courseId: string; level: number; amount: string }) {
  const tr = useTr()
  const { lang } = useLang()
  const [state, setState] = useState({ enabled: false, test: false })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    let alive = true
    authedFetch('/api/finik-pay')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { enabled?: boolean; test?: boolean } | null) => alive && setState({ enabled: j?.enabled === true, test: j?.test === true }))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  if (!state.enabled) return null

  const pay = async () => {
    setBusy(true)
    setErr('')
    try {
      const r = await authedFetch('/api/finik-pay', { method: 'POST', body: JSON.stringify({ course: courseId, level, lang }) })
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string }
      if (r.ok && j.url) {
        window.location.assign(j.url) // busy күйүк калат: барак алмашып жатат
        return
      }
      setErr(
        j.error === 'receipt_pending'
          ? tr('Сиздин чегиңиз текшерилип жатат. Кайра төлөбөңүз.', 'Ваш чек уже на проверке. Не платите повторно.')
          : j.error === 'already_open'
            ? tr('Бул курс сизде мурунтан ачык. Баракты жаңылаңыз.', 'Этот курс у вас уже открыт. Обновите страницу.')
            : j.error === 'rate_limited'
              ? tr('Өтө көп аракет. 10 мүнөттөн кийин кайра басыңыз.', 'Слишком много попыток. Попробуйте через 10 минут.')
              : tr('Онлайн-төлөм азыр ачылган жок. Кийинчерээк кайра басыңыз же төмөндөгү QR менен төлөңүз.', 'Онлайн-оплата сейчас не открылась. Попробуйте позже или оплатите по QR ниже.'),
      )
    } catch {
      setErr(tr('Байланыш жок. Интернетти текшериңиз.', 'Нет связи. Проверьте интернет.'))
    }
    setBusy(false)
  }

  return (
    <div className="border-b border-line p-5">
      {state.test && (
        <p className="mb-3 rounded-md bg-accent-soft px-3 py-2 text-[13px] font-semibold text-accent">
          {tr('Сыноо режими: муну админ гана көрөт, курс ачылбайт.', 'Тестовый режим: видит только админ, курс не откроется.')}
        </p>
      )}
      <button type="button" disabled={busy} onClick={pay} className="flex min-h-12 w-full items-center justify-center rounded-md bg-accent px-5 text-[16px] font-semibold text-white disabled:opacity-60">
        {busy ? tr('Ачылып жатат…', 'Открываем…') : tr(`Онлайн төлөө · ${amount}`, `Оплатить онлайн · ${amount}`)}
      </button>
      <p className="mt-2 text-center text-[13px] text-ink-muted">
        {tr('Банк тиркемеңизден төлөйсүз. Төлөм ырасталганда курс өзү ачылат.', 'Оплата через приложение вашего банка. После подтверждения курс откроется сам.')}
      </p>
      {err && (
        <p role="alert" className="mt-3 text-[14px] text-accent">
          {err}
        </p>
      )}
      <p className="mt-4 text-center text-[13px] text-ink-muted">{tr('же төмөндөгү QR жана чек менен', 'или по QR ниже, с чеком')}</p>
    </div>
  )
}

type Phase = 'checking' | 'paid' | 'test' | 'review' | 'slow' | 'missing'

/** Finik'тен кайткандан кийин: абалды серверден сурайт. Кайтып келүү өзү төлөм өттү дегенди билдирбейт. */
export function FinikReturn({ order, onPaid }: { order: string; onPaid: () => void }) {
  const tr = useTr()
  const [phase, setPhase] = useState<Phase>('checking')
  const [round, setRound] = useState(0)
  const paidRef = useRef(onPaid)
  useEffect(() => {
    paidRef.current = onPaid
  })

  useEffect(() => {
    let alive = true
    let timer = 0
    let tries = 0
    const tick = async () => {
      tries++
      try {
        const r = await authedFetch(`/api/finik-pay?order=${encodeURIComponent(order)}`)
        if (!alive) return
        if (r.status === 404 || r.status === 400) return setPhase('missing')
        const j = (r.ok ? await r.json() : {}) as { status?: string; test?: boolean }
        if (!alive) return
        if (j.status === 'paid') {
          setPhase(j.test ? 'test' : 'paid')
          if (!j.test) paidRef.current()
          return
        }
        if (j.status === 'review') return setPhase('review')
      } catch {
        /* тармак үзүлсө — кийинки аракетте */
      }
      if (!alive) return
      if (tries >= 20) return setPhase('slow')
      timer = window.setTimeout(tick, 3000)
    }
    setPhase('checking')
    tick()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [order, round])

  const text: Record<Phase, string> = {
    checking: tr('⏳ Төлөм текшерилип жатат…', '⏳ Проверяем оплату…'),
    paid: tr('🎉 Төлөм ырасталды, курс ачылды!', '🎉 Оплата подтверждена, курс открыт!'),
    test: tr('🧪 Сыноо төлөмү өттү. Курс ачылган жок.', '🧪 Тестовая оплата прошла. Курс не открыт.'),
    review: tr('Төлөмдү автор колго текшерет. Кайра төлөбөңүз.', 'Оплату проверит автор. Не платите повторно.'),
    slow: tr('Төлөм али ырастала элек. Акча кетсе, кайра төлөбөңүз: бир аздан кийин текшериңиз же авторго жазыңыз.', 'Оплата пока не подтверждена. Если деньги списались, не платите повторно: проверьте чуть позже или напишите автору.'),
    missing: tr('Бул заказ табылган жок. Акча кетсе, авторго жазыңыз.', 'Этот заказ не найден. Если деньги списались, напишите автору.'),
  }
  return (
    <div role="status" className="mx-auto mt-6 flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-bg-soft p-4 text-[15px]">
      <span className="min-w-0 flex-1 basis-52">{text[phase]}</span>
      {phase === 'slow' && (
        <button type="button" onClick={() => setRound((n) => n + 1)} className="min-h-10 rounded-md border border-line bg-surface px-4 text-[14px] font-semibold">
          {tr('Кайра текшерүү', 'Проверить ещё раз')}
        </button>
      )}
    </div>
  )
}
