/** Contabilidades internas. UI: Blanco / Negro */
export enum AccountType {
  WHITE = 'WHITE',
  CASH = 'CASH',
}

/**
 * Monedas soportadas.
 * Para agregar EUR/GBP: extender este enum, CurrencyConverter y el toggle de moneda en AmountInput.
 */
export enum Currency {
  USD = 'USD',
  ARS = 'ARS',
  // EUR = 'EUR',
  // GBP = 'GBP',
}

export enum Category {
  SUPER = 'SUPER',
  DELIVERY = 'DELIVERY',
  AUTO = 'AUTO',
  SALUD = 'SALUD',
  SERVICIOS = 'SERVICIOS',
  NINA = 'NINA',
  SALIDAS = 'SALIDAS',
  PELO = 'PELO',
  GYM = 'GYM',
  LIMPIEZA = 'LIMPIEZA',
  TAXES = 'TAXES',
  REFUNDS = 'REFUNDS',
  OTHER = 'OTHER',
}

export enum BudgetColor {
  GREEN = 'GREEN',
  YELLOW = 'YELLOW',
  ORANGE = 'ORANGE',
  RED = 'RED',
}

export enum PeriodStatus {
  ACTIVE = 'ACTIVE',
  CLOSED = 'CLOSED',
}

/** Cómo avanza el mes: calendario automático o cierre manual. */
export enum MonthMode {
  AUTOMATIC = 'AUTOMATIC',
  MANUAL = 'MANUAL',
}

/** Cómo se muestra el número principal del resumen mensual. */
export enum SummaryDisplayMode {
  LIMIT = 'LIMIT',
  TOTAL = 'TOTAL',
}

export enum ViewMode {
  EXPENSES = 'EXPENSES',
  INCOME = 'INCOME',
  TRIPS = 'TRIPS',
}

/** Pestaña de gastos: Blanco, Negro o vista consolidada Totales. */
export type ExpenseAccountView = AccountType | 'TOTALS'

export function isTotalsExpenseView(
  view: ExpenseAccountView,
): view is 'TOTALS' {
  return view === 'TOTALS'
}

export enum TripStatus {
  ACTIVE = 'ACTIVE',
  CLOSED = 'CLOSED',
}

export enum TripMergeMode {
  AS_TRIP = 'AS_TRIP',
  INDIVIDUAL = 'INDIVIDUAL',
}

export enum OfflineOperationType {
  CREATE_EXPENSE = 'CREATE_EXPENSE',
  UPDATE_EXPENSE = 'UPDATE_EXPENSE',
  DELETE_EXPENSE = 'DELETE_EXPENSE',
  UPSERT_INCOME = 'UPSERT_INCOME',
  CREATE_INCOME = 'CREATE_INCOME',
  UPDATE_INCOME = 'UPDATE_INCOME',
  DELETE_INCOME = 'DELETE_INCOME',
  UPDATE_SETTINGS = 'UPDATE_SETTINGS',
  RESET_MONTH = 'RESET_MONTH',
  CLOSE_PERIOD = 'CLOSE_PERIOD',
}

export enum OfflineOperationStatus {
  PENDING = 'PENDING',
  FAILED = 'FAILED',
}

/** Proveedor de IA para el análisis de reportes trimestrales. */
export enum AiProvider {
  GEMINI = 'gemini',
  OPENAI = 'openai',
}
