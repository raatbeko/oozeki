import { Link } from '../router'
import { useLang, useTr } from '../i18n'
import { canOpen, fmtDur, groupModule, lessonSec, type Lesson, type Module } from '../lib/courses'

/* Курстун программасы: МОДУЛЬ 1: АТАЛЫШЫ → ▶ 1.1 видео, 📄 үй тапшырма, «Кошумча сабактар». */

export function PlayIcon({ className = '' }: { className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M10 8.5v7l5.5-3.5z" fill="currentColor" />
    </svg>
  )
}
export function DocIcon({ className = '' }: { className?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <rect x="4.5" y="3.5" width="15" height="17" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 8.5h8M8 12h8M8 15.5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}
function LockIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0 text-ink-muted">
      <rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  )
}

export const kindIcon = (l: Lesson, className = '') => (l.kind === 'homework' ? <DocIcon className={className} /> : <PlayIcon className={className} />)

/** «4 видео · 17 мүн» */
export function moduleMeta(m: Module, tr: (ky: string, ru: string) => string) {
  const videos = m.lessons.filter((l) => l.kind === 'video' && !l.section)
  const sec = m.lessons.reduce((s, l) => s + lessonSec(l), 0)
  const parts = [`${videos.length} ${tr('видео', 'видео')}`]
  if (sec) parts.push(`${Math.max(1, Math.round(sec / 60))} ${tr('мүн', 'мин')}`)
  return parts.join(' · ')
}

export const lessonLabel = (l: Lesson, num: string | null, tt: (ky: string, ru: string) => string) => `${num ? `${num}  ` : ''}${tt(l.title_ky, l.title_ru)}`

export function ProgramList({
  courseId,
  modules,
  level,
  done,
  current,
}: {
  courseId: string
  modules: Module[]
  level: number
  done?: Set<string>
  current?: string
}) {
  const tr = useTr()
  const { lang } = useLang()
  const tt = (ky: string, ru: string) => (lang === 'ru' ? ru : ky)
  return (
    <div className="grid gap-9">
      {modules.map((m, i) => {
        const finished = done ? m.lessons.filter((l) => done.has(l.id)).length : 0
        return (
          <section key={m.id} aria-labelledby={`mod-${m.id}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 id={`mod-${m.id}`} className="text-[17px] leading-snug font-bold tracking-wide uppercase sm:text-[19px]">
                {tr('Модуль', 'Модуль')} {i + 1}: {tt(m.title_ky, m.title_ru)}
              </h3>
              <span className="text-[13px] text-ink-muted">
                {done && m.lessons.length > 0 ? `${finished} / ${m.lessons.length} · ` : ''}
                {moduleMeta(m, tr)}
              </span>
            </div>
            {done && m.lessons.length > 0 && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg-soft" aria-hidden="true">
                <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(finished / m.lessons.length) * 100}%` }} />
              </div>
            )}
            {m.lessons.length === 0 ? (
              <p className="mt-3 text-[14px] text-ink-muted">{tr('Видеолор даярдалып жатат', 'Видео готовятся')}</p>
            ) : (
              groupModule(m, i).map((g) => (
                <div key={g.section ?? '_'} className={g.section ? 'mt-4' : 'mt-2'}>
                  {g.section && <p className="mb-1 text-[13px] font-bold">{g.section}</p>}
                  <ul className="grid">
                    {g.items.map(({ lesson: l, num }) => {
                      const open = canOpen(m, l, level)
                      const isDone = done?.has(l.id)
                      const sec = lessonSec(l)
                      const inner = (
                        <>
                          <span className={isDone ? 'text-accent' : open ? 'text-ink-muted group-hover:text-accent' : 'text-ink-muted/60'}>
                            {isDone ? <span className="grid size-[18px] place-items-center text-[14px] font-bold">✓</span> : kindIcon(l)}
                          </span>
                          <span className="min-w-0 flex-1">
                            {num && <span className="mr-2 tabular-nums text-ink-muted">{num}</span>}
                            {tt(l.title_ky, l.title_ru)}
                          </span>
                          {sec > 0 && <span className="shrink-0 text-[13px] tabular-nums text-ink-muted">{fmtDur(sec)}</span>}
                          {!open && <LockIcon />}
                        </>
                      )
                      const cls = 'group flex min-h-11 items-center gap-3 py-2 text-[15px] leading-snug'
                      const color = l.id === current ? 'font-semibold text-ink' : 'text-ink-muted hover:text-ink'
                      return (
                        <li key={l.id}>
                          {open ? (
                            <Link href={`/kabinet/${courseId}/${l.id}`} aria-current={l.id === current ? 'page' : undefined} className={`${cls} ${color}`}>
                              {inner}
                            </Link>
                          ) : (
                            <div className={`${cls} text-ink-muted`}>{inner}</div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))
            )}
          </section>
        )
      })}
    </div>
  )
}
