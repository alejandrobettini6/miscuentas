import { formatMoneyLabel } from '@/utils/formatters'
import { AiProvider } from '@/types/enums'
import type {
  QuarterlyReportAnalysis,
  QuarterlyReportPayload,
} from '@/types/models'
import { filterQuarterReport, DEFAULT_REPORT_FILTERS } from './QuarterReportFilter'

const CUTS: Array<{ match: RegExp; ratio: number; text: string }> = [
  {
    match: /salida|delivery/i,
    ratio: 0.25,
    text: 'Poné un tope semanal a salidas y delivery (−25%).',
  },
  {
    match: /compra|ropa|regalo/i,
    ratio: 0.3,
    text: 'Definí antes un presupuesto para compras (−30%).',
  },
  {
    match: /super|comida/i,
    ratio: 0.1,
    text: 'Hacé una compra semanal con lista (−10% en comida).',
  },
  {
    match: /servicio|suscrip/i,
    ratio: 0.3,
    text: 'Revisá servicios y suscripciones que no uses (−30%).',
  },
]

export function buildRulesAnalysis(
  payload: QuarterlyReportPayload,
): QuarterlyReportAnalysis {
  const view = filterQuarterReport(payload, DEFAULT_REPORT_FILTERS)
  const total = view.totalSpent
  const pct = (value: number) =>
    total > 0 ? Math.round((value * 100) / total) : 0
  const money = (value: number) =>
    formatMoneyLabel(value, payload.accountingCurrency)

  const top = view.categories.slice(0, 3).map((category, index) => ({
    puesto: index + 1,
    nombre: category.label,
    total: category.total,
    pct: pct(category.total),
  }))

  const patrones: string[] = []
  const delivery = view.expenses.filter((item) =>
    /delivery/i.test(item.categoryLabel),
  )
  if (delivery.length > 0) {
    const deliveryTotal = delivery.reduce(
      (acc, item) => acc + item.accountingAmount,
      0,
    )
    patrones.push(
      `Pediste delivery ${delivery.length} ${delivery.length === 1 ? 'vez' : 'veces'}: ${money(deliveryTotal)} en total.`,
    )
  }

  const monthsWithSpend = view.months.filter((month) => month.totalSpent > 0)
  if (monthsWithSpend.length >= 2) {
    const first = monthsWithSpend[0]!
    const last = monthsWithSpend[monthsWithSpend.length - 1]!
    if (first.totalSpent > 0) {
      const change = Math.round((last.totalSpent / first.totalSpent - 1) * 100)
      patrones.push(
        `En ${last.label} gastaste ${Math.abs(change)}% ${change >= 0 ? 'más' : 'menos'} que en ${first.label}.`,
      )
    }
  }

  if (total > 0) {
    patrones.push(
      `En promedio gastaste ${money(view.avgMonthlySpent)} por mes: ${money(view.avgMonthlyFixed)} fijos y ${money(view.avgMonthlyVariable)} variables.`,
    )
    patrones.push(
      `${pct(view.totalFixed)}% son gastos fijos y ${pct(view.totalVariable)}% variables.`,
    )
    patrones.push(
      `${pct(view.totalCash)}% de lo que gastaste fue en negro.`,
    )
  }

  const ideas = view.categories
    .map((category) => {
      const rule = CUTS.find((item) => item.match.test(category.label))
      if (!rule || category.total <= 0) return null
      return {
        label: category.label,
        saving: category.total * rule.ratio,
        text: rule.text,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.saving - a.saving)
    .slice(0, 2)

  const possible = ideas.reduce((acc, item) => acc + item.saving, 0)
  const acciones =
    ideas.length > 0
      ? ideas.map((item) => item.text)
      : ['Con estos datos no hay gastos fáciles de recortar.']

  return {
    top,
    patrones: patrones.slice(0, 4),
    acciones,
    ahorroPosible: possible
      ? `Podrías ahorrar ${money(possible)} en un período igual.`
      : '',
    provider: 'rules',
  }
}

export function normalizeAnalysis(
  raw: unknown,
  fallback: QuarterlyReportAnalysis,
): QuarterlyReportAnalysis {
  if (!raw || typeof raw !== 'object') return fallback
  const value = raw as Record<string, unknown>
  const patrones = stringList(value.patrones)
  const acciones = stringList(value.acciones)
  if (patrones.length === 0 && acciones.length === 0) return fallback
  return {
    top: fallback.top,
    patrones: patrones.length > 0 ? patrones.slice(0, 5) : fallback.patrones,
    acciones: acciones.length > 0 ? acciones.slice(0, 4) : fallback.acciones,
    ahorroPosible:
      typeof value.ahorroPosible === 'string' && value.ahorroPosible.trim()
        ? value.ahorroPosible.trim()
        : fallback.ahorroPosible,
    provider:
      value.provider === AiProvider.GEMINI || value.provider === AiProvider.OPENAI
        ? value.provider
        : fallback.provider,
  }
}

function stringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
}
