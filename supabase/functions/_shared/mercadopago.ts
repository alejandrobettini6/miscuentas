import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2.50.0'

const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

export function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') ?? ''
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
  if (allowedOrigins.includes(origin)) headers['Access-Control-Allow-Origin'] = origin
  return headers
}

export function optionsResponse(request: Request): Response {
  const origin = request.headers.get('Origin') ?? ''
  if (origin && !allowedOrigins.includes(origin)) {
    return new Response('Origin no permitido', { status: 403 })
  }
  return new Response('ok', { headers: corsHeaders(request) })
}

export function assertAllowedOrigin(request: Request): void {
  const origin = request.headers.get('Origin') ?? ''
  if (origin && !allowedOrigins.includes(origin)) throw new HttpError(403, 'Origin no permitido')
}

export function jsonResponse(request: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(request), 'Content-Type': 'application/json' },
  })
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export interface AuthorizedContext {
  user: User
  admin: SupabaseClient
}

export async function authorize(request: Request): Promise<AuthorizedContext> {
  assertAllowedOrigin(request)
  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) throw new HttpError(401, 'No autenticado')

  const url = requiredEnv('SUPABASE_URL')
  const anonKey = requiredEnv('SUPABASE_ANON_KEY')
  const serviceKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY')
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await userClient.auth.getUser()
  if (error || !data.user) throw new HttpError(401, 'Sesión inválida')

  return {
    user: data.user,
    admin: createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  }
}

export function requiredEnv(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new HttpError(503, `Falta configurar ${name}`)
  return value
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const declaredLength = Number(request.headers.get('Content-Length') ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > 16_384) {
    throw new HttpError(413, 'Solicitud demasiado grande')
  }
  const raw = await request.text()
  if (raw.length > 16_384) throw new HttpError(413, 'Solicitud demasiado grande')
  try {
    const value = JSON.parse(raw) as unknown
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>
    }
  } catch {
    throw new HttpError(400, 'Solicitud inválida')
  }
  throw new HttpError(400, 'Solicitud inválida')
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

function bytesToBase64(value: Uint8Array): string {
  let binary = ''
  for (const byte of value) binary += String.fromCharCode(byte)
  return btoa(binary)
}

async function encryptionKey(): Promise<CryptoKey> {
  const bytes = base64ToBytes(requiredEnv('MP_TOKEN_ENCRYPTION_KEY'))
  if (bytes.length !== 32) throw new HttpError(503, 'Llave de cifrado inválida')
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function encryptToken(token: string): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await encryptionKey(),
    new TextEncoder().encode(token),
  )
  return { ciphertext: bytesToBase64(new Uint8Array(encrypted)), iv: bytesToBase64(iv) }
}

export async function decryptToken(ciphertext: string, iv: string): Promise<string> {
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(iv) },
    await encryptionKey(),
    base64ToBytes(ciphertext),
  )
  return new TextDecoder().decode(decrypted)
}

export async function getStoredToken(
  admin: SupabaseClient,
  userId: string,
): Promise<string> {
  const { data, error } = await admin
    .from('mercadopago_credentials')
    .select('token_ciphertext,token_iv,refresh_token_ciphertext,refresh_token_iv,expires_at')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new HttpError(500, 'No se pudo leer la vinculación')
  if (!data) throw new HttpError(409, 'Mercado Pago no está vinculado')
  if (!data.expires_at || new Date(data.expires_at).getTime() > Date.now() + 120_000) {
    return decryptToken(data.token_ciphertext, data.token_iv)
  }
  if (!data.refresh_token_ciphertext || !data.refresh_token_iv) {
    throw new HttpError(409, 'La vinculación venció. Volvé a conectar Mercado Pago.')
  }

  try {
    const refreshToken = await decryptToken(data.refresh_token_ciphertext, data.refresh_token_iv)
    const tokenRequest: Record<string, string> = {
      client_id: requiredEnv('MP_CLIENT_ID'),
      client_secret: requiredEnv('MP_CLIENT_SECRET'),
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }
    if (Deno.env.get('MP_OAUTH_TEST_TOKEN') === 'true') tokenRequest.test_token = 'true'
    const response = await fetch('https://api.mercadopago.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(tokenRequest),
    })
    if (!response.ok) throw new Error('refresh')
    const payload = await response.json() as Record<string, unknown>
    const access = typeof payload.access_token === 'string' ? payload.access_token : ''
    const rotatedRefresh = typeof payload.refresh_token === 'string' ? payload.refresh_token : ''
    if (access.length < 20 || rotatedRefresh.length < 10) throw new Error('refresh')
    const encryptedAccess = await encryptToken(access)
    const encryptedRefresh = await encryptToken(rotatedRefresh)
    const expiresAt = new Date(Date.now() + Math.max(60, Number(payload.expires_in) || 0) * 1000).toISOString()
    const { error: updateError } = await admin.rpc('update_mercadopago_oauth_tokens', {
      p_user_id: userId,
      p_token_ciphertext: encryptedAccess.ciphertext,
      p_token_iv: encryptedAccess.iv,
      p_refresh_ciphertext: encryptedRefresh.ciphertext,
      p_refresh_iv: encryptedRefresh.iv,
      p_expires_at: expiresAt,
    })
    if (updateError) throw new Error('refresh')
    return access
  } catch {
    throw new HttpError(409, 'No se pudo renovar la vinculación. Volvé a conectar Mercado Pago.')
  }
}

export async function mercadoPagoRequest(path: string, token: string): Promise<Record<string, unknown>> {
  const response = await fetch(`https://api.mercadopago.com${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new HttpError(409, 'La credencial de Mercado Pago venció o fue revocada. Volvé a vincular la cuenta.')
    }
    throw new HttpError(502, 'Mercado Pago no pudo completar la consulta')
  }
  return payload as Record<string, unknown>
}

export function handleError(request: Request, error: unknown): Response {
  if (error instanceof HttpError) return jsonResponse(request, { error: error.message }, error.status)
  return jsonResponse(request, { error: 'No se pudo completar la operación' }, 500)
}
