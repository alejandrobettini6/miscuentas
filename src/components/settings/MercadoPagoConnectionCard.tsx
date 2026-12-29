import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { MercadoPagoService } from '@/services/MercadoPagoService'
import { useMercadoPago } from '@/hooks/useMercadoPago'

export function MercadoPagoConnectionCard() {
  const [busy, setBusy] = useState(false)
  const [accessToken, setAccessToken] = useState('')
  const [replaceMode, setReplaceMode] = useState(false)
  const { connection, isConnectionLoading, syncNow } = useMercadoPago()
  const queryClient = useQueryClient()

  useEffect(() => {
    const url = new URL(window.location.href)
    const result = url.searchParams.get('mercadopago_oauth')
    if (!result) return
    url.searchParams.delete('mercadopago_oauth')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    void queryClient.invalidateQueries({ queryKey: ['mercadopago'] })
    if (result === 'connected') toast.success('Cuenta de Mercado Pago autorizada')
    else toast.error('Mercado Pago no pudo completar la autorización. Revisá la configuración e intentá otra vez.')
  }, [queryClient])

  const handleConnectTestSeller = async () => {
    setBusy(true)
    try {
      await MercadoPagoService.connectTestSellerToken(accessToken)
      setAccessToken('')
      setReplaceMode(false)
      await queryClient.invalidateQueries({ queryKey: ['mercadopago'] })
      toast.success('Token de prueba vinculado')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo validar el token de prueba')
      setAccessToken('')
    } finally {
      setBusy(false)
    }
  }

  const handleSync = async () => {
    setBusy(true)
    try {
      const result = await syncNow()
      if (!result) {
        toast('Ya hay una sincronización en curso')
      } else if (result.imported > 0) {
        toast.success(`Encontré ${result.imported} pago(s) de tu compradora y quedaron pendientes de revisar`)
      } else {
        toast(`Revisé ${result.inspected}; aprobados ${result.approved}; compradora ${result.payerMatches}; QR/tarjeta ${result.supportedMethod}`)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo sincronizar')
    } finally {
      setBusy(false)
    }
  }

  const handleDisconnect = async () => {
    setBusy(true)
    try {
      await MercadoPagoService.disconnect()
      await queryClient.invalidateQueries({ queryKey: ['mercadopago'] })
      toast.success('Mercado Pago desconectado')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo desconectar')
    } finally {
      setBusy(false)
    }
  }

  if (!MercadoPagoService.isAvailable()) {
    return (
      <section>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Mercado Pago</h3>
        <p className="rounded-2xl bg-[var(--surface-2)] p-3 text-sm text-[var(--muted)]">
          La vinculación requiere modo Supabase y las funciones seguras de Mercado Pago desplegadas.
        </p>
      </section>
    )
  }

  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">Mercado Pago</h3>
      <div className="space-y-3 rounded-2xl bg-[var(--surface-2)] p-3">
        {isConnectionLoading ? (
          <p className="text-sm text-[var(--muted)]">Consultando vinculación…</p>
        ) : connection && !replaceMode ? (
          <>
            <div>
              <p className="text-sm font-medium">Cuenta receptora de prueba conectada</p>
              <p className="text-sm text-[var(--muted)]">
                {connection.nickname || 'Mercado Pago'} · ID {connection.accountId}
              </p>
            </div>
            <p className="text-xs text-[var(--muted)]">
              Este modo detecta pagos aprobados de tu cuenta compradora de prueba en los QR de esta cuenta receptora.
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => void handleSync()}>
                Sincronizar ahora
              </Button>
              <Button variant="danger" className="flex-1" disabled={busy} onClick={() => void handleDisconnect()}>
                Desconectar
              </Button>
            </div>
            <Button variant="ghost" className="w-full" disabled={busy} onClick={() => setReplaceMode(true)}>
              Actualizar token de prueba
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-[var(--muted)]">
              Para probar sin OAuth, conectá el Access Token de prueba de la cuenta que generó el QR. Iniciá el pago con tu usuario comprador; solo se importan los pagos de ese comprador.
            </p>
            <label className="block text-sm font-medium">
              Access Token de prueba de la cuenta que recibe el QR
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={accessToken}
                onChange={(event) => setAccessToken(event.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base"
              />
            </label>
            <Button className="w-full" disabled={busy || accessToken.trim().length < 20} onClick={() => void handleConnectTestSeller()}>
              {busy ? 'Validando…' : connection ? 'Validar y actualizar' : 'Validar token de prueba'}
            </Button>
            {connection && !busy && (
              <Button variant="ghost" className="w-full" onClick={() => {
                setReplaceMode(false)
                setAccessToken('')
              }}>
                Cancelar
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
