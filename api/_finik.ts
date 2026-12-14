// Finik Web SDK: кол тамга, төлөм түзүү жана webhook'ту текшерүү.
// Расмий @mancho.devs/authorizer колдонулбайт: ал x-api-key менен телону логго жазат. Алгоритм ошол эле.
import { createHash, createPublicKey, createSign, createVerify } from 'node:crypto'

export type FinikEnv = 'beta' | 'prod'
export interface FinikConfig {
  env: FinikEnv
  apiKey: string
  privateKey: string
  accountId: string
  /** Сайттын дареги: webhook ушул хостко келет, кол тамга да ушул хост менен текшерилет. */
  site: string
}

const BASE: Record<FinikEnv, string> = {
  beta: 'https://beta.api.acquiring.averspay.kg',
  prod: 'https://api.acquiring.averspay.kg',
}

// finik.kg/documentation/web-sdk/reference/ (01.12.2026)
const PUBLIC_KEY: Record<FinikEnv, string> = {
  prod: `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAuF/PUmhMPPidcMxhZBPb
BSGJoSphmCI+h6ru8fG8guAlcPMVlhs+ThTjw2LHABvciwtpj51ebJ4EqhlySPyT
hqSfXI6Jp5dPGJNDguxfocohaz98wvT+WAF86DEglZ8dEsfoumojFUy5sTOBdHEu
g94B4BbrJvjmBa1YIx9Azse4HFlWhzZoYPgyQpArhokeHOHIN2QFzJqeriANO+wV
aUMta2AhRVZHbfyJ36XPhGO6A5FYQWgjzkI65cxZs5LaNFmRx6pjnhjIeVKKgF99
4OoYCzhuR9QmWkPl7tL4Kd68qa/xHLz0Psnuhm0CStWOYUu3J7ZpzRK8GoEXRcr8
tQIDAQAB
-----END PUBLIC KEY-----`,
  beta: `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwlrlKz/8gLWd1ARWGA/8
o3a3Qy8G+hPifyqiPosiTY6nCHovANMIJXk6DH4qAqqZeLu8pLGxudkPbv8dSyG7
F9PZEAryMPzjoB/9P/F6g0W46K/FHDtwTM3YIVvstbEbL19m8yddv/xCT9JPPJTb
LsSTVZq5zCqvKzpupwlGS3Q3oPyLAYe+ZUn4Bx2J1WQrBu3b08fNaR3E8pAkCK27
JqFnP0eFfa817VCtyVKcFHb5ij/D0eUP519Qr/pgn+gsoG63W4pPHN/pKwQUUiAy
uLSHqL5S2yu1dffyMcMVi9E/Q2HCTcez5OvOllgOtkNYHSv9pnrMRuws3u87+hNT
ZwIDAQAB
-----END PUBLIC KEY-----`,
}

/** Бардык өзгөрмөлөр толук болгондо гана Finik күйөт. FINIK_ENV так «beta» же «prod» болушу керек. */
export function finikConfig(e: Record<string, string | undefined> = process.env): FinikConfig | null {
  const env = e.FINIK_ENV?.trim()
  const apiKey = e.FINIK_API_KEY?.trim()
  const privateKey = normalizePem(e.FINIK_PRIVATE_PEM)
  const accountId = e.FINIK_ACCOUNT_ID?.trim()
  if ((env !== 'beta' && env !== 'prod') || !apiKey || !privateKey || !accountId) return null
  return { env, apiKey, privateKey, accountId, site: (e.FINIK_SITE_URL?.trim() || 'https://oozeki.app').replace(/\/+$/, '') }
}

/**
 * Vercel'ге көчүрүлгөн ачкыч көп учурда бузулуп калат: саптар бир сапка биригет, тырмакчалар, \n же \r калат.
 * Башын, аягын жана base64 бөлүгүн бөлүп алып, PEM'ди кайра туура түзөт.
 */
export function normalizePem(raw: string | undefined): string | undefined {
  const v = raw
    ?.trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\\r/g, '')
    .replace(/\\n/g, '\n')
    .replace(/\r/g, '')
  if (!v) return undefined
  const m = v.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/)
  if (!m) return v
  const body = m[2].replace(/[^A-Za-z0-9+/=]/g, '')
  return `-----BEGIN ${m[1]}-----\n${(body.match(/.{1,64}/g) ?? []).join('\n')}\n-----END ${m[1]}-----\n`
}

