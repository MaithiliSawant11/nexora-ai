import { handle, type Environment } from './api'
declare const ROOT_HTML: string
declare const PDF_FONT: string
export default {
  async fetch(
    request: Request,
    env: Environment & {
      ASSETS?: { fetch(request: Request): Promise<Response> }
    },
  ) {
    const path = new URL(request.url).pathname
    if (path.startsWith('/api/'))
      return handle(request, {
        DB: env.DB,
        NEXORA_OWNER_EMAIL: env.NEXORA_OWNER_EMAIL,
        NEXORA_WRAPPING_KEY: env.NEXORA_WRAPPING_KEY,
        GROQ_API_KEY: env.GROQ_API_KEY,
        GROQ_MODEL: env.GROQ_MODEL,
        pdfFont: PDF_FONT,
      })
    if (path === '/' || path === '/index.html')
      return new Response(ROOT_HTML, {
        headers: {
          'content-type': 'text/html; charset=UTF-8',
          'cache-control': 'no-cache',
        },
      })
    if (env.ASSETS) return env.ASSETS.fetch(request)
    return new Response('Not found', { status: 404 })
  },
}
