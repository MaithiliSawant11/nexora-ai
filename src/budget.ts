// Only check itemized tables with one numeric cost column and a final total.
export function budgetIssues(text: string) {
  const issues: string[] = []
  for (const table of text.match(/(?:^[ \t]*\|.*(?:\n|$))+/gm) || []) {
    const rows = table
      .trim()
      .split('\n')
      .map((line) =>
        line
          .replace(/\*\*/g, '')
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((s) => s.trim()),
      )
    const col = rows[0].findIndex((x) => /cost|amount|price|expense|₹/i.test(x))
    if (col < 1 || rows.length < 5 || !/^total\b/i.test(rows.at(-1)![0]))
      continue
    const ns = rows
      .slice(2)
      .map((r) => r[col]?.replace(/[₹$,\s]/g, '').replace(/\(annual\)$/i, ''))
    if (ns.some((x) => !x || !/^\d+(\.\d+)?$/.test(x))) continue
    const actual =
      ns.slice(0, -1).reduce((s, x) => s + Math.round(Number(x) * 100), 0) / 100
    if (Math.abs(actual - Number(ns.at(-1))) > 0.009)
      issues.push(
        'Budget mismatch. The listed items add up to ' +
          actual.toLocaleString('en-IN') +
          ' while the stated total is ' +
          Number(ns.at(-1)).toLocaleString('en-IN') +
          '.',
      )
  }
  return issues
}
