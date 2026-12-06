import { useEffect, useState } from 'react'
import { useTitle } from '../router'
import { Tunduk } from '../components/Tunduk'
import { authedFetch, useAuth } from '../lib/auth'
import { useTr } from '../i18n'

/* OAuth: Claude (же башка MCP кардары) oozeki аккаунтуна кирүүнү сурайт → «Уруксат берүү». api/oauth.ts */
export function OAuthAuthorize() {
  const tr = useTr()
  useTitle(tr('Claude\'го уруксат берүү', 'Разрешить доступ Claude'))
  const { ready, session, profile, signIn } = useAuth()
  const q = new URLSearchParams(window.location.search)
  const clientId = q.get('client_id') ?? ''
  const redirect = q.get('redirect_uri') ?? ''
  const state = q.get('state')
  const [client, setClient] = useState<{ name: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (q.get('response_type') !== 'code') return setError(tr('Туура эмес суроо (response_type).', 'Неверный запрос (response_type).'))
    if (q.get('code_challenge_method') !== 'S256' || !q.get('code_challenge')) return setError(tr('PKCE жок — суроо туура эмес.', 'Нет PKCE — неверный запрос.'))
    fetch(`/api/oauth?op=client&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirect)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { name: string }) => setClient(j))
      .catch(() => setError(tr('Бул кардар катталган эмес же шилтеме туура эмес. Claude\'дон коннекторду кайра кошуп көр.', 'Клиент не зарегистрирован или ссылка неверна. Попробуй заново добавить коннектор в Claude.')))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const back = (params: Record<string, string>) => {
    const u = new URL(redirect)
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
    if (state !== null) u.searchParams.set('state', state)
    window.location.assign(u.toString())
  }

  const approve = async () => {
    setBusy(true)
    const r = await authedFetch('/api/oauth?op=approve', {
      method: 'POST',
      body: JSON.stringify({
        client_id: clientId,
        redirect_uri: redirect,
        code_challenge: q.get('code_challenge'),
        code_challenge_method: q.get('code_challenge_method'),
        state,
      }),
    })
    const j = (await r.json().catch(() => ({}))) as { redirect?: string }
    if (r.ok && j.redirect) window.location.assign(j.redirect)
    else {
      setBusy(false)
      setError(tr('Уруксат берүү ишке ашкан жок. Кайра аракет кыл.', 'Не получилось. Попробуй ещё раз.'))
    }
  }

  const card = 'mx-auto mt-16 max-w-md rounded-2xl border border-line bg-surface p-7 text-center'
  const btn = 'inline-flex min-h-12 w-full items-center justify-center rounded-xl px-5 text-[16px] font-semibold transition-colors'

  return (
    <main className="px-4">
      <div className={card}>
        <Tunduk size={44} className="mx-auto text-accent" />
        {error ? (
          <p className="mt-5 text-[15px] leading-relaxed text-ink-muted">{error}</p>
        ) : !ready || !client ? (
          <p className="mt-5 text-ink-muted">…</p>
        ) : !session ? (
          <>
            <h1 className="mt-5 font-serif text-[26px] leading-tight font-bold">{tr('oozeki аккаунту менен кир', 'Войди в аккаунт oozeki')}</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
              {tr(
                `«${client.name}» oozeki.app'тын MCP серверине туташканы жатат. Адегенде сайтка кир.`,
                `«${client.name}» подключается к MCP-серверу oozeki.app. Сначала войди на сайт.`,
              )}
            </p>
            <button type="button" onClick={() => signIn(window.location.pathname + window.location.search)} className={`${btn} mt-6 bg-accent text-white hover:bg-accent/90`}>
              {tr('Google менен кирүү', 'Войти через Google')}
            </button>
          </>
        ) : (
          <>
            <h1 className="mt-5 font-serif text-[26px] leading-tight font-bold">{tr('Уруксат бересиңби?', 'Разрешить доступ?')}</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
              {tr(
                `«${client.name}» сенин аккаунтуң (${profile?.email ?? session.user.email ?? ''}) аркылуу курстун программасын, сабактардын сүрөттөмөсүн жана таймкоддорун окуй алат. Төлөм жана жеке маалыматтарга кире албайт.`,
                `«${client.name}» сможет через твой аккаунт (${profile?.email ?? session.user.email ?? ''}) читать программу курса, описания и таймкоды уроков. Доступа к оплатам и личным данным нет.`,
              )}
            </p>
            <button type="button" disabled={busy} onClick={approve} className={`${btn} mt-6 bg-accent text-white hover:bg-accent/90 disabled:opacity-60`}>
              {tr('Уруксат берүү', 'Разрешить')}
            </button>
            <button type="button" disabled={busy} onClick={() => back({ error: 'access_denied' })} className={`${btn} mt-2 text-ink-muted hover:text-ink`}>
              {tr('Жокко чыгаруу', 'Отмена')}
            </button>
          </>
        )}
      </div>
    </main>
  )
}
