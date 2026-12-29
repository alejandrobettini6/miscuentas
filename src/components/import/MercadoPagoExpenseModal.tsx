import { useEffect, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { CATEGORY_LABELS, ACCOUNT_LABELS } from '@/constants/categories'
import type { Settings } from '@/types/models'
import { AccountType, Category, Currency } from '@/types/enums'
import type { CreateExpenseInput } from '@/types/models'
import type { MercadoPagoPendingPayment } from '@/services/MercadoPagoService'
import { formatMoneyLabel } from '@/utils/formatters'
import { formatAmountFromNumber, parseAmountInput } from '@/validators/amount'
import { resolveAccountingCurrency } from '@/services/AccountingCurrency'

interface MercadoPagoExpenseModalProps {
  payment: MercadoPagoPendingPayment | null
  settings: Settings
  periodId: string | null
  busy?: boolean
  onClose: () => void
  onAccept: (input: CreateExpenseInput, payment: MercadoPagoPendingPayment) => void
  onReject: (payment: MercadoPagoPendingPayment) => void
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
    setDescription(payment.description.slice(0, 40))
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
  const customRateEnabled =
    currency !== resolveAccountingCurrency(settings) &&
    settings.enabledCurrencies.length > 1

  const handleAccept = () => {
    const parsedAmount = parseAmountInput(amount)
    if (parsedAmount == null || parsedAmount <= 0) return
    if (!settings.enabledCurrencies.includes(currency)) return
    if (!settings.enabledAccounts.includes(accountType)) return
    const parsedRate = customRate.trim() ? parseAmountInput(customRate) : null
    if (customRateEnabled && customRate.trim() && (!parsedRate || parsedRate <= 0)) {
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
        originalAmount: parsedAmount,
        customExchangeRate: customRateEnabled ? parsedRate : null,
      },
      payment,
    )
  }

  const title = `Vimos que registraste un nuevo gasto con Mercado Pago con ${payment.method === 'QR' ? 'QR' : 'tarjeta'}`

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
            <input
              inputMode="decimal"
              value={customRate}
              onChange={(event) => setCustomRate(event.target.value)}
              placeholder="Vacío = cotización habitual"
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base"
            />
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
