import { answerParts } from './parts'
import { budgetIssues } from './budget'
import { businessBrief } from './brief'
import { extract, connectPeriods } from './synthesis'
import { StateGraph, Annotation, START, END } from '@langchain/langgraph/web'
import { deviceDraft } from './draft'
import { analyze } from './analysis'
import { read, validate } from './read'
import { rank, select } from './retrieve'
import {
  api,
  agents,
  type Report,
  type Trace,
  type Chunk,
  type Input,
  type Analysis,
} from './types'
export async function run(
  files: File[],
  question: string,
  mode: string,
  prior: string,
  notify: (role: string, t: Trace[]) => void,
  cloud = false,
  remote = false,
  lastAnswer = '',
) {
  if (!files.length && question.trim() && cloud && !api) {
    const query = question.trim()
    if (query.length > 1800)
      throw Error('Keep the question under 1,800 characters.')
    const previous = lastAnswer
      ? (prior.slice(0, 370) + '\n' + lastAnswer.slice(0, 800)).slice(0, 1200)
      : ''
    const role = remote ? 'Groq LLM' : 'Device LLM'
    notify(role, [])
    const start = performance.now()
    let summary: string
    if (remote) {
      const { request } = await import('./hosted')
      summary = (
        await request<{ text: string }>('draft', 'POST', {
          general: true,
          question: query,
          consent: true,
          excerpts: [],
          facts: [],
          previous,
        })
      ).text
    } else summary = await deviceDraft(query, [], [], previous)
    return {
      id: crypto.randomUUID(),
      date: Date.now(),
      query,
      summary,
      mode: role,
      review: true,
      names: [],
      tables: [],
      quotes: [],
      trace: [
        {
          role,
          ms: Math.round(performance.now() - start),
          detail: previous
            ? 'Used the last exchange.'
            : 'Answered without files.',
        },
      ],
      checks: [],
      warnings: [
        ...budgetIssues(summary),
        'General AI answer. No files or live sources were checked. Verify important claims.',
      ],
      actions: [],
    } as Report
  }
  validate(files)
  const query =
    question.trim() ||
    'Summarize the key findings and report any data quality issues.'
  const count = (n: number, unit: string) =>
    n + ' ' + unit + (n === 1 ? '' : 's')
  const trace: Trace[] = [],
    id = crypto.randomUUID()
  async function step<T>(
    i: number,
    job: () => Promise<T> | T,
    label: (a: T) => string,
  ) {
    const role = agents[i][0]
    notify(role, [...trace])
    await new Promise((r) => setTimeout(r, 24))
    const start = performance.now()
    const result = await job()
    trace.push({
      role,
      detail: label(result),
      ms: Math.round(performance.now() - start),
    })
    return result
  }
  const state = Annotation.Root({
    question: Annotation<string>(),
    source: Annotation<Input>(),
    context: Annotation<string>(),
    ranked: Annotation<Chunk[]>(),
    results: Annotation<Analysis[]>(),
    quotes: Annotation<Chunk[]>(),
    checks: Annotation<string[]>(),
    report: Annotation<Report>(),
  })
  const workflow = new StateGraph(state)
    .addNode('plan', async () => {
      const source = await step(
        0,
        () => read(files),
        (s) =>
          count(s.docs.length, 'passage') +
          ' · ' +
          count(s.tables.length, 'spreadsheet'),
      )
      if (
        (mode === 'Documents' && source.tables.length) ||
        (mode === 'Data analysis' && source.docs.length)
      )
        throw Error('Switch to Auto to use all the attached file types.')
      return { source, ranked: [], results: [] }
    })
    .addNode('memory', async (s) => ({
      context: await step(
        1,
        () =>
          prior &&
          /\b(it|they|that|these|them|its|those|same|their|this)\b/i.test(
            s.question,
          )
            ? s.question + ' ' + prior.slice(0, 320)
            : s.question,
        () =>
          prior
            ? 'Reused sources with bounded prior context.'
            : 'Started with fresh context.',
      ),
    }))
    .addNode('retrieve', async ({ source, context }) => {
      const ranked = await step(
        2,
        async () => {
          try {
            const { embeddings } = await import('wink-embeddings-small-en-50d')
            return rank(source.docs, context, embeddings)
          } catch {
            source.warnings.push(
              'Word vectors unavailable. Using keyword and alias matching only.',
            )
            return rank(source.docs, context, {})
          }
        },
        (r) => count(r.length, 'matching passage'),
      )
      return { ranked, source }
    })
    .addNode('calculate', async ({ source }) => ({
      results: await step(
        3,
        () => source.tables.map((t) => analyze(t, query)),
        (r) => r.reduce((s, t) => s + t.count, 0) + ' rows analyzed',
      ),
    }))
    .addNode('research', async ({ ranked }) => ({
      quotes: await step(
        4,
        () => select(ranked),
        (q) => count(q.length, 'excerpt') + ' selected',
      ),
    }))
    .addNode('verify', async ({ source, quotes, results }) => {
      const { docs, warnings } = source
      results.forEach((t, i) =>
        businessBrief(t, source.tables[i], quotes, query),
      )
      const checks = await step(
        5,
        () => {
          if (
            !quotes.every((q) =>
              docs.some(
                (d) =>
                  d.file === q.file && d.loc === q.loc && d.text === q.text,
              ),
            )
          )
            throw Error('A source could not be verified.')
          const matched = new Set(quotes.map((q) => q.file))
          const missing = [...new Set(docs.map((d) => d.file))].filter(
            (x) => !matched.has(x),
          )
          if (missing.length)
            warnings.push(
              'No supported passage found in ' +
                missing.join(', ') +
                '. Try a more specific question or a different file.',
            )
          return [
            ...results.flatMap((r) => r.checks),
            ...(quotes.length
              ? [
                  'Matched ' +
                    count(quotes.length, 'excerpt') +
                    ' to the source text.',
                ]
              : []),
          ]
        },
        (c) => count(c.length, 'check') + ' completed',
      )
      return { checks, source }
    })
    .addNode('write', async ({ source, results, quotes, checks }) => {
      const { docs, tables, warnings } = source
      const report = await step(
        6,
        async () => {
          let summary = '',
            provider = 'Local analysis'
          const resultsByFile = results.map((r, i) =>
            answerParts(tables[i], r, query, prior, cloud && remote),
          )
          const answers = resultsByFile.flatMap((a, i) =>
            a && (!a.review || !quotes.length)
              ? [(results.length > 1 ? tables[i].file + ' — ' : '') + a.text]
              : [],
          )
          const answerText = answers.join('\n\n').slice(0, 15000)
          const actions = [...new Set(results.flatMap((r) => r.actions))]
          warnings.push(...results.flatMap((r) => r.warnings))
          let review =
            (!quotes.length && resultsByFile.some((a) => a?.review)) ||
            results.some((t) => !!t.comparisonIssue) ||
            (!!docs.length && !quotes.length) ||
            new Set(quotes.map((q) => q.file)).size <
              new Set(docs.map((d) => d.file)).size
          if (
            /\b(predict\w*|forecast\w*|regression|classif\w*|cluster\w*|send|email|browse|web search|publish)\b/i.test(
              query,
            ) &&
            !(api && /\bregression\b/i.test(query) && tables.length)
          ) {
            warnings.push(
              'This request includes an operation outside the available tools. Only source excerpts and descriptive statistics are provided.',
            )
            review = true
          }
          if (quotes.length) {
            const first = quotes.filter(
              (q, i) => quotes.findIndex((a) => a.file === q.file) === i,
            )
            const chosen =
              first.length === 1 &&
              (/summar|overview|report|compare|notes/i.test(query) ||
                results.length)
                ? quotes
                : first
            summary = chosen
              .map((q) => extract(q) + ' [' + (quotes.indexOf(q) + 1) + ']')
              .join('\n\n')
            if (
              results.length === 1 &&
              results[0].brief?.drivers.some((d) => d.evidence)
            ) {
              summary = results[0].brief.drivers
                .map((d) => d.evidence)
                .filter(Boolean)
                .join('\n\n')
            }
            for (const t of results) {
              if (t.brief) continue
              const links = connectPeriods(t, quotes)
              if (links.length) {
                if (links.length === 2)
                  t.insights = t.insights.filter(
                    (x) => !x.startsWith('The highest '),
                  )
                t.insights.push(...links)
                actions.push(
                  'Check these dates against the underlying records. A matching period alone cannot establish why ' +
                    t.focus +
                    ' changed.',
                )
              }
            }
            if (first.length > 1)
              actions.push(
                'Check the effective date and scope of each source before applying conflicting terms.',
              )
          } else if (docs.length)
            summary =
              'The documents do not contain enough matching evidence to answer this question.'
          if (!api && cloud && (quotes.length || tables.length)) {
            try {
              if (remote) {
                const { request } = await import('./hosted')
                const facts = results
                  .flatMap((t, i) => [
                    ...(resultsByFile[i] ? [resultsByFile[i]!.text] : []),
                    t.file +
                      ' columns: ' +
                      tables[i].headers.slice(0, 30).join(', '),
                    ...t.stats
                      .slice(0, 8)
                      .map(
                        (s) =>
                          s.name +
                          ' count ' +
                          s.count +
                          ' total ' +
                          s.total +
                          ' mean ' +
                          s.average +
                          ' min ' +
                          s.min +
                          ' max ' +
                          s.max,
                      ),
                    ...(t.brief
                      ? [
                          t.brief.headline,
                          ...(t.brief.comparison
                            ? [t.brief.comparison.finding]
                            : []),
                          ...t.brief.drivers.map((d) => d.sentence),
                        ]
                      : []),
                    ...t.insights,
                  ])
                  .slice(0, 35)
                  .map((s) => s.slice(0, 550))
                const answer = await request<{
                  text: string
                  ms: number
                  attempt: number
                }>('draft', 'POST', {
                  consent: true,
                  question: query,
                  excerpts: quotes,
                  facts,
                })
                summary = answer.text
                provider = 'Groq LLM'
                trace.push({
                  role: 'Groq',
                  ms: answer.ms,
                  detail:
                    'Draft received on attempt ' +
                    answer.attempt +
                    '. Check citations and interpretation.',
                })
              } else {
                summary = await deviceDraft(
                  query,
                  quotes,
                  results.map((t, i) => ({
                    ...t,
                    insights: [
                      ...(resultsByFile[i] ? [resultsByFile[i]!.text] : []),
                      ...t.insights,
                    ],
                  })),
                )
                provider = 'Device LLM'
              }
              review = true
            } catch {
              warnings.push(
                'The requested model failed or its citations or numbers could not be verified. Showing extracted findings.',
              )
              review = true
            }
          }
          if (api) {
            try {
              const res = await fetch('/api/analyze', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  query,
                  quotes,
                  tables,
                  cloud,
                  prior: prior.slice(0, 320),
                }),
                signal: AbortSignal.timeout(45000),
              })
              if (!res.ok) throw Error('Unavailable')
              const answer = await res.json()
              for (const stat of answer.statistics || []) {
                const local = results
                  .find((t) => t.file === stat.file)
                  ?.stats.find((s) => s.name === stat.column)
                if (
                  !local ||
                  local.count !== stat.count ||
                  Math.abs(local.total - stat.total) >
                    1e-8 * Math.max(1, Math.abs(stat.total))
                )
                  throw Error('Numeric mismatch')
              }
              provider = answer.provider
              warnings.push(...answer.warnings)
              checks.push(...answer.checks)
              if (answer.summary) {
                summary = answer.summary
                review = true
              }
              if (answer.experiment) results[0].insights.push(answer.experiment)
              trace.push(...answer.trace)
              if (answer.warnings.length) review = true
            } catch {
              warnings.push(
                'Server analysis unavailable or inconsistent. Local results retained.',
              )
              review = true
            }
          }
          if (!actions.length && review)
            actions.push(
              'Review the cited sources or add supporting material and run a more precise question.',
            )
          return {
            query,
            id,
            names: files.map((f) => f.name),
            date: Date.now(),
            trace,
            tables: results,
            quotes,
            warnings,
            checks,
            actions,
            ...(answerText ? { answer: answerText } : {}),
            summary,
            mode: provider,
            review,
          } as Report
        },
        (r) => (r.review ? 'Review requested' : 'Report ready'),
      )
      return { report }
    })
    .addEdge(START, 'plan')
    .addEdge('plan', 'memory')
    .addConditionalEdges('memory', (s) =>
      s.source.docs.length ? 'retrieve' : 'calculate',
    )
    .addConditionalEdges('retrieve', (s) =>
      s.source.tables.length ? 'calculate' : 'research',
    )
    .addEdge('calculate', 'research')
    .addEdge('research', 'verify')
    .addEdge('verify', 'write')
    .addEdge('write', END)
    .compile()
  const out = await workflow.invoke({ question: query }, { recursionLimit: 12 })
  return out.report
}
