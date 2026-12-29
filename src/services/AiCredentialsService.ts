import { getDataMode } from '@/config/env'
import { STORAGE_KEYS } from '@/constants/storage'
import { readJson, writeJson } from '@/lib/localStorage'
import { getSupabaseClient } from '@/lib/supabaseClient'
import { AiProvider } from '@/types/enums'

export interface AiCredentialStatus {
  provider: AiProvider
  configured: boolean
}

interface LocalAiCredentials {
  provider: AiProvider
  apiKey: string
}

function localKey(userId: string): string {
  return `${STORAGE_KEYS.AI_CREDENTIALS}:${userId}`
}

export class AiCredentialsService {
  static async status(userId: string): Promise<AiCredentialStatus> {
    if (getDataMode() === 'supabase') {
      const { data, error } = await getSupabaseClient().functions.invoke(
        'ai-credentials',
        { body: { action: 'status' } },
      )
      if (error) throw error
      return {
        provider:
          data?.provider === AiProvider.OPENAI
            ? AiProvider.OPENAI
            : AiProvider.GEMINI,
        configured: Boolean(data?.configured),
      }
    }

    const stored = readJson<LocalAiCredentials | null>(localKey(userId), null)
    return {
      provider: stored?.provider ?? AiProvider.GEMINI,
      configured: Boolean(stored?.apiKey),
    }
  }

  static async save(
    userId: string,
    provider: AiProvider,
    apiKey: string,
  ): Promise<AiCredentialStatus> {
    const cleaned = apiKey.trim()
    if (cleaned.length < 16 || cleaned.length > 256) {
      throw new Error('La API key no parece válida')
    }

    if (getDataMode() === 'supabase') {
      const { data, error } = await getSupabaseClient().functions.invoke(
        'ai-credentials',
        { body: { action: 'save', provider, apiKey: cleaned } },
      )
      if (error) throw error
      return {
        provider:
          data?.provider === AiProvider.OPENAI
            ? AiProvider.OPENAI
            : AiProvider.GEMINI,
        configured: Boolean(data?.configured),
      }
    }

    writeJson(localKey(userId), { provider, apiKey: cleaned })
    return { provider, configured: true }
  }

  static async clear(userId: string): Promise<void> {
    if (getDataMode() === 'supabase') {
      const { error } = await getSupabaseClient().functions.invoke(
        'ai-credentials',
        { body: { action: 'clear' } },
      )
      if (error) throw error
      return
    }
    writeJson(localKey(userId), null)
  }

  static readLocalKey(userId: string): LocalAiCredentials | null {
    return readJson<LocalAiCredentials | null>(localKey(userId), null)
  }
}
