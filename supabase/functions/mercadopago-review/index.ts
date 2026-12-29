import { authorize, handleError, jsonResponse, optionsResponse, readJson } from '../_shared/mercadopago.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return optionsResponse(request)
  if (request.method !== 'POST') return jsonResponse(request, { error: 'Método no permitido' }, 405)

  try {
    const { user, admin } = await authorize(request)
    const body = await readJson(request)
    const paymentId = typeof body.paymentId === 'string' ? body.paymentId : ''
    const status = body.status
    const expenseId = typeof body.expenseId === 'string' ? body.expenseId : null
    const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    if (
      !validUuid.test(paymentId) ||
      (status !== 'accepted' && status !== 'rejected')
    ) {
      return jsonResponse(request, { error: 'Revisión inválida' }, 400)
    }
    if (status === 'accepted' && !expenseId) {
      return jsonResponse(request, { error: 'Falta el gasto asociado' }, 400)
    }
    if (expenseId && !validUuid.test(expenseId)) {
      return jsonResponse(request, { error: 'Gasto asociado inválido' }, 400)
    }
    if (status === 'accepted') {
      const { data: expense, error: expenseError } = await admin
        .from('expenses')
        .select('id')
        .eq('id', expenseId)
        .eq('user_id', user.id)
        .maybeSingle()
      if (expenseError) throw new Error('No se pudo validar el gasto asociado')
      if (!expense) return jsonResponse(request, { error: 'El gasto asociado no pertenece a tu cuenta' }, 403)
    }

    const { data: payment, error: lookupError } = await admin
      .from('mercadopago_pending_payments')
      .select('status,expense_id')
      .eq('id', paymentId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (lookupError) throw new Error('No se pudo leer el pago pendiente')
    if (!payment) return jsonResponse(request, { error: 'Pago no encontrado' }, 404)
    if (payment.status !== 'pending') {
      const sameDecision = payment.status === status && (status !== 'accepted' || payment.expense_id === expenseId)
      if (sameDecision) return jsonResponse(request, { ok: true, repeated: true })
      return jsonResponse(request, { error: 'El pago ya fue revisado' }, 409)
    }

    const { data: updated, error } = await admin
      .from('mercadopago_pending_payments')
      .update({ status, expense_id: status === 'accepted' ? expenseId : null, updated_at: new Date().toISOString() })
      .eq('id', paymentId)
      .eq('user_id', user.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle()
    if (error) throw new Error('No se pudo guardar la revisión')
    if (!updated) return jsonResponse(request, { error: 'El pago ya fue revisado' }, 409)
    return jsonResponse(request, { ok: true })
  } catch (error) {
    return handleError(request, error)
  }
})
