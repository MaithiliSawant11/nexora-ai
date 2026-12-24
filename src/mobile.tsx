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
  const android =
    /Android/i.test(navigator.userAgent) && url.protocol === 'https:'
  const ios = /iPhone|iPad/i.test(navigator.userAgent)
  // Only the current origin and a fixed app path or report UUID are permitted.
  const target = android
    ? 'intent://' +
      url.host +
      url.pathname +
      '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' +
      encodeURIComponent(url.href) +
      ';end'
    : url.href
  return (
    <div className="browser-link">
      <a
        href={target}
        target={android ? undefined : '_blank'}
        rel="noopener noreferrer"
      >
        <ExternalLink />
        {android ? 'Open in Chrome' : 'Open in browser'}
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
