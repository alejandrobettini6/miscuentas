import type { Plugin } from 'vite'

/**
 * Proxy de desarrollo para analizar reportes en modo local.
 * La API key viaja solo al servidor de Vite, nunca queda en el bundle.
 */
export function quarterlyReportAiPlugin(): Plugin {
  return {
    name: 'quarterly-report-ai',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url ?? '').split('?')[0]
        if (path !== '/miscuentas/api/quarterly-report-ai') {
          next()
          return
        }
        if (req.method !== 'POST') {
          json(res, 405, { error: 'Método no permitido' })
          return
        }

        try {
          const body = await readBody(req)
          const provider = body.provider === 'openai' ? 'openai' : 'gemini'
          const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
          if (apiKey.length < 16) {
            json(res, 400, { error: 'Falta la API key' })
            return
          }
          const analysis = await callProvider(provider, apiKey, body.payload)
          json(res, 200, analysis)
        } catch {
          json(res, 502, { error: 'No se pudo analizar el reporte' })
        }
      })
    },
  }
}

async function callProvider(
  provider: 'gemini' | 'openai',
  apiKey: string,
  payload: unknown,
) {
  const prompt = buildPrompt(payload)
  if (provider === 'openai') {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
      }),
    })
    if (!response.ok) throw new Error('openai')
    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    return parseAnalysis(data.choices?.[0]?.message?.content, 'openai')
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${SYSTEM_PROMPT}\n\n${prompt}` }] }],
        generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
      }),
    },
  )
  if (!response.ok) throw new Error('gemini')
  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  return parseAnalysis(data.candidates?.[0]?.content?.parts?.[0]?.text, 'gemini')
}

const SYSTEM_PROMPT = `Sos un asistente de gastos personales. Respondé SOLO JSON con esta forma:
{"patrones":["..."],"acciones":["..."],"ahorroPosible":"..."}
Tono directo, en español rioplatense. 2 a 4 patrones y 2 a 3 acciones concretas para gastar menos.
No inventes montos que no estén en los datos.`

function buildPrompt(payload: unknown): string {
  return `Analizá este resumen trimestral y respondé: ¿en qué se gastó más?, ¿qué patrones hay?, ¿qué hacer para reducir gastos? Mirá el gasto promedio mensual y compará el promedio de fijos con el de variables: si los variables suben mucho, puede haber un gasto extra (viaje, vacaciones, arreglo de la casa o cirugía).\n${JSON.stringify(payload)}`
}

function parseAnalysis(raw: string | undefined, provider: 'gemini' | 'openai') {
  if (!raw) throw new Error('empty')
  const parsed = JSON.parse(raw) as Record<string, unknown>
  return { ...parsed, provider }
}

function json(
  res: {
    statusCode: number
    setHeader: (name: string, value: string) => void
    end: (body: string) => void
  },
  status: number,
  body: unknown,
) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(body))
}

function readBody(req: { on: (event: string, cb: (chunk?: unknown) => void) => void }): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = []
    req.on('data', (chunk) => {
      if (chunk) chunks.push(chunk as Uint8Array)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        const value = JSON.parse(raw) as unknown
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          resolve(value as Record<string, unknown>)
          return
        }
        reject(new Error('invalid'))
      } catch (error) {
        reject(error)
      }
    })
    req.on('error', reject)
  })
}
