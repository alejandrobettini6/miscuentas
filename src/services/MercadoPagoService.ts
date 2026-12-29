import { getDataMode } from '@/config/env'
import { getSupabaseClient } from '@/lib/supabaseClient'
import { Currency } from '@/types/enums'

export type MercadoPagoMethod = 'QR' | 'TARJETA'
export type MercadoPagoReviewStatus = 'pending' | 'accepted' | 'rejected'

export interface MercadoPagoConnection {
  accountId: string
  nickname: string | null
  connectedAt: string
  lastSyncedAt: string | null
}

export interface MercadoPagoPendingPayment {
  id: string
  providerPaymentId: string
  method: MercadoPagoMethod
  amount: number
  currency: Currency
  description: string
  paidAt: string
  status: MercadoPagoReviewStatus
  createdAt: string
  paymentType: string | null
  installments: number
  installmentAmount: number | null
  totalAmount: number | null
}

export interface MercadoPagoSyncResult {
  imported: number
  inspected: number
  approved: number
  payerMatches: number
  supportedMethod: number
  supportedCurrency: number
  syncedAt: string
}

interface PendingPaymentRow {
  id: string
  provider_payment_id: string
  payment_method: MercadoPagoMethod
  amount: number | string
  currency: Currency
  description: string | null
  paid_at: string
  status: MercadoPagoReviewStatus
  created_at: string
  payment_type?: string | null
  installments?: number | null
  installment_amount?: number | string | null
  total_amount?: number | string | null
}

function assertSupabaseMode() {
  if (getDataMode() !== 'supabase') {
    throw new Error('Mercado Pago requiere el modo Supabase')
  }
}

function mapPending(row: PendingPaymentRow): MercadoPagoPendingPayment {
  return {
    id: row.id,
    providerPaymentId: row.provider_payment_id,
    method: row.payment_method,
    amount: Number(row.amount),
    currency: row.currency,
    description: row.description ?? 'Gasto con Mercado Pago',
    paidAt: row.paid_at,
    status: row.status,
    createdAt: row.created_at,
    paymentType: row.payment_type ?? null,
    installments: Number(row.installments ?? 1) || 1,
    installmentAmount:
      row.installment_amount == null ? null : Number(row.installment_amount),
    totalAmount: row.total_amount == null ? null : Number(row.total_amount),
  }
}

export class MercadoPagoService {
  static isAvailable(): boolean {
    return getDataMode() === 'supabase'
  }

  static async getConnection(userId: string): Promise<MercadoPagoConnection | null> {
    assertSupabaseMode()
    const { data, error } = await getSupabaseClient()
      .from('mercadopago_connections')
      .select('account_id,nickname,connected_at,last_synced_at')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw error
    if (!data) return null
    return {
      accountId: data.account_id,
      nickname: data.nickname,
      connectedAt: data.connected_at,
      lastSyncedAt: data.last_synced_at,
    }
  }

  static async listPending(userId: string): Promise<MercadoPagoPendingPayment[]> {
    assertSupabaseMode()
    const client = getSupabaseClient()
    const fullSelect =
      'id,provider_payment_id,payment_method,payment_type,installments,installment_amount,total_amount,amount,currency,description,paid_at,status,created_at'
    const legacySelect =
      'id,provider_payment_id,payment_method,amount,currency,description,paid_at,status,created_at'
    const first = await client
      .from('mercadopago_pending_payments')
      .select(fullSelect)
      .eq('user_id', userId)
      .eq('status', 'pending')
      .order('paid_at', { ascending: false })
    const result = first.error
      ? await client
          .from('mercadopago_pending_payments')
          .select(legacySelect)
          .eq('user_id', userId)
          .eq('status', 'pending')
          .order('paid_at', { ascending: false })
      : first
    if (result.error) throw result.error
    return ((result.data ?? []) as PendingPaymentRow[]).map(mapPending)
  }

  static async startOAuth(): Promise<string> {
    assertSupabaseMode()
    const { data, error } = await getSupabaseClient().functions.invoke(
      'mercadopago-oauth-start',
      { body: { returnUrl: `${window.location.origin}${window.location.pathname}${window.location.search}` } },
    )
    if (error) throw error
    if (typeof data?.authorizationUrl !== 'string') throw new Error('No se recibió el enlace de autorización')
    return data.authorizationUrl
  }

  static async connectTestSellerToken(accessToken: string): Promise<MercadoPagoConnection> {
    assertSupabaseMode()
    const token = accessToken.trim()
    if (token.length < 20 || token.length > 4096) {
      throw new Error('El Access Token no parece válido')
    }
    const { data, error } = await getSupabaseClient().functions.invoke(
      'mercadopago-connect',
      { body: { accessToken: token } },
    )
    if (error) throw error
    return data.connection as MercadoPagoConnection
  }

  static async sync(): Promise<MercadoPagoSyncResult> {
    assertSupabaseMode()
    const { data, error } = await getSupabaseClient().functions.invoke(
      'mercadopago-sync',
      { body: {} },
    )
    if (error) throw error
    return data as MercadoPagoSyncResult
  }

  static async disconnect(): Promise<void> {
    assertSupabaseMode()
    const { error } = await getSupabaseClient().functions.invoke(
      'mercadopago-disconnect',
      { body: {} },
    )
    if (error) throw error
  }

  static async review(
    paymentId: string,
    status: Exclude<MercadoPagoReviewStatus, 'pending'>,
    expenseId?: string,
  ): Promise<void> {
    assertSupabaseMode()
    const { error } = await getSupabaseClient().functions.invoke(
      'mercadopago-review',
      { body: { paymentId, status, expenseId } },
    )
    if (error) throw error
  }
}
