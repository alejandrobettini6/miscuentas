import {
  authorize,
  encryptToken,
  handleError,
  jsonResponse,
  mercadoPagoRequest,
  optionsResponse,
  readJson,
} from '../_shared/mercadopago.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return optionsResponse(request)
  if (request.method !== 'POST') return jsonResponse(request, { error: 'Método no permitido' }, 405)

  try {
    const { user, admin } = await authorize(request)
    const body = await readJson(request)
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : ''
    if (accessToken.length < 20 || accessToken.length > 4096) {
      return jsonResponse(request, { error: 'La credencial no parece válida' }, 400)
    }

    const profile = await mercadoPagoRequest('/users/me', accessToken)
    const accountId = String(profile.id ?? '')
    if (!accountId || !/^\d+$/.test(accountId)) {
      return jsonResponse(request, { error: 'Mercado Pago devolvió una cuenta inválida' }, 502)
    }
    const nickname = [profile.first_name, profile.last_name]
      .filter((part) => typeof part === 'string' && part.trim())
      .join(' ')
      .slice(0, 100) || (typeof profile.nickname === 'string' ? profile.nickname.slice(0, 100) : null)
    const encrypted = await encryptToken(accessToken)
    const now = new Date().toISOString()

    const { error: connectionError } = await admin.rpc('save_mercadopago_connection', {
      p_user_id: user.id,
      p_account_id: accountId,
      p_nickname: nickname,
      p_token_ciphertext: encrypted.ciphertext,
      p_token_iv: encrypted.iv,
      p_connected_at: now,
    })
    if (connectionError) throw new Error('No se pudo completar la vinculación protegida')

    // Seed a bounded sandbox backfill so recent test QR payments are visible
    // immediately after linking, instead of requiring a new payment first.
    const lookback = new Date(Date.now() - 30 * 24 * 60 * 60_000).toISOString()
    const { error: cursorError } = await admin
      .from('mercadopago_connections')
      .update({ last_synced_at: lookback, updated_at: now })
      .eq('user_id', user.id)
    if (cursorError) throw new Error('No se pudo preparar la sincronización inicial')

    return jsonResponse(request, {
      connection: {
        accountId,
        nickname,
        connectedAt: now,
        lastSyncedAt: lookback,
      },
    })
  } catch (error) {
    return handleError(request, error)
  }
})
