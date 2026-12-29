import type { CreateExpenseInput, Period } from '@/types/models'
import {
  buildInstallmentSchedule,
  withInstallmentDetail,
  type MercadoPagoCardPaymentFields,
} from './cardPayment'
import { periodForMercadoPagoNotice } from './periodForNotice'

export interface InstallmentExpenseDraft {
  periodId: string
  amount: number
  description: string | null
  yearMonth: string
  index: number
  count: number
}

export async function periodsForInstallmentMonths(
  periods: Period[],
  yearMonths: string[],
  selected: Period | null,
  ensurePeriodForYearMonth?: (yearMonth: string) => Promise<Period | null>,
): Promise<Map<string, Period>> {
  const resolved = new Map<string, Period>()
  for (const yearMonth of yearMonths) {
    const existing = periods.find((period) => period.yearMonth === yearMonth)
    if (existing) {
      resolved.set(yearMonth, existing)
      continue
    }
    if (ensurePeriodForYearMonth) {
      const created = await ensurePeriodForYearMonth(yearMonth)
      if (created) {
        resolved.set(yearMonth, created)
        continue
      }
    }
    // Solo el mes del pago puede caer al período activo; una cuota futura no se adelanta a otro mes.
    if (yearMonth === yearMonths[0]) {
      const fallback = periodForMercadoPagoNotice(
        periods,
        `${yearMonth}-01T12:00:00.000Z`,
        selected,
      )
      if (fallback) resolved.set(yearMonth, fallback)
    }
  }
  return resolved
}

export function draftsForCardPayment(input: {
  payment: MercadoPagoCardPaymentFields
  paidAt: string
  amountOverride?: number
  description: string | null
  periodsByMonth: Map<string, Period>
}): InstallmentExpenseDraft[] {
  const schedule = buildInstallmentSchedule(input.payment, input.paidAt)
  return schedule.flatMap((item) => {
    const period = input.periodsByMonth.get(item.yearMonth)
    if (!period) return []
    const amount =
      input.amountOverride != null && input.amountOverride > 0
        ? input.amountOverride
        : item.amount
    return [
      {
        periodId: period.id,
        amount,
        description: withInstallmentDetail(input.description, item.index, item.count),
        yearMonth: item.yearMonth,
        index: item.index,
        count: item.count,
      },
    ]
  })
}

export async function createInstallmentExpenses(
  drafts: InstallmentExpenseDraft[],
  base: Omit<CreateExpenseInput, 'periodId' | 'originalAmount' | 'description'>,
  createExpense: (input: CreateExpenseInput) => Promise<unknown>,
): Promise<unknown[]> {
  const created: unknown[] = []
  for (const draft of drafts) {
    created.push(
      await createExpense({
        ...base,
        periodId: draft.periodId,
        originalAmount: draft.amount,
        description: draft.description,
      }),
    )
  }
  return created
}
