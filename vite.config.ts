import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  define: {
    SITE_PREVIEW: JSON.stringify(
      process.env.SITES_MANAGED_LINUX_CONTAINER === '1' &&
        process.env.NODE_ENV !== 'production',
    ),
    SAMPLE_CSV: JSON.stringify(
      readFileSync('public/samples/Monthly sales.csv', 'utf8'),
    ),
  },
  plugins: [
    tailwindcss(),
    {
      name: 'private-preview-api',
      async configureServer(server) {
        if (process.env.SITES_MANAGED_LINUX_CONTAINER !== '1') return
        const { previewDB } = await import('./scripts/preview-db')
        const { handle } = await import('./worker/api')
        const DB = previewDB()
        const pdfFont = readFileSync('src/DejaVuSans.ttf').toString('base64')
        server.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith('/api/')) return next()
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk)
          const headers = new Headers()
          for (const key of ['content-type', 'x-nexora', 'origin'])
            if (typeof req.headers[key] === 'string')
              headers.set(key, req.headers[key])
          // The public preview uses the same anonymous entry path as a new visitor.
          const out = await handle(
            new Request('http://' + req.headers.host + req.url, {
              method: req.method,
              headers,
              body: chunks.length ? Buffer.concat(chunks) : undefined,
            }),
            { DB, pdfFont },
          )
          res.writeHead(out.status, Object.fromEntries(out.headers.entries()))
          res.end(Buffer.from(await out.arrayBuffer()))
        })
      },
    },
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 850 },
})
