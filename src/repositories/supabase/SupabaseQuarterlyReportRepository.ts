import { getSupabaseClient } from '@/lib/supabaseClient'
import type {
  QuarterNumber,
  QuarterlyReport,
  QuarterlyReportAnalysis,
  QuarterlyReportPayload,
} from '@/types/models'
import type { QuarterlyReportRepository } from '../interfaces'

const MIGRATION_HINT =
  'Falta migración en Supabase: ejecutá supabase/migration_quarterly_reports.sql en el SQL Editor.'

interface ReportRow {
  id: string
  user_id: string
  year: number
  quarter: number
  period_start: string
  period_end: string
  generated_at: string
  seen_at: string | null
  payload: QuarterlyReportPayload
  analysis: QuarterlyReportAnalysis
}

function mapRow(row: ReportRow): QuarterlyReport {
  return {
    id: row.id,
    userId: row.user_id,
    year: row.year,
    quarter: row.quarter as QuarterNumber,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    generatedAt: row.generated_at,
    seenAt: row.seen_at,
    payload: row.payload,
    analysis: row.analysis,
  }
}

function toRow(report: QuarterlyReport) {
  return {
    id: report.id,
    user_id: report.userId,
    year: report.year,
    quarter: report.quarter,
    period_start: report.periodStart,
    period_end: report.periodEnd,
    generated_at: report.generatedAt,
    seen_at: report.seenAt,
    payload: report.payload,
    analysis: report.analysis,
  }
}

function wrapError(error: { message?: string } | null): never {
  const message = error?.message ?? ''
  if (message.includes('quarterly_reports') || message.includes('schema cache')) {
    throw new Error(MIGRATION_HINT)
  }
  throw error
}

export class SupabaseQuarterlyReportRepository
  implements QuarterlyReportRepository
{
  async list(userId: string): Promise<QuarterlyReport[]> {
    const { data, error } = await getSupabaseClient()
      .from('quarterly_reports')
      .select('*')
      .eq('user_id', userId)
      .order('year', { ascending: false })
      .order('quarter', { ascending: false })
    if (error) wrapError(error)
    return ((data ?? []) as ReportRow[]).map(mapRow)
  }

  async upsert(userId: string, report: QuarterlyReport): Promise<QuarterlyReport> {
    const { data, error } = await getSupabaseClient()
      .from('quarterly_reports')
      .upsert(toRow({ ...report, userId }), { onConflict: 'user_id,year,quarter' })
      .select('*')
      .single()
    if (error) wrapError(error)
    return mapRow(data as ReportRow)
  }

  async markSeen(userId: string, reportId: string, seenAt: string): Promise<void> {
    const { error } = await getSupabaseClient()
      .from('quarterly_reports')
      .update({ seen_at: seenAt })
      .eq('user_id', userId)
      .eq('id', reportId)
    if (error) wrapError(error)
  }

  async pruneBeforeYear(userId: string, minYear: number): Promise<void> {
    const { error } = await getSupabaseClient()
      .from('quarterly_reports')
      .delete()
      .eq('user_id', userId)
      .lt('year', minYear)
    if (error) wrapError(error)
  }
}
