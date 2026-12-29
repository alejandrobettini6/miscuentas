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
  const settingsRef = useRef(settings)
  const periodsRef = useRef(periods)
  const selectedPeriodRef = useRef(selectedPeriod)
  const pendingListOpenRef = useRef(pendingListOpen)
  const onPendingCountChangeRef = useRef(onPendingCountChange)
  createRef.current = createExpense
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
    const period = periodForMercadoPagoNotice(periods, modal.postedAt, selectedPeriod)
    if (!period) {
      toast.error('No hay un mes donde guardar el gasto')
      return
    }
    setBusy(true)
    try {
      const claim = await claimMercadoPagoRegistration(userId, modal.externalId)
      if (claim === 'taken') {
        await ackMercadoPagoNotice(userId, { id: modal.noticeId, origin: modal.origin })
        finishReview(modal)
        return
      }
      await createExpense({
        periodId: period.id,
        accountType: result.accountType,
        category: result.category,
        description: result.description,
        originalAmount: result.amount,
        originalCurrency: result.currency,
        customExchangeRate: result.customExchangeRate,
      })
      await ackMercadoPagoNotice(userId, { id: modal.noticeId, origin: modal.origin })
      toast.success('Gasto de Mercado Pago registrado')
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
): Promise<'saved' | 'taken' | 'needs-period' | 'failed'> {
  const period = periodForMercadoPagoNotice(periods, expense.postedAt, selectedPeriod)
  if (!period) return 'needs-period'
  const detail = clipMercadoPagoDetail(expense.detail)
  try {
    const claim = await claimMercadoPagoRegistration(userId, expense.externalId)
    if (claim === 'taken') return 'taken'
    await createExpense({
      periodId: period.id,
      accountType: expense.accountType,
      category: expense.category,
      description: detail ? normalizeCustomCategoryName(detail) : null,
      originalAmount: expense.amount,
      originalCurrency: expense.currency,
      customExchangeRate: null,
    })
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
    origin,
  }
}