/** Ачкычтын сырын ачпай, анын түрүн гана сүрөттөйт (логго жазуу үчүн). */
export function pemShape(raw: string | undefined): string {
  if (!raw) return 'empty'
  const heads = [...raw.matchAll(/-----(BEGIN|END) ([A-Z ]+)-----/g)].map((m) => `${m[1]} ${m[2]}`)
  return JSON.stringify({
    len: raw.length,
    lines: raw.split(/\r?\n/).length,
    literalBackslashN: raw.includes('\\n'),
    hasRealNewline: raw.includes('\n'),
    quotes: /^["']|["']$/.test(raw.trim()),
    heads,
    otherChars: (raw.replace(/-----(BEGIN|END) [A-Z ]+-----/g, '').match(/[^A-Za-z0-9+/=\s]/g) ?? []).length,
  })
}

/** Жабык ачкычтан чыккан ачык ачкычтын sha256 изи (12 белги). Сыр ачылбайт: кабинеттеги ачык ачкыч менен салыштыруу үчүн. */
export function keyFingerprint(privateKey: string): string {
  try {
    const der = createPublicKey(privateKey).export({ type: 'spki', format: 'der' })
    return createHash('sha256').update(der).digest('hex').slice(0, 12)
  } catch (e) {
    return `bad_key:${(e as Error).message.slice(0, 60)}`
  }
}

export const WEBHOOK_PATH = '/api/finik-callback'

type Json = Record<string, unknown>

/** Кол коюла турган сап. Дененин жогорку деңгээлиндеги ачкычтар гана иреттелет — ичкилерине тийбейбиз. */
export function canonical(method: string, path: string, host: string, headers: Record<string, string>, body: Json): string {
  const api = Object.entries(headers)
    .map(([k, v]) => [k.toLowerCase(), v] as const)
    .filter(([k]) => k.startsWith('x-api-'))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}:${v}`)
  const sorted = Object.fromEntries(Object.entries(body).sort((a, b) => a[0].localeCompare(b[0])))
  return [method.toLowerCase(), path, [`host:${host}`, ...api].join('&'), JSON.stringify(sorted)].join('\n')
}

export const sign = (data: string, privateKey: string) => createSign('SHA256').update(data).sign(privateKey, 'base64')

export function verifyWebhook(opts: { env: FinikEnv; host: string; path: string; headers: Record<string, string>; signature: string; body: Json }): boolean {
  if (!opts.signature) return false
  try {
    return createVerify('SHA256')
      .update(canonical('POST', opts.path, opts.host, opts.headers, opts.body))
      .verify(PUBLIC_KEY[opts.env], opts.signature, 'base64')
  } catch {
    return false
  }
}

export interface NewPayment {
  orderId: string
  amount: number
  courseId: string
  description: string
  lang: 'ky' | 'ru'
  expiresAt: number
  /** Төлөгөндөн кийинки дарек; жок болсо — сайттагы кабинет */
  redirect?: string
}

/** Finik'те төлөм түзөт жана төлөм барагынын дарегин кайтарат. Ката болсо — ачкычсыз кыска билдирүү ыргытат. */
export async function createFinikPayment(cfg: FinikConfig, p: NewPayment, doFetch: typeof fetch = fetch): Promise<string> {
  const base = BASE[cfg.env]
  const path = '/v1/payment'
  const body = {
    Amount: p.amount,
    CardType: 'FINIK_QR',
    Data: {
      accountId: cfg.accountId,
      description: p.description.slice(0, 120),
      endDate: p.expiresAt,
      name_en: 'oozeki',
      webhookUrl: `${cfg.site}${WEBHOOK_PATH}`,
    },
    Lang: p.lang,
    PaymentId: p.orderId,
    RedirectUrl: p.redirect ?? `${cfg.site}/kabinet/${encodeURIComponent(p.courseId)}?finik=${p.orderId}`,
  }
  const headers = { 'x-api-key': cfg.apiKey, 'x-api-timestamp': String(Date.now()) }
  const signature = sign(canonical('POST', path, new URL(base).host, headers, body), cfg.privateKey)
  const res = await doFetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers, signature },
    body: JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  })
  const location = res.headers.get('location')
  if (res.status !== 302 || !location) {
    // Finik'тин ката текстин гана кошобуз (биздин ачкыч, кол тамга жок)
    const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)
    throw new Error(`finik_http_${res.status}${detail ? ` ${detail}` : ''}`)
  }
  const url = new URL(location)
  if (url.protocol !== 'https:') throw new Error('finik_bad_location')
  return url.href
}

/**
 * Finik төлөм барагынан банктардын шилтемелерин алат: мини-колдонмо аларды өзү көрсөтөт.
 * (Барактын өзүн сырттан ачса, телефон аны дароо Finik колдонмосуна берип коёт.) Finik баракты өзгөртсө — бош тизме.
 */
export function parseBanks(html: string): { banks: { name: string; url: string; icon: string }[]; qr: string | null } {
  const text = (v: string) => v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  const banks: { name: string; url: string; icon: string }[] = []
  for (const [a] of html.matchAll(/<a\b[^>]*\bservice-link\b[^>]*>[\s\S]*?<\/a>/g)) {
    const name = /\bid="([^"]{1,40})"/.exec(a)?.[1]
    const url = /\bhref="(https:\/\/[^"\s]+)"/.exec(a)?.[1]
    const icon = /<img\b[^>]*\bsrc="(https:\/\/images\.averspay\.kg\/[^"\s]+)"/.exec(a)?.[1]
    if (name && url?.includes('#') && icon) banks.push({ name: text(name), url: text(url), icon })
  }
  const qr = /\bdata-qr-image-url="(\/qr\?[^"\s]+)"/.exec(html)?.[1]
  return { banks, qr: qr ? `https://qr.finik.kg${text(qr)}` : null }
}

