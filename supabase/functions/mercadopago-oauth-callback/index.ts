import {
  encryptToken,
  mercadoPagoRequest,
  requiredEnv,
} from '../_shared/mercadopago.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.50.0'

function redirect(url: string, status: 'connected' | 'error'): Response {
  const target = new URL(url)
  target.searchParams.set('mercadopago_oauth', status)
  return Response.redirect(target.toString(), 302)
}

async function hashState(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (request) => {
  const callbackUrl = Deno.env.get('MP_OAUTH_REDIRECT_URI') ?? ''
  let returnUrl = Deno.env.get('MP_OAUTH_FALLBACK_URL') ?? 'https://alejandrobettini6.github.io/miscuentas/'
  try {
    if (request.method !== 'GET' || !callbackUrl) throw new Error('callback')
    const params = new URL(request.url).searchParams
    const state = params.get('state') ?? ''
    const code = params.get('code') ?? ''
    if (!/^[a-f0-9]{64}$/.test(state)) throw new Error('authorization')

    const admin = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const stateHash = await hashState(state)
    const { data: stateRow, error: stateError } = await admin
      .from('mercadopago_oauth_states')
      .delete()
      .eq('state_hash', stateHash)
      .gt('expires_at', new Date().toISOString())
      .select('user_id,return_url,code_verifier')
      .maybeSingle()
    if (stateError || !stateRow) throw new Error('state')
    returnUrl = stateRow.return_url
    if (params.has('error') || code.length < 5 || code.length > 4096) throw new Error('authorization')

    const tokenRequest: Record<string, string> = {
      client_id: requiredEnv('MP_CLIENT_ID'),
      client_secret: requiredEnv('MP_CLIENT_SECRET'),
      grant_type: 'authorization_code',
      code,
      redirect_uri: callbackUrl,
      code_verifier: stateRow.code_verifier,
    }
    if (Deno.env.get('MP_OAUTH_TEST_TOKEN') === 'true') tokenRequest.test_token = 'true'
    const tokenResponse = await fetch('https://api.mercadopago.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(tokenRequest),
    })
    if (!tokenResponse.ok) throw new Error('exchange')
    const token = await tokenResponse.json() as Record<string, unknown>
    const accessToken = typeof token.access_token === 'string' ? token.access_token : ''
    const refreshToken = typeof token.refresh_token === 'string' ? token.refresh_token : ''
    if (accessToken.length < 20 || refreshToken.length < 10) throw new Error('token')

    const profile = await mercadoPagoRequest('/users/me', accessToken)
    const accountId = String(profile.id ?? '')
    if (!/^\d+$/.test(accountId)) throw new Error('profile')
    const nickname = [profile.first_name, profile.last_name]
      .filter((part) => typeof part === 'string' && part.trim()).join(' ').slice(0, 100)
      || (typeof profile.nickname === 'string' ? profile.nickname.slice(0, 100) : null)
    const encryptedAccess = await encryptToken(accessToken)
    const encryptedRefresh = await encryptToken(refreshToken)
    const now = new Date().toISOString()
    const expiresAt = new Date(Date.now() + Math.max(60, Number(token.expires_in) || 0) * 1000).toISOString()
    const { error } = await admin.rpc('save_mercadopago_oauth_connection', {
      p_user_id: stateRow.user_id,
      p_account_id: accountId,
      p_nickname: nickname,
      p_token_ciphertext: encryptedAccess.ciphertext,
      p_token_iv: encryptedAccess.iv,
      p_refresh_ciphertext: encryptedRefresh.ciphertext,
      p_refresh_iv: encryptedRefresh.iv,
      p_expires_at: expiresAt,
      p_connected_at: now,
    })
    if (error) throw new Error('save')
    return redirect(returnUrl, 'connected')
  } catch {
    // State is consumed before token exchange; error URLs contain no provider data.
    return redirect(returnUrl, 'error')
  }
})
