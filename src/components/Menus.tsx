import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, navigate } from '../router'
import { site } from '../content/site'
import { InstagramIcon } from './Logos'
import { useTheme } from '../theme'
import { useTr } from '../i18n'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { ADMIN_PATH } from '../lib/paths'
import { usePaid } from '../lib/usePaid'

/** «Дагы» тизмеси — шапкада жана телефондун ылдыйкы панелинде бирдей. */
export function useMoreNav() {
  const tr = useTr()
  return [
    { href: '/start', label: tr('Баштоо', 'Начать'), note: tr('ЖИ менен биринчи кадам', 'Первый шаг с ИИ') },
    { href: '/ji', label: tr('ЖИ эмне кыла алат', 'Что умеет ИИ'), note: tr('Мүмкүнчүлүктөр', 'Возможности') },
    { href: '/sozduk', label: tr('Сөздүк', 'Словарь'), note: tr('Терминдер жөнөкөй тил менен', 'Термины простыми словами') },
    { href: '/reels-template', label: 'Reels Template', note: tr('Бекер проект', 'Бесплатный проект') },
    { href: '/konsultaciya', label: tr('Консультация', 'Консультация'), note: tr('Жеке сабак', 'Личное занятие') },
  ]
}

/** Сыртын басса же Esc — жабылат. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])
  return ref
}

const panel = 'absolute right-0 top-[calc(100%+8px)] z-50 w-72 rounded-2xl border border-line bg-surface p-1.5'
const row = 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors hover:bg-bg-soft'

export function MoreMenu({ active, className }: { active: boolean; className: string }) {
  const tr = useTr()
  const items = useMoreNav()
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)} className={className} data-active={active || undefined}>
        {tr('Дагы', 'Ещё')}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" className={`ml-1 transition-transform ${open ? 'rotate-180' : ''}`}>
          <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div role="menu" className={panel}>
          {items.map((n) => (
            <Link key={n.href} href={n.href} role="menuitem" onClick={() => setOpen(false)} className={`${row} flex-col items-start! justify-center gap-0! py-2`}>
              <span className="font-semibold">{n.label}</span>
              <span className="text-[13px] text-ink-muted">{n.note}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

function UserIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function ThemeRow() {
  const [theme, setTheme] = useTheme()
  const tr = useTr()
  const dark = theme === 'dark'
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={dark} onClick={() => setTheme(dark ? 'light' : 'dark')} className={row}>
      <span className="grid size-7 place-items-center text-ink-muted">{dark ? '☀︎' : '☾'}</span>
      {dark ? tr('Жарык тема', 'Светлая тема') : tr('Караңгы тема', 'Тёмная тема')}
    </button>
  )
}

/** Аватар / кирүү баскычы жана анын менюсу: кабинет, тема, музыка, Instagram, чыгуу. */
export function UserMenu() {
  const tr = useTr()
  const { session, profile, signIn, signOut } = useAuth()
  const paid = usePaid()
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const ref = useDismiss(open, close)
  const avatar = profile?.avatar_url ?? (session?.user.user_metadata?.avatar_url as string | undefined)
  const name = profile?.full_name ?? (session?.user.user_metadata?.full_name as string | undefined)

  const Item = ({ href, onClick, children }: { href?: string; onClick?: () => void; children: ReactNode }) =>
    href ? (
      <Link href={href} role="menuitem" onClick={close} className={row}>
        {children}
      </Link>
    ) : (
      <button type="button" role="menuitem" onClick={() => (close(), onClick?.())} className={row}>
        {children}
      </button>
    )

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={session ? tr('Аккаунт', 'Аккаунт') : tr('Меню', 'Меню')}
        onClick={() => setOpen((v) => !v)}
        className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-bg-soft text-ink-muted transition-colors hover:text-ink"
      >
        {session && avatar ? <img src={avatar} alt="" className="size-full object-cover" referrerPolicy="no-referrer" /> : <UserIcon />}
      </button>
      {open && (
        <div role="menu" className={panel}>
          {supabase &&
            (session ? (
              <>
                {name && <p className="truncate px-3 pt-2 pb-1 text-[13px] text-ink-muted">{name}</p>}
                <Item href="/kabinet">
                  <span className="grid size-7 place-items-center text-ink-muted">
                    <UserIcon />
                  </span>
                  {tr('Кабинет', 'Кабинет')}
                </Item>
                {paid && (
                  <Item href="/connect">
                    <span className="grid size-7 place-items-center text-ink-muted">🔌</span>
                    {tr("Claude'го туташтыруу", 'Подключить Claude')}
                  </Item>
                )}
                {profile?.is_admin && (
                  <Item href={ADMIN_PATH}>
                    <span className="grid size-7 place-items-center text-ink-muted">⚙︎</span>
                    {tr('Админка', 'Админка')}
                  </Item>
                )}
              </>
            ) : (
              <Item onClick={() => signIn()}>
                <span className="grid size-7 place-items-center text-ink-muted">
                  <UserIcon />
                </span>
                <span className="font-semibold">{tr('Google менен кирүү', 'Войти через Google')}</span>
              </Item>
            ))}
          {supabase && <div className="my-1 h-px bg-line" />}
          <ThemeRow />
          <a href={site.instagram} target="_blank" rel="noopener" role="menuitem" onClick={close} className={row}>
            <span className="grid size-7 place-items-center text-ink-muted">
              <InstagramIcon size={17} />
            </span>
            Instagram
          </a>
          {session && (
            <>
              <div className="my-1 h-px bg-line" />
              <Item onClick={() => signOut().then(() => navigate('/'))}>
                <span className="grid size-7 place-items-center text-ink-muted">↩</span>
                {tr('Чыгуу', 'Выйти')}
              </Item>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Телефон: ылдыйкы панель ───────────────────────────── */
const icons = {
  guides: (
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15ZM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
  ),
  prompts: <path d="M4 5h16v11H9l-5 4V5ZM8 9h8M8 12h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />,
  courses: <path d="m2 9 10-5 10 5-10 5L2 9Zm4 2.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5M22 9v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.8" fill="currentColor" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      <circle cx="19" cy="12" r="1.8" fill="currentColor" />
    </>
  ),
}

export function BottomBar({ path }: { path: string }) {
  const tr = useTr()
  const more = useMoreNav()
  const [open, setOpen] = useState(false)
  const isActive = (href: string) => path === href || path.startsWith(href + '/')
  const moreActive = more.some((n) => isActive(n.href))
  useEffect(() => setOpen(false), [path])

  const tab = (active: boolean) =>
    `-mt-px flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 border-t-2 text-[11.5px] font-semibold transition-colors ${active ? 'border-accent text-accent' : 'border-transparent text-ink-muted'}`
  const Icon = ({ d }: { d: ReactNode }) => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {d}
    </svg>
  )

  return (
    <>
      {open && (
        <>
          <div className="fixed inset-0 z-[46] bg-black/40 md:hidden" onClick={() => setOpen(false)} aria-hidden="true" />
          <div role="menu" className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-[47] rounded-t-[12px] border-t border-line bg-surface p-3 pb-4 md:hidden">
            {more.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                role="menuitem"
                aria-current={isActive(n.href) ? 'page' : undefined}
                className={`flex min-h-13 flex-col justify-center rounded-xl px-4 ${isActive(n.href) ? 'bg-bg-soft' : ''}`}
              >
                <span className="text-[16px] font-semibold">{n.label}</span>
                <span className="text-[13px] text-ink-muted">{n.note}</span>
              </Link>
            ))}
          </div>
        </>
      )}
      <nav
        aria-label={tr('Негизги меню', 'Главное меню')}
        className="fixed inset-x-0 bottom-0 z-[48] flex border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <Link href="/guides" aria-current={isActive('/guides') ? 'page' : undefined} className={tab(isActive('/guides'))}>
          <Icon d={icons.guides} />
          {tr('Гайддар', 'Гайды')}
        </Link>
        <Link href="/prompts" aria-current={isActive('/prompts') ? 'page' : undefined} className={tab(isActive('/prompts'))}>
          <Icon d={icons.prompts} />
          {tr('Промпттор', 'Промпты')}
        </Link>
        <Link href="/kurstar" aria-current={isActive('/kurstar') || isActive('/kabinet') ? 'page' : undefined} className={tab(isActive('/kurstar') || isActive('/kabinet'))}>
          <Icon d={icons.courses} />
          {tr('Курстар', 'Курсы')}
        </Link>
        <button type="button" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)} className={tab(open || moreActive)}>
          <Icon d={icons.more} />
          {tr('Дагы', 'Ещё')}
        </button>
      </nav>
    </>
  )
}
