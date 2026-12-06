// MCP сервери үчүн OAuth 2.1 (PKCE, динамикалык каттоо). Бир функция, ?op= боюнча:
//   GET  op=prm       /.well-known/oauth-protected-resource    — ресурстун метадайындары
//   GET  op=asm       /.well-known/oauth-authorization-server  — авторизация серверинин метадайындары
//   POST op=register  /oauth/register   — кардарды каттоо (RFC 7591), Claude өзү чакырат
//   GET  op=client    — /oauth/authorize барагы үчүн: кардардын аты жана redirect_uri туурабы
//   POST op=approve   — колдонуучу «Уруксат берүү» басты (Supabase токени менен) → код → redirect URL
//   POST op=token     /oauth/token      — код же refresh → access_token
// Кирүү барагы — SPA: /oauth/authorize (src/pages/OAuthAuthorize.tsx).
import { createHash, randomBytes } from 'node:crypto'
import { adminClient, getUser } from './_supa.js'
import { ISSUER, RESOURCE, sha } from './_oauth.js'

const ACCESS_TTL = 60 * 60 // 1 саат
const REFRESH_TTL = 60 * 24 * 3600 // 60 күн
const CODE_TTL = 5 * 60

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization, mcp-protocol-version',
}
const out = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } })
const oerr = (status: number, error: string, description?: string) => out(status, { error, ...(description ? { error_description: description } : {}) })

const rnd = (n = 32) => randomBytes(n).toString('base64url')

/** https:// же localhost гана (Claude Code жергиликтүү callback колдонот). */
function okRedirect(u: string) {
  try {
    const url = new URL(u)
    if (url.hash) return false
    if (url.protocol === 'https:') return true
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  } catch {
    return false
  }
}

const prm = () => ({
  resource: RESOURCE,
  authorization_servers: [ISSUER],
  bearer_methods_supported: ['header'],
  resource_name: 'oozeki.app',
  resource_documentation: `${ISSUER}/connect`,
})

const asm = () => ({
  issuer: ISSUER,
  authorization_endpoint: `${ISSUER}/oauth/authorize`,
  token_endpoint: `${ISSUER}/oauth/token`,
  registration_endpoint: `${ISSUER}/oauth/register`,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  scopes_supported: ['mcp'],
  service_documentation: `${ISSUER}/connect`,
})

async function readBody(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get('content-type') ?? ''
  const text = await request.text().catch(() => '')
  if (type.includes('application/json')) {
    try {
      const j = JSON.parse(text) as Record<string, unknown>
      return Object.fromEntries(Object.entries(j).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]))
    } catch {
      return {}
    }
  }
  return Object.fromEntries(new URLSearchParams(text))
}

async function getClient(id: string) {
  if (!id || id.length > 80) return null
  const { data } = await adminClient().from('oauth_clients').select('id,name,redirect_uris').eq('id', id).maybeSingle()
  return data as { id: string; name: string | null; redirect_uris: string[] } | null
}

async function issueTokens(clientId: string, userId: string) {
  const access = rnd()
  const refresh = rnd()
  const now = Date.now()
  const { error } = await adminClient()
    .from('oauth_tokens')
    .insert([
      { token_hash: sha(access), kind: 'access', client_id: clientId, user_id: userId, expires_at: new Date(now + ACCESS_TTL * 1000).toISOString() },
      { token_hash: sha(refresh), kind: 'refresh', client_id: clientId, user_id: userId, expires_at: new Date(now + REFRESH_TTL * 1000).toISOString() },
    ])
  if (error) return oerr(500, 'server_error')
  return out(200, { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL, refresh_token: refresh, scope: 'mcp' })
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS })
}

export async function GET(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams
  const op = q.get('op')
  if (op === 'prm') return out(200, prm())
  if (op === 'asm') return out(200, asm())
  if (op === 'client') {
    const c = await getClient(q.get('client_id') ?? '')
    const redirect = q.get('redirect_uri') ?? ''
    if (!c) return out(404, { error: 'unknown_client' })
    if (!c.redirect_uris.includes(redirect)) return out(400, { error: 'bad_redirect' })
    return out(200, { name: c.name ?? 'MCP client' })
  }
  return out(404, { error: 'not_found' })
}

