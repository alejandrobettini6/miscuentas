import { describe, expect, it } from 'vitest'
import {
  generationDate,
  isQuarterDue,
  isYearRetained,
  listDueQuarters,
  monthsForQuarter,
  quarterFromYearMonth,
  retentionYears,
} from './QuarterCalendar'

describe('QuarterCalendar', () => {
  it('arma trimestres calendario', () => {
    expect(quarterFromYearMonth('2026-01')).toEqual({ year: 2026, quarter: 1 })
    expect(quarterFromYearMonth('2026-07')).toEqual({ year: 2026, quarter: 3 })
    expect(monthsForQuarter(2026, 3)).toEqual(['2026-07', '2026-08', '2026-09'])
    expect(monthsForQuarter(2026, 4)).toEqual(['2026-10', '2026-11', '2026-12'])
  })

  it('genera Q1–Q3 el 10 del mes siguiente y Q4 el 10 de enero del año siguiente', () => {
    expect(generationDate(2026, 1)).toEqual(new Date(2026, 3, 10))
    expect(generationDate(2026, 2)).toEqual(new Date(2026, 6, 10))
    expect(generationDate(2026, 3)).toEqual(new Date(2026, 9, 10))
    expect(generationDate(2026, 4)).toEqual(new Date(2027, 0, 10))
  })

  it('respeta fechas configurables', () => {
    const schedule = { day: 15, months: [5, 8, 11, 2] as [number, number, number, number] }
    expect(generationDate(2026, 1, schedule)).toEqual(new Date(2026, 4, 15))
    expect(generationDate(2026, 4, schedule)).toEqual(new Date(2027, 1, 15))
  })

  it('el 29 dic 2026 ya vencieron Q1–Q3 2026 y todavía no Q4', () => {
    const now = new Date(2026, 11, 29)
    expect(isQuarterDue(2026, 3, now)).toBe(true)
    expect(isQuarterDue(2026, 4, now)).toBe(false)
    const due = listDueQuarters(now)
    expect(due.some((item) => item.year === 2026 && item.quarter === 3)).toBe(true)
    expect(due.some((item) => item.year === 2026 && item.quarter === 4)).toBe(false)
    expect(due.some((item) => item.year === 2024 && item.quarter === 1)).toBe(true)
    expect(due.some((item) => item.year === 2023)).toBe(false)
  })

  it('conserva año actual y los dos anteriores', () => {
    const now = new Date(2026, 11, 29)
    expect(retentionYears(now)).toEqual([2026, 2025, 2024])
    expect(isYearRetained(2024, now)).toBe(true)
    expect(isYearRetained(2023, now)).toBe(false)
  })
})
