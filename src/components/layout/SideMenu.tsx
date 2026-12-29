import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Monitor, Moon, Settings, Sun, TriangleAlert, X } from 'lucide-react'
import { useAuthContext } from '@/contexts/AuthContext'
import { useSettingsContext } from '@/contexts/SettingsContext'
import { useTheme, type ThemePreference } from '@/contexts/ThemeContext'
import { useBackButtonClose } from '@/hooks/useBackButtonClose'
import {
  resolveAccountingCurrency,
  shouldShowUsdCashRate,
  shouldShowUsdWhiteRate,
} from '@/services/AccountingCurrency'
import { ExportService } from '@/services/ExportService'
import { PeriodService } from '@/services/PeriodService'
import { SummaryCalculator } from '@/services/SummaryCalculator'
import { VisibilityProjector } from '@/services/VisibilityProjector'
import type { Expense, Income, Period, QuarterlyReport } from '@/types/models'
import { quarterLabel } from '@/services/QuarterCalendar'
import {
  formatAmountFromNumber,
  isValidExchangeRate,
  isValidMonthlyLimit,
  parseAmountInput,
} from '@/validators/amount'
import { AmountInput } from '@/components/ui/AmountInput'
import { Button } from '@/components/ui/Button'
import { MercadoPagoConnectPanel } from '@/components/mercadopago/MercadoPagoConnectPanel'
import { Modal } from '@/components/ui/Modal'
import { PeriodLimitSummary } from '@/components/summary/PeriodLimitSummary'
import toast from 'react-hot-toast'
import { getErrorMessage } from '@/utils/errors'
import { Currency, MonthMode, SummaryDisplayMode } from '@/types/enums'

interface SideMenuProps {
  open: boolean
  expenses: Expense[]
  allExpenses: Expense[]
  allIncomes: Income[]
  periods: Period[]
  monthMode: MonthMode
  tripsModuleEnabled?: boolean
  onClose: () => void
  onRequestClosePeriod: () => Promise<boolean>
  onOpenSettings: () => void
  onOpenOnboarding: () => void
  onOpenImport: () => void
  onOpenCardStatementImport: () => void
  onOpenMercadoPagoReview?: () => void
  mercadoPagoPendingCount?: number
  onOpenPendingRecords?: () => void
  pendingRecordsCount?: number
  onOpenSavings?: () => void
  onToggleTripsModule?: () => void
  onOpenTripHistory?: () => void
  reports?: QuarterlyReport[]
  onOpenReport?: (report: QuarterlyReport) => void
}

type SettingField = 'usdWhite' | 'usdCash' | 'monthlyLimit' | null

