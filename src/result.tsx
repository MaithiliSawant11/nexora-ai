import { Answer } from './Answer'
import { comparisonSource, display, contribution, methodNote } from './brief'
import { ExportButton } from './export'
import { useState } from 'react'
import {
  CheckCheck,
  TriangleAlert,
  Check,
  BookOpen,
  Activity,
  ClipboardList,
  LoaderCircle,
} from 'lucide-react'
import type { Report, Trace, Analysis } from './types'
import { format } from './analysis'
export function ActivityLog({
  items,
  active,
}: {
  items: Trace[]
  active?: string
}) {
  return (
    <div className="log">
      {items.map((t, i) => (
        <div key={i}>
          <Check size={17} />
          <section>
            <b>{t.role}</b>
            <p>{t.detail}</p>
          </section>
          <small>{t.ms} ms</small>
        </div>
      ))}
      {active && (
        <div>
          <LoaderCircle className="animate-spin" />
          {active}
        </div>
      )}
    </div>
  )
}
function ContributionLines({ text }: { text: string }) {
  return (
    <p className="contribution-lines">
      {text.split(' · ').map((item, i) => (
        <span key={i}>{item}</span>
      ))}
    </p>
  )
}
function Overview({ data: t }: { data: Analysis }) {
  const b = t.brief
  if (!b) return null
  const c = b.comparison
  return (
    <section className="overview">
      <h2 className="section-title">Executive summary</h2>
      <p>{b.headline}</p>
      <div className="metrics">
        {[
          ['Total ' + t.focus.toLowerCase(), b.total],
          ['Monthly average', b.average],
          ['High–low gap', b.gap],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
      {c && (
        <section className="comparison">
          <h3>
            {c.period} vs {c.baseline}
          </h3>
          <p>{c.finding}</p>
          <table
            aria-label={
              t.focus + ' comparison for ' + c.period + ' and ' + c.baseline
            }
          >
            <thead>
              <tr>
                <th scope="col">Metric</th>
                <th scope="col">{c.baseline}</th>
                <th scope="col">{c.period}</th>
                <th scope="col">Change</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td>{row.before}</td>
                  <td>{row.after}</td>
                  <td>{row.difference}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details>
            <summary>Check the source records</summary>
            <p>{comparisonSource(t.file, c)}</p>
            {c.breakdown && (
              <>
                <ContributionLines text={c.breakdown} />
                <small>{methodNote}</small>
              </>
            )}
          </details>
        </section>
      )}
      {c && b.drivers.length > 0 && (
        <h3 className="monthly-context">Month-by-month context</h3>
      )}
      {b.drivers.map((d) => (
        <div className="driver" key={d.period}>
          <div className="flex gap-2 items-center flex-wrap">
            <b>
              {d.period} vs {d.baseline}
            </b>
            <span className={d.change < 0 ? 'down' : 'up'}>
              {d.change > 0 ? '+' : ''}
              {d.change.toFixed(2)}%
            </span>
          </div>
          <p>
            {d.sentence
              .split(' — ')
              .slice(1)
              .join(' — ')
              .replace(/^.*?% to /, 'Revenue reached ')}
          </p>
          {d.evidence && <p className="evidence">{d.evidence}</p>}
          <details>
            <summary>How the change breaks down</summary>
            <ContributionLines text={contribution(t, d)} />
            <small>{methodNote}</small>
          </details>
        </div>
      ))}
    </section>
  )
}
function DataView({ data: t }: { data: Analysis }) {
  const [selected, choose] = useState(0)
  const hi = Math.max(0, ...t.values),
    lo = Math.min(0, ...t.values),
    range = hi - lo || 1
  return (
    <section className="box">
      <h2 className="section-title">{t.file}</h2>
      <p>
        {format(t.count)} rows · {t.width} columns · {t.missing} missing{' '}
        {t.missing === 1 ? 'cell' : 'cells'} · {t.duplicates} duplicate rows
      </p>
      {t.values.length > 0 && (
        <div className="plot">
          <div className="flex justify-between gap-3 flex-wrap">
            <b>
              {t.focus} by {t.axis}
            </b>
            <span>
              {t.labels[selected]} · {display(t, t.values[selected])}
            </span>
          </div>
          <div className="chart">
            {t.values.map((v, i) => (
              <button
                key={i}
                aria-pressed={i === selected}
                className={i === selected ? 'chosen' : ''}
                aria-label={t.labels[i] + ' ' + v}
                title={t.labels[i] + ': ' + display(t, v)}
                onFocus={() => choose(i)}
                onMouseEnter={() => choose(i)}
                onClick={() => choose(i)}
              >
                <i
                  style={{
                    bottom: (100 * (Math.min(0, v) - lo)) / range + '%',
                    height: Math.max(0.6, (100 * Math.abs(v)) / range) + '%',
                  }}
                />
                <small>{t.labels[i]}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      <ul>
        {t.insights.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
      {t.stats.length > 0 && (
        <div
          className="overflow-auto"
          tabIndex={0}
          role="region"
          aria-label="Column statistics"
        >
          <table>
            <thead>
              <tr>
                {['Column', 'Total', 'Mean', 'Min', 'Max', 'Missing'].map(
                  (h) => (
                    <th key={h}>{h}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {t.stats.map((s) => (
                <tr key={s.name}>
                  <td>{s.name}</td>
                  {[s.total, s.average, s.min, s.max, s.missing].map((n, i) => (
                    <td key={i}>{display(t, n, i === 4 ? '' : s.name)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
export function Result({
  r,
  savedCopy,
  approve,
  storage,
}: {
  r: Report
  savedCopy?: Report
  storage: boolean
  approve: () => void
}) {
  const [tab, change] = useState(0)
  const showSummary =
    r.summary &&
    (r.mode.includes('LLM') ||
      !r.tables.some((t) => t.brief?.drivers.some((d) => d.evidence)))
  const pending = r.review && !r.approved
  return (
    <>
      <div className="flex gap-4 flex-wrap justify-between items-center">
        <h1 className="report-title">Analysis report</h1>
        <div className="report-buttons">
          <ExportButton report={r} savedCopy={savedCopy} storage={storage} />
        </div>
      </div>
      <p className="my-4 whitespace-pre-line">{r.query}</p>
      <div className="muted">
        {r.mode}
        {r.names.length ? ' · ' + r.names.join(' · ') : ' · General question'}
      </div>
      {pending && (
        <div className="notice">
          <TriangleAlert />{' '}
          <div>
            <b>Review needed</b>
            <p>
              {r.names.length
                ? 'Check the sources and limitations before relying on this draft.'
                : 'AI response without live sources. Verify important claims.'}
            </p>
          </div>
          <button onClick={approve}>Mark reviewed</button>
        </div>
      )}
      <div className="tabs">
        {[ClipboardList, BookOpen, Activity].map((Icon, i) => (
          <button
            key={i}
            aria-pressed={tab === i}
            className={i === tab ? 'active' : ''}
            onClick={() => change(i)}
          >
            <Icon />
            {['Findings', 'Sources', 'Activity'][i]}
          </button>
        ))}
      </div>
      {tab === 2 ? (
        <ActivityLog items={r.trace} />
      ) : tab === 1 ? (
        <>
          {r.quotes.map((q, i) => (
            <section className="box" key={i}>
              <b>
                [{i + 1}] {q.file} · {q.loc}
              </b>
              <p>{q.text}</p>
            </section>
          ))}
          {r.tables.map((t) => (
            <section className="box" key={t.file}>
              <b>{t.file}</b>
              <p>{t.count} records in the attached table.</p>
              {t.brief?.comparison && (
                <p>{comparisonSource(t.file, t.brief.comparison)}</p>
              )}
            </section>
          ))}
          {!r.quotes.length && !r.tables.length && (
            <p>No matching source was found.</p>
          )}
        </>
      ) : (
        <>
          {r.answer && (
            <section className="box">
              <h2 className="section-title">Answer</h2>
              <p className="whitespace-pre-line">{r.answer}</p>
              <small>
                Based on your question. Column summaries below cover the full
                table.
              </small>
            </section>
          )}
          {r.tables.map((t) => (
            <Overview data={t} key={t.file} />
          ))}
          {showSummary && (
            <section className="box">
              <h2 className="section-title">
                {r.mode.includes('LLM')
                  ? r.names.length
                    ? 'AI interpretation'
                    : 'AI answer'
                  : 'Document findings'}
              </h2>
              <Answer text={r.summary} />
              {r.quotes.length > 0 && (
                <button className="link mt-4" onClick={() => change(1)}>
                  <BookOpen />
                  View source excerpts
                </button>
              )}
            </section>
          )}
          {r.tables.map((t) => (
            <DataView data={t} key={t.file} />
          ))}
          {r.actions.length > 0 && (
            <section className="box">
              <h2 className="section-title">Suggested next steps</h2>
              <ul>
                {r.actions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </section>
          )}
          <section className="box">
            <h2 className="section-title flex gap-2 items-center">
              <CheckCheck /> Checks and limitations
            </h2>
            {r.checks.map((x) => (
              <p key={x}>{x}</p>
            ))}
            {r.warnings.map((x) => (
              <p className="warning" key={x}>
                {x}
              </p>
            ))}
            {!!r.names.length && (
              <p>
                Checks cover extracted text and numeric totals. Review
                relevance, units and interpretations independently.
              </p>
            )}
            {r.approved && <b>Marked reviewed</b>}
          </section>
        </>
      )}
    </>
  )
}
