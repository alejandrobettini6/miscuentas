import { AccountType, Category, Currency } from '@/types/enums'
import type {
  QuarterlyReportCategory,
  QuarterlyReportMonth,
  QuarterlyReportMovement,
  QuarterlyReportPayload,
} from '@/types/models'

export type ReportPeriodFilter = 'all' | string
export type ReportCurrencyFilter = 'all' | Currency
export type ReportAccountFilter = 'all' | AccountType

export interface QuarterlyReportFilters {
  period: ReportPeriodFilter
  currency: ReportCurrencyFilter
  account: ReportAccountFilter
}

export interface QuarterlyReportView {
  accountingCurrency: Currency
  displayCurrency: Currency
  months: QuarterlyReportMonth[]
  categories: QuarterlyReportCategory[]
  movements: QuarterlyReportMovement[]
  expenses: QuarterlyReportMovement[]
  totalSpent: number
  totalIncome: number
  balance: number
  totalWhite: number
  totalCash: number
  totalFixed: number
  totalVariable: number
  avgMonthlySpent: number
  avgMonthlyFixed: number
  avgMonthlyVariable: number
}

export const DEFAULT_REPORT_FILTERS: QuarterlyReportFilters = {
  period: 'all',
  currency: 'all',
  account: 'all',
}

export function filterQuarterReport(
  payload: QuarterlyReportPayload,
  filters: QuarterlyReportFilters,
): QuarterlyReportView {
  const displayCurrency =
    filters.currency === 'all' ? payload.accountingCurrency : filters.currency

  const matchesAccountAndCurrency = (movement: QuarterlyReportMovement) => {
    if (filters.account !== 'all' && movement.accountType !== filters.account) {
      return false
    }
    if (
      filters.currency !== 'all' &&
      movement.originalCurrency !== filters.currency
    ) {
      return false
    }
    return true
  }

  const movements = payload.movements.filter((movement) => {
    if (filters.period !== 'all' && movement.yearMonth !== filters.period) {
      return false
    }
    return matchesAccountAndCurrency(movement)
  })

  const expenses = movements.filter((movement) => movement.kind === 'expense')
  const incomes = movements.filter((movement) => movement.kind === 'income')
  const amountOf = (movement: QuarterlyReportMovement) =>
    filters.currency === 'all'
      ? movement.accountingAmount
      : movement.originalAmount

  const totalSpent = round(expenses.reduce((acc, item) => acc + amountOf(item), 0))
  const totalIncome = round(incomes.reduce((acc, item) => acc + amountOf(item), 0))
  const totalWhite = round(
    expenses
      .filter((item) => item.accountType === AccountType.WHITE)
      .reduce((acc, item) => acc + amountOf(item), 0),
  )
  const totalCash = round(
    expenses
      .filter((item) => item.accountType === AccountType.CASH)
      .reduce((acc, item) => acc + amountOf(item), 0),
  )

  const categoryMap = new Map<string, QuarterlyReportCategory>()
  for (const expense of expenses) {
    const current = categoryMap.get(expense.categoryLabel) ?? {
      key: expense.categoryLabel,
      label: expense.categoryLabel,
      category:
        payload.categories.find((row) => row.label === expense.categoryLabel)
          ?.category ?? Category.OTHER,
      description: null,
      isOtrosGrande: false,
      total: 0,
      totalWhite: 0,
      totalCash: 0,
    }
    const amount = amountOf(expense)
    current.total = round(current.total + amount)
    if (expense.accountType === AccountType.WHITE) {
      current.totalWhite = round(current.totalWhite + amount)
    } else {
      current.totalCash = round(current.totalCash + amount)
    }
    const source = payload.categories.find((row) => row.label === expense.categoryLabel)
    if (source) {
      current.category = source.category
      current.description = source.description
      current.isOtrosGrande = source.isOtrosGrande
      current.key = source.key
    }
    categoryMap.set(expense.categoryLabel, current)
  }

  const categories = [...categoryMap.values()].sort((a, b) => b.total - a.total)
  const monthKeys =
    filters.period === 'all'
      ? payload.months.map((month) => month.yearMonth)
      : [filters.period]

  const months = monthKeys.map((yearMonth) => {
    const source = payload.months.find((month) => month.yearMonth === yearMonth)
    const monthExpenses = expenses.filter((item) => item.yearMonth === yearMonth)
    const monthIncomes = incomes.filter((item) => item.yearMonth === yearMonth)
    const monthSpent = round(
      monthExpenses.reduce((acc, item) => acc + amountOf(item), 0),
    )
    const monthFixed = round(
      monthExpenses
        .filter((item) => expenseIsFixed(item, payload))
        .reduce((acc, item) => acc + amountOf(item), 0),
    )
    return {
      yearMonth,
      label: source?.label ?? yearMonth,
      totalSpent: monthSpent,
      totalIncome: round(
        monthIncomes.reduce((acc, item) => acc + amountOf(item), 0),
      ),
      totalFixed: monthFixed,
      totalVariable: round(monthSpent - monthFixed),
    }
  })

  const totalFixed = round(
    expenses
      .filter((item) => expenseIsFixed(item, payload))
      .reduce((acc, item) => acc + amountOf(item), 0),
  )
  const totalVariable = round(totalSpent - totalFixed)

  const quarterExpenses = payload.movements.filter(
    (movement) =>
      movement.kind === 'expense' && matchesAccountAndCurrency(movement),
  )
  const monthCount = Math.max(payload.months.length, 1)
  const quarterSpent = round(
    quarterExpenses.reduce((acc, item) => acc + amountOf(item), 0),
  )
  const quarterFixed = round(
    quarterExpenses
      .filter((item) => expenseIsFixed(item, payload))
      .reduce((acc, item) => acc + amountOf(item), 0),
  )
  const quarterVariable = round(quarterSpent - quarterFixed)

  return {
    accountingCurrency: payload.accountingCurrency,
    displayCurrency,
    months,
    categories,
    movements,
    expenses,
    totalSpent,
    totalIncome,
    balance: round(totalIncome - totalSpent),
    totalWhite,
    totalCash,
    totalFixed,
    totalVariable,
    avgMonthlySpent: round(quarterSpent / monthCount),
    avgMonthlyFixed: round(quarterFixed / monthCount),
    avgMonthlyVariable: round(quarterVariable / monthCount),
  }
}

export function expenseIsFixed(
  expense: QuarterlyReportMovement,
  payload: QuarterlyReportPayload,
): boolean {
  if (typeof expense.isFixed === 'boolean') return expense.isFixed
  const source = payload.categories.find(
    (row) => row.label === expense.categoryLabel,
  )
  if (!source) return false
  return source.category !== Category.OTHER
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