export function SideMenu({
  open,
  expenses,
  allExpenses,
  allIncomes,
  periods,
  monthMode,
  tripsModuleEnabled = false,
  onClose,
  onRequestClosePeriod,
  onOpenSettings,
  onOpenOnboarding,
  onOpenImport,
  onOpenCardStatementImport,
  onOpenMercadoPagoReview,
  mercadoPagoPendingCount = 0,
  onOpenPendingRecords,
  pendingRecordsCount = 0,
  onToggleTripsModule,
  onOpenTripHistory,
  onOpenSavings,
  reports = [],
  onOpenReport,
}: SideMenuProps) {
  const { logout, user } = useAuthContext()
  const [mpOpen, setMpOpen] = useState(false)
  const { settings, updateSettings } = useSettingsContext()
  const { theme, setTheme } = useTheme()
  const [activeField, setActiveField] = useState<SettingField>(null)
  const [fieldValue, setFieldValue] = useState('')
  const [closeStep, setCloseStep] = useState<0 | 1 | 2>(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (activeField) {
      window.setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [activeField])

  useBackButtonClose(open, onClose)

  const closePreview = useMemo(() => {
    if (!settings || settings.summaryDisplayMode === SummaryDisplayMode.TOTAL) return null
    const activePeriod = PeriodService.getActive(periods)
    if (!activePeriod) return null
    const activeExpenses = VisibilityProjector.projectPeriod(
      allExpenses,
      settings,
      activePeriod.id,
    )
    const currency = resolveAccountingCurrency(settings)
    const summary = SummaryCalculator.calculate(
      activeExpenses,
      settings.monthlyLimit,
      currency,
      { usdWhite: settings.usdWhite, usdCash: settings.usdCash },
    )
    return {
      totalSpent: summary.totalSpent,
      monthlyLimit: settings.monthlyLimit,
      accountingCurrency: currency,
    }
  }, [settings, periods, allExpenses])

  if (!open) return null

  const showUsdWhite = settings ? shouldShowUsdWhiteRate(settings) : false
  const showUsdCash = settings ? shouldShowUsdCashRate(settings) : false
  const accountingCurrency = settings
    ? resolveAccountingCurrency(settings)
    : Currency.USD
  const showMonthlyLimit =
    settings?.summaryDisplayMode !== SummaryDisplayMode.TOTAL
  const monthlyLimitLabel =
    accountingCurrency === Currency.ARS
      ? 'Límite mensual (ARS)'
      : 'Límite mensual (USD)'

  const openField = (field: Exclude<SettingField, null>) => {
    if (!settings) return
    const value =
      field === 'usdWhite'
        ? settings.usdWhite
        : field === 'usdCash'
          ? settings.usdCash
          : settings.monthlyLimit
    setFieldValue(formatAmountFromNumber(value))
    setActiveField(field)
  }

  const saveField = async () => {
    if (!activeField) return
    const parsed = parseAmountInput(fieldValue)
    const field = activeField
    setActiveField(null)

    if (parsed === null) {
      toast.error('Valor inválido')
      return
    }

    try {
      if (field === 'monthlyLimit') {
        if (!isValidMonthlyLimit(parsed)) throw new Error('Límite inválido')
        await updateSettings({ monthlyLimit: parsed })
      } else if (field === 'usdWhite') {
        if (!isValidExchangeRate(parsed)) throw new Error('Cotización inválida')
        await updateSettings({ usdWhite: parsed })
      } else {
        if (!isValidExchangeRate(parsed)) throw new Error('Cotización inválida')
        await updateSettings({ usdCash: parsed })
      }
      toast.success('Guardado')
    } catch (error) {
      toast.error(getErrorMessage(error, 'Error al guardar'))
    }
  }

  const exportCsv = () => {
    if (!settings) return
    ExportService.download(
      'miscuentas.csv',
      ExportService.toCsv(expenses, {
        enabledAccounts: settings.enabledAccounts,
        customCategories: settings.customCategories,
        enabledFixedCategories: settings.enabledFixedCategories,
        accountingCurrency,
        rates: { usdWhite: settings.usdWhite, usdCash: settings.usdCash },
      }),
      'text/csv;charset=utf-8',
    )
  }

  const exportLogs = () => {
    ExportService.download(
      'miscuentas-logs.csv',
      ExportService.toLogs(expenses),
      'text/csv;charset=utf-8',
    )
  }

  const exportJson = () => {
    if (!settings) return
    ExportService.download(
      'miscuentas.json',
      ExportService.toJson(allExpenses, settings, periods, allIncomes),
      'application/json',
    )
  }

  const confirmClosePeriod = async () => {
    try {
      const closed = await onRequestClosePeriod()
      setCloseStep(0)
      onClose()
      if (closed) {
        toast.success('Mes cerrado')
      }
    } catch {
      toast.error('No se pudo cerrar el mes')
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-[var(--overlay)]" onClick={onClose} />
      <aside className="fixed inset-y-0 left-0 z-50 flex w-[min(100%,320px)] flex-col bg-[var(--surface)] shadow-xl transition-transform">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <h2 className="text-lg font-semibold">Menú</h2>
          <button
            type="button"
            className="flex min-h-11 min-w-11 items-center justify-center"
            aria-label="Cerrar menú"
            onClick={onClose}
          >
            <X size={22} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          <Section title="General">
            <MenuButton
              label="Configuración"
              icon={<Settings size={18} />}
              onClick={() => {
                onClose()
                onOpenSettings()
              }}
            />
            <MenuButton
              label="Preguntas para autoconfigurar mi perfil"
              onClick={() => {
                onClose()
                onOpenOnboarding()
              }}
            />
            {showUsdWhite && (
              <MenuButton label="USD Blanco" onClick={() => openField('usdWhite')} />
            )}
            {showUsdCash && (
              <MenuButton label="USD Negro" onClick={() => openField('usdCash')} />
            )}
            {showMonthlyLimit && (
              <MenuButton
                label={monthlyLimitLabel}
                onClick={() => openField('monthlyLimit')}
              />
            )}
            {onOpenSavings && (
              <MenuButton
                label="Ahorros"
                onClick={() => {
                  onClose()
                  onOpenSavings()
                }}
              />
            )}
          </Section>

          <Section title="Viajes">
            <MenuButton
              label={tripsModuleEnabled ? 'Desactivar módulo de viajes' : 'Activar módulo de viajes'}
              onClick={() => {
                onToggleTripsModule?.()
                onClose()
              }}
            />
            {onOpenTripHistory && (
              <MenuButton
                label="Historial de viajes"
                onClick={() => {
                  onClose()
                  onOpenTripHistory()
                }}
              />
            )}
          </Section>

          <Section title="Reportes">
            {reports.length === 0 ? (
              <p className="px-4 py-3 text-sm text-[var(--muted)]">
                Todavía no hay reportes trimestrales.
              </p>
            ) : (
              reports.map((report) => (
                <MenuButton
                  key={report.id}
                  label={`${quarterLabel(report.year, report.quarter)}${report.seenAt ? '' : ' · Nuevo'}`}
                  onClick={() => {
                    onClose()
                    onOpenReport?.(report)
                  }}
                />
              ))
            )}
          </Section>

          <Section title="Apariencia">
            <div className="p-3">
              <ThemeToggle value={theme} onChange={setTheme} />
            </div>
          </Section>

          <Section title="Datos">
            {onOpenPendingRecords && (
              <MenuButton
                label="Registros pendientes"
                icon={
                  pendingRecordsCount > 0 ? (
                    <TriangleAlert
                      size={18}
                      className="text-[var(--yellow)]"
                      fill="var(--yellow)"
                      aria-hidden="true"
                    />
                  ) : undefined
                }
                onClick={() => {
                  onClose()
                  onOpenPendingRecords()
                }}
              />
            )}
            {onOpenMercadoPagoReview && (
              <MenuButton
                label={`Pendientes de Mercado Pago${mercadoPagoPendingCount ? ` (${mercadoPagoPendingCount})` : ''}`}
                onClick={() => {
                  onClose()
                  onOpenMercadoPagoReview()
                }}
              />
            )}
            <MenuButton label="Exportar CSV" onClick={exportCsv} />
            <MenuButton label="Exportar movimientos" onClick={exportLogs} />
            <MenuButton label="Exportar JSON" onClick={exportJson} />
            <MenuButton
              label="Importar cuentas"
              onClick={() => {
                onClose()
                onOpenImport()
              }}
            />
            <MenuButton
              label="Importar resumen de tarjeta"
              onClick={() => {
                onClose()
                onOpenCardStatementImport()
              }}
            />
            {user && (
              <MenuButton label="Mercado Pago" onClick={() => setMpOpen(true)} />
            )}
          </Section>

          {monthMode === MonthMode.MANUAL && (
            <Section title="Período">
              <MenuButton
                label="Cerrar mes"
                onClick={() => setCloseStep(1)}
              />
            </Section>
          )}

          <Button
            variant="secondary"
            className="mt-6 w-full"
            onClick={() => void logout()}
            aria-label="Cerrar sesión"
          >
            Cerrar sesión
          </Button>
        </div>
      </aside>

      <Modal
        open={activeField !== null}
        title={
          activeField === 'usdWhite'
            ? 'USD Blanco'
            : activeField === 'usdCash'
              ? 'USD Negro'
              : monthlyLimitLabel
        }
        onClose={() => setActiveField(null)}
      >
        <AmountInput
          ref={inputRef}
          value={fieldValue}
          onChange={setFieldValue}
          onBlur={() => void saveField()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur()
            }
          }}
          className="min-h-14 w-full rounded-xl border border-[var(--border)] px-4 text-center text-3xl outline-none focus:border-[var(--blue)]"
          aria-label="Valor"
        />
      </Modal>

      <Modal open={closeStep === 1} title="Cerrar mes" onClose={() => setCloseStep(0)}>
        <p className="mb-4 text-[var(--muted)]">
          ¿Cerrar el mes actual? Quedará en solo lectura y se abrirá el siguiente.
        </p>
        {closePreview && (
          <div className="mb-4 rounded-xl bg-[var(--surface-2)] p-4">
            <PeriodLimitSummary
              totalSpent={closePreview.totalSpent}
              monthlyLimit={closePreview.monthlyLimit}
              accountingCurrency={closePreview.accountingCurrency}
            />
          </div>
        )}
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => setCloseStep(0)}>
            No
          </Button>
          <Button className="flex-1" onClick={() => setCloseStep(2)}>
            Sí
          </Button>
        </div>
      </Modal>

      <Modal open={closeStep === 2} title="Confirmación final" onClose={() => setCloseStep(0)}>
        <p className="mb-4 text-[var(--muted)]">
          Los movimientos del mes cerrado se conservan. ¿Confirmás?
        </p>
        {closePreview && (
          <div className="mb-4 rounded-xl bg-[var(--surface-2)] p-4">
            <PeriodLimitSummary
              totalSpent={closePreview.totalSpent}
              monthlyLimit={closePreview.monthlyLimit}
              accountingCurrency={closePreview.accountingCurrency}
            />
          </div>
        )}
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => setCloseStep(0)}>
            Cancelar
          </Button>
          <Button className="flex-1" onClick={() => void confirmClosePeriod()}>
            Confirmar
          </Button>
        </div>
      </Modal>
      {user && (
        <MercadoPagoConnectPanel
          open={mpOpen}
          userId={user.id}
          onClose={() => setMpOpen(false)}
        />
      )}
    </>
  )
}

