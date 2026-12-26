import { comparisonSource, contribution, methodNote, display } from './brief'
import { jsPDF } from 'jspdf'
import type { Report } from './types'
export function renderPDF(r: Report, font: string) {
  const p = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  p.addFileToVFS('nexora.ttf', font)
  p.addFont('nexora.ttf', 'Nexora', 'normal')
  p.setFont('Nexora')
  let y = 0
  const teal = '#006653',
    ink = '#142F29',
    slate = '#415B54'
  function page() {
    if (y) p.addPage()
    p.setFillColor(teal).rect(0, 0, 596, 6, 'F')
    p.setTextColor(teal).setFontSize(13).text('NEXORA    /    ANALYSIS', 44, 44)
    p.setFontSize(9)
      .setTextColor(slate)
      .text(new Date(r.date).toLocaleString(), 550, 44, { align: 'right' })
    p.text('Nexora AI     /     ' + r.mode, 44, 815)
    p.text('Page ' + p.getNumberOfPages(), 550, 815, { align: 'right' })
    y = 78
  }
  function fit(h: number) {
    if (y + h > 782) page()
  }
  function para(t: string, size = 10, color = ink) {
    p.setFontSize(size)
    const lines = p.splitTextToSize(t, 500)
    if (lines.length <= 5) fit(lines.length * size * 1.55)
    for (const ln of lines) {
      fit(size * 1.55)
      p.setFontSize(size).setTextColor(color).text(ln, 44, y)
      y += size * 1.55
    }
    y += 6
  }
  function heading(t: string) {
    fit(72)
    y += 10
    para(t, 14, teal)
  }
  function actions() {
    if (!r.actions.length) return
    heading('Suggested next steps')
    r.actions.forEach((a, i) => para(i + 1 + '.   ' + a))
  }
  const financial =
    r.tables.length === 1 && !!r.tables[0].brief && !r.mode.includes('LLM')
  page()
  para('Analysis report', 24)
  para(r.query, 12)
  para(
    (r.review
      ? r.approved
        ? 'Reviewed by user'
        : 'Needs human review'
      : 'Source checks complete') +
      (r.names.length
        ? '   /   ' + r.names.join(', ')
        : '   /   General question'),
    9,
    slate,
  )
  if (r.answer) {
    heading('Answer')
    para(r.answer, 11)
    para('Column summaries cover the full table.', 9, slate)
  }
  if (
    r.summary &&
    (r.mode.includes('LLM') ||
      !r.tables.some((t) => t.brief?.drivers.some((d) => d.evidence)))
  ) {
    heading(
      r.mode.includes('LLM')
        ? r.names.length
          ? 'AI interpretation'
          : 'AI answer'
        : 'Source findings',
    )
    para(r.summary)
  }
  for (const t of r.tables) {
    if (t.brief) {
      fit(160)
      heading('Executive summary')
      para(t.brief.headline, 11)
      const figures = [
        ['Total', t.brief.total],
        ['Monthly average', t.brief.average],
        ['High–low gap', t.brief.gap],
      ]
      if (figures.every(([, v]) => p.setFontSize(14).getTextWidth(v) < 145)) {
        fit(69)
        p.setFillColor('#E7F0EA').rect(44, y - 7, 506, 52, 'F')
        figures.forEach(([label, v], i) => {
          p.setFontSize(9)
            .setTextColor(slate)
            .text(label, 55 + i * 168, y + 10)
          p.setFontSize(14)
            .setTextColor(teal)
            .text(v, 55 + i * 168, y + 30)
        })
        y += 67
      } else figures.forEach((f) => para(f.join(' ')))
      const c = t.brief.comparison
      if (c) {
        fit(105 + 20 * c.rows.length)
        para(c.finding, 11)
        const cells = [
          ['Metric', c.baseline, c.period, 'Change'],
          ...c.rows.map((row) => [
            row.label,
            row.before,
            row.after,
            row.difference,
          ]),
        ]
        if (
          cells.every((row) =>
            row.every(
              (x, i) =>
                p.setFontSize(9).getTextWidth(x) < (i === 0 ? 128 : 112),
            ),
          )
        ) {
          cells.forEach((row, i) => {
            if (!i) p.setFillColor('#E7F0EA').rect(44, y - 11, 506, 18, 'F')
            row.forEach((x, j) =>
              p
                .setFontSize(9)
                .setTextColor(!i || j === 3 ? teal : ink)
                .text(x, [51, 291, 414, 542][j], y + 1, {
                  align: j ? 'right' : 'left',
                }),
            )
            p.setDrawColor('#CFDCD5').line(44, y + 7, 550, y + 7)
            y += 19
          })
          y += 5
        } else
          for (const row of c.rows)
            para(
              row.label +
                ' · ' +
                c.baseline +
                ' ' +
                row.before +
                ' · ' +
                c.period +
                ' ' +
                row.after +
                ' · Change ' +
                row.difference,
              9,
            )
        para(comparisonSource(t.file, c), 9, slate)
        if (c.breakdown) para(c.breakdown, 9, teal)
        if (t.brief.drivers.length) {
          fit(142)
          para('Month-by-month context', 11, teal)
        }
      }
      for (const d of t.brief.drivers) {
        fit(114)
        para(d.sentence, 10)
        para(contribution(t, d), 9, teal)
        if (d.evidence) para(d.evidence, 9, slate)
      }
      if (c?.breakdown || t.brief.drivers.length) para(methodNote, 9, slate)
      if (financial) {
        if (c && y > 565) page()
        actions()
        if (y > 480) page()
      }
    }
    heading(t.file)
    para(
      t.count +
        ' rows     /     ' +
        t.width +
        ' columns     /     ' +
        t.missing +
        ' missing cell' +
        (t.missing === 1 ? '' : 's') +
        '     /     ' +
        t.duplicates +
        ' duplicate rows',
      10,
      slate,
    )
    t.insights.forEach((x) => para(x))
    if (t.values.length) {
      fit(185)
      para(t.focus + ' by ' + t.axis, 11, teal)
      const high = Math.max(0, ...t.values),
        low = Math.min(0, ...t.values),
        range = high - low || 1,
        bw = 490 / t.values.length,
        base = y + (100 * high) / range
      p.setDrawColor('#BECDC6').line(44, base, 540, base)
      t.values.forEach((v, i) => {
        const x = 44 + bw * i
        if (bw >= 37 && v > 0) {
          const value = display(t, v)
          if (p.setFontSize(7).getTextWidth(value) < bw - 4)
            p.setFontSize(7)
              .setTextColor(ink)
              .text(value, x + 2, base - (100 * v) / range - 4)
        }
        p.setFillColor(teal).rect(
          x + 3,
          base,
          Math.min(bw - 6, 65),
          (-100 * v) / range,
          'F',
        )
        p.setFontSize(8)
          .setTextColor(slate)
          .text(
            t.labels[i]
              .replace(/\s+/g, ' ')
              .slice(0, Math.max(2, Math.floor(bw / 6))),
            x + 2,
            y + 116,
          )
      })
      y += 144
    }
    if (t.stats.length) fit(65)
    if (t.stats.length) para('Column summaries', 11, teal)
    for (const s of t.stats)
      para(
        s.name +
          '    /    Total ' +
          display(t, s.total, s.name) +
          '   ·   Mean ' +
          display(t, s.average, s.name) +
          '   ·   Min ' +
          display(t, s.min, s.name) +
          '   ·   Max ' +
          display(t, s.max, s.name) +
          '   ·   Missing ' +
          s.missing,
        9,
      )
  }
  if (!financial) actions()
  if (r.quotes.length && y > 482) page()
  if (r.quotes.length) {
    heading('Source excerpts')
    r.quotes.forEach((q, i) => {
      fit(58)
      para('[' + (i + 1) + ']  ' + q.file + '   /   ' + q.loc, 10, teal)
      para(q.text)
    })
  }
  fit(
    Math.min(
      390,
      105 + (r.checks.length + r.warnings.length) * 34 + r.trace.length * 20,
    ),
  )
  heading('Verification and limitations')
  for (const v of [
    ...r.checks,
    ...r.warnings,
    ...(r.names.length
      ? [
          'Checks cover extracted text and numeric totals. Review relevance, units and interpretations independently.',
        ]
      : []),
  ])
    para(v, 10, slate)
  fit(Math.min(220, 50 + 21 * r.trace.length))
  heading('Activity')
  for (const t of r.trace)
    para(t.role + '  ·  ' + t.ms + ' ms    /    ' + t.detail, 9)
  return new File(
    [p.output('arraybuffer')],
    'Nexora-' +
      new Date(r.date).toISOString().slice(0, 10) +
      '-' +
      r.id.slice(0, 6) +
      '.pdf',
    { type: 'application/pdf' },
  )
}
