// Opt-in during a backend deploy. Do not log provider responses or request headers.
import { generate } from '../worker/api'
import { models } from '../worker/provider'
import { pathToFileURL } from 'node:url'

export async function verifyCloud(
  env: NodeJS.ProcessEnv,
  send: typeof fetch = fetch,
) {
  const url = env.SUPABASE_URL,
    key = env.SUPABASE_PUBLISHABLE_KEY
  const groq = env.GROQ_API_KEY?.trim()
  if (!url || !key || !groq) throw Error('configuration')
  const settings = await send(new URL('/auth/v1/settings', url), {
    headers: { apikey: key },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  })
  if (!settings.ok) throw Error('auth')
  const auth = await settings.json()
  if (
    !auth.external?.email ||
    auth.disable_signup ||
    auth.mailer_autoconfirm !== false
  )
    throw Error('signup')
  const answer = await generate(
    {
      general: true,
      consent: true,
      question: 'What is 17 times 23? Respond with just the digits.',
      facts: [],
      excerpts: [],
    },
    { GROQ_API_KEY: groq, GROQ_MODEL: env.GROQ_MODEL?.trim() || models[0] },
    send,
  )
  if (!answer.ok || (await answer.json()).text?.trim() !== '391')
    throw Error('answer')
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href &&
  process.env.NEXORA_VERIFY_ON_BUILD === 'true'
) {
  try {
    await verifyCloud(process.env)
    console.log(
      'Nexora verification passed: Supabase email confirmation enabled, Groq arithmetic correct.',
    )
  } catch (error) {
    const stage =
      error instanceof Error &&
      ['configuration', 'auth', 'signup', 'answer'].includes(error.message)
        ? error.message
        : 'network'
    console.error('Nexora verification failed at ' + stage)
    process.exitCode = 1
  }
}
