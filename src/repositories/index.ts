import { getDataMode } from '@/config/env'
import { LocalAuthRepository } from './local/LocalAuthRepository'
import { LocalExpenseRepository } from './local/LocalExpenseRepository'
import { LocalImportRepository } from './local/LocalImportRepository'
import { LocalIncomeRepository } from './local/LocalIncomeRepository'
import { LocalPeriodRepository } from './local/LocalPeriodRepository'
import { LocalSettingsRepository } from './local/LocalSettingsRepository'
import { LocalQuarterlyReportRepository } from './local/LocalQuarterlyReportRepository'
import { LocalTripRepository } from './local/LocalTripRepository'
import { SupabaseAuthRepository } from './supabase/SupabaseAuthRepository'
import { SupabaseExpenseRepository } from './supabase/SupabaseExpenseRepository'
import { SupabaseImportRepository } from './supabase/SupabaseImportRepository'
import { SupabaseIncomeRepository } from './supabase/SupabaseIncomeRepository'
import { SupabasePeriodRepository } from './supabase/SupabasePeriodRepository'
import { SupabaseSettingsRepository } from './supabase/SupabaseSettingsRepository'
import { SupabaseQuarterlyReportRepository } from './supabase/SupabaseQuarterlyReportRepository'
import { SupabaseTripRepository } from './supabase/SupabaseTripRepository'
import type {
  AuthRepository,
  ExpenseRepository,
  ImportRepository,
  IncomeRepository,
  PeriodRepository,
  QuarterlyReportRepository,
  SettingsRepository,
  TripRepository,
} from './interfaces'

let authRepo: AuthRepository | null = null
let settingsRepo: SettingsRepository | null = null
let expenseRepo: ExpenseRepository | null = null
let incomeRepo: IncomeRepository | null = null
let periodRepo: PeriodRepository | null = null
let importRepo: ImportRepository | null = null
let tripRepo: TripRepository | null = null
let quarterlyReportRepo: QuarterlyReportRepository | null = null

export function getAuthRepository(): AuthRepository {
  if (!authRepo) {
    authRepo =
      getDataMode() === 'supabase'
        ? new SupabaseAuthRepository()
        : new LocalAuthRepository()
  }
  return authRepo
}

export function getSettingsRepository(): SettingsRepository {
  if (!settingsRepo) {
    settingsRepo =
      getDataMode() === 'supabase'
        ? new SupabaseSettingsRepository()
        : new LocalSettingsRepository()
  }
  return settingsRepo
}

export function getExpenseRepository(): ExpenseRepository {
  if (!expenseRepo) {
    expenseRepo =
      getDataMode() === 'supabase'
        ? new SupabaseExpenseRepository()
        : new LocalExpenseRepository()
  }
  return expenseRepo
}

export function getIncomeRepository(): IncomeRepository {
  if (!incomeRepo) {
    incomeRepo =
      getDataMode() === 'supabase'
        ? new SupabaseIncomeRepository()
        : new LocalIncomeRepository()
  }
  return incomeRepo
}

export function getPeriodRepository(): PeriodRepository {
  if (!periodRepo) {
    periodRepo =
      getDataMode() === 'supabase'
        ? new SupabasePeriodRepository()
        : new LocalPeriodRepository()
  }
  return periodRepo
}

export function getImportRepository(): ImportRepository {
  if (!importRepo) {
    importRepo =
      getDataMode() === 'supabase'
        ? new SupabaseImportRepository()
        : new LocalImportRepository()
  }
  return importRepo
}

export function getTripRepository(): TripRepository {
  if (!tripRepo) {
    tripRepo =
      getDataMode() === 'supabase'
        ? new SupabaseTripRepository()
        : new LocalTripRepository()
  }
  return tripRepo
}

export function getQuarterlyReportRepository(): QuarterlyReportRepository {
  if (!quarterlyReportRepo) {
    quarterlyReportRepo =
      getDataMode() === 'supabase'
        ? new SupabaseQuarterlyReportRepository()
        : new LocalQuarterlyReportRepository()
  }
  return quarterlyReportRepo
}
