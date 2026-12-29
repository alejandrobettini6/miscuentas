import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import type { MercadoPagoPendingRecord } from '@/services/mercadopago/inbox'
import { Currency } from '@/types/enums'
import { formatMoneyLabel } from '@/utils/formatters'

interface MercadoPagoPendingPanelProps {
  open: boolean
  items: MercadoPagoPendingRecord[]
  busy: boolean
  onClose: () => void
  onAdd: (item: MercadoPagoPendingRecord) => void
  onReject: (item: MercadoPagoPendingRecord) => void
}

export function MercadoPagoPendingPanel({
  open,
  items,
  busy,
  onClose,
  onAdd,
  onReject,
}: MercadoPagoPendingPanelProps) {
  return (
    <Modal open={open} title="Registros pendientes" onClose={onClose}>
      {items.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">
          No hay gastos de Mercado Pago pendientes.
        </p>
      ) : (
        <ul className="max-h-[70dvh] space-y-3 overflow-y-auto">
          {items.map((item) => (
            <li
              key={item.noticeId}
              className="rounded-2xl bg-[var(--surface-2)] p-3"
            >
              <p className="text-sm font-medium text-[var(--text)]">
                {item.kind === 'transfer' ? 'Transferencia' : 'Pago'} ·{' '}
                {formatMoneyLabel(item.amount, item.currency ?? Currency.ARS)}
                {item.paymentTypeId === 'credit_card' ? ' · Tarjeta de crédito' : ''}
                {(item.installments ?? 1) > 1 ? ` · ${item.installments} cuotas` : ''}
              </p>
              {item.detail ? (
                <p className="mt-1 text-sm text-[var(--muted)]">{item.detail}</p>
              ) : null}
              <p className="mt-1 text-xs text-[var(--muted)]">
                {new Date(item.postedAt).toLocaleString()}
              </p>
              <div className="mt-3 flex gap-2">
                <Button
                  variant="danger"
                  className="flex-1"
                  disabled={busy}
                  onClick={() => onReject(item)}
                >
                  Rechazar
                </Button>
                <Button
                  className="flex-1"
                  disabled={busy}
                  onClick={() => onAdd(item)}
                >
                  Agregar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
