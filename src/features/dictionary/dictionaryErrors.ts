import { isApiError } from '../../lib/api/errors'

export interface DictionaryErrorCopy {
  readonly title: string
  readonly message: string
  readonly canRetry: boolean
}

export function describeDictionaryError(
  error: unknown,
  sourceName: string,
  term: string,
  offline = false,
): DictionaryErrorCopy {
  if (isApiError(error)) {
    if (error.kind === 'not-found') {
      return {
        title: 'No dictionary entry found',
        message: `Wiktionary has no ${sourceName} entry for “${term}”. Check the spelling, change the source language, or search Wiktionary directly.`,
        canRetry: false,
      }
    }
    if (error.kind === 'invalid-request') {
      return {
        title: 'This lookup could not be submitted',
        message:
          'The term or selected language could not be used for a dictionary lookup. Choose another term or language pair.',
        canRetry: false,
      }
    }
    if (error.kind === 'network' || error.kind === 'timeout') {
      if (offline && error.kind === 'network') {
        return {
          title: 'You are offline',
          message: `This ${sourceName} entry for “${term}” is not available in the local cache. Reconnect to request it from Wiktionary. Previously viewed entries stored in this browser remain readable offline.`,
          canRetry: true,
        }
      }
      return {
        title: error.kind === 'timeout' ? 'Wiktionary request timed out' : 'Could not reach Wiktionary',
        message:
          'The dictionary entry could not be requested. Check your connection and try again.',
        canRetry: true,
      }
    }
  }
  return {
    title: 'Could not load the dictionary entry',
    message:
      'The dictionary service did not return a usable entry. Your saved words were not changed. Try again in a moment.',
    canRetry: true,
  }
}
