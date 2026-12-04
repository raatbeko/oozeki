import { useEffect, useRef, useState } from 'react'
import { useLang, useTr } from '../i18n'
import { authedFetch, useAuth } from '../lib/auth'
import { navigate } from '../router'

export interface FinikBuy {
  buy: (courseId: string, level: number) => void
  busy: boolean
  err: string
}

/** «Сатып алуу» → дароо Finik'тин төлөм барагы. Кирбесе — Google, анан ушул курстун барагына кайтып, төлөм өзү башталат. */
export function useFinikBuy(): FinikBuy {
  const tr = useTr()
  const { lang } = useLang()
  const { session, signIn } = useAuth()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const buy = async (courseId: string, level: number) => {
    if (busy) return
    if (!session) {
      signIn(`/kurstar/${courseId}?buy=${level}`)
      return
    }
    setBusy(true)
    setErr('')
    try {
      const r = await authedFetch('/api/finik-pay', { method: 'POST', body: JSON.stringify({ course: courseId, level, lang }) })
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string }
      if (r.ok && j.url) {
        window.location.assign(j.url) // busy күйүк калат: барак алмашып жатат
        return
      }
      if (j.error === 'already_open') {
        navigate(`/kabinet/${courseId}`)
        return
      }
      setErr(
        j.error === 'receipt_pending'
          ? tr('Сиздин чегиңиз текшерилип жатат. Кайра төлөбөңүз.', 'Ваш чек уже на проверке. Не платите повторно.')
          : j.error === 'rate_limited'
            ? tr('Өтө көп аракет. 10 мүнөттөн кийин кайра басыңыз.', 'Слишком много попыток. Попробуйте через 10 минут.')
            : j.error === 'test_mode' || j.error === 'not_configured'
              ? tr('Онлайн-төлөм жакында ачылат.', 'Онлайн-оплата скоро откроется.')
              : tr('Төлөм азыр ачылган жок. Бир аздан кийин кайра басыңыз.', 'Оплата сейчас не открылась. Попробуйте чуть позже.'),
      )
    } catch {
      setErr(tr('Байланыш жок. Интернетти текшериңиз.', 'Нет связи. Проверьте интернет.'))
    }
    setBusy(false)
  }

  return { buy, busy, err }
}

type Phase = 'checking' | 'paid' | 'test' | 'review' | 'slow' | 'missing'

/** Finik'тен кайткандан кийин: абалды серверден сурайт. Кайтып келүү өзү төлөм өттү дегенди билдирбейт. */
export function FinikReturn({ order, onPaid, owned = false }: { order: string; onPaid: () => void; owned?: boolean }) {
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

  // Аяктаганда дарегинен ?finik алынат: баракты жаңыртканда кайра текшерилбесин
  useEffect(() => {
    if (phase === 'paid' || phase === 'test' || phase === 'missing') history.replaceState(history.state, '', window.location.pathname)
  }, [phase])
  // Заказ башка аккаунтка таандык, бирок курс бул аккаунтта ачык — коркутуучу кабар керек эмес
  if (phase === 'missing' && owned) return null

  const text: Record<Phase, string> = {
    checking: tr('⏳ Төлөм текшерилип жатат…', '⏳ Проверяем оплату…'),
    paid: tr('🎉 Төлөм ырасталды, курс ачылды!', '🎉 Оплата подтверждена, курс открыт!'),
    test: tr('🧪 Сыноо төлөмү өттү. Курс ачылган жок.', '🧪 Тестовая оплата прошла. Курс не открыт.'),
    review: tr('Төлөмдү автор колго текшерет. Кайра төлөбөңүз.', 'Оплату проверит автор. Не платите повторно.'),
    slow: tr('Төлөм али ырастала элек. Акча кетсе, кайра төлөбөңүз: бир аздан кийин текшериңиз же авторго жазыңыз.', 'Оплата пока не подтверждена. Если деньги списались, не платите повторно: проверьте чуть позже или напишите автору.'),
    missing: tr('Бул заказ сиздин аккаунтта табылган жок. Башка Google аккаунт менен төлөгөн болсоңуз, ошол аккаунт менен кириңиз. Акча кетсе, авторго жазыңыз.', 'Этот заказ не найден в вашем аккаунте. Если вы платили из другого Google-аккаунта, войдите в него. Если деньги списались, напишите автору.'),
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
