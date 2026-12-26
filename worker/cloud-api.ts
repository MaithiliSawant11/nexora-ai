import {
  createServerClient,
  parseCookieHeader,
  serializeCookieHeader,
} from '@supabase/ssr'
import { z } from 'zod'
import { report, draft, body, asPDF, generate, json, reject, uuid } from './api'
import { models } from './provider'

export type Config = {
  url: string
  publishable: string
  origin: string
  google?: boolean
  pdfFont?: string
  GROQ_API_KEY?: string
  GROQ_MODEL?: string
}

const credentials = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
})
// One free Node instance. Bound the map by the global limit and clear each minute.
export function minuteLimit(perUser: number, total: number) {
  let minute = -1,
    used = 0
  const counts = new Map<string, number>()
  return (user: string, now = Date.now()) => {
    const current = Math.floor(now / 60000)
    if (current !== minute) {
      minute = current
      used = 0
      counts.clear()
    }
    const n = counts.get(user) ?? 0
    if (n >= perUser || used >= total) return false
    counts.set(user, n + 1)
    used++
    return true
  }
}
const canDraft = minuteLimit(5, 20),
  canAuth = minuteLimit(5, 40)
const slow = () => reject('Please wait a minute before trying again.', 429)
const unavailable = () =>
  reject('Workspace unavailable. Please try again.', 503)

