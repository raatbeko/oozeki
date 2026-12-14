// POST /api/finik-callback — Finik ийгиликтүү төлөм жөнүндө кабарлайт.
// Курсту ушул гана ачат (браузердин кайтып келиши эмес). Жооп 200 болмоюнча Finik кайра жиберет.
import { waitUntil } from '@vercel/functions'
import { adminClient, json, notifyAdmin } from './_supa.js'
import { sendPaidInvite } from './_bot.js'
import { finikConfig, handleWebhook, type SettleResult } from './_finik.js'

const MESSAGES: Partial<Record<string, string>> = {
  granted: '✅ Finik: төлөм келди, курс ачылды',
  test_ok: '🧪 Finik (сыноо): төлөм өттү, курс ачылган жок',
  already_open: '⚠️ Finik: төлөм келди, бирок бул тариф мурунтан ачык. Акчаны кайтаруу керекпи — текшериңиз',
  double_paid: '⚠️ Finik: бир заказ эки жолу төлөндү. Акчаны кайтаруу керек окшойт',
  amount_mismatch: '⚠️ Finik: сумма туура келген жок, курс ачылган жок',
  account_missing: '⚠️ Finik: кабарда эсептин номери жок, курс ачылган жок. Кабинеттен текшериңиз',
  unknown_order: '⚠️ Finik: белгисиз заказ үчүн төлөм келди',
}

const clean = (v: unknown, max = 60) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

/** Админге: ким, кайсы курс, канча сом. Маалымат табылбаса да кабар кетет. */
async function notifyBuyer(text: string, orderId: string, amount: number): Promise<void> {
  let who = ''
  let what = ''
  try {
    const db = adminClient()
    const { data: o } = await db.from('finik_orders').select('user_id,course_id').eq('id', orderId).maybeSingle()
    if (o) {
      const [prof, course] = await Promise.all([
        db.from('profiles').select('full_name,email').eq('id', o.user_id).maybeSingle(),
        db.from('courses').select('title_ky').eq('id', o.course_id).maybeSingle(),
      ])
      who = clean(prof.data?.full_name || prof.data?.email)
      what = clean(course.data?.title_ky || o.course_id)
    }
  } catch {
    /* кабар баары бир кетет */
  }
  await notifyAdmin(
    `${text}
` + (who ? `👤 ${who}
` : '') + (what ? `📚 ${what}
` : '') + `💰 ${amount} сом · заказ ${orderId.slice(0, 8)}
https://oozeki.app/bashkaruu-7q4k`,
  )
}

export async function POST(request: Request): Promise<Response> {
  const cfg = finikConfig()
  try {
    const r = await handleWebhook(cfg, await request.text(), request.headers, async (env, ev) => {
      const { data, error } = await adminClient().rpc('finik_settle', {
        p_env: env,
        p_event: ev.eventId,
        p_txn: ev.transactionId,
        p_order: ev.orderId,
        p_amount: ev.amount,
        p_account_ok: ev.accountId === cfg?.accountId,
      })
      if (error) throw new Error(`settle_${error.code}`)
      return data as SettleResult
    })
    // Логго ачкыч, кол тамга жана толук дене жазылбайт
    console.log('finik webhook', r.status, r.result, r.event?.orderId ?? '')
    const text = MESSAGES[r.result]
    if (text && r.event) waitUntil(notifyBuyer(text, r.event.orderId, r.event.amount))
    if (r.result === 'granted' && r.event) waitUntil(sendPaidInvite(r.event.orderId))
    return json(r.status, r.status === 200 ? { ok: true } : { error: r.result })
  } catch (e) {
    console.error('finik webhook failed', e instanceof Error ? e.message : 'unknown')
    return json(500, { error: 'retry' }) // база иштебесе — Finik кайра жиберет
  }
}
