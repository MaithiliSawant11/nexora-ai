import { sqliteTable, integer, text, primaryKey } from 'drizzle-orm/sqlite-core'
export const saved = sqliteTable(
  'saved_reports',
  {
    owner: text('owner').notNull(),
    id: text('id').notNull(),
    savedAt: integer('saved_at').notNull(),
    title: text('title').notNull(),
    payload: text('payload').notNull(),
  },
  (table) => [primaryKey({ columns: [table.owner, table.id] })],
)
export const usage = sqliteTable('draft_usage', {
  owner: text('owner').primaryKey(),
  windowStart: integer('window_start').notNull(),
  calls: integer('calls').notNull(),
})

export const workspaceAI = sqliteTable('workspace_ai', {
  id: integer('id').primaryKey(),
  sealed: text('sealed').notNull(),
  model: text('model').notNull(),
})
