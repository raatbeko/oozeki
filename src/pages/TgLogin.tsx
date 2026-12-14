import { useEffect, useState } from 'react'
import { PageHead } from '../components/Layout'
import { useTr } from '../i18n'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Link, navigate, useTitle } from '../router'

/** /tg#<код> — боттон келген бир жолку кирүү. Баскыч менен гана: шилтемени алдын ала ачкан программа кодду күйгүзбөсүн. */
export function TgLogin() {
  const tr = useTr()
  const { session } = useAuth()
  const [code] = useState(() => window.location.hash.slice(1))
  const [busy, setBusy] = useState(false)
  const [bad, setBad] = useState(!/^[\w-]{20,200}$/.test(code))
  useTitle(tr('Сайтка кирүү', 'Вход на сайт'))
  useEffect(() => {
    if (window.location.hash) history.replaceState(history.state, '', window.location.pathname)
  }, [])

  const enter = async () => {
    if (!supabase || busy) return
    setBusy(true)
    const { error } = await supabase.auth.verifyOtp({ token_hash: code, type: 'magiclink' })
    if (error) {
      setBad(true)
      setBusy(false)
    } else navigate('/kabinet')
  }

  return (
    <main className="mx-auto max-w-xl px-4 pt-6 pb-20 sm:px-6 md:pt-10">
      <PageHead kicker="Telegram" title={tr('Сайтка кирүү', 'Вход на сайт')} />
      {bad ? (
        <p role="alert" className="mt-6 text-[16px]">
          {tr('Шилтеме эскирген. Ботко кайтып, «Сайттан көрүү» баскычын кайра басыңыз.', 'Ссылка устарела. Вернитесь в бот и снова нажмите «Сайттан көрүү».')}
        </p>
      ) : (
        <>
          <p className="mt-6 text-[16px] text-ink-muted">
            {session
              ? tr('Азыркы аккаунттан чыгып, боттон сатып алган аккаунтуңузга киресиз.', 'Вы выйдете из текущего аккаунта и войдёте в тот, с которого купили курс в боте.')
              : tr('Боттон сатып алган курсуңуз ушул жерде ачылат.', 'Здесь откроется курс, который вы купили в боте.')}
          </p>
          <button type="button" disabled={busy} onClick={enter} className="mt-6 inline-flex min-h-12 items-center rounded-md bg-accent px-7 font-semibold text-white disabled:opacity-60">
            {busy ? tr('Кирип жатат…', 'Входим…') : tr('Кирүү', 'Войти')}
          </button>
        </>
      )}
      <p className="mt-8">
        <Link href="/kabinet" className="text-accent underline">
          {tr('Кабинет', 'Кабинет')}
        </Link>
      </p>
    </main>
  )
}
