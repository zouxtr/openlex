import {
  parseLibreTranslateConfig,
  type LibreTranslateConfig,
} from '../api/libreTranslate'
import { localStoreDelete, localStoreGet, localStorePut } from './storage'
import type { StoredCustomProviderSettings } from './schema'

const PROVIDER_SETTINGS_KEY = 'custom'

export async function loadCustomProviderConfig(): Promise<LibreTranslateConfig | null> {
  const stored = await localStoreGet<StoredCustomProviderSettings>(
    'providerSettings',
    PROVIDER_SETTINGS_KEY,
  )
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
  await localStorePut<StoredCustomProviderSettings>(
    'providerSettings',
    PROVIDER_SETTINGS_KEY,
    {
      version: 1,
      endpoint: config.endpoint,
      ...(config.apiKey ? { apiKey: config.apiKey } : {}),
    },
  )
  return config
}

export async function clearCustomProviderConfig(): Promise<void> {
  await localStoreDelete('providerSettings', PROVIDER_SETTINGS_KEY)
}
