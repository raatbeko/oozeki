// Сервердик Supabase: SUPABASE_SECRET_KEY браузерге эч качан чыкпайт (VITE_ префикси жок).
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || ''
const secret = process.env.SUPABASE_SECRET_KEY || ''
const anon = process.env.VITE_SUPABASE_ANON_KEY || ''

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

let admin: SupabaseClient | null = null
/** Толук укуктуу кардар — RLS'ти айланып өтөт. Колдонуучуну текшергенден кийин гана колдон. */
export function adminClient(): SupabaseClient {
  if (!url || !secret) throw new Error('supabase_not_configured')
  admin ??= createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })
  return admin
}

/** Колдонуучунун атынан кардар — RLS иштейт (мисалы can_view_lesson). */
export function userClient(token: string): SupabaseClient {
  return createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
}

export function bearer(request: Request): string | null {
  const h = request.headers.get('authorization') ?? ''
  return h.startsWith('Bearer ') ? h.slice(7) : null
}

/**
 * Токенди текшерет. getClaims кол тамганы жергиликтүү текшерет (ачкычтар кэштелет — тармак суроосу жок);
 * долбоор эски HS256 ачкычта болсо, Supabase өзү getUser'ге (сервер аркылуу) өтөт. Жалган токен → null.
 */
export async function getUser(request: Request): Promise<{ user: Pick<User, 'id' | 'email'>; token: string } | null> {
  const token = bearer(request)
  if (!token) return null
  const { data, error } = await adminClient().auth.getClaims(token)
  const sub = data?.claims?.sub
  if (error || !sub) return null
  return { user: { id: sub, email: (data.claims.email as string | undefined) ?? undefined }, token }
}

export async function isAdmin(userId: string): Promise<boolean> {
  const { data } = await adminClient().from('profiles').select('is_admin').eq('id', userId).maybeSingle()
  return Boolean(data?.is_admin)
}

const ALLOWED = ['https://oozeki.app', 'https://www.oozeki.app']
export function badOrigin(request: Request): boolean {
  const origin = request.headers.get('origin') ?? ''
  if (!origin) return false
  if (ALLOWED.includes(origin)) return false
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return false
  if (/^https:\/\/oozeki[\w-]*\.vercel\.app$/.test(origin)) return false
  return true
}

/** Админге Telegram'га кабар (TELEGRAM_BOT_TOKEN жана TELEGRAM_ADMIN_CHAT_ID болсо гана). */
export async function notifyAdmin(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const chat = process.env.TELEGRAM_ADMIN_CHAT_ID
  if (!token || !chat) return
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    })
  } catch (e) {
    console.error('telegram notify failed', e)
  }
}
