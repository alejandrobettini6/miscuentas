import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthContext } from '@/contexts/AuthContext'
import { QuarterReportService } from '@/services/QuarterReportService'

export function quarterlyReportsKey(userId: string) {
  return ['quarterlyReports', userId] as const
}

export function useQuarterlyReports() {
  const { user } = useAuthContext()
  const queryClient = useQueryClient()
  const userId = user?.id ?? ''

  const query = useQuery({
    queryKey: quarterlyReportsKey(userId),
    queryFn: () => QuarterReportService.list(userId),
    enabled: Boolean(userId),
  })

  const markSeenMutation = useMutation({
    mutationFn: async (reportId: string) => {
      if (!user) throw new Error('No autenticado')
      await QuarterReportService.markSeen(user.id, reportId)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: quarterlyReportsKey(userId) })
    },
  })

  return {
    reports: query.data ?? [],
    isLoading: query.isLoading,
    refresh: async () => {
      await queryClient.invalidateQueries({ queryKey: quarterlyReportsKey(userId) })
    },
    markSeen: (reportId: string) => markSeenMutation.mutateAsync(reportId),
  }
}
