import {
  installmentAmountForPayment,
  installmentCount,
  isCreditCardPayment,
  isPosPayment,
} from './cardPayment'

export interface MercadoPagoOrderItem {
  title?: string | null
  description?: string | null
  category_id?: string | null
  external_categories?: Array<{ id?: string | null }> | null
}

export interface MercadoPagoTestPayment {
  id: number | string
  status: string
  transaction_amount: number
  description: string | null
  date_created: string
  payment_type_id: string
  payment_method_id?: string | null
  installments?: number | null
  operation_type?: string | null
  statement_descriptor?: string | null
  live_mode?: boolean | null
  payer?: {
    id?: string | number | null
    email?: string | null
    nickname?: string | null
  } | null
  collector?: {
    id?: string | number | null
    email?: string | null
    nickname?: string | null
  } | null
  transaction_details?: {
    installment_amount?: number | null
    total_paid_amount?: number | null
  } | null
  /** Ítems del QR, si Mercado Pago los devuelve en el pago. */
  items?: MercadoPagoOrderItem[] | null
  additional_info?: { items?: MercadoPagoOrderItem[] | null } | null
  order?: { id?: string | number | null } | null
  point_of_interaction?: {
    type?: string | null
    sub_type?: string | null
    references?: Array<{ id?: string | null; type?: string | null }> | null
    transaction_data?: {
      qr_code?: string | null
      qr_code_base64?: string | null
    } | null
  } | null
}

export interface TestPaymentNotice {
  externalId: string
  title: string
  body: string
  postedAt: string
  /** Id o nombre de categoría que vino en el ítem, si hay uno solo. */
  categoryHint?: string
  paymentTypeId?: string
  installments?: number
  installmentAmount?: number
  totalAmount?: number
}

function formatArs(amount: number): string {
  const negative = amount < 0
  const abs = Math.abs(amount)
  const [intPart, decPart] = abs.toFixed(2).split('.')
  const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const body = decPart === '00' ? withThousands : `${withThousands},${decPart}`
  return negative ? `-${body}` : body
}

function cleanText(value: string | null | undefined): string | null {
  const text = (value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
  if (!text || text.includes('@')) return null
  return text.slice(0, 80)
}

function itemHasCategory(item: MercadoPagoOrderItem): boolean {
  if (cleanText(item.category_id)) return true
  return (item.external_categories ?? []).some((category) => cleanText(category?.id))
}

function orderItems(payment: MercadoPagoTestPayment): MercadoPagoOrderItem[] {
  return [...(payment.items ?? []), ...(payment.additional_info?.items ?? [])]
}

/** Suma la categoría de la orden comercial cuando el pago no la trae. */
export function paymentWithOrderCategory(
  payment: MercadoPagoTestPayment,
  orderItems: MercadoPagoOrderItem[],
): MercadoPagoTestPayment {
  if (categoryHintFromPayment(payment)) return payment
  const withCategory = orderItems.filter(itemHasCategory)
  if (withCategory.length === 0) return payment
  return { ...payment, items: [...(payment.items ?? []), ...withCategory] }
}

/** El id de categoría del ítem, solo si todos los ítems dicen lo mismo. */
export function categoryHintFromPayment(payment: MercadoPagoTestPayment): string | undefined {
  const values: string[] = []
  for (const item of orderItems(payment)) {
    for (const category of item.external_categories ?? []) {
      const id = cleanText(category?.id)
      if (id) values.push(id)
    }
    const categoryId = cleanText(item.category_id)
    if (categoryId) values.push(categoryId)
  }
  const unique = [...new Map(values.map((value) => [value.toLowerCase(), value])).values()]
  return unique.length === 1 ? unique[0] : undefined
}

function addDetailPart(parts: string[], value: string | null | undefined): void {
  const text = cleanText(value)
  if (!text) return
  if (parts.some((part) => part.toLowerCase() === text.toLowerCase())) return
  parts.push(text)
}

function detailFromPayment(payment: MercadoPagoTestPayment): string {
  const parts: string[] = []
  for (const item of orderItems(payment)) {
    addDetailPart(parts, item.title)
    addDetailPart(parts, item.description)
  }
  addDetailPart(parts, payment.description)
  return parts.join(' · ') || 'Pago de prueba'
}

/** Convierte un pago de la cuenta de prueba en el mismo texto que un aviso. */
export function noticeFromTestPayment(
  payment: MercadoPagoTestPayment,
): TestPaymentNotice | null {
  if (payment.status !== 'approved') return null
  if (!Number.isFinite(payment.transaction_amount) || payment.transaction_amount <= 0) {
    return null
  }
  const credit = isCreditCardPayment(payment)
  const count = installmentCount(payment)
  const installmentAmount = installmentAmountForPayment(payment)
  const noticeAmount = count > 1 ? installmentAmount : payment.transaction_amount
  const amount = formatArs(noticeAmount)
  const detail = detailFromPayment(payment)
  const transfer = payment.payment_type_id === 'bank_transfer'
  const categoryHint = categoryHintFromPayment(payment)
  const pos = isPosPayment(payment)
  return {
    externalId: `mptest${payment.id}`,
    title: transfer ? `Transferiste $${amount}` : `Pagaste $${amount}`,
    body: transfer ? `a ${detail}` : `en ${detail}`,
    postedAt: payment.date_created,
    ...(categoryHint ? { categoryHint } : {}),
    ...(credit || pos || payment.payment_type_id === 'debit_card' || payment.payment_type_id === 'prepaid_card'
      ? { paymentTypeId: payment.payment_type_id }
      : {}),
    ...(count > 1 ? { installments: count, installmentAmount, totalAmount: payment.transaction_amount } : {}),
  }
}
