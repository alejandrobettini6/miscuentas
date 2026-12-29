import {
  authorize,
  handleError,
  jsonResponse,
  optionsResponse,
  readJson,
  requiredEnv,
} from '../_shared/mercadopago.ts'

function randomState(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return optionsResponse(request)
  if (request.method !== 'POST') return jsonResponse(request, { error: 'Método no permitido' }, 405)

  try {
    const { user, admin } = await authorize(request)
    const body = await readJson(request)
    const returnUrl = typeof body.returnUrl === 'string' ? new URL(body.returnUrl) : null
    const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((value) => value.trim()).filter(Boolean)
    if (!returnUrl || !allowed.includes(returnUrl.origin) || returnUrl.username || returnUrl.password) {
      return jsonResponse(request, { error: 'URL de retorno no permitida' }, 400)
    }

    const clientId = requiredEnv('MP_CLIENT_ID')
    const redirectUri = requiredEnv('MP_OAUTH_REDIRECT_URI')
    const state = randomState()
    const codeVerifier = base64Url(crypto.getRandomValues(new Uint8Array(64)))
    const challengeDigest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier))
    const codeChallenge = base64Url(new Uint8Array(challengeDigest))
    const { error } = await admin.from('mercadopago_oauth_states').insert({
      state_hash: await sha256(state),
      user_id: user.id,
      return_url: returnUrl.toString(),
      code_verifier: codeVerifier,
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    })
    if (error) throw new Error('No se pudo iniciar la vinculación')

    const authorizationUrl = new URL('https://auth.mercadopago.com/authorization')
    authorizationUrl.searchParams.set('client_id', clientId)
    authorizationUrl.searchParams.set('response_type', 'code')
    authorizationUrl.searchParams.set('platform_id', 'mp')
    authorizationUrl.searchParams.set('redirect_uri', redirectUri)
    authorizationUrl.searchParams.set('state', state)
    authorizationUrl.searchParams.set('code_challenge', codeChallenge)
    authorizationUrl.searchParams.set('code_challenge_method', 'S256')
    return jsonResponse(request, { authorizationUrl: authorizationUrl.toString() })
  } catch (error) {
    return handleError(request, error)
  }
})

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