function Section({
  title,
  children,
  danger,
}: {
  title: string
  children: ReactNode
  danger?: boolean
}) {
  return (
    <section className={`mb-6 ${danger ? 'rounded-2xl border border-[var(--red)]/30 p-3' : ''}`}>
      <h3
        className={`mb-2 text-sm font-semibold uppercase tracking-wide ${
          danger ? 'text-[var(--red)]' : 'text-[var(--muted)]'
        }`}
      >
        {title}
      </h3>
      <div className="overflow-hidden rounded-2xl bg-[var(--surface-2)]">{children}</div>
    </section>
  )
}

function MenuButton({
  label,
  onClick,
  danger,
  icon,
}: {
  label: string
  onClick: () => void
  danger?: boolean
  icon?: ReactNode
}) {
  return (
    <button
      type="button"
      className={`flex min-h-11 w-full items-center gap-2 border-b border-[var(--surface)] px-4 text-left text-sm last:border-b-0 ${
        danger ? 'font-semibold text-[var(--red)]' : 'text-[var(--text)]'
      }`}
      onClick={onClick}
      aria-label={label}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}

const THEME_OPTIONS: {
  value: ThemePreference
  label: string
  icon: ReactNode
}[] = [
  { value: 'light', label: 'Claro', icon: <Sun size={16} /> },
  { value: 'dark', label: 'Oscuro', icon: <Moon size={16} /> },
  { value: 'system', label: 'Auto', icon: <Monitor size={16} /> },
]

function ThemeToggle({
  value,
  onChange,
}: {
  value: ThemePreference
  onChange: (theme: ThemePreference) => void
}) {
  return (
    <div
      className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--fill)] p-1"
      role="group"
      aria-label="Tema"
    >
      {THEME_OPTIONS.map((option) => {
        const active = value === option.value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            aria-label={option.label}
            className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition ${
              active
                ? 'bg-[var(--segment-active)] text-[var(--text)] shadow-sm'
                : 'text-[var(--muted)]'
            }`}
            onClick={() => onChange(option.value)}
          >
            {option.icon}
            <span>{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
