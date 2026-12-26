import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from '../worker/api'
import { previewDB } from '../scripts/preview-db'
import { run } from '../src/engine'
import { reportText } from '../src/reportText'

const env = () => ({
  DB: previewDB(),
  NEXORA_WRAPPING_KEY: 'ab'.repeat(32),
  NEXORA_OWNER_EMAIL: 'owner@example.com',
})
function req(path: string, user: string, method = 'GET', data?: unknown) {
  return new Request('https://app.test/api/' + path, {
    method,
    headers: {
      'oai-authenticated-user-id': user,
      'oai-authenticated-user-email': user + '@example.com',
      'x-nexora': '1',
      'content-type': 'application/json',
      origin: 'https://app.test',
    },
    body: data ? JSON.stringify(data) : undefined,
  })
}
const connection = {
  model: 'openai/gpt-oss-20b',
  key: 'example-test-credential-for-owner',
}
const general = {
  consent: true,
  general: true,
  question: 'Explain recursion with an example',
  facts: [],
  excerpts: [],
}
const mock = async () =>
  Response.json({
    choices: [
      {
        message: {
          content: 'A recursive function calls itself until a base case.',
        },
      },
    ],
  })
test('only the owner can register, replace or disconnect the shared provider', async () => {
  const e = env()
  assert.equal(
    (await handle(req('connection', 'guest', 'PUT', connection), e, mock))
      .status,
    403,
  )
  assert.equal(
    (await handle(req('connection', 'owner', 'PUT', connection), e, mock))
      .status,
    200,
  )
  const stored = await e.DB.prepare('SELECT * FROM workspace_ai').first()
  assert.ok(stored?.sealed)
  assert.ok(!JSON.stringify(stored).includes(connection.key))
  const fail = async () => new Response('', { status: 401 })
  assert.equal(
    (
      await handle(
        req('connection', 'owner', 'PUT', {
          ...connection,
          key: 'incorrect-credential-new',
        }),
        e,
        fail,
      )
    ).status,
    503,
  )
  assert.deepEqual(
    await e.DB.prepare('SELECT * FROM workspace_ai').first(),
    stored,
  )
  for (const user of ['guest', 'other']) {
    const status = await (await handle(req('status', user), e)).json()
    assert.deepEqual(status, { storage: true, groq: true })
    let auth = ''
    const r = await handle(
      req('draft', user, 'POST', general),
      e,
      async (_url, init) => {
        auth = new Headers(init?.headers).get('Authorization') || ''
        return mock()
      },
    )
    assert.equal(auth, 'Bearer ' + connection.key)
    const reply = await r.text()
    assert.match(reply, /recursive function/)
    assert.ok(!reply.includes(connection.key))
  }
  assert.equal(
    (await handle(req('connection', 'other', 'DELETE'), e)).status,
    403,
  )
  assert.equal(
    (await handle(req('connection', 'owner', 'DELETE'), e)).status,
    200,
  )
  assert.equal(
    (await handle(req('draft', 'other', 'POST', general), e, mock)).status,
    503,
  )
})
test('unverified or invalid model, missing consent and per-user limits', async () => {
  const e = env()
  assert.equal(
    (
      await handle(
        req('connection', 'owner', 'PUT', { ...connection, model: 'custom' }),
        e,
        mock,
      )
    ).status,
    422,
  )
  await handle(req('connection', 'owner', 'PUT', connection), e, mock)
  for (const data of [
    { ...general, consent: false },
    { ...general, facts: ['claims'] },
    { ...general, general: undefined },
  ])
    assert.equal(
      (await handle(req('draft', 'guest', 'POST', data), e, mock)).status,
      422,
    )
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await handle(req('draft', 'guest', 'POST', general), e, mock)).status,
      200,
    )
  assert.equal(
    (await handle(req('draft', 'guest', 'POST', general), e, mock)).status,
    429,
  )
  assert.equal(
    (await handle(req('draft', 'other', 'POST', general), e, mock)).status,
    200,
  )
})
test('file-free follow-up carries only the last exchange, is labeled and prints a review warning', async () => {
  const original = globalThis.fetch
  try {
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body))
      assert.equal(body.general, true)
      assert.match(body.previous, /recursion/)
      return Response.json({ text: 'A function calling itself.' })
    }
    const r = await run(
      [],
      'Simplify it',
      'Auto',
      'Define recursion',
      () => {},
      true,
      true,
      'Recursion is...',
    )
    assert.ok(r.review)
    assert.match(reportText(r), /No files or live sources/)
    assert.match(r.summary, /calling itself/)
  } finally {
    globalThis.fetch = original
  }
})
const tickets =
  'Team,Owner,Hours,Cost,Status\nDesign,Kim,2,20,Open\nDesign,Noor,8,80,Closed\nSupport,Jo,3,30,Open\nSupport,Lee,7,70,Open'
const ask = (query: string, text = tickets, prior = '') =>
  run([new File([text], 'table.csv')], query, 'Auto', prior, () => {})
