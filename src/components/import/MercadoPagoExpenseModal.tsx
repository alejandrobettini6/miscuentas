import { useEffect, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { AmountInput } from '@/components/ui/AmountInput'
import { CATEGORY_LABELS, ACCOUNT_LABELS } from '@/constants/categories'
import type { Settings } from '@/types/models'
import { AccountType, Category, Currency } from '@/types/enums'
import type { CreateExpenseInput } from '@/types/models'
import type { MercadoPagoPendingPayment } from '@/services/MercadoPagoService'
import { formatExchangeRateLabel, formatMoneyLabel } from '@/utils/formatters'
import { formatAmountFromNumber, parseAmountInput } from '@/validators/amount'
import {
  accountExchangeRate,
  needsConversionPreview,
  previewAccountingAmount,
  resolveAccountingCurrency,
  type ExchangeRates,
} from '@/services/AccountingCurrency'
import { clipMercadoPagoDetail } from '@/services/mercadopago/parseNotification'
import { paymentMediumLabel } from '@/services/mercadopago/cardPayment'

interface MercadoPagoExpenseModalProps {
  payment: MercadoPagoPendingPayment | null
  settings: Settings
  periodId: string | null
  busy?: boolean
  onClose: () => void
  onAccept: (input: CreateExpenseInput, payment: MercadoPagoPendingPayment) => void
  onReject: (payment: MercadoPagoPendingPayment) => void
}

function pendingPaymentDetail(payment: MercadoPagoPendingPayment): string {
  return clipMercadoPagoDetail(payment.description)
}

export function MercadoPagoExpenseModal({
  payment,
  settings,
  periodId,
  busy = false,
  onClose,
  onAccept,
  onReject,
}: MercadoPagoExpenseModalProps) {
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(Currency.ARS)
  const [description, setDescription] = useState('')
  const [customRate, setCustomRate] = useState('')
  const [category, setCategory] = useState<Category>(Category.OTHER)
  const [accountType, setAccountType] = useState<AccountType>(AccountType.WHITE)

  useEffect(() => {
    if (!payment) return
    setAmount(formatAmountFromNumber(payment.amount))
    setCurrency(payment.currency)
    setDescription(pendingPaymentDetail(payment))
    setCustomRate('')
    setCategory(Category.OTHER)
    setAccountType(settings.enabledAccounts[0] ?? AccountType.WHITE)
  }, [payment, settings.enabledAccounts])

  if (!payment) return null

  const availableCurrencies = Array.from(
    new Set([...settings.enabledCurrencies, payment.currency]),
  )
  const availableAccounts = settings.enabledAccounts.length
    ? settings.enabledAccounts
    : [AccountType.WHITE]
  const availableCategories = [
    ...settings.enabledFixedCategories,
    Category.OTHER,
  ]
  const accountingCurrency = resolveAccountingCurrency(settings)
  const rates: ExchangeRates = {
    usdWhite: settings.usdWhite,
    usdCash: settings.usdCash,
  }
  const customRateEnabled =
    settings.enabledCurrencies.length > 1 && currency === Currency.ARS
  const parsedCustom = customRate.trim() ? parseAmountInput(customRate) : null
  const effectiveCustom =
    customRateEnabled && parsedCustom != null && parsedCustom > 0
      ? parsedCustom
      : null
  const parsedAmount = parseAmountInput(amount)
  const preview =
    needsConversionPreview(settings.enabledCurrencies, currency, accountingCurrency) &&
    parsedAmount != null
      ? previewAccountingAmount(
          parsedAmount,
          currency,
          accountingCurrency,
          accountType,
          rates,
          effectiveCustom,
        )
      : null
  const displayRate = effectiveCustom ?? accountExchangeRate(accountType, rates)

  const handleAccept = () => {
    const parsedAmountValue = parseAmountInput(amount)
    if (parsedAmountValue == null || parsedAmountValue <= 0) return
    if (!settings.enabledCurrencies.includes(currency)) return
    if (!settings.enabledAccounts.includes(accountType)) return
    if (customRateEnabled && customRate.trim() && (parsedCustom == null || parsedCustom <= 0)) {
      return
    }
    if (!periodId) return
    onAccept(
      {
        id: payment.id,
        periodId,
        accountType,
        category,
        description: description.trim() || null,
        originalCurrency: currency,
        originalAmount: parsedAmountValue,
        customExchangeRate: customRateEnabled ? effectiveCustom : null,
      },
      payment,
    )
  }

  const medium = paymentMediumLabel({
    method: payment.method,
    paymentTypeId: payment.paymentType,
  })
  const title = `Vimos que registraste un nuevo gasto con Mercado Pago con ${medium}`

  return (
    <Modal open title="Revisar gasto de Mercado Pago" onClose={onClose}>
      <div className="max-h-[75dvh] space-y-3 overflow-y-auto pr-1">
        <p className="text-sm font-medium text-[var(--text)]">{title}</p>
        <p className="text-xs text-[var(--muted)]">
          {new Date(payment.paidAt).toLocaleString()}
        </p>

        <label className="block text-sm font-medium">
          Monto
          <input
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base"
            aria-label="Monto del gasto"
          />
          {Number.isFinite(Number(amount)) && amount.trim() !== '' && (
            <span className="mt-1 block text-xs text-[var(--muted)]">
              Detectado: {formatMoneyLabel(payment.amount, payment.currency)}
              {payment.installments > 1
                ? ` · ${payment.installments} cuotas${
                    payment.totalAmount
                      ? ` (total ${formatMoneyLabel(payment.totalAmount, payment.currency)})`
                      : ''
                  }. Se registra este monto en cada mes.`
                : ''}
            </span>
          )}
        </label>

        <label className="block text-sm font-medium">
          Moneda
          <select
            value={currency}
            onChange={(event) => setCurrency(event.target.value as Currency)}
            className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base"
          >
            {availableCurrencies.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>

        <label className="block text-sm font-medium">
          Detalle del gasto
          <input
            value={description}
            maxLength={40}
            onChange={(event) => setDescription(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base"
          />
        </label>

        <label className="block text-sm font-medium">
          Categoría
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as Category)}
            className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base"
          >
            {availableCategories.map((item) => (
              <option key={item} value={item}>{CATEGORY_LABELS[item]}</option>
            ))}
          </select>
        </label>

        <label className="block text-sm font-medium">
          Cuenta
          <select
            value={accountType}
            onChange={(event) => setAccountType(event.target.value as AccountType)}
            className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base"
          >
            {availableAccounts.map((item) => (
              <option key={item} value={item}>{ACCOUNT_LABELS[item]}</option>
            ))}
          </select>
        </label>

        {customRateEnabled && (
          <label className="block text-sm font-medium">
            Cotización personalizada (opcional)
            <AmountInput
              value={customRate}
              onChange={setCustomRate}
              aria-label="Cotización personalizada"
              placeholder={formatAmountFromNumber(displayRate)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base"
            />
            <p className="mt-2 text-sm font-normal text-[var(--muted)]">
              {effectiveCustom != null
                ? `Cotización personalizada: $ ${formatAmountFromNumber(displayRate)}`
                : formatExchangeRateLabel(displayRate, accountType)}
            </p>
            {preview != null && (
              <p className="text-sm font-normal text-[var(--muted)]">
                Se registrará:{' '}
                <span className="font-medium text-[var(--text)]">
                  {formatMoneyLabel(preview, accountingCurrency)}
                </span>
              </p>
            )}
          </label>
        )}

        {!settings.enabledCurrencies.includes(currency) && (
          <p className="text-sm text-[var(--red)]" role="alert">
            Habilitá {currency} en Configuración para registrar este gasto.
          </p>
        )}

        <div className="flex gap-2 pt-2">
          <Button
            variant="danger"
            className="flex-1"
            disabled={busy}
            onClick={() => onReject(payment)}
          >
            Rechazar
          </Button>
          <Button
            className="flex-1"
            disabled={
              busy ||
              !periodId ||
              !settings.enabledCurrencies.includes(currency) ||
              !settings.enabledAccounts.includes(accountType)
            }
            onClick={handleAccept}
          >
            {busy ? 'Guardando…' : 'Aceptar'}
          </Button>
        </div>
        <Button variant="ghost" className="w-full" disabled={busy} onClick={onClose}>
          Dejar pendiente
        </Button>
      </div>
    </Modal>
  )
}
