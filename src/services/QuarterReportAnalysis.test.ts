import { describe, expect, it } from 'vitest'
import { AccountType, Category, Currency } from '@/types/enums'
import type { QuarterlyReportPayload } from '@/types/models'
import { buildRulesAnalysis, normalizeAnalysis } from './QuarterReportAnalysis'
import { filterQuarterReport } from './QuarterReportFilter'

const payload: QuarterlyReportPayload = {
  accountingCurrency: Currency.USD,
  enabledCurrencies: [Currency.USD, Currency.ARS],
  months: [
    { yearMonth: '2026-07', label: 'Julio 2026', totalSpent: 100, totalIncome: 400 },
    { yearMonth: '2026-08', label: 'Agosto 2026', totalSpent: 80, totalIncome: 400 },
    { yearMonth: '2026-09', label: 'Septiembre 2026', totalSpent: 150, totalIncome: 400 },
  ],
  categories: [
    {
      key: 'SUPER::0',
      label: 'Super',
      category: Category.SUPER,
      description: null,
      isOtrosGrande: false,
      total: 180,
      totalWhite: 180,
      totalCash: 0,
    },
    {
      key: 'DELIVERY::0',
      label: 'Delivery',
      category: Category.DELIVERY,
      description: null,
      isOtrosGrande: false,
      total: 90,
      totalWhite: 0,
      totalCash: 90,
    },
    {
      key: 'SALIDAS::0',
      label: 'Salidas',
      category: Category.SALIDAS,
      description: null,
      isOtrosGrande: false,
      total: 60,
      totalWhite: 60,
      totalCash: 0,
    },
  ],
  movements: [
    {
      id: '1',
      kind: 'expense',
      yearMonth: '2026-07',
      day: 3,
      label: 'Super',
      categoryLabel: 'Super',
      accountType: AccountType.WHITE,
      originalCurrency: Currency.USD,
      originalAmount: 100,
      accountingAmount: 100,
      exchangeRate: 1,
    },
    {
      id: '2',
      kind: 'expense',
      yearMonth: '2026-08',
      day: 4,
      label: 'Super',
      categoryLabel: 'Super',
      accountType: AccountType.WHITE,
      originalCurrency: Currency.USD,
      originalAmount: 80,
      accountingAmount: 80,
      exchangeRate: 1,
    },
    {
      id: '3',
      kind: 'expense',
      yearMonth: '2026-09',
      day: 5,
      label: 'Delivery',
      categoryLabel: 'Delivery',
      accountType: AccountType.CASH,
      originalCurrency: Currency.USD,
      originalAmount: 90,
      accountingAmount: 90,
      exchangeRate: 1,
    },
    {
      id: '4',
      kind: 'expense',
      yearMonth: '2026-09',
      day: 8,
      label: 'Salidas',
      categoryLabel: 'Salidas',
      accountType: AccountType.WHITE,
      originalCurrency: Currency.USD,
      originalAmount: 60,
      accountingAmount: 60,
      exchangeRate: 1,
    },
    {
      id: '5',
      kind: 'income',
      yearMonth: '2026-07',
      day: 1,
      label: 'Trabajo',
      categoryLabel: 'Ingreso',
      accountType: AccountType.WHITE,
      originalCurrency: Currency.USD,
      originalAmount: 400,
      accountingAmount: 400,
      exchangeRate: 1,
    },
  ],
  totalSpent: 330,
  totalIncome: 1200,
  totalWhite: 240,
  totalCash: 90,
  totalFixed: 330,
  totalVariable: 0,
  incomeWhite: 1200,
  incomeCash: 0,
}

describe('QuarterReportAnalysis', () => {
  it('arma top, patrones y acciones con reglas', () => {
    const analysis = buildRulesAnalysis(payload)
    expect(analysis.provider).toBe('rules')
    expect(analysis.top[0]?.nombre).toBe('Super')
    expect(analysis.patrones.some((item) => /delivery/i.test(item))).toBe(true)
    expect(analysis.patrones.some((item) => /promedio/i.test(item))).toBe(true)
    expect(analysis.acciones.length).toBeGreaterThan(0)
    expect(analysis.ahorroPosible).toMatch(/ahorrar/)
  })

  it('usa el fallback si la IA devuelve un objeto vacío', () => {
    const fallback = buildRulesAnalysis(payload)
    expect(normalizeAnalysis({}, fallback)).toEqual(fallback)
    expect(
      normalizeAnalysis(
        { patrones: ['Subió delivery'], acciones: ['Bajá salidas'], provider: 'gemini' },
        fallback,
      ).provider,
    ).toBe('gemini')
  })
})

describe('QuarterReportFilter', () => {
  it('filtra por mes y cuenta', () => {
    const view = filterQuarterReport(payload, {
      period: '2026-09',
      currency: 'all',
      account: AccountType.CASH,
    })
    expect(view.totalSpent).toBe(90)
    expect(view.expenses).toHaveLength(1)
    expect(view.categories[0]?.label).toBe('Delivery')
  })

  it('promedia siempre los 3 meses, aunque se filtre un mes', () => {
    const view = filterQuarterReport(payload, {
      period: '2026-09',
      currency: 'all',
      account: 'all',
    })
    expect(view.avgMonthlySpent).toBe(110)
    expect(view.avgMonthlyFixed).toBe(110)
    expect(view.avgMonthlyVariable).toBe(0)
  })
})
