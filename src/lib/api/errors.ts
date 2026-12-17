export type ApiErrorKind =
  | 'network'
  | 'timeout'
  | 'cancelled'
  | 'http'
  | 'quota'
  | 'provider'
  | 'config'
  | 'invalid-request'
  | 'invalid-response'
  | 'not-found'
  | 'storage'

export interface ApiErrorOptions {
  status?: number
  retryable?: boolean
  provider?: string
  code?: string
  cause?: unknown
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number
  readonly retryable: boolean
  readonly provider?: string
  readonly code?: string

  constructor(kind: ApiErrorKind, message: string, options: ApiErrorOptions = {}) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    )
    this.name = 'ApiError'
    this.kind = kind
    this.status = options.status
    this.retryable = options.retryable ?? false
    this.provider = options.provider
    this.code = options.code
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

export function cancelledError(provider?: string, cause?: unknown): ApiError {
  return new ApiError('cancelled', 'The request was cancelled.', {
    retryable: false,
    provider,
    cause,
  })
}

export function toApiError(error: unknown, provider?: string): ApiError {
  if (isApiError(error)) return error
  if (error instanceof Error) {
    return new ApiError('provider', error.message, { provider, cause: error })
  }
  return new ApiError('provider', 'An unexpected provider error occurred.', {
    provider,
    cause: error,
  })
}
