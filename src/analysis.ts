import type { Table, Analysis, Stat } from './types'
export const format = (n: number) =>
  n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const empty = (s: string) => /^(?:n\/?a|null|nan|-)??$/i.test(s.trim())
export function numeric(v: string) {
  const s = v.replace(/^[$€£₹]\s*/, '').replace(/%$/, '')
  if (
    !/^[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}|\d+)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(
      s,
    )
  )
    return null
  const n = Number(s.replaceAll(',', ''))
  if (!Number.isFinite(n) || Math.abs(n) > 1e100)
    throw Error('A number exceeds the supported range.')
  return n
}
export function analyze(t: Table, query: string): Analysis {
  const { file, headers, rows } = t,
    count = rows.length,
    width = headers.length
  const stats: Stat[] = [],
    warnings: string[] = [],
    checks: string[] = [],
    actions: string[] = [],
    insights: string[] = []
  let missing = 0
  for (let j = 0; j < width; j++) {
    const column = rows.map((r) => r[j]),
      filled = column.filter((x) => !empty(x)),
      nums = filled.map(numeric).filter((x) => x !== null)
    missing += count - filled.length
    if (nums.length === 0 || nums.length < filled.length * 0.8) continue
    const total = nums.reduce((a, b) => a + b, 0)
    if (nums.length < filled.length)
      warnings.push(
        headers[j] +
          ': ' +
          (filled.length - nums.length) +
          ' nonnumeric entries excluded.',
      )
    if (filled.some((v) => v.endsWith('%')))
      warnings.push(
        headers[j] + ' uses percentage points. Check for mixed units.',
      )
    stats.push({
      name: headers[j],
      count: nums.length,
      total,
      average: total / nums.length,
      min: Math.min(...nums),
      max: Math.max(...nums),
      missing: count - filled.length,
    })
  }
  const duplicates = count - new Set(rows.map((r) => JSON.stringify(r))).size
  if (duplicates)
    actions.push(
      'Check ' +
        duplicates +
        ' repeated row' +
        (duplicates === 1 ? '' : 's') +
        ' in ' +
        file +
        ' before removing them. They are included in totals.',
    )
  if (missing)
    actions.push(
      'Review ' +
        missing +
        ' missing cell' +
        (missing === 1 ? '' : 's') +
        ' in ' +
        file +
        '. Missing values are excluded from averages.',
    )
  const q = query.toLowerCase()
  const mentioned = (s: string) =>
    q.split(/[^\p{L}\d]+/u).includes(s.toLowerCase()) ||
    (s.length > 2 && q.includes(s.toLowerCase()))
  const priority = (s: Stat) =>
    mentioned(s.name)
      ? 10 + (1 - q.indexOf(s.name.toLowerCase()) / Math.max(q.length, 1))
      : /^(sales|revenue|amount|profit|income|total|price)$/i.test(s.name)
        ? 5
        : /^(?:id|year|month|day|date|index|serial)$/i.test(s.name)
          ? -1
          : 0
  const focus =
    [...stats].sort((a, b) => priority(b) - priority(a))[0]?.name || ''
  const idx = headers.indexOf(focus)
  let axisIndex = headers.findIndex(
    (x, i) => i !== idx && mentioned(x) && !stats.some((s) => s.name === x),
  )
  if (axisIndex === -1)
    axisIndex = headers.findIndex(
      (x, i) =>
        i !== idx &&
        /^(month|year|quarter|week|date|time|period|day)$/i.test(x),
    )
  if (axisIndex === -1)
    axisIndex = headers.findIndex((h) => !stats.some((s) => s.name === h))
  let axis = headers[axisIndex] || 'Row'
  const pairs =
    idx === -1
      ? []
      : rows.flatMap((r, i) => {
          const n = numeric(r[idx])
          return n === null
            ? []
            : [
                {
                  label:
                    axisIndex === -1
                      ? String(i + 1)
                      : r[axisIndex] || '(missing)',
                  n,
                },
              ]
        })
  const labels: string[] = [],
    values: number[] = []
  if (idx === -1) {
    insights.push(
      file +
        ' contains ' +
        count +
        ' records. No predominantly numeric column was found.',
    )
  } else {
    const s = stats.find((s) => s.name === focus)!
    const agg = /\b(average|mean)\b/i.test(q)
      ? 'average'
      : /\b(maximum|max|highest)\b/.test(q)
        ? 'max'
        : /\b(minimum|min|lowest)\b/.test(q)
          ? 'min'
          : 'total'
    insights.push(
      focus +
        ' ' +
        agg +
        ' is ' +
        format(s[agg]) +
        ' across ' +
        format(s.count) +
        ' numeric entries in ' +
        file +
        '.',
    )
    const low = pairs.find((p) => p.n === s.min)!,
      high = pairs.find((p) => p.n === s.max)!
    insights.push(
      'The highest ' +
        focus +
        ' was ' +
        format(high.n) +
        ' (' +
        high.label +
        ') and the lowest was ' +
        format(low.n) +
        ' (' +
        low.label +
        ').',
    )
    if (
      /^(month|year|quarter|week|date|time|period|day|row)$/i.test(axis) &&
      pairs.length > 1
    ) {
      const a = pairs[0],
        b = pairs[pairs.length - 1]
      insights.push(
        'In file order, ' +
          focus +
          ' ' +
          (b.n > a.n ? 'rose' : b.n < a.n ? 'fell' : 'was unchanged') +
          (a.n > 0 && a.n !== b.n
            ? ' by ' + format(Math.abs(((b.n - a.n) / a.n) * 100)) + '%'
            : '') +
          ' from ' +
          format(a.n) +
          ' (' +
          a.label +
          ') to ' +
          format(b.n) +
          ' (' +
          b.label +
          ').',
      )
    }
    if (pairs.length >= 5) {
      const sorted = pairs.map((p) => p.n).sort((a, b) => a - b)
      const quantile = (p: number) => {
        const k = (sorted.length - 1) * p,
          i = Math.floor(k)
        return sorted[i] + (sorted[i + 1] - sorted[i]) * (k - i)
      }
      const l = quantile(0.25),
        h = quantile(0.75),
        d = 1.5 * (h - l)
      const odd = pairs.filter((p) => p.n < l - d || p.n > h + d)
      insights.push(
        odd.length
          ? odd.length +
              ' potential outlier' +
              (odd.length === 1 ? '' : 's') +
              ' using the 1.5 × IQR rule, including ' +
              odd
                .slice(0, 4)
                .map((p) => p.label + ' (' + format(p.n) + ')')
                .join(', ') +
              '.'
          : 'No ' + focus + ' values fall outside the 1.5 × IQR fences.',
      )
    }
    if (low.n !== high.n)
      actions.push(
        'Compare the records for ' +
          low.label +
          ' and ' +
          high.label +
          ' in ' +
          file +
          ' to investigate the ' +
          focus +
          ' gap. Check for changes in volume or reporting before attributing a cause.',
      )
    let series = pairs
    if (new Set(pairs.map((p) => p.label)).size < pairs.length) {
      if (axisIndex !== -1 && q.includes('by ' + axis.toLowerCase())) {
        const groups = new Map<string, number[]>()
        for (const p of pairs) {
          if (!groups.has(p.label)) groups.set(p.label, [])
          groups.get(p.label)!.push(p.n)
        }
        series = [...groups].map(([label, vs]) => {
          const sum = vs.reduce((a, b) => a + b, 0)
          return {
            label,
            n:
              agg === 'average'
                ? sum / vs.length
                : agg === 'min'
                  ? Math.min(...vs)
                  : agg === 'max'
                    ? Math.max(...vs)
                    : sum,
          }
        })
        const top = series.reduce((best, x) => (x.n > best.n ? x : best))
        insights.push(
          'Grouped by ' +
            axis +
            ', ' +
            top.label +
            ' has the highest ' +
            agg +
            ' ' +
            focus +
            ' (' +
            format(top.n) +
            '). Other statistics describe individual rows.',
        )
        axis = axis + ' (' + agg + ')'
      } else
        warnings.push(
          'Labels repeat. The chart and extremes refer to individual records, without grouping.',
        )
    }
    const stride = Math.ceil(series.length / 24)
    series.forEach((p, i) => {
      if (i % stride === 0) {
        labels.push(p.label)
        values.push(p.n)
      }
    })
    if (stride > 1)
      warnings.push(
        'The chart displays every ' +
          stride +
          'th numeric entry. Statistics use all numeric entries.',
      )
  }
  for (const stat of stats) {
    const j = headers.indexOf(stat.name)
    let sum = 0,
      num = 0,
      correction = 0
    for (let i = count - 1; i >= 0; i--) {
      const n = numeric(rows[i][j])
      if (n === null) continue
      const adjusted = n - correction,
        next = sum + adjusted
      correction = next - sum - adjusted
      sum = next
      num++
    }
    if (
      num !== stat.count ||
      Math.abs(sum - stat.total) > 1e-8 * Math.max(1, Math.abs(sum))
    )
      throw Error(
        'Totals disagree for ' + stat.name + '. Check numerical precision.',
      )
  }
  if (stats.length)
    checks.push(
      'Recomputed ' +
        stats.length +
        ' column totals and counts for ' +
        file +
        '.',
    )
  return {
    file,
    count,
    width,
    missing,
    duplicates,
    stats,
    labels,
    values,
    axis,
    focus,
    insights,
    actions,
    warnings,
    checks,
  }
}
