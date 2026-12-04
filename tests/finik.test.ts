// npx tsx --test tests/finik.test.ts
import assert from 'node:assert/strict'
import { createVerify, generateKeyPairSync } from 'node:crypto'
import { test } from 'node:test'
import { canonical, createFinikPayment, finikConfig, handleWebhook, parseEvent, verifyWebhook, type FinikConfig } from '../api/_finik.ts'

// Finik документациясындагы кол коюлган webhook (beta): finik.kg/documentation/web-sdk/webhooks/
const body = {
  fields: {
    amount: 1,
    webhook_url: 'https://huntpro.kg/finik-callback',
    paymentId: '141fc797-0366-480e-8ba7-2982632b2b2c',
    success_redirect_url:
      'https://api.acquiring.averspay.kg/v1/redirect?paymentId=141fc797-0366-480e-8ba7-2982632b2b2c&clientId=1295102413&status=succeeded',
    name: 'HuntPro',
    qrTransactionId: 'aaa76e79-f808-4ac5-b88e-76a9b4055832',
  },
  amount: 1,
  transactionDate: 1781697937466,
  clientId: '25c1aabe-fc4a-4968-85d9-90600466e9a5',
  id: '320259584_aaa76e79-f808-4ac5-b88e-76a9b4055832_DEBIT',
  status: 'succeeded',
  transactionId: '141fc797-0366-480e-8ba7-2982632b2b2c',
  data: {
    accountId: '8d4e1d11-e50c-4278-a5e2-4e55de196c6a',
    description: 'Order 2606',
    webhookUrl: 'https://huntpro.kg/finik-callback',
    name_en: 'HuntPro',
  },
}
const signature =
  'jS1a8HW4BTIea8iCmoW/EF7FXUA0JSsHe/kSRBfCYdxFwvyrMe0SOfU9pAKzOOO0bIsa9FW+WqAzqxExHjcscmG8k/vwgB+dCMcM04K91vTL6eZAVOE/Hcx2iALNZnG6UVnP/jnUt8MjK+xwBhamwFktxdUovf+cVFZ2io10RAT1pOEIHtZceXbQeg7XlhcPuTAKmOuF1B4gGoksRtGglGwwyvYaa9ml8OPMP3uoCaauYqT0aUKLTNsJdFfO0Q3Dvsy9uyWvuVa5t6adbIm+SHlbz9VGSZ2xrwgETUBVj86dfA3oiAgERLKhQTBSMTxRYlUKhPVHGfR3kjAhD3g4JQ=='
const sample = { host: 'huntpro.kg', path: '/finik-callback', headers: { 'x-api-timestamp': '1781763261255' }, signature, body }

test('Finik документациясындагы чыныгы кол тамга: кайсы чөйрөнүн ачкычы туура келет', () => {
  const beta = verifyWebhook({ env: 'beta', ...sample })
  const prod = verifyWebhook({ env: 'prod', ...sample })
  console.log({ beta, prod })
  assert.ok(beta !== prod, 'так бир ачкыч туура келиши керек')
  const env = beta ? ('beta' as const) : ('prod' as const)
  // Сумма, хост же эсеп өзгөрсө — кол тамга жараксыз
  assert.equal(verifyWebhook({ env, ...sample, body: { ...body, amount: 1990 } }), false)
  assert.equal(verifyWebhook({ env, ...sample, host: 'oozeki.app' }), false)
  assert.equal(verifyWebhook({ env, ...sample, body: { ...body, data: { ...body.data, accountId: 'x' } } }), false)
  assert.equal(verifyWebhook({ env, ...sample, signature: '' }), false)
  assert.equal(verifyWebhook({ env, ...sample, signature: 'жараксыз' }), false)
})

test('parseEvent: талаалар, статус жана туура эмес маанилер', () => {
  const e = parseEvent(body)!
  assert.deepEqual([e.orderId, e.amount, e.accountId, e.success], [body.fields.paymentId, 1, body.data.accountId, true])
  for (const s of ['success', 'SUCCESS', 'Succeeded']) assert.equal(parseEvent({ ...body, status: s })!.success, true)
  for (const s of ['failed', 'pending', '', undefined]) assert.equal(parseEvent({ ...body, status: s })!.success, false)
  for (const amount of ['1', 0, -1, null, Number.NaN]) assert.equal(parseEvent({ ...body, amount }), null)
  assert.equal(parseEvent({ ...body, fields: { paymentId: "1' or 1=1" } }), null)
  assert.equal(parseEvent({ ...body, data: undefined })!.accountId, null)
})

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})
const cfg: FinikConfig = { env: 'beta', apiKey: 'test-key', privateKey, accountId: 'acc-1', site: 'https://oozeki.app' }