export interface WebhookEvent {
  eventId: string
  transactionId: string
  orderId: string
  amount: number
  accountId: string | null
  success: boolean
}

/** Webhook'тун денесин так типке келтирет. Милдеттүү талаа жок болсо — null. */
export function parseEvent(body: Json): WebhookEvent | null {
  const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})
  const s = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : null)
  const orderId = s(obj(body.fields).paymentId)
  const transactionId = s(body.transactionId)
  const eventId = s(body.id) ?? transactionId
  const amount = body.amount
  if (!eventId || !transactionId || !orderId || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(orderId)) return null
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null
  return {
    eventId,
    transactionId,
    orderId: orderId.toLowerCase(),
    amount,
    accountId: s(obj(body.data).accountId),
    // Документацияда «success», кол коюлган мисалда «succeeded»
    success: ['success', 'succeeded'].includes(String(body.status ?? '').toLowerCase()),
  }
}

export type SettleResult = 'granted' | 'test_ok' | 'duplicate' | 'unknown_order' | 'amount_mismatch' | 'account_missing' | 'double_paid' | 'already_open'

/** Webhook'тун бүт логикасы; базага жазууну жана кабарды сырттан алат (тестте алмаштырылат). */
export async function handleWebhook(
  cfg: FinikConfig | null,
  raw: string,
  headers: Headers,
  settle: (env: FinikEnv, ev: WebhookEvent) => Promise<SettleResult>,
  verify: typeof verifyWebhook = verifyWebhook, // тест үчүн гана алмаштырылат
): Promise<{ status: number; result: string; event?: WebhookEvent }> {
  if (!cfg) return { status: 503, result: 'not_configured' }
  if (raw.length > 64_000) return { status: 413, result: 'too_big' }
  let body: Json
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error()
    body = parsed as Json
  } catch {
    return { status: 400, result: 'bad_json' }
  }
  const ok = verify({
    env: cfg.env,
    host: new URL(cfg.site).host,
    path: WEBHOOK_PATH,
    headers: Object.fromEntries(headers.entries()),
    signature: headers.get('signature') ?? '',
    body,
  })
  if (!ok) return { status: 401, result: 'bad_signature' }

  const event = parseEvent(body)
  if (!event) return { status: 422, result: 'bad_event' }
  if (!event.success) return { status: 200, result: 'not_success', event }
  // Finik'тин кол тамгасы бардык сатуучуга бирдей: башка эсепке түшкөн төлөм бизде эч нерсе ачпайт.
  if (event.accountId && event.accountId !== cfg.accountId) return { status: 403, result: 'wrong_account', event }
  return { status: 200, result: await settle(cfg.env, event), event }
}
