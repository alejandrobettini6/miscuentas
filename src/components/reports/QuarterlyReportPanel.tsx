import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { ACCOUNT_LABELS } from '@/constants/categories'
import { useBackButtonClose } from '@/hooks/useBackButtonClose'
import { buildCategoryChartSlices } from '@/services/CategoryChartData'
import { quarterLabel } from '@/services/QuarterCalendar'
import {
  DEFAULT_REPORT_FILTERS,
  filterQuarterReport,
  type QuarterlyReportFilters,
} from '@/services/QuarterReportFilter'
import { AccountType, Currency } from '@/types/enums'
import type { QuarterlyReport } from '@/types/models'
import { formatMoneyLabel, formatPercent } from '@/utils/formatters'
import { CategorySpendingPieChart } from '@/components/summary/CategorySpendingPieChart'
import { Button } from '@/components/ui/Button'

interface QuarterlyReportPanelProps {
  report: QuarterlyReport
  onClose: () => void
}

export function QuarterlyReportPanel({
  report,
  onClose,
}: QuarterlyReportPanelProps) {
  const [filters, setFilters] = useState<QuarterlyReportFilters>(
    DEFAULT_REPORT_FILTERS,
  )
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [movementsOpen, setMovementsOpen] = useState(false)

  useBackButtonClose(true, onClose)

  const view = useMemo(
    () => filterQuarterReport(report.payload, filters),
    [report.payload, filters],
  )
  const slices = useMemo(
    () =>
      buildCategoryChartSlices(
        view.categories.map((category) => ({
          label: category.label,
          category: category.category,
          description: category.description,
          isOtrosGrande: category.isOtrosGrande,
          amount: category.total,
        })),
      ),
    [view.categories],
  )

  const money = (value: number) => formatMoneyLabel(value, view.displayCurrency)
  const saved = view.balance >= 0
  const maxMonth = Math.max(...view.months.map((month) => month.totalSpent), 1)
  const expenseCount = view.expenses.length
  const top =
    filters.period === 'all' &&
    filters.currency === 'all' &&
    filters.account === 'all'
      ? report.analysis.top
      : view.categories.slice(0, 3).map((category, index) => ({
          puesto: index + 1,
          nombre: category.label,
          total: category.total,
          pct:
            view.totalSpent > 0
              ? Math.round((category.total * 100) / view.totalSpent)
              : 0,
        }))

  const filterSummary = [
    filters.currency === 'all'
      ? 'Pesos y dólares'
      : filters.currency === Currency.USD
        ? 'Solo dólares'
        : 'Solo pesos',
    filters.account === 'all'
      ? 'blanco y negro'
      : filters.account === AccountType.WHITE
        ? 'en blanco'
        : 'en negro',
  ].join(', ')

  return (
    <div className="fixed inset-0 z-[56] overflow-y-auto bg-[var(--bg)]">
      <div className="mx-auto flex min-h-full w-full max-w-[480px] flex-col gap-3 px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold">Tu resumen</h1>
            <p className="text-sm text-[var(--muted)]">
              {quarterLabel(report.year, report.quarter)}
            </p>
          </div>
          <button
            type="button"
            className="flex min-h-11 min-w-11 items-center justify-center"
            aria-label="Cerrar reporte"
            onClick={onClose}
          >
            <X size={22} />
          </button>
        </div>

        <div className="flex overflow-hidden rounded-xl border border-[var(--border)]">
          <FilterButton
            pressed={filters.period === 'all'}
            onClick={() => setFilters((current) => ({ ...current, period: 'all' }))}
          >
            3 meses
          </FilterButton>
          {report.payload.months.map((month) => (
            <FilterButton
              key={month.yearMonth}
              pressed={filters.period === month.yearMonth}
              onClick={() =>
                setFilters((current) => ({ ...current, period: month.yearMonth }))
              }
            >
              {month.label.slice(0, 3)}
            </FilterButton>
          ))}
        </div>

        <details
          className="rounded-2xl bg-[var(--surface)] px-4 py-1"
          open={filtersOpen}
          onToggle={(event) => setFiltersOpen(event.currentTarget.open)}
        >
          <summary className="flex min-h-11 cursor-pointer items-center justify-between text-sm font-semibold">
            {filterSummary}
          </summary>
          <div className="space-y-3 pb-3">
            <Segmented
              label="Moneda"
              value={filters.currency}
              options={[
                { id: 'all', label: 'Ambas' },
                { id: Currency.ARS, label: 'Pesos' },
                { id: Currency.USD, label: 'Dólares' },
              ]}
              onChange={(currency) =>
                setFilters((current) => ({
                  ...current,
                  currency: currency as QuarterlyReportFilters['currency'],
                }))
              }
            />
            <Segmented
              label="Blanco o negro"
              value={filters.account}
              options={[
                { id: 'all', label: 'Ambos' },
                { id: AccountType.WHITE, label: 'Blanco' },
                { id: AccountType.CASH, label: 'Negro' },
              ]}
              onChange={(account) =>
                setFilters((current) => ({
                  ...current,
                  account: account as QuarterlyReportFilters['account'],
                }))
              }
            />
          </div>
        </details>

        <div
          className="rounded-2xl p-4 text-white"
          style={{ background: saved ? 'var(--green)' : 'var(--red)' }}
        >
          <p className="text-sm">
            {saved ? 'Ahorraste en este período' : 'Gastaste más de lo que entró'}
          </p>
          <p className="mt-1 text-3xl font-extrabold tabular-nums">
            {money(view.balance)}
          </p>
          <div className="mt-3 flex justify-between text-sm">
            <span>
              Entró <strong>{money(view.totalIncome)}</strong>
            </span>
            <span>
              Salió <strong>{money(view.totalSpent)}</strong>
            </span>
          </div>
        </div>

        <section className="rounded-2xl border-2 border-[var(--blue)] bg-[var(--surface)] p-4">
          <p className="text-sm font-semibold text-[var(--muted)]">
            Gasto promedio mensual
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">
            {money(view.avgMonthlySpent)}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-[var(--muted)]">Fijos promedio / mes</p>
              <p className="text-base font-semibold tabular-nums">
                {money(view.avgMonthlyFixed)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[var(--muted)]">
                Variables promedio / mes
              </p>
              <p className="text-base font-semibold tabular-nums">
                {money(view.avgMonthlyVariable)}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl bg-[var(--surface)] p-4">
          <h2 className="text-base font-extrabold">En qué se fue</h2>
          <div className="mt-3">
            <CategorySpendingPieChart slices={slices} size="compact" />
          </div>
          <details
            className="mt-2"
            open={detailsOpen}
            onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
          >
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">
              Totales y meses
            </summary>
            <div className="space-y-1 pb-2">
              {view.categories.map((category) => (
                <div
                  key={category.key}
                  className="flex justify-between text-sm"
                >
                  <span>{category.label}</span>
                  <strong>{money(category.total)}</strong>
                </div>
              ))}
              <h3 className="pt-2 text-sm font-semibold text-[var(--muted)]">
                Por mes
              </h3>
              {view.months.map((month) => (
                <div key={month.yearMonth} className="flex items-center gap-2 text-sm">
                  <span className="w-10">{month.label.slice(0, 3)}</span>
                  <div className="h-3 flex-1 rounded bg-[var(--fill)]">
                    <div
                      className="h-3 rounded bg-[var(--blue)]"
                      style={{ width: `${(month.totalSpent * 100) / maxMonth}%` }}
                    />
                  </div>
                  <strong>{money(month.totalSpent)}</strong>
                </div>
              ))}
            </div>
          </details>
        </section>

        <section className="rounded-2xl bg-[var(--surface)] p-4">
          <h3 className="text-sm font-semibold text-[var(--muted)]">
            Lo que más gastaste
          </h3>
          {top.map((item) => (
            <div
              key={item.puesto}
              className="flex items-baseline gap-2 py-1.5 text-base"
            >
              <strong className="text-[var(--blue)]">{item.puesto}</strong>
              <span className="flex-1">{item.nombre}</span>
              <strong>{money(item.total)}</strong>
              <span className="w-10 text-right text-sm text-[var(--muted)]">
                {formatPercent(item.pct)}
              </span>
            </div>
          ))}
          <h3 className="mt-3 text-sm font-semibold text-[var(--muted)]">
            Tus patrones
          </h3>
          {report.analysis.patrones.map((pattern) => (
            <p key={pattern} className="mt-1 text-[15px] leading-snug">
              {pattern}
            </p>
          ))}
        </section>

        <section className="rounded-2xl bg-[var(--info-bg)] p-4">
          <h3 className="text-sm font-semibold text-[var(--muted)]">
            Para gastar menos
          </h3>
          {report.analysis.acciones.map((action) => (
            <p key={action} className="mt-2 text-[15px] leading-snug">
              {action}
            </p>
          ))}
          {report.analysis.ahorroPosible && (
            <p className="mt-3 font-extrabold">{report.analysis.ahorroPosible}</p>
          )}
        </section>

        <details
          className="rounded-2xl bg-[var(--surface)] px-4 py-1"
          open={movementsOpen}
          onToggle={(event) => setMovementsOpen(event.currentTarget.open)}
        >
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">
            Ver los {expenseCount} gastos
          </summary>
          <div className="pb-2">
            {view.expenses.map((expense) => (
              <div
                key={expense.id}
                className="flex justify-between gap-3 border-t border-[var(--border)] py-2.5"
              >
                <div>
                  <p className="text-sm">{expense.label}</p>
                  <p className="text-xs text-[var(--muted)]">
                    {expense.day} {expense.yearMonth.slice(5)} · {expense.categoryLabel}{' '}
                    · {ACCOUNT_LABELS[expense.accountType]}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">
                    {formatMoneyLabel(expense.originalAmount, expense.originalCurrency)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </details>

        <Button className="mb-4 w-full" onClick={onClose}>
          Marcar como visto
        </Button>
      </div>
    </div>
  )
}

function FilterButton({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean
  onClick: () => void
  children: string
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={`min-h-11 flex-1 text-sm ${
        pressed
          ? 'bg-[var(--text)] text-[var(--surface)]'
          : 'bg-[var(--surface)] text-[var(--text)]'
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: Array<{ id: string; label: string }>
  onChange: (value: string) => void
}) {
  return (
    <div>
      <p className="mb-1 text-xs text-[var(--muted)]">{label}</p>
      <div className="flex overflow-hidden rounded-xl border border-[var(--border)]">
        {options.map((option) => (
          <FilterButton
            key={option.id}
            pressed={value === option.id}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </FilterButton>
        ))}
      </div>
    </div>
  )
}
