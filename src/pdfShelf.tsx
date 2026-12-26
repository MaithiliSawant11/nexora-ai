import { scope } from './account'
import { useEffect, useState, useRef } from 'react'
import { BookOpen, X, Trash2, Share2 } from 'lucide-react'
import { localSavePicker, saveLocal } from './device'

type Item = { id: string; title: string; file: File; date: number }
function store<T>(
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('nexora-pdfs' + scope, 1)
    open.onupgradeneeded = () =>
      open.result.createObjectStore('files', { keyPath: 'id' })
    open.onerror = open.onblocked = () =>
      reject(Error('Device storage unavailable'))
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('files', mode)
        const req = action(tx.objectStore('files'))
        tx.oncomplete = () => resolve(req.result)
        tx.onabort = () => reject(tx.error)
      } catch (e) {
        reject(e)
      } finally {
        db.close()
      }
    }
  })
}
export async function retainPDF(id: string, title: string, file: File) {
  await store('readwrite', (s) => s.put({ id, title, file, date: Date.now() }))
  const saved: Item = await store('readonly', (s) => s.get(id))
  if (
    saved?.file?.size !== file.size ||
    (await saved.file.slice(0, 5).text()) !== '%PDF-'
  )
    throw Error('Could not verify the saved PDF')
}
export function shareable(file: File) {
  try {
    return (
      typeof navigator.share === 'function' &&
      navigator.canShare?.({ files: [file] }) === true
    )
  } catch {
    return false
  }
}
function Reader({ item, close }: { item: Item; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const [page, go] = useState(1),
    [count, set] = useState(0),
    [note, status] = useState(''),
    [url, link] = useState(''),
    [busy, loading] = useState(true)
  const pick = localSavePicker()
  useEffect(() => {
    dialog.current?.showModal()
    const address = URL.createObjectURL(item.file)
    link(address)
    return () => URL.revokeObjectURL(address)
  }, [item])
  useEffect(() => {
    let active = true,
      release = () => {}
    loading(true)
    async function render() {
      const lib = await import('pdfjs-dist')
      lib.GlobalWorkerOptions.workerSrc = (
        await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
      ).default
      const data = await item.file.arrayBuffer()
      if (!active) return
      const task = lib.getDocument({ data })
      release = () => {
        void task.destroy()
      }
      const pdf = await task.promise
      if (!active) return
      set(pdf.numPages)
      const p = await pdf.getPage(page),
        viewport = p.getViewport({ scale: 2 })
      if (!active || !canvas.current) return
      const c = canvas.current
      c.width = viewport.width
      c.height = viewport.height
      await p.render({ canvas: c, viewport }).promise
    }
    render()
      .catch(() => {
        if (active)
          status('Could not display this page. You can still save the PDF.')
      })
      .finally(() => {
        if (active) loading(false)
      })
    return () => {
      active = false
      release()
    }
  }, [item, page])
  async function send(share: boolean) {
    try {
      if (share) await navigator.share({ files: [item.file] })
      else if (pick) await saveLocal(item.file, pick)
      status(
        share ? 'Sent to the selected app.' : 'Saved to the selected folder.',
      )
    } catch (e) {
      status(
        (e as Error).name === 'AbortError'
          ? 'Cancelled.'
          : 'This browser did not allow that action. Your PDF remains in Nexora.',
      )
    }
  }
  return (
    <dialog
      className="pdf-reader"
      ref={dialog}
      onClose={close}
      aria-label="Saved PDF"
    >
      <div className="flex items-center gap-2 flex-wrap">
        <strong className="mr-auto">Saved PDF</strong>
        <button
          className="icon"
          aria-label="Close PDF"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
      </div>
      <div className="pdf-tools">
        {url && (
          <a
            className="attach"
            download={item.file.name}
            href={url}
            onClick={() =>
              status(
                'Check your Downloads folder. This copy remains in Nexora.',
              )
            }
          >
            Download
          </a>
        )}
        {pick && (
          <button className="attach" onClick={() => send(false)}>
            Save as…
          </button>
        )}
        {shareable(item.file) && (
          <button className="attach" onClick={() => send(true)}>
            <Share2 />
            Share
          </button>
        )}
      </div>
      {note && <p role="status">{note}</p>}
      <div className="pdf-tools">
        <button
          className="link"
          disabled={busy || page === 1}
          onClick={() => go(page - 1)}
        >
          Previous
        </button>
        <span aria-live="polite">
          {busy ? 'Loading page…' : page + ' / ' + count}
        </span>
        <button
          className="link"
          disabled={busy || page >= count}
          onClick={() => go(page + 1)}
        >
          Next
        </button>
      </div>
      <canvas
        key={page}
        ref={canvas}
        aria-label={item.title + ' · page ' + page}
      />
    </dialog>
  )
}
export function PDFShelf({ term }: { term: string }) {
  const [list, update] = useState<Item[]>(),
    [show, open] = useState<Item>(),
    [remove, confirm] = useState(''),
    [error, fail] = useState('')
  useEffect(() => {
    store<Item[]>('readonly', (s) => s.getAll())
      .then((items) => update(items.sort((a, b) => b.date - a.date)))
      .catch(() => fail('This browser blocks access to saved PDFs.'))
  }, [])
  const items = list?.filter((x) =>
    (x.title + ' ' + x.file.name)
      .toLowerCase()
      .includes(term.toLowerCase().trim()),
  )
  return (
    <>
      <p className="muted">
        PDFs saved in this browser stay here until deleted or browser data is
        cleared. History and online copies are separate.
      </p>
      {error && <p role="alert">{error}</p>}
      {!items?.length && !error && (
        <p className="box">
          {!list
            ? 'Loading…'
            : term
              ? 'No matching PDFs.'
              : 'Choose Save in Nexora on a report to keep a PDF here.'}
        </p>
      )}
      {items?.map((x) => (
        <div className="row" key={x.id}>
          <button onClick={() => open(x)}>
            <BookOpen />
            <div>
              <b>{x.title}</b>
              <small>
                {x.file.name} · {Math.ceil(x.file.size / 1024)} KB
              </small>
            </div>
          </button>
          {remove === x.id ? (
            <>
              <button
                className="link"
                onClick={async () => {
                  try {
                    await store('readwrite', (s) => s.delete(x.id))
                    update(list?.filter((y) => y.id !== x.id))
                    confirm('')
                  } catch {
                    fail('PDF could not be removed.')
                  }
                }}
              >
                Delete PDF
              </button>
              <button className="link" onClick={() => confirm('')}>
                Cancel
              </button>
            </>
          ) : (
            <button
              className="icon"
              aria-label={'Remove PDF for ' + x.title}
              onClick={() => confirm(x.id)}
            >
              <Trash2 />
            </button>
          )}
        </div>
      ))}
      {show && <Reader item={show} close={() => open(undefined)} />}
    </>
  )
}
