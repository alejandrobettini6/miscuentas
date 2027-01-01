import type {
  AccountType,
  Category,
  Currency,
  AiProvider,
  MonthMode,
  OfflineOperationStatus,
  OfflineOperationType,
  PeriodStatus,
  SummaryDisplayMode,
  TripMergeMode,
  TripStatus,
} from './enums'

export interface User {
  id: string
  email: string
}

export interface Settings {
  userId: string
  usdWhite: number
  usdCash: number
  monthlyLimit: number
  /** Categorías personalizadas (OTHER + nombre); viven en settings, no en el enum. */
  customCategories: string[]
  /** Fuentes de ingreso (ej. Trabajo, Freelance). */
  incomeSources: string[]
  enabledAccounts: AccountType[]
  enabledCurrencies: Currency[]
  enabledFixedCategories: Category[]
  monthMode: MonthMode
  /** Moneda en la que se expresan límites y totales cuando hay ARS y USD. */
  accountingCurrency: Currency
  summaryDisplayMode: SummaryDisplayMode
  onboardingCompleted: boolean
  tripsModuleEnabled: boolean
  /** Cajitas de ahorro (apps, bancos, cash, etc.). */
  savingsLocations: string[]
  savingsBalances: Record<string, number>
  /** Día del mes (1–28) en que se genera cada reporte trimestral. */
  quarterlyReportDay: number
  /**
   * Meses de generación (1–12) para Q1, Q2, Q3 y Q4.
   * Default: abril, julio, octubre y enero.
   */
  quarterlyReportMonths: [number, number, number, number]
  aiProvider: AiProvider
  updatedAt: string
}

export interface Period {
  id: string
  userId: string
  label: string
  yearMonth: string
  status: PeriodStatus
  startedAt: string
  closedAt: string | null
  monthlyLimitSnapshot: number | null
  /** Seteado al sumar ahorro del cierre; no se muestra en UI. */
  savingsAppliedAt: string | null
  savingsAppliedAmount: number | null
  savingsAppliedLocation: string | null
}

export interface Expense {
  id: string
  userId: string
  periodId: string
  accountType: AccountType
  category: Category
  description: string | null
  originalCurrency: Currency
  originalAmount: number
  exchangeRate: number
  usdAmount: number
  /** Si no es null, este movimiento usa siempre esta cotización ARS/USD. */
  customExchangeRate: number | null
  createdAt: string
  updatedAt: string
}

export interface OfflineOperation {
  id: string
  type: OfflineOperationType
  payload: unknown
  createdAt: string
  status: OfflineOperationStatus
  attempts: number
  lastError: string | null
}

export interface CategoryRow {
  category: Category
  description: string | null
  label: string
  totalUsd: number
  lastExpense: Expense | null
  isOtrosGrande: boolean
}

/** Fila consolidada Blanco + Negro (pestaña Totales). */
export interface CombinedCategoryRow {
  category: Category
  description: string | null
  label: string
  isOtrosGrande: boolean
  totalCombined: number
  totalWhite: number
  totalCash: number
  /** Último movimiento de la categoría en Blanco o Negro. */
  lastExpense: Expense | null
}

export interface MonthlySummary {
  totalWhite: number
  totalCash: number
  totalSpent: number
  available: number
  remainingPercent: number
}

export interface IncomeRow {
  accountType: AccountType
  label: string
  totalUsd: number
  lastIncome: Income | null
}

export interface Income {
  id: string
  userId: string
  periodId: string
  accountType: AccountType
  description: string
  originalCurrency: Currency
  originalAmount: number
  exchangeRate: number
  usdAmount: number
  createdAt: string
  updatedAt: string
}

export interface IncomeSummary {
  incomeWhite: number
  incomeCash: number
  totalIncome: number
  fixedWhite: number
  fixedCash: number
  totalFixed: number
  variableWhite: number
  variableCash: number
  totalVariable: number
  totalExpenses: number
  savings: number
  savingsWithoutVariable: number
}

export interface CreateIncomeInput {
  periodId: string
  accountType: AccountType
  description: string
  originalCurrency: Currency
  originalAmount: number
}

export interface UpdateIncomeInput {
  accountType?: AccountType
  description?: string
  originalCurrency: Currency
  originalAmount: number
}

export interface CreateExpenseInput {
  /** Optional stable ID used by idempotent imports. */
  id?: string
  periodId: string
  accountType: AccountType
  category: Category
  description?: string | null
  originalCurrency: Currency
  originalAmount: number
  customExchangeRate?: number | null
}

export interface UpdateExpenseInput {
  originalCurrency: Currency
  originalAmount: number
  customExchangeRate?: number | null
  /** Si viene, mueve el gasto a esa cuenta y recalcula la cotización. */
  accountType?: AccountType
}

export interface UpdateSettingsInput {
  usdWhite?: number
  usdCash?: number
  monthlyLimit?: number
  customCategories?: string[]
  incomeSources?: string[]
  enabledAccounts?: AccountType[]
  enabledCurrencies?: Currency[]
  enabledFixedCategories?: Category[]
  monthMode?: MonthMode
  accountingCurrency?: Currency
  summaryDisplayMode?: SummaryDisplayMode
  onboardingCompleted?: boolean
  tripsModuleEnabled?: boolean
  savingsLocations?: string[]
  savingsBalances?: Record<string, number>
  quarterlyReportDay?: number
  quarterlyReportMonths?: [number, number, number, number]
  aiProvider?: AiProvider
}

