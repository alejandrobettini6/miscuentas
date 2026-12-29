import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthContext } from '@/contexts/AuthContext'
import { useSettingsContext } from '@/contexts/SettingsContext'
import { getPeriodRepository } from '@/repositories'
import { PeriodService } from '@/services/PeriodService'
import { MonthMode, PeriodStatus } from '@/types/enums'
import type { Period } from '@/types/models'
import { queryKeys } from './queryKeys'

export function usePeriods() {
  const { user } = useAuthContext()
  const { settings } = useSettingsContext()
  const queryClient = useQueryClient()
  const repo = getPeriodRepository()
  const userId = user?.id ?? ''

  const periodsQuery = useQuery({
    queryKey: queryKeys.periods(userId, settings?.monthMode, settings?.monthlyLimit),
    queryFn: async () => {
      if (!user || !settings) return []
      if (settings.monthMode === MonthMode.AUTOMATIC) {
        await repo.rolloverIfNeeded(user.id, settings.monthlyLimit)
      } else {
        await repo.ensureActive(user.id, settings.monthlyLimit)
      }
      return repo.list(user.id)
    },
    enabled: Boolean(userId && settings),
  })

  const closeMutation = useMutation({
    mutationFn: async () => {
      if (!user || !settings) throw new Error('No autenticado')
      return repo.closeAndOpenNext(user.id, settings.monthlyLimit)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['periods', userId] })
      await queryClient.invalidateQueries({ queryKey: queryKeys.expenses(userId) })
    },
  })

  const advanceMutation = useMutation({
    mutationFn: async () => {
      if (!user || !settings) throw new Error('No autenticado')
      return repo.createNextPeriod(user.id, settings.monthlyLimit)
    },
    onSuccess: async () => {
      // No toca gastos: solo agrega/reactiva un período futuro sin cerrar el actual.
      await queryClient.invalidateQueries({ queryKey: ['periods', userId] })
    },
  })

  const periods = periodsQuery.data ?? []
  const activePeriod =
    periods.find((p) => p.status === PeriodStatus.ACTIVE) ?? null

  const ensurePeriodForYearMonth = async (yearMonth: string): Promise<Period | null> => {
    if (!user || !settings) return null
    let list = await repo.list(user.id)
    const existing = list.find((period) => period.yearMonth === yearMonth)
    if (existing) return existing
    let guard = 0
    while (guard++ < 36) {
      const last = PeriodService.sortPeriods(list).at(-1)
      if (last && last.yearMonth >= yearMonth) break
      await repo.createNextPeriod(user.id, settings.monthlyLimit)
      list = await repo.list(user.id)
      const created = list.find((period) => period.yearMonth === yearMonth)
      if (created) {
        await queryClient.invalidateQueries({ queryKey: ['periods', userId] })
        return created
      }
    }
    return list.find((period) => period.yearMonth === yearMonth) ?? null
  }

  return {
    periods,
    activePeriod,
    isLoading: periodsQuery.isLoading,
    closePeriod: closeMutation.mutateAsync,
    isClosing: closeMutation.isPending,
    advanceNextPeriod: advanceMutation.mutateAsync,
    isAdvancing: advanceMutation.isPending,
    ensurePeriodForYearMonth,
    refresh: () =>
      queryClient.invalidateQueries({ queryKey: ['periods', userId] }),
  }
}
