import type { Chunk } from './types'
const stops = new Set(
  'a an on of and as for is was were at in the it which to about what why where are how when can will that these those this me give from with by their i my does could you would should please do has have into many did who there our we or any your both two show key document documents file files policy policies say tell compare analyze suggest analysis differences explain report using provide identify generate between summarize summarise summary main findings insights important points create major information all write based data professional business prepare'.split(
    ' ',
  ),
)
const aliases = [
  ['employee', 'staff', 'worker', 'personnel'],
  ['vacation', 'leave', 'holiday'],
  ['paid', 'pay'],
  ['refund', 'reimbursement'],
  ['cost', 'expense', 'spending'],
  ['revenue', 'sale', 'income'],
  ['deadline', 'due'],
  ['inventory', 'stock'],
  ['termination', 'dismissal'],
  ['shipment', 'shipping', 'delivery'],
  ['goal', 'target', 'objective'],
]
function tokens(s: string) {
  s = s
    .replace(
      /\b(?:working? from home|work from home|home office|remote working|telecommuting)\b/gi,
      'remote work',
    )
    .replace(/\b(?:time off|annual holiday)\b/gi, 'leave')
    .replace(/\b(?:money back|money returned)\b/gi, 'refund')
  return (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter((x) => !stops.has(x))
    .map((x) => x.replace(/ies$/, 'y').replace(/([^s])s$/, '$1'))
}
function vector(words: string[], dict: Record<string, number[]>) {
  const a = new Float64Array(50)
  let count = 0
  for (const w of words) {
    const v = Object.hasOwn(dict, w) && dict[w]
    if (v) {
      count++
      for (let i = 0; i < 50; i++) a[i] += v[i]
    }
  }
  const norm = count ? Math.hypot(...a) : 1
  return a.map((x) => x / norm)
}
export function rank(
  docs: Chunk[],
  query: string,
  dict: Record<string, number[]>,
  method = 'hybrid',
) {
  const q = [...new Set(tokens(query))].slice(0, 55),
    qw = vector(q, dict)
  const terms = docs.map((d) => tokens(d.text)),
    avg = terms.reduce((s, w) => s + w.length, 0) / terms.length || 1
  const tf = terms.map((w) => {
    const map = new Map<string, number>()
    for (const t of w) map.set(t, (map.get(t) || 0) + 1)
    return map
  })
  const keys = q.map((w) => {
    const n = tf.filter((f) => f.has(w)).length
    return {
      w,
      idf: Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)),
      group: aliases.find((a) => a.includes(w)),
    }
  })
  const overview =
    (!q.length && !/\b(who|where|when|why)\b/i.test(query)) ||
    /\b(summari[zs]e|summary|overview|report|key (points|findings))\b/i.test(
      query,
    )
  const rows = docs.map((d, i) => {
    const v = vector(terms[i], dict),
      cos = v.reduce((s, x, j) => s + x * qw[j], 0)
    let bm = 0,
      cover = 0
    for (const { w, idf, group } of keys) {
      const f = tf[i].get(w) || 0
      bm +=
        (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * terms[i].length) / avg))
      if (f) cover++
      else if (group?.some((x) => tf[i].has(x))) cover += 0.95
    }
    const phrase =
      q.length > 1 && terms[i].join(' ').includes(q.join(' ')) ? 1 : 0
    return { d, bm, cos, cover, phrase, i }
  })
  const sorted = (k: 'bm' | 'cos') => [...rows].sort((a, b) => b[k] - a[k])
  const lex = sorted('bm'),
    dense = sorted('cos')
  const lexRank = new Map(lex.map((x, i) => [x, i])),
    denseRank = new Map(dense.map((x, i) => [x, i]))
  const scored = rows.map((x) => ({
    ...x,
    score:
      method === 'bm25'
        ? x.bm
        : method === 'vector'
          ? x.cos
          : (x.bm ? 1 / (10 + lexRank.get(x)!) : 0) +
            (x.cos > 0 ? 1 / (10 + denseRank.get(x)!) : 0) +
            0.18 * x.cover +
            0.06 * x.phrase,
  }))
  return scored
    .filter((x) => method !== 'hybrid' || overview || x.cover >= 0.75)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.d)
}
export function select(ranked: Chunk[]) {
  const out: Chunk[] = [],
    seen = new Set<string>()
  for (const d of ranked)
    if (!seen.has(d.file)) {
      out.push(d)
      seen.add(d.file)
    }
  for (const d of ranked)
    if (
      out.length < 5 &&
      !out.includes(d) &&
      out.filter((x) => x.file === d.file).length < 2
    )
      out.push(d)
  return out
}
