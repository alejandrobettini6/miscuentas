export type MercadoPagoNoticeKind = 'payment' | 'transfer'

export interface ParsedMercadoPagoNotice {
  kind: MercadoPagoNoticeKind
  amount: number
  merchant: string
  paymentTypeId?: string
  installments?: number
  installmentAmount?: number
  totalAmount?: number
}

const INCOMING =
  /recibiste|te enviaron|te transfirieron|te mandaron|ingres[oó] dinero|rendimiento/i
const TRANSFER =
  /transferiste|le transferiste|enviaste|le enviaste|transferencia enviada/i
const PAYMENT =
  /pagaste|pago con qr|pagaste con qr|pago aprobado|pago con tarjeta|compra aprobada|\bqr\b|\btarjeta\b|\bpos\b/i
const CREDIT_CARD = /tarjeta de cr[eé]dito|cr[eé]dito/i
const INSTALLMENTS = /\b(\d{1,2})\s*cuotas?\b/i
const INSTALLMENT_OF = /\bcuota\s+(\d{1,2})\s+de\s+(\d{1,2})\b/i
const INSTALLMENT_AMOUNT = /\bcuotas?\s+de\s+\$?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/i

const MONEY =
  /\$?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/

function parseArsAmount(text: string): number | null {
  const match = text.match(MONEY)
  if (!match?.[1]) return null
  const intPart = match[1].replace(/\./g, '')
  const decimals = match[2] ?? '0'
  const value = Number(`${intPart}.${decimals}`)
  if (!Number.isFinite(value) || value <= 0) return null
  return Math.round(value * 100) / 100
}

function merchantAfterAmount(text: string): string {
  const withoutMoney = text.replace(MONEY, ' ')
  const match = withoutMoney.match(
    /(?:\ba|\ben)\s+(.+?)(?:\s+con\s+mercado\s*pago)?$/i,
  )
  const raw = (match?.[1] ?? '').replace(/[.]+$/g, '').trim()
  return raw.replace(/\s+/g, ' ')
}

const DETAIL_NOISE =
  /pagaste|pago con qr|pagaste con qr|pago aprobado|pago con tarjeta|compra aprobada|transferiste|le transferiste|enviaste|le enviaste|transferencia enviada|transferencia|\bqr\b|\bpos\b|con mercado\s*pago|con tarjeta de cr[eé]dito|con tarjeta de d[eé]bito|tarjeta de cr[eé]dito|tarjeta de d[eé]bito|\b\d{1,2}\s*cuotas?\b|\bcuota\s+\d{1,2}\s+de\s+\d{1,2}\b/gi

function leftoverNoticeDetail(title: string, body: string): string {
  const collapsed = `${title} ${body}`
    .replace(new RegExp(MONEY, 'g'), ' ')
    .replace(DETAIL_NOISE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return collapsed.replace(/^(?:en|a)\s+/i, '').trim()
}

function combineDetailParts(...parts: string[]): string {
  const unique: string[] = []
  for (const part of parts) {
    const cleaned = part.replace(/\s+/g, ' ').trim()
    if (!cleaned) continue
    const lower = cleaned.toLowerCase()
    if (unique.some((item) => item.toLowerCase() === lower)) continue
    const containedIndex = unique.findIndex(
      (item) =>
        lower.includes(item.toLowerCase()) || item.toLowerCase().includes(lower),
    )
    if (containedIndex >= 0) {
      if (cleaned.length > unique[containedIndex]!.length) {
        unique[containedIndex] = cleaned
      }
      continue
    }
    unique.push(cleaned)
  }
  return unique.join(' · ')
}

/** Título y detalle del aviso, para precargar el campo Detalle. */
export function expenseDetailFromNotice(title: string, body: string): string {
  const parsed = parseMercadoPagoNotification(title, body)
  return combineDetailParts(parsed?.merchant ?? '', leftoverNoticeDetail(title, body))
}

/** Recorta el detalle al máximo que acepta el registro de gastos. */
export function clipMercadoPagoDetail(detail: string, max = 40): string {
  return detail.trim().replace(/\s+/g, ' ').slice(0, max)
}

/** Lee el texto de una notificación de la app de Mercado Pago. */
export function parseMercadoPagoNotification(
  title: string,
  body: string,
): ParsedMercadoPagoNotice | null {
  const text = `${title} ${body}`.replace(/\s+/g, ' ').trim()
  if (!text || INCOMING.test(text)) return null

  const amount = parseArsAmount(text)
  if (amount == null) return null

  const merchant = merchantAfterAmount(text)
    .replace(/\b\d{1,2}\s*cuotas?\b/gi, ' ')
    .replace(/\bcon\s+tarjeta de cr[eé]dito\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const extras = installmentInfoFromText(text, amount)
  if (TRANSFER.test(text)) {
    return { kind: 'transfer', amount, merchant }
  }
  if (PAYMENT.test(text)) {
    return { kind: 'payment', amount: extras.amount, merchant, ...extras.fields }
  }
  return null
}

function installmentInfoFromText(
  text: string,
  parsedAmount: number,
): {
  amount: number
  fields: Pick<
    ParsedMercadoPagoNotice,
    'paymentTypeId' | 'installments' | 'installmentAmount' | 'totalAmount'
  >
} {
  const credit = CREDIT_CARD.test(text)
  const ofMatch = text.match(INSTALLMENT_OF)
  const countMatch = text.match(INSTALLMENTS)
  const count = Number(ofMatch?.[2] ?? countMatch?.[1] ?? 1)
  const cuotaAmountMatch = text.match(INSTALLMENT_AMOUNT)
  let installmentAmount: number | undefined
  if (cuotaAmountMatch?.[1]) {
    const intPart = cuotaAmountMatch[1].replace(/\./g, '')
    const decimals = cuotaAmountMatch[2] ?? '0'
    const value = Number(`${intPart}.${decimals}`)
    if (Number.isFinite(value) && value > 0) installmentAmount = Math.round(value * 100) / 100
  }
  const fields: Pick<
    ParsedMercadoPagoNotice,
    'paymentTypeId' | 'installments' | 'installmentAmount' | 'totalAmount'
  > = {}
  if (credit) fields.paymentTypeId = 'credit_card'
  if (Number.isInteger(count) && count > 1 && count <= 48) {
    fields.installments = count
    fields.totalAmount = parsedAmount
    const cuota = installmentAmount ?? Math.round((parsedAmount / count) * 100) / 100
    fields.installmentAmount = cuota
    return { amount: cuota, fields }
  }
  return { amount: parsedAmount, fields }
}