export async function cloudRequest(
  req: Request,
  config: Config,
  send: typeof fetch = fetch,
) {
  const url = new URL(req.url),
    path = url.pathname,
    method = req.method
  if (path === '/api/health' && method === 'GET') return json({ ok: true })
  const origin = req.headers.get('origin')
  if (
    method !== 'GET' &&
    (origin !== config.origin ||
      (path !== '/api/export' && req.headers.get('x-nexora') !== '1'))
  )
    return reject('Use the sign-in page on this site.', 403)
  const cookies: string[] = []
  const secure = config.origin.startsWith('https:')
  const opts = { path: '/', sameSite: 'lax' as const, secure, httpOnly: true }
  const client = createServerClient(config.url, config.publishable, {
    global: { fetch: send },
    cookieOptions: { ...opts, name: 'nx-auth' },
    cookies: {
      getAll: () => parseCookieHeader(req.headers.get('cookie') || ''),
      setAll(values) {
        for (const { name, value, options } of values)
          cookies.push(
            serializeCookieHeader(name, value, { ...options, ...opts }),
          )
      },
    },
  })
  const callback = config.origin + '/api/auth/callback'
  const redirect = (location: string) =>
    new Response(null, { status: 303, headers: { location } })
  async function route() {
    if (path === '/api/auth/callback' && method === 'GET') {
      const code = url.searchParams.get('code')
      if (!code || (await client.auth.exchangeCodeForSession(code)).error)
        return redirect('/?auth=failed')
      return redirect('/')
    }
    if (path === '/api/auth/options' && method === 'GET')
      return json({ google: !!config.google })
    if (path === '/api/auth/logout' && method === 'POST') {
      const { error } = await client.auth.signOut({ scope: 'local' })
      return error && error.name !== 'AuthSessionMissingError'
        ? unavailable()
        : json({ ok: true })
    }
    if (path === '/api/auth/google' && config.google && method === 'POST') {
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: callback, skipBrowserRedirect: true },
      })
      return error ? unavailable() : json({ url: data.url })
    }
    if (
      (path === '/api/auth/signup' || path === '/api/auth/login') &&
      method === 'POST'
    ) {
      const input = credentials.safeParse(await body(req, 2048))
      if (!input.success)
        return reject('Enter your email and an 8–128 character password.', 422)
      if (!canAuth(input.data.email.toLowerCase())) return slow()
      const signup = path.endsWith('signup')
      const { data, error } = signup
        ? await client.auth.signUp({
            ...input.data,
            options: { emailRedirectTo: callback },
          })
        : await client.auth.signInWithPassword(input.data)
      if (error) {
        if (error.status === 429) return slow()
        if (error.code === 'email_not_confirmed')
          return reject('Confirm your email before signing in.', 403)
        return signup
          ? reject(
              'Could not register. Email delivery may be limited. Try again later or continue as a guest.',
              422,
            )
          : reject('Check your email and password and try again.', 401)
      }
      return json({ confirm: !data.session })
    }
    // Never use identity headers from the public internet. RLS also checks the user JWT.
    const {
      data: { user },
      error,
    } = await client.auth.getUser()
    if (
      error &&
      (!error.status || error.status >= 500) &&
      error.name !== 'AuthSessionMissingError'
    )
      return unavailable()
    if (path === '/api/account' && method === 'GET')
      return json(
        user
          ? { id: user.id, email: user.email, legacyOwner: false }
          : { id: null },
      )
    if (!user || error) return reject('Sign in to access your workspace.', 401)
    const owner = user.id
    if (path === '/api/status' && method === 'GET')
      return json({ storage: true, groq: !!config.GROQ_API_KEY })
    if (path === '/api/draft' && method === 'POST') {
      const input = draft.safeParse(await body(req, 32000))
      if (!input.success)
        return reject('Consent and a question are required.', 422)
      const d = input.data
      if (!!d.general === !!(d.excerpts.length || d.facts.length))
        return reject('Supply evidence or choose a general question.', 422)
      if (!config.GROQ_API_KEY) return reject('Groq is not configured.', 503)
      if (!canDraft(owner)) return slow()
      return generate(
        d,
        {
          GROQ_API_KEY: config.GROQ_API_KEY,
          GROQ_MODEL: config.GROQ_MODEL || models[0],
        },
        send,
      )
    }
    if (path === '/api/export' && method === 'POST') {
      const result = report.safeParse(await body(req, 1200000, true))
      if (
        !result.success ||
        Buffer.byteLength(JSON.stringify(result.data)) > 384000
      )
        return reject('Invalid or oversized report.', 422)
      return asPDF(result.data, config)
    }
    const table = client.from('nexora_reports')
    if (path === '/api/reports' && method === 'GET') {
      const { data, error } = await table
        .select('id,title,saved_at')
        .eq('owner', owner)
        .order('saved_at', { ascending: false })
        .limit(100)
      return error ? unavailable() : json(data)
    }
    const match = path.match(/^\/api\/reports\/([^/]+)(\/pdf)?$/)
    if (!match || !uuid.safeParse(match[1]).success)
      return reject('Unknown report.', 404)
    const [, id, pdf] = match
    const missing = () => reject('Report unavailable.', 404)
    if (method === 'GET') {
      const { data, error } = await table
        .select('payload')
        .eq('owner', owner)
        .eq('id', id)
        .maybeSingle()
      if (error) return unavailable()
      if (!data) return missing()
      const saved = report.parse(data.payload)
      return pdf ? asPDF(saved, config) : json(saved)
    }
    if (method === 'PUT' && !pdf) {
      const input = report.safeParse(await body(req, 384000))
      if (!input.success || input.data.id !== id)
        return reject('Invalid report.', 422)
      const { error } = await table.upsert(
        {
          owner,
          id,
          payload: input.data,
          title: input.data.query,
          saved_at: Date.now(),
        },
        { onConflict: 'owner,id' },
      )
      if (error?.code === 'P0001')
        return reject('100 reports saved. Remove a report to make room.', 409)
      return error ? unavailable() : json({ saved: true })
    }
    if (method === 'DELETE' && !pdf) {
      const { data, error } = await table
        .delete()
        .eq('owner', owner)
        .eq('id', id)
        .select('id')
      return error
        ? unavailable()
        : data?.length
          ? json({ deleted: true })
          : missing()
    }
    return reject('Method not allowed.', 405)
  }
  let response: Response
  try {
    response = await route()
  } catch (e) {
    if (
      e instanceof SyntaxError ||
      (e instanceof Error && e.message === 'body')
    )
      response = reject('Invalid request.', 400)
    else if (e instanceof Error && e.message === 'large')
      response = reject('Request too large.', 413)
    else response = unavailable()
  }
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  for (const cookie of cookies) response.headers.append('Set-Cookie', cookie)
  return response
}
