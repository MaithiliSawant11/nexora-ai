import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { deviceFiles, saveLocal, claimShare } from '../src/device'
import { runInNewContext } from 'node:vm'

test('extensionless phone documents use known MIME types without overriding file names', () => {
  const docs = deviceFiles([
    new File(['sample'], 'Quarterly review', { type: 'application/pdf' }),
    new File(['a,b'], 'Sales', { type: 'text/csv' }),
  ])
  assert.deepEqual(
    docs.map((f) => f.name),
    ['Quarterly review.pdf', 'Sales.csv'],
  )
  assert.throws(() =>
    deviceFiles([new File(['x'], 'a.exe', { type: 'text/plain' })]),
  )
  assert.throws(() => deviceFiles([new File(['x'], 'missing')]))
  assert.throws(
    () =>
      deviceFiles([
        new File(['x'], 'a.csv'),
        new File(['x'], 'a', { type: 'text/csv' }),
      ]),
    /different name/,
  )
})
test('device PDF writes the selected file and waits for a successful close', async () => {
  const events: string[] = []
  const f = new File(['%PDF-'], 'test.pdf', { type: 'application/pdf' })
  await saveLocal(f, async (options) => {
    assert.equal(options.suggestedName, f.name)
    return {
      async createWritable() {
        return {
          async write(file) {
            assert.equal(file, f)
            events.push('write')
          },
          async close() {
            events.push('close')
          },
          async abort() {
            events.push('abort')
          },
        }
      },
    }
  })
  assert.deepEqual(events, ['write', 'close'])
})
test('an interrupted save aborts the write instead of reporting success', async () => {
  let aborted = false
  await assert.rejects(
    saveLocal(new File(['x'], 'file.pdf'), async () => ({
      async createWritable() {
        return {
          async write() {
            throw Error('No space')
          },
          async close() {
            assert.fail()
          },
          async abort() {
            aborted = true
          },
        }
      },
    })),
    /No space/,
  )
  assert.ok(aborted)
})
test('installed app accepts a single-use local transfer without any network request', async () => {
  const origin = 'https://app.example'
  const handlers: Record<string, (e: unknown) => void> = {}
  const self = {
    location: { origin },
    addEventListener(k: string, cb: (e: unknown) => void) {
      handlers[k] = cb
    },
  }
  runInNewContext(readFileSync('public/share-worker.js', 'utf8'), {
    self,
    crypto,
    URL,
    Response,
    Date,
    setTimeout: () => 0,
  })
  const manifest = JSON.parse(
    readFileSync('public/manifest.webmanifest', 'utf8'),
  )
  const data = new FormData()
  data.append('files', new File(['a,b\n1,2'], 'data.csv', { type: 'text/csv' }))
  let response: Promise<Response> | undefined
  const post = () =>
    handlers.fetch({
      request: new Request(origin + manifest.share_target.action, {
        method: 'POST',
        body: data,
      }),
      respondWith(r: Promise<Response>) {
        response = r
      },
    })
  post()
  const result = await response!
  assert.equal(result.status, 303)
  const key = new URL(result.headers.get('location')!).hash.slice(
    '#receive='.length,
  )
  const reg = {
    active: {
      postMessage(d: unknown, ports: MessagePort[]) {
        handlers.message({ source: { url: origin + '/' }, data: d, ports })
      },
    },
  } as unknown as ServiceWorkerRegistration
  const received = await claimShare(key, Promise.resolve(reg))
  assert.equal(received[0].name, 'data.csv')
  assert.equal(await received[0].text(), 'a,b\n1,2')
  await assert.rejects(claimShare(key, Promise.resolve(reg)), /expired/)
  for (let i = 0; i < 5; i++)
    data.append('files', new File(['a'], 'f' + i + '.txt'))
  post()
  assert.equal(
    (await response!).headers.get('location'),
    origin + '/#receive=size',
  )
})
test('cancelling the destination picker never claims to have written a file', async () => {
  const cancelled = new DOMException('Cancelled', 'AbortError')
  await assert.rejects(
    saveLocal(new File(['x'], 'test.pdf'), async () => {
      throw cancelled
    }),
    { name: 'AbortError' },
  )
})
