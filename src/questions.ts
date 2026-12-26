import { numeric, format } from './analysis'
import { month } from './brief'
import type { Analysis, Table } from './types'

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const blank = (s: string) => /^(?:n\/?a|null|nan|-)?$/i.test(s.trim())
const whole = (q: string, s: string) =>
  s.length > 0 && (' ' + q + ' ').includes(' ' + s + ' ')
const clamp = (s: string) => (s.length > 130 ? s.slice(0, 127) + '…' : s)

// Resolve only known columns and values. The question never becomes executable code.
export function tableAnswer(
  t: Table,
  a: Analysis,
  question: string,
  prior = '',
) {
  const q = norm(question),
    names = t.headers.map(norm),
    stats = new Set(a.stats.map((x) => x.name))
  const columns = names.map((name, i) => ({
    name,
    i,
    numeric: stats.has(t.headers[i]),
  }))
  const mentions = (s: string) =>
    columns
      .map((c) => {
        const variants = [c.name, c.name + 's']
        if (
          c.name.endsWith('s') &&
          !c.name.endsWith('ss') &&
          !c.name.endsWith('us')
        )
          variants.push(c.name.slice(0, -1))
        const offset = Math.min(
          ...variants
            .filter((v) => v.length > 0)
            .map((v) => (' ' + s + ' ').indexOf(' ' + v + ' '))
            .filter((i) => i >= 0),
        )
        return { ...c, offset }
      })
      .filter((c) => Number.isFinite(c.offset))
      .sort((a, b) => a.offset - b.offset || b.name.length - a.name.length)
  const current = mentions(q)
  const measures = current.filter((c) => c.numeric)
  const inherited =
    measures.length === 0 &&
    /\b(it|same|its|that|those|instead|what about|how about|their)\b/.test(q)
      ? mentions(norm(prior)).filter((c) => c.numeric)
      : []
  let measure: (typeof columns)[number] = measures[0] || inherited[0]
  const by = columns.find((c) =>
    ['by', 'per', 'for each', 'each', 'across'].some((word) =>
      whole(q, word + ' ' + c.name),
    ),
  )
  const distinct = /\b(unique|distinct|different)\b/.test(q)
  const count = /\b(count|how many|number of)\b/.test(q)
  const corr = /\b(correlat\w*|pearson)\b/.test(q)
  const avg = /\b(average|mean|avg)\b/.test(q)
  const median = /\bmedian\b/.test(q)
  const sd = /\b(standard deviation|stddev)\b/.test(q)
  const min =
    /\b(lowest|fewest|minimum|min|smallest|bottom|least|shortest)\b/.test(q)
  const max = /\b(highest|maximum|max|largest|top|most|longest)\b/.test(q)
  const sum = /\b(sum|total|combined)\b/.test(q)
  const missing = /\b(missing|blank|empty|null)\b/.test(q)
  const filter = question.match(
    /(?:\b(at least|at most|more than|greater than|less than|fewer than|above|below|over|under)\b|(>=|<=|>|<|=))\s*[$₹€£]?(-?[\d,]+(?:\.\d+)?)/i,
  )
  const compare = filter && (filter[1] || filter[2]).toLowerCase()
  const fail = (why: string) => ({ text: why, review: true })
  const answer = (text: string) => ({ text, review: false })
  if (/\b(forecast\w*|predict\w*|regression|classif\w*|cluster\w*)\b/.test(q))
    return
  if (
    !current.length &&
    !inherited.length &&
    !count &&
    !missing &&
    !corr &&
    !avg &&
    !median &&
    !sd &&
    !sum &&
    !min &&
    !max &&
    !filter
  ) {
    if (
      /\b(who|what|why|when|which|where|how|explain)\b/.test(q) &&
      !/\b(analy[sz]e|results|outliers?|trend|quality|performance|summary|insights|findings|changes?|changed|sales|income)\b/.test(
        q,
      )
    )
      return fail(
        'I could not match that question to this table. Available columns include ' +
          t.headers.slice(0, 8).join(', ') +
          '.',
      )
    return
  }
  let rows = t.rows.map((r, i) => ({ r, i })),
    scope: string[] = []
  if (filter && compare) {
    const field = mentions(norm(question.slice(0, filter.index)))
      .filter((c) => c.numeric)
      .at(-1)
    const cutoff = numeric(filter[3])
    if (!field || cutoff === null)
      return fail('Name the numeric column before the threshold.')
    if (
      /\b(and|or)\b/i.test(
        question.slice((filter.index || 0) + filter[0].length),
      ) &&
      /(?:[<>]|above|below|at least|at most|than)/i.test(
        question.slice((filter.index || 0) + filter[0].length),
      )
    )
      return fail('Use one numeric threshold at a time.')
    rows = rows.filter(({ r }) => {
      const v = numeric(r[field.i])
      if (v === null) return false
      if (['above', 'over', '>', 'more than', 'greater than'].includes(compare))
        return v > cutoff
      if (['below', 'under', '<', 'less than', 'fewer than'].includes(compare))
        return v < cutoff
      if (['>=', 'at least'].includes(compare)) return v >= cutoff
      if (['<=', 'at most'].includes(compare)) return v <= cutoff
      return v === cutoff
    })
    scope.push(t.headers[field.i] + ' ' + compare + ' ' + format(cutoff))
  }
  const periods = new Set(
    q
      .replace(
        /\bmay (?=i|we|have|be|affect|explain|cause|impact|change)\b/g,
        '',
      )
      .split(' ')
      .map(month)
      .filter((x) => x >= 0),
  )
  const taken = new Set<number>()
  for (const c of columns) {
    if (c.numeric || by === c) continue
    if (c.name === 'month') {
      if (periods.size === 1) {
        rows = rows.filter(({ r }) => periods.has(month(r[c.i])))
        if (!rows.length)
          return fail('No matching month was found for that request.')
        scope.push(t.headers[c.i] + ' = ' + rows[0].r[c.i])
        taken.add(c.i)
      } else if (periods.size > 1 && !a.brief && !a.comparisonIssue)
        return fail('Ask for a single month or a breakdown by month.')
      continue
    }
    const labels = new Map<string, string>()
    for (const r of t.rows) {
      const raw = r[c.i]
      if (!raw || raw.length > 100) continue
      const v = norm(raw)
      if (
        v.length < 2 ||
        names.includes(v) ||
        /^(the|a|an|yes|no|is|on|in|of|at|by|all|to|for|or|and|it|as|any|me)$/.test(
          v,
        )
      )
        continue
      if (whole(q, v)) labels.set(v, raw)
    }
    const selected = [...labels.keys()].filter(
      (v) => ![...labels.keys()].some((w) => w !== v && whole(w, v)),
    )
    if (!selected.length) continue
    if (selected.length > 1)
      return fail(
        'Several ' +
          t.headers[c.i] +
          ' values match. Ask for a breakdown by ' +
          t.headers[c.i] +
          ' or name a single value.',
      )
    const v = selected[0]
    if (/\b(not|except|exclude|excluding|without)\b/.test(q))
      return fail(
        'Please specify the value to include instead of an exclusion.',
      )
    rows = rows.filter(({ r }) => norm(r[c.i]) === v)
    scope.push(t.headers[c.i] + ' = ' + labels.get(v))
    taken.add(c.i)
  }
  const context = scope.length ? ' (' + scope.join(', ') + ')' : ''
  if (!scope.length && /\b(where|whose|equal to|equals)\b/.test(q) && !missing)
    return fail(
      'I could not match that filter to a value in the file. Check the column and spelling.',
    )
  if (!rows.length) return answer('No rows match' + context + '.')
  if (missing && !/\b(data quality|summarize|findings)\b/.test(q)) {
    const list = current.length ? current : columns
    return answer(
      'Missing cells' +
        context +
        ' — ' +
        list
          .slice(0, 15)
          .map(
            (c) =>
              t.headers[c.i] + ' ' + rows.filter((x) => blank(x.r[c.i])).length,
          )
          .join(', ') +
        '.',
    )
  }
  if (corr) {
    if (measures.length !== 2)
      return fail('Name two numeric columns for Pearson correlation.')
    const [x, y] = measures
    let mx = 0,
      my = 0,
      xx = 0,
      yy = 0,
      xy = 0,
      n = 0
    for (const { r } of rows) {
      const u = numeric(r[x.i]),
        v = numeric(r[y.i])
      if (u === null || v === null) continue
      n++
      const dx = u - mx,
        dy = v - my
      mx += dx / n
      my += dy / n
      xx += dx * (u - mx)
      yy += dy * (v - my)
      xy += dx * (v - my)
    }
    if (n < 3 || xx <= 0 || yy <= 0)
      return fail(
        'Correlation needs at least three complete pairs and variation in both columns.',
      )
    return answer(
      'Pearson correlation between ' +
        t.headers[x.i] +
        ' and ' +
        t.headers[y.i] +
        context +
        ' is ' +
        (xy / Math.sqrt(xx) / Math.sqrt(yy)).toFixed(4) +
        ' across ' +
        n +
        ' complete pairs. This does not establish cause.',
    )
  }
  const target = current.find((c) => !taken.has(c.i) && c.i !== by?.i)
  if (distinct && target)
    return answer(
      'Distinct ' +
        t.headers[target.i] +
        context +
        ' — ' +
        new Set(rows.map((x) => x.r[target.i]).filter((v) => !blank(v))).size +
        ' nonblank values.',
    )
  if (!by && count && !avg && !median && !sd) {
    if (
      !scope.length &&
      !target &&
      !/\b(rows?|records?|entries|observations?)\b/.test(q)
    )
      return fail(
        'Name a column or a value to count. Available columns include ' +
          t.headers.slice(0, 8).join(', ') +
          '.',
      )
    const nonblank =
      target && !filter
        ? rows.filter((x) => !blank(x.r[target.i])).length
        : rows.length
    const label =
      target && !filter
        ? 'nonblank ' + t.headers[target.i] + ' entries'
        : 'matching rows'
    return answer(
      format(nonblank) +
        ' ' +
        label +
        context +
        ' out of ' +
        format(t.rows.length) +
        ' records.',
    )
  }
  if (
    !by &&
    !count &&
    !avg &&
    !median &&
    !sd &&
    !max &&
    !min &&
    !sum &&
    scope.length &&
    target
  ) {
    return answer(
      t.headers[target.i] +
        context +
        ' — ' +
        rows
          .slice(0, 6)
          .map(
            (x) =>
              (clamp(x.r[target.i]) || '(missing)') +
              ' [record ' +
              (x.i + 1) +
              ']',
          )
          .join(', ') +
        (rows.length > 6 ? ' (first 6 of ' + rows.length + ')' : '') +
        '.',
    )
  }
  const group =
    by ||
    ((min || max) && /\b(which|what|who)\b/.test(q)
      ? current.find((c) => !c.numeric && !taken.has(c.i))
      : undefined)
  const counts = count && !!group && !avg && !median && !sum
  if (!measure && !counts) {
    if (median || avg || sd || sum || max || min) {
      if (stats.size === 1) measure = columns.find((c) => c.numeric)!
      else
        return fail(
          'Specify a numeric column. I found ' +
            ([...stats].slice(0, 8).join(', ') || 'no numeric columns') +
            '.',
        )
    } else return
  }
  if (!counts && (!measure || group?.i === measure.i)) return
  if (
    !filter &&
    measures.length > 1 &&
    !counts &&
    !/\b(analyze|compare|overview|summarize)\b/.test(q)
  )
    return fail(
      'Specify one measure or ask for the correlation between two numeric columns.',
    )
  if (
    !counts &&
    !median &&
    !sd &&
    !avg &&
    !sum &&
    !min &&
    !max &&
    !group &&
    !filter
  )
    return
  if (!scope.length && a.brief && !median && !avg && !sd && !counts && !sum)
    return
  if (
    /\b(for|in) [a-z]+$/.test(q) &&
    !scope.length &&
    !group &&
    !/\b(in total|in all|for each|for all)\b/.test(q)
  ) {
    const tail = q.split(' ').at(-1)!
    if (
      !names.includes(tail) &&
      !['rows', 'records', 'data', 'table', 'file', 'dataset'].includes(tail)
    )
      return fail(
        'I could not confirm the requested subset. Check the column and value names.',
      )
  }
  if (/\b(sample standard deviation|weighted average|percentile)\b/.test(q))
    return fail(
      'That statistic needs a different calculation. Try the population standard deviation, simple mean or median.',
    )
  const op = counts
    ? 'Count'
    : median
      ? 'Median'
      : avg
        ? 'Mean'
        : sd
          ? 'Population standard deviation'
          : sum || group
            ? 'Total'
            : min
              ? 'Minimum'
              : max
                ? 'Maximum'
                : 'Total'
  const label = counts ? op : op + ' ' + t.headers[measure.i]
  const groups = new Map<string, number[]>()
  for (const { r } of rows) {
    const v = counts ? 1 : numeric(r[measure.i])
    if (v === null) continue
    const key = group ? r[group.i] || '(missing)' : ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(v)
  }
  if (!groups.size)
    return fail('No numeric values match the requested measure' + context + '.')
  const calc = (ns: number[]) => {
    const total = ns.reduce((s, v) => s + v, 0)
    if (counts) return ns.length
    if (median) {
      ns.sort((x, y) => x - y)
      const mid = ns.length >> 1
      return ns.length % 2 ? ns[mid] : (ns[mid - 1] + ns[mid]) / 2
    }
    if (avg) return total / ns.length
    if (sd)
      return Math.sqrt(
        ns.reduce((s, x) => s + (x - total / ns.length) ** 2, 0) / ns.length,
      )
    if (op === 'Minimum') return Math.min(...ns)
    if (op === 'Maximum') return Math.max(...ns)
    return total
  }
  const values = Array.from(groups, ([key, ns]) => ({
    key,
    n: ns.length,
    v: calc(ns),
  })).sort((a, b) => (min ? a.v - b.v : b.v - a.v))
  if (!group) {
    if (scope.length) {
      const series = rows.flatMap(({ r, i }) => {
        const v = numeric(r[measure.i])
        return v === null ? [] : [{ label: String(i + 1), v }]
      })
      a.focus = t.headers[measure.i]
      a.axis = 'record' + context + (series.length > 24 ? ' · first 24' : '')
      a.labels = series.slice(0, 24).map((x) => x.label)
      a.values = series.slice(0, 24).map((x) => x.v)
    }
    return answer(
      label +
        context +
        ' is ' +
        format(values[0].v) +
        ' across ' +
        values[0].n +
        ' numeric entries.',
    )
  }
  const limit = Math.min(
    24,
    Math.max(1, Number(q.match(/\b(?:top|bottom) (\d+)\b/)?.[1] || 10)),
  )
  const shown = values.slice(0, limit)
  a.focus = label
  a.axis = t.headers[group.i] + context
  a.labels = shown.map((x) => clamp(x.key))
  a.values = shown.map((x) => x.v)
  return answer(
    label +
      ' by ' +
      t.headers[group.i] +
      context +
      ' — ' +
      shown
        .map(
          (x) =>
            clamp(x.key) +
            ' ' +
            format(x.v) +
            (counts ? '' : ' (n=' + x.n + ')'),
        )
        .join(', ') +
      (shown.length < values.length
        ? ' (showing ' + shown.length + ' of ' + values.length + ' groups)'
        : '') +
      '.',
  )
}
