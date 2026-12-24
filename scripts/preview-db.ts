// SQLite adapter for the development server and tests. Never bundled into the hosted worker.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
export function previewDB() {
  const db = new DatabaseSync(':memory:')
  for (const name of readdirSync('drizzle')
    .filter((n) => n.endsWith('.sql'))
    .sort())
    db.exec(readFileSync('drizzle/' + name, 'utf8'))
  return {
    prepare(sql: string) {
      const s = db.prepare(sql)
      let values: (number | string)[] = []
      return {
        bind(...args: (number | string)[]) {
          values = args
          return this
        },
        async first() {
          return s.get(...values) || null
        },
        async all() {
          return { results: s.all(...values) }
        },
        async run() {
          return { meta: { changes: Number(s.run(...values).changes) } }
        },
      }
    },
  }
}
