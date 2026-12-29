import { useCallback, useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { useAuthContext } from '@/contexts/AuthContext'
import { MercadoPagoService } from '@/services/MercadoPagoService'

export const mercadoPagoQueryKeys = {
  connection: (userId: string) => ['mercadopago', 'connection', userId] as const,
  pending: (userId: string) => ['mercadopago', 'pending', userId] as const,
}

export function useMercadoPago(autoSync = false) {
  const { user } = useAuthContext()
  const queryClient = useQueryClient()
  const userId = user?.id ?? ''
  const connectionQuery = useQuery({
    queryKey: mercadoPagoQueryKeys.connection(userId),
    queryFn: () => MercadoPagoService.getConnection(userId),
    enabled: Boolean(userId) && MercadoPagoService.isAvailable(),
  })
  const pendingQuery = useQuery({
    queryKey: mercadoPagoQueryKeys.pending(userId),
    queryFn: () => MercadoPagoService.listPending(userId),
    enabled: Boolean(userId) && MercadoPagoService.isAvailable(),
  })
  const syncInFlight = useRef(false)

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: mercadoPagoQueryKeys.connection(userId) }),
      queryClient.invalidateQueries({ queryKey: mercadoPagoQueryKeys.pending(userId) }),
    ])
  }, [queryClient, userId])

  const syncNow = useCallback(async () => {
    if (syncInFlight.current) return
    syncInFlight.current = true
    try {
      const result = await MercadoPagoService.sync()
      await refresh()
      return result
    } finally {
      syncInFlight.current = false
    }
  }, [refresh])

  useEffect(() => {
    if (!autoSync || !connectionQuery.data) return
    const sync = () => {
      void syncNow()
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : 'No se pudo sincronizar Mercado Pago')
      })
    }
    sync()
    const interval = window.setInterval(sync, 60_000)
    return () => window.clearInterval(interval)
  }, [autoSync, connectionQuery.data, syncNow, userId])

  return {
    connection: connectionQuery.data ?? null,
    isConnectionLoading: connectionQuery.isLoading,
    pendingPayments: pendingQuery.data ?? [],
    isPendingLoading: pendingQuery.isLoading,
    refresh,
    syncNow,
  }
}
