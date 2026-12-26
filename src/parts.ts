import { numeric, format } from './analysis'
import type { Analysis, Table } from './types'
import { tableAnswer } from './questions'

export function answerParts(
  t: Table,
  a: Analysis,
  query: string,
  prior: string,
  drafting = false,
) {
  const parts = query
    .replace(/follow[- ]?ups?\s*:/gi, '\n')
    .split(/\n+|(?<=\?)\s+|;\s*/)
    .map((x) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
  const group = t.headers.findIndex((h) => !a.stats.some((s) => s.name === h))
  const labels = t.headers.map((h) => h.toLowerCase())
  const answers: string[] = []
  let review = false
  for (const part of parts.slice(0, 12)) {
    const q = part.toLowerCase()
    const rate = labels.findIndex((h) => q.includes(h + ' rate'))
    const denominator = labels.findIndex((h) =>
      /^(employees|headcount|staff|total employees|employee count)$/.test(h),
    )
    const target = parts.length === 1 ? a : structuredClone(a)
    let item
    if (
      rate >= 0 &&
      /^(attrition|departures|exits|turnover|resignations)$/.test(
        labels[rate],
      ) &&
      denominator >= 0 &&
      group >= 0
    ) {
      const values = t.rows
        .flatMap((r) => {
          const x = numeric(r[rate]),
            n = numeric(r[denominator])
          return x === null ||
            n === null ||
            n <= 0 ||
            x < 0 ||
            x > n ||
            r[rate].includes('%')
            ? []
            : [{ key: r[group], v: (100 * x) / n }]
        })
        .sort((x, y) => x.v - y.v)
      if (!/lowest|minimum/.test(q)) values.reverse()
      item =
        values.length === t.rows.length &&
        new Set(values.map((x) => x.key)).size === values.length
          ? {
              text:
                'Assuming ' +
                t.headers[rate] +
                ' contains counts, divided by ' +
                t.headers[denominator] +
                ': ' +
                values
                  .slice(0, 12)
                  .map((x) => x.key + ' ' + format(x.v) + '%')
                  .join(', ') +
                '.',
              review: false,
            }
          : {
              text: 'Check the counts, group labels and denominators before calculating rates.',
              review: true,
            }
    } else if (/^(recommend|suggest|propose|please recommend)\b/.test(q)) {
      if (drafting) continue
      item = {
        text: 'Local mode calculates statistics. Enable Groq for tailored recommendations.',
        review: true,
      }
    } else if (/\btotal\b/.test(q) && !q.includes('how many')) {
      item = tableAnswer(
        t,
        target,
        part.replace(/total number of/i, 'total'),
        prior,
      )
    } else if (
      group >= 0 &&
      /\b(which|list|show)\b/.test(q) &&
      q.includes(labels[group]) &&
      /above|below|over|under|[<>]/.test(q)
    ) {
      item = tableAnswer(t, target, t.headers[group] + ' ' + part, prior)
    } else item = tableAnswer(t, target, part, prior)
    if (item) {
      answers.push((parts.length > 1 ? part + '\n' : '') + item.text)
      review ||= item.review
    } else if (
      parts.length > 1 &&
      !/^(analy[sz]e|summari[sz]e|overview)/i.test(part)
    ) {
      answers.push(
        part + '\nNo matching calculation. Try naming a column and statistic.',
      )
      review = true
    }
  }
  if (parts.length > 12) {
    answers.push('Only the first 12 questions were evaluated.')
    review = true
  }
  if (answers.length) return { text: answers.join('\n\n'), review }
}
