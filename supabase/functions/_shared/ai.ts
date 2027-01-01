import {
  authorize,
  handleError,
  HttpError,
  jsonResponse,
  optionsResponse,
  requiredEnv,
} from './mercadopago.ts'

export { authorize, handleError, HttpError, jsonResponse, optionsResponse }

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

function bytesToBase64(value: Uint8Array): string {
  let binary = ''
  for (const byte of value) binary += String.fromCharCode(byte)
  return btoa(binary)
}

async function encryptionKey(): Promise<CryptoKey> {
  const raw =
    Deno.env.get('AI_TOKEN_ENCRYPTION_KEY') ?? requiredEnv('MP_TOKEN_ENCRYPTION_KEY')
  const bytes = base64ToBytes(raw)
  if (bytes.length !== 32) throw new HttpError(503, 'Llave de cifrado inválida')
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function encryptSecret(value: string): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await encryptionKey(),
    new TextEncoder().encode(value),
  )
  return { ciphertext: bytesToBase64(new Uint8Array(encrypted)), iv: bytesToBase64(iv) }
}

export async function decryptSecret(ciphertext: string, iv: string): Promise<string> {
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(iv) },
    await encryptionKey(),
    base64ToBytes(ciphertext),
  )
  return new TextDecoder().decode(decrypted)
}

export async function readJsonLimited(
  request: Request,
  maxBytes = 65_536,
): Promise<Record<string, unknown>> {
  const raw = await request.text()
  if (raw.length > maxBytes) throw new HttpError(413, 'Solicitud demasiado grande')
  try {
    const value = JSON.parse(raw) as unknown
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>
    }
  } catch {
    throw new HttpError(400, 'Solicitud inválida')
  }
  throw new HttpError(400, 'Solicitud inválida')
}

const SYSTEM_PROMPT = `Sos un asistente de gastos personales. Respondé SOLO JSON con esta forma:
{"patrones":["..."],"acciones":["..."],"ahorroPosible":"..."}
Tono directo, en español rioplatense. 2 a 4 patrones y 2 a 3 acciones concretas para gastar menos.
No inventes montos que no estén en los datos.`

export async function analyzeWithProvider(
  provider: 'gemini' | 'openai',
  apiKey: string,
  payload: unknown,
): Promise<Record<string, unknown>> {
  const prompt = `Analizá este resumen trimestral y respondé: ¿en qué se gastó más?, ¿qué patrones hay?, ¿qué hacer para reducir gastos? Mirá el gasto promedio mensual y compará el promedio de fijos con el de variables: si los variables suben mucho, puede haber un gasto extra (viaje, vacaciones, arreglo de la casa o cirugía).\n${JSON.stringify(payload)}`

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
    if (!response.ok) throw new HttpError(502, 'OpenAI no pudo analizar el reporte')
    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>
    }
    return parseAnalysis(data.choices?.[0]?.message?.content, provider)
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
  if (!response.ok) throw new HttpError(502, 'Gemini no pudo analizar el reporte')
  const data = await response.json() as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  return parseAnalysis(data.candidates?.[0]?.content?.parts?.[0]?.text, provider)
}

function parseAnalysis(
  raw: string | undefined,
  provider: 'gemini' | 'openai',
): Record<string, unknown> {
  if (!raw) throw new HttpError(502, 'La IA devolvió una respuesta vacía')
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ...(parsed as Record<string, unknown>), provider }
    }
  } catch {
    throw new HttpError(502, 'La IA devolvió un JSON inválido')
  }
  throw new HttpError(502, 'La IA devolvió un JSON inválido')
}
