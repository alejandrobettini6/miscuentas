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
    expect(payload.totalFixed).toBe(140)
    expect(payload.totalVariable).toBe(0)
    expect(payload.months[0]?.totalFixed).toBe(100)
    expect(payload.months[2]?.totalFixed).toBe(40)
    expect(payload.months[2]?.totalVariable).toBe(0)
    expect(payload.movements.find((item) => item.id === 'e1')?.isFixed).toBe(true)
    expect(payload.movements.find((item) => item.id === 'e2')?.isFixed).toBe(true)
  })

  it('separa fijos y variables y promedia los 3 meses', () => {
    const payload = buildQuarterReportPayload(
      {
        periods,
        settings,
        expenses: [
          testExpense({
            id: 'f1',
            periodId: 'p-jul',
            category: Category.SUPER,
            usdAmount: 300,
            originalAmount: 300,
          }),
          testExpense({
            id: 'v1',
            periodId: 'p-jul',
            category: Category.OTHER,
            description: 'Cena',
            usdAmount: 50,
            originalAmount: 50,
          }),
          testExpense({
            id: 'f2',
            periodId: 'p-aug',
            category: Category.SERVICIOS,
            usdAmount: 300,
            originalAmount: 300,
          }),
          testExpense({
            id: 'v2',
            periodId: 'p-aug',
            category: Category.OTHER,
            description: 'Viaje',
            usdAmount: 900,
            originalAmount: 900,
          }),
          testExpense({
            id: 'f3',
            periodId: 'p-sep',
            category: Category.AUTO,
            usdAmount: 300,
            originalAmount: 300,
          }),
          testExpense({
            id: 'v3',
            periodId: 'p-sep',
            category: Category.OTHER,
            description: 'Cena',
            usdAmount: 50,
            originalAmount: 50,
          }),
        ],
        incomes: [],
      },
      2026,
      3,
    )

    expect(payload.totalSpent).toBe(1900)
    expect(payload.totalFixed).toBe(900)
    expect(payload.totalVariable).toBe(1000)
    expect(payload.months.map((month) => month.totalFixed)).toEqual([300, 300, 300])
    expect(payload.months.map((month) => month.totalVariable)).toEqual([
      50, 900, 50,
    ])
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
