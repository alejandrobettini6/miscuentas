import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import type { CreateExpenseInput, Period, Settings } from '@/types/models'
import {
  ackMercadoPagoNotice,
  dismissMercadoPagoNotice,
  claimMercadoPagoRegistration,
  forgetMercadoPagoPending,
  isMercadoPagoPending,
  listMercadoPagoNotices,
  listMercadoPagoPending,
  pullMercadoPagoTestNotices,
  releaseMercadoPagoRegistration,
  rememberMercadoPagoApplied,
  rememberMercadoPagoPending,
  wasMercadoPagoApplied,
  type MercadoPagoPendingRecord,
  type MpNotice,
} from '@/services/mercadopago/inbox'
import { periodForMercadoPagoNotice } from '@/services/mercadopago/periodForNotice'
import {
  createInstallmentExpenses,
  draftsForCardPayment,
  periodsForInstallmentMonths,
} from '@/services/mercadopago/registerInstallments'
import { buildInstallmentSchedule } from '@/services/mercadopago/cardPayment'
import {
  planMercadoPagoNotice,
  type MercadoPagoAutoExpense,
  type MercadoPagoReview,
} from '@/services/mercadopago/planNotice'
import { clipMercadoPagoDetail } from '@/services/mercadopago/parseNotification'
import { normalizeCustomCategoryName } from '@/validators/amount'
import { getErrorMessage } from '@/utils/errors'
import {
  MercadoPagoExpensePrompt,
  type MercadoPagoPromptResult,
} from './MercadoPagoExpensePrompt'
import { MercadoPagoPendingPanel } from './MercadoPagoPendingPanel'
import { MercadoPagoSavedNotice } from './MercadoPagoSavedNotice'

interface MercadoPagoInboxHostProps {
  userId: string
  settings: Settings
  periods: Period[]
  selectedPeriod: Period | null
  createExpense: (input: CreateExpenseInput) => Promise<unknown>
  ensurePeriodForYearMonth?: (yearMonth: string) => Promise<Period | null>
  pendingListOpen: boolean
  onClosePendingList: () => void
  onPendingCountChange: (count: number) => void
}

type ReviewItem = MercadoPagoReview & { origin: MpNotice['origin'] }

const POLL_MS = 5000

