import { comparisonSource, contribution, methodNote, display } from './brief'
import type { Report } from './types'
function comparisonLines(file: string, c: import('./brief').MonthComparison) {
  return [
    c.finding,
    ...c.rows.map(
      (x) =>
        x.label +
        ' · ' +
        c.baseline +
        ' ' +
        x.before +
        ' · ' +
        c.period +
        ' ' +
        x.after +
        ' · Change ' +
        x.difference,
    ),
    comparisonSource(file, c),
    ...(c.breakdown ? [c.breakdown] : []),
  ]
}
export function reportText(r: Report) {
  return [
    'Nexora AI · Analysis report',
    new Date(r.date).toLocaleString() + ' · ' + r.mode,
    r.review
      ? r.approved
        ? 'Reviewed by user'
        : 'Needs human review'
      : 'Source checks complete',
    r.query,
    r.names.join(', '),
    r.answer,
    (r.mode.includes('LLM') ||
      !r.tables.some((t) => t.brief?.drivers.some((d) => d.evidence))) &&
      r.summary,
    ...r.tables.map((t) =>
      [
        t.file,
        ...(t.brief
          ? [
              'Executive summary',
              t.brief.headline,
              'Total ' +
                t.brief.total +
                ' · Monthly average ' +
                t.brief.average +
                ' · High–low gap ' +
                t.brief.gap,
              ...(t.brief.comparison
                ? comparisonLines(t.file, t.brief.comparison)
                : []),
              ...t.brief.drivers.flatMap((d) =>
                [d.sentence, contribution(t, d), d.evidence].filter(Boolean),
              ),
              ...(t.brief.comparison?.breakdown || t.brief.drivers.length
                ? [methodNote]
                : []),
            ]
          : []),
        t.count +
          ' rows · ' +
          t.width +
          ' columns · Missing cells ' +
          t.missing +
          ' · Duplicate rows ' +
          t.duplicates,
        ...t.insights,
        ...t.stats.map((s) =>
          [
            s.name,
            'Total ' + display(t, s.total, s.name),
            'Mean ' + display(t, s.average, s.name),
            'Min ' + display(t, s.min, s.name),
            'Max ' + display(t, s.max, s.name),
            'Missing ' + s.missing,
          ].join(' · '),
        ),
        ...(t.values.length
          ? [
              t.focus + ' by ' + t.axis,
              ...t.values.map((v, i) => t.labels[i] + ' — ' + display(t, v)),
            ]
          : []),
      ].join('\n'),
    ),
    r.actions.length && ['Suggested next steps', ...r.actions].join('\n'),
    ...r.quotes.map(
      (q, i) => '[' + (i + 1) + '] ' + q.file + ' · ' + q.loc + '\n' + q.text,
    ),
    [
      'Checks and limitations',
      ...r.checks,
      ...r.warnings,
      'Review relevance, units and interpretations independently.',
    ].join('\n'),
    [
      'Activity',
      ...r.trace.map((t) => t.role + ' · ' + t.ms + ' ms · ' + t.detail),
    ].join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')
}
