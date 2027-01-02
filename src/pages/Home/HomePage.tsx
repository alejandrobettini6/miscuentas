import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { AddCategoryRow } from '@/components/expenses/AddCategoryRow'
import { CategoryRow } from '@/components/expenses/CategoryRow'
import { TotalsCategoryRow } from '@/components/expenses/TotalsCategoryRow'
import { ExpenseSearchResultRow } from '@/components/expenses/ExpenseSearchResultRow'
import { Header } from '@/components/layout/Header'
import { SideMenu } from '@/components/layout/SideMenu'
import { UndoBar, createUndoDeadline } from '@/components/layout/UndoBar'
import { MercadoPagoExpenseModal } from '@/components/import/MercadoPagoExpenseModal'
import {
  draftToSettingsInput,
  type OnboardingDraft,
} from '@/components/settings/onboardingDraft'

// Paneles y modales pesados: se cargan bajo demanda para acelerar el arranque.
const CategoryDetailsModal = lazy(() =>
  import('@/components/expenses/CategoryDetailsModal').then((m) => ({
    default: m.CategoryDetailsModal,
  })),
)
const ImportAccountsModal = lazy(() =>
  import('@/components/settings/ImportAccountsModal').then((m) => ({
    default: m.ImportAccountsModal,
  })),
)
const CardStatementImportWizard = lazy(() =>
  import('@/components/import/CardStatementImportWizard').then((m) => ({
    default: m.CardStatementImportWizard,
  })),
)
const OnboardingWizard = lazy(() =>
  import('@/components/settings/OnboardingWizard').then((m) => ({
    default: m.OnboardingWizard,
  })),
)
const SettingsPanel = lazy(() =>
  import('@/components/settings/SettingsPanel').then((m) => ({
    default: m.SettingsPanel,
  })),
)
const TripPanel = lazy(() =>
  import('@/components/trips/TripPanel').then((m) => ({
    default: m.TripPanel,
  })),
)
const TripHistoryPanel = lazy(() =>
  import('@/components/trips/TripHistoryPanel').then((m) => ({
    default: m.TripHistoryPanel,
  })),
)
const SavingsPanel = lazy(() =>
  import('@/components/savings/SavingsPanel').then((m) => ({
    default: m.SavingsPanel,
  })),
)
const QuarterlyReportPanel = lazy(() =>
  import('@/components/reports/QuarterlyReportPanel').then((m) => ({
    default: m.QuarterlyReportPanel,
  })),
)
import { MonthlySummaryCard } from '@/components/summary/MonthlySummaryCard'
import { IncomePanel } from '@/components/income/IncomePanel'
import { MercadoPagoInboxHost } from '@/components/mercadopago/MercadoPagoInboxHost'
import { VoiceExpenseFlow } from '@/components/expenses/VoiceExpenseFlow'
import { AmountSheet } from '@/components/ui/AmountSheet'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Tabs } from '@/components/ui/Tabs'
import { ViewTabs } from '@/components/ui/ViewTabs'
import {
  ACCOUNT_LABELS,
  CATEGORY_LABELS,
  DEFAULT_SETTINGS,
  FIXED_CATEGORIES,
} from '@/constants/categories'
import { useAuthContext } from '@/contexts/AuthContext'
import { useSettingsContext } from '@/contexts/SettingsContext'
import { useAmountsVisibility } from '@/hooks/useAmountsVisibility'
import { useExpenses } from '@/hooks/useExpenses'
import { useIncomes } from '@/hooks/useIncomes'
import { useMercadoPago } from '@/hooks/useMercadoPago'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { usePeriods } from '@/hooks/usePeriods'
import { useQuarterlyReports } from '@/hooks/useQuarterlyReports'
import { useSummary } from '@/hooks/useSummary'
import { useTrips } from '@/hooks/useTrips'
import { getTripRepository } from '@/repositories'
import { CategoryAggregator } from '@/services/CategoryAggregator'
import { buildCategoryChartSlices } from '@/services/CategoryChartData'
import { ExpenseSearchService } from '@/services/ExpenseSearchService'
import {
  collectMergedExpenseIds,
  isMergedExpense,
} from '@/services/MergedExpenseGuard'
import {
  buildCategoryBreakdown,
  findMergedTripForCategoryRow,
  type TripCategoryBreakdownItem,
} from '@/services/TripMergedBreakdownService'
import { tripAsCategoryLabel } from '@/services/TripCategoryMapper'
import { VisibilityProjector } from '@/services/VisibilityProjector'
import { SavingsService } from '@/services/SavingsService'
import { QuarterReportService } from '@/services/QuarterReportService'
import { MercadoPagoService, type MercadoPagoPendingPayment } from '@/services/MercadoPagoService'
import { buildInstallmentSchedule } from '@/services/mercadopago/cardPayment'
import {
  createInstallmentExpenses,
  draftsForCardPayment,
  periodsForInstallmentMonths,
} from '@/services/mercadopago/registerInstallments'
import {
  needsExchangeRates,
  resolveAccountingCurrency,
} from '@/services/AccountingCurrency'
import {
  isSavingsCatchUpSkipped,
  markSavingsCatchUpSkipped,
} from '@/utils/savingsCatchUpSkip'
import { ClosePeriodSavingsModal } from '@/components/savings/ClosePeriodSavingsModal'
import { useSavings } from '@/hooks/useSavings'
import { categoryRowScrollKey } from '@/utils/categoryScrollKey'
import {
  AccountType,
  Category,
  Currency,
  MonthMode,
  PeriodStatus,
  SummaryDisplayMode,
  ViewMode,
  isTotalsExpenseView,
  type ExpenseAccountView,
} from '@/types/enums'
import type {
  CategoryRow as CategoryRowModel,
  CombinedCategoryRow,
  CreateExpenseInput,
  Expense,
  Period,
  QuarterlyReport,
} from '@/types/models'
import { getMonthLabelFromKey, getYearMonthKey, nextYearMonth } from '@/utils/date'
import { getErrorMessage } from '@/utils/errors'
import {
  isValidCustomCategoryName,
  normalizeCustomCategoryName,
  parseAmountInput,
} from '@/validators/amount'
import { isSpeechRecognitionAvailable } from '@/services/voiceExpense/browserSpeech'
import {
  voiceCategoryOptions,
  type VoiceParseContext,
} from '@/services/voiceExpense/parseVoiceExpense'

type AmountMode =
  | { type: 'create'; row: CategoryRowModel }
  | { type: 'edit'; row: CategoryRowModel; expense: Expense }
  | null

