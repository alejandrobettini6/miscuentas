import { memo } from 'react'
import { Plus } from 'lucide-react'
import { ACCOUNT_LABELS } from '@/constants/categories'
import { AccountType, Currency } from '@/types/enums'
import type { CombinedCategoryRow } from '@/types/models'
import { formatMoneyLabel } from '@/utils/formatters'
import { CategoryRowLabel } from '@/components/expenses/CategoryRowLabel'

const HIDDEN_PLACEHOLDER = '••••••'

interface TotalsCategoryRowProps {
  row: CombinedCategoryRow
  accountingCurrency?: Currency
  amountsHidden?: boolean
  disabled?: boolean
  /** Mes cerrado: no se puede registrar. */
  readOnly?: boolean
  onRegister?: (row: CombinedCategoryRow) => void
}

function TotalsCategoryRowComponent({
  row,
  accountingCurrency = Currency.USD,
  amountsHidden = false,
  disabled,
  readOnly = false,
  onRegister,
}: TotalsCategoryRowProps) {
  const money = (amount: number) =>
    amountsHidden ? HIDDEN_PLACEHOLDER : formatMoneyLabel(amount, accountingCurrency)
  const canRegister = Boolean(onRegister) && !readOnly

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
    </div>
  )
}

export const TotalsCategoryRow = memo(TotalsCategoryRowComponent)
