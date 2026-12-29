import {
  analyzeWithProvider,
  authorize,
  decryptSecret,
  handleError,
  HttpError,
  jsonResponse,
  optionsResponse,
  readJsonLimited,
} from '../_shared/ai.ts'

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return optionsResponse(request)
  if (request.method !== 'POST') {
    return jsonResponse(request, { error: 'Método no permitido' }, 405)
  }

  try {
    const { user, admin } = await authorize(request)
    const body = await readJsonLimited(request)
    const { data, error } = await admin
      .from('ai_credentials')
      .select('provider,key_ciphertext,key_iv')
      .eq('user_id', user.id)
      .maybeSingle()
    if (error) throw new Error('No se pudo leer la API key')
    if (!data) throw new HttpError(409, 'Configurá una API key de IA')

    const provider = data.provider === 'openai' ? 'openai' : 'gemini'
    const apiKey = await decryptSecret(data.key_ciphertext, data.key_iv)
    const analysis = await analyzeWithProvider(provider, apiKey, body.payload ?? {})
    return jsonResponse(request, analysis)
  } catch (error) {
    return handleError(request, error)
  }
})
