// Курстун Telegram-боту: жалпы жардамчылар (api/telegram.ts жана api/admin.ts колдонот).
import { createHash } from 'node:crypto'

/** Өзүнчө бот болбосо — кабар жөнөткөн ошол эле бот. */
export const tgToken = () => process.env.TELEGRAM_COURSE_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || ''

/** Webhook'тун жашыруун белгиси: токенден чыгарылат, өзүнчө сакталбайт. */
export const tgSecret = () => createHash('sha256').update(`oozeki-tg:${tgToken()}`).digest('hex').slice(0, 48)

export async function tg<T = unknown>(method: string, body: Record<string, unknown>): Promise<{ ok: boolean; result?: T; description?: string }> {
  const token = tgToken()
  if (!token) return { ok: false, description: 'no_token' }
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    })
    return (await r.json()) as { ok: boolean; result?: T; description?: string }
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
