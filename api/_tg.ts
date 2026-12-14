// Курстун Telegram-боту: жалпы жардамчылар (api/telegram.ts жана api/admin.ts колдонот).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

/** Өзүнчө бот болбосо — кабар жөнөткөн ошол эле бот. */
export const tgToken = () => process.env.TELEGRAM_COURSE_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || ''

/** Webhook'тун жашыруун белгиси: токенден чыгарылат, өзүнчө сакталбайт. */
export const tgSecret = () => createHash('sha256').update(`oozeki-tg:${tgToken()}`).digest('hex').slice(0, 48)

export type TgReply<T = unknown> = { ok: boolean; result?: T; description?: string; error_code?: number }

export async function tg<T = unknown>(method: string, body: Record<string, unknown>): Promise<TgReply<T>> {
  const token = tgToken()
  if (!token) return { ok: false, description: 'no_token' }
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    })
    return (await r.json()) as TgReply<T>
  } catch (e) {
    return { ok: false, description: e instanceof Error ? e.message : 'network' }
  }
}

/** Каналдан чыгарып салуу (кийин кайра арыз бере алсын — ошондуктан дароо unban). */
export async function tgKick(chatId: number, telegramId: number) {
  const ban = await tg('banChatMember', { chat_id: chatId, user_id: telegramId, revoke_messages: false })
  if (ban.ok) await tg('unbanChatMember', { chat_id: chatId, user_id: telegramId, only_if_banned: true })
  return ban.ok
}

export interface TgUser {
  id: number
  username?: string
  first_name?: string
  last_name?: string
}

/** Мини-колдонмонун initData'сы: кол тамга туура жана 24 сааттан эски эмес болсо — колдонуучу, болбосо null. */
export function verifyInitData(raw: string, now = Date.now()): TgUser | null {
  if (!tgToken() || raw.length > 8000) return null
  const q = new URLSearchParams(raw)
  const hash = q.get('hash') ?? ''
  q.delete('hash')
  const data = [...q].map(([k, v]) => `${k}=${v}`).sort().join('\n')
  const key = createHmac('sha256', 'WebAppData').update(tgToken()).digest()
  const good = createHmac('sha256', key).update(data).digest()
  const got = Buffer.from(hash, 'hex')
  if (got.length !== good.length || !timingSafeEqual(got, good)) return null
  const age = now / 1000 - Number(q.get('auth_date'))
  if (!(age > -300 && age < 86400)) return null
  try {
    const u = JSON.parse(q.get('user') ?? '') as TgUser
    return Number.isSafeInteger(u?.id) && u.id > 0 ? u : null
  } catch {
    return null
  }
}
