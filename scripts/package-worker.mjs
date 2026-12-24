import { build } from 'esbuild'
import { readFileSync, mkdirSync, copyFileSync } from 'node:fs'
const html = readFileSync('dist/client/index.html', 'utf8')
await build({
  entryPoints: ['worker/index.ts'],
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  bundle: true,
  minify: true,
  outfile: 'dist/server/index.js',
  define: {
    ROOT_HTML: JSON.stringify(html),
    PDF_FONT: JSON.stringify(
      readFileSync('src/DejaVuSans.ttf').toString('base64'),
    ),
  },
})
mkdirSync('dist/.openai', { recursive: true })
copyFileSync('.openai/hosting.json', 'dist/.openai/hosting.json')
