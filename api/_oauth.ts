// OAuth жалпы жардамчылары (api/oauth.ts жана api/mcp.ts).
import { createHash } from 'node:crypto'
import { adminClient } from './_supa.js'

export const ISSUER = 'https://oozeki.app'
export const RESOURCE = `${ISSUER}/mcp`
export const sha = (s: string) => createHash('sha256').update(s).digest('hex')

/** MCP үчүн: Bearer токенден колдонуучу (жарактуу access токен болсо). */
export async function userFromBearer(request: Request): Promise<string | null> {
  const h = request.headers.get('authorization') ?? ''
  if (!h.startsWith('Bearer ')) return null
  const { data } = await adminClient().from('oauth_tokens').select('user_id,kind,expires_at').eq('token_hash', sha(h.slice(7).trim())).maybeSingle()
  if (!data || data.kind !== 'access' || new Date(data.expires_at).getTime() < Date.now()) return null
  return data.user_id as string
}
