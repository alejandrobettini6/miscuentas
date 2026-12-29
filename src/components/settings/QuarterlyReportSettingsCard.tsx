import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useAuthContext } from '@/contexts/AuthContext'
import { useSettingsContext } from '@/contexts/SettingsContext'
import { AiCredentialsService } from '@/services/AiCredentialsService'
import { AiProvider } from '@/types/enums'
import { getErrorMessage } from '@/utils/errors'
import { Button } from '@/components/ui/Button'

const MONTH_LABELS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

const QUARTER_LABELS = ['T1 (ene–mar)', 'T2 (abr–jun)', 'T3 (jul–sep)', 'T4 (oct–dic)']

export function QuarterlyReportSettingsCard() {
  const { user } = useAuthContext()
  const { settings, updateSettings } = useSettingsContext()
  const [busy, setBusy] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [configured, setConfigured] = useState(false)

  useEffect(() => {
    if (!user) return
    void AiCredentialsService.status(user.id)
      .then((status) => setConfigured(status.configured))
      .catch(() => setConfigured(false))
  }, [user])

  if (!settings || !user) return null

  const saveDay = async (day: number) => {
    setBusy(true)
    try {
      await updateSettings({ quarterlyReportDay: day })
      toast.success('Fecha de reportes actualizada')
    } catch (error) {
      toast.error(getErrorMessage(error, 'No se pudo guardar'))
    } finally {
      setBusy(false)
    }
  }

  const saveMonth = async (index: number, month: number) => {
    const next = [...settings.quarterlyReportMonths] as [
      number,
      number,
      number,
      number,
    ]
    next[index] = month
    setBusy(true)
    try {
      await updateSettings({ quarterlyReportMonths: next })
      toast.success('Mes de generación actualizado')
    } catch (error) {
      toast.error(getErrorMessage(error, 'No se pudo guardar'))
    } finally {
      setBusy(false)
    }
  }

  const saveProvider = async (aiProvider: AiProvider) => {
    setBusy(true)
    try {
      await updateSettings({ aiProvider })
      toast.success('Proveedor de IA actualizado')
    } catch (error) {
      toast.error(getErrorMessage(error, 'No se pudo guardar'))
    } finally {
      setBusy(false)
    }
  }

  const saveKey = async () => {
    setBusy(true)
    try {
      await AiCredentialsService.save(user.id, settings.aiProvider, apiKey)
      setApiKey('')
      setConfigured(true)
      toast.success('API key guardada')
    } catch (error) {
      toast.error(getErrorMessage(error, 'No se pudo guardar la API key'))
    } finally {
      setBusy(false)
    }
  }

  const clearKey = async () => {
    setBusy(true)
    try {
      await AiCredentialsService.clear(user.id)
      setConfigured(false)
      toast.success('API key eliminada')
    } catch (error) {
      toast.error(getErrorMessage(error, 'No se pudo borrar la API key'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
        Reportes trimestrales
      </h3>
      <div className="space-y-3 rounded-2xl bg-[var(--surface-2)] p-3">
        <label className="block text-sm">
          Día de generación
          <input
            type="number"
            min={1}
            max={28}
            disabled={busy}
            defaultValue={settings.quarterlyReportDay}
            className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
            onBlur={(event) => {
              const day = Number(event.currentTarget.value)
              if (day !== settings.quarterlyReportDay) void saveDay(day)
            }}
          />
        </label>
        {QUARTER_LABELS.map((label, index) => (
          <label key={label} className="block text-sm">
            Mes de generación {label}
            <select
              disabled={busy}
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
              value={settings.quarterlyReportMonths[index]}
              onChange={(event) => void saveMonth(index, Number(event.target.value))}
            >
              {MONTH_LABELS.map((monthLabel, monthIndex) => (
                <option key={monthLabel} value={monthIndex + 1}>
                  {monthLabel}
                </option>
              ))}
            </select>
          </label>
        ))}
        <div>
          <p className="mb-1 text-sm">Análisis con IA</p>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="radio"
              name="ai-provider"
              disabled={busy}
              checked={settings.aiProvider === AiProvider.GEMINI}
              onChange={() => void saveProvider(AiProvider.GEMINI)}
            />
            Gemini (gratis)
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="radio"
              name="ai-provider"
              disabled={busy}
              checked={settings.aiProvider === AiProvider.OPENAI}
              onChange={() => void saveProvider(AiProvider.OPENAI)}
            />
            OpenAI
          </label>
        </div>
        <label className="block text-sm">
          API key {configured ? '(ya hay una guardada)' : ''}
          <input
            type="password"
            autoComplete="off"
            disabled={busy}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
            placeholder={configured ? 'Pegá una nueva para reemplazarla' : 'Pegá tu API key'}
          />
        </label>
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={busy || apiKey.trim().length < 16}
            onClick={() => void saveKey()}
          >
            Guardar key
          </Button>
          {configured && (
            <Button
              variant="secondary"
              className="flex-1"
              disabled={busy}
              onClick={() => void clearKey()}
            >
              Quitar
            </Button>
          )}
        </div>
        <p className="text-xs text-[var(--muted)]">
          Si no hay key o la IA falla, el reporte usa un análisis por reglas.
        </p>
      </div>
    </section>
  )
}
