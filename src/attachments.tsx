import { useRef, useState, useEffect } from 'react'
import { phoneLayout } from './device'
import { BrowserLink } from './mobile'
import { Paperclip, ClipboardPaste } from 'lucide-react'
import { csv } from './read'

export function pastedFile(text: string, table: boolean, names: string[]) {
  if (!text.trim()) throw Error('Paste some text or spreadsheet rows first.')
  const ext = table ? 'csv' : 'txt'
  let i = 1
  while (names.includes('Pasted ' + i + '.' + ext)) i++
  const file = new File([text], 'Pasted ' + i + '.' + ext, {
    type: table ? 'text/csv' : 'text/plain',
  })
  if (file.size > 10 * 1024 ** 2) throw Error('Paste less than 10 MB of data.')
  if (table) csv(file.name, text)
  return file
}

export function Attachments({
  files,
  add,
  busy,
}: {
  files: File[]
  add: (fs: File[]) => boolean
  busy: boolean
}) {
  const [phone, narrow] = useState(phoneLayout)
  const [picker, expand] = useState(false)
  const [multiple, multi] = useState(false)
  const [problem, showProblem] = useState('')
  useEffect(() => {
    function refresh() {
      narrow(phoneLayout())
    }
    window.addEventListener('resize', refresh)
    return () => window.removeEventListener('resize', refresh)
  }, [])
  function chooseFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.currentTarget.files || [])
    e.currentTarget.value = ''
    if (!picked.length) return
    if (add(picked)) {
      expand(false)
      showProblem('')
      multi(false)
    } else
      showProblem(
        'Check the file type, name and size. Use a unique name for each attachment.',
      )
  }
  const [paste, toggle] = useState(false)
  const [value, edit] = useState('')
  const [table, choose] = useState(true)
  const [error, fail] = useState('')
  const pasteButton = useRef<HTMLButtonElement>(null)
  function close() {
    toggle(false)
    edit('')
    fail('')
    pasteButton.current?.focus()
  }
  function usePaste() {
    try {
      const file = pastedFile(
        value,
        table,
        files.map((f) => f.name),
      )
      if (add([file])) {
        close()
        expand(false)
      }
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <>
      {phone ? (
        <button
          className="attach"
          type="button"
          aria-expanded={picker}
          aria-controls="phone-chooser"
          disabled={busy}
          onClick={() => {
            toggle(false)
            expand(!picker)
            showProblem('')
          }}
        >
          <Paperclip />
          Attach files
        </button>
      ) : (
        <label className="attach native-picker">
          <Paperclip />
          Attach files
          <input
            type="file"
            aria-label="Attach files"
            multiple
            disabled={busy}
            onChange={chooseFiles}
          />
        </label>
      )}
      <button
        type="button"
        ref={pasteButton}
        disabled={busy}
        className="paste-toggle"
        aria-expanded={paste}
        onClick={() => {
          expand(false)
          toggle(!paste)
        }}
      >
        <ClipboardPaste />
        Paste data
      </button>
      {phone && (
        <div id="phone-chooser" hidden={!picker} className="file-help">
          <div className="flex items-center justify-between gap-2">
            <b>{multiple ? 'Choose files' : 'Choose a file'}</b>
            <button
              type="button"
              className="link"
              onClick={() => multi(!multiple)}
            >
              {multiple ? 'One at a time' : 'Select multiple'}
            </button>
          </div>
          <input
            key={String(multiple)}
            type="file"
            aria-label={multiple ? 'Choose files' : 'Choose a file'}
            className="phone-file"
            multiple={multiple}
            disabled={busy}
            onChange={chooseFiles}
          />
          {problem && (
            <p role="alert" className="warning">
              {problem}
            </p>
          )}
          <small>
            PDF, DOCX, TXT, CSV or XLSX · {files.length} of 5 attached
          </small>
          <p>
            If the picker stays closed, open Nexora in your browser or use Paste
            data.
          </p>
          <BrowserLink />
        </div>
      )}
      {paste && (
        <div className="paste-box">
          <label>
            Paste as{' '}
            <select
              value={table ? 'csv' : 'txt'}
              onChange={(e) => {
                choose(e.target.value === 'csv')
                fail('')
              }}
            >
              <option value="csv">Spreadsheet</option>
              <option value="txt">Document text</option>
            </select>
          </label>
          <textarea
            aria-label="Pasted content"
            autoFocus
            rows={4}
            placeholder={
              table
                ? 'Paste rows with column headers from Excel, Sheets or a CSV file.'
                : 'Paste a paragraph or document text.'
            }
            value={value}
            onChange={(e) => {
              edit(e.target.value)
              fail('')
            }}
          />
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
          <div className="flex gap-3 justify-end">
            <button type="button" className="attach" onClick={close}>
              Cancel
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={usePaste}
            >
              Add to analysis
            </button>
          </div>
        </div>
      )}
    </>
  )
}
