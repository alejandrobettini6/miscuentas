import { DEFAULT_SETTINGS } from '@/constants/categories'
import type { QuarterNumber } from '@/types/models'

export const QUARTER_RETENTION_YEARS = 3

export interface QuarterRef {
  year: number
  quarter: QuarterNumber
}

export interface QuarterSchedule {
  day: number
  months: [number, number, number, number]
}

const DEFAULT_SCHEDULE: QuarterSchedule = {
  day: DEFAULT_SETTINGS.quarterlyReportDay,
  months: [...DEFAULT_SETTINGS.quarterlyReportMonths] as [
    number,
    number,
    number,
    number,
  ],
}

const MONTH_SHORT = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
]

export function parseYearMonth(
  yearMonth: string,
): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (!year || month < 1 || month > 12) return null
  return { year, month }
}

export function quarterFromYearMonth(yearMonth: string): QuarterRef | null {
  const parsed = parseYearMonth(yearMonth)
  if (!parsed) return null
  const quarter = (Math.ceil(parsed.month / 3) as QuarterNumber)
  return { year: parsed.year, quarter }
}

export function monthsForQuarter(year: number, quarter: QuarterNumber): string[] {
  const startMonth = (quarter - 1) * 3 + 1
  return [0, 1, 2].map((offset) => {
    const month = startMonth + offset
    return `${year}-${String(month).padStart(2, '0')}`
  })
}

export function quarterLabel(year: number, quarter: QuarterNumber): string {
  const months = monthsForQuarter(year, quarter)
  const first = parseYearMonth(months[0]!)
  const last = parseYearMonth(months[2]!)
  if (!first || !last) return `T${quarter} ${year}`
  return `T${quarter} ${year} · ${MONTH_SHORT[first.month - 1]}–${MONTH_SHORT[last.month - 1]}`
}

export function generationDate(
  year: number,
  quarter: QuarterNumber,
  schedule: QuarterSchedule = DEFAULT_SCHEDULE,
): Date {
  const month = schedule.months[quarter - 1] ?? DEFAULT_SCHEDULE.months[quarter - 1]!
  const generationYear = quarter === 4 ? year + 1 : year
  return new Date(generationYear, month - 1, schedule.day)
}

export function isQuarterDue(
  year: number,
  quarter: QuarterNumber,
  now: Date,
  schedule: QuarterSchedule = DEFAULT_SCHEDULE,
): boolean {
  const due = generationDate(year, quarter, schedule)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return today.getTime() >= due.getTime()
}

export function retentionYears(now = new Date()): number[] {
  const current = now.getFullYear()
  return [current, current - 1, current - 2]
}

export function isYearRetained(year: number, now = new Date()): boolean {
  return retentionYears(now).includes(year)
}

export function listDueQuarters(
  now = new Date(),
  schedule: QuarterSchedule = DEFAULT_SCHEDULE,
): QuarterRef[] {
  const years = retentionYears(now)
  const due: QuarterRef[] = []
  for (const year of years) {
    for (const quarter of [1, 2, 3, 4] as QuarterNumber[]) {
      if (isQuarterDue(year, quarter, now, schedule)) {
        due.push({ year, quarter })
      }
    }
  }
  return due.sort((a, b) => a.year - b.year || a.quarter - b.quarter)
}

export function reportKey(year: number, quarter: QuarterNumber): string {
  return `${year}-Q${quarter}`
}
