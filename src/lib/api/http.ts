import {
  ApiError,
  cancelledError,
  isApiError,
  toApiError,
} from './errors'

export interface FetchJsonOptions extends Omit<RequestInit, 'signal'> {
  readonly signal?: AbortSignal
  readonly provider?: string
  readonly timeoutMs?: number
  readonly maxRetries?: number
  readonly retryBaseDelayMs?: number
  readonly fetchImpl?: typeof fetch
}

const DEFAULT_TIMEOUT_MS = 15_000
const DEFAULT_MAX_RETRIES = 2
const DEFAULT_RETRY_BASE_DELAY_MS = 250
const MAX_RETRY_BASE_DELAY_MS = 5_000

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  )
}

function abortableDelay(ms: number, signal?: AbortSignal, provider?: string): Promise<void> {
  if (signal?.aborted) return Promise.reject(cancelledError(provider, signal.reason))
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timeoutId)
      reject(cancelledError(provider, signal?.reason))
    }
    const timeoutId = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function responseError(response: Response, provider?: string): ApiError {
  const status = response.status
  if (status === 429) {
    return new ApiError('quota', 'The provider rate or quota limit has been reached.', {
      status,
      provider,
      retryable: false,
      code: 'http-429',
    })
  }
  if (status === 401 || status === 403) {
    return new ApiError('config', 'The provider rejected its configuration or credentials.', {
      status,
      provider,
      retryable: false,
      code: `http-${status}`,
    })
  }
  if (status === 408 || status >= 500) {
    return new ApiError('http', `The provider returned HTTP ${status}.`, {
      status,
      provider,
      retryable: true,
      code: `http-${status}`,
    })
  }
  return new ApiError('http', `The provider returned HTTP ${status}.`, {
    status,
    provider,
    retryable: false,
    code: `http-${status}`,
  })
}

interface AttemptScope {
  readonly signal: AbortSignal
  readonly isTimedOut: () => boolean
  readonly cleanup: () => void
}

function createAttemptScope(
  parentSignal: AbortSignal | undefined,
  timeoutMs: number,
): AttemptScope {
  const controller = new AbortController()
  let timedOut = false

  const onParentAbort = () => controller.abort(parentSignal?.reason)
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort(parentSignal.reason)
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true })
    }
  }

  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort(new Error('Request timed out'))
  }, timeoutMs)

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    cleanup: () => {
      window.clearTimeout(timer)
      parentSignal?.removeEventListener('abort', onParentAbort)
    },
  }
}

export async function fetchJson<T = unknown>(
  url: string,
  options: FetchJsonOptions = {},
): Promise<T> {
  const {
    provider,
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    retryBaseDelayMs = DEFAULT_RETRY_BASE_DELAY_MS,
    fetchImpl = globalThis.fetch?.bind(globalThis),
    ...requestInit
  } = options

  if (typeof fetchImpl !== 'function') {
    throw new ApiError('config', 'This browser cannot make network requests.', {
      provider,
    })
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new ApiError('invalid-request', 'Timeout must be a positive number of milliseconds.', {
      provider,
    })
  }
  if (!Number.isInteger(maxRetries) || maxRetries < 0) {
    throw new ApiError('invalid-request', 'Retry count must be a non-negative integer.', {
      provider,
    })
  }
  if (!Number.isFinite(retryBaseDelayMs) || retryBaseDelayMs < 0) {
    throw new ApiError('invalid-request', 'Retry delay must be a non-negative number.', {
      provider,
    })
  }
  if (signal?.aborted) throw cancelledError(provider, signal.reason)

  let retriesUsed = 0

  while (true) {
    const scope = createAttemptScope(signal, timeoutMs)
    try {
      let response: Response
      try {
        response = await fetchImpl(url, { ...requestInit, signal: scope.signal })
      } catch (error) {
        if (isApiError(error)) throw error
        if (signal?.aborted) throw cancelledError(provider, error)
        if (scope.isTimedOut()) {
          throw new ApiError('timeout', 'The provider request timed out.', {
            provider,
            retryable: true,
            cause: error,
          })
        }
        if (isAbortError(error)) throw cancelledError(provider, error)
        throw new ApiError('network', 'The provider could not be reached.', {
          provider,
          retryable: true,
          cause: error,
        })
      }

      if (!response.ok) throw responseError(response, provider)

      try {
        return (await response.json()) as T
      } catch (error) {
        if (isApiError(error)) throw error
        if (signal?.aborted) throw cancelledError(provider, error)
        if (scope.isTimedOut()) {
          throw new ApiError('timeout', 'The provider request timed out while reading its response.', {
            provider,
            retryable: true,
            cause: error,
          })
        }
        throw new ApiError('invalid-response', 'The provider returned an unreadable response.', {
          provider,
          retryable: false,
          cause: error,
        })
      }
    } catch (error) {
      const apiError = isApiError(error) ? error : toApiError(error, provider)
      if (!apiError.retryable || retriesUsed >= maxRetries || signal?.aborted) {
        throw apiError
      }
      retriesUsed += 1
      const delay = Math.min(
        MAX_RETRY_BASE_DELAY_MS,
        retryBaseDelayMs * 2 ** (retriesUsed - 1),
      )
      await abortableDelay(delay, signal, provider)
    } finally {
      scope.cleanup()
    }
  }
}
