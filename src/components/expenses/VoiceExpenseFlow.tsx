import { useEffect, useMemo, useRef, useState } from 'react'
import { ACCOUNT_LABELS, CURRENCY_LABELS } from '@/constants/categories'
import {
  collectTranscripts,
  createSpeechRecognition,
  speakSpanish,
  type BrowserSpeechRecognition,
} from '@/services/voiceExpense/browserSpeech'
import {
  parseVoiceAccountReply,
  parseVoiceExpense,
  voiceCurrencyHint,
  type VoiceCategoryOption,
  type VoiceExpenseDraft,
  type VoiceParseContext,
} from '@/services/voiceExpense/parseVoiceExpense'
import {
  needsConversionPreview,
  previewAccountingAmount,
  type ExchangeRates,
} from '@/services/AccountingCurrency'
import { AccountType, Category, Currency } from '@/types/enums'
import { formatExchangeRateLabel, formatMoneyLabel } from '@/utils/formatters'
import { formatAmountFromNumber, parseAmountInput } from '@/validators/amount'
import { AmountInput } from '@/components/ui/AmountInput'
import { Button } from '@/components/ui/Button'

type Phase = 'listening' | 'asking-account' | 'confirm' | 'missing'

interface VoiceExpenseFlowProps {
  open: boolean
  context: VoiceParseContext
  accountingCurrency: Currency
  exchangeRates: ExchangeRates
  onCancel: () => void
  onConfirm: (draft: {
    amount: number
    currency: Currency
    category: Category
    description: string | null
    accountType: AccountType
  }) => void
}

function categoryKey(option: VoiceCategoryOption): string {
  return `${option.category}:${option.customName ?? ''}`
}

function findCategory(
  categories: VoiceCategoryOption[],
  category: Category | null,
  customName: string | null,
): VoiceCategoryOption | null {
  if (!category) return null
  return (
    categories.find(
      (item) =>
        item.category === category &&
        (item.customName ?? '') === (customName ?? ''),
    ) ?? null
  )
}

