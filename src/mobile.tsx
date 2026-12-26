import { useState } from 'react'
import { Copy, ExternalLink } from 'lucide-react'
export function BrowserLink({
  path = '/',
  label = 'app',
}: {
  path?: string
  label?: string
}) {
  const [state, set] = useState<'idle' | 'copied' | 'manual'>('idle')
  const url = new URL(path, location.origin)
  const ios = /iPhone|iPad/i.test(navigator.userAgent)
  // Only the current origin and a fixed app path or report UUID are permitted.
  return (
    <div className="browser-link">
      <a href={url.href} target="_blank" rel="noopener noreferrer">
        <ExternalLink />
        {label === 'private' ? 'Open private PDF' : 'Open in browser'}
      </a>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url.href)
            set('copied')
          } catch {
            set('manual')
          }
        }}
      >
        <Copy />
        {state === 'copied' ? 'Link copied' : 'Copy ' + label + ' link'}
      </button>
      {state === 'manual' && (
        <input
          aria-label={'Copy ' + label + ' link manually'}
          readOnly
          value={url.href}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      {state !== 'idle' && (
        <small role="status">
          {state === 'manual' ? 'Select and copy this link. ' : ''}Paste it in{' '}
          {ios ? 'Safari' : 'your browser'} and sign in if asked.
        </small>
      )}
    </div>
  )
}
