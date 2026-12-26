export let scope = ''
export let identity = ''
export let email = ''
declare const SITE_PREVIEW: boolean
export const independent = import.meta.env?.MODE === 'cloud'
export const hosted =
  independent ||
  import.meta.env?.MODE === 'hosted' ||
  (import.meta.env?.DEV && typeof SITE_PREVIEW !== 'undefined' && SITE_PREVIEW)
export async function session() {
  const response = await fetch('/api/account', { cache: 'no-store' })
  if (!response.ok) throw Error()
  const account = await response.json()
  if (account?.id === null) return { id: '', legacyOwner: false, email: '' }
  if (!account.id || typeof account.id !== 'string') throw Error()
  return account as { id: string; email: string; legacyOwner: boolean }
}
export async function identify() {
  if (!hosted) return
  const account = await session()
  identity = account.id
  scope = !identity
    ? '.guest'
    : account.legacyOwner
      ? ''
      : '.user-' + account.id
  email = account.email
}
