import { format } from './analysis'
import type { Analysis, Chunk } from './types'

const months =
  'January February March April May June July August September October November December'.split(
    ' ',
  )
// Link a reported extreme to a period mentioned in a source without assuming cause.
export function connectPeriods(t: Analysis, quotes: Chunk[]) {
  if (!/^(month|period|quarter|year)$/i.test(t.axis) || t.values.length < 2)
    return []
  const stat = t.stats.find((s) => s.name === t.focus)
  if (
    !stat ||
    stat.max === stat.min ||
    stat.count !== t.values.length ||
    new Set(t.labels).size !== t.labels.length
  )
    return []
  const links: string[] = []
  for (const [which, v] of [
    ['high', stat.max],
    ['low', stat.min],
  ] as const) {
    const label = t.labels[t.values.indexOf(v)]
    if (!/^(?:[a-z]{3,9}|Q[1-4]|\d{4})$/i.test(label)) continue
    const key = label.toLowerCase(),
      month = months.find(
        (m) => m.toLowerCase() === key || m.slice(0, 3).toLowerCase() === key,
      )
    const ref = quotes.findIndex((q) =>
      q.text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .some((w) => w === key || (month && w === month.toLowerCase())),
    )
    if (ref >= 0)
      links.push(
        t.focus +
          ' reached a ' +
          which +
          ' of ' +
          format(v) +
          ' in ' +
          (month || label) +
          '. The same period appears in [' +
          (ref + 1) +
          '].',
      )
  }
  return links
}
export function extract(q: Chunk) {
  const raw = q.text.replace(/^NEXORA \/ FICTIONAL SAMPLE \d+ /, '')
  const title = q.file.replace(/\.[^.]+$/, '')
  return raw.startsWith(title + ' ') ? raw.slice(title.length + 1) : raw
}
