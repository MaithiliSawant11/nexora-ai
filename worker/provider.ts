import type { Environment } from './api'
export const models = [
  'openai/gpt-oss-20b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
] as const
export const endpoint = 'https://api.groq.com/openai/v1/chat/completions'
const enc = new TextEncoder()
function decode(s: string) {
  return Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
}
function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
}
export function canConfigure(env: Environment, request: Request) {
  return (
    !!env.DB &&
    !env.GROQ_API_KEY &&
    !!env.NEXORA_OWNER_EMAIL &&
    /^[0-9a-f]{64}$/.test(env.NEXORA_WRAPPING_KEY || '') &&
    request.headers
      .get('oai-authenticated-user-email')
      ?.trim()
      .toLowerCase() === env.NEXORA_OWNER_EMAIL.toLowerCase()
  )
}
function wrappingKey(env: Environment) {
  const raw = env.NEXORA_WRAPPING_KEY
  if (!raw || !/^[0-9a-f]{64}$/.test(raw))
    throw Error('Configuration unavailable')
  return crypto.subtle.importKey(
    'raw',
    Uint8Array.from(raw.match(/../g)!, (x) => parseInt(x, 16)),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  )
}
const context = (model: string) => enc.encode('nexora/groq/v1/' + model)
export async function configure(
  env: Environment,
  key: string,
  model: string,
  send: typeof fetch,
) {
  // Verify a harmless request before replacing the previous connection.
  const result = await send(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + key,
    },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'Reply only with OK.' }],
      max_completion_tokens: 128,
      ...options(model),
    }),
  })
  if (!result.ok) return false
  const data = (await result.json()) as {
    choices?: { message?: { content?: string } }[]
  }
  if (!data.choices?.[0]?.message?.content?.trim()) return false
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: context(model) },
    await wrappingKey(env),
    enc.encode(key),
  )
  const sealed = encode(iv) + '.' + encode(new Uint8Array(cipher))
  await env
    .DB!.prepare(
      'INSERT INTO workspace_ai(id,sealed,model) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET sealed=excluded.sealed,model=excluded.model',
    )
    .bind(sealed, model)
    .run()
  return true
}
export function options(model: string) {
  return model.startsWith('openai/gpt-oss-')
    ? { reasoning_effort: 'low', reasoning_format: 'hidden' }
    : {}
}
export async function connection(env: Environment) {
  if (env.GROQ_API_KEY?.trim() && env.GROQ_MODEL?.trim())
    return { GROQ_API_KEY: env.GROQ_API_KEY, GROQ_MODEL: env.GROQ_MODEL }
  if (!env.NEXORA_WRAPPING_KEY || !env.DB) return
  const row = await env.DB.prepare(
    'SELECT sealed,model FROM workspace_ai WHERE id=1',
  ).first()
  if (!row) return
  const model = String(row.model)
  const [iv, cipher] = String(row.sealed).split('.')
  const key = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(iv), additionalData: context(model) },
    await wrappingKey(env),
    decode(cipher),
  )
  return { GROQ_MODEL: model, GROQ_API_KEY: new TextDecoder().decode(key) }
}
export async function allowed(
  db: NonNullable<Environment['DB']>,
  bucket: string,
  limit: number,
) {
  const entry = await db
    .prepare(
      'INSERT INTO draft_usage(owner,window_start,calls) VALUES(?,?,1) ON CONFLICT(owner) DO UPDATE SET window_start=excluded.window_start, calls=CASE WHEN window_start=excluded.window_start THEN calls+1 ELSE 1 END RETURNING calls',
    )
    .bind(bucket, Math.floor(Date.now() / 60000))
    .first()
  return !!entry && Number(entry.calls) <= limit
}
