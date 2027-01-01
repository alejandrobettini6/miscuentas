import { getDataMode } from '@/config/env'
import { getSupabaseClient } from '@/lib/supabaseClient'
import { AiProvider } from '@/types/enums'
import type {
  QuarterlyReportAnalysis,
  QuarterlyReportPayload,
} from '@/types/models'
import { AiCredentialsService } from './AiCredentialsService'
import { buildRulesAnalysis, normalizeAnalysis } from './QuarterReportAnalysis'
import { DEFAULT_REPORT_FILTERS, filterQuarterReport } from './QuarterReportFilter'

export function analysisPromptPayload(payload: QuarterlyReportPayload) {
  const view = filterQuarterReport(payload, DEFAULT_REPORT_FILTERS)
  return {
    moneda: payload.accountingCurrency,
    totalGastado: payload.totalSpent,
    totalIngresos: payload.totalIncome,
    saldo: Math.round((payload.totalIncome - payload.totalSpent) * 100) / 100,
    blanco: payload.totalWhite,
    negro: payload.totalCash,
    fijos: payload.totalFixed,
    variables: payload.totalVariable,
    promedioMensual: view.avgMonthlySpent,
    promedioFijos: view.avgMonthlyFixed,
    promedioVariables: view.avgMonthlyVariable,
    meses: payload.months,
    categorias: payload.categories.map((category) => ({
      nombre: category.label,
      total: category.total,
      blanco: category.totalWhite,
      negro: category.totalCash,
    })),
  }
}

export class QuarterReportAiService {
  static async analyze(
    userId: string,
    payload: QuarterlyReportPayload,
    provider: AiProvider,
  ): Promise<QuarterlyReportAnalysis> {
    const fallback = buildRulesAnalysis(payload)
    try {
      const raw = await requestAnalysis(userId, payload, provider)
      return normalizeAnalysis(raw, fallback)
    } catch {
      return fallback
    }
  }
}

async function requestAnalysis(
  userId: string,
  payload: QuarterlyReportPayload,
  provider: AiProvider,
): Promise<unknown> {
  const body = {
    provider,
    payload: analysisPromptPayload(payload),
  }

  if (getDataMode() === 'supabase') {
    const { data, error } = await getSupabaseClient().functions.invoke(
      'quarterly-report-ai',
      { body },
    )
    if (error) throw error
    return data
  }

  const credentials = AiCredentialsService.readLocalKey(userId)
  if (!credentials?.apiKey) throw new Error('Sin API key')

  const response = await fetch('/miscuentas/api/quarterly-report-ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...body,
      apiKey: credentials.apiKey,
      provider: credentials.provider ?? provider,
    }),
  })
  if (!response.ok) throw new Error('IA no disponible')
  return response.json()
}
