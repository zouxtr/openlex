import { z } from 'zod'
import { getLanguage, type LanguageCode } from '../../data/languages'
import { utf8ByteLength } from '../translation/bytes'
import { API_POLICY } from './policy'
import { ApiError } from './errors'
import { ConcurrencyLimiter } from './concurrency'
import { fetchJson } from './http'
import type { TranslationProvider } from './providers'

export interface LibreTranslateConfig {
  readonly endpoint: string
  readonly apiKey?: string
}

export interface LibreTranslateProviderOptions {
  readonly fetchImpl?: typeof fetch
  readonly limiter?: ConcurrencyLimiter
}

const LOCALHOST_NAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const SENSITIVE_QUERY_PARAMETER = /key|token|secret|password|auth/i

export function parseLibreTranslateConfig(input: unknown): LibreTranslateConfig {
  if (typeof input !== 'object' || input === null) {
    throw new ApiError('config', 'Translation provider settings are missing.', {
      code: 'invalid-provider-config',
    })
  }
  const candidate = input as { endpoint?: unknown; apiKey?: unknown }
  if (typeof candidate.endpoint !== 'string' || candidate.endpoint.trim() === '') {
    throw new ApiError('config', 'Enter a complete translation endpoint URL.', {
      code: 'invalid-endpoint',
    })
  }

  let url: URL
  try {
    url = new URL(candidate.endpoint.trim())
  } catch {
    throw new ApiError('config', 'The translation endpoint is not a valid URL.', {
      code: 'invalid-endpoint',
    })
  }

  const isLocalHttp =
    url.protocol === 'http:' && LOCALHOST_NAMES.has(url.hostname.toLowerCase())
  if (url.protocol !== 'https:' && !isLocalHttp) {
    throw new ApiError(
      'config',
      'Translation endpoints must use HTTPS, except for localhost development servers.',
      { code: 'insecure-endpoint' },
    )
  }
  if (url.username || url.password) {
    throw new ApiError('config', 'The translation endpoint must not contain credentials.', {
      code: 'credentials-in-endpoint',
    })
  }
  if (url.hash) {
    throw new ApiError('config', 'The translation endpoint must not contain a URL fragment.', {
      code: 'fragment-in-endpoint',
    })
  }
  if (url.search) {
    throw new ApiError(
      'config',
      'Enter API keys in the key field, not in the endpoint URL. Query parameters are not accepted.',
      { code: 'query-in-endpoint' },
    )
  }
  for (const name of url.searchParams.keys()) {
    if (SENSITIVE_QUERY_PARAMETER.test(name)) {
      throw new ApiError('config', 'The translation endpoint must not contain credentials.', {
        code: 'credentials-in-endpoint',
      })
    }
  }

  const pathname = url.pathname.replace(/\/+$/, '')
  const endpoint = `${url.origin}${pathname}`

  let apiKey: string | undefined
  if (candidate.apiKey !== undefined && candidate.apiKey !== null) {
    if (typeof candidate.apiKey !== 'string') {
      throw new ApiError('config', 'The translation provider key must be text.', {
        code: 'invalid-api-key',
      })
    }
    const trimmed = candidate.apiKey.trim()
    if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
      throw new ApiError('config', 'The translation provider key contains invalid characters.', {
        code: 'invalid-api-key',
      })
    }
    if (trimmed.length > 512) {
      throw new ApiError('config', 'The translation provider key is too long.', {
        code: 'invalid-api-key',
      })
    }
    if (trimmed) apiKey = trimmed
  }

  return apiKey ? { endpoint, apiKey } : { endpoint }
}

const libreResponseSchema = z.looseObject({
  translatedText: z.string(),
})

const sharedLimiter = new ConcurrencyLimiter(API_POLICY.translation.maxConcurrent)

export class LibreTranslateProvider implements TranslationProvider {
  readonly id = 'libretranslate'
  readonly label = 'Custom translation engine'
  readonly cacheNamespace: string
  readonly attribution = {
    name: 'Configured LibreTranslate-compatible endpoint',
    url: 'https://libretranslate.com/',
    notice: 'Translation comes from the endpoint you configured. Availability and quality depend on that service.',
  }
  readonly limits = {
    maxRequestBytes: 5_000,
    note: 'Limits depend on the configured endpoint. The API key stays in this browser and is sent only in the request body.',
  }

  private readonly config: LibreTranslateConfig
  private readonly fetchImpl?: typeof fetch
  private readonly limiter: ConcurrencyLimiter

  constructor(
    config: LibreTranslateConfig | unknown,
    options: LibreTranslateProviderOptions = {},
  ) {
    this.config = parseLibreTranslateConfig(config)
    this.cacheNamespace = `${this.id}:${this.config.endpoint}`
    this.fetchImpl = options.fetchImpl
    this.limiter = options.limiter ?? sharedLimiter
  }

  async translate(
    text: string,
    source: LanguageCode,
    target: LanguageCode,
    signal?: AbortSignal,
  ): Promise<string> {
    if (!text.trim()) {
      throw new ApiError('invalid-request', 'Enter some text to translate.', {
        provider: this.id,
      })
    }
    if (source === target) {
      throw new ApiError('invalid-request', 'Choose two different languages.', {
        provider: this.id,
      })
    }
    const sourceLanguage = getLanguage(source)
    const targetLanguage = getLanguage(target)
    if (!sourceLanguage || !targetLanguage) {
      throw new ApiError('invalid-request', 'The selected language is not supported.', {
        provider: this.id,
      })
    }
    if (utf8ByteLength(text) > this.limits.maxRequestBytes) {
      throw new ApiError(
        'invalid-request',
        'This text is too long for one translation request.',
        { provider: this.id, code: 'request-too-large' },
      )
    }

    const endpoint = this.config.endpoint.endsWith('/translate')
      ? this.config.endpoint
      : `${this.config.endpoint}/translate`
    const body: Record<string, string> = {
      q: text,
      source: sourceLanguage.code,
      target: targetLanguage.code,
      format: 'text',
    }
    if (this.config.apiKey) body.api_key = this.config.apiKey

    const payload = await this.limiter.run(
      (attemptSignal) =>
        fetchJson<unknown>(endpoint, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal: attemptSignal,
          provider: this.id,
          timeoutMs: API_POLICY.translation.timeoutMs,
          maxRetries: API_POLICY.translation.maxRetries,
          retryBaseDelayMs: API_POLICY.translation.retryBaseDelayMs,
          ...(this.fetchImpl ? { fetchImpl: this.fetchImpl } : {}),
        }),
      signal,
    )

    const parsed = libreResponseSchema.safeParse(payload)
    if (!parsed.success) {
      throw new ApiError(
        'invalid-response',
        'The translation endpoint returned an unexpected response.',
        { provider: this.id, cause: parsed.error },
      )
    }
    return parsed.data.translatedText
  }
}
