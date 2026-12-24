import { BrowserLink } from './mobile'
import { useState, useEffect } from 'react'
import { Cloud, CloudUpload, Trash2, Download, Check } from 'lucide-react'
import type { Report } from './types'
export async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch('/api/' + path, {
    method,
    signal: AbortSignal.timeout(22000),
    headers: { 'x-nexora': '1', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Private storage is unavailable. Try again or download a copy.')
  const result = await response.json()
  if (!response.ok)
    throw Error(result.error || 'The request failed. Please try again.')
  return result
}
export function useHosting() {
  const [features, set] = useState({ storage: false, groq: false })
  useEffect(() => {
    if (import.meta.env?.MODE === 'hosted' || import.meta.env?.DEV)
      request<typeof features>('status')
        .then(set)
        .catch(() => {})
  }, [])
  return features
}
export function privatePDF(id: string) {
  return '/api/reports/' + id + '/pdf'
}
export type SavedState = { saved?: Report; mark: (r: Report) => void }
export function SaveReport({
  report,
  saved,
  mark,
}: { report: Report } & SavedState) {
  const [state, set] = useState<
    'idle' | 'confirm' | 'saving' | 'saved' | 'error'
  >('idle')
  const [error, fail] = useState('')
  async function save() {
    fail('')
    set('saving')
    try {
      await request('reports/' + report.id, 'PUT', report)
      mark(report)
      set('saved')
    } catch (e) {
      fail((e as Error).message)
      set('error')
    }
  }
  const link = privatePDF(report.id)
  return (
    <div className="cloud-save">
      {saved === report ? (
        <div className="cloud-done">
          <span role="status">
            <Check />
            Saved online
          </span>
          <a className="attach" href={link} download>
            <Download />
            Download saved PDF
          </a>
          <BrowserLink path={link} label="private" />
        </div>
      ) : state === 'idle' || state === 'saved' ? (
        <button
          className="attach"
          onClick={() => {
            set('confirm')
            fail('')
          }}
        >
          <CloudUpload />
          {saved ? 'Update online' : 'Save online'}
        </button>
      ) : (
        <div
          className="save-confirm"
          role="group"
          aria-label="Confirm private save"
        >
          <p>
            Save this report to your private account? It includes your question,
            filenames, figures and source excerpts. Original files stay here.
          </p>
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              className="primary"
              disabled={state === 'saving'}
              onClick={save}
            >
              {state === 'saving'
                ? 'Saving…'
                : state === 'error'
                  ? 'Try again'
                  : 'Confirm save'}
            </button>
            <button
              className="attach"
              disabled={state === 'saving'}
              onClick={() => set('idle')}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
type Item = { id: string; title: string; saved_at: number }
export function CloudList({
  open,
  term,
}: {
  open: (r: Report) => void
  term: string
}) {
  const [items, list] = useState<Item[]>(),
    [error, fail] = useState(''),
    [busy, set] = useState(false)
  async function act(id?: string, remove = false) {
    if (
      remove &&
      !confirm('Delete this online copy? Reports on this device will be kept.')
    )
      return
    set(true)
    fail('')
    try {
      if (!id) list(await request<Item[]>('reports'))
      else if (remove) {
        await request('reports/' + id, 'DELETE')
        list(items?.filter((x) => x.id !== id))
      } else open(await request<Report>('reports/' + id))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      set(false)
    }
  }
  useEffect(() => {
    void act()
  }, [])
  const results = items?.filter((x) =>
    x.title.toLowerCase().includes(term.trim().toLowerCase()),
  )
  return (
    <>
      {busy && <p role="status">Loading…</p>}
      {error && (
        <div role="alert" className="notice">
          {error}
          <button onClick={() => act()}>Refresh list</button>
        </div>
      )}
      {results?.length === 0 && (
        <p>
          {term
            ? 'No matching reports.'
            : 'Choose Save online on a report to keep a private copy here.'}
        </p>
      )}
      {results?.map((x) => (
        <div className="row" key={x.id}>
          <button disabled={busy} onClick={() => act(x.id)}>
            <Cloud />
            <div>
              <b>{x.title}</b>
              <small>Saved {new Date(x.saved_at).toLocaleString()}</small>
            </div>
          </button>
          <a
            className="icon"
            aria-label={'Download saved PDF for ' + x.title}
            href={privatePDF(x.id)}
            download
          >
            <Download />
          </a>
          <button
            className="icon"
            disabled={busy}
            aria-label={'Delete online copy of ' + x.title}
            onClick={() => act(x.id, true)}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </>
  )
}
