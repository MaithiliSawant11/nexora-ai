import { CloudAuth, SignOut } from './CloudAuth'
import {
  independent,
  identity,
  scope,
  email,
  hosted,
  identify,
  session,
} from './account'
import { PDFShelf } from './pdfShelf'
import { deviceFiles, claimShare, startShareTarget } from './device'
import { CloudList, useHosting, WorkspaceConnection } from './hosted'
import React, { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  PanelLeft,
  ChevronRight,
  ChevronDown,
  History,
  Files,
  ShieldCheck,
  Settings2,
  CircleHelp,
  FileText,
  X,
  Trash2,
  Layers3,
  Search,
  Sun,
  Moon,
  MessagesSquare,
  Workflow,
  ArrowUpRight,
  LayoutGrid,
  ChartColumn,
  ArrowRight,
  BrainCircuit,
  ScanText,
  ChartNoAxesCombined,
  LoaderCircle,
  Menu,
} from 'lucide-react'
import { Preview } from './art'
import { api, agents, examples, modes, type Report, type Trace } from './types'
import { hasModel } from './draft'
import { run } from './engine'
import { validate } from './read'
import { Attachments } from './attachments'
import { ExportButton } from './export'
import { Result, ActivityLog } from './result'
import './style.css'
const incoming = location.hash.match(/^#receive=([a-z0-9-]+)$/i)?.[1]
const shareRegistration = startShareTarget()
if (incoming)
  window.history.replaceState(null, '', location.pathname + location.search)
const nav = ['Workspace', 'History', 'Reports', 'Agents']
const icons = [LayoutGrid, History, Files, Workflow]
function pref(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function setPref(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* Private browsing may block storage. */
  }
}
function getHistory(): Report[] {
  try {
    return JSON.parse(localStorage.getItem('nx.history' + scope) || '[]')
  } catch {
    return []
  }
}
const when = (r: Report) =>
  new Date(r.date).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
function App() {
  const hosting = useHosting()
  const guest = hosted && !identity
  const accountDialog = guest ? 'Sign in' : 'Account'
  const [savedCopy, saveCopy] = useState<Report>()
  const [shelf, changeShelf] = useState('History')
  const online = shelf === 'Online'
  const [history, setHistory] = useState(getHistory),
    [view, go] = useState(0),
    [files, attach] = useState<File[]>([]),
    [q, ask] = useState(''),
    [mode, selectMode] = useState('Auto'),
    [current, show] = useState<Report>(),
    [error, fail] = useState(''),
    [activity, progress] = useState<{ role: string; t: Trace[] }>(),
    [dialog, modal] = useState(
      independent && location.search === '?auth=failed' ? 'Sign in' : '',
    ),
    [mobile, drawer] = useState(false),
    [narrow, collapse] = useState(false),
    [term, search] = useState(''),
    [dark, theme] = useState(pref('nx.dark') === 'yes'),
    [keep, save] = useState(
      () => (pref('nx.save' + scope) ?? (guest ? 'no' : 'yes')) === 'yes',
    ),
    [drag, dragging] = useState(false),
    [cloud, allow] = useState(false),
    [loading, load] = useState(false)
  const [receiving, receive] = useState(!!incoming)
  useEffect(() => {
    if (!incoming) return
    claimShare(incoming, shareRegistration)
      .then((fs) => attach(deviceFiles(fs)))
      .catch((e) => fail(e.message))
      .finally(() => receive(false))
  }, [])
  const input = useRef<HTMLTextAreaElement>(null),
    popup = useRef<HTMLDialogElement>(null)
  const openMenu = useRef<HTMLButtonElement>(null),
    closeMenu = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!mobile) return
    closeMenu.current?.focus()
    const release = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !popup.current?.open) drawer(false)
    }
    const wide = matchMedia('(min-width:821px)')
    const changed = () => {
      if (wide.matches) drawer(false)
    }
    wide.addEventListener('change', changed)
    window.addEventListener('keydown', release)
    return () => {
      wide.removeEventListener('change', changed)
      window.removeEventListener('keydown', release)
      openMenu.current?.focus()
    }
  }, [mobile])
  const [onDevice, detect] = useState(false)
  useEffect(() => {
    if (!api) hasModel().then(detect)
  }, [])
  useEffect(() => allow(false), [files])
  const busy = !!activity || loading || receiving
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    setPref('nx.dark', dark ? 'yes' : 'no')
  }, [dark])
  useEffect(() => {
    if (dialog) popup.current?.showModal()
    else popup.current?.close()
  }, [dialog])
  function store(items: Report[]) {
    let next = items.slice(0, 30)
    while (next.length) {
      try {
        localStorage.setItem('nx.history' + scope, JSON.stringify(next))
        break
      } catch {
        next = next.slice(0, -1)
      }
    }
    if (!next.length) {
      if (items.length) {
        fail(
          'Device history is full or blocked. Use Download PDF to keep this report.',
        )
        return
      }
      try {
        localStorage.removeItem('nx.history' + scope)
      } catch {
        fail('Device storage is blocked.')
      }
    }
    setHistory(next)
  }
  function open(v: number, r?: Report, fromCloud = false) {
    if (busy) return
    drawer(false)
    go(v)
    changeShelf('History')
    search('')
    fail('')
    if (!v) {
      show(r)
      saveCopy(fromCloud ? r : undefined)
      ask('')
      attach([])
      selectMode('Auto')
      allow(false)
    }
    window.scrollTo(0, 0)
  }
  function remove(id: string) {
    store(history.filter((r) => r.id !== id))
    if (current?.id === id) {
      show(undefined)
      attach([])
    }
  }
  function add(fs: File[]) {
    if (!fs.length || busy) return false
    try {
      const added = deviceFiles(fs)
      validate([...files, ...added])
      attach([...files, ...added])
      fail('')
      return true
    } catch (e) {
      fail((e as Error).message)
      return false
    }
  }
  async function demo(n: number) {
    if (busy) return
    const item = examples[n]
    load(true)
    fail('')
    try {
      const fs = await Promise.all(
        item.files.map(async (name) => {
          const res = await fetch('/samples/' + encodeURIComponent(name))
          if (!res.ok) throw Error('Sample unavailable. Try again.')
          return new File([await res.blob()], name)
        }),
      )
      attach(fs)
      ask(item.query)
      selectMode('Auto')
      requestAnimationFrame(() => {
        input.current?.focus()
        input.current?.scrollIntoView({ block: 'center' })
      })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      load(false)
    }
  }
  async function start() {
    if (busy) return
    if (current && !q.trim()) {
      fail('Enter your follow-up question.')
      return
    }
    if (general && !q.trim()) {
      fail('Enter your question first.')
      return
    }
    if (!files.length && q.trim() && !general) {
      if (guest) {
        modal(accountDialog)
        return
      }
      fail(
        hosting.admin
          ? 'Open Settings → Workspace AI to connect Groq once, or attach a file to analyze locally.'
          : 'AI is not connected. Attach files or paste data for local analysis.',
      )
      return
    }
    fail('')
    try {
      const r = await run(
        files,
        q,
        mode,
        current ? current.query : '',
        (role, t) => progress({ role, t }),
        general || cloud,
        hosting.groq,
        current?.names.length === 0 && !files.length
          ? current.summary.slice(0, 800)
          : '',
      )
      if (current) r.parentId = current.id
      if (keep) store([r, ...history])
      show(r)
      ask('')
      allow(false)
      window.scrollTo(0, 0)
    } catch (e) {
      fail((e as Error).message)
      window.scrollTo(0, 0)
    } finally {
      progress(undefined)
    }
  }
  const general = !files.length && (hosting.groq || onDevice) && !api
  const home = !view && !current && !activity
  const title = view
    ? nav[view]
    : activity
      ? 'Analyzing'
      : current
        ? 'Analysis report'
        : 'New analysis'
  const composer = (
    <>
      <div
        className={'composer ' + (drag ? 'drag' : '')}
        onDragOver={(e) => {
          e.preventDefault()
          dragging(true)
        }}
        onDragLeave={() => dragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          dragging(false)
          add(Array.from(e.dataTransfer.files))
        }}
      >
        <textarea
          ref={input}
          rows={3}
          value={q}
          aria-label="Analysis request"
          maxLength={1800}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') start()
          }}
          onChange={(e) => ask(e.target.value)}
          placeholder={
            current
              ? 'Ask a follow-up…'
              : general
                ? 'Ask a question or attach files to analyze…'
                : 'Ask about a document or name the columns you want to compare…'
          }
        />
        {current && error && (
          <p role="alert" className="warning mb-2">
            {error}
          </p>
        )}
        {files.length > 0 && (
          <div aria-live="polite" className="flex gap-2 flex-wrap mb-3">
            {files.map((f) => (
              <button
                key={f.name}
                className="chip"
                aria-label={'Remove ' + f.name}
                title={'Remove ' + f.name}
                onClick={() => attach(files.filter((x) => x !== f))}
              >
                <FileText />
                <span>{f.name}</span>
                <X />
              </button>
            ))}
          </div>
        )}
        <div className="controls">
          <Attachments
            files={files}
            add={add}
            busy={busy}
            key={current?.id || 'new'}
          />
          <label className="mode">
            <Layers3 />
            {mode}
            <ChevronDown />
            <select
              aria-label="Analysis mode"
              value={mode}
              onChange={(e) => selectMode(e.target.value)}
            >
              {modes.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <button
            disabled={busy}
            className="primary ml-auto run"
            onClick={start}
          >
            {loading ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <ArrowRight />
            )}
            {receiving
              ? 'Receiving files…'
              : loading
                ? 'Loading example…'
                : general
                  ? 'Ask AI'
                  : 'Run analysis'}
          </button>
        </div>
      </div>
      {general ? (
        <p className="muted mt-3">
          {hosting.groq
            ? 'Ask AI sends your question' +
              (current?.names.length === 0 ? ' and the last exchange' : '') +
              ' to Groq.'
            : 'Uses the model on this device.'}
        </p>
      ) : (
        (api || onDevice || hosting.groq) &&
        files.length > 0 && (
          <label className="muted flex gap-2 mt-3">
            <input
              type="checkbox"
              checked={cloud}
              onChange={(e) => allow(e.target.checked)}
            />
            {api
              ? 'Allow configured providers to receive this question, excerpts and summaries.'
              : hosting.groq
                ? 'Send this question, selected excerpts and calculated findings to Groq.'
                : 'Use the installed browser language model.'}
          </label>
        )
      )}
      {guest && !onDevice && (
        <div className="ai-status">
          <span>
            Guest mode.{' '}
            <button className="link" onClick={() => modal(accountDialog)}>
              Sign in
            </button>{' '}
            {independent
              ? 'to save private reports.'
              : 'for AI questions and online reports.'}
          </span>
        </div>
      )}
      {!guest && !api && !hosting.groq && !onDevice && (
        <div className="ai-status">
          <span>
            Local analysis ·{' '}
            {hosting.admin ? 'AI setup available' : 'Workspace AI offline'}
          </span>
          {hosting.admin && (
            <button className="link" onClick={() => modal('Settings')}>
              Connect AI
            </button>
          )}
        </div>
      )}
      <div className="support">
        {current && current.names.length > 0 && !files.length
          ? 'Reattach original files to follow up. '
          : ''}
        <span>PDF, DOCX, TXT, CSV, XLSX · 5 files, 10 MB total</span>
        {!api && !cloud && (
          <span>
            <ShieldCheck /> Files stay in this browser
          </span>
        )}
      </div>
    </>
  )
  return (
    <div
      className={
        'shell ' + (narrow ? 'narrow ' : '') + (mobile ? 'mobile' : '')
      }
    >
      {mobile && (
        <button
          className="scrim"
          tabIndex={-1}
          aria-label="Close sidebar"
          onClick={() => drawer(false)}
        />
      )}
      <aside id="sidebar">
        <div className="brand">
          <img src="/mark.svg" alt="" />
          Nexora <span>AI</span>
          <button
            ref={closeMenu}
            className="onlymobile ml-auto"
            aria-label="Close"
            onClick={() => drawer(false)}
          >
            <X />
          </button>
        </div>
        <button className="new" disabled={busy} onClick={() => open(0)}>
          <Plus />
          New analysis
        </button>
        <nav>
          {nav.map((name, i) => {
            const Icon = icons[i]
            return (
              <button
                key={name}
                disabled={busy}
                onClick={() => {
                  if (i === 0 && view) {
                    go(0)
                    drawer(false)
                  } else if (i !== view) open(i)
                  else drawer(false)
                }}
                aria-current={view === i ? 'page' : undefined}
                className={view === i ? 'active' : ''}
              >
                <Icon />
                {name}
              </button>
            )
          })}
        </nav>
        <div className="recents">
          <div className="flex justify-between items-center mb-3">
            <span>Recent</span>
            {history.length > 0 && (
              <button onClick={() => open(1)}>View all</button>
            )}
          </div>
          {history.length ? (
            history.slice(0, 6).map((r) => (
              <button key={r.id} onClick={() => open(0, r)}>
                <MessagesSquare />
                <span>{r.query}</span>
              </button>
            ))
          ) : (
            <p>
              {keep
                ? 'Your recent analyses will appear here.'
                : 'History is off. You can enable it in Settings.'}
            </p>
          )}
        </div>
        <div className="bottom">
          <button onClick={() => modal('Settings')}>
            <Settings2 />
            Settings
          </button>
          {hosted && (
            <button onClick={() => modal(accountDialog)}>
              <ShieldCheck />
              {guest
                ? independent
                  ? 'Sign in'
                  : 'Sign in with ChatGPT'
                : 'Account & sign out'}
            </button>
          )}
          <div className="profile">
            <div>NX</div>
            <section>
              <b>{guest ? 'Guest workspace' : 'My workspace'}</b>
              <small>{guest ? 'This browser' : 'Personal'}</small>
            </section>
          </div>
        </div>
      </aside>
      <main inert={mobile}>
        <header>
          <button
            className="icon"
            ref={openMenu}
            aria-controls="sidebar"
            aria-label="Toggle sidebar"
            onClick={() =>
              window.innerWidth <= 820 ? drawer(!mobile) : collapse(!narrow)
            }
          >
            <PanelLeft className="desktop" />
            <Menu className="onlymobile" />
          </button>
          <i />
          <span>Workspace</span>
          <ChevronRight />
          <b>{title}</b>
          <div className="flex items-center gap-4 ml-auto">
            <button
              className="help"
              aria-label="How it works"
              onClick={() => modal('How it works')}
            >
              <CircleHelp />
              <span>How it works</span>
            </button>
            <button
              className="icon"
              aria-label="Toggle theme"
              onClick={() => theme(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            {guest && (
              <button
                className="entry-signin"
                onClick={() => modal(accountDialog)}
              >
                Sign in
              </button>
            )}
          </div>
        </header>
        <div className={'content ' + (home ? 'home' : '')}>
          {error && (
            <div role="alert" className="notice">
              <span>{error}</span>
              <button aria-label="Dismiss error" onClick={() => fail('')}>
                <X />
              </button>
            </div>
          )}
          {home ? (
            <>
              <div className="hero">
                <h1>
                  {general ? (
                    <>
                      Ask <em>Nexora</em>
                    </>
                  ) : (
                    <>
                      Ask about <em>your files</em>
                    </>
                  )}
                </h1>
                <p>
                  {general
                    ? 'Ask a general question or use your own files for a report with sources.'
                    : 'Check your documents and spreadsheets, then save a PDF report.'}
                </p>
              </div>
              {composer}
              <section className="examples">
                <h2>Try a sample analysis</h2>
                <div className="samples">
                  <button
                    className="featured"
                    disabled={busy}
                    onClick={() => demo(2)}
                  >
                    <Preview />
                    <span className="kicker">Business report · CSV + PDF</span>
                    <span className="section-title">
                      What changed monthly revenue?
                    </span>
                    <span>
                      Load example <ArrowUpRight />
                    </span>
                  </button>
                  <div>
                    {[ChartColumn, Files].map((Icon, i) => (
                      <button
                        className="sample"
                        key={i}
                        disabled={busy}
                        onClick={() => demo(i)}
                      >
                        <Icon />
                        <span>
                          <b>{examples[i].title}</b>
                          <small>
                            {i === 0
                              ? 'Find unusual months in a sales CSV.'
                              : 'Compare leave rules in two policy PDFs.'}
                          </small>
                        </span>
                        <ArrowUpRight />
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            </>
          ) : view === 3 ? (
            <>
              <h1>Agents</h1>
              <p className="my-4">
                Each role runs a defined step. Your files determine which steps
                are needed.
              </p>
              <div className="agents">
                {agents.map(([a, b], i) => {
                  const Icon = [
                    Workflow,
                    BrainCircuit,
                    ScanText,
                    ChartNoAxesCombined,
                    Search,
                    ShieldCheck,
                    FileText,
                  ][i]
                  return (
                    <div key={a} className="box">
                      <Icon />
                      <h2 className="section-title">{a}</h2>
                      <p>{b}</p>
                    </div>
                  )
                })}
              </div>
            </>
          ) : view ? (
            <>
              <h1>{title}</h1>
              <p className="my-3">
                {view === 1
                  ? 'Reopen a previous analysis on this device.'
                  : 'Download saved findings as a PDF.'}
              </p>
              {view === 2 && (
                <div className="tabs storage-tabs">
                  {[
                    'History',
                    'Saved PDFs',
                    ...(hosting.storage ? ['Online'] : []),
                  ].map((label) => (
                    <button
                      key={label}
                      aria-pressed={shelf === label}
                      className={shelf === label ? 'active' : ''}
                      onClick={() => {
                        changeShelf(label)
                        search('')
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              <label className="search">
                <Search />
                <input
                  value={term}
                  aria-label={
                    online ? 'Search by task' : 'Search by task or filename'
                  }
                  placeholder={
                    online ? 'Search by task' : 'Search by task or filename'
                  }
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              {view === 2 && shelf === 'Saved PDFs' ? (
                <PDFShelf term={term} />
              ) : online && view === 2 ? (
                <CloudList term={term} open={(r) => open(0, r, true)} />
              ) : (
                <>
                  {history
                    .filter((r) =>
                      [r.query, ...r.names]
                        .join(' ')
                        .toLowerCase()
                        .includes(term.toLowerCase()),
                    )
                    .map((r) => (
                      <div className="row" key={r.id}>
                        <button onClick={() => open(0, r)}>
                          <FileText />
                          <div>
                            <b>{r.query}</b>
                            <small>
                              {when(r)} · {r.names.join(', ')}
                            </small>
                          </div>
                        </button>
                        <ExportButton
                          report={r}
                          compact
                          storage={hosting.storage}
                        />
                        <button
                          className="icon"
                          aria-label="Delete analysis"
                          onClick={() => {
                            if (confirm('Remove this analysis from history?'))
                              remove(r.id)
                          }}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    ))}
                  {!history.some((r) =>
                    [r.query, ...r.names]
                      .join(' ')
                      .toLowerCase()
                      .includes(term.toLowerCase()),
                  ) && (
                    <div className="box">
                      <p>
                        {term
                          ? 'No matching analyses.'
                          : keep
                            ? 'Run an analysis to save a report here.'
                            : 'History is off. You can enable it in Settings.'}
                      </p>
                    </div>
                  )}
                </>
              )}
            </>
          ) : activity ? (
            <div aria-live="polite">
              <h1 className="report-title">Analyzing your files</h1>
              <p className="my-4">{q}</p>
              <ActivityLog items={activity.t} active={activity.role} />
            </div>
          ) : (
            current && (
              <>
                <Result
                  r={current}
                  savedCopy={savedCopy}
                  storage={hosting.storage}
                  key={current.id}
                  approve={() => {
                    const updated = { ...current, approved: true }
                    show(updated)
                    store(
                      history.map((x) => (x.id === current.id ? updated : x)),
                    )
                  }}
                />
                {current.parentId &&
                  history.some((h) => h.id === current.parentId) && (
                    <button
                      className="link mt-5"
                      onClick={() =>
                        open(
                          0,
                          history.find((h) => h.id === current.parentId),
                        )
                      }
                    >
                      Open previous report
                    </button>
                  )}
                <h2 className="section-title mt-8 mb-4">Follow up</h2>
                {composer}
              </>
            )
          )}
        </div>
      </main>
      <dialog
        aria-label={dialog || undefined}
        ref={popup}
        onCancel={() => modal('')}
      >
        <div className="flex items-center justify-between mb-5">
          <h3>{dialog}</h3>
          <button
            className="icon"
            aria-label="Close dialog"
            onClick={() => modal('')}
          >
            <X />
          </button>
        </div>
        {(dialog === 'Sign in' || dialog === 'Create account') &&
        independent ? (
          <CloudAuth title={modal} close={() => modal('')} />
        ) : dialog === 'Sign in' ? (
          <section className="account-info">
            <p>
              Ask questions with Groq and save reports to your account. Nexora
              provides the AI connection.
            </p>
            <p>
              Guest reports stay in this browser. Save any open work before
              signing in. You’ll need to reattach your files.
            </p>
            <a
              className="primary"
              href="/signin-with-chatgpt?return_to=%2F"
              target="_top"
            >
              Sign in with ChatGPT
            </a>
            <button className="link block mt-3" onClick={() => modal('')}>
              Continue as guest
            </button>
          </section>
        ) : dialog === 'Account' ? (
          <section className="account-info">
            <b>{email || 'Private workspace'}</b>
            <p>
              Signing out returns you to guest mode. You can then sign in with
              another account. Unsaved files will close.
            </p>
            {independent ? (
              <SignOut
                notify={() => setPref('nx.logout', String(Date.now()))}
              />
            ) : (
              <a
                className="primary"
                href="/signout-with-chatgpt?return_to=%2F"
                target="_top"
                onClick={() => setPref('nx.logout', String(Date.now()))}
              >
                Sign out
              </a>
            )}
          </section>
        ) : dialog === 'Settings' ? (
          <>
            {hosted && (
              <button className="attach" onClick={() => modal(accountDialog)}>
                {guest
                  ? independent
                    ? 'Sign in'
                    : 'Sign in with ChatGPT'
                  : 'Account & sign out'}
              </button>
            )}
            {hosting.admin && (
              <WorkspaceConnection
                connected={hosting.groq}
                changed={hosting.setConnected}
              />
            )}
            <label>
              <input
                type="checkbox"
                checked={dark}
                onChange={() => theme(!dark)}
              />{' '}
              Dark theme
            </label>
            <label>
              <input
                type="checkbox"
                checked={keep}
                onChange={() => {
                  save(!keep)
                  setPref('nx.save' + scope, keep ? 'no' : 'yes')
                }}
              />{' '}
              Save future reports on this device
            </label>
            <p>
              {guest &&
                'Guests using this browser profile can see any guest history and saved PDFs. '}
              History keeps up to 30 reports, including source excerpts.
              Original files stay in memory for follow-ups until you start over
              or reload.
            </p>
            <button
              className="link my-4"
              disabled={!history.length}
              onClick={() => {
                if (
                  confirm(
                    'Clear analysis history? PDFs saved separately under Reports will remain.',
                  )
                ) {
                  store([])
                  show(undefined)
                  attach([])
                  ask('')
                }
              }}
            >
              <Trash2 />
              Clear saved history
            </button>
          </>
        ) : (
          <>
            <b>Start with your files</b>
            <p>
              Attach documents or spreadsheets, or choose an example to load
              fictional files and an editable question. Auto routes each file to
              the right tools.
            </p>
            <b>Use Nexora on a phone</b>
            <p>
              Open Nexora in Chrome or Safari and choose Add to Home Screen. On
              compatible Android installs, choose Share in Files and select
              Nexora. Review your files before running the analysis.
            </p>
            <b>Ask a specific question</b>
            <p>
              Try “Median score by department” or “How many tickets have status
              open?” Use the column names from your file. Press Ctrl + Enter to
              run.
            </p>
            <b>Inspect the report</b>
            <p>
              Open Sources to check quotes, Activity to see each step, and{' '}
              {guest ? 'Save here' : 'Save in Nexora'} to keep a PDF under
              Reports → Saved PDFs. Other save options depend on your browser.
              If your phone blocks the picker, choose Paste data. Scans require
              OCR. The first Excel sheet is used.
            </p>
          </>
        )}
        <div className="info">
          <ShieldCheck />
          <span>
            {guest
              ? 'Files are analyzed in your browser. Guest PDFs saved here are visible to other guests using this browser profile.'
              : api
                ? 'The server receives parsed tables and selected excerpts. External model drafts require opt-in.'
                : 'The browser analyzes your files locally. ' +
                  (hosting.storage
                    ? 'Save online stores a copy of the report with excerpts. Manage these copies under Reports. '
                    : '') +
                  (hosting.groq
                    ? 'Ask AI sends text questions to Groq. File sharing is optional for each run.'
                    : 'No cloud language model is connected.')}
          </span>
        </div>
      </dialog>
    </div>
  )
}
const root = createRoot(document.getElementById('root')!)
identify()
  .then(() => {
    if (hosted) {
      window.addEventListener('pageshow', (e) => {
        if (e.persisted) location.reload()
      })
      window.addEventListener('storage', (e) => {
        if (identity && e.key === 'nx.logout')
          root.render(
            <a className="primary" href="/" target="_top">
              Sign in again
            </a>,
          )
      })
      window.addEventListener('focus', () => {
        session()
          .then((a) => {
            if (a.id !== identity && identity) location.reload()
          })
          .catch(() => {})
      })
    }
    root.render(<App />)
  })
  .catch(() =>
    root.render(
      <main className="account-info p-6">
        <h1>Nexora AI</h1>
        <p>
          We couldn’t check your session.{' '}
          <a className="link" href="/">
            Try again
          </a>
        </p>
        {!independent && (
          <a
            className="primary"
            href="/signin-with-chatgpt?return_to=%2F"
            target="_top"
          >
            Sign in with ChatGPT
          </a>
        )}
      </main>,
    ),
  )
