import {
  authorize,
  getStoredToken,
  handleError,
  jsonResponse,
  mercadoPagoRequest,
  optionsResponse,
} from '../_shared/mercadopago.ts'
import { saveTestPaymentPayload } from '../_shared/mpTestPayloads.ts'
import {
  installmentAmountForPayment,
  installmentCount,
  isCardPaymentType,
  isPosPayment,
  isQrPayment,
} from '../../../src/services/mercadopago/cardPayment.ts'
import {
  isTestMercadoPagoPayment,
  type MercadoPagoAccountProfile,
} from '../../../src/services/mercadopago/testPayload.ts'

interface MpPayment {
  id?: string | number
  status?: string
  operation_type?: string
  payment_type_id?: string
  payment_method_id?: string
  installments?: number
  live_mode?: boolean
  payer?: { id?: string | number; email?: string; nickname?: string }
  collector?: { id?: string | number; email?: string; nickname?: string }
  currency_id?: string
  transaction_amount?: number
  description?: string
  statement_descriptor?: string
  date_approved?: string
  date_created?: string
  transaction_details?: {
    installment_amount?: number
    total_paid_amount?: number
  }
  point_of_interaction?: {
    type?: string
    sub_type?: string
    transaction_data?: {
      qr_code?: string
      qr_code_base64?: string
    }
  }
}

function eligibleMethod(payment: MpPayment, testBuyerMode: boolean): 'QR' | 'TARJETA' | null {
  const operation = (payment.operation_type ?? '').toLowerCase()
  if (
    operation.includes('account_fund') ||
    operation.includes('cellphone') ||
    operation.includes('money_exchange') ||
    operation.includes('investment')
  ) {
    return null
  }

  const paymentType = (payment.payment_type_id ?? '').toLowerCase()
  // Cobros con el QR de una cuenta personal llegan como money_transfer y se pagan con saldo.
  // Esa señal se usa solo en el modo de prueba, donde la búsqueda ya está limitada al comprador configurado.
  const isPersonalQrCollection =
    testBuyerMode &&
    operation.includes('transfer') &&
    (paymentType === 'account_money' || paymentType === 'bank_transfer' || paymentType === 'digital_currency')

  if (isQrPayment(payment) || isPersonalQrCollection) return 'QR'
  if (operation.includes('transfer')) return null
  if (isPosPayment(payment) || isCardPaymentType(paymentType)) return 'TARJETA'
  return null
}

