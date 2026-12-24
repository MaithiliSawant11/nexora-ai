// Intercept only OS shares. Avoid caching private pages, reports or originals.
const pending = new Map()
const lifetime = 90000
const page = (fragment) =>
  Response.redirect(
    new URL('/#receive=' + fragment, self.location.origin).href,
    303,
  )
self.addEventListener('activate', (event) =>
  event.waitUntil(self.clients.claim()),
)
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (
    request.method !== 'POST' ||
    url.origin !== self.location.origin ||
    url.pathname !== '/receive-files'
  )
    return
  event.respondWith(receive(request))
})
async function receive(request) {
  try {
    if (Number(request.headers.get('content-length')) > 11 * 1024 * 1024)
      return page('size')
    const files = (await request.formData()).getAll('files')
    if (!files.length || files.some((f) => typeof f === 'string' || !f.size))
      return page('empty')
    if (
      files.length > 5 ||
      files.reduce((sum, f) => sum + f.size, 0) > 10 * 1024 * 1024
    )
      return page('size')
    if (pending.size >= 3) return page('busy')
    const key = crypto.randomUUID()
    pending.set(key, { files, expires: Date.now() + lifetime })
    setTimeout(() => pending.delete(key), lifetime)
    return page(key)
  } catch {
    return page('empty')
  }
}
self.addEventListener('message', (event) => {
  const { data, ports, source } = event
  if (
    data?.type !== 'claim-files' ||
    !ports[0] ||
    !source?.url ||
    new URL(source.url).origin !== self.location.origin
  )
    return
  const record = pending.get(data.key)
  pending.delete(data.key)
  ports[0].postMessage(
    record && record.expires > Date.now() ? record.files : [],
  )
})
