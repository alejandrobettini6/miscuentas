import { getQuarterlyReportRepository } from '@/repositories'
import type {
  Expense,
  Income,
  Period,
  QuarterlyReport,
  QuarterNumber,
  Settings,
} from '@/types/models'
import { createId } from '@/utils/id'
import {
  isYearRetained,
  listDueQuarters,
  monthsForQuarter,
  reportKey,
  retentionYears,
  type QuarterSchedule,
} from './QuarterCalendar'
import { QuarterReportAiService } from './QuarterReportAiService'
import {
  buildQuarterReportPayload,
  hasQuarterData,
} from './QuarterReportBuilder'

export interface QuarterReportSyncInput {
  userId: string
  settings: Settings
  periods: Period[]
  expenses: Expense[]
  incomes: Income[]
  now?: Date
}

export class QuarterReportService {
  static scheduleFromSettings(settings: Settings): QuarterSchedule {
    return {
      day: settings.quarterlyReportDay,
      months: settings.quarterlyReportMonths,
    }
  }

  static async list(userId: string, now = new Date()): Promise<QuarterlyReport[]> {
    const repo = getQuarterlyReportRepository()
    const minYear = Math.min(...retentionYears(now))
    await repo.pruneBeforeYear(userId, minYear)
    const reports = await repo.list(userId)
    return reports.filter((report) => isYearRetained(report.year, now))
  }

  static async syncDueReports(
    input: QuarterReportSyncInput,
  ): Promise<QuarterlyReport[]> {
    const now = input.now ?? new Date()
    const existing = await this.list(input.userId, now)
    const existingKeys = new Set(
      existing.map((report) => reportKey(report.year, report.quarter)),
    )
    const due = listDueQuarters(now, this.scheduleFromSettings(input.settings))
    const source = {
      periods: input.periods,
      expenses: input.expenses,
      incomes: input.incomes,
      settings: input.settings,
    }

    for (const item of due) {
      if (existingKeys.has(reportKey(item.year, item.quarter))) continue
      if (!hasQuarterData(source, item.year, item.quarter)) continue
      const report = await this.generateOne(
        input.userId,
        input.settings,
        source,
        item.year,
        item.quarter,
        now,
      )
      existing.push(report)
    }

    return existing.sort((a, b) => b.year - a.year || b.quarter - a.quarter)
  }

  static async markSeen(
    userId: string,
    reportId: string,
    now = new Date(),
  ): Promise<void> {
    await getQuarterlyReportRepository().markSeen(
      userId,
      reportId,
      now.toISOString(),
    )
  }

  static latestUnseen(reports: QuarterlyReport[]): QuarterlyReport | null {
    return reports.find((report) => !report.seenAt) ?? null
  }

  private static async generateOne(
    userId: string,
    settings: Settings,
    source: {
      periods: Period[]
      expenses: Expense[]
      incomes: Income[]
      settings: Settings
    },
    year: number,
    quarter: QuarterNumber,
    now: Date,
  ): Promise<QuarterlyReport> {
    const months = monthsForQuarter(year, quarter)
    const payload = buildQuarterReportPayload(source, year, quarter)
    const analysis = await QuarterReportAiService.analyze(
      userId,
      payload,
      settings.aiProvider,
    )
    const report: QuarterlyReport = {
      id: createId(),
      userId,
      year,
      quarter,
      periodStart: months[0]!,
      periodEnd: months[2]!,
      generatedAt: now.toISOString(),
      seenAt: null,
      payload,
      analysis,
    }
    return getQuarterlyReportRepository().upsert(userId, report)
  }
}
