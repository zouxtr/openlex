import { MyMemoryProvider } from './mymemory'
import type { LexicalProvider, TranslationProvider } from './providers'
import { WiktionaryProvider } from './wiktionary'

export interface ApiProviders {
  readonly lexical: LexicalProvider
  readonly translation: TranslationProvider
}

let runtimeProviders: ApiProviders | null = null

export function getRuntimeApiProviders(): ApiProviders {
  if (!runtimeProviders) {
    runtimeProviders = {
      lexical: new WiktionaryProvider(),
      translation: new MyMemoryProvider(),
    }
  }
  return runtimeProviders
}
