import { memo } from 'react'
import { Eye, Pencil, Plus, Trash2 } from 'lucide-react'
import { ACCOUNT_LABELS } from '@/constants/categories'
import { AccountType, Currency } from '@/types/enums'
import type { CombinedCategoryRow } from '@/types/models'
import { accountingAmount, type ExchangeRates } from '@/services/AccountingCurrency'
import { formatLastMovementDelta, formatMoneyLabel } from '@/utils/formatters'
import { CategoryRowLabel } from '@/components/expenses/CategoryRowLabel'

const HIDDEN_PLACEHOLDER = '••••••'

interface TotalsCategoryRowProps {
  row: CombinedCategoryRow
  accountingCurrency?: Currency
  rates?: ExchangeRates
  amountsHidden?: boolean
  disabled?: boolean
  /** Mes cerrado: solo Ver detalles (si hay movimientos). */
  readOnly?: boolean
  /** Categoría personalizada sin movimientos: el trash la elimina. */
  canRemoveCategory?: boolean
  /** El último movimiento proviene de un viaje fusionado y no se puede editar/borrar. */
  lastExpenseLocked?: boolean
  onRegister?: (row: CombinedCategoryRow) => void
  onViewDetails?: (row: CombinedCategoryRow) => void
  onEdit?: (row: CombinedCategoryRow) => void
  onDelete?: (row: CombinedCategoryRow) => void
  onRemoveCategory?: (row: CombinedCategoryRow) => void
}

function TotalsCategoryRowComponent({
  row,
  accountingCurrency = Currency.USD,
  rates = { usdWhite: 1, usdCash: 1 },
  amountsHidden = false,
  disabled,
  readOnly = false,
  canRemoveCategory = false,
  lastExpenseLocked = false,
  onRegister,
  onViewDetails,
  onEdit,
  onDelete,
  onRemoveCategory,
}: TotalsCategoryRowProps) {
  const money = (amount: number) =>
    amountsHidden ? HIDDEN_PLACEHOLDER : formatMoneyLabel(amount, accountingCurrency)
  const canRegister = Boolean(onRegister) && !readOnly
  const hasLast = Boolean(row.lastExpense)
  const hasMovements = row.totalCombined !== 0 || hasLast
  const trashRemovesCategory = canRemoveCategory && !hasLast
  const itemLocked = lastExpenseLocked && hasLast
  const lastAmount = row.lastExpense
    ? accountingAmount(row.lastExpense, accountingCurrency, rates)
    : 0
  const lastAccountLabel = row.lastExpense
    ? ACCOUNT_LABELS[row.lastExpense.accountType]
    : null

  return (
    <div
      className="flex items-center gap-1 border-b border-[var(--border)] py-3"
      role="listitem"
      aria-label={`${row.label}, total ${money(row.totalCombined)}`}
    >
      <button
        type="button"
        className="min-h-10 flex-1 rounded-xl px-1 text-left active:bg-[var(--press)] disabled:opacity-50"
        onClick={() => onRegister?.(row)}
        disabled={disabled || !canRegister}
        aria-label={`Registrar en ${row.label}`}
      >
        <div className="flex items-baseline justify-between gap-3">
          <CategoryRowLabel row={row} />
          <span className="text-lg font-semibold tabular-nums">
            {money(row.totalCombined)}
          </span>
        </div>
        <p className="mt-1 text-sm text-[var(--muted)] tabular-nums">
          {ACCOUNT_LABELS[AccountType.WHITE]} {money(row.totalWhite)}
          {' · '}
          {ACCOUNT_LABELS[AccountType.CASH]} {money(row.totalCash)}
        </p>
        {row.lastExpense && lastAccountLabel && (
          <p className="mt-1 text-sm text-[var(--muted)]">
            {amountsHidden
              ? lastAccountLabel
              : `${formatLastMovementDelta(lastAmount, accountingCurrency)} · ${lastAccountLabel}`}
          </p>
        )}
      </button>

      {canRegister && (
        <button
          type="button"
          className="flex min-h-9 min-w-9 items-center justify-center rounded-xl text-[var(--blue)] disabled:opacity-30"
          aria-label={`Agregar gasto en ${row.label}`}
          disabled={disabled}
          onClick={() => onRegister?.(row)}
        >
          <Plus size={18} />
        </button>
      )}

      <button
        type="button"
        className="flex min-h-9 min-w-9 items-center justify-center rounded-xl text-[var(--blue)] disabled:opacity-30"
        aria-label={`Ver detalles de ${row.label}`}
        disabled={disabled || !hasMovements}
        onClick={() => onViewDetails?.(row)}
      >
        <Eye size={18} />
      </button>

      <button
        type="button"
        className="flex min-h-9 min-w-9 items-center justify-center rounded-xl text-[var(--blue)] disabled:opacity-30"
        aria-label={
          lastAccountLabel
            ? `Editar último movimiento de ${row.label} en ${lastAccountLabel}`
            : `Editar último movimiento de ${row.label}`
        }
        disabled={disabled || readOnly || !hasLast || itemLocked}
        onClick={() => onEdit?.(row)}
      >
        <Pencil size={18} />
      </button>

      <button
        type="button"
        className="flex min-h-9 min-w-9 items-center justify-center rounded-xl text-[var(--red)] disabled:opacity-30"
        aria-label={
          trashRemovesCategory
            ? `Eliminar categoría ${row.label}`
            : lastAccountLabel
              ? `Eliminar último movimiento de ${row.label} en ${lastAccountLabel}`
              : `Eliminar último movimiento de ${row.label}`
        }
        disabled={
          disabled || readOnly || (!hasLast && !trashRemovesCategory) || itemLocked
        }
        onClick={() => {
          if (trashRemovesCategory) {
            onRemoveCategory?.(row)
            return
          }
          onDelete?.(row)
        }}
      >
        <Trash2 size={18} />
      </button>
    </div>
  )
}

export const TotalsCategoryRow = memo(TotalsCategoryRowComponent)
