import { describe, expect, it } from 'vitest'
import { AccountType, Category, Currency, PeriodStatus } from '@/types/enums'
import type { Period } from '@/types/models'
import { testExpense, testIncome, testSettings } from '@/test/fixtures'
import {
  buildQuarterReportPayload,
  hasQuarterData,
} from './QuarterReportBuilder'

function period(id: string, yearMonth: string): Period {
  return {
    id,
    userId: 'u',
    label: yearMonth,
    yearMonth,
    status: PeriodStatus.CLOSED,
    startedAt: `${yearMonth}-01T00:00:00.000Z`,
    closedAt: `${yearMonth}-28T00:00:00.000Z`,
    monthlyLimitSnapshot: 1500,
    savingsAppliedAt: null,
    savingsAppliedAmount: null,
    savingsAppliedLocation: null,
  }
}

describe('QuarterReportBuilder', () => {
  const settings = testSettings()
  const periods = [
    period('p-jul', '2026-07'),
    period('p-aug', '2026-08'),
    period('p-sep', '2026-09'),
    period('p-oct', '2026-10'),
  ]

  it('agrupa gastos e ingresos por yearMonth del trimestre', () => {
    const payload = buildQuarterReportPayload(
      {
        periods,
        settings,
        expenses: [
          testExpense({
            id: 'e1',
            periodId: 'p-jul',
            category: Category.SUPER,
            usdAmount: 100,
            originalAmount: 100,
          }),
          testExpense({
            id: 'e2',
            periodId: 'p-sep',
            category: Category.DELIVERY,
            accountType: AccountType.CASH,
            usdAmount: 40,
            originalAmount: 40,
          }),
          testExpense({
            id: 'e3',
            periodId: 'p-oct',
            usdAmount: 999,
            originalAmount: 999,
          }),
        ],
        incomes: [
          testIncome({
            id: 'i1',
            periodId: 'p-aug',
            usdAmount: 500,
            originalAmount: 500,
          }),
        ],
      },
      2026,
      3,
    )

    expect(payload.totalSpent).toBe(140)
    expect(payload.totalIncome).toBe(500)
    expect(payload.totalWhite).toBe(100)
    expect(payload.totalCash).toBe(40)
    expect(payload.months.map((month) => month.yearMonth)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
    ])
    expect(payload.months[0]?.totalSpent).toBe(100)
    expect(payload.months[1]?.totalIncome).toBe(500)
    expect(payload.categories[0]?.label).toBe('Super')
    expect(payload.movements).toHaveLength(3)
  })

  it('omite cuentas deshabilitadas y detecta trimestre vacío', () => {
    const source = {
      periods,
      settings: testSettings({ enabledAccounts: [AccountType.WHITE] }),
      expenses: [
        testExpense({
          periodId: 'p-jul',
          accountType: AccountType.CASH,
          originalCurrency: Currency.USD,
        }),
      ],
      incomes: [],
    }
    expect(hasQuarterData(source, 2026, 3)).toBe(false)
    expect(hasQuarterData(source, 2026, 4)).toBe(false)
  })
})
