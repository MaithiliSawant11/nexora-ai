import { verifyCloud } from '../scripts/check-cloud'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cloudRequest, minuteLimit } from '../worker/cloud-api'
const config = {
  url: 'https://test.supabase.co',
  publishable: 'test',
  origin: 'https://app.example',
  GROQ_API_KEY: 'test-only',
}
const request = (
  path: string,
  body?: unknown,
  origin = config.origin,
  cookie = '',
) =>
  new Request(config.origin + '/api/' + path, {
    headers: {
      origin,
      cookie,
      'oai-authenticated-user-id': 'forged',
      'x-nexora': '1',
      'Content-Type': 'application/json',
    },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
  })
test('independent API ignores identity headers, prevents cross-site writes and never discloses provider keys', async () => {
  const account = await cloudRequest(request('account'), config)
  assert.deepEqual(await account.json(), { id: null })
  for (const path of ['reports', 'status', 'connection'])
    assert.equal((await cloudRequest(request(path), config)).status, 401)
  for (const path of ['auth/login', 'auth/logout', 'draft', 'export'])
    assert.equal(
      (await cloudRequest(request(path, {}, 'https://other.example'), config))
        .status,
      403,
    )
  assert.equal(
    (await cloudRequest(request('auth/signup', { email: 'bad' }), config))
      .status,
    422,
  )
})
test('login uses HttpOnly cookies and verified Supabase identity to scope report reads', async () => {
  const user = {
    id: '12345678-1234-4000-8000-123456789012',
    email: 'test@example.org',
    aud: 'authenticated',
  }
  const paths: string[] = []
  const send: typeof fetch = async (input, init) => {
    const url = new URL(String(input))
    paths.push(url.pathname)
    if (url.pathname === '/auth/v1/token')
      return Response.json({
        access_token: 'test-token',
        refresh_token: 'test-refresh',
        expires_in: 3600,
        token_type: 'bearer',
        user,
      })
    if (url.pathname === '/auth/v1/user') return Response.json(user)
    if (url.pathname === '/rest/v1/nexora_reports') {
      assert.equal(url.searchParams.get('owner'), 'eq.' + user.id)
      assert.equal(
        new Headers(init?.headers).get('Authorization'),
        'Bearer test-token',
      )
      return Response.json([])
    }
    if (url.pathname === '/auth/v1/logout')
      return new Response(null, { status: 204 })
    throw Error('Unexpected request')
  }
  const login = await cloudRequest(
    request('auth/login', { email: user.email, password: 'example-password' }),
    config,
    send,
  )
  assert.equal(login.status, 200)
  const cookies = login.headers.getSetCookie()
  assert.ok(cookies.length)
  for (const cookie of cookies)
    assert.match(cookie, /HttpOnly; Secure; SameSite=Lax/i)
  const header = cookies.map((c) => c.split(';')[0]).join('; ')
  const get = (path: string, data?: unknown) =>
    cloudRequest(request(path, data, config.origin, header), config, send)
  assert.deepEqual(await (await get('account')).json(), {
    id: user.id,
    email: user.email,
    legacyOwner: false,
  })
  assert.deepEqual(await (await get('status')).json(), {
    storage: true,
    groq: true,
  })
  assert.deepEqual(await (await get('reports')).json(), [])
  assert.ok(paths.includes('/auth/v1/user'))
  assert.equal((await get('draft', {})).status, 422)
  const logout = await get('auth/logout', {})
  assert.equal(logout.status, 200)
  assert.ok(logout.headers.getSetCookie().some((c) => c.includes('Max-Age=0')))
})
test('usage limits apply per user and across users then reset', () => {
  const allowed = minuteLimit(1, 2)
  assert.deepEqual(
    ['a', 'a', 'b', 'c'].map((id) => allowed(id, 0)),
    [true, false, true, false],
  )
  assert.ok(allowed('a', 60000))
})

test('deployment check requires valid auth settings and an exact model answer', async () => {
  const env = {
    SUPABASE_URL: config.url,
    SUPABASE_PUBLISHABLE_KEY: config.publishable,
    GROQ_API_KEY: config.GROQ_API_KEY,
  }
  let value = '391',
    auto = false,
    calls = 0
  const send: typeof fetch = async (input, init) => {
    if (String(input) === config.url + '/auth/v1/settings') {
      assert.equal(new Headers(init?.headers).get('authorization'), null)
      return Response.json({
        external: { email: true },
        disable_signup: false,
        mailer_autoconfirm: auto,
      })
    }
    assert.equal(
      String(input),
      'https://api.groq.com/openai/v1/chat/completions',
    )
    assert.equal(
      new Headers(init?.headers).get('Authorization'),
      'Bearer test-only',
    )
    calls++
    return Response.json({ choices: [{ message: { content: value } }] })
  }
  await verifyCloud(env, send)
  value = '390'
  await assert.rejects(verifyCloud(env, send), /answer/)
  auto = true
  await assert.rejects(verifyCloud(env, send), /signup/)
  await assert.rejects(verifyCloud({}, send), /configuration/)
  assert.equal(calls, 2)
})
