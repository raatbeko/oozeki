// Гайддан кийинки 5 билдирүү (1, 3, 5, 8, 12-күн, 19:00 Бишкек). Supabase pg_cron чакырат: POST /api/telegram + x-drip-secret.
// Кимге кезек келгенин база айтат (tg_drip_claim): төлөгөндөр, «Жазбай кой» баскандар жана ботту жапкандар кирбейт.
import { adminClient } from './_supa.js'
import { BTN, offer, say, som } from './_bot.js'
import type { TgReply } from './_tg.js'

type Button = { text: string; callback_data: string } | { text: string; url: string }
const BUY: Button = { text: BTN.buy, callback_data: 'buy' }
const AUTHOR: Button = { text: '✍️ Авторго жазуу', url: 'https://t.me/+996707900536' }
const STOP: Button = { text: '🔕 Жазбай кой', callback_data: 'stop' }

/** Тексттерди автор бекиткен — сөзмө-сөз. Баасы тарифтен алынат. */
export const steps = (price: string): { text: string; buttons: Button[] }[] => [
  {
    text: `Кечээки тапшырманы байкап көрдүңүзбү?

Бүгүн дагы бир ыкма. Claude'га узун документ, келишим же PDF тиркеп, ушуну жазыңыз:

<code>Бул документти 5 сүйлөм менен түшүндүр. Анан мен үчүн маанилүү сандарды, мөөнөттөрдү жана этият боло турган жерлерди өзүнчө жаз.</code>

Жарым сааттык окуу бир нече мүнөткө кыскарат. Маанилүү жерлерин документтин өзүнөн текшерип коюңуз.`,
    buttons: [],
  },
  {
    text: `Көпчүлүк ЖИни чат катары гана колдонот. Чыныгы айырма агенттен башталат.

Чатка «сайт кантип жасалат?» десеңиз, түшүндүрүп берет.
Claude Code'го «мага портфолио сайт жаса» десеңиз, файлдарын түзүп, сайтты өзү жасайт.

Айтмакчы, сиз «БАШТОО» деп жазган рилсти да Claude Code монтаждаган: субтитр, сүрөттөр, анимация.

Код билүү шарт эмес. Бирок тапшырманы туура берүүнү үйрөнүү керек.`,
    buttons: [{ text: '📚 Муну кантип үйрөнөм?', callback_data: 'course' }],
  },
  {
    text: `Гайд баштоого жетет. Ал эми ЖИге чыныгы иш жасатууну үйрөнгүңүз келсе, менин жазылган видео курсум бар.

<b>Claude Code негиздери + монтаж</b>
• Claude'ду орнотуу жана туура тапшырма берүү
• Портфолио сайт жасап, интернетке чыгаруу
• Видеону Claude Code менен монтаждоо
• Даяр стилдер менен рилс жасоо

21 сабак, болжол менен 2 саат, кыргызча. Каалаган убакта көрөсүз.
Баасы ${price}. Төлөгөндөн кийин жабык топтун шилтемеси ушул жерге келет.`,
    buttons: [BUY],
  },
  {
    text: `Курс жөнүндө көп берилүүчү үч суроо:

<b>Программист эмесмин, түшүнөмбү?</b>
Ооба. Курс нөлдөн башталат, код жазуунун кереги жок. Компьютер керек болот.

<b>Убактым аз.</b>
Көпчүлүк сабак 2–8 мүнөт. Күнүнө бирден көрсөңүз, үч жумада бүтөсүз.

<b>Курстан тышкары эмне төлөйм?</b>
Claude Code үчүн Claude'дун акылуу жазылуусу керек, ал курстун баасына кирбейт. Ошону алдын ала эсепке алыңыз.

Башка сурооңуз болсо, мага түз жазыңыз.`,
    buttons: [BUY, AUTHOR],
  },
  {
    text: `Бул гайд боюнча акыркы билдирүүм.

Интернет чыкканда аны эрте түшүнгөндөр сайт, дүкөн, блог ачты. Азыр ЖИ менен да ошондой мүмкүнчүлүк бар.

Өз алдынча уланта берсеңиз, бир эле нерсени эстеңиз: күн сайын бир чыныгы ишиңизди ЖИге бериңиз.

Жол көрсөткөн курс керек болсо, ал ушул жерде турат.`,
    buttons: [BUY],
  },
]

/** Telegram'дын жообу → эмне жазабыз. Жооп такыр келбесе (тармак) — кеткен-кетпегени белгисиз, кайра жөнөтпөйбүз. */
export function outcome(r: TgReply): 'sent' | 'blocked' | 'retry' | 'failed' {
  if (r.ok) return 'sent'
  if (r.error_code === 403 || /chat not found|user is deactivated/i.test(r.description ?? '')) return 'blocked'
  if (r.error_code === 429 || (r.error_code ?? 0) >= 500) return 'retry'
  return 'failed'
}

const BATCH = 20 // Telegram: ~30 билдирүү/сек

/** Чакырууну база ырастайт: сыр Supabase Vault'та гана турат. */
export async function dripAllowed(secret: string): Promise<boolean> {
  const { data, error } = await adminClient().rpc('tg_drip_ok', { p_secret: secret })
  if (error) console.error('drip auth failed', error.code)
  return data === true
}

export async function runDrip(budgetMs = 40_000) {
  const db = adminClient()
  const total = { sent: 0, blocked: 0, retry: 0, failed: 0 }
  const o = await offer()
  if (!o) return total // сатыкта курс жок — чынжыр күтөт
  const list = steps(som(o.price))
  const until = Date.now() + budgetMs
  while (Date.now() < until) {
    const { data, error } = await db.rpc('tg_drip_claim', { p_limit: BATCH })
    if (error) throw new Error(`drip_claim_${error.code}`)
    const due = (data ?? []) as { telegram_id: number; step: number }[]
    await Promise.all(
      due.map(async ({ telegram_id, step }) => {
        const { text, buttons } = list[step - 1]
        const r = await say(telegram_id, text, { parse_mode: 'HTML', reply_markup: { inline_keyboard: [...buttons, STOP].map((b) => [b]) } })
        const result = outcome(r)
        total[result]++
        if (result === 'failed') console.error('drip not sent', step, r.error_code, r.description)
        const saved = await db.rpc('tg_drip_result', { p_tg: telegram_id, p_step: step, p_result: result })
        if (saved.error) console.error('drip result not saved', step, saved.error.code)
      }),
    )
    if (due.length < BATCH || total.retry) break // калганы 10 мүнөттөн кийинки чакырууда
    await new Promise((r) => setTimeout(r, 1100))
  }
  console.log('drip', JSON.stringify(total))
  return total
}
