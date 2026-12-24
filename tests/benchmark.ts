import { rank } from '../src/retrieve'
import { embeddings } from 'wink-embeddings-small-en-50d'
const docs = [
  'Employees can request remote work on Fridays.',
  'Invoices are reimbursed after manager approval.',
  'Staff leave is limited to 14 days.',
  'The warranty covers battery replacements for a year.',
  'Support tickets are answered within three hours.',
  'The monthly revenue target is 55,000.',
  'Standard shipping takes five business days.',
  'The refund deadline is 20 days after purchase.',
  'A password must contain twelve characters.',
  'Stock is counted weekly in the warehouse.',
].map((text, i) => ({ text, file: 'Handbook', loc: 'Page ' + (i + 1) }))
const cases: [string, number][] = [
  ['How long is the warranty?', 4],
  ['Support tickets', 5],
  ['employee vacation rules', 3],
  ['monthly sales goal', 6],
  ['delivery times', 7],
  ['inventory frequency', 10],
  ['expense approval', 2],
  ['remote work', 1],
  ['password length', 9],
  ['refund after purchase', 8],
  ['home office schedule', 1],
  ['When is money returned after purchase', 8],
]
for (const method of ['bm25', 'vector', 'hybrid']) {
  const start = performance.now()
  const predicted = cases.map(
    ([q]) => rank(docs, q, embeddings, method)[0]?.loc ?? 'abstain',
  )
  const hits = cases.filter(([_, i], k) => predicted[k] === 'Page ' + i)
  console.log(
    method,
    hits.length,
    '/',
    cases.length,
    'hits at rank 1,',
    (performance.now() - start).toFixed(2),
    'ms',
  )
  console.log(
    'Misses:',
    cases.flatMap(([q, i], k) =>
      predicted[k] !== 'Page ' + i ? [q + ' => ' + predicted[k]] : [],
    ),
  )
}