async function paymentWithCardDetails(payment: MpPayment, token: string): Promise<MpPayment> {
  const needsDetails =
    (payment.payment_type_id ?? '').toLowerCase() === 'credit_card' &&
    (payment.installments == null || payment.transaction_details?.installment_amount == null)
  if (!needsDetails || payment.id == null) return payment
  try {
    const full = await mercadoPagoRequest(`/v1/payments/${payment.id}`, token) as MpPayment
    return { ...payment, ...full }
  } catch {
    return payment
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return optionsResponse(request)
  if (request.method !== 'POST') return jsonResponse(request, { error: 'Método no permitido' }, 405)

  try {
    const { user, admin } = await authorize(request)
    const token = await getStoredToken(admin, user.id)
    const { data: connection, error: connectionError } = await admin
      .from('mercadopago_connections')
      .select('account_id,last_synced_at')
      .eq('user_id', user.id)
      .single()
    if (connectionError || !connection) throw new Error('No se encontró la vinculación')

    // In sandbox, the app token belongs to the seller that owns the test QR.
    // Filter those received payments by the known buyer test account ID.
    // Without this setting, OAuth-connected buyer accounts use their own ID.
    const configuredBuyerId = Deno.env.get('MP_TEST_BUYER_ID')?.trim() ?? ''
    const testBuyerMode = configuredBuyerId.length > 0
    const oauthTestToken = Deno.env.get('MP_OAUTH_TEST_TOKEN') === 'true'
    let account: MercadoPagoAccountProfile | null = null
    try {
      account = await mercadoPagoRequest('/users/me', token) as MercadoPagoAccountProfile
    } catch {
      account = null
    }
    const payloadContext = {
      account,
      accessToken: token,
      testBuyerMode,
      oauthTestToken,
    }
    const payerAccountId = (configuredBuyerId || connection.account_id).trim()
    if (!/^\d{1,30}$/.test(payerAccountId)) {
      throw new Error('El ID de cuenta compradora configurado no es válido')
    }

    const now = new Date()
    const prior = connection.last_synced_at ? new Date(connection.last_synced_at) : now
    // Small overlap catches transactions committed around the last cursor; DB uniqueness deduplicates them.
    const beginDate = new Date(prior.getTime() - 10 * 60_000).toISOString()
    let offset = 0
    let total = 0
    let inspected = 0
    let approved = 0
    let payerMatches = 0
    let supportedMethod = 0
    let supportedCurrency = 0
    const limit = 50

    while (true) {
      const params = new URLSearchParams({
        sort: 'date_last_updated',
        criteria: 'desc',
        range: 'date_last_updated',
        begin_date: beginDate,
        end_date: now.toISOString(),
        status: 'approved',
        // The sandbox seller token can only see payments received by its own QR;
        // match the test buyer within that seller-visible payment set.
        'payer.id': payerAccountId,
        limit: String(limit),
        offset: String(offset),
      })
      const result = await mercadoPagoRequest(`/v1/payments/search?${params.toString()}`, token)
      const payments = Array.isArray(result.results) ? result.results as MpPayment[] : []
      if (!Array.isArray(result.results)) throw new Error('Respuesta de Mercado Pago inválida')
      inspected += payments.length

      for (const rawPayment of payments) {
        const payment = await paymentWithCardDetails(rawPayment, token)
        if (payment.status !== 'approved') continue
        approved += 1
        if (String(payment.payer?.id ?? '') !== payerAccountId) continue
        payerMatches += 1
        const method = eligibleMethod(payment, testBuyerMode)
        if (!method) continue
        supportedMethod += 1
        const id = payment.id == null ? '' : String(payment.id)
        const totalAmount = Number(payment.transaction_amount)
        const installments = installmentCount(payment)
        const amount = installments > 1 ? installmentAmountForPayment(payment) : totalAmount
        const currency = payment.currency_id
        if (!/^\d{1,50}$/.test(id) || !Number.isFinite(amount) || amount <= 0 || amount >= 1_000_000_000_000) continue
        if (currency !== 'ARS' && currency !== 'USD') continue
        supportedCurrency += 1

        const paidAt = payment.date_approved ?? payment.date_created
        if (!paidAt || Number.isNaN(Date.parse(paidAt))) continue
        const description = (payment.description ?? payment.statement_descriptor ?? 'Gasto con Mercado Pago')
          .trim()
          .slice(0, 40) || 'Gasto con Mercado Pago'
        const pendingRow = {
          user_id: user.id,
          provider_payment_id: id,
          payment_method: method,
          payment_type: (payment.payment_type_id ?? '').toLowerCase() || null,
          installments,
          installment_amount: installments > 1 ? amount : null,
          total_amount: totalAmount,
          amount,
          currency,
          description,
          paid_at: paidAt,
        }
        let { data: inserted, error } = await admin.from('mercadopago_pending_payments').upsert(
          pendingRow,
          { onConflict: 'user_id,provider_payment_id', ignoreDuplicates: true },
        ).select('id')
        if (error) {
          const legacy = await admin.from('mercadopago_pending_payments').upsert({
            user_id: user.id,
            provider_payment_id: id,
            payment_method: method,
            amount,
            currency,
            description,
            paid_at: paidAt,
          }, { onConflict: 'user_id,provider_payment_id', ignoreDuplicates: true }).select('id')
          inserted = legacy.data
          error = legacy.error
        }
        if (error) throw new Error('No se pudieron guardar pagos pendientes')
        if (inserted && inserted.length > 0) total += 1
        let stored = payment as unknown as Record<string, unknown>
        if (isTestMercadoPagoPayment(stored, payloadContext)) {
          try {
            const full = await mercadoPagoRequest(`/v1/payments/${id}`, token)
            stored = { ...stored, ...full }
          } catch {
            // El JSON de la búsqueda alcanza si el detalle no responde.
          }
        }
        await saveTestPaymentPayload(admin, {
          userId: user.id,
          source: 'mercadopago-sync',
          payment: stored,
          context: payloadContext,
        })
      }

      if (payments.length < limit) break
      offset += limit
      if (offset > 10_000) throw new Error('La sincronización excedió el límite de paginación')
    }

    const { error: cursorError } = await admin
      .from('mercadopago_connections')
      .update({ last_synced_at: now.toISOString(), updated_at: now.toISOString() })
      .eq('user_id', user.id)
    if (cursorError) throw new Error('No se pudo actualizar la sincronización')
    // Aggregate-only diagnostics: never log payment IDs, descriptions, amounts, or credentials.
    console.info('mercadopago-sync summary', JSON.stringify({
      inspected,
      approved,
      payerMatches,
      supportedMethod,
      supportedCurrency,
      imported: total,
    }))
    return jsonResponse(request, {
      imported: total,
      inspected,
      approved,
      payerMatches,
      supportedMethod,
      supportedCurrency,
      syncedAt: now.toISOString(),
    })
  } catch (error) {
    return handleError(request, error)
  }
})
