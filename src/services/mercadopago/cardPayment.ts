export interface MercadoPagoCardPaymentFields {
  payment_type_id?: string | null
  payment_method_id?: string | null
  installments?: number | null
  transaction_amount?: number | null
  transaction_details?: {
    installment_amount?: number | null
    total_paid_amount?: number | null
  } | null
  point_of_interaction?: {
    type?: string | null
    sub_type?: string | null
    transaction_data?: {
      qr_code?: string | null
      qr_code_base64?: string | null
    } | null
  } | null
  operation_type?: string | null
  description?: string | null
  statement_descriptor?: string | null
}

export interface CardInstallment {
  index: number
  count: number
  amount: number
  yearMonth: string
}

const CARD_TYPES = new Set(['credit_card', 'debit_card', 'prepaid_card'])

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

function normalized(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

export function isCreditCardPayment(
  payment: Pick<MercadoPagoCardPaymentFields, 'payment_type_id'>,
): boolean {
  return normalized(payment.payment_type_id) === 'credit_card'
}

export function isCardPaymentType(paymentTypeId: string | null | undefined): boolean {
  return CARD_TYPES.has(normalized(paymentTypeId))
}

export function isQrPayment(payment: MercadoPagoCardPaymentFields): boolean {
  const point = payment.point_of_interaction
  const pointType = `${point?.type ?? ''} ${point?.sub_type ?? ''}`.toLowerCase()
  const hasQrPayload = Boolean(
    point?.transaction_data?.qr_code || point?.transaction_data?.qr_code_base64,
  )
  const description = `${payment.description ?? ''} ${payment.statement_descriptor ?? ''}`.toLowerCase()
  return (
    pointType.includes('qr') ||
    pointType.includes('instore') ||
    hasQrPayload ||
    description.includes('qr')
  )
}

/** Cobro presencial con Point u otro POS de Mercado Pago. */
export function isPosPayment(payment: MercadoPagoCardPaymentFields): boolean {
  const point = payment.point_of_interaction
  const pointType = `${point?.type ?? ''} ${point?.sub_type ?? ''}`.toLowerCase()
  const operation = normalized(payment.operation_type)
  return pointType.includes('point') || operation.includes('pos')
}

export function installmentCount(
  payment: Pick<MercadoPagoCardPaymentFields, 'payment_type_id' | 'installments'>,
): number {
  const type = normalized(payment.payment_type_id)
  if (type && type !== 'credit_card') return 1
  const count = Number(payment.installments)
  if (!Number.isInteger(count) || count < 2) return 1
  return Math.min(count, 48)
}

export function installmentAmountForPayment(
  payment: MercadoPagoCardPaymentFields,
): number {
  const count = installmentCount(payment)
  const total = Number(payment.transaction_amount)
  const financed = Number(payment.transaction_details?.installment_amount)
  if (count > 1 && Number.isFinite(financed) && financed > 0) {
    return roundMoney(financed)
  }
  if (!Number.isFinite(total) || total <= 0) return 0
  if (count <= 1) return roundMoney(total)
  return roundMoney(total / count)
}

export function yearMonthFromPaidAt(paidAt: string): string {
  const match = paidAt.match(/^(\d{4})-(\d{2})/)
  if (match) return `${match[1]}-${match[2]}`
  const date = new Date(paidAt)
  if (Number.isNaN(date.getTime())) return paidAt.slice(0, 7)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

export function addYearMonths(yearMonth: string, count: number): string {
  const [yearRaw, monthRaw] = yearMonth.split('-')
  let year = Number(yearRaw)
  let month = Number(monthRaw)
  if (!year || !month) return yearMonth
  month += count
  while (month > 12) {
    month -= 12
    year += 1
  }
  while (month < 1) {
    month += 12
    year -= 1
  }
  return `${year}-${String(month).padStart(2, '0')}`
}

/** Reparte un pago en cuotas: una por mes, empezando por el mes del pago. */
export function buildInstallmentSchedule(
  payment: MercadoPagoCardPaymentFields,
  paidAt: string,
): CardInstallment[] {
  const count = installmentCount(payment)
  const firstMonth = yearMonthFromPaidAt(paidAt)
  const total = Number(payment.transaction_amount)
  const financed = Number(payment.transaction_details?.installment_amount)
  const useFinanced = count > 1 && Number.isFinite(financed) && financed > 0
  const base = useFinanced
    ? roundMoney(financed)
    : count <= 1
      ? roundMoney(Number.isFinite(total) ? total : 0)
      : roundMoney((Number.isFinite(total) ? total : 0) / count)

  return Array.from({ length: count }, (_, offset) => {
    const index = offset + 1
    let amount = base
    if (!useFinanced && count > 1 && Number.isFinite(total) && index === count) {
      amount = roundMoney(total - base * (count - 1))
    }
    return {
      index,
      count,
      amount,
      yearMonth: addYearMonths(firstMonth, offset),
    }
  }).filter((item) => item.amount > 0)
}

export function paymentMediumLabel(input: {
  method?: 'QR' | 'TARJETA' | null
  paymentTypeId?: string | null
  pos?: boolean
}): string {
  const credit = normalized(input.paymentTypeId) === 'credit_card'
  const debit = normalized(input.paymentTypeId) === 'debit_card'
  const prepaid = normalized(input.paymentTypeId) === 'prepaid_card'
  if (input.method === 'QR' && credit) return 'QR con tarjeta de crédito'
  if (input.method === 'QR' && debit) return 'QR con tarjeta de débito'
  if (input.method === 'QR') return 'QR'
  if (input.pos && credit) return 'POS con tarjeta de crédito'
  if (input.pos) return 'POS'
  if (credit) return 'tarjeta de crédito'
  if (debit) return 'tarjeta de débito'
  if (prepaid) return 'tarjeta prepaga'
  if (input.method === 'TARJETA') return 'tarjeta'
  return 'Mercado Pago'
}

export function installmentDetailSuffix(index: number, count: number): string {
  if (count <= 1) return ''
  return ` ${index}/${count}`
}

export function withInstallmentDetail(
  detail: string | null | undefined,
  index: number,
  count: number,
  max = 40,
): string | null {
  const base = (detail ?? '').trim()
  const suffix = installmentDetailSuffix(index, count)
  if (!suffix) return base || null
  if (!base) return suffix.trim().slice(0, max)
  const available = Math.max(0, max - suffix.length)
  return `${base.slice(0, available).trim()}${suffix}`
}
