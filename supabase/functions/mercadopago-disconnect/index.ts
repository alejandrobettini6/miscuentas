import { authorize, handleError, jsonResponse, optionsResponse } from '../_shared/mercadopago.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return optionsResponse(request)
  if (request.method !== 'POST') return jsonResponse(request, { error: 'Método no permitido' }, 405)

  try {
    const { user, admin } = await authorize(request)
    const { error } = await admin.rpc('disconnect_mercadopago', { p_user_id: user.id })
    if (error) throw new Error('No se pudo desconectar Mercado Pago')
    return jsonResponse(request, { ok: true })
  } catch (error) {
    return handleError(request, error)
  }
})
