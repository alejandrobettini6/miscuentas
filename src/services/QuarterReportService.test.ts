import { describe, expect, it } from 'vitest'
import { retentionYears } from './QuarterCalendar'
import { QuarterReportService } from './QuarterReportService'
import type { QuarterlyReport } from '@/types/models'

describe('QuarterReportService', () => {
  it('elige el reporte más reciente no visto', () => {
    const reports = [
      { id: 'a', seenAt: '2026-10-11', year: 2026, quarter: 3 },
      { id: 'b', seenAt: null, year: 2026, quarter: 2 },
      { id: 'c', seenAt: null, year: 2026, quarter: 1 },
    ] as QuarterlyReport[]
    expect(QuarterReportService.latestUnseen(reports)?.id).toBe('b')
  })

  it('la ventana de retención cubre 3 años', () => {
    expect(retentionYears(new Date(2026, 0, 10))).toEqual([2026, 2025, 2024])
  })
})
