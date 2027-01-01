import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.50.0'
import {
  missingTestPayloadTable,
  payloadForTestStorage,
  type TestPaymentContext,
} from '../../../src/services/mercadopago/testPayload.ts'

export async function saveTestPaymentPayload(
  admin: SupabaseClient,
  input: {
    userId: string
    source: 'mp-sync' | 'mercadopago-sync'
    payment: Record<string, unknown>
    context: TestPaymentContext
  },
): Promise<void> {
  const payload = payloadForTestStorage(input.payment, input.context)
  if (!payload) return
  const paymentId = input.payment.id == null ? '' : String(input.payment.id)
  if (!paymentId) return
  const externalId = input.source === 'mp-sync' ? `mptest${paymentId}` : paymentId
  const { error } = await admin.from('mp_test_payment_payloads').upsert(
    {
      user_id: input.userId,
      source: input.source,
      provider_payment_id: paymentId.slice(0, 50),
      external_id: externalId.slice(0, 120),
      payload,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,source,provider_payment_id' },
  )
  if (error && !missingTestPayloadTable(error)) {
    console.info('mp test payload skipped')
  }
}
