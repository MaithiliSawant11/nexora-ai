import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { run } from '../src/engine'
import { reportText } from '../src/reportText'
const sample = readFileSync('public/samples/Monthly sales.csv', 'utf8')
const ask = (csv: string, query = 'Compare monthly revenue') =>
  run([new File([csv], 'test.csv')], query, 'Auto', '', () => {})
test('peak to trough comparison uses record references and separates adjacent-month findings', async () => {
  const report = await ask(sample)
  const brief = report.tables[0].brief!
  const c = brief.comparison!
  assert.equal(c.baselineRecord, 9)
  assert.equal(c.periodRecord, 12)
  assert.match(
    c.finding,
    /December revenue was 67,800 \(233.79%\) higher than in September/,
  )
  assert.deepEqual(
    c.rows.map((r) => r.difference),
    ['+67,800', '+677', '+3.91'],
  )
  assert.match(c.breakdown!, /Net change \+67,800/)
  assert.deepEqual(
    brief.drivers.map((d) => d.baseline),
    ['August', 'November'],
  )
  assert.match(
    reportText(report),
    /September is record 9 and December is record 12/,
  )
})
test('named months override extremes and respect the requested baseline', async () => {
  const r = await ask(sample, 'Compare revenue from June to March')
  const c = r.tables[0].brief!.comparison!
  assert.deepEqual(
    [c.baseline, c.period, c.rows[0].difference],
    ['June', 'March', '−7,800'],
  )
  assert.match(c.finding, /13.24%.*lower/)
  const b = await ask(sample, 'June vs March revenue')
  assert.match(b.tables[0].brief!.comparison!.finding, /15.26%.*higher/)
})
test('chart follows calendar order but records retain the nonblank input positions', async () => {
  const r = await ask('Month,Revenue\nDec,500\n\nFeb,250\nAug,300')
  const t = r.tables[0]
  assert.deepEqual(t.labels, ['Feb', 'Aug', 'Dec'])
  assert.deepEqual(t.values, [250, 300, 500])
  const c = t.brief!.comparison!
  assert.deepEqual([c.baselineRecord, c.periodRecord], [2, 1])
  assert.equal(c.rows.length, 1)
  assert.doesNotMatch(reportText(r), /Order volume/)
})
test('zero baseline and unusable orders never produce invented rates or order values', async () => {
  const r = await ask('Month,Revenue,Orders\nMar,0,0\nApr,200,3')
  const c = r.tables[0].brief!.comparison!
  assert.match(c.finding, /zero baseline/)
  assert.doesNotMatch(reportText(r), /NaN|Infinity|undefined%/)
  assert.equal(c.rows.length, 1)
  assert.equal(c.breakdown, undefined)
})
test('two named months can have equal revenue', async () => {
  const r = await ask(
    'Month,Revenue\nJan,75\nFeb,75',
    'Compare January and February revenue',
  )
  assert.match(r.tables[0].brief!.comparison!.finding, /matched January/)
})
test('missing, duplicate and cross-year periods require review', async () => {
  for (const csv of [
    'Month,Revenue\nJan,1\nFeb,2',
    'Month,Revenue\nJan,1\nJanuary,4\nMar,5',
    'Month,Revenue,Year\nJan,100,2025\nMar,90,2026',
    'Month,Revenue\nJan,₹100\nMar,$200',
  ]) {
    const r = await ask(csv, 'Compare January and March revenue')
    assert.equal(r.review, true)
    assert.ok(r.tables[0].comparisonIssue)
    assert.equal(r.tables[0].brief, undefined)
  }
})