test('unseen table supports filters, thresholds, distinct counts and record lookups', async () => {
  assert.match(
    (await ask('How many tickets are open?')).answer!,
    /3 matching rows.*Status = Open/,
  )
  assert.match(
    (await ask('Average hours for Support')).answer!,
    /Mean Hours.*Support.*5 across 2/,
  )
  const filtered = await ask('Total cost where hours are above 4')
  assert.match(filtered.answer!, /150 across 2/)
  assert.equal(filtered.tables[0].focus, 'Cost')
  assert.deepEqual(filtered.tables[0].values, [80, 70])
  assert.deepEqual(filtered.tables[0].labels, ['2', '4'])
  assert.match(
    (await ask('How many distinct teams?')).answer!,
    /Team.*2 nonblank/,
  )
  assert.match(
    (await ask('What is the status for Kim?')).answer!,
    /Open.*record 1/,
  )
})
test('statistics use all valid values and handle incomplete or constant pairs', async () => {
  const r = await ask('Median hours by team')
  assert.match(r.answer!, /Design 5.*Support 5/)
  assert.deepEqual(r.tables[0].values, [5, 5])
  assert.match(reportText(r), /Median Hours/)
  assert.match((await ask('Standard deviation of Hours')).answer!, /2.55/)
  assert.match(
    (await ask('Correlation between cost and hours')).answer!,
    /1.0000 across 4/,
  )
  assert.ok(
    (
      await ask(
        'Correlation between cost and hours',
        'Cost,Hours\n1,2\n2,2\n3,2',
      )
    ).review,
  )
  assert.match(
    (await ask('What is its median?', tickets, 'What is the total cost?'))
      .answer!,
    /Median Cost is 50/,
  )
})
test('single month lookup accepts full names without an unrelated monthly comparison', async () => {
  const r = await ask(
    'What was revenue in January?',
    'Month,Revenue\nJan,25\nFeb,75',
  )
  assert.match(r.answer!, /Jan.*25/)
  assert.equal(r.tables[0].brief, undefined)
})
test('unsupported questions do not silently claim an unrelated answer', async () => {
  assert.ok((await ask('Who painted the Mona Lisa?')).review)
  assert.ok((await ask('Average hours where team equals Logistics')).review)
})
test('non-business documents return relevant evidence with references', async () => {
  const r = await run(
    [
      new File(
        [
          'Gallery admission closes at sunset.\n\nThe exhibition accepts ceramic sculptures until Friday.',
        ],
        'festival.txt',
      ),
    ],
    'When are ceramic sculptures due?',
    'Auto',
    '',
    () => {},
  )
  assert.match(r.summary, /until Friday.*\[1\]/)
})

test('a signed-in form gets an attachment with no database save and rejects foreign origins', async () => {
  const e = {
    ...env(),
    pdfFont: readFileSync('src/DejaVuSans.ttf').toString('base64'),
  }
  const report = await ask('Median hours by team')
  const post = (origin: string, user: string) =>
    handle(
      new Request('https://app.test/api/export', {
        method: 'POST',
        headers: { origin, 'oai-authenticated-user-id': user },
        body: new URLSearchParams({ report: JSON.stringify(report) }),
      }),
      e,
    )
  assert.equal((await post('https://app.test', '')).status, 401)
  assert.equal((await post('https://elsewhere.test', 'owner')).status, 403)
  const response = await post('https://app.test', 'owner')
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-disposition')!, /^attachment;/)
  assert.equal(await (await response.blob()).slice(0, 5).text(), '%PDF-')
  assert.deepEqual(await (await handle(req('reports', 'owner'), e)).json(), [])
})
import { budgetIssues } from '../src/budget'
test('multipart spreadsheet questions keep measures separate', async () => {
  const r = await ask(
    'Analyze employee performance and attrition across departments.\nFollow-ups:\n- Which department has the highest attrition rate?\n- Calculate the total number of employees.\n- Find the median salary across departments.\n- Which departments have performance above 80?\n- Is there a correlation between salary and performance?\n- Recommend three employee retention strategies.',
    'Department,Employees,Salary,Performance,Attrition\nIT,50,60000,85,5\nHR,15,40000,78,2\nMarketing,30,45000,90,8\nFinance,20,55000,88,3\nOperations,40,35000,72,12',
  )
  for (const word of [
    'Operations 30%',
    '155',
    '45,000',
    'Marketing',
    'Finance',
    'Pearson correlation',
    'recommendations',
  ])
    assert.ok(r.answer?.includes(word), r.answer)
})
test('itemized budget mismatch is flagged', () =>
  assert.match(
    budgetIssues(
      '|Item|Cost|\n|---|---|\n|A|10,000|\n|B|6,000|\n|Total|20,000|',
    )[0],
    /16,000/,
  ))
test('English prompt retries unexpected Hindi once', async () => {
  const e = { ...env(), GROQ_API_KEY: 'mock-api', GROQ_MODEL: 'mock' }
  let calls = 0
  const res = await handle(
    req('draft', 'guest', 'POST', general),
    e,
    async () =>
      ++calls === 1
        ? Response.json({ choices: [{ message: { content: 'वर्तमान लाभ' } }] })
        : mock(),
  )
  assert.equal(calls, 2)
  assert.equal(res.status, 200)
})
test('the public entry returns only a guest marker and anonymous cloud access is denied', async () => {
  const e = env()
  const entry = await handle(new Request('https://app.test/api/account'), e)
  assert.equal(entry.status, 200)
  assert.match(entry.headers.get('cache-control')!, /no-store/)
  assert.deepEqual(await entry.json(), { id: null })
  const paths = [
    ['reports', 'GET'],
    ['status', 'GET'],
    ['draft', 'POST'],
    ['export', 'POST'],
    ['reports/99/pdf', 'GET'],
    ['connection', 'PUT'],
    ['connection', 'DELETE'],
  ]
  for (const [path, method] of paths) {
    const response = await handle(
      new Request('https://app.test/api/' + path, { method }),
      e,
      async () => {
        throw Error('Unexpected provider call')
      },
    )
    assert.equal(response.status, 401, path)
  }
})
test('account responses are private, distinguish the owner and contain no secrets', async () => {
  const e = env()
  for (const user of ['guest', 'owner']) {
    const response = await handle(req('account', user), e)
    assert.deepEqual(await response.json(), {
      id: user,
      email: user + '@example.com',
      legacyOwner: user === 'owner',
    })
    assert.match(response.headers.get('cache-control')!, /no-store/)
  }
})
