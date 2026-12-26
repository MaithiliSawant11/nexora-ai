import { hosted, identity } from './account'
import { retainPDF, shareable } from './pdfShelf'
import { BrowserLink } from './mobile'
import { phoneLayout, localSavePicker, saveLocal } from './device'
import { SaveReport, privatePDF, type SavedState } from './hosted'
import { useEffect, useState, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import {
  FileDown,
  MoreHorizontal,
  Bookmark,
  Download,
  Copy,
  Share2,
  ExternalLink,
  X,
  LoaderCircle,
  Printer,
} from 'lucide-react'
import type { Report } from './types'
import { reportText } from './reportText'

const keepLabel = () => (hosted && !identity ? 'Save here' : 'Save in Nexora')
function WorkspaceDownload({ report }: { report: Report }) {
  return (
    <form
      method="post"
      action="/api/export"
      target="_self"
      className="http-download"
    >
      <input type="hidden" name="report" value={JSON.stringify(report)} />
      <button className="attach" type="submit">
        <Download />
        Download via workspace
      </button>
      <small>
        Sends report contents to your private workspace for this download only.
        No online copy is saved.
      </small>
    </form>
  )
}
export function ExportButton({
  report,
  compact = false,
  savedCopy,
  storage = false,
}: {
  report: Report
  savedCopy?: Report
  compact?: boolean
  storage?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [saved, mark] = useState<Report | undefined>(savedCopy)
  const [output, prepare] = useState<{
    report: Report
    file: File
    url: string
  } | null>()
  const [feedback, note] = useState(''),
    [busy, working] = useState(false)
  const pdf = output?.report === report ? output : undefined
  useEffect(() => {
    if (compact) return
    let mounted = true,
      url = ''
    prepare(undefined)
    note('')
    import('./download')
      .then(({ buildPDF }) => {
        if (!mounted) return
        const file = buildPDF(report)
        url = URL.createObjectURL(file)
        prepare({ report, file, url })
      })
      .catch(() => {
        if (mounted) prepare(null)
      })
    return () => {
      mounted = false
      if (url) setTimeout(() => URL.revokeObjectURL(url), 30000)
    }
  }, [report, compact])
  async function deliver(action: 'keep' | 'share' | 'pick') {
    if (!pdf || busy) return
    working(true)
    note('')
    try {
      if (action === 'keep') {
        await retainPDF(report.id, report.query, pdf.file)
        note(
          'PDF saved in this browser. Open Reports → Saved PDFs to read it, even when downloads are blocked.',
        )
      } else if (action === 'share') {
        await navigator.share({ files: [pdf.file], title: 'Nexora report' })
        note('Sent to the selected app.')
      } else {
        const pick = localSavePicker()
        if (!pick) throw Error()
        await saveLocal(pdf.file, pick)
        note('Saved to the folder you chose.')
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError')
        note('Cancelled. No new save confirmed.')
      else if (action === 'keep')
        note(
          'This browser blocked local storage or ran out of space. Try Save online or the PDF options.',
        )
      else {
        note(
          'This browser blocked the save. Try ' +
            keepLabel() +
            ' or another PDF option.',
        )
        setOpen(true)
      }
    } finally {
      working(false)
    }
  }
  const share = pdf && phoneLayout() && shareable(pdf.file)
  return (
    <>
      {!compact && (
        <>
          {pdf ? (
            <>
              {share ? (
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => deliver('share')}
                >
                  <Share2 />
                  Share or save PDF
                </button>
              ) : localSavePicker() ? (
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => deliver('pick')}
                >
                  <FileDown />
                  Save PDF
                </button>
              ) : (
                <a
                  className="primary"
                  href={saved === report ? privatePDF(report.id) : pdf.url}
                  download={pdf.file.name}
                  onClick={() =>
                    note(
                      'Check Downloads. If nothing appears, choose ' +
                        keepLabel() +
                        ' to keep a PDF here.',
                    )
                  }
                >
                  <Download />
                  Download PDF
                </a>
              )}
              <button
                className="attach"
                disabled={busy}
                onClick={() => deliver('keep')}
              >
                <Bookmark />
                {keepLabel()}
              </button>
            </>
          ) : output === null ? (
            <button className="attach" onClick={() => setOpen(true)}>
              Retry PDF
            </button>
          ) : (
            <span role="status">Preparing PDF…</span>
          )}
        </>
      )}
      <button
        className="icon"
        title="More PDF options"
        aria-label={compact ? 'Download report' : 'More PDF options'}
        onClick={() => setOpen(true)}
      >
        {compact ? <Download /> : <MoreHorizontal />}
      </button>
      {storage && !compact && (
        <SaveReport report={report} saved={saved} mark={mark} />
      )}
      {!compact &&
        storage &&
        feedback.startsWith('Check Downloads') &&
        saved !== report && <WorkspaceDownload report={report} />}
      {!compact && (
        <span className="export-status" role="status">
          {feedback}
        </span>
      )}
      {open &&
        createPortal(
          <ExportDialog
            saved={saved}
            mark={mark}
            storage={storage}
            r={report}
            close={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  )
}
function ExportDialog({
  r,
  saved,
  mark,
  close,
  storage,
}: {
  storage: boolean
  r: Report
  close: () => void
} & SavedState) {
  const ref = useRef<HTMLDialogElement>(null),
    area = useRef<HTMLTextAreaElement>(null)
  const text = useMemo(() => reportText(r), [r])
  const [pdf, ready] = useState<{ file: File; url: string; share: boolean }>()
  const [error, failed] = useState(false),
    [note, status] = useState(''),
    [attempt, retry] = useState(0)
  const [tried, downloaded] = useState(false)
  const [writing, setWriting] = useState(false)
  const pick = localSavePicker()
  const onPhone = phoneLayout()
  async function saveToFiles() {
    if (!pick || !pdf || writing) return
    setWriting(true)
    try {
      await saveLocal(pdf.file, pick)
      status('Saved to the location you chose.')
    } catch (e) {
      if ((e as Error).name === 'AbortError') status('Save cancelled.')
      else {
        downloaded(true)
        status(
          'This browser could not save to Files. Try Download PDF or Share.',
        )
      }
    } finally {
      setWriting(false)
    }
  }
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.open = true
  }, [])
  useEffect(() => {
    let active = true,
      url = ''
    failed(false)
    import('./download')
      .then(({ buildPDF }) => {
        if (!active) return
        const file = buildPDF(r)
        url = URL.createObjectURL(file)
        let share = false
        try {
          share =
            typeof navigator.share === 'function' &&
            navigator.canShare?.({ files: [file] }) === true
        } catch {}
        ready({ file, url, share })
      })
      .catch(() => {
        if (active) failed(true)
      })
    return () => {
      active = false
      if (url) setTimeout(() => URL.revokeObjectURL(url), 30000)
    }
  }, [r, attempt])
  async function share() {
    if (!pdf) return
    try {
      await navigator.share({ files: [pdf.file], title: 'Nexora report' })
      status('PDF sent to the selected app.')
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        status('Sharing is unavailable here. Try Open PDF or Copy report.')
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      status('Report copied.')
    } catch {
      if (area.current) {
        area.current.parentElement?.setAttribute('open', '')
        area.current.focus()
        area.current.select()
      }
      status('Select the report text below and choose Copy.')
    }
  }
  return (
    <dialog
      ref={ref}
      onClose={close}
      className="export-sheet"
      aria-labelledby="export-title"
    >
      <header className="export-heading">
        <h3 id="export-title">Report options</h3>
        <button
          className="icon"
          aria-label="Close export"
          onClick={() => {
            if (ref.current?.close) ref.current.close()
            else close()
          }}
        >
          <X />
        </button>
      </header>
      <div className="export-options">
        {pdf ? (
          <>
            <small>
              {pdf.file.name} · {Math.ceil(pdf.file.size / 1024)} KB
            </small>
            {saved === r && (
              <a
                className="primary"
                href={privatePDF(r.id)}
                download
                onClick={() => downloaded(true)}
              >
                <Download />
                Download saved PDF
              </a>
            )}
            {pick && (
              <button
                className={saved !== r && onPhone ? 'primary' : ''}
                onClick={saveToFiles}
                disabled={writing}
              >
                <FileDown />
                {writing ? 'Saving…' : 'Save to Files'}
              </button>
            )}
            {pdf.share && (
              <button
                className={saved !== r && onPhone && !pick ? 'primary' : ''}
                onClick={share}
              >
                <Share2 />
                {onPhone ? 'Share or save PDF' : 'Share PDF'}
              </button>
            )}
            <a
              className={
                saved !== r && !(onPhone && (pick || pdf.share))
                  ? 'primary'
                  : ''
              }
              href={pdf.url}
              download={pdf.file.name}
              onClick={() => {
                downloaded(true)
                status(
                  'Check Downloads. If the PDF is missing, try another option.',
                )
              }}
            >
              <Download />
              {saved === r ? 'Download local copy' : 'Download PDF file'}
            </a>
            <button
              onClick={async () => {
                try {
                  await retainPDF(r.id, r.query, pdf.file)
                  status('Saved in Reports → Saved PDFs in this browser.')
                } catch {
                  status(
                    'This browser could not store your PDF. Try another option.',
                  )
                }
              }}
            >
              <Bookmark />
              {keepLabel()}
            </button>
            {storage && (onPhone || tried || window.top !== window) && (
              <div className="file-alternative">
                {saved === r ? (
                  <>
                    <p>
                      Open in your signed-in browser if downloads are blocked
                      here.
                    </p>
                    <BrowserLink path={privatePDF(r.id)} label="private" />
                  </>
                ) : (
                  <>
                    <p>
                      Need a private download link? Save a copy to your
                      workspace.
                    </p>
                    <SaveReport report={r} saved={saved} mark={mark} />
                  </>
                )}
              </div>
            )}
            <a
              href={pdf.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                downloaded(true)
                status('If a new tab didn’t open, use the options here.')
              }}
            >
              <ExternalLink />
              Open PDF
            </a>
          </>
        ) : error ? (
          <>
            <span role="alert">
              The PDF could not be prepared. You can still copy or print the
              report.
            </span>
            <button onClick={() => retry((n) => n + 1)}>Try again</button>
          </>
        ) : (
          <span role="status" className="flex gap-2">
            <LoaderCircle className="animate-spin" />
            Preparing PDF…
          </span>
        )}
        {storage && saved !== r && <WorkspaceDownload report={r} />}
        <button onClick={copy}>
          <Copy />
          Copy report
        </button>
        {typeof window.print === 'function' && (
          <button
            onClick={() => {
              downloaded(true)
              status('If printing is unavailable, copy the report below.')
              window.print()
            }}
          >
            <Printer />
            Print or save as PDF
          </button>
        )}
      </div>
      {storage && error && <SaveReport report={r} saved={saved} mark={mark} />}
      <p role="status">
        {note ||
          'If your browser blocks downloads, copy the report or select the text below.'}
      </p>
      <details>
        <summary>View report text</summary>
        <textarea
          ref={area}
          aria-label="Report text"
          value={text}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
        />
      </details>
      <pre className="print-report">{text}</pre>
    </dialog>
  )
}
