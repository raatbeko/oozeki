import type { ReactNode } from 'react'
import { Link } from '../router'
import { site } from '../content/site'
import { InstagramIcon, TelegramIcon, WhatsAppIcon } from './Logos'
import { Tunduk } from './Tunduk'
import { useLang, useTr } from '../i18n'
import { MoreMenu, UserMenu, useMoreNav } from './Menus'
import { useAuth } from '../lib/auth'
import { ADMIN_PATH } from '../lib/paths'

export function useNav() {
  const tr = useTr()
  return [
    { href: '/start', label: tr('Баштоо', 'Начать') },
    { href: '/ji', label: tr('ЖИ эмне кылат', 'Что умеет ИИ') },
    { href: '/guides', label: tr('Гайддар', 'Гайды') },
    { href: '/prompts', label: tr('Промпттор', 'Промпты') },
    { href: '/sozduk', label: tr('Сөздүк', 'Словарь') },
  ]
}

function LangSwitch() {
  const { lang, setLang } = useLang()
  const btn = (l: 'ky' | 'ru', label: string) => (
    <button
      type="button"
      onClick={() => setLang(l)}
      aria-pressed={lang === l}
      className={`min-h-8 rounded-full px-2.5 text-[12.5px] font-semibold transition-colors ${
        lang === l ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-ink-muted hover:text-ink'
      }`}
    >
      {label}
    </button>
  )
  return (
    <div className="flex items-center rounded-full border border-line bg-bg-soft p-0.5" role="group" aria-label="Тил / Язык">
      {btn('ky', 'КР')}
      {btn('ru', 'РУ')}
    </div>
  )
}

const pill = (active: boolean) =>
  `inline-flex min-h-10 shrink-0 items-center rounded-full px-3.5 text-[14px] font-medium transition-colors ${
    active ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-ink-muted hover:text-ink'
  }`

export function Header({ path }: { path: string }) {
  const tr = useTr()
  const { profile } = useAuth()
  const isActive = (href: string) => path === href || path.startsWith(href + '/')
  const main = [
    { href: '/guides', label: tr('Гайддар', 'Гайды') },
    { href: '/prompts', label: tr('Промпттор', 'Промпты') },
  ]
  const moreActive = useMoreNav().some((n) => isActive(n.href))
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2.5" aria-label={tr('Башкы бет', 'Главная')}>
          <Tunduk size={30} className="text-accent" />
          <span className="hidden font-serif text-[22px] font-bold tracking-tight sm:inline">{tr('ИИ кыргызча', 'ИИ по-кыргызски')}</span>
        </Link>
        <nav aria-label={tr('Негизги меню', 'Главное меню')} className="ml-auto hidden items-center gap-1 rounded-full bg-bg-soft p-1 md:flex">
          {main.map((n) => (
            <Link key={n.href} href={n.href} aria-current={isActive(n.href) ? 'page' : undefined} className={pill(isActive(n.href))}>
              {n.label}
            </Link>
          ))}
          <Link
            href="/kurstar"
            aria-current={isActive('/kurstar') || isActive('/kabinet') ? 'page' : undefined}
            className="inline-flex min-h-10 shrink-0 items-center rounded-full bg-accent px-4 text-[14px] font-semibold text-white transition hover:brightness-110"
          >
            {tr('Курстар', 'Курсы')}
          </Link>
          <MoreMenu active={moreActive} className={`${pill(moreActive)} cursor-pointer`} />
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-2">
          {profile?.is_admin && (
            <Link
              href={ADMIN_PATH}
              aria-current={path === ADMIN_PATH ? 'page' : undefined}
              title="Башкаруу панели"
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-accent/50 bg-accent/10 px-3 text-[13px] font-semibold text-accent transition hover:bg-accent/20"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 5h7v7H4zM13 5h7v4h-7zM13 11h7v8h-7zM4 14h7v5H4z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              </svg>
              <span className="hidden sm:inline">Башкаруу</span>
            </Link>
          )}
          <LangSwitch />
          <UserMenu />
        </div>
      </div>
    </header>
  )
}

export function SocialButtons() {
  const base = 'inline-flex min-h-12 items-center gap-2.5 rounded-full px-5 font-semibold transition-colors'
  const ghost = `${base} border border-line bg-surface hover:border-accent/50`
  return (
    <div className="flex flex-wrap gap-3">
      <a href={site.instagram} target="_blank" rel="noopener" className={`${base} bg-accent text-white hover:brightness-110`}>
        <InstagramIcon /> @{site.handle}
      </a>
      <a href={site.telegram} target="_blank" rel="noopener" className={ghost}>
        <TelegramIcon /> Telegram
      </a>
      <a href={site.whatsapp} target="_blank" rel="noopener" className={ghost}>
        <WhatsAppIcon /> WhatsApp
      </a>
    </div>
  )
}

export function Footer() {
  const tr = useTr()
  const nav = useNav()
  return (
    <footer className="relative mt-28 border-t border-line bg-bg-soft/70">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr]">
        <div>
          <div className="flex items-center gap-3">
            <Tunduk size={34} className="text-accent" />
            <p className="font-serif text-3xl font-bold tracking-tight">{tr('ИИ кыргызча', 'ИИ по-кыргызски')}</p>
          </div>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-ink-muted">
            {tr(
              "Жасалма интеллект эмне кыла алат жана аны кантип колдонуш керек — кыргызча, жөнөкөй сөз менен. Жаңы гайддар адегенде Instagram'да чыгат.",
              'Что умеет искусственный интеллект и как им пользоваться — простыми словами. Новые гайды сначала выходят в Instagram.',
            )}
          </p>
          <div className="mt-6">
            <SocialButtons />
          </div>
        </div>
        <div className="grid content-start gap-1 text-[15px]">
          {[{ href: '/', label: tr('Башкы бет', 'Главная') }, ...nav, { href: '/konsultaciya', label: 'Консультация' }].map((n) => (
            <Link key={n.href} href={n.href} className="min-h-10 content-center text-ink-muted hover:text-accent">
              {n.label}
            </Link>
          ))}
          <p className="mt-4 text-[13px] leading-relaxed text-ink-muted/80">
            {tr(
              `Баалар жана интерфейс ${site.checked} текшерилди. Claude жана ChatGPT тез жаңыланат — бир аз башкача болушу мүмкүн. Скриншоттор — орусча интерфейстин макети.`,
              `Цены и интерфейс проверены ${site.checked}. Claude и ChatGPT быстро обновляются — что-то может немного отличаться. Скриншоты — макет русского интерфейса.`,
            )}
          </p>
        </div>
      </div>
    </footer>
  )
}

export function PageHead({ kicker, title, children }: { kicker: string; title: string; children?: ReactNode }) {
  return (
    <header className="max-w-3xl">
      <p className="text-[13px] font-semibold tracking-[0.18em] text-accent uppercase">{kicker}</p>
      <h1 className="mt-3 font-serif text-[clamp(2.4rem,6vw,3.75rem)] leading-[1.05] font-bold tracking-tight text-balance">{title}</h1>
      {children && <div className="mt-4 text-[17px] leading-relaxed text-ink-muted">{children}</div>}
    </header>
  )
}
