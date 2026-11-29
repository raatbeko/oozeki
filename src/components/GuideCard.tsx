import type { Guide } from '../content/guides'
import { useContent } from '../content/useContent'
import { useTr } from '../i18n'
import { Link } from '../router'

/** Гайддын кадамдарынын саны + убакыт: «8 шаг · 5 мүнөт» */
export function useGuideMeta(guide: Guide) {
  const tr = useTr()
  const n = guide.steps.length
  const ruSteps = n % 10 === 1 && n % 100 !== 11 ? 'шаг' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'шага' : 'шагов'
  return `${n} ${tr('шаг', ruSteps)} · ${guide.time}`
}

/**
 * Гайддын карточкасы (минималдуу): мукаба 16:9, тема бейджи + мета, аталыш, сыпаттама.
 * Рамка жана «Окуу» баскычы жок — бүт карточка шилтеме.
 */
export function GuideCard({ guide }: { guide: Guide }) {
  const { topics } = useContent()
  const t = topics[guide.topic]
  const meta = useGuideMeta(guide)
  return (
    <Link href={`/guides/${guide.slug}`} className="group flex flex-col">
      <div className="aspect-video overflow-hidden rounded-lg bg-bg-soft">
        <img src={guide.cover} alt="" loading="lazy" decoding="async" className="size-full object-cover transition-transform duration-[900ms] group-hover:scale-[1.02]" />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="rounded bg-accent-soft px-2 py-1 text-[12px] font-semibold tracking-wide text-accent uppercase">{t.label}</span>
        <span className="text-[13px] text-ink-muted">{meta}</span>
      </div>
      <h3 className="mt-2.5 font-serif text-[22px] leading-snug font-bold text-balance transition-colors group-hover:text-accent">{guide.title}</h3>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{guide.short}</p>
    </Link>
  )
}
