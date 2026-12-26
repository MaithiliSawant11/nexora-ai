import { numeric, format } from './analysis'
import { extract } from './synthesis'
import type { Analysis, Chunk, Table } from './types'
const months =
  'January February March April May June July August September October November December'.split(
    ' ',
  )
export const month = (s: string) =>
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
export type MonthComparison = {
  baseline: string
  period: string
  baselineRecord: number
  periodRecord: number
  finding: string
  rows: { label: string; before: string; after: string; difference: string }[]
  breakdown?: string
}
export function comparisonSource(file: string, c: MonthComparison) {
  return (
    file +
    ' · ' +
    c.baseline +
    ' is record ' +
    c.baselineRecord +
    ' and ' +
    c.period +
    ' is record ' +
    c.periodRecord +
    '. Records count nonblank data rows after the header.'
  )
}
export type Brief = {
  comparison?: MonthComparison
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
  if (m < 0 || j < 0) return
  const specific = [
    ...new Set(
      query
        .replace(
          /\bmay (?=i|we|have|be|affect|explain|cause|impact|change)\b/gi,
          '',
        )
        .split(/[^a-z]+/i)
        .map(month)
        .filter((i) => i >= 0),
    ),
  ]
  // A lookup or statistic should not trigger the automatic peak-to-trough story.
  if (
    specific.length === 1 ||
    /\b(median|average|mean|standard deviation|stddev|correlation|where|above|below|at least|at most|more than|less than|distinct|count)\b/i.test(
      query,
    )
  )
    return
  function unavailable(reason: string) {
    t.comparisonIssue = reason
    t.warnings.push(reason)
  }
  if (rows.length > 12 || rows.length < 2) {
    if (specific.length === 2)
      unavailable(
        'A monthly comparison needs at least two months in one year, with one record per month.',
      )
    return
  }
  const codes = rows.map((r) => month(r[m]))
  const amounts = rows.map((r) => numeric(r[j]))
  if (
    codes.includes(-1) ||
    new Set(codes).size !== codes.length ||
    amounts.some((v) => v === null || v < 0) ||
    rows.some((r) => r[j].includes('%'))
  ) {
    if (specific.length === 2)
      unavailable(
        'Check the month names, repeated periods and revenue values before comparing these months.',
      )
    return
  }
  if (specific.some((x) => !codes.includes(x))) {
    unavailable(
      'Missing from ' +
        table.file +
        ' — ' +
        specific
          .filter((x) => !codes.includes(x))
          .map((x) => months[x])
          .join(', ') +
        '. No comparison was made for the requested periods.',
    )
    return
  }
  const years = headers.findIndex((x) => /^year$/i.test(x))
  if (years >= 0 && new Set(rows.map((r) => r[years])).size !== 1) {
    unavailable(
      'The records span different years. Filter to a single year before comparing monthly figures.',
    )
    return
  }
  const values = amounts as number[]
  const high = values.indexOf(Math.max(...values)),
    low = values.indexOf(Math.min(...values))
  const raw = rows.map((r) => r[j]).join(' ')
  if (
    new Set(raw.match(/[₹$£€]/g)).size > 1 ||
    (/\binr\b/i.test(t.focus) && /[$£€]/.test(raw))
  ) {
    unavailable(
      'The revenue column mixes currencies. Convert to one currency before comparing periods.',
    )
    return
  }
  if (high === low && specific.length !== 2) return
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
  const chosen = specific.length
    ? specific.map((i) => codes.indexOf(i))
    : [low, high]
  const orderCount = (index: number) => {
    if (o < 0 || /[%₹$£€]/.test(rows[index][o])) return null
    const n = numeric(rows[index][o])
    return n !== null && Number.isSafeInteger(n) && n > 0 ? n : null
  }
  let comparison: MonthComparison | undefined
  if (chosen.length === 2) {
    let [a, b] = chosen
    if (specific.length) {
      // “A vs B” uses B as the baseline. “From A to B” follows the requested direction.
      const against =
        /\b(?:vs|versus|against|compared (?:with|to)|relative to)\b/i.test(
          query,
        )
      if (against || (!/\bfrom\b/i.test(query) && codes[a] > codes[b]))
        [a, b] = [b, a]
    }
    const baseline = months[codes[a]],
      period = months[codes[b]]
    const before = values[a],
      after = values[b],
      difference = after - before
    const rate = before > 0 ? (difference / before) * 100 : undefined
    const percent =
      rate !== undefined && Number.isFinite(rate) && difference !== 0
        ? ' (' + pct(rate) + ')'
        : ''
    const finding =
      period +
      ' ' +
      t.focus.toLowerCase() +
      (difference === 0
        ? ' matched ' + baseline + ' at ' + fmt(after) + '.'
        : ' was ' +
          fmt(Math.abs(difference)) +
          percent +
          (difference > 0 ? ' higher' : ' lower') +
          ' than in ' +
          baseline +
          '.') +
      (before === 0
        ? ' Percentage change is undefined from a zero baseline.'
        : '')
    const line = (
      label: string,
      x: number,
      y: number,
      print: (v: number) => string,
    ) => ({
      label,
      before: print(x),
      after: print(y),
      difference: (y > x ? '+' : y < x ? '−' : '') + print(Math.abs(y - x)),
    })
    comparison = {
      baseline,
      period,
      baselineRecord: a + 1,
      periodRecord: b + 1,
      finding,
      rows: [line(t.focus, before, after, fmt)],
    }
    const n0 = orderCount(a),
      n1 = orderCount(b)
    if (n0 !== null && n1 !== null) {
      comparison.rows.push(
        line('Orders', n0, n1, format),
        line('Per order', before / n0, after / n1, fmt),
      )
      const d = decompose(before, after, n0, n1)
      if (d) comparison.breakdown = splitContribution(currency, d)
    }
    if (
      month(rows[comparison.baselineRecord - 1][m]) !== month(baseline) ||
      month(rows[comparison.periodRecord - 1][m]) !== month(period) ||
      numeric(rows[comparison.baselineRecord - 1][j]) !== before ||
      numeric(rows[comparison.periodRecord - 1][j]) !== after ||
      Math.abs(before + difference - after) > 1e-8 * Math.max(1, before, after)
    )
      throw Error('Monthly comparison could not be reconciled with the source.')
    t.checks.push(
      'Matched both ' +
        t.focus.toLowerCase() +
        ' amounts to records ' +
        (a + 1) +
        ' and ' +
        (b + 1) +
        ' in ' +
        table.file +
        ' and checked the difference.',
    )
  }
  for (const i of chosen) {
    const period = months[codes[i]],
      prev = codes.indexOf(codes[i] - 1)
    if (prev < 0) continue
    const n0 = orderCount(prev),
      n1 = orderCount(i)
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
  if (!drivers.length && !comparison) return
  if (!drivers.length && comparison && high !== low) {
    suggestions.push(
      'Compare ' +
        comparison.baseline +
        ' and ' +
        comparison.period +
        ' by sales channel and product to see where the difference arose.',
    )
  }
  // Use calendar order for the chart. Record references still refer to the input.
  const order = codes.map((_, i) => i).sort((a, b) => codes[a] - codes[b])
  t.labels = order.map((i) => rows[i][m])
  t.values = order.map((i) => values[i])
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
  if (drivers.length || comparison?.breakdown)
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
    ...(comparison ? { comparison } : {}),
    currency,
    headline:
      (high === low
        ? t.focus + ' stayed at ' + fmt(stat.max) + ' throughout the table.'
        : headline) + conclusion,
    drivers,
    total: fmt(stat.total),
    average: fmt(stat.average),
    gap: fmt(stat.max - stat.min),
  }
  return t.brief
}
export function contribution(t: Analysis, d: Driver) {
  return splitContribution(t.brief?.currency, d)
}
function splitContribution(
  currency: string | undefined,
  d: Pick<Driver, 'volumeImpact' | 'basketImpact' | 'amount'>,
) {
  const signed = (v: number) =>
    (v < 0 ? '−' : v > 0 ? '+' : '') + money(Math.abs(v), currency)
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
