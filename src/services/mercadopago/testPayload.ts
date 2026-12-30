export interface MercadoPagoAccountProfile {
  id?: string | number | null
  nickname?: string | null
  email?: string | null
  tags?: unknown
  first_name?: string | null
  last_name?: string | null
}

export interface TestPaymentContext {
  account?: MercadoPagoAccountProfile | null
  accessToken?: string | null
  testBuyerMode?: boolean
  oauthTestToken?: boolean
}

const SECRET_KEY =
  /^(access_token|refresh_token|token|authorization|client_secret|secret|password|passwd|cvv|cvc|cvv2|security_code|securitycode|card_number|cardnumber|pan)$/i

const CARD_NUMBER_KEY = /^(number|card_number|cardnumber|pan)$/i
const TOKEN_VALUE = /\b(?:APP_USR-|TEST-)[A-Za-z0-9-]{8,}\b/
const OMIT_KEY = /^(qr_code_base64)$/i

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** Cuentas de prueba de Mercado Pago: nickname TEST… / TETE… o email @testuser.com. */
export function isTestMercadoPagoAccount(
  account: MercadoPagoAccountProfile | null | undefined,
): boolean {
  if (!account) return false
  const nickname = text(account.nickname)
  if (/^TE(ST|TE)/i.test(nickname)) return true
  if (/@testuser\.com$/i.test(text(account.email))) return true
  const tags = Array.isArray(account.tags) ? account.tags : []
  return tags.some((tag) => /test[_-]?user|^test$/i.test(String(tag)))
}

function partyLooksLikeTest(value: unknown): boolean {
  const party = asRecord(value)
  if (!party) return false
  return isTestMercadoPagoAccount({
    nickname: text(party.nickname) || null,
    email: text(party.email) || null,
    tags: party.tags,
  })
}

/**
 * Un pago de producción no se guarda. En este esquema `live_mode: true`
 * también aparece en cobros de usuarios de prueba, así que no alcanza solo.
 */
export function isTestMercadoPagoPayment(
  payment: Record<string, unknown>,
  context: TestPaymentContext = {},
): boolean {
  if (payment.live_mode === false) return true
  if (context.testBuyerMode || context.oauthTestToken) return true
  if (text(context.accessToken).startsWith('TEST-')) return true
  if (isTestMercadoPagoAccount(context.account)) return true
  if (partyLooksLikeTest(payment.payer) || partyLooksLikeTest(payment.collector)) return true
  return false
}

function maskCardNumber(value: string): string {
  const digits = value.replace(/\D/g, '')
  if (digits.length >= 4) return `****${digits.slice(-4)}`
  return '****'
}

function sanitizeValue(value: unknown, parentKey: string): unknown {
  if (typeof value === 'string') {
    if (TOKEN_VALUE.test(value)) return '[redacted]'
    if (CARD_NUMBER_KEY.test(parentKey) && value.replace(/\D/g, '').length >= 12) {
      return maskCardNumber(value)
    }
    return value
  }
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, parentKey))
  const record = asRecord(value)
  if (!record) return value

  const next: Record<string, unknown> = {}
  for (const [key, nested] of Object.entries(record)) {
    if (OMIT_KEY.test(key) || SECRET_KEY.test(key)) continue
    if (parentKey === 'card' && CARD_NUMBER_KEY.test(key) && typeof nested === 'string') {
      next[key] = maskCardNumber(nested)
      continue
    }
    if (
      (parentKey === 'identification' || key === 'identification') &&
      key === 'number' &&
      (typeof nested === 'string' || typeof nested === 'number')
    ) {
      next[key] = '****'
      continue
    }
    next[key] = sanitizeValue(nested, key)
  }
  return next
}

/** Deja título, detalle, description, items y category_id; saca secretos. */
export function sanitizeMercadoPagoPayload(value: unknown): unknown {
  return sanitizeValue(value, '')
}

export function payloadForTestStorage(
  payment: Record<string, unknown>,
  context: TestPaymentContext = {},
): Record<string, unknown> | null {
  if (!isTestMercadoPagoPayment(payment, context)) return null
  const sanitized = sanitizeMercadoPagoPayload(payment)
  return asRecord(sanitized)
}

export function missingTestPayloadTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  const code = error.code ?? ''
  const message = error.message ?? ''
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    (/mp_test_payment_payloads/.test(message) &&
      /schema cache|does not exist|Could not find/i.test(message))
  )
}
