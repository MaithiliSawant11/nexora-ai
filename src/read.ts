import Papa from 'papaparse'
import { unzipSync, strFromU8 } from 'fflate'
import type { Input, Table, Chunk } from './types'

export const extensions = '.txt,.pdf,.docx,.csv,.xlsx'
export function validate(files: File[]) {
  if (!files.length)
    throw Error('Attach a document or spreadsheet, or choose an example below.')
  if (
    files.length > 5 ||
    files.reduce((s, f) => s + f.size, 0) > 10 * 1024 ** 2
  )
    throw Error('Choose up to 5 files totaling 10 MB or less.')
  if (new Set(files.map((f) => f.name)).size !== files.length)
    throw Error(
      'Each file needs a different name. Remove the duplicate or rename it.',
    )
  for (const f of files) {
    if (!extensions.split(',').some((e) => f.name.toLowerCase().endsWith(e)))
      throw Error('Use PDF, DOCX, TXT, CSV or XLSX files.')
    if (!f.size) throw Error(f.name + ' is empty.')
  }
}
export function table(file: string, raw: string[][]): Table {
  const rows = raw.filter((r) => r.some((c) => c?.trim()))
  const headers = rows.shift()?.map((x) => x.trim()) || []
  if (
    rows.length < 1 ||
    headers.length < 1 ||
    headers.some((x) => !x) ||
    new Set(headers).size !== headers.length
  )
    throw Error(
      file + ' needs unique column headers and at least one data row.',
    )
  if (
    rows.length > 10000 ||
    headers.length > 80 ||
    rows.length * headers.length > 200000
  )
    throw Error(
      'Limit each sheet to 10,000 rows, 80 columns and 200,000 cells.',
    )
  if (rows.some((r) => r.length > headers.length))
    throw Error(file + ' has more values than headers. Check the delimiter.')
  return {
    file,
    headers,
    rows: rows.map((r) => headers.map((_, i) => r[i]?.trim() || '')),
  }
}
export function csv(file: string, s: string) {
  const r = Papa.parse<string[]>(s, {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', ';', '\t', '|'],
    preview: 10002,
  })
  if (r.errors.some((e) => e.type === 'Quotes'))
    throw Error('Check the quotation marks in ' + file)
  return table(file, r.data)
}
function xml(b: Uint8Array) {
  if (!b) throw Error('Missing document section.')
  const s = strFromU8(b)
  if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw Error('Invalid document markup.')
  const d = new DOMParser().parseFromString(s, 'application/xml')
  if (d.querySelector('parsererror')) throw Error('Unreadable document markup.')
  return d
}
function tags(d: Document | Element, name: string) {
  return Array.from(d.getElementsByTagNameNS('*', name))
}
function office(data: Uint8Array, file: string, out: Input) {
  let size = 0
  const parts = unzipSync(data, {
    filter: (f) => {
      if (
        !/^(word\/document|xl\/(workbook|sharedStrings|worksheets\/sheet\d+))\.xml$/.test(
          f.name,
        ) &&
        f.name !== 'xl/_rels/workbook.xml.rels'
      )
        return false
      if ((size += f.originalSize) > 12e6)
        throw Error('Expanded document exceeds 12 MB.')
      return true
    },
  })
  if (/docx$/i.test(file)) {
    const paras = tags(xml(parts['word/document.xml']), 'p')
    paras.forEach((p, i) =>
      add(
        out.docs,
        file,
        'Paragraph ' + (i + 1),
        tags(p, 't')
          .map((t) => t.textContent)
          .join(''),
      ),
    )
    return
  }
  const sheets = tags(xml(parts['xl/workbook.xml']), 'sheet')
  const id = sheets[0]?.getAttribute('r:id')
  const target =
    tags(xml(parts['xl/_rels/workbook.xml.rels']), 'Relationship')
      .find((t) => t.getAttribute('Id') === id)
      ?.getAttribute('Target') || 'worksheets/sheet1.xml'
  const sheet = xml(
    parts[target.startsWith('/') ? target.slice(1) : 'xl/' + target],
  )
  const shared = parts['xl/sharedStrings.xml']
    ? tags(xml(parts['xl/sharedStrings.xml']), 'si').map((s) => s.textContent)
    : []
  const rows = tags(sheet, 'row').map((row) => {
    const cells: string[] = []
    for (const cell of tags(row, 'c')) {
      const pos = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0] || ''
      const index = pos
        ? Array.from(pos).reduce((s, c) => s * 26 + c.charCodeAt(0) - 64, 0) - 1
        : cells.length
      if (index > 79) throw Error('Use up to 80 columns.')
      while (cells.length < index) cells.push('')
      const t = cell.getAttribute('t'),
        v = tags(cell, 'v')[0]?.textContent || ''
      cells[index] =
        t === 's'
          ? shared[Number(v)] || ''
          : t === 'inlineStr'
            ? cell.textContent || ''
            : v
    }
    return cells
  })
  out.tables.push(table(file, rows))
  out.warnings.push(
    file +
      ' uses the first sheet, raw values and cached formulas. Excel dates may appear as serial numbers.',
  )
}
function add(docs: Chunk[], file: string, loc: string, t: string) {
  const s = t.replace(/\s+/g, ' ').trim()
  if (!s) return
  if (s.length > 500000)
    throw Error('Please split long documents into smaller files.')
  for (let a = 0; a < s.length;) {
    let z = Math.min(a + 540, s.length)
    if (z < s.length) {
      const end = s.lastIndexOf('. ', z)
      if (end > a + 260) z = end + 1
    }
    docs.push({ file, loc, text: s.slice(a, z) })
    if (docs.length > 2500)
      throw Error('Use fewer than 2,500 text passages per run.')
    a = z === s.length ? z : z - 60
  }
}
export async function read(files: File[]) {
  validate(files)
  const out: Input = { docs: [], tables: [], warnings: [] }
  for (const f of files) {
    const file = f.name,
      n = out.docs.length,
      m = out.tables.length
    try {
      if (/\.pdf$/i.test(file)) {
        const lib = await import('pdfjs-dist')
        lib.GlobalWorkerOptions.workerSrc = (
          await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        ).default
        const task = lib.getDocument({
          data: await f.arrayBuffer(),
          useSystemFonts: true,
        })
        try {
          const pdf = await task.promise
          if (pdf.numPages > 100) throw Error('Limit each PDF to 100 pages.')
          let skipped = 0
          for (let i = 1; i <= pdf.numPages; i++) {
            const p = await pdf.getPage(i)
            const s = (await p.getTextContent()).items
              .map((t) => ('str' in t ? t.str : ''))
              .join(' ')
            if (!s.trim()) skipped++
            add(out.docs, file, 'Page ' + i, s)
          }
          if (skipped)
            out.warnings.push(
              file +
                ' has ' +
                skipped +
                ' pages without readable text. OCR is unavailable.',
            )
        } finally {
          await task.destroy()
        }
      } else if (/\.(xlsx|docx)$/i.test(file))
        office(new Uint8Array(await f.arrayBuffer()), file, out)
      else {
        const s = new TextDecoder('utf-8', { fatal: true }).decode(
          await f.arrayBuffer(),
        )
        if (s.includes('\0')) throw Error('Choose UTF-8 text.')
        if (/csv$/i.test(file)) out.tables.push(csv(file, s))
        else
          s.split(/\n\s*\n/).forEach((t, i) =>
            add(out.docs, file, 'Paragraph ' + (i + 1), t),
          )
      }
      if (n === out.docs.length && m === out.tables.length)
        throw Error('No readable content. For scans, run OCR first.')
    } catch (e) {
      throw Error(file + ' — ' + (e as Error).message)
    }
  }
  return out
}
