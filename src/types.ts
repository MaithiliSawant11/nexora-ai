export type Chunk = { file: string; loc: string; text: string }
export type Table = { file: string; headers: string[]; rows: string[][] }
export type Input = { docs: Chunk[]; tables: Table[]; warnings: string[] }
export type Stat = {
  name: string
  count: number
  total: number
  average: number
  min: number
  max: number
  missing: number
}
export type Analysis = {
  comparisonIssue?: string
  brief?: import('./brief').Brief
  file: string
  count: number
  width: number
  missing: number
  duplicates: number
  stats: Stat[]
  labels: string[]
  values: number[]
  axis: string
  focus: string
  insights: string[]
  actions: string[]
  warnings: string[]
  checks: string[]
}
export type Trace = { role: string; detail: string; ms: number }
export type Report = {
  id: string
  query: string
  names: string[]
  date: number
  trace: Trace[]
  tables: Analysis[]
  quotes: Chunk[]
  warnings: string[]
  checks: string[]
  actions: string[]
  answer?: string
  summary: string
  mode: string
  review: boolean
  approved?: boolean
  parentId?: string
}
export const api = import.meta.env?.MODE === 'api'
export const agents = [
  [
    'Supervisor',
    'Plans the run from your request, selected mode and attached files.',
  ],
  ['Memory', 'Reuses the current sources when you ask a follow-up question.'],
  [
    'Document intelligence',
    'Ranks passages with BM25 and word embeddings, then checks query coverage.',
  ],
  [
    'Data analyst',
    'Calculates numeric summaries, missing values, trends and outliers.',
  ],
  ['Research', 'Collects the strongest evidence across the attached sources.'],
  [
    'Verification',
    'Checks quotes against the source text and independently recomputes totals.',
  ],
  [
    'Report writer',
    'Organizes results, citations and limitations for PDF export.',
  ],
]
export const modes = ['Auto', 'Documents', 'Data analysis']
export const examples = [
  {
    title: 'Analyze sales trends',
    desc: 'Explore revenue changes and spot unusual months.',
    query:
      'Analyze revenue by month. Show growth, flag outliers and suggest what to investigate.',
    files: ['Monthly sales.csv'],
  },
  {
    title: 'Compare documents',
    desc: 'Find the key differences between two policies.',
    query:
      'Compare the two leave policies. How many days of paid leave can staff carry forward?',
    files: ['Leave policy 2025.pdf', 'Leave policy 2026.pdf'],
  },
  {
    title: 'Build a business report',
    desc: 'Combine data and documents into a cited report.',
    query:
      'Analyze monthly revenue and compare the strongest and weakest months with the campaign and stock notes. Recommend next steps.',
    files: ['Monthly sales.csv', 'Quarterly review.pdf'],
  },
]
