import { numeric, format } from './analysis'
import { extract } from './synthesis'
import type { Analysis, Chunk, Table } from './types'
const months =
  'January February March April May June July August September October November December'.split(
    ' ',
  )
const month = (s: string) =>
  months.findIndex((m) =>
    [m, m.slice(0, 3)].some((w) => w.toLowerCase() === s.toLowerCase()),
  )
const pct = (v: number) => Math.abs(v).toFixed(2) + '%'
const delta = (v: number) =>
  v === 0 ? 'held steady' : (v < 0 ? 'fell ' : 'rose ') + pct(v)
const money = (v: number, currency?: string) =>
  currency === 'INR'
    ? v.toLocaleString('en-IN', {
        style: 'currency',
        currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      })
    : v.toLocaleString('en-US', { maximumFractionDigits: 2 })
export function display(t: Analysis, n: number, column = t.focus) {
  return t.brief && column === t.focus ? money(n, t.brief.currency) : format(n)
}
export type Driver = {
  period: string
  baseline: string
  change: number
  orders: number
  perOrder: number
  volumeImpact: number
  basketImpact: number
  amount: number
  sentence: string
  evidence: string
}
export type Brief = {
  currency?: string
  headline: string
  drivers: Driver[]
  total: string
  average: string
  gap: string
}
export function decompose(
  before: number,
  after: number,
  n0: number,
  n1: number,
) {
  if (
    before <= 0 ||
    after < 0 ||
    !Number.isSafeInteger(n0) ||
    !Number.isSafeInteger(n1) ||
    n0 <= 0 ||
    n1 <= 0
  )
    return
  const a = before / n0,
    b = after / n1
  const volumeImpact = ((n1 - n0) * (a + b)) / 2,
    basketImpact = ((b - a) * (n1 + n0)) / 2
  if (
    !Number.isFinite(volumeImpact + basketImpact) ||
    Math.abs(volumeImpact + basketImpact - (after - before)) >
      1e-8 * Math.max(1, before, after)
  )
    return
  return {
    change: 100 * (after / before - 1),
    orders: 100 * (n1 / n0 - 1),
    perOrder: 100 * (b / a - 1),
    volumeImpact,
    basketImpact,
    amount: after - before,
  }
}
function context(period: string, quotes: Chunk[]) {
  const key = period.toLowerCase()
  const matches = quotes
    .map((q, i) => ({ i, lines: extract(q).split(/(?<=[.!?])\s+/) }))
    .filter((q) =>
      q.lines.some((s) =>
        s
          .toLowerCase()
          .split(/[^a-z]+/)
          .some((w) => w === key || w === key.slice(0, 3)),
      ),
    )
  return matches
    .map(({ i, lines }) => {
      const relevant = lines.filter((s) =>
        s
          .toLowerCase()
          .split(/[^a-z]+/)
          .some((w) => w === key || w === key.slice(0, 3)),
      )
      const mixed = lines.some((s) =>
        s
          .split(/[^a-z]+/i)
          .some((w) => month(w) >= 0 && month(w) !== month(period)),
      )
      return (
        (mixed ? relevant : lines).slice(0, 4).join(' ') + ' [' + (i + 1) + ']'
      )
    })
    .slice(0, 2)
    .join(' ')
}
export function businessBrief(
  t: Analysis,
  table: Table,
  quotes: Chunk[],
  query: string,
) {
  if (
    !/^(revenue|sales|gross sales|net sales|sales revenue|total revenue)(?:\s*\(?inr\)?)?$/i.test(
      t.focus,
    ) ||
    !/^month$/i.test(t.axis)
  )
    return
  const { rows, headers } = table
  const m = headers.indexOf(t.axis),
    j = headers.indexOf(t.focus),
    o = headers.findIndex((h) =>
      /^(orders|order count|number of orders|total orders)$/i.test(h),
    )
  if (m < 0 || o < 0 || j < 0 || rows.length < 2 || rows.length > 12) return
  const codes = rows.map((r) => month(r[m]))
  const amounts = rows.map((r) => numeric(r[j]))
  if (
    codes.includes(-1) ||
    new Set(codes).size !== codes.length ||
    amounts.some((v) => v === null || v < 0) ||
    rows.some((r) => r[j].includes('%'))
  )
    return
  const values = amounts as number[]
  const high = values.indexOf(Math.max(...values)),
    low = values.indexOf(Math.min(...values))
  if (high === low) return
  const raw = rows.map((r) => r[j]).join(' ')
  const inr =
    /₹|\binr\b/i.test(raw + ' ' + t.focus) ||
    quotes.some((q) => /\b(?:revenue|sales)\b[^.!?]{0,40}\bINR\b/i.test(q.text))
  const currency =
    inr &&
    !/[$£€]|\b(?:USD|EUR|GBP)\b/i.test(
      raw + ' ' + quotes.map((q) => q.text).join(' '),
    )
      ? 'INR'
      : undefined
  const fmt = (v: number) => money(v, currency)
  const stat = t.stats.find((s) => s.name === t.focus)!
  const headline =
    t.focus +
    ' peaked at ' +
    fmt(stat.max) +
    ' in ' +
    months[codes[high]] +
    ' and reached its low of ' +
    fmt(stat.min) +
    ' in ' +
    months[codes[low]] +
    '.'
  const drivers: Driver[] = []
  const suggestions: string[] = []
  const specific = query
    .replace(
      /\bmay (?=i|we|have|be|affect|explain|cause|impact|change)\b/gi,
      '',
    )
    .split(/[^a-z]+/i)
    .map(month)
    .filter((i) => i >= 0)
  const chosen = specific.length
    ? Array.from(
        new Set(specific.map((i) => codes.indexOf(i)).filter((i) => i >= 0)),
      )
    : [low, high]
  if (specific.some((x) => !codes.includes(x)))
    t.warnings.push('One or more requested months are missing from the table.')
  for (const i of chosen) {
    const period = months[codes[i]],
      prev = codes.indexOf(codes[i] - 1)
    if (prev < 0) continue
    const n0 = numeric(rows[prev][o]),
      n1 = numeric(rows[i][o])
    if (n0 === null || n1 === null) continue
    const d = decompose(values[prev], values[i], n0, n1)
    if (!d) continue
    const baseline = months[codes[prev]]
    const evidence = context(period, quotes)
    const sentence =
      period +
      ' vs ' +
      baseline +
      ' — ' +
      t.focus +
      ' ' +
      delta(d.change) +
      ' to ' +
      fmt(values[i]) +
      '. Orders ' +
      delta(d.orders) +
      ' and revenue per order ' +
      delta(d.perOrder) +
      '.'
    drivers.push({ period, baseline, ...d, sentence, evidence })
    const dominant = Math.abs(d.volumeImpact) > Math.abs(d.basketImpact)
    if (
      /\b(stock shortages?|stockouts?|inventory|shipment|shipping delay)\b/i.test(
        evidence,
      )
    ) {
      suggestions.push(
        'Check ' +
          period +
          ' daily orders against stock availability by product. Compare affected and unaffected products before estimating lost sales.',
      )
    } else if (/\b(campaign|promotion|launch)\b/i.test(evidence)) {
      suggestions.push(
        'Compare ' +
          period +
          ' orders by campaign exposure and product launch status. Use a holdout group in the next campaign to estimate the lift.',
      )
    } else
      suggestions.push(
        dominant
          ? 'Break down the ' +
              period +
              ' order change by channel and compare conversion rates with ' +
              baseline +
              '.'
          : 'Compare product mix, discounts and units per order in ' +
              period +
              ' and ' +
              baseline +
              '.',
      )
  }
  if (!drivers.length) return
  for (const h of t.stats.filter((x) => x.missing)) {
    const where = rows
      .filter((r) =>
        /^(?:n\/?a|null|nan|-)?$/i.test(r[headers.indexOf(h.name)]),
      )
      .map((r) => months[month(r[m])])
    if (where.length)
      suggestions.push(
        'Recover the missing ' +
          h.name.toLowerCase() +
          ' for ' +
          where.join(', ') +
          '. The reported total covers ' +
          h.count +
          ' numeric entries out of ' +
          rows.length +
          '.',
      )
  }
  t.actions = [
    ...suggestions,
    ...t.actions.filter(
      (x) =>
        !x.startsWith('Compare the records') &&
        (!suggestions.some((a) => a.startsWith('Recover')) ||
          !x.startsWith('Review ')),
    ),
  ]
  t.insights = t.insights
    .filter((x) => x.includes('IQR'))
    .map((x) =>
      x.replace(
        /\(([0-9,.]+)\)/g,
        (_, v) => '(' + fmt(Number(v.replaceAll(',', ''))) + ')',
      ),
    )
  if (drivers.some((x) => x.evidence))
    t.warnings.push(
      'The dates match the notes. Monthly figures alone cannot establish a cause or quantify lost sales.',
    )
  const first = codes.indexOf(Math.min(...codes)),
    last = codes.indexOf(Math.max(...codes))
  if (values[first] > 0)
    t.insights.unshift(
      'From ' +
        months[codes[first]] +
        ' to ' +
        months[codes[last]] +
        ', ' +
        t.focus.toLowerCase() +
        ' ' +
        delta((values[last] / values[first] - 1) * 100) +
        '.',
    )
  t.checks.push(
    'Checked that the order-volume and revenue-per-order contributions add up to each revenue change.',
  )
  const volumeLed = drivers.every(
    (d) => Math.abs(d.volumeImpact) > Math.abs(d.basketImpact),
  )
  const conclusion =
    volumeLed &&
    drivers.length === 2 &&
    drivers.some((d) => d.period === months[codes[high]]) &&
    drivers.some((d) => d.period === months[codes[low]])
      ? ' In both months, changes in order volume accounted for more of the month-to-month movement than changes in revenue per order.'
      : ''
  t.brief = {
    currency,
    headline: headline + conclusion,
    drivers,
    total: fmt(stat.total),
    average: fmt(stat.average),
    gap: fmt(stat.max - stat.min),
  }
  return t.brief
}
export function contribution(t: Analysis, d: Driver) {
  const signed = (v: number) =>
    (v < 0 ? '−' : v > 0 ? '+' : '') + money(Math.abs(v), t.brief?.currency)
  return (
    'Order volume ' +
    signed(d.volumeImpact) +
    ' · Revenue per order ' +
    signed(d.basketImpact) +
    ' · Net change ' +
    signed(d.amount)
  )
}
export const methodNote =
  'Each contribution uses the average of the other factor across the two months. Figures are rounded independently.'
