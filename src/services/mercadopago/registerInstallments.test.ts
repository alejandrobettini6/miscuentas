import { describe, expect, it } from 'vitest'
import { PeriodStatus } from '@/types/enums'
import type { Period } from '@/types/models'
import { draftsForCardPayment, periodsForInstallmentMonths } from './registerInstallments'

function period(yearMonth: string, status = PeriodStatus.ACTIVE): Period {
  return {
    id: `p-${yearMonth}`,
    userId: 'u1',
    label: yearMonth,
    yearMonth,
    status,
    startedAt: '2026-12-01T00:00:00.000Z',
    closedAt: null,
    monthlyLimitSnapshot: null,
    savingsAppliedAt: null,
    savingsAppliedAmount: null,
    savingsAppliedLocation: null,
  }
}

describe('draftsForCardPayment', () => {
  it('arma un gasto por mes con el valor de la cuota', async () => {
    const periods = [period('2026-12'), period('2027-01'), period('2027-02')]
    const byMonth = await periodsForInstallmentMonths(
      periods,
      ['2026-12', '2027-01', '2027-02'],
      periods[0]!,
    )
    const drafts = draftsForCardPayment({
      payment: {
        payment_type_id: 'credit_card',
        installments: 3,
        transaction_amount: 9000,
        transaction_details: { installment_amount: 3000 },
      },
      paidAt: '2026-12-15T18:00:00.000Z',
      description: 'Farmacity',
      periodsByMonth: byMonth,
    })
    expect(drafts).toEqual([
      {
        periodId: 'p-2026-12',
        amount: 3000,
        description: 'Farmacity 1/3',
        yearMonth: '2026-12',
        index: 1,
        count: 3,
      },
      {
        periodId: 'p-2027-01',
        amount: 3000,
        description: 'Farmacity 2/3',
        yearMonth: '2027-01',
        index: 2,
        count: 3,
      },
      {
        periodId: 'p-2027-02',
        amount: 3000,
        description: 'Farmacity 3/3',
        yearMonth: '2027-02',
        index: 3,
        count: 3,
      },
    ])
  })

  it('no registra el total en un solo mes', async () => {
    const periods = [period('2026-12')]
    const byMonth = await periodsForInstallmentMonths(periods, ['2026-12'], periods[0]!)
    const drafts = draftsForCardPayment({
      payment: {
        payment_type_id: 'account_money',
        installments: 1,
        transaction_amount: 9000,
      },
      paidAt: '2026-12-15T18:00:00.000Z',
      description: 'Farmacity',
      periodsByMonth: byMonth,
    })
    expect(drafts).toHaveLength(1)
    expect(drafts[0]?.amount).toBe(9000)
  })
})
