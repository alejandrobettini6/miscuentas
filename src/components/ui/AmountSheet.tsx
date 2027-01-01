import { useEffect, useRef, useState } from 'react'
import { ACCOUNT_LABELS } from '@/constants/categories'
import { useBackButtonClose } from '@/hooks/useBackButtonClose'
import {
  accountExchangeRate,
  needsConversionPreview,
  previewAccountingAmount,
  type ExchangeRates,
} from '@/services/AccountingCurrency'
import { AccountType, Currency } from '@/types/enums'
import { formatExchangeRateLabel, formatMoneyLabel } from '@/utils/formatters'
import { formatAmountFromNumber, parseAmountInput } from '@/validators/amount'
import { AmountInput } from './AmountInput'
import { Button } from './Button'

interface AmountSheetProps {
  open: boolean
  title: string
  initialAmount?: string
  initialCurrency?: Currency
  enabledCurrencies?: Currency[]
  showCategoryName?: boolean
  /** Detalle opcional dentro de una categoría fija (no crea fila nueva). */
  showDetail?: boolean
  showAccountToggle?: boolean
  enabledAccounts?: AccountType[]
  initialAccountType?: AccountType
  accountToggleLabel?: string
  showIncomeDetail?: boolean
  initialDetail?: string
  accountingCurrency?: Currency
  exchangeRates?: ExchangeRates
  /** Cuenta vigente cuando no hay selector interno (tab Blanco/Negro o fila de ingreso). */
  activeAccountType?: AccountType
  /** Gastos con ARS+USD: permite override de cotización por movimiento. */
  allowCustomExchangeRate?: boolean
  initialCustomExchangeRate?: string
  onSubmit: (
    amount: string,
    currency: Currency,
    extra?: string,
    accountType?: AccountType,
    customExchangeRate?: number | null,
  ) => void
  onCancel: () => void
}

