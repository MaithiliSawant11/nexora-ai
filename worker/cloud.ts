import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import sirv from 'sirv'
import { cloudRequest } from './cloud-api'

const env = process.env,
  port = Number(env.PORT || 3000)
const origin =
  env.APP_ORIGIN || env.RENDER_EXTERNAL_URL || 'http://localhost:' + port
const config = {
  origin,
  url: env.SUPABASE_URL!,
  publishable: env.SUPABASE_PUBLISHABLE_KEY!,
  GROQ_API_KEY: env.GROQ_API_KEY?.trim(),
  GROQ_MODEL: env.GROQ_MODEL,
  google: env.GOOGLE_LOGIN === 'true',
  pdfFont: readFileSync('src/DejaVuSans.ttf').toString('base64'),
}
if (!config.url || !config.publishable || new URL(origin).origin !== origin)
  throw Error('Check Supabase and APP_ORIGIN configuration')
const assets = sirv('dist', { etag: true })
createServer(async (req, res) => {
  try {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    const path = req.url || '/'
    if (!path.startsWith('/api/')) {
      if (env.RENDER_EXTERNAL_URL && origin !== env.RENDER_EXTERNAL_URL) {
        res.writeHead(302, { location: origin })
        res.end()
        return
      }
      assets(req, res)
      return
    }
    const headers = new Headers()
    for (const k of ['origin', 'content-type', 'cookie', 'x-nexora']) {
      const val = req.headers[k]
      if (typeof val === 'string') headers.set(k, val)
    }
    let size = 0
    const chunks: Buffer[] = []
    for await (const chunk of req) {
      size += chunk.length
      if (size > 1200000) {
        res.writeHead(413, { 'Content-Type': 'application/json' })
        res.end('{"error":"Request too large."}')
        return
      }
      chunks.push(chunk)
    }
    const request = new Request(origin + path, {
      method: req.method,
      headers,
      body: size ? Buffer.concat(chunks) : undefined,
    })
    const answer = await cloudRequest(request, config)
    res.statusCode = answer.status
    answer.headers.forEach((v, k) => {
      if (k !== 'set-cookie') res.setHeader(k, v)
    })
    const cookies = answer.headers.getSetCookie()
    if (cookies.length) res.setHeader('Set-Cookie', cookies)
    res.end(Buffer.from(await answer.arrayBuffer()))
  } catch {
    res.statusCode = 500
    res.end()
  }
}).listen(port, '0.0.0.0', () =>
  console.log('Nexora listening on port ' + port),
)
