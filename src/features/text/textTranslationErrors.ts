import { isApiError, toApiError } from '../../lib/api/errors'

export interface TextTranslationFailureCopy {
  readonly title: string
  readonly message: string
  readonly canRetry: boolean
}

export function describeTextTranslationFailure(
  error: unknown,
  offline = false,
): TextTranslationFailureCopy {
  const apiError = isApiError(error) ? error : toApiError(error)
  switch (apiError.kind) {
    case 'quota':
      return {
        title: 'Translation limit reached',
        message:
          'The translation provider has reached its rate or daily limit. This job was not retried automatically; wait for the limit to reset or choose another provider.',
        canRetry: false,
      }
    case 'network':
      if (offline) {
        return {
          title: 'You are offline',
          message:
            'Translations that need new provider requests require a connection. Reconnect and retry to resume unfinished chunks and reuse locally cached results.',
          canRetry: true,
        }
      }
      return {
        title: 'Translation service unreachable',
        message:
          'The translation service could not be reached. You may be offline. Retrying resumes only unfinished chunks and reuses cached results.',
        canRetry: true,
      }
    case 'timeout':
      return {
        title: 'Translation timed out',
        message:
          'The translation service did not respond in time. Retrying resumes only unfinished chunks.',
        canRetry: true,
      }
    case 'config':
      return {
        title: 'Translation service needs configuration',
        message:
          'The configured translation service rejected the request. Check the provider settings below before trying again.',
        canRetry: false,
      }
    case 'cancelled':
      return {
        title: 'Translation was cancelled',
        message:
          'Unfinished translation requests were aborted. No result was saved to history; you can resume the remaining chunks or start again.',
        canRetry: true,
      }
    case 'provider':
    case 'http':
      return {
        title: 'Translation service error',
        message:
          'The translation service returned an error. Retrying resumes only unfinished chunks.',
        canRetry: true,
      }
    case 'invalid-response':
      return {
        title: 'Translation response unusable',
        message:
          'The translation service returned an unusable response. Retrying may succeed if the service recovers.',
        canRetry: true,
      }
    default:
      return {
        title: 'Translation unavailable',
        message:
          'A usable translation could not be retrieved. Check your connection and provider settings, then try again.',
        canRetry: true,
      }
  }
}
