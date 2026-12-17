import { getOpenLexDatabase } from './database'
import {
  parseLibreTranslateConfig,
  type LibreTranslateConfig,
} from '../api/libreTranslate'

const PROVIDER_SETTINGS_KEY = 'custom'

export async function loadCustomProviderConfig(): Promise<LibreTranslateConfig | null> {
  const database = await getOpenLexDatabase()
  const stored = await database.get('providerSettings', PROVIDER_SETTINGS_KEY)
  if (!stored) return null
  try {
    return parseLibreTranslateConfig({
      endpoint: stored.endpoint,
      ...(stored.apiKey ? { apiKey: stored.apiKey } : {}),
    })
  } catch {
    return null
  }
}

export async function saveCustomProviderConfig(input: unknown): Promise<LibreTranslateConfig> {
  const config = parseLibreTranslateConfig(input)
  const database = await getOpenLexDatabase()
  await database.put(
    'providerSettings',
    {
      version: 1,
      endpoint: config.endpoint,
      ...(config.apiKey ? { apiKey: config.apiKey } : {}),
    },
    PROVIDER_SETTINGS_KEY,
  )
  return config
}

export async function clearCustomProviderConfig(): Promise<void> {
  const database = await getOpenLexDatabase()
  await database.delete('providerSettings', PROVIDER_SETTINGS_KEY)
}