export function VoiceExpenseFlow({
  open,
  context,
  accountingCurrency,
  exchangeRates,
  onCancel,
  onConfirm,
}: VoiceExpenseFlowProps) {
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null)
  const draftRef = useRef<VoiceExpenseDraft | null>(null)
  const phaseRef = useRef<Phase>('listening')
  const sessionRef = useRef(0)
  const [phase, setPhase] = useState<Phase>('listening')
  const [interim, setInterim] = useState('')
  const [status, setStatus] = useState('Escuchando…')
  const [draft, setDraft] = useState<VoiceExpenseDraft | null>(null)
  const [amountText, setAmountText] = useState('')
  const [currency, setCurrency] = useState<Currency>(context.defaultCurrency)
  const [detail, setDetail] = useState('')
  const [categoryKeyValue, setCategoryKeyValue] = useState('')
  const [accountType, setAccountType] = useState<AccountType | null>(null)
  const [error, setError] = useState<string | null>(null)

  const hint = voiceCurrencyHint(context.defaultCurrency, context.enabledCurrencies)
  const showCurrencyToggle = context.enabledCurrencies.length > 1

  const stopRecognition = () => {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    if (!recognition) return
    recognition.onresult = null
    recognition.onerror = null
    recognition.onend = null
    try {
      recognition.abort()
    } catch {
      /* noop */
    }
  }

  const applyDraft = (next: VoiceExpenseDraft) => {
    draftRef.current = next
    setDraft(next)
    setAmountText(next.amount != null ? formatAmountFromNumber(next.amount) : '')
    setCurrency(next.currency)
    setDetail(next.detail ?? '')
    const matched = findCategory(context.categories, next.category, next.customCategoryName)
    setCategoryKeyValue(matched ? categoryKey(matched) : '')
    setAccountType(next.accountType)
  }

  const listen = (mode: 'expense' | 'account') => {
    const session = sessionRef.current
    stopRecognition()
    const recognition = createSpeechRecognition()
    if (!recognition) {
      setError('Este navegador no puede escuchar.')
      setPhase('missing')
      phaseRef.current = 'missing'
      return
    }

    recognitionRef.current = recognition
    setInterim('')
    setError(null)
    setStatus(mode === 'account' ? '¿Blanco o negro?' : 'Escuchando…')
    setPhase(mode === 'account' ? 'asking-account' : 'listening')
    phaseRef.current = mode === 'account' ? 'asking-account' : 'listening'

    recognition.onresult = (event) => {
      if (session !== sessionRef.current) return
      const { finalTranscripts, interim: partial } = collectTranscripts(event)
      if (partial) setInterim(partial)
      if (finalTranscripts.length === 0) return

      if (phaseRef.current === 'asking-account') {
        const spoken = parseVoiceAccountReply(finalTranscripts[0] ?? '', context.enabledAccounts)
        if (!spoken || !draftRef.current) {
          setStatus('¿Blanco o negro?')
          window.setTimeout(() => {
            if (session !== sessionRef.current) return
            void askAccount()
          }, 250)
          return
        }
        const completed = {
          ...draftRef.current,
          accountType: spoken,
          accountMissing: false,
        }
        applyDraft(completed)
        setPhase('confirm')
        phaseRef.current = 'confirm'
        return
      }

      const parsed = parseVoiceExpense(finalTranscripts, context)
      applyDraft(parsed)
      if (parsed.accountMissing) {
        void askAccount()
        return
      }
      if (parsed.amount == null || parsed.category == null) {
        setPhase('confirm')
        phaseRef.current = 'confirm'
        return
      }
      setPhase('confirm')
      phaseRef.current = 'confirm'
    }

    recognition.onerror = (event) => {
      if (session !== sessionRef.current) return
      if (event.error === 'aborted') return
      if (event.error === 'not-allowed') {
        setError('Hay que permitir el micrófono para cargar por voz.')
      } else if (event.error === 'no-speech') {
        setError('No se escuchó nada. Probá de nuevo.')
      } else if (event.error === 'network') {
        setError('El dictado del navegador necesita conexión.')
      } else {
        setError('No se pudo escuchar. Probá de nuevo.')
      }
      setPhase('missing')
      phaseRef.current = 'missing'
    }

    recognition.onend = () => {
      recognitionRef.current = null
    }

    try {
      recognition.start()
    } catch {
      setError('No se pudo empezar a escuchar.')
      setPhase('missing')
      phaseRef.current = 'missing'
    }
  }

  const askAccount = async () => {
    const session = sessionRef.current
    setPhase('asking-account')
    phaseRef.current = 'asking-account'
    setStatus('¿Blanco o negro?')
    await speakSpanish('¿Blanco o negro?')
    window.setTimeout(() => {
      if (session !== sessionRef.current) return
      listen('account')
    }, 350)
  }

  useEffect(() => {
    if (!open) {
      sessionRef.current += 1
      stopRecognition()
      window.speechSynthesis?.cancel()
      return
    }
    sessionRef.current += 1
    draftRef.current = null
    setDraft(null)
    setInterim('')
    setError(null)
    listen('expense')
    return () => {
      sessionRef.current += 1
      stopRecognition()
      window.speechSynthesis?.cancel()
    }
    // Arranca una sola vez al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const selectedCategory = useMemo(
    () => context.categories.find((item) => categoryKey(item) === categoryKeyValue) ?? null,
    [categoryKeyValue, context.categories],
  )

  const parsedAmount = parseAmountInput(amountText)
  const canConfirm =
    parsedAmount != null && selectedCategory != null && accountType != null

  const showConversion =
    accountType != null &&
    needsConversionPreview(context.enabledCurrencies, currency, accountingCurrency)
  const preview =
    showConversion && parsedAmount != null && accountType
      ? previewAccountingAmount(
          parsedAmount,
          currency,
          accountingCurrency,
          accountType,
          exchangeRates,
        )
      : null

  if (!open) return null

  const confirm = () => {
    if (!canConfirm || parsedAmount == null || !selectedCategory || !accountType) return
    const trimmedDetail = detail.trim().slice(0, 40)
    const description =
      selectedCategory.category === Category.OTHER
        ? (selectedCategory.customName ?? (trimmedDetail || null))
        : trimmedDetail || null
    onConfirm({
      amount: parsedAmount,
      currency,
      category: selectedCategory.category,
      description,
      accountType,
    })
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[var(--overlay)] p-4">
      <div className="w-full max-w-md rounded-2xl bg-[var(--surface)] p-5">
        {phase === 'listening' || phase === 'asking-account' ? (
          <>
            <h2 className="mb-2 text-lg font-semibold">
              {phase === 'asking-account' ? '¿Blanco o negro?' : 'Escuchando…'}
            </h2>
            <p className="mb-3 text-sm text-[var(--muted)]">{hint}</p>
            <p className="mb-4 min-h-12 text-base" aria-live="polite">
              {interim || status}
            </p>
            <p className="mb-4 text-xs text-[var(--muted)]">
              El dictado lo hace el navegador.
            </p>
            <Button variant="ghost" className="w-full" onClick={onCancel} aria-label="Cancelar">
              Cancelar
            </Button>
          </>
        ) : null}

        {phase === 'missing' ? (
          <>
            <h2 className="mb-2 text-lg font-semibold">No se pudo escuchar</h2>
            <p className="mb-4 text-sm text-[var(--muted)]">{error}</p>
            <div className="flex gap-3">
              <Button variant="ghost" className="flex-1" onClick={onCancel}>
                Cancelar
              </Button>
              <Button className="flex-1" onClick={() => listen('expense')}>
                Reintentar
              </Button>
            </div>
          </>
        ) : null}

        {phase === 'confirm' && draft ? (
          <>
            <h2 className="mb-2 text-lg font-semibold">Esto entendí</h2>
            <p className="mb-1 text-sm text-[var(--muted)]">“{draft.transcript}”</p>
            <p className="mb-4 text-xs text-[var(--muted)]">
              El dictado lo hace el navegador. Revisá antes de guardar.
            </p>

            {draft.accountNotice ? (
              <p className="mb-3 text-sm text-[var(--muted)]">{draft.accountNotice}</p>
            ) : null}
            {draft.currencyNotice ? (
              <p className="mb-3 text-sm text-[var(--muted)]">{draft.currencyNotice}</p>
            ) : null}

            {context.enabledAccounts.length > 1 ? (
              <div className="mb-4">
                <p className="mb-2 text-sm font-medium">Cuenta</p>
                <div
                  className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--fill)] p-1"
                  role="group"
                  aria-label="Cuenta"
                >
                  {context.enabledAccounts.map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={accountType === item}
                      className={`min-h-10 rounded-lg font-semibold ${
                        accountType === item
                          ? 'bg-[var(--segment-active)] text-[var(--text)] shadow-sm'
                          : 'text-[var(--muted)]'
                      }`}
                      onClick={() => setAccountType(item)}
                    >
                      {ACCOUNT_LABELS[item]}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mb-3 text-sm font-medium">
                Cuenta: {accountType ? ACCOUNT_LABELS[accountType] : 'Falta la cuenta'}
              </p>
            )}

            {showCurrencyToggle ? (
              <div
                className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-[var(--fill)] p-1"
                role="group"
                aria-label="Moneda"
              >
                {context.enabledCurrencies.map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={currency === item}
                    className={`min-h-10 rounded-lg font-semibold ${
                      currency === item
                        ? 'bg-[var(--segment-active)] text-[var(--text)] shadow-sm'
                        : 'text-[var(--muted)]'
                    }`}
                    onClick={() => setCurrency(item)}
                  >
                    {CURRENCY_LABELS[item]}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mb-4 text-sm text-[var(--muted)]">
                Moneda: {CURRENCY_LABELS[currency]}
              </p>
            )}

            <label className="mb-4 block" htmlFor="voice-amount">
              <span className="mb-2 block text-sm font-medium">Monto</span>
              <AmountInput
                id="voice-amount"
                value={amountText}
                onChange={setAmountText}
                className="min-h-14 w-full rounded-xl border border-[var(--border)] px-4 text-center text-3xl outline-none focus:border-[var(--blue)]"
                aria-label="Monto"
              />
            </label>

            <label className="mb-4 block" htmlFor="voice-category">
              <span className="mb-2 block text-sm font-medium">Categoría</span>
              <select
                id="voice-category"
                value={categoryKeyValue}
                onChange={(event) => setCategoryKeyValue(event.target.value)}
                className="min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-base outline-none focus:border-[var(--blue)]"
                aria-label="Categoría"
              >
                <option value="">Elegí una categoría</option>
                {context.categories.map((item) => (
                  <option key={categoryKey(item)} value={categoryKey(item)}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            {selectedCategory?.category !== Category.OTHER || !selectedCategory.customName ? (
              <label className="mb-4 block" htmlFor="voice-detail">
                <span className="mb-2 block text-sm font-medium">Detalle (opcional)</span>
                <input
                  id="voice-detail"
                  type="text"
                  value={detail}
                  maxLength={40}
                  onChange={(event) => setDetail(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-[var(--border)] px-4 text-base outline-none focus:border-[var(--blue)]"
                  aria-label="Detalle (opcional)"
                />
              </label>
            ) : null}

            {showConversion && accountType ? (
              <div className="mb-4 space-y-1 text-sm text-[var(--muted)]">
                <p>
                  {formatExchangeRateLabel(
                    accountType === AccountType.WHITE
                      ? exchangeRates.usdWhite
                      : exchangeRates.usdCash,
                    accountType,
                  )}
                </p>
                <p>
                  Se registrará:{' '}
                  <span className="font-medium text-[var(--text)]">
                    {preview != null ? formatMoneyLabel(preview, accountingCurrency) : '—'}
                  </span>
                </p>
              </div>
            ) : null}

            {!canConfirm ? (
              <p className="mb-3 text-sm text-[var(--red)]" role="alert">
                Falta el monto, la categoría o la cuenta. No se guarda así.
              </p>
            ) : null}

            <div className="flex gap-3">
              <Button variant="ghost" className="flex-1" onClick={onCancel} aria-label="Cancelar">
                Cancelar
              </Button>
              <Button
                className="flex-1"
                onClick={confirm}
                disabled={!canConfirm}
                aria-label="Guardar"
              >
                Guardar
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
