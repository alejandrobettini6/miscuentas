import { AccountType, Category, Currency } from '@/types/enums'
import { matchCategorySignal, matchExpenseCategory } from './matchCategory'
import {
  expenseDetailFromNotice,
  parseMercadoPagoNotification,
  type MercadoPagoNoticeKind,
} from './parseNotification'

export interface MercadoPagoReview {
  noticeId: string
  externalId: string
  kind: MercadoPagoNoticeKind
  amount: number
  currency: Currency
  detail: string
  accountType: AccountType
  category: Category | null
  customName: string | null
  postedAt: string
  paymentTypeId?: string
  installments?: number
  installmentAmount?: number
  totalAmount?: number
}

export interface MercadoPagoAutoExpense {
  noticeId: string
  externalId: string
  amount: number
  currency: Currency
  detail: string
  accountType: AccountType
  category: Category
  customName: string | null
  postedAt: string
  paymentTypeId?: string
  installments?: number
  installmentAmount?: number
  totalAmount?: number
}

export type MercadoPagoPlan =
  | { type: 'ignore'; noticeId: string; externalId: string }
  | { type: 'auto'; expense: MercadoPagoAutoExpense }
  | { type: 'review'; review: MercadoPagoReview }

export function accountForMercadoPagoExpense(
  enabledAccounts: AccountType[],
): AccountType {
  if (enabledAccounts.includes(AccountType.WHITE)) return AccountType.WHITE
  if (enabledAccounts.includes(AccountType.CASH)) return AccountType.CASH
  return AccountType.WHITE
}

export function planMercadoPagoNotice(input: {
  noticeId: string
  externalId: string
  title: string
  body: string
  categoryHint?: string
  postedAt: string
  paymentTypeId?: string
  installments?: number
  installmentAmount?: number
  totalAmount?: number
  enabledAccounts: AccountType[]
  enabledFixed: Category[]
  customCategories: string[]
}): MercadoPagoPlan {
  const parsed = parseMercadoPagoNotification(input.title, input.body)
  if (!parsed) {
    return {
      type: 'ignore',
      noticeId: input.noticeId,
      externalId: input.externalId,
    }
  }

  const paymentTypeId = input.paymentTypeId ?? parsed.paymentTypeId
  const installments = input.installments ?? parsed.installments
  const installmentAmount = input.installmentAmount ?? parsed.installmentAmount
  const totalAmount = input.totalAmount ?? parsed.totalAmount
  const amount =
    installments && installments > 1 && installmentAmount && installmentAmount > 0
      ? installmentAmount
      : parsed.amount
  const cardFields = {
    ...(paymentTypeId ? { paymentTypeId } : {}),
    ...(installments && installments > 1 ? { installments } : {}),
    ...(installmentAmount ? { installmentAmount } : {}),
    ...(totalAmount ? { totalAmount } : {}),
  }

  const accountType = accountForMercadoPagoExpense(input.enabledAccounts)
  const fromHint = input.categoryHint
    ? matchCategorySignal(input.categoryHint, input.enabledFixed, input.customCategories)
    : null
  const match =
    fromHint ??
    matchExpenseCategory(
      parsed.merchant || expenseDetailFromNotice(input.title, input.body),
      input.enabledFixed,
      input.customCategories,
    )
  const detail = expenseDetailFromNotice(input.title, input.body) || parsed.merchant

  if (parsed.kind === 'payment' && match && match.customName == null) {
    return {
      type: 'auto',
      expense: {
        noticeId: input.noticeId,
        externalId: input.externalId,
        amount,
        currency: Currency.ARS,
        detail,
        accountType,
        category: match.category,
        customName: null,
        postedAt: input.postedAt,
        ...cardFields,
      },
    }
  }

  return {
    type: 'review',
    review: {
      noticeId: input.noticeId,
      externalId: input.externalId,
      kind: parsed.kind,
      amount,
      currency: Currency.ARS,
      detail,
      accountType,
      category: match?.category ?? null,
      customName: match?.customName ?? null,
      postedAt: input.postedAt,
      ...cardFields,
    },
  }
}