export function MercadoPagoInboxHost({
  userId,
  settings,
  periods,
  selectedPeriod,
  createExpense,
  ensurePeriodForYearMonth,
  pendingListOpen,
  onClosePendingList,
  onPendingCountChange,
}: MercadoPagoInboxHostProps) {
  const [modal, setModal] = useState<ReviewItem | null>(null)
  const [waiting, setWaiting] = useState<ReviewItem[]>([])
  const [notice, setNotice] = useState<MercadoPagoAutoExpense | null>(null)
  const [pending, setPending] = useState<MercadoPagoPendingRecord[]>(() =>
    listMercadoPagoPending(userId),
  )
  const [busy, setBusy] = useState(false)
  const seen = useRef(new Set<string>())
  const running = useRef(false)
  const modalRef = useRef<ReviewItem | null>(null)
  const waitingRef = useRef<ReviewItem[]>([])
  const noticeRef = useRef<MercadoPagoAutoExpense | null>(null)
  const noticeQueue = useRef<MercadoPagoAutoExpense[]>([])
  const createRef = useRef(createExpense)
  const ensurePeriodRef = useRef(ensurePeriodForYearMonth)
  const settingsRef = useRef(settings)
  const periodsRef = useRef(periods)
  const selectedPeriodRef = useRef(selectedPeriod)
  const pendingListOpenRef = useRef(pendingListOpen)
  const onPendingCountChangeRef = useRef(onPendingCountChange)
  createRef.current = createExpense
  ensurePeriodRef.current = ensurePeriodForYearMonth
  settingsRef.current = settings
  periodsRef.current = periods
  selectedPeriodRef.current = selectedPeriod
  pendingListOpenRef.current = pendingListOpen
  onPendingCountChangeRef.current = onPendingCountChange
  modalRef.current = modal
  waitingRef.current = waiting

  const publishPending = useCallback((next: MercadoPagoPendingRecord[]) => {
    setPending(next)
    onPendingCountChangeRef.current(next.length)
  }, [])

  useEffect(() => {
    const stored = listMercadoPagoPending(userId)
    publishPending(stored)
    for (const item of stored) seen.current.add(item.noticeId)
  }, [publishPending, userId])

  useEffect(() => {
    let alive = true

    const showReviews = (fresh: ReviewItem[]) => {
      const unseen = fresh.filter((review) => !seen.current.has(review.noticeId))
      if (unseen.length === 0) return
      for (const review of unseen) seen.current.add(review.noticeId)

      let nextModal = modalRef.current
      const nextWaiting = [...waitingRef.current]
      for (const review of unseen) {
        if (!nextModal && !noticeRef.current && !pendingListOpenRef.current) {
          nextModal = review
        } else nextWaiting.push(review)
      }
      waitingRef.current = nextWaiting
      modalRef.current = nextModal
      setWaiting(nextWaiting)
      setModal(nextModal)
    }

    const tick = async () => {
      if (running.current || !alive) return
      running.current = true
      const reviews: ReviewItem[] = []
      try {
        await pullMercadoPagoTestNotices(userId)
        if (!alive) return
        const notices = await listMercadoPagoNotices(userId)
        const currentSettings = settingsRef.current
        for (const notice of notices) {
          if (!alive || seen.current.has(notice.id)) continue
          if (isMercadoPagoPending(userId, notice.id)) {
            seen.current.add(notice.id)
            continue
          }
          const plan = planMercadoPagoNotice({
            noticeId: notice.id,
            externalId: notice.externalId,
            title: notice.title,
            body: notice.body,
            categoryHint: notice.categoryHint,
            postedAt: notice.postedAt,
            paymentTypeId: notice.paymentTypeId,
            installments: notice.installments,
            installmentAmount: notice.installmentAmount,
            totalAmount: notice.totalAmount,
            enabledAccounts: currentSettings.enabledAccounts,
            enabledFixed: currentSettings.enabledFixedCategories,
            customCategories: currentSettings.customCategories,
          })

          if (plan.type === 'ignore' || wasMercadoPagoApplied(userId, notice.externalId)) {
            seen.current.add(notice.id)
            await ackMercadoPagoNotice(userId, notice)
            continue
          }

          if (plan.type === 'review') {
            reviews.push({ ...plan.review, origin: notice.origin })
            continue
          }

          const saved = await saveAuto(
            userId,
            plan.expense,
            periodsRef.current,
            selectedPeriodRef.current,
            createRef.current,
            ensurePeriodRef.current,
          )
          if (saved === 'saved') {
            seen.current.add(notice.id)
            await ackMercadoPagoNotice(userId, notice)
            enqueueSaved(plan.expense)
          } else if (saved === 'taken') {
            seen.current.add(notice.id)
            await ackMercadoPagoNotice(userId, notice)
          } else if (saved === 'needs-period') {
            reviews.push(reviewFromAuto(plan.expense, notice.origin))
          }
        }
        if (alive) showReviews(reviews)
      } finally {
        running.current = false
      }
    }

    void tick()
    const timer = window.setInterval(() => void tick(), POLL_MS)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [userId])

  const showQueuedReview = () => {
    if (
      modalRef.current ||
      noticeRef.current ||
      pendingListOpenRef.current ||
      waitingRef.current.length === 0
    ) {
      return
    }
    const [next, ...rest] = waitingRef.current
    waitingRef.current = rest
    modalRef.current = next ?? null
    setWaiting(rest)
    setModal(next ?? null)
  }

  const enqueueSaved = (expense: MercadoPagoAutoExpense) => {
    if (noticeRef.current || modalRef.current) {
      noticeQueue.current.push(expense)
      return
    }
    noticeRef.current = expense
    setNotice(expense)
  }

  const advance = () => {
    const [next, ...rest] = waitingRef.current
    waitingRef.current = rest
    modalRef.current = next ?? null
    setWaiting(rest)
    setModal(next ?? null)
    if (!next) revealSaved()
  }

  const revealSaved = () => {
    if (noticeRef.current || modalRef.current) return
    const next = noticeQueue.current.shift()
    if (!next) return
    noticeRef.current = next
    setNotice(next)
  }

  const closeNotice = useCallback(() => {
    const next = noticeQueue.current.shift() ?? null
    noticeRef.current = next
    setNotice(next)
    if (!next) showQueuedReview()
  }, [])

  const finishReview = (item: ReviewItem) => {
    publishPending(forgetMercadoPagoPending(userId, item.noticeId))
    if (modalRef.current?.noticeId === item.noticeId) advance()
    else {
      waitingRef.current = waitingRef.current.filter(
        (review) => review.noticeId !== item.noticeId,
      )
      setWaiting(waitingRef.current)
    }
  }

  const confirm = async (result: MercadoPagoPromptResult) => {
    if (!modal) return
    setBusy(true)
    try {
      const claim = await claimMercadoPagoRegistration(userId, modal.externalId)
      if (claim === 'taken') {
        await ackMercadoPagoNotice(userId, { id: modal.noticeId, origin: modal.origin })
        finishReview(modal)
        return
      }
      const saved = await saveCardOrSingleExpense({
        postedAt: modal.postedAt,
        amount: result.amount,
        description: result.description,
        paymentTypeId: modal.paymentTypeId,
        installments: modal.installments,
        installmentAmount: modal.installmentAmount,
        totalAmount: modal.totalAmount,
        periods,
        selectedPeriod,
        ensurePeriodForYearMonth,
        createExpense,
        base: {
          accountType: result.accountType,
          category: result.category,
          originalCurrency: result.currency,
          customExchangeRate: result.customExchangeRate,
        },
      })
      if (saved === 'needs-period') {
        await releaseMercadoPagoRegistration(userId, modal.externalId)
        toast.error('No hay un mes donde guardar el gasto')
        return
      }
      await ackMercadoPagoNotice(userId, { id: modal.noticeId, origin: modal.origin })
      toast.success(
        (modal.installments ?? 1) > 1
          ? 'Cuotas de Mercado Pago registradas'
          : 'Gasto de Mercado Pago registrado',
      )
      finishReview(modal)
    } catch (error) {
      await releaseMercadoPagoRegistration(userId, modal.externalId)
      toast.error(getErrorMessage(error, 'No se pudo registrar el gasto'))
    } finally {
      setBusy(false)
    }
  }

  const postpone = () => {
    if (!modal) return
    const next = rememberMercadoPagoPending(userId, modal)
    publishPending(next)
    toast.success('Quedó en Registros pendientes')
    advance()
  }

  const rejectPending = async (item: MercadoPagoPendingRecord) => {
    setBusy(true)
    rememberMercadoPagoApplied(userId, item.externalId)
    try {
      await dismissMercadoPagoNotice(userId, { id: item.noticeId, origin: item.origin })
      publishPending(forgetMercadoPagoPending(userId, item.noticeId))
      toast.success('Gasto de Mercado Pago rechazado')
    } finally {
      setBusy(false)
    }
  }

  const addPending = (item: MercadoPagoPendingRecord) => {
    const review: ReviewItem = { ...item }
    modalRef.current = review
    setModal(review)
  }

  useEffect(() => {
    if (!pendingListOpen) showQueuedReview()
  }, [pendingListOpen])

  const closePrompt = () => {
    if (!modal) return
    if (isMercadoPagoPending(userId, modal.noticeId)) {
      modalRef.current = null
      setModal(null)
      return
    }
    postpone()
  }

  return (
    <>
      <MercadoPagoPendingPanel
        open={pendingListOpen && !modal}
        items={pending}
        busy={busy}
        onClose={onClosePendingList}
        onAdd={addPending}
        onReject={(item) => void rejectPending(item)}
      />
      {notice ? <MercadoPagoSavedNotice expense={notice} onClose={closeNotice} /> : null}
      {modal ? (
        <MercadoPagoExpensePrompt
          review={{
            ...modal,
            detail: clipMercadoPagoDetail(modal.detail),
          }}
          settings={settings}
          busy={busy}
          onConfirm={(result) => void confirm(result)}
          onDismiss={closePrompt}
        />
      ) : null}
    </>
  )
}

async function saveAuto(
  userId: string,
  expense: MercadoPagoAutoExpense,
  periods: Period[],
  selectedPeriod: Period | null,
  createExpense: (input: CreateExpenseInput) => Promise<unknown>,
  ensurePeriodForYearMonth?: (yearMonth: string) => Promise<Period | null>,
): Promise<'saved' | 'taken' | 'needs-period' | 'failed'> {
  const detail = clipMercadoPagoDetail(expense.detail)
  try {
    const claim = await claimMercadoPagoRegistration(userId, expense.externalId)
    if (claim === 'taken') return 'taken'
    const saved = await saveCardOrSingleExpense({
      postedAt: expense.postedAt,
      amount: expense.amount,
      description: detail ? normalizeCustomCategoryName(detail) : null,
      paymentTypeId: expense.paymentTypeId,
      installments: expense.installments,
      installmentAmount: expense.installmentAmount,
      totalAmount: expense.totalAmount,
      periods,
      selectedPeriod,
      ensurePeriodForYearMonth,
      createExpense,
      base: {
        accountType: expense.accountType,
        category: expense.category,
        originalCurrency: expense.currency,
        customExchangeRate: null,
      },
    })
    if (saved === 'needs-period') {
      await releaseMercadoPagoRegistration(userId, expense.externalId)
      return 'needs-period'
    }
    return 'saved'
  } catch (error) {
    await releaseMercadoPagoRegistration(userId, expense.externalId)
    toast.error(getErrorMessage(error, 'No se pudo registrar el gasto'))
    return 'failed'
  }
}

function reviewFromAuto(
  expense: MercadoPagoAutoExpense,
  origin: MpNotice['origin'],
): ReviewItem {
  return {
    noticeId: expense.noticeId,
    externalId: expense.externalId,
    kind: 'payment',
    amount: expense.amount,
    currency: expense.currency,
    detail: expense.detail,
    accountType: expense.accountType,
    category: expense.category,
    customName: expense.customName,
    postedAt: expense.postedAt,
    paymentTypeId: expense.paymentTypeId,
    installments: expense.installments,
    installmentAmount: expense.installmentAmount,
    totalAmount: expense.totalAmount,
    origin,
  }
}

async function saveCardOrSingleExpense(input: {
  postedAt: string
  amount: number
  description: string | null
  paymentTypeId?: string
  installments?: number
  installmentAmount?: number
  totalAmount?: number
  periods: Period[]
  selectedPeriod: Period | null
  ensurePeriodForYearMonth?: (yearMonth: string) => Promise<Period | null>
  createExpense: (input: CreateExpenseInput) => Promise<unknown>
  base: Omit<CreateExpenseInput, 'periodId' | 'originalAmount' | 'description'>
}): Promise<'saved' | 'needs-period'> {
  const payment = {
    payment_type_id: input.paymentTypeId,
    installments: input.installments,
    transaction_amount: input.totalAmount ?? input.amount,
    transaction_details: { installment_amount: input.installmentAmount },
  }
  const schedule = buildInstallmentSchedule(payment, input.postedAt)
  if (schedule.length <= 1) {
    const period = periodForMercadoPagoNotice(input.periods, input.postedAt, input.selectedPeriod)
    if (!period) return 'needs-period'
    await input.createExpense({
      ...input.base,
      periodId: period.id,
      originalAmount: input.amount,
      description: input.description,
    })
    return 'saved'
  }

  const periodsByMonth = await periodsForInstallmentMonths(
    input.periods,
    schedule.map((item) => item.yearMonth),
    input.selectedPeriod,
    input.ensurePeriodForYearMonth,
  )
  const drafts = draftsForCardPayment({
    payment,
    paidAt: input.postedAt,
    amountOverride: input.amount,
    description: input.description,
    periodsByMonth,
  })
  if (drafts.length !== schedule.length) return 'needs-period'
  await createInstallmentExpenses(drafts, input.base, input.createExpense)
  return 'saved'
}