export function AmountSheet({
  open,
  title,
  initialAmount = '',
  initialCurrency = Currency.USD,
  enabledCurrencies = [Currency.USD, Currency.ARS],
  showCategoryName = false,
  showDetail = false,
  showAccountToggle = false,
  enabledAccounts = [AccountType.WHITE, AccountType.CASH],
  initialAccountType = AccountType.WHITE,
  accountToggleLabel = 'Dónde registrar',
  showIncomeDetail = false,
  initialDetail = '',
  accountingCurrency,
  exchangeRates,
  activeAccountType,
  allowCustomExchangeRate = false,
  initialCustomExchangeRate = '',
  onSubmit,
  onCancel,
}: AmountSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const wasOpenRef = useRef(false)
  const [amount, setAmount] = useState(initialAmount)
  const [currency, setCurrency] = useState(initialCurrency)
  const [accountType, setAccountType] = useState(initialAccountType)
  const [categoryName, setCategoryName] = useState('')
  const [detail, setDetail] = useState('')
  const [amountError, setAmountError] = useState(false)
  const [customRate, setCustomRate] = useState('')
  const [customRateError, setCustomRateError] = useState(false)
  const submittedRef = useRef(false)
  const cancelledRef = useRef(false)

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false
      return
    }

    if (wasOpenRef.current) return
    wasOpenRef.current = true

    submittedRef.current = false
    cancelledRef.current = false
    setAmountError(false)
    setAmount(
      initialAmount
        ? initialAmount.includes('.') || initialAmount.includes(',')
          ? initialAmount
          : formatAmountFromNumber(Number(initialAmount))
        : '',
    )
    const safeCurrency = enabledCurrencies.includes(initialCurrency)
      ? initialCurrency
      : (enabledCurrencies[0] ?? Currency.USD)
    setCurrency(safeCurrency)
    const safeAccount = enabledAccounts.includes(initialAccountType)
      ? initialAccountType
      : (enabledAccounts[0] ?? AccountType.WHITE)
    setAccountType(safeAccount)
    setCategoryName('')
    setDetail(showIncomeDetail ? initialDetail : '')
    setCustomRate(
      initialCustomExchangeRate
        ? initialCustomExchangeRate.includes('.') ||
            initialCustomExchangeRate.includes(',')
          ? initialCustomExchangeRate
          : formatAmountFromNumber(Number(initialCustomExchangeRate))
        : '',
    )
    setCustomRateError(false)
    const timer = window.setTimeout(() => inputRef.current?.focus(), 50)
    return () => window.clearTimeout(timer)
  }, [
    open,
    initialAmount,
    initialCurrency,
    initialAccountType,
    initialDetail,
    enabledCurrencies,
    enabledAccounts,
    showIncomeDetail,
    initialCustomExchangeRate,
  ])

  useBackButtonClose(open, () => {
    cancelledRef.current = true
    onCancel()
  })

  if (!open) return null

  const showCurrencyToggle = enabledCurrencies.length > 1
  const showAccountSelector = showAccountToggle && enabledAccounts.length > 1
  const effectiveAccount = showAccountToggle
    ? accountType
    : (activeAccountType ?? accountType)
  const showCustomExchangeRate =
    allowCustomExchangeRate &&
    enabledCurrencies.length > 1 &&
    currency === Currency.ARS
  const showConversionPreview = needsConversionPreview(
    enabledCurrencies,
    currency,
    accountingCurrency,
  )
  const parsedCustomRate = customRate.trim() ? parseAmountInput(customRate) : null
  const effectiveCustomRate =
    showCustomExchangeRate &&
    parsedCustomRate != null &&
    parsedCustomRate > 0
      ? parsedCustomRate
      : null
  const defaultAccountRate = exchangeRates
    ? accountExchangeRate(effectiveAccount, exchangeRates)
    : 1
  const displayRate = effectiveCustomRate ?? defaultAccountRate
  const parsedAmount = parseAmountInput(amount)
  const previewAmount =
    showConversionPreview &&
    accountingCurrency != null &&
    parsedAmount != null
      ? previewAccountingAmount(
          parsedAmount,
          currency,
          accountingCurrency,
          effectiveAccount,
          exchangeRates ?? { usdWhite: 1, usdCash: 1 },
          effectiveCustomRate,
        )
      : null

  const commit = (options?: { dismissIfEmpty?: boolean }) => {
    if (submittedRef.current || cancelledRef.current) return

    const parsed = parseAmountInput(amount)
    if (parsed === null) {
      if (options?.dismissIfEmpty && !amount.trim()) {
        cancelledRef.current = true
        onCancel()
        return
      }
      setAmountError(true)
      inputRef.current?.focus()
      return
    }

    setAmountError(false)

    let customExchangeRate: number | null = null
    if (showCustomExchangeRate && customRate.trim()) {
      const parsedCustom = parseAmountInput(customRate)
      if (parsedCustom === null || parsedCustom <= 0) {
        setCustomRateError(true)
        submittedRef.current = false
        return
      }
      setCustomRateError(false)
      customExchangeRate = parsedCustom
    } else {
      setCustomRateError(false)
    }

    submittedRef.current = true
    const extra = showCategoryName
      ? categoryName
      : showDetail || showIncomeDetail
        ? detail
        : undefined
    onSubmit(
      amount,
      currency,
      extra,
      showAccountToggle ? accountType : undefined,
      showCustomExchangeRate ? customExchangeRate : undefined,
    )
  }

  const scheduleCommit = () => {
    window.setTimeout(() => {
      if (cancelledRef.current || submittedRef.current) return
      if (panelRef.current?.contains(document.activeElement)) return
      commit({ dismissIfEmpty: true })
    }, 0)
  }

  const handleCancel = () => {
    cancelledRef.current = true
    onCancel()
  }

  const handleAmountChange = (value: string) => {
    setAmount(value)
    if (amountError) setAmountError(false)
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[var(--overlay)] p-4">
      <div ref={panelRef} className="w-full max-w-md rounded-2xl bg-[var(--surface)] p-5">
        <h2 className="mb-4 text-lg font-semibold">{title}</h2>

        {showAccountSelector ? (
          <div className="mb-4">
            <p className="mb-2 text-sm font-medium text-[var(--text)]">
              {accountToggleLabel}
            </p>
            <div
              className="grid gap-1 rounded-xl bg-[var(--fill)] p-1"
              style={{
                gridTemplateColumns: `repeat(${enabledAccounts.length}, minmax(0, 1fr))`,
              }}
              role="group"
              aria-label={accountToggleLabel}
            >
              {enabledAccounts.map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-label={ACCOUNT_LABELS[item]}
                  aria-pressed={accountType === item}
                  className={`min-h-10 rounded-lg font-semibold ${
                    accountType === item
                      ? 'bg-[var(--segment-active)] text-[var(--text)] shadow-sm'
                      : 'text-[var(--muted)]'
                  }`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setAccountType(item)}
                >
                  {ACCOUNT_LABELS[item]}
                </button>
              ))}
            </div>
          </div>
        ) : showAccountToggle ? (
          <p className="mb-4 text-center text-sm font-medium text-[var(--muted)]">
            Cuenta: {ACCOUNT_LABELS[enabledAccounts[0] ?? accountType]}
          </p>
        ) : null}

        {showCurrencyToggle ? (
          <div
            className="mb-4 grid gap-1 rounded-xl bg-[var(--fill)] p-1"
            style={{
              gridTemplateColumns: `repeat(${enabledCurrencies.length}, minmax(0, 1fr))`,
            }}
            role="group"
            aria-label="Moneda"
          >
            {enabledCurrencies.map((item) => (
              <button
                key={item}
                type="button"
                aria-label={item}
                aria-pressed={currency === item}
                className={`min-h-10 rounded-lg font-semibold ${
                  currency === item
                    ? 'bg-[var(--segment-active)] text-[var(--text)] shadow-sm'
                    : 'text-[var(--muted)]'
                }`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setCurrency(item)}
              >
                {item}
              </button>
            ))}
          </div>
        ) : (
          <p className="mb-4 text-center text-sm font-medium text-[var(--muted)]">
            Moneda: {enabledCurrencies[0] ?? currency}
          </p>
        )}

        <label className="mb-4 block" htmlFor="amount-input">
          <span
            className={`mb-2 block text-sm font-medium ${
              amountError ? 'text-[var(--red)]' : 'text-[var(--text)]'
            }`}
          >
            Ingresá el monto
          </span>
          <AmountInput
            id="amount-input"
            ref={inputRef}
            value={amount}
            onChange={handleAmountChange}
            onBlur={scheduleCommit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                commit()
              }
            }}
            className={`min-h-14 w-full rounded-xl border px-4 text-center text-3xl outline-none ${
              amountError
                ? 'border-[var(--red)] focus:border-[var(--red)]'
                : 'border-[var(--border)] focus:border-[var(--blue)]'
            }`}
            aria-label="Ingresá el monto"
            aria-invalid={amountError}
            aria-describedby={amountError ? 'amount-error' : undefined}
          />
          {amountError && (
            <p id="amount-error" className="mt-2 text-sm text-[var(--red)]" role="alert">
              El monto es obligatorio
            </p>
          )}
        </label>

        {showConversionPreview && accountingCurrency != null && (
          <div className="mb-4 space-y-1 text-sm text-[var(--muted)]">
            <p className="tabular-nums">
              {effectiveCustomRate != null
                ? `Cotización personalizada: $ ${formatAmountFromNumber(displayRate)}`
                : formatExchangeRateLabel(displayRate, effectiveAccount)}
            </p>
            <p aria-live="polite">
              Se registrará:{' '}
              <span className="font-medium tabular-nums text-[var(--text)]">
                {previewAmount != null
                  ? formatMoneyLabel(previewAmount, accountingCurrency)
                  : '—'}
              </span>
            </p>
          </div>
        )}

        {showIncomeDetail && (
          <label className="mb-4 block" htmlFor="income-detail-input">
            <span className="mb-2 block text-sm font-medium text-[var(--text)]">
              Detalle (opcional)
            </span>
            <input
              id="income-detail-input"
              type="text"
              value={detail}
              onChange={(event) => setDetail(event.target.value)}
              onBlur={scheduleCommit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commit()
                }
              }}
              placeholder="ej. Trabajo"
              maxLength={40}
              className="min-h-12 w-full rounded-xl border border-[var(--border)] px-4 text-base outline-none focus:border-[var(--blue)]"
              aria-label="Detalle (opcional)"
            />
          </label>
        )}

        {showCategoryName && (
          <label className="mb-4 block" htmlFor="category-name-input">
            <span className="mb-2 block text-sm font-medium text-[var(--text)]">
              Nombre de categoría (opcional)
            </span>
            <input
              id="category-name-input"
              type="text"
              value={categoryName}
              onChange={(event) => setCategoryName(event.target.value)}
              onBlur={scheduleCommit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commit()
                }
              }}
              placeholder="Vacío = Otros"
              maxLength={40}
              className="min-h-12 w-full rounded-xl border border-[var(--border)] px-4 text-base outline-none focus:border-[var(--blue)]"
              aria-label="Nombre de categoría (opcional)"
            />
          </label>
        )}

        {showDetail && !showCategoryName && !showIncomeDetail && (
          <label className="mb-4 block" htmlFor="detail-input">
            <span className="mb-2 block text-sm font-medium text-[var(--text)]">
              Detalle (opcional)
            </span>
            <input
              id="detail-input"
              type="text"
              value={detail}
              onChange={(event) => setDetail(event.target.value)}
              onBlur={scheduleCommit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commit()
                }
              }}
              placeholder="ej. Carnicería"
              maxLength={40}
              className="min-h-12 w-full rounded-xl border border-[var(--border)] px-4 text-base outline-none focus:border-[var(--blue)]"
              aria-label="Detalle (opcional)"
            />
          </label>
        )}

        {showCustomExchangeRate && (
          <div className="mb-4">
            <p className="mb-3 text-sm text-[var(--muted)]">
              Solo para este gasto. Si la dejás vacía, usamos{' '}
              {formatExchangeRateLabel(defaultAccountRate, effectiveAccount)}.
            </p>
            <label className="block" htmlFor="custom-rate-input">
              <span
                className={`mb-2 block text-sm font-medium ${
                  customRateError ? 'text-[var(--red)]' : 'text-[var(--text)]'
                }`}
              >
                Cotización personalizada (opcional)
              </span>
              <AmountInput
                id="custom-rate-input"
                value={customRate}
                onChange={(value) => {
                  setCustomRate(value)
                  if (customRateError) setCustomRateError(false)
                }}
                onBlur={scheduleCommit}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    commit()
                  }
                }}
                placeholder={`Default: ${formatAmountFromNumber(defaultAccountRate)}`}
                className={`min-h-12 w-full rounded-xl border px-4 text-center text-base outline-none placeholder:text-transparent sm:placeholder:text-[var(--muted)] ${
                  customRateError
                    ? 'border-[var(--red)] focus:border-[var(--red)]'
                    : 'border-[var(--border)] focus:border-[var(--blue)]'
                }`}
                aria-label="Cotización personalizada (opcional)"
                aria-invalid={customRateError}
              />
              {customRateError && (
                <p className="mt-2 text-sm text-[var(--red)]" role="alert">
                  La cotización debe ser mayor a cero
                </p>
              )}
            </label>
          </div>
        )}

        <div className="flex gap-3">
          <Button
            variant="ghost"
            className="flex-1"
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleCancel}
            aria-label="Cancelar"
          >
            Cancelar
          </Button>
          <Button
            className="flex-1"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => commit()}
            aria-label="Aceptar"
          >
            Aceptar
          </Button>
        </div>
      </div>
    </div>
  )
}
