import {
  authorize,
  encryptSecret,
  handleError,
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
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'status') {
      const { data, error } = await admin
        .from('ai_credentials')
        .select('provider')
        .eq('user_id', user.id)
        .maybeSingle()
      if (error) throw new Error('No se pudo leer la configuración de IA')
      return jsonResponse(request, {
        configured: Boolean(data),
        provider: data?.provider === 'openai' ? 'openai' : 'gemini',
      })
    }

    if (action === 'clear') {
      const { error } = await admin.from('ai_credentials').delete().eq('user_id', user.id)
      if (error) throw new Error('No se pudo borrar la API key')
      return jsonResponse(request, { configured: false, provider: 'gemini' })
    }

    if (action === 'save') {
      const provider = body.provider === 'openai' ? 'openai' : 'gemini'
      const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
      if (apiKey.length < 16 || apiKey.length > 256) {
        return jsonResponse(request, { error: 'La API key no parece válida' }, 400)
      }
      const encrypted = await encryptSecret(apiKey)
      const { error } = await admin.from('ai_credentials').upsert({
        user_id: user.id,
        provider,
        key_ciphertext: encrypted.ciphertext,
        key_iv: encrypted.iv,
        updated_at: new Date().toISOString(),
      })
      if (error) throw new Error('No se pudo guardar la API key')
      return jsonResponse(request, { configured: true, provider })
    }

    return jsonResponse(request, { error: 'Acción inválida' }, 400)
  } catch (error) {
    return handleError(request, error)
  }
})