export async function POST(request: Request): Promise<Response> {
  const op = new URL(request.url).searchParams.get('op')
  const db = adminClient()

  if (op === 'register') {
    const body = (await request.json().catch(() => null)) as { client_name?: unknown; redirect_uris?: unknown } | null
    const uris = Array.isArray(body?.redirect_uris) ? (body!.redirect_uris as unknown[]).filter((u): u is string => typeof u === 'string') : []
    if (!uris.length || uris.length > 5 || !uris.every((u) => u.length <= 500 && okRedirect(u)))
      return oerr(400, 'invalid_redirect_uri', 'https:// or http://localhost redirect URIs only')
    const name = typeof body?.client_name === 'string' ? body.client_name.slice(0, 100) : null
    const id = `c_${rnd(18)}`
    const { error } = await db.from('oauth_clients').insert({ id, name, redirect_uris: uris })
    if (error) return oerr(500, 'server_error')
    return out(201, {
      client_id: id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    })
  }

  if (op === 'approve') {
    // Сайттагы барактан: колдонуучу Google менен кирген, «Уруксат берүү» басты
    const auth = await getUser(request)
    if (!auth) return out(401, { error: 'auth' })
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const clientId = String(b?.client_id ?? '')
    const redirect = String(b?.redirect_uri ?? '')
    const challenge = String(b?.code_challenge ?? '')
    const state = typeof b?.state === 'string' ? b.state : null
    const c = await getClient(clientId)
    if (!c || !c.redirect_uris.includes(redirect)) return out(400, { error: 'bad_client' })
    if (b?.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) return out(400, { error: 'pkce_required' })
    const code = rnd()
    const { error } = await db.from('oauth_codes').insert({
      code_hash: sha(code),
      client_id: clientId,
      user_id: auth.user.id,
      redirect_uri: redirect,
      challenge,
      expires_at: new Date(Date.now() + CODE_TTL * 1000).toISOString(),
    })
    if (error) return out(500, { error: 'db' })
    const url = new URL(redirect)
    url.searchParams.set('code', code)
    if (state !== null) url.searchParams.set('state', state)
    url.searchParams.set('iss', ISSUER)
    return out(200, { redirect: url.toString() })
  }

  if (op === 'token') {
    const p = await readBody(request)
    if (p.grant_type === 'authorization_code') {
      const code = p.code ?? ''
      const { data: row } = await db.from('oauth_codes').select('*').eq('code_hash', sha(code)).maybeSingle()
      if (row) await db.from('oauth_codes').delete().eq('code_hash', row.code_hash) // бир жолу гана
      if (!row || new Date(row.expires_at).getTime() < Date.now()) return oerr(400, 'invalid_grant', 'code expired or unknown')
      if (p.client_id && p.client_id !== row.client_id) return oerr(400, 'invalid_grant', 'client mismatch')
      if (p.redirect_uri && p.redirect_uri !== row.redirect_uri) return oerr(400, 'invalid_grant', 'redirect_uri mismatch')
      const verifier = p.code_verifier ?? ''
      if (!verifier || createHash('sha256').update(verifier).digest('base64url') !== row.challenge) return oerr(400, 'invalid_grant', 'PKCE failed')
      return issueTokens(row.client_id, row.user_id)
    }
    if (p.grant_type === 'refresh_token') {
      const h = sha(p.refresh_token ?? '')
      const { data: row } = await db.from('oauth_tokens').select('client_id,user_id,expires_at,kind').eq('token_hash', h).maybeSingle()
      if (!row || row.kind !== 'refresh' || new Date(row.expires_at).getTime() < Date.now()) return oerr(400, 'invalid_grant')
      if (p.client_id && p.client_id !== row.client_id) return oerr(400, 'invalid_grant')
      await db.from('oauth_tokens').delete().eq('token_hash', h) // айлануучу refresh
      // эскирген токендерди тазалоо
      await db.from('oauth_tokens').delete().eq('user_id', row.user_id).lt('expires_at', new Date().toISOString())
      return issueTokens(row.client_id, row.user_id)
    }
    return oerr(400, 'unsupported_grant_type')
  }

  return out(404, { error: 'not_found' })
}