export interface SavingsLocationRow {
  name: string
  amount: number
}

export interface Trip {
  id: string
  userId: string
  name: string
  status: TripStatus
  budgetMode: SummaryDisplayMode
  budgetLimit: number | null
  countsAgainstMonthly: boolean
  enabledAccounts: AccountType[]
  enabledCurrencies: Currency[]
  enabledCategories: string[]
  customCategories: string[]
  createdAt: string
  closedAt: string | null
  mergedAt: string | null
  mergeMode: TripMergeMode | null
  mergedExpenseIds: string[] | null
  reopenDeadline: string | null
}

export interface TripExpense {
  id: string
  userId: string
  tripId: string
  accountType: AccountType
  category: string
  description: string | null
  originalCurrency: Currency
  originalAmount: number
  exchangeRate: number
  usdAmount: number
  customExchangeRate: number | null
  createdAt: string
  updatedAt: string
}

export interface TripCategoryRow {
  category: string
  description: string | null
  label: string
  totalUsd: number
  lastExpense: TripExpense | null
  isOtrosGrande: boolean
}

export interface CreateTripInput {
  name?: string
  budgetMode: SummaryDisplayMode
  budgetLimit?: number | null
  countsAgainstMonthly?: boolean
  enabledAccounts: AccountType[]
  enabledCurrencies: Currency[]
  enabledCategories: string[]
}

export interface UpdateTripInput {
  name?: string
  budgetMode?: SummaryDisplayMode
  budgetLimit?: number | null
  countsAgainstMonthly?: boolean
  enabledAccounts?: AccountType[]
  enabledCurrencies?: Currency[]
  enabledCategories?: string[]
  customCategories?: string[]
}

export interface CreateTripExpenseInput {
  tripId: string
  accountType: AccountType
  category: string
  description?: string | null
  originalCurrency: Currency
  originalAmount: number
  customExchangeRate?: number | null
}

export interface UpdateTripExpenseInput {
  originalCurrency: Currency
  originalAmount: number
  customExchangeRate?: number | null
}

export type QuarterNumber = 1 | 2 | 3 | 4

export interface QuarterlyReportMonth {
  yearMonth: string
  label: string
  totalSpent: number
  totalIncome: number
  totalFixed?: number
  totalVariable?: number
}

export interface QuarterlyReportCategory {
  key: string
  label: string
  category: Category
  description: string | null
  isOtrosGrande: boolean
  total: number
  totalWhite: number
  totalCash: number
}

export interface QuarterlyReportMovement {
  id: string
  kind: 'expense' | 'income'
  yearMonth: string
  day: number
  label: string
  categoryLabel: string
  accountType: AccountType
  originalCurrency: Currency
  originalAmount: number
  accountingAmount: number
  exchangeRate: number
  /** Presente en gastos nuevos: categoría fija habilitada vs Otros. */
  isFixed?: boolean
}

export interface QuarterlyReportPayload {
  accountingCurrency: Currency
  enabledCurrencies: Currency[]
  months: QuarterlyReportMonth[]
  categories: QuarterlyReportCategory[]
  movements: QuarterlyReportMovement[]
  totalSpent: number
  totalIncome: number
  totalWhite: number
  totalCash: number
  totalFixed: number
  totalVariable: number
  incomeWhite: number
  incomeCash: number
}

export interface QuarterlyReportTopItem {
  puesto: number
  nombre: string
  total: number
  pct: number
}

export interface QuarterlyReportAnalysis {
  top: QuarterlyReportTopItem[]
  patrones: string[]
  acciones: string[]
  ahorroPosible: string
  provider: AiProvider | 'rules'
}

export interface QuarterlyReport {
  id: string
  userId: string
  year: number
  quarter: QuarterNumber
  periodStart: string
  periodEnd: string
  generatedAt: string
  seenAt: string | null
  payload: QuarterlyReportPayload
  analysis: QuarterlyReportAnalysis
}

export interface ImportAccountsPayload {
  version: 1 | 2
  exportedAt?: string
  settings: {
    usdWhite: number
    usdCash: number
    monthlyLimit: number
    customCategories?: string[]
    incomeSources?: string[]
    enabledAccounts?: AccountType[]
    enabledCurrencies?: Currency[]
    enabledFixedCategories?: Category[]
    monthMode?: MonthMode
    accountingCurrency?: Currency
    summaryDisplayMode?: SummaryDisplayMode
    onboardingCompleted?: boolean
  }
  categories?: string[]
  periods?: Array<{
    id: string
    label: string
    yearMonth: string
    status: PeriodStatus
    startedAt: string
    closedAt: string | null
    monthlyLimitSnapshot?: number | null
  }>
  expenses: Array<{
    id: string
    periodId?: string
    accountType: AccountType
    category: Category
    description: string | null
    originalCurrency: Currency
    originalAmount: number
    exchangeRate: number
    usdAmount: number
    createdAt: string
    updatedAt: string
  }>
  incomes?: Array<{
    id: string
    periodId?: string
    accountType: AccountType
    description: string
    originalCurrency: Currency
    originalAmount: number
    exchangeRate: number
    usdAmount: number
    createdAt: string
    updatedAt: string
  }>
}
