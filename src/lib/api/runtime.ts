import { loadCustomProviderConfig } from '../db/providerSettings'
import { LibreTranslateProvider } from './libreTranslate'
import { MyMemoryProvider } from './mymemory'
import type { LexicalProvider, TranslationProvider } from './providers'
import { WiktionaryProvider } from './wiktionary'

export interface ApiProviders {
  readonly lexical: LexicalProvider
  readonly translation: TranslationProvider
}

let runtimeProviders: ApiProviders | null = null

export function createDefaultTranslationProvider(): TranslationProvider {
  return new MyMemoryProvider()
}

export async function loadConfiguredTranslationProvider(): Promise<TranslationProvider> {
  try {
    const config = await loadCustomProviderConfig()
    return config ? new LibreTranslateProvider(config) : createDefaultTranslationProvider()
  } catch {
    return createDefaultTranslationProvider()
  }
}

export function getRuntimeApiProviders(): ApiProviders {
  if (!runtimeProviders) {
    runtimeProviders = {
      lexical: new WiktionaryProvider(),
      translation: createDefaultTranslationProvider(),
    }
  }
  return runtimeProviders
}