export function HomePage() {
  const { user } = useAuthContext()
  const { settings, updateSettings } = useSettingsContext()
  const {
    expenses: allExpenses,
    isLoading,
    createExpense,
    updateExpense,
    removeExpense,
    isMutating: isExpenseMutating,
    refresh: refreshExpenses,
  } = useExpenses()
  const {
    incomes: allIncomes,
    isLoading: isIncomesLoading,
    createIncome,
    updateIncome,
    removeIncome,
    isMutating: isIncomeMutating,
    refresh: refreshIncomes,
  } = useIncomes()
  const {
    periods,
    activePeriod,
    closePeriod,
    isClosing,
    advanceNextPeriod,
    isAdvancing,
    ensurePeriodForYearMonth,
    refresh: refreshPeriods,
    isLoading: isPeriodsLoading,
  } = usePeriods()
  const {
    reports: quarterlyReports,
    refresh: refreshQuarterlyReports,
    markSeen: markQuarterlyReportSeen,
  } = useQuarterlyReports()
  const { trips } = useTrips()
  const mercadoPago = useMercadoPago(true)
  const { isOnline, pendingCount } = useOnlineStatus()
  const [amountsHidden, toggleAmountsHidden] = useAmountsVisibility()

  const enabledAccounts = settings?.enabledAccounts ?? [
    AccountType.WHITE,
    AccountType.CASH,
  ]
  const orderedEnabledAccounts = [AccountType.WHITE, AccountType.CASH].filter(
    (account) => enabledAccounts.includes(account),
  )
  const enabledCurrencies = settings?.enabledCurrencies ?? [
    Currency.USD,
    Currency.ARS,
  ]

  const [viewMode, setViewMode] = useState<ViewMode>(ViewMode.EXPENSES)
  const [expenseAccountView, setExpenseAccountView] = useState<ExpenseAccountView>(
    enabledAccounts[0] ?? AccountType.WHITE,
  )
  const showExpenseTotals =
    enabledAccounts.includes(AccountType.WHITE) &&
    enabledAccounts.includes(AccountType.CASH)
  const isTotalsView = isTotalsExpenseView(expenseAccountView)
  const activeAccountType: AccountType = isTotalsView
    ? AccountType.WHITE
    : expenseAccountView
  const [selectedPeriodId, setSelectedPeriodId] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [mercadoPagoReviewOpen, setMercadoPagoReviewOpen] = useState(false)
  const [pendingRecordsOpen, setPendingRecordsOpen] = useState(false)
  const [pendingRecordsCount, setPendingRecordsCount] = useState(0)
  const [mercadoPagoBusy, setMercadoPagoBusy] = useState(false)
  const [dismissedMercadoPagoIds, setDismissedMercadoPagoIds] = useState<string[]>([])
  const [importOpen, setImportOpen] = useState(false)
  const [importStatementOpen, setImportStatementOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [onboardingMode, setOnboardingMode] = useState<'initial' | 'reconfigure'>(
    'initial',
  )
  const [amountMode, setAmountMode] = useState<AmountMode>(null)
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null)
  const [removeCategoryTarget, setRemoveCategoryTarget] =
    useState<CategoryRowModel | null>(null)
  const [detailsRow, setDetailsRow] = useState<CategoryRowModel | null>(null)
  const [confirmAdvancePeriod, setConfirmAdvancePeriod] = useState(false)
  const [undoDeadline, setUndoDeadline] = useState<number | null>(null)
  const [undoExpenseId, setUndoExpenseId] = useState<string | null>(null)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [speechAvailable, setSpeechAvailable] = useState(false)
  const [busyRowKey, setBusyRowKey] = useState<string | null>(null)
  /** Categorías personalizadas vacías agregadas explícitamente por período (sesión). */
  const [emptyCustomByPeriod, setEmptyCustomByPeriod] = useState<
    Record<string, string[]>
  >({})
  const [searchQueries, setSearchQueries] = useState<
    Record<AccountType | 'TOTALS', string>
  >({
    [AccountType.WHITE]: '',
    [AccountType.CASH]: '',
    TOTALS: '',
  })
  const [tripHistoryOpen, setTripHistoryOpen] = useState(false)
  const [savingsPanelOpen, setSavingsPanelOpen] = useState(false)
  const [openReport, setOpenReport] = useState<QuarterlyReport | null>(null)
  const reportSyncRef = useRef(false)
  const [closeSavingsFlow, setCloseSavingsFlow] = useState<{
    mode: 'beforeClose' | 'catchUp'
    period: Period
    amount: number
  } | null>(null)
  const [closeSavingsBusy, setCloseSavingsBusy] = useState(false)
  const { applyPeriodSavings } = useSavings()
  const [tripBreakdown, setTripBreakdown] = useState<TripCategoryBreakdownItem[] | null>(
    null,
  )
  const [tripBreakdownLoading, setTripBreakdownLoading] = useState(false)
  const [highlightCategoryKey, setHighlightCategoryKey] = useState<string | null>(null)
  const [pendingMergeScroll, setPendingMergeScroll] = useState<{
    scrollKey: string
    createdExpenseIds: string[]
  } | null>(null)

  useEffect(() => {
    if (!settings) return
    if (!settings.onboardingCompleted) {
      setOnboardingMode('initial')
      setOnboardingOpen(true)
    }
  }, [settings])

  useEffect(() => {
    if (isTotalsView && !showExpenseTotals) {
      setExpenseAccountView(enabledAccounts[0] ?? AccountType.WHITE)
      return
    }
    if (!isTotalsView && !enabledAccounts.includes(expenseAccountView)) {
      setExpenseAccountView(enabledAccounts[0] ?? AccountType.WHITE)
    }
  }, [enabledAccounts, expenseAccountView, isTotalsView, showExpenseTotals])

  useEffect(() => {
    if (selectedPeriodId && periods.some((p) => p.id === selectedPeriodId)) return
    if (activePeriod) setSelectedPeriodId(activePeriod.id)
    else if (periods[0]) setSelectedPeriodId(periods[0].id)
  }, [periods, activePeriod, selectedPeriodId])

  const selectedPeriod =
    periods.find((p) => p.id === selectedPeriodId) ?? activePeriod
  const isReadOnly =
    !selectedPeriod || selectedPeriod.status === PeriodStatus.CLOSED
  const firstUndismissedMercadoPagoPayment = mercadoPago.pendingPayments.find(
    (payment) => !dismissedMercadoPagoIds.includes(payment.id),
  ) ?? null
  const canAutoOpenMercadoPago = Boolean(
    settings?.onboardingCompleted &&
      !onboardingOpen &&
      !settingsOpen &&
      !menuOpen &&
      !importOpen &&
      !importStatementOpen &&
      !confirmAdvancePeriod &&
      !amountMode &&
      !deleteTarget &&
      !removeCategoryTarget &&
      !detailsRow &&
      !closeSavingsFlow &&
      !tripHistoryOpen &&
      !savingsPanelOpen &&
      !openReport &&
      Boolean(activePeriod),
  )
  const mercadoPagoPaymentToReview = mercadoPagoReviewOpen
    ? mercadoPago.pendingPayments[0] ?? null
    : canAutoOpenMercadoPago
      ? firstUndismissedMercadoPagoPayment
      : null

  const handleAcceptMercadoPagoPayment = async (
    input: CreateExpenseInput,
    payment: MercadoPagoPendingPayment,
  ) => {
    if (!settings || !activePeriod || activePeriod.status === PeriodStatus.CLOSED) {
      toast.error('No hay un período abierto para registrar el gasto')
      return
    }
    setMercadoPagoBusy(true)
    try {
      const cardPayment = {
        payment_type_id: payment.paymentType,
        installments: payment.installments,
        transaction_amount: payment.totalAmount ?? payment.amount,
        transaction_details: { installment_amount: payment.installmentAmount },
      }
      const schedule = buildInstallmentSchedule(cardPayment, payment.paidAt)
      let expenseId: string
      if (schedule.length > 1) {
        const periodsByMonth = await periodsForInstallmentMonths(
          periods,
          schedule.map((item) => item.yearMonth),
          selectedPeriod ?? activePeriod,
          ensurePeriodForYearMonth,
        )
        const drafts = draftsForCardPayment({
          payment: cardPayment,
          paidAt: payment.paidAt,
          amountOverride: input.originalAmount,
          description: input.description ?? null,
          periodsByMonth,
        })
        if (drafts.length !== schedule.length) {
          throw new Error('No se pudieron abrir los meses de las cuotas')
        }
        const created = await createInstallmentExpenses(
          drafts,
          {
            accountType: input.accountType,
            category: input.category,
            originalCurrency: input.originalCurrency,
            customExchangeRate: input.customExchangeRate,
          },
          createExpense,
        )
        const first = created[0] as { id?: string } | undefined
        if (!first?.id) throw new Error('No se pudo registrar la primera cuota')
        expenseId = first.id
        await refreshPeriods()
      } else {
        const expense = await createExpense({ ...input, periodId: activePeriod.id })
        expenseId = expense.id
      }
      await MercadoPagoService.review(payment.id, 'accepted', expenseId)
      setDismissedMercadoPagoIds((current) =>
        current.includes(payment.id) ? current : [...current, payment.id],
      )
      setMercadoPagoReviewOpen(false)
      await Promise.all([mercadoPago.refresh(), refreshExpenses()])
      toast.success('Gasto de Mercado Pago registrado')
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'No se pudo completar el registro; el pago sigue pendiente',
      )
    } finally {
      setMercadoPagoBusy(false)
    }
  }

  const handleRejectMercadoPagoPayment = async (payment: MercadoPagoPendingPayment) => {
    setMercadoPagoBusy(true)
    try {
      await MercadoPagoService.review(payment.id, 'rejected')
      setDismissedMercadoPagoIds((current) =>
        current.includes(payment.id) ? current : [...current, payment.id],
      )
      setMercadoPagoReviewOpen(false)
      await mercadoPago.refresh()
      toast.success('Pago descartado')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo descartar el pago')
    } finally {
      setMercadoPagoBusy(false)
    }
  }

  const handleCloseMercadoPagoReview = () => {
    if (mercadoPagoPaymentToReview) {
      setDismissedMercadoPagoIds((current) =>
        current.includes(mercadoPagoPaymentToReview.id)
          ? current
          : [...current, mercadoPagoPaymentToReview.id],
      )
    }
    setMercadoPagoReviewOpen(false)
  }

  const mergedExpenseIds = useMemo(() => collectMergedExpenseIds(trips), [trips])

  const isTripMergedExpense = useCallback(
    (expenseId: string) => isMergedExpense(expenseId, mergedExpenseIds),
    [mergedExpenseIds],
  )

  const visibleExpenses = useMemo(() => {
    if (!settings || !selectedPeriod) return []
    return VisibilityProjector.projectPeriod(
      allExpenses,
      settings,
      selectedPeriod.id,
    )
  }, [allExpenses, settings, selectedPeriod])

  const customCategories = settings?.customCategories ?? []

  const emptyCustomForPeriod = useMemo(() => {
    if (!selectedPeriod) return []
    return emptyCustomByPeriod[selectedPeriod.id] ?? []
  }, [emptyCustomByPeriod, selectedPeriod])

  // Períodos cerrados antes de congelar el límite pueden tener snapshot null; fallback al límite actual.
  const periodLimit = isReadOnly
    ? (selectedPeriod?.monthlyLimitSnapshot ?? settings?.monthlyLimit ?? 0)
    : undefined

  const { summary, color, progress, rows, accountingCurrency, rates } = useSummary(
    visibleExpenses,
    activeAccountType,
    periodLimit,
    emptyCustomForPeriod,
  )

  const enabledFixedCategories = settings?.enabledFixedCategories ?? FIXED_CATEGORIES

  const combinedRows = useMemo(() => {
    return CategoryAggregator.buildCombinedRows(
      visibleExpenses,
      customCategories,
      enabledFixedCategories,
      accountingCurrency,
      rates,
      emptyCustomForPeriod,
    )
  }, [
    visibleExpenses,
    customCategories,
    enabledFixedCategories,
    accountingCurrency,
    rates,
    emptyCustomForPeriod,
  ])

  const categoryChartSlices = useMemo(() => {
    if (isTotalsView) {
      return buildCategoryChartSlices(
        combinedRows.map((row) => ({
          label: row.label,
          category: row.category,
          description: row.description,
          isOtrosGrande: row.isOtrosGrande,
          amount: row.totalCombined,
        })),
      )
    }
    return buildCategoryChartSlices(
      rows.map((row) => ({
        label: row.label,
        category: row.category,
        description: row.description,
        isOtrosGrande: row.isOtrosGrande,
        amount: row.totalUsd,
      })),
    )
  }, [isTotalsView, combinedRows, rows])

  const activeSearchKey: AccountType | 'TOTALS' = isTotalsView
    ? 'TOTALS'
    : expenseAccountView
  const activeSearchQuery = searchQueries[activeSearchKey]
  const isSearching = activeSearchQuery.trim().length > 0

  const filteredCombinedRows = useMemo(() => {
    const q = activeSearchQuery.trim().toLowerCase()
    if (!q) return combinedRows
    return combinedRows.filter((row) => row.label.toLowerCase().includes(q))
  }, [combinedRows, activeSearchQuery])

  const searchResults = useMemo(() => {
    if (!isSearching) return []
    return ExpenseSearchService.search({
      query: activeSearchQuery,
      rows,
      expenses: visibleExpenses,
      accountType: activeAccountType,
      customCategories,
      accountingCurrency,
      rates,
    })
  }, [
    isSearching,
    activeSearchQuery,
    rows,
    visibleExpenses,
    activeAccountType,
    customCategories,
    accountingCurrency,
    rates,
  ])

  const rowKey = useCallback(
    (row: CategoryRowModel) => `${row.category}:${row.description ?? ''}`,
    [],
  )

  const combinedRowKey = useCallback(
    (row: CombinedCategoryRow) =>
      `${row.category}:${row.description ?? ''}:${row.isOtrosGrande ? '1' : '0'}`,
    [],
  )

  const mutationsLocked =
    isExpenseMutating || isIncomeMutating || isClosing || busyRowKey !== null
  const isLoadingData = isLoading || isIncomesLoading

  useEffect(() => {
    if (!user || !settings?.onboardingCompleted || isLoadingData || isPeriodsLoading) {
      return
    }
    if (reportSyncRef.current) return
    reportSyncRef.current = true
    void (async () => {
      try {
        const reports = await QuarterReportService.syncDueReports({
          userId: user.id,
          settings,
          periods,
          expenses: allExpenses,
          incomes: allIncomes,
        })
        await refreshQuarterlyReports()
        const unseen = QuarterReportService.latestUnseen(reports)
        if (
          unseen &&
          !onboardingOpen &&
          !settingsOpen &&
          !menuOpen &&
          !savingsPanelOpen
        ) {
          setOpenReport(unseen)
        }
      } catch (error) {
        reportSyncRef.current = false
        toast.error(getErrorMessage(error, 'No se pudieron generar los reportes'))
      }
    })()
  }, [
    user,
    settings,
    isLoadingData,
    isPeriodsLoading,
    periods,
    allExpenses,
    allIncomes,
    refreshQuarterlyReports,
    onboardingOpen,
    settingsOpen,
    menuOpen,
    savingsPanelOpen,
  ])

  const handleRequestClosePeriod = useCallback(async (): Promise<boolean> => {
    if (!settings || !activePeriod) return false

    const savings = SavingsService.calculatePeriodSavings(
      activePeriod.id,
      settings,
      allIncomes,
      allExpenses,
    )

    if (!SavingsService.isPeriodSavingsComplete(activePeriod)) {
      setCloseSavingsFlow({
        mode: 'beforeClose',
        period: activePeriod,
        amount: savings,
      })
      return false
    }

    await closePeriod()
    await refreshPeriods()
    return true
  }, [
    activePeriod,
    allExpenses,
    allIncomes,
    closePeriod,
    refreshPeriods,
    settings,
  ])

  const handleCloseSavingsConfirm = useCallback(
    async (locationName: string) => {
      if (!closeSavingsFlow) return
      setCloseSavingsBusy(true)
      try {
        await applyPeriodSavings(
          closeSavingsFlow.period,
          closeSavingsFlow.amount,
          locationName,
        )
        if (closeSavingsFlow.mode === 'beforeClose') {
          await closePeriod()
        }
        await refreshPeriods()
        toast.success(
          closeSavingsFlow.mode === 'beforeClose'
            ? 'Mes cerrado'
            : 'Ahorro asignado',
        )
        setCloseSavingsFlow(null)
      } catch (error) {
        toast.error(getErrorMessage(error, 'No se pudo asignar el ahorro'))
      } finally {
        setCloseSavingsBusy(false)
      }
    },
    [applyPeriodSavings, closePeriod, closeSavingsFlow, refreshPeriods],
  )

  useEffect(() => {
    if (!settings || !user || isLoadingData || closeSavingsFlow) return
    if (settings.savingsLocations.length === 0) return

    const pending = [...periods]
      .filter(
        (period) =>
          period.status === PeriodStatus.CLOSED &&
          !SavingsService.isPeriodSavingsComplete(period) &&
          !isSavingsCatchUpSkipped(user.id, period.id),
      )
      .sort((a, b) => b.yearMonth.localeCompare(a.yearMonth))[0]

    if (!pending) return

    setCloseSavingsFlow({
      mode: 'catchUp',
      period: pending,
      amount: SavingsService.calculatePeriodSavings(
        pending.id,
        settings,
        allIncomes,
        allExpenses,
      ),
    })
  }, [
    allExpenses,
    allIncomes,
    closeSavingsFlow,
    isLoadingData,
    periods,
    settings,
    user,
  ])

  const handleCloseSavingsCancel = useCallback(() => {
    if (closeSavingsFlow?.mode === 'catchUp' && user) {
      markSavingsCatchUpSkipped(user.id, closeSavingsFlow.period.id)
    }
    setCloseSavingsFlow(null)
  }, [closeSavingsFlow, user])

  const handleRegisterRow = useCallback(
    (row: CategoryRowModel) => {
      if (isReadOnly || isTotalsView) return
      setAmountMode({ type: 'create', row })
    },
    [isReadOnly, isTotalsView],
  )

  const combinedRowAsCategoryRow = useCallback(
    (row: CombinedCategoryRow): CategoryRowModel => ({
      category: row.category,
      description: row.description,
      label: row.label,
      totalUsd: row.totalCombined,
      lastExpense: row.lastExpense,
      isOtrosGrande: row.isOtrosGrande,
    }),
    [],
  )

  const handleRegisterCombinedRow = useCallback(
    (row: CombinedCategoryRow) => {
      if (isReadOnly) return
      setAmountMode({
        type: 'create',
        row: {
          ...combinedRowAsCategoryRow(row),
          lastExpense: null,
        },
      })
    },
    [combinedRowAsCategoryRow, isReadOnly],
  )

  const handleEditCombinedRow = useCallback(
    (row: CombinedCategoryRow) => {
      if (isReadOnly || !row.lastExpense || isTripMergedExpense(row.lastExpense.id)) {
        return
      }
      setAmountMode({
        type: 'edit',
        row: combinedRowAsCategoryRow(row),
        expense: row.lastExpense,
      })
    },
    [combinedRowAsCategoryRow, isReadOnly, isTripMergedExpense],
  )

  const handleDeleteCombinedRow = useCallback(
    (row: CombinedCategoryRow) => {
      if (isReadOnly || !row.lastExpense || isTripMergedExpense(row.lastExpense.id)) {
        return
      }
      setDeleteTarget(row.lastExpense)
    },
    [isReadOnly, isTripMergedExpense],
  )

  const handleRemoveCombinedCategoryRow = useCallback(
    (row: CombinedCategoryRow) => {
      setRemoveCategoryTarget(combinedRowAsCategoryRow(row))
    },
    [combinedRowAsCategoryRow],
  )

  const handleEditRow = useCallback(
    (row: CategoryRowModel) => {
      if (isReadOnly || !row.lastExpense || isTripMergedExpense(row.lastExpense.id)) return
      setAmountMode({ type: 'edit', row, expense: row.lastExpense })
    },
    [isReadOnly, isTripMergedExpense],
  )

  const handleDeleteRow = useCallback(
    (row: CategoryRowModel) => {
      if (isReadOnly || !row.lastExpense || isTripMergedExpense(row.lastExpense.id)) return
      setDeleteTarget(row.lastExpense)
    },
    [isReadOnly, isTripMergedExpense],
  )

  const handleEditSearchResult = useCallback(
    (row: CategoryRowModel, expense: Expense) => {
      if (isReadOnly || isTripMergedExpense(expense.id)) return
      setAmountMode({ type: 'edit', row, expense })
    },
    [isReadOnly, isTripMergedExpense],
  )

  const handleDeleteSearchResult = useCallback(
    (expense: Expense) => {
      if (isReadOnly || isTripMergedExpense(expense.id)) return
      setDeleteTarget(expense)
    },
    [isReadOnly, isTripMergedExpense],
  )

  const searchResultKey = useCallback(
    (result: (typeof searchResults)[number]) =>
      result.kind === 'category'
        ? rowKey(result.row)
        : `${rowKey(result.row)}:${result.expense.id}`,
    [rowKey],
  )

  const handleViewDetailsRow = useCallback((row: CategoryRowModel) => {
    setDetailsRow(row)
  }, [])

  const handleViewDetailsCombinedRow = useCallback(
    (row: CombinedCategoryRow) => {
      setDetailsRow(combinedRowAsCategoryRow(row))
    },
    [combinedRowAsCategoryRow],
  )

  const mergedTripForDetails = useMemo(() => {
    if (!detailsRow) return null
    return findMergedTripForCategoryRow(detailsRow, trips)
  }, [detailsRow, trips])

  useEffect(() => {
    if (!detailsRow || !mergedTripForDetails || !user) {
      setTripBreakdown(null)
      setTripBreakdownLoading(false)
      return
    }

    let cancelled = false
    setTripBreakdownLoading(true)

    void getTripRepository()
      .listExpenses(user.id, mergedTripForDetails.id)
      .then((expenses) => {
        if (cancelled) return
        setTripBreakdown(buildCategoryBreakdown(expenses, accountingCurrency, rates))
      })
      .catch(() => {
        if (!cancelled) setTripBreakdown([])
      })
      .finally(() => {
        if (!cancelled) setTripBreakdownLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [detailsRow, mergedTripForDetails, user, accountingCurrency, rates])

  const tripBreakdownTotals = useMemo(() => {
    if (!tripBreakdown?.length) {
      return { totalWhite: 0, totalCash: 0 }
    }
    return tripBreakdown.reduce(
      (acc, item) => ({
        totalWhite: acc.totalWhite + item.totalWhite,
        totalCash: acc.totalCash + item.totalCash,
      }),
      { totalWhite: 0, totalCash: 0 },
    )
  }, [tripBreakdown])

  const handleTripMerged = useCallback(
    async ({
      tripName,
      createdExpenseIds,
    }: {
      tripName: string
      createdExpenseIds: string[]
    }) => {
      setViewMode(ViewMode.EXPENSES)
      setPendingMergeScroll({
        scrollKey: `otros-grande:${tripAsCategoryLabel(tripName).toLowerCase()}`,
        createdExpenseIds,
      })
      await refreshExpenses()
    },
    [refreshExpenses],
  )

  useEffect(() => {
    if (!pendingMergeScroll || viewMode !== ViewMode.EXPENSES || isLoadingData) return

    const { scrollKey, createdExpenseIds } = pendingMergeScroll
    const periodId = selectedPeriod?.id
    const inActivePeriod =
      Boolean(periodId) &&
      createdExpenseIds.some((id) =>
        allExpenses.some((e) => e.id === id && e.periodId === periodId),
      )

    if (!inActivePeriod) {
      toast(
        'El gasto del viaje quedó en otro mes. Cambiá el período para verlo.',
      )
    }

    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-scroll-key="${scrollKey}"]`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        setHighlightCategoryKey(scrollKey)
        window.setTimeout(() => setHighlightCategoryKey(null), 2000)
      }
    })

    setPendingMergeScroll(null)
  }, [pendingMergeScroll, viewMode, isLoadingData, allExpenses, selectedPeriod?.id, rows])

  const handleEditExpenseFromDetails = useCallback(
    (expense: Expense) => {
      if (isReadOnly || !detailsRow || isTripMergedExpense(expense.id)) return
      const row = detailsRow
      setDetailsRow(null)
      setAmountMode({ type: 'edit', row, expense })
    },
    [isReadOnly, detailsRow, isTripMergedExpense],
  )

  const handleDeleteExpenseFromDetails = useCallback(
    (expense: Expense) => {
      if (isReadOnly || isTripMergedExpense(expense.id)) return
      setDeleteTarget(expense)
    },
    [isReadOnly, isTripMergedExpense],
  )

  const handleRemoveCategoryRow = useCallback((row: CategoryRowModel) => {
    setRemoveCategoryTarget(row)
  }, [])

  const detailsItems = useMemo(() => {
    if (!detailsRow) return []
    if (isTotalsView) {
      return CategoryAggregator.expensesForCombinedRow(
        visibleExpenses,
        detailsRow,
        customCategories,
      )
    }
    return CategoryAggregator.expensesForRow(
      visibleExpenses,
      activeAccountType,
      detailsRow,
      customCategories,
    )
  }, [detailsRow, visibleExpenses, activeAccountType, customCategories, isTotalsView])

  const detailsAccountTotals = useMemo(() => {
    if (!detailsRow) return { totalWhite: 0, totalCash: 0 }
    return CategoryAggregator.accountTotalsForRow(
      visibleExpenses,
      detailsRow,
      accountingCurrency,
      rates,
      customCategories,
    )
  }, [detailsRow, visibleExpenses, accountingCurrency, rates, customCategories])

  const clearUndo = useCallback(() => {
    setUndoDeadline(null)
    setUndoExpenseId(null)
  }, [])

  const handleAmountSubmit = async (
    rawAmount: string,
    currency: Currency,
    categoryNameOrDetail?: string,
    _accountTypeFromSheet?: AccountType,
    customExchangeRate?: number | null,
  ) => {
    if (!amountMode || !settings || !selectedPeriod || isReadOnly) {
      setAmountMode(null)
      return
    }

    const amount = parseAmountInput(rawAmount)
    const mode = amountMode
    setAmountMode(null)

    if (amount === null) {
      toast.error('Importe inválido')
      return
    }

    if (mode.type === 'edit' && isTripMergedExpense(mode.expense.id)) {
      toast.error('Este gasto proviene de un viaje cerrado y no se puede editar')
      return
    }

    const key = rowKey(mode.row)
    setBusyRowKey(key)

    try {
      if (mode.type === 'edit') {
        await updateExpense({
          expenseId: mode.expense.id,
          input: {
            originalAmount: amount,
            originalCurrency: currency,
            customExchangeRate: customExchangeRate ?? null,
            accountType: _accountTypeFromSheet ?? mode.expense.accountType,
          },
        })
        toast.success('Movimiento actualizado')
        clearUndo()
        return
      }

      if (mode.row.category === Category.OTHER && !mode.row.isOtrosGrande) {
        const trimmedName = categoryNameOrDetail?.trim() ?? ''
        let description: string | null = null
        if (trimmedName) {
          if (!isValidCustomCategoryName(trimmedName)) {
            toast.error('Nombre de categoría inválido (máx. 40 caracteres)')
            return
          }
          description = normalizeCustomCategoryName(trimmedName)
        }

        const expense = await createExpense({
          periodId: selectedPeriod.id,
          accountType: _accountTypeFromSheet ?? activeAccountType,
          category: Category.OTHER,
          description,
          originalAmount: amount,
          originalCurrency: currency,
          customExchangeRate: customExchangeRate ?? null,
        })
        toast.success('Movimiento registrado')
        setUndoExpenseId(expense.id)
        setUndoDeadline(createUndoDeadline())
        return
      }

      if (mode.row.isOtrosGrande) {
        const expense = await createExpense({
          periodId: selectedPeriod.id,
          accountType: _accountTypeFromSheet ?? activeAccountType,
          category: Category.OTHER,
          description: mode.row.description,
          originalAmount: amount,
          originalCurrency: currency,
          customExchangeRate: customExchangeRate ?? null,
        })
        toast.success('Movimiento registrado')
        setUndoExpenseId(expense.id)
        setUndoDeadline(createUndoDeadline())
        return
      }

      let detail: string | null = null
      const trimmedDetail = categoryNameOrDetail?.trim() ?? ''
      if (trimmedDetail) {
        if (!isValidCustomCategoryName(trimmedDetail)) {
          toast.error('Detalle inválido (máx. 40 caracteres)')
          return
        }
        detail = normalizeCustomCategoryName(trimmedDetail)
      }

      const expense = await createExpense({
        periodId: selectedPeriod.id,
        accountType: _accountTypeFromSheet ?? activeAccountType,
        category: mode.row.category,
        description: detail,
        originalAmount: amount,
        originalCurrency: currency,
        customExchangeRate: customExchangeRate ?? null,
      })
      toast.success('Movimiento registrado')
      setUndoExpenseId(expense.id)
      setUndoDeadline(createUndoDeadline())
    } catch (error) {
      toast.error(getErrorMessage(error, 'Error al registrar'))
    } finally {
      setBusyRowKey(null)
    }
  }

  const handleVoiceConfirm = async (draft: {
    amount: number
    currency: Currency
    category: Category
    description: string | null
    accountType: AccountType
  }) => {
    if (!settings || !selectedPeriod || isReadOnly) {
      setVoiceOpen(false)
      return
    }
    setVoiceOpen(false)
    setBusyRowKey('voice')
    try {
      const expense = await createExpense({
        periodId: selectedPeriod.id,
        accountType: draft.accountType,
        category: draft.category,
        description: draft.description,
        originalAmount: draft.amount,
        originalCurrency: draft.currency,
        customExchangeRate: null,
      })
      toast.success('Movimiento registrado')
      setUndoExpenseId(expense.id)
      setUndoDeadline(createUndoDeadline())
    } catch (error) {
      toast.error(getErrorMessage(error, 'Error al registrar'))
    } finally {
      setBusyRowKey(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget || isReadOnly || isTripMergedExpense(deleteTarget.id)) return
    const id = deleteTarget.id
    setDeleteTarget(null)
    setBusyRowKey(id)
    try {
      await removeExpense(id)
      toast.success('Movimiento eliminado')
      if (undoExpenseId === id) clearUndo()
    } catch {
      toast.error('No se pudo eliminar')
    } finally {
      setBusyRowKey(null)
    }
  }

  const handleUndo = async () => {
    if (!undoExpenseId || isReadOnly) return
    const id = undoExpenseId
    clearUndo()
    try {
      await removeExpense(id)
      toast.success('Deshecho')
    } catch {
      toast.error('No se pudo deshacer')
    }
  }

  const nextPeriodPreviewLabel = useMemo(() => {
    const sorted = [...periods].sort((a, b) => a.yearMonth.localeCompare(b.yearMonth))
    const last = sorted[sorted.length - 1]
    const targetYearMonth = last
      ? nextYearMonth(last.yearMonth)
      : getYearMonthKey()
    return getMonthLabelFromKey(targetYearMonth)
  }, [periods])

  const handleRequestNextPeriod = useCallback(() => {
    setConfirmAdvancePeriod(true)
  }, [])

  const handleConfirmAdvancePeriod = async () => {
    setConfirmAdvancePeriod(false)
    try {
      const next = await advanceNextPeriod()
      setSelectedPeriodId(next.id)
      toast.success(`${next.label} habilitado para registrar por adelantado`)
    } catch (error) {
      toast.error(getErrorMessage(error, 'No se pudo adelantar el mes'))
    }
  }

  const customExpensesForRowInPeriod = useCallback(
    (row: CategoryRowModel) =>
      visibleExpenses.filter((e) =>
        CategoryAggregator.matchesExpenseToRow(e, row, customCategories),
      ),
    [visibleExpenses, customCategories],
  )

  const customExpensesForRowGlobal = useCallback(
    (row: CategoryRowModel) =>
      allExpenses.filter((e) =>
        CategoryAggregator.matchesExpenseToRow(e, row, customCategories),
      ),
    [allExpenses, customCategories],
  )

  const periodHasCustomCategoryName = useCallback(
    (lower: string) => {
      const inEmpty = (emptyCustomForPeriod ?? []).some(
        (c) => c.toLowerCase() === lower,
      )
      if (inEmpty) return true
      return visibleExpenses.some(
        (e) =>
          e.category === Category.OTHER &&
          e.description?.trim().toLowerCase() === lower,
      )
    },
    [emptyCustomForPeriod, visibleExpenses],
  )

  const handleAddCategory = async (rawName: string) => {
    if (!settings || !selectedPeriod || isReadOnly) throw new Error('Sin configuración')

    if (!isValidCustomCategoryName(rawName)) {
      throw new Error('Nombre inválido (máx. 40 caracteres)')
    }
    const name = normalizeCustomCategoryName(rawName)
    const lower = name.toLowerCase()

    const fixedLabels = Object.values(CATEGORY_LABELS).map((l) => l.toLowerCase())
    if (fixedLabels.includes(lower)) {
      throw new Error('Esa categoría ya existe')
    }

    if (periodHasCustomCategoryName(lower)) {
      throw new Error('Esa categoría ya existe')
    }

    const existingCustom = settings.customCategories.map((c) => c.toLowerCase())
    const inSettings = existingCustom.includes(lower)

    if (!inSettings) {
      const fromExpenses = allExpenses.some(
        (e) =>
          e.category === Category.OTHER &&
          e.description?.toLowerCase() === lower,
      )
      if (fromExpenses) {
        throw new Error('Esa categoría ya existe')
      }
      await updateSettings({
        customCategories: [...settings.customCategories, name],
      })
    }

    const periodId = selectedPeriod.id
    setEmptyCustomByPeriod((prev) => ({
      ...prev,
      [periodId]: [...(prev[periodId] ?? []), name],
    }))
    toast.success('Categoría agregada')
  }

  const canRemoveCustomCategory = (row: CategoryRowModel) =>
    row.isOtrosGrande &&
    customExpensesForRowInPeriod(row).length === 0 &&
    !isReadOnly

  const handleRemoveCategory = async () => {
    if (!removeCategoryTarget || !settings || !selectedPeriod || isReadOnly) return
    const row = removeCategoryTarget
    const key = rowKey(row)
    setRemoveCategoryTarget(null)
    setDetailsRow(null)
    setBusyRowKey(key)

    try {
      const globalCount = customExpensesForRowGlobal(row).length
      const lower = (row.description ?? '').toLowerCase()
      const periodId = selectedPeriod.id

      setEmptyCustomByPeriod((prev) => ({
        ...prev,
        [periodId]: (prev[periodId] ?? []).filter((c) => c.toLowerCase() !== lower),
      }))

      if (globalCount === 0) {
        const nextCustom = settings.customCategories.filter(
          (c) => c.toLowerCase() !== lower,
        )
        if (nextCustom.length !== settings.customCategories.length) {
          await updateSettings({ customCategories: nextCustom })
        }
        toast.success('Categoría eliminada')
      } else {
        toast.success('Categoría oculta en este mes (movimientos conservados)')
      }
      clearUndo()
    } catch (error) {
      toast.error(getErrorMessage(error, 'No se pudo eliminar la categoría'))
    } finally {
      setBusyRowKey(null)
    }
  }

  const completeOnboarding = async (draft: OnboardingDraft) => {
    await updateSettings(draftToSettingsInput(draft))
    setOnboardingOpen(false)
    toast.success('Configuración aplicada')
  }

  const skipOnboarding = async () => {
    await updateSettings({
      enabledAccounts: [...DEFAULT_SETTINGS.enabledAccounts],
      enabledCurrencies: [...DEFAULT_SETTINGS.enabledCurrencies],
      enabledFixedCategories: [...DEFAULT_SETTINGS.enabledFixedCategories],
      customCategories: [...DEFAULT_SETTINGS.customCategories],
      monthMode: MonthMode.AUTOMATIC,
      accountingCurrency: DEFAULT_SETTINGS.accountingCurrency,
      summaryDisplayMode: DEFAULT_SETTINGS.summaryDisplayMode,
      monthlyLimit: DEFAULT_SETTINGS.monthlyLimit,
      onboardingCompleted: true,
    })
    setOnboardingOpen(false)
    toast.success('Configuración por defecto aplicada')
  }

  const showCategoryName =
    amountMode?.type === 'create' &&
    amountMode.row.category === Category.OTHER &&
    !amountMode.row.isOtrosGrande

  const showDetail =
    amountMode?.type === 'create' &&
    amountMode.row.category !== Category.OTHER &&
    !amountMode.row.isOtrosGrande

  // Moneda por defecto al registrar: la moneda de expresión configurada por
  // el usuario (accountingCurrency), no siempre USD.
  const defaultCurrency = accountingCurrency

  useEffect(() => {
    setSpeechAvailable(isSpeechRecognitionAvailable())
  }, [])

  const voiceContext: VoiceParseContext = {
    enabledAccounts: orderedEnabledAccounts,
    enabledCurrencies,
    defaultCurrency,
    categories: voiceCategoryOptions(enabledFixedCategories, customCategories),
    tabAccount: isTotalsView ? null : activeAccountType,
  }
  const showVoiceButton =
    speechAvailable &&
    viewMode === ViewMode.EXPENSES &&
    !isReadOnly &&
    Boolean(settings)

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[480px] px-4 pb-28">
      <Header
        onOpenMenu={() => setMenuOpen(true)}
        periods={periods}
        selectedPeriodId={selectedPeriod?.id ?? null}
        onSelectPeriod={setSelectedPeriodId}
        readOnly={isReadOnly}
        onRequestNextPeriod={handleRequestNextPeriod}
        advancingPeriod={isAdvancing}
        pendingMercadoPagoCount={pendingRecordsCount}
        onVoiceExpense={
          showVoiceButton
            ? () => setVoiceOpen((open) => !open)
            : undefined
        }
        voiceDisabled={mutationsLocked}
      />

      {!isOnline && (
        <p className="mb-3 rounded-xl bg-[var(--warn-bg)] px-3 py-2 text-sm text-[var(--warn-text)]">
          Sin conexión · los cambios quedan pendientes
        </p>
      )}
      {pendingCount > 0 && (
        <p className="mb-3 rounded-xl bg-[var(--info-bg)] px-3 py-2 text-sm text-[var(--blue)]">
          Pendiente de sincronización ({pendingCount})
        </p>
      )}
      {isReadOnly && (
        <p className="mb-3 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--muted)]">
          Estás viendo un mes cerrado. Solo lectura.
        </p>
      )}

      <div className="mb-4">
        <ViewTabs
          value={viewMode}
          onChange={setViewMode}
          disabled={mutationsLocked}
          showTrips
        />
      </div>

      {viewMode === ViewMode.TRIPS ? (
        <Suspense fallback={<p className="py-8 text-center text-[var(--muted)]">Cargando…</p>}>
          <TripPanel
            onAllTripsClosed={() => setViewMode(ViewMode.EXPENSES)}
            onTripMerged={handleTripMerged}
          />
        </Suspense>
      ) : viewMode === ViewMode.INCOME && settings && selectedPeriod ? (
        <IncomePanel
          incomes={allIncomes}
          expenses={visibleExpenses}
          settings={settings}
          periodId={selectedPeriod.id}
          enabledAccounts={enabledAccounts}
          enabledCurrencies={enabledCurrencies}
          isReadOnly={isReadOnly}
          isMutating={isIncomeMutating}
          amountsHidden={amountsHidden}
          onToggleAmounts={toggleAmountsHidden}
          onCreateIncome={createIncome}
          onUpdateIncome={(incomeId, input) => updateIncome({ incomeId, input })}
          onRemoveIncome={removeIncome}
        />
      ) : (
        <>
      <MonthlySummaryCard
        summary={summary}
        color={color}
        progress={progress}
        enabledAccounts={enabledAccounts}
        accountingCurrency={accountingCurrency}
        displayMode={settings?.summaryDisplayMode ?? SummaryDisplayMode.LIMIT}
        amountsHidden={amountsHidden}
        onToggleAmounts={toggleAmountsHidden}
        isClosed={isReadOnly}
        monthlyLimit={periodLimit ?? settings?.monthlyLimit ?? 0}
        expenseAccountView={expenseAccountView}
        categoryChartSlices={categoryChartSlices}
      />

      <div className="mt-4">
        <Tabs
          value={expenseAccountView}
          onChange={setExpenseAccountView}
          enabledAccounts={enabledAccounts}
          showTotals={showExpenseTotals}
          disabled={mutationsLocked}
        />
      </div>

      <div className="mt-3">
        <input
          type="search"
          value={activeSearchQuery}
          placeholder={
            isTotalsView ? 'Buscar categoría…' : 'Buscar categoría o gasto…'
          }
          disabled={isLoadingData}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-base outline-none focus:border-[var(--blue)] disabled:opacity-50"
          onChange={(event) =>
            setSearchQueries((prev) => ({
              ...prev,
              [activeSearchKey]: event.target.value,
            }))
          }
        />
      </div>

      {isTotalsView && (
        <p className="mt-3 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--muted)]">
          <span className="font-medium text-[var(--text)]">Totales por categoría.</span>{' '}
          La suma incluye Blanco y Negro. El detalle muestra los movimientos de ambas
          cuentas e indica si cada uno es de Blanco o Negro.
        </p>
      )}

      <section
        className="mt-2 rounded-2xl bg-[var(--surface)] px-3"
        role={isTotalsView ? 'list' : undefined}
        aria-label={isTotalsView ? 'Totales por categoría' : undefined}
      >
        {isLoadingData ? (
          <p className="py-8 text-center text-[var(--muted)]">Cargando…</p>
        ) : isTotalsView ? (
          (isSearching ? filteredCombinedRows : combinedRows).length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--muted)]">
              {isSearching
                ? `Sin resultados para «${activeSearchQuery.trim()}»`
                : 'Sin categorías'}
            </p>
          ) : (
            <>
              {(isSearching ? filteredCombinedRows : combinedRows).map((row) => (
                <TotalsCategoryRow
                  key={combinedRowKey(row)}
                  row={row}
                  accountingCurrency={accountingCurrency}
                  rates={rates}
                  amountsHidden={amountsHidden}
                  disabled={mutationsLocked}
                  readOnly={isReadOnly}
                  lastExpenseLocked={
                    row.lastExpense ? isTripMergedExpense(row.lastExpense.id) : false
                  }
                  canRemoveCategory={canRemoveCustomCategory(
                    combinedRowAsCategoryRow(row),
                  )}
                  onRegister={handleRegisterCombinedRow}
                  onViewDetails={handleViewDetailsCombinedRow}
                  onEdit={handleEditCombinedRow}
                  onDelete={handleDeleteCombinedRow}
                  onRemoveCategory={handleRemoveCombinedCategoryRow}
                />
              ))}
              {!isReadOnly && !isSearching && (
                <AddCategoryRow
                  disabled={mutationsLocked || isReadOnly}
                  onAdd={handleAddCategory}
                />
              )}
            </>
          )
        ) : isSearching ? (
          searchResults.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--muted)]">
              Sin resultados para «{activeSearchQuery.trim()}»
            </p>
          ) : (
            searchResults.map((result) => (
              <ExpenseSearchResultRow
                key={searchResultKey(result)}
                result={result}
                accountingCurrency={accountingCurrency}
                rates={rates}
                disabled={mutationsLocked}
                readOnly={isReadOnly}
                lockedExpenseIds={mergedExpenseIds}
                canRemoveCategory={
                  result.kind === 'category'
                    ? canRemoveCustomCategory(result.row)
                    : false
                }
                onRegister={handleRegisterRow}
                onEdit={handleEditSearchResult}
                onDelete={handleDeleteSearchResult}
                onViewDetails={handleViewDetailsRow}
                onRemoveCategory={handleRemoveCategoryRow}
              />
            ))
          )
        ) : (
          <>
            {rows.map((row) => (
              <CategoryRow
                key={rowKey(row)}
                row={row}
                accountingCurrency={accountingCurrency}
                rates={rates}
                disabled={mutationsLocked}
                readOnly={isReadOnly}
                scrollKey={categoryRowScrollKey(row)}
                highlighted={highlightCategoryKey === categoryRowScrollKey(row)}
                lastExpenseLocked={
                  row.lastExpense ? isTripMergedExpense(row.lastExpense.id) : false
                }
                canRemoveCategory={canRemoveCustomCategory(row)}
                onRegister={handleRegisterRow}
                onEdit={handleEditRow}
                onDelete={handleDeleteRow}
                onViewDetails={handleViewDetailsRow}
                onRemoveCategory={handleRemoveCategoryRow}
              />
            ))}
            {!isReadOnly && (
              <AddCategoryRow
                disabled={mutationsLocked || isReadOnly}
                onAdd={handleAddCategory}
              />
            )}
          </>
        )}
      </section>
        </>
      )}

      <AmountSheet
        key={
          amountMode
            ? `${amountMode.type}-${rowKey(amountMode.row)}${amountMode.type === 'edit' ? `-${amountMode.expense.id}` : ''}`
            : 'closed'
        }
        open={amountMode !== null}
        title={
          amountMode?.type === 'edit'
            ? isTotalsView
              ? `Editar ${amountMode.row.label} · ${ACCOUNT_LABELS[amountMode.expense.accountType]}`
              : `Editar ${amountMode.row.label}`
            : amountMode
              ? amountMode.row.label
              : ''
        }
        initialAmount={
          amountMode?.type === 'edit'
            ? String(Math.abs(amountMode.expense.originalAmount))
            : ''
        }
        initialCurrency={
          amountMode?.type === 'edit'
            ? amountMode.expense.originalCurrency
            : defaultCurrency
        }
        enabledCurrencies={enabledCurrencies}
        showCategoryName={showCategoryName}
        showDetail={showDetail}
        accountingCurrency={accountingCurrency}
        exchangeRates={rates}
        activeAccountType={
          amountMode?.type === 'edit'
            ? amountMode.expense.accountType
            : activeAccountType
        }
        showAccountToggle={isTotalsView && amountMode !== null}
        enabledAccounts={orderedEnabledAccounts}
        initialAccountType={
          amountMode?.type === 'edit'
            ? amountMode.expense.accountType
            : (orderedEnabledAccounts[0] ?? AccountType.WHITE)
        }
        accountToggleLabel={
          amountMode?.type === 'edit' ? 'Cuenta' : 'Dónde registrar'
        }
        allowCustomExchangeRate={settings ? needsExchangeRates(settings) : false}
        initialCustomExchangeRate={
          amountMode?.type === 'edit' && amountMode.expense.customExchangeRate != null
            ? String(amountMode.expense.customExchangeRate)
            : ''
        }
        onSubmit={(amount, currency, categoryName, _account, customRate) =>
          void handleAmountSubmit(amount, currency, categoryName, _account, customRate)
        }
        onCancel={() => setAmountMode(null)}
      />

      <VoiceExpenseFlow
        open={voiceOpen}
        context={voiceContext}
        accountingCurrency={accountingCurrency}
        exchangeRates={rates}
        onCancel={() => setVoiceOpen(false)}
        onConfirm={(draft) => void handleVoiceConfirm(draft)}
      />

      <Modal
        open={deleteTarget !== null}
        title="Eliminar movimiento"
        elevated={detailsRow !== null}
        onClose={() => setDeleteTarget(null)}
      >
        <p className="mb-4 text-[var(--muted)]">
          {isTotalsView && deleteTarget
            ? `¿Eliminar el último movimiento de ${ACCOUNT_LABELS[deleteTarget.accountType]}?`
            : '¿Eliminar el último movimiento?'}
        </p>
        <div className="flex gap-3">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => setDeleteTarget(null)}
          >
            Cancelar
          </Button>
          <Button variant="danger" className="flex-1" onClick={() => void handleDelete()}>
            Eliminar
          </Button>
        </div>
      </Modal>

      <Modal
        open={removeCategoryTarget !== null}
        title="Eliminar categoría"
        onClose={() => setRemoveCategoryTarget(null)}
      >
        <p className="mb-4 text-[var(--muted)]">
          {removeCategoryTarget &&
          customExpensesForRowGlobal(removeCategoryTarget).length > 0
            ? `¿Ocultar “${removeCategoryTarget.label}” en este mes? Los movimientos de otros meses se conservan.`
            : `¿Eliminar la categoría “${removeCategoryTarget?.label ?? ''}”?`}
        </p>
        <div className="flex gap-3">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => setRemoveCategoryTarget(null)}
          >
            Cancelar
          </Button>
          <Button
            variant="danger"
            className="flex-1"
            onClick={() => void handleRemoveCategory()}
          >
            Confirmar
          </Button>
        </div>
      </Modal>

      <Modal
        open={confirmAdvancePeriod}
        title="Adelantar mes"
        onClose={() => setConfirmAdvancePeriod(false)}
      >
        <p className="mb-4 text-[var(--muted)]">
          ¿Adelantar a <span className="font-semibold text-[var(--text)]">{nextPeriodPreviewLabel}</span>?
          Vas a poder registrar gastos ahí sin cerrar{' '}
          {selectedPeriod?.label ?? 'el mes actual'}. Los movimientos no se mezclan
          entre meses.
        </p>
        <div className="flex gap-3">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => setConfirmAdvancePeriod(false)}
          >
            Cancelar
          </Button>
          <Button
            className="flex-1"
            disabled={isAdvancing}
            onClick={() => void handleConfirmAdvancePeriod()}
          >
            Adelantar
          </Button>
        </div>
      </Modal>

      <SideMenu
        open={menuOpen}
        expenses={visibleExpenses}
        allExpenses={allExpenses}
        allIncomes={allIncomes}
        periods={periods}
        monthMode={settings?.monthMode ?? MonthMode.AUTOMATIC}
        tripsModuleEnabled={settings?.tripsModuleEnabled ?? false}
        onClose={() => setMenuOpen(false)}
        onRequestClosePeriod={handleRequestClosePeriod}
        onOpenSettings={() => {
          setMenuOpen(false)
          requestAnimationFrame(() => setSettingsOpen(true))
        }}
        onOpenOnboarding={() => {
          setOnboardingMode('reconfigure')
          setOnboardingOpen(true)
        }}
        onOpenImport={() => setImportOpen(true)}
        onOpenCardStatementImport={() => setImportStatementOpen(true)}
        onOpenMercadoPagoReview={
          MercadoPagoService.isAvailable()
            ? () => setMercadoPagoReviewOpen(true)
            : undefined
        }
        mercadoPagoPendingCount={mercadoPago.pendingPayments.length}
        onOpenPendingRecords={() => setPendingRecordsOpen(true)}
        pendingRecordsCount={pendingRecordsCount}
        onToggleTripsModule={async () => {
          if (!settings) return
          try {
            const next = !settings.tripsModuleEnabled
            await updateSettings({ tripsModuleEnabled: next })
            toast.success(next ? 'Módulo de viajes activado' : 'Módulo de viajes desactivado')
            if (!next && viewMode === ViewMode.TRIPS) {
              setViewMode(ViewMode.EXPENSES)
            }
          } catch (error) {
            toast.error(getErrorMessage(error, 'No se pudo actualizar el módulo de viajes'))
          }
        }}
        onOpenTripHistory={() => setTripHistoryOpen(true)}
        onOpenSavings={() => setSavingsPanelOpen(true)}
        reports={quarterlyReports}
        onOpenReport={(report) => setOpenReport(report)}
      />

      {detailsRow !== null && (
        <Suspense fallback={null}>
          <CategoryDetailsModal
            open
            row={detailsRow}
            accountType={activeAccountType}
            combined={isTotalsView}
            items={detailsItems}
            totalWhite={
              mergedTripForDetails && tripBreakdown
                ? tripBreakdownTotals.totalWhite
                : detailsAccountTotals.totalWhite
            }
            totalCash={
              mergedTripForDetails && tripBreakdown
                ? tripBreakdownTotals.totalCash
                : detailsAccountTotals.totalCash
            }
            enabledAccounts={enabledAccounts}
            accountingCurrency={accountingCurrency}
            rates={rates}
            isReadOnly={isReadOnly}
            lockedExpenseIds={mergedExpenseIds}
            tripBreakdown={mergedTripForDetails ? tripBreakdown : null}
            tripBreakdownLoading={mergedTripForDetails ? tripBreakdownLoading : false}
            onClose={() => setDetailsRow(null)}
            onRemoveCategory={
              detailsRow.isOtrosGrande && !isReadOnly
                ? () => {
                    const row = detailsRow
                    setDetailsRow(null)
                    setRemoveCategoryTarget(row)
                  }
                : undefined
            }
            onEditExpense={isReadOnly ? undefined : handleEditExpenseFromDetails}
            onDeleteExpense={
              isReadOnly ? undefined : handleDeleteExpenseFromDetails
            }
          />
        </Suspense>
      )}

      {settingsOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[55] flex items-center justify-center bg-[var(--overlay)]">
              <p className="rounded-xl bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">
                Cargando configuración…
              </p>
            </div>
          }
        >
          <SettingsPanel
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            onOpenOnboarding={() => {
              setOnboardingMode('reconfigure')
              setOnboardingOpen(true)
            }}
          />
        </Suspense>
      )}

      {onboardingOpen && settings && (
        <Suspense fallback={null}>
          <OnboardingWizard
            open
            mode={onboardingMode}
            settings={settings}
            expenses={allExpenses}
            incomes={allIncomes}
            periods={periods}
            onSkip={skipOnboarding}
            onComplete={completeOnboarding}
            onClose={
              onboardingMode === 'reconfigure' || settings.onboardingCompleted
                ? () => setOnboardingOpen(false)
                : undefined
            }
          />
        </Suspense>
      )}

      {importOpen && (
        <Suspense fallback={null}>
          <ImportAccountsModal
            open
            expenses={allExpenses}
            incomes={allIncomes}
            periods={periods}
            onClose={() => setImportOpen(false)}
            onImported={async () => {
              await refreshPeriods()
              await refreshExpenses()
              await refreshIncomes()
            }}
          />
        </Suspense>
      )}

      {importStatementOpen && settings && (
        <Suspense fallback={null}>
          <CardStatementImportWizard
            open
            period={selectedPeriod ?? null}
            readOnly={isReadOnly}
            settings={settings}
            onClose={() => setImportStatementOpen(false)}
            createExpense={createExpense}
            removeExpense={removeExpense}
            updateSettings={updateSettings}
          />
        </Suspense>
      )}

      {tripHistoryOpen && (
        <Suspense fallback={null}>
          <TripHistoryPanel
            open
            onClose={() => setTripHistoryOpen(false)}
            onTripReopened={async () => {
              if (!settings?.tripsModuleEnabled) {
                await updateSettings({ tripsModuleEnabled: true })
              }
              setViewMode(ViewMode.TRIPS)
            }}
          />
        </Suspense>
      )}

      {savingsPanelOpen && (
        <Suspense fallback={null}>
          <SavingsPanel open onClose={() => setSavingsPanelOpen(false)} />
        </Suspense>
      )}

      {openReport && (
        <Suspense fallback={null}>
          <QuarterlyReportPanel
            report={openReport}
            onClose={() => {
              const reportId = openReport.id
              setOpenReport(null)
              void markQuarterlyReportSeen(reportId)
            }}
          />
        </Suspense>
      )}

      {closeSavingsFlow && settings && (
        <ClosePeriodSavingsModal
          open
          mode={closeSavingsFlow.mode}
          amount={closeSavingsFlow.amount}
          periodLabel={closeSavingsFlow.period.label}
          locations={settings.savingsLocations}
          accountingCurrency={resolveAccountingCurrency(settings)}
          busy={closeSavingsBusy || isClosing}
          onConfirm={(locationName) => void handleCloseSavingsConfirm(locationName)}
          onCancel={handleCloseSavingsCancel}
        />
      )}

      {settings && (
        <MercadoPagoExpenseModal
          payment={mercadoPagoPaymentToReview}
          settings={settings}
          periodId={activePeriod?.id ?? null}
          busy={mercadoPagoBusy}
          onClose={handleCloseMercadoPagoReview}
          onAccept={(input, payment) => void handleAcceptMercadoPagoPayment(input, payment)}
          onReject={(payment) => void handleRejectMercadoPagoPayment(payment)}
        />
      )}

      {user && settings && (
        <MercadoPagoInboxHost
          userId={user.id}
          settings={settings}
          periods={periods}
          selectedPeriod={selectedPeriod ?? null}
          createExpense={createExpense}
          ensurePeriodForYearMonth={ensurePeriodForYearMonth}
          pendingListOpen={pendingRecordsOpen}
          onClosePendingList={() => setPendingRecordsOpen(false)}
          onPendingCountChange={setPendingRecordsCount}
        />
      )}

      {!isReadOnly && (
        <UndoBar
          deadline={undoDeadline}
          onUndo={() => void handleUndo()}
          onExpire={clearUndo}
        />
      )}
    </div>
  )
}
