import type {
  CreateExpenseInput,
  CreateTripExpenseInput,
  CreateTripInput,
  Expense,
  ImportAccountsPayload,
  Income,
  Period,
  QuarterlyReport,
  Settings,
  Trip,
  TripExpense,
  UpdateExpenseInput,
  UpdateSettingsInput,
  UpdateTripExpenseInput,
  UpdateTripInput,
  CreateIncomeInput,
  UpdateIncomeInput,
  User,
} from '@/types/models'

export type AuthEvent =
  | 'SIGNED_IN'
  | 'SIGNED_OUT'
  | 'PASSWORD_RECOVERY'
  | 'TOKEN_REFRESHED'
  | 'USER_UPDATED'

export interface AuthRepository {
  getSession(): Promise<User | null>
  login(email: string, password: string): Promise<User>
  loginWithGoogle(): Promise<void>
  resetPassword(email: string): Promise<void>
  updatePassword(password: string): Promise<void>
  logout(): Promise<void>
  onAuthStateChange(
    callback: (user: User | null, event?: AuthEvent) => void,
  ): () => void
}

export interface SettingsRepository {
  get(userId: string): Promise<Settings>
  update(userId: string, input: UpdateSettingsInput): Promise<Settings>
}

export interface PeriodRepository {
  list(userId: string): Promise<Period[]>
  getActive(userId: string): Promise<Period | null>
  ensureActive(userId: string, monthlyLimit: number): Promise<Period>
  /** Cierra el activo y abre el siguiente. */
  closeAndOpenNext(userId: string, monthlyLimit: number): Promise<Period>
  /** En modo automático: cierra el activo si el mes calendario cambió. */
  rolloverIfNeeded(userId: string, monthlyLimit: number): Promise<Period>
  /**
   * Crea (o reutiliza si ya existe) el período siguiente al último
   * existente, SIN cerrar ni tocar el período activo actual. Permite
   * registrar gastos por adelantado en un mes futuro.
   */
  createNextPeriod(userId: string, monthlyLimit: number): Promise<Period>
  replaceAll(userId: string, periods: Period[]): Promise<void>
  update(userId: string, period: Period): Promise<Period>
}

export interface ExpenseRepository {
  list(userId: string): Promise<Expense[]>
  create(userId: string, input: CreateExpenseInput, settings: Settings): Promise<Expense>
  update(
    userId: string,
    expenseId: string,
    input: UpdateExpenseInput,
    settings: Settings,
  ): Promise<Expense>
  remove(userId: string, expenseId: string): Promise<void>
  /** @deprecated Usar PeriodRepository.closeAndOpenNext */
  resetMonth(userId: string): Promise<void>
  replaceAll(userId: string, expenses: Expense[]): Promise<void>
}

export interface IncomeRepository {
  list(userId: string): Promise<Income[]>
  create(userId: string, input: CreateIncomeInput, settings: Settings): Promise<Income>
  update(
    userId: string,
    incomeId: string,
    input: UpdateIncomeInput,
    settings: Settings,
  ): Promise<Income>
  remove(userId: string, incomeId: string): Promise<void>
  replaceAll(userId: string, incomes: Income[]): Promise<void>
}

export interface TripRepository {
  listTrips(userId: string): Promise<Trip[]>
  createTrip(userId: string, input: CreateTripInput): Promise<Trip>
  updateTrip(userId: string, tripId: string, input: UpdateTripInput): Promise<Trip>
  closeTrip(userId: string, tripId: string): Promise<Trip>
  reopenTrip(userId: string, tripId: string): Promise<Trip>
  deleteTrip(userId: string, tripId: string): Promise<void>

  listExpenses(userId: string, tripId: string): Promise<TripExpense[]>
  createExpense(
    userId: string,
    input: CreateTripExpenseInput,
    trip: Trip,
    settings: Settings,
  ): Promise<TripExpense>
  updateExpense(
    userId: string,
    expenseId: string,
    input: UpdateTripExpenseInput,
    trip: Trip,
    settings: Settings,
  ): Promise<TripExpense>
  removeExpense(userId: string, expenseId: string): Promise<void>

  setMergeData(
    userId: string,
    tripId: string,
    mergeMode: string,
    mergedExpenseIds: string[],
  ): Promise<void>
  clearMergeData(userId: string, tripId: string): Promise<void>
}

export interface ImportRepository {
  replaceAll(userId: string, payload: NormalizedImportPayload): Promise<void>
}

export interface QuarterlyReportRepository {
  list(userId: string): Promise<QuarterlyReport[]>
  upsert(userId: string, report: QuarterlyReport): Promise<QuarterlyReport>
  markSeen(userId: string, reportId: string, seenAt: string): Promise<void>
  pruneBeforeYear(userId: string, minYear: number): Promise<void>
}

export interface NormalizedImportPayload {
  settings: Settings
  periods: Period[]
  expenses: Expense[]
  incomes: Income[]
  source: ImportAccountsPayload
}
