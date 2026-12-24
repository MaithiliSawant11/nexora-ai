import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from '../worker/api'
import { previewDB } from '../scripts/preview-db'
import { run } from '../src/engine'
import { readFileSync } from 'node:fs'
import { decompose } from '../src/brief'
const csv = readFileSync('public/samples/Monthly sales.csv', 'utf8')
const analyze = (text = csv) =>
  run(
    [
      new File([text], 'sales.csv'),
      new File(
        [
          'December campaign. No control group was used. Revenue is in INR.\n\nSeptember stock shortages. Eight days of delays.',
        ],
        'notes.txt',
      ),
    ],
    'Compare monthly revenue with campaign and stock notes',
    'Auto',
    '',
    () => {},
  )
function req(
  path: string,
  method = 'GET',
  owner = 'A',
  data?: unknown,
  origin = 'https://local.test',
) {
  return new Request('https://local.test/api/' + path, {
    method,
    headers: {
      'content-type': 'application/json',
      'oai-authenticated-user-id': owner,
      'x-nexora': '1',
      origin,
    },
    body: data ? JSON.stringify(data) : undefined,
  })
}
test('private endpoint rejects anonymous users, forged origins and missing configuration', async () => {
  assert.equal((await handle(req('status', 'GET', ''), {})).status, 401)
  assert.equal(
    (await handle(req('draft', 'POST', 'A', {}, 'https://elsewhere.test'), {}))
      .status,
    403,
  )
  assert.deepEqual(await (await handle(req('status'), {})).json(), {
    storage: false,
    groq: false,
  })
})
test('report storage enforces owner, schema and size across save, update, list, load and delete', async () => {
  const env = { DB: previewDB() },
    report = await analyze(),
    path = 'reports/' + report.id
  const call = (m: string, u = 'A', data?: unknown) =>
    handle(req(path, m, u, data), env)
  assert.equal((await call('PUT', 'A', {})).status, 422)
  assert.equal(
    (await call('PUT', 'A', { ...report, summary: 'x'.repeat(385000) })).status,
    413,
  )
  assert.equal(
    (await call('PUT', 'A', { ...report, other: 'ignored' })).status,
    200,
  )
  assert.deepEqual(await (await call('GET')).json(), report)
  assert.equal(
    (await call('PUT', 'A', { ...report, approved: true })).status,
    200,
  )
  assert.equal((await (await call('GET')).json()).approved, true)
  assert.equal((await (await handle(req('reports'), env)).json()).length, 1)
  assert.deepEqual(
    await (await handle(req('reports', 'GET', 'B'), env)).json(),
    [],
  )
  assert.equal((await call('GET', 'B')).status, 404)
  assert.equal((await call('DELETE', 'B')).status, 404)
  assert.equal((await call('DELETE')).status, 200)
  assert.equal((await call('GET')).status, 404)
})
test('draft requires consent, checks evidence and retries unsupported output', async () => {
  const env = {
    DB: previewDB(),
    GROQ_API_KEY: 'fixture',
    GROQ_MODEL: 'fixture',
  }
  const data = {
    question: 'Sales?',
    facts: [],
    excerpts: [{ text: 'Sales were 20.', file: 'doc', loc: '1' }],
  }
  let calls = 0
  const send = async () =>
    Response.json({
      choices: [
        {
          message: {
            content: ++calls === 1 ? '900 [1]' : 'Sales were 20 [1].',
          },
        },
      ],
    })
  assert.equal(
    (await handle(req('draft', 'POST', 'A', data), env, send)).status,
    422,
  )
  assert.equal(calls, 0)
  const result = await handle(
    req('draft', 'POST', 'A', { ...data, consent: true }),
    env,
    send,
  )
  assert.equal((await result.json()).attempt, 2)
})
test('sample split preserves amounts, caveats and missing period', async () => {
  const r = await analyze(),
    b = r.tables[0].brief!
  assert.equal(b.total, '₹6,81,600')
  assert.equal(b.gap, '₹67,800')
  assert.match(b.drivers[1].evidence, /No control group/)
  assert.match(b.drivers[0].evidence, /Eight days/)
  assert.ok(r.actions.some((x) => x.includes('August')))
  for (const d of b.drivers)
    assert.ok(Math.abs(d.volumeImpact + d.basketImpact - d.amount) < 1e-6)
  assert.equal(b.drivers[0].amount, -28900)
  assert.equal(b.drivers[1].amount, 27200)
})
test('skip ambiguous month comparisons and invalid order counts', async () => {
  assert.equal(decompose(20, 50, 0, 2), undefined)
  assert.equal(decompose(20, 50, 1, 1.2), undefined)
  assert.equal(
    (await analyze(csv.replace('Aug,', 'Sep,'))).tables[0].brief,
    undefined,
  )
})
test('HTTPS PDF download requires ownership and uses a PDF attachment response', async () => {
  const env = {
    DB: previewDB(),
    pdfFont: readFileSync('src/DejaVuSans.ttf').toString('base64'),
  }
  const report = await analyze(),
    path = 'reports/' + report.id,
    link = path + '/pdf'
  assert.equal((await handle(req(path, 'PUT', 'A', report), env)).status, 200)
  assert.equal((await handle(req(link, 'GET', ''), env)).status, 401)
  assert.equal((await handle(req(link, 'GET', 'B'), env)).status, 404)
  assert.equal((await handle(req(link, 'DELETE'), env)).status, 405)
  const response = await handle(req(link), env)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'application/pdf')
  assert.match(
    response.headers.get('content-disposition')!,
    /^attachment; filename="Nexora-.*\.pdf"$/,
  )
  assert.match(response.headers.get('cache-control')!, /no-store/)
  assert.equal(
    Buffer.from(await response.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    '%PDF-',
  )
  await handle(req(path, 'DELETE'), env)
  assert.equal((await handle(req(link), env)).status, 404)
})
