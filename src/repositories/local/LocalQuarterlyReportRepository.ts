import { STORAGE_KEYS } from '@/constants/storage'
import { readJson, writeJson } from '@/lib/localStorage'
import type { QuarterlyReport } from '@/types/models'
import type { QuarterlyReportRepository } from '../interfaces'

function reportsKey(userId: string): string {
  return `${STORAGE_KEYS.QUARTERLY_REPORTS}:${userId}`
}

export class LocalQuarterlyReportRepository implements QuarterlyReportRepository {
  async list(userId: string): Promise<QuarterlyReport[]> {
    return readJson<QuarterlyReport[]>(reportsKey(userId), []).sort(compareReports)
  }

  async upsert(userId: string, report: QuarterlyReport): Promise<QuarterlyReport> {
    const all = await this.list(userId)
    const index = all.findIndex(
      (item) => item.year === report.year && item.quarter === report.quarter,
    )
    if (index >= 0) all[index] = report
    else all.push(report)
    writeJson(reportsKey(userId), all)
    return report
  }

  async markSeen(userId: string, reportId: string, seenAt: string): Promise<void> {
    const all = await this.list(userId)
    const next = all.map((item) =>
      item.id === reportId ? { ...item, seenAt } : item,
    )
    writeJson(reportsKey(userId), next)
  }

  async pruneBeforeYear(userId: string, minYear: number): Promise<void> {
    const all = await this.list(userId)
    writeJson(
      reportsKey(userId),
      all.filter((item) => item.year >= minYear),
    )
  }
}

function compareReports(a: QuarterlyReport, b: QuarterlyReport): number {
  return b.year - a.year || b.quarter - a.quarter
}
