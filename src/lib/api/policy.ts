export const API_POLICY = {
  wikimedia: {
    maxConcurrent: 2,
    timeoutMs: 15_000,
    maxRetries: 1,
    retryBaseDelayMs: 400,
  },
  translation: {
    maxConcurrent: 2,
    timeoutMs: 20_000,
    maxRetries: 1,
    retryBaseDelayMs: 500,
  },
  suggestions: {
    debounceMs: 250,
    limit: 8,
  },
} as const