test('finikConfig: бир өзгөрмө жок болсо же чөйрө туура эмес болсо — өчүк', () => {
  const full = { FINIK_ENV: 'beta', FINIK_API_KEY: 'k', FINIK_PRIVATE_PEM: 'a\\nb', FINIK_ACCOUNT_ID: 'acc' }
  assert.equal(finikConfig(full)?.privateKey, 'a\nb')
  for (const k of Object.keys(full)) assert.equal(finikConfig({ ...full, [k]: '' }), null)
  assert.equal(finikConfig({ ...full, FINIK_ENV: 'production' }), null)
})

test('createFinikPayment: сурам туура кол коюлат, redirect ээрчилбейт', async () => {
  let seen: { url: string; init: RequestInit } | undefined
  const fake = (async (url: string, init: RequestInit) => {
    seen = { url, init }
    return new Response(null, { status: 302, headers: { location: 'https://qr.finik.kg/abc' } })
  }) as unknown as typeof fetch
  const p = { orderId: '141fc797-0366-480e-8ba7-2982632b2b2c', amount: 1990, courseId: 'claude-code', description: 'Курс', lang: 'ky' as const, expiresAt: 1 }
  assert.equal(await createFinikPayment(cfg, p, fake), 'https://qr.finik.kg/abc')
  assert.ok(seen)
  assert.equal(seen.url, 'https://beta.api.acquiring.averspay.kg/v1/payment')
  assert.equal(seen.init.redirect, 'manual')
  const h = seen.init.headers as Record<string, string>
  const sent = JSON.parse(String(seen.init.body))
  assert.equal(sent.Amount, 1990)
  assert.equal(sent.Data.accountId, 'acc-1')
  assert.equal(sent.Data.webhookUrl, 'https://oozeki.app/api/finik-callback')
  const data = canonical('POST', '/v1/payment', 'beta.api.acquiring.averspay.kg', h, sent)
  assert.ok(createVerify('SHA256').update(data).verify(publicKey, h.signature, 'base64'))

  const reply = (status: number, location?: string) => (async () => new Response(null, { status, headers: location ? { location } : {} })) as unknown as typeof fetch
  await assert.rejects(createFinikPayment(cfg, p, reply(401)), /finik_http_401/)
  await assert.rejects(createFinikPayment(cfg, p, reply(302)), /finik_http_302/)
  await assert.rejects(createFinikPayment(cfg, p, reply(302, 'http://evil.example')), /finik_bad_location/)
})

test('handleWebhook: жөндөлбөгөн, бузук жана кол тамгасыз сурамдар базага жетпейт', async () => {
  const settle = async () => assert.fail('settle чакырылбашы керек')
  const run = async (c: FinikConfig | null, raw: string, h: Record<string, string> = {}) => (await handleWebhook(c, raw, new Headers(h), settle)).result
  assert.equal(await run(null, '{}'), 'not_configured')
  assert.equal(await run(cfg, 'x'.repeat(64_001)), 'too_big')
  for (const raw of ['', '[]', 'null', '{']) assert.equal(await run(cfg, raw), 'bad_json')
  assert.equal(await run(cfg, JSON.stringify(body)), 'bad_signature')
  // Башка хостко кол коюлган чыныгы кабар бизде жараксыз
  assert.equal(await run(cfg, JSON.stringify(body), { signature, 'x-api-timestamp': '1781763261255' }), 'bad_signature')
})

test('handleWebhook: кол тамга туура болгондон кийинки текшерүүлөр', async () => {
  const mine = { ...body, data: { ...body.data, accountId: cfg.accountId } }
  const calls: string[] = []
  const run = async (b: object) => {
    const r = await handleWebhook(cfg, JSON.stringify(b), new Headers({ signature: 's' }), async (env, ev) => (calls.push(`${env}:${ev.orderId}`), 'granted'), (o) => {
      assert.equal(o.host, 'oozeki.app') // Host аталышы суроодон эмес, биздин жөндөөдөн
      assert.equal(o.path, '/api/finik-callback')
      return true
    })
    return `${r.status} ${r.result}`
  }
  assert.equal(await run(body), '403 wrong_account')
  assert.equal(await run({ ...mine, status: 'failed' }), '200 not_success')
  assert.equal(await run({ ...mine, fields: {} }), '422 bad_event')
  assert.deepEqual(calls, [])
  assert.equal(await run(mine), '200 granted')
  assert.deepEqual(calls, [`beta:${body.fields.paymentId}`])
})
