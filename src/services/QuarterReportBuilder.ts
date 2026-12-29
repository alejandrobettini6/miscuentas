import { CATEGORY_LABELS } from '@/constants/categories'
import { AccountType, Category, Currency } from '@/types/enums'
import type {
  Expense,
  Income,
  Period,
  QuarterlyReportCategory,
  QuarterlyReportMovement,
  QuarterlyReportPayload,
  QuarterNumber,
  Settings,
} from '@/types/models'
import { getMonthLabelFromKey } from '@/utils/date'
import {
  accountingAmount,
  accountingAmountFromRecord,
  resolveAccountingCurrency,
  type ExchangeRates,
} from './AccountingCurrency'
import { CategoryAggregator } from './CategoryAggregator'
import { monthsForQuarter } from './QuarterCalendar'
import { VisibilityProjector } from './VisibilityProjector'

export interface QuarterReportSource {
  periods: Period[]
  expenses: Expense[]
  incomes: Income[]
  settings: Settings
}

export function hasQuarterData(
  source: QuarterReportSource,
  year: number,
  quarter: QuarterNumber,
): boolean {
  const payload = buildQuarterReportPayload(source, year, quarter)
  return payload.movements.length > 0
}

export function buildQuarterReportPayload(
  source: QuarterReportSource,
  year: number,
  quarter: QuarterNumber,
): QuarterlyReportPayload {
  const { periods, expenses, incomes, settings } = source
  const yearMonths = monthsForQuarter(year, quarter)
  const monthSet = new Set(yearMonths)
  const periodById = new Map(periods.map((period) => [period.id, period]))
  const periodIds = new Set(
    periods
      .filter((period) => monthSet.has(period.yearMonth))
      .map((period) => period.id),
  )

  const visibleExpenses = VisibilityProjector.project(expenses, settings).filter(
    (expense) => periodIds.has(expense.periodId),
  )
  const enabledAccounts = new Set(settings.enabledAccounts)
  const visibleIncomes = incomes.filter(
    (income) =>
      periodIds.has(income.periodId) && enabledAccounts.has(income.accountType),
  )

  const accountingCurrency = resolveAccountingCurrency(settings)
  const rates: ExchangeRates = {
    usdWhite: settings.usdWhite,
    usdCash: settings.usdCash,
  }

  const combined = CategoryAggregator.buildCombinedRows(
    visibleExpenses,
    settings.customCategories,
    settings.enabledFixedCategories,
    accountingCurrency,
    rates,
  )

  const categories: QuarterlyReportCategory[] = combined
    .filter((row) => row.totalCombined !== 0)
    .map((row) => ({
      key: `${row.category}:${row.description ?? ''}:${row.isOtrosGrande ? '1' : '0'}`,
      label: row.label,
      category: row.category,
      description: row.description,
      isOtrosGrande: row.isOtrosGrande,
      total: row.totalCombined,
      totalWhite: row.totalWhite,
      totalCash: row.totalCash,
    }))
    .sort((a, b) => b.total - a.total)

  const months = yearMonths.map((yearMonth) => {
    const monthPeriodIds = new Set(
      periods
        .filter((period) => period.yearMonth === yearMonth)
        .map((period) => period.id),
    )
    const monthExpenses = visibleExpenses.filter((expense) =>
      monthPeriodIds.has(expense.periodId),
    )
    const monthIncomes = visibleIncomes.filter((income) =>
      monthPeriodIds.has(income.periodId),
    )
    return {
      yearMonth,
      label: getMonthLabelFromKey(yearMonth),
      totalSpent: sumExpenses(monthExpenses, accountingCurrency, rates),
      totalIncome: sumIncomes(monthIncomes, accountingCurrency, rates),
    }
  })

  const expenseMovements: QuarterlyReportMovement[] = visibleExpenses.map(
    (expense) => {
      const period = periodById.get(expense.periodId)
      return {
        id: expense.id,
        kind: 'expense',
        yearMonth: period?.yearMonth ?? '',
        day: dayOf(expense.createdAt),
        label: expenseLabel(expense, settings.customCategories),
        categoryLabel: expenseLabel(expense, settings.customCategories),
        accountType: expense.accountType,
        originalCurrency: expense.originalCurrency,
        originalAmount: expense.originalAmount,
        accountingAmount: accountingAmount(expense, accountingCurrency, rates),
        exchangeRate: expense.exchangeRate,
      }
    },
  )

  const incomeMovements: QuarterlyReportMovement[] = visibleIncomes.map(
    (income) => {
      const period = periodById.get(income.periodId)
      return {
        id: income.id,
        kind: 'income',
        yearMonth: period?.yearMonth ?? '',
        day: dayOf(income.createdAt),
        label: income.description || 'Ingreso',
        categoryLabel: 'Ingreso',
        accountType: income.accountType,
        originalCurrency: income.originalCurrency,
        originalAmount: income.originalAmount,
        accountingAmount: accountingAmountFromRecord(
          income,
          accountingCurrency,
          rates,
        ),
        exchangeRate: income.exchangeRate,
      }
    },
  )

  const totalSpent = sumExpenses(visibleExpenses, accountingCurrency, rates)
  const totalIncome = sumIncomes(visibleIncomes, accountingCurrency, rates)
  const totalWhite = sumExpenses(
    visibleExpenses.filter((expense) => expense.accountType === AccountType.WHITE),
    accountingCurrency,
    rates,
  )
  const totalCash = sumExpenses(
    visibleExpenses.filter((expense) => expense.accountType === AccountType.CASH),
    accountingCurrency,
    rates,
  )
  const fixedSet = new Set(settings.enabledFixedCategories)
  const totalFixed = sumExpenses(
    visibleExpenses.filter(
      (expense) =>
        expense.category !== Category.OTHER && fixedSet.has(expense.category),
    ),
    accountingCurrency,
    rates,
  )
  const totalVariable = round(totalSpent - totalFixed)

  return {
    accountingCurrency,
    enabledCurrencies: [...settings.enabledCurrencies],
    months,
    categories,
    movements: [...expenseMovements, ...incomeMovements].sort(compareMovements),
    totalSpent,
    totalIncome,
    totalWhite,
    totalCash,
    totalFixed,
    totalVariable,
    incomeWhite: sumIncomes(
      visibleIncomes.filter((income) => income.accountType === AccountType.WHITE),
      accountingCurrency,
      rates,
    ),
    incomeCash: sumIncomes(
      visibleIncomes.filter((income) => income.accountType === AccountType.CASH),
      accountingCurrency,
      rates,
    ),
  }
}

function expenseLabel(expense: Expense, customCategories: string[]): string {
  if (expense.category === Category.OTHER && expense.description) {
    const custom = customCategories.find(
      (name) => name.trim().toLowerCase() === expense.description!.trim().toLowerCase(),
    )
    return custom ?? expense.description
  }
  return CATEGORY_LABELS[expense.category]
}

function dayOf(iso: string): number {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 1 : date.getDate()
}

function compareMovements(
  a: QuarterlyReportMovement,
  b: QuarterlyReportMovement,
): number {
  if (a.yearMonth !== b.yearMonth) return b.yearMonth.localeCompare(a.yearMonth)
  return b.day - a.day
}

function sumExpenses(
  expenses: Expense[],
  currency: Currency,
  rates: ExchangeRates,
): number {
  return round(
    expenses.reduce(
      (acc, expense) => acc + accountingAmount(expense, currency, rates),
      0,
    ),
  )
}

function sumIncomes(
  incomes: Income[],
  currency: Currency,
  rates: ExchangeRates,
): number {
  return round(
    incomes.reduce(
      (acc, income) => acc + accountingAmountFromRecord(income, currency, rates),
      0,
    ),
  )
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
