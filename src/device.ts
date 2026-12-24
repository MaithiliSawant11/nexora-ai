import { validate } from './read'
const suffixes: Record<string, string> = {
  'application/pdf': '.pdf',
  'text/csv': '.csv',
  'text/plain': '.txt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
}
// Some phone file providers supply a MIME type but omit the extension.
export function deviceFiles(input: File[]) {
  const files = input.map((f, i) => {
    const ext = suffixes[f.type.toLowerCase()]
    if (!ext || /\.[^./]+$/.test(f.name)) return f
    return new File([f], (f.name || 'Document ' + (i + 1)) + ext, {
      type: f.type,
      lastModified: f.lastModified,
    })
  })
  validate(files)
  return files
}

export function phoneLayout() {
  return (
    window.matchMedia('(max-width: 820px), (pointer: coarse)').matches ||
    /Android|iPhone|iPad/i.test(navigator.userAgent)
  )
}

export function startShareTarget() {
  if (window.top !== window || !('serviceWorker' in navigator)) return undefined
  return navigator.serviceWorker
    .register('/share-worker.js', { scope: '/' })
    .catch(() => undefined)
}
export async function claimShare(
  key: string,
  registration: ReturnType<typeof startShareTarget>,
) {
  if (key === 'size') throw Error('Share up to 5 files totaling 10 MB or less.')
  if (key === 'empty')
    throw Error(
      'No readable file was received. Choose Attach files to try again.',
    )
  if (key === 'busy')
    throw Error(
      'Other files are waiting. Finish opening them before sharing again.',
    )
  const expired = 'The file transfer expired. Share again or tap Attach files.'
  if (!/^[a-f0-9-]{36}$/i.test(key) || !registration) throw Error(expired)
  const transfer = async () => {
    const reg = await registration
    if (!reg) throw Error(expired)
    const receiver = reg.active || (await navigator.serviceWorker.ready).active
    if (!receiver) throw Error(expired)
    return await new Promise<File[]>((resolve, reject) => {
      const channel = new MessageChannel()
      const timer = setTimeout(() => {
        channel.port1.close()
        reject(Error(expired))
      }, 6000)
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timer)
        channel.port1.close()
        if (
          !Array.isArray(data) ||
          !data.length ||
          data.some((x) => !(x instanceof File))
        )
          reject(Error(expired))
        else resolve(data)
      }
      receiver.postMessage({ type: 'claim-files', key }, [channel.port2])
    })
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      transfer(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error(expired)), 9000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

type Writable = {
  write: (file: File) => Promise<void>
  close: () => Promise<void>
  abort: () => Promise<void>
}
export type FilePicker = (options: {
  suggestedName: string
  types: { description: string; accept: Record<string, string[]> }[]
}) => Promise<{ createWritable(): Promise<Writable> }>
export function localSavePicker() {
  const w = window as Window & { showSaveFilePicker?: FilePicker }
  return window.top === window && typeof w.showSaveFilePicker === 'function'
    ? w.showSaveFilePicker.bind(w)
    : undefined
}
export async function saveLocal(file: File, pick: FilePicker) {
  const handle = await pick({
    suggestedName: file.name,
    types: [
      { description: 'PDF report', accept: { 'application/pdf': ['.pdf'] } },
    ],
  })
  const stream = await handle.createWritable()
  try {
    await stream.write(file)
    await stream.close()
  } catch (err) {
    await stream.abort().catch(() => {})
    throw err
  }
}
