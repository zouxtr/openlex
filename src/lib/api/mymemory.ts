import { z } from 'zod'
import { getLanguage, type LanguageCode } from '../../data/languages'
import { utf8ByteLength } from '../translation/bytes'
import { API_POLICY } from './policy'
import { ApiError } from './errors'
import { ConcurrencyLimiter } from './concurrency'
import { fetchJson } from './http'
import type { TranslationProvider } from './providers'

export interface MyMemoryProviderOptions {
  readonly contactEmail?: string
  readonly fetchImpl?: typeof fetch
  readonly limiter?: ConcurrencyLimiter
}

const MYMEMORY_ENDPOINT = 'https://api.mymemory.translated.net/get'
const QUOTA_MESSAGE_PATTERN = /quota|used all available|free translations|limit|too many/i

const myMemoryResponseSchema = z.looseObject({
  responseData: z
    .looseObject({
      translatedText: z.string(),
      match: z.union([z.number(), z.string()]).optional(),
    })
    .optional(),
  responseStatus: z.union([z.number(), z.string()]),
  responseDetails: z.unknown().optional(),
  quotaFinished: z.boolean().optional(),
})

const sharedLimiter = new ConcurrencyLimiter(API_POLICY.translation.maxConcurrent)

export class MyMemoryProvider implements TranslationProvider {
  readonly id = 'mymemory'
  readonly label = 'MyMemory'
  readonly attribution = {
    name: 'MyMemory',
    url: 'https://mymemory.translated.net/',
    notice: 'Machine translation is provided by MyMemory. Free usage limits apply per IP address.',
  }
  readonly limits = {
    maxRequestBytes: 500,
    dailyCharacterLimit: 5_000,
    dailyCharacterLimitWithContact: 50_000,
    note: 'MyMemory limits anonymous usage by source characters per IP; a contact email raises the allowance. Local usage estimates are not authoritative.',
  }

  private readonly contactEmail?: string
  private readonly fetchImpl?: typeof fetch
  private readonly limiter: ConcurrencyLimiter

  constructor(options: MyMemoryProviderOptions = {}) {
    if (options.contactEmail !== undefined) {
      const trimmed = options.contactEmail.trim()
      if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        throw new ApiError('config', 'Enter a valid contact email for MyMemory.', {
          provider: 'mymemory',
          code: 'invalid-contact-email',
        })
      }
      this.contactEmail = trimmed || undefined
    }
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
        'This text is too long for one MyMemory request (500 bytes maximum).',
        { provider: this.id, code: 'request-too-large' },
      )
    }

    const url = new URL(MYMEMORY_ENDPOINT)
    url.searchParams.set('q', text)
    url.searchParams.set(
      'langpair',
      `${sourceLanguage.translation}|${targetLanguage.translation}`,
    )
    if (this.contactEmail) url.searchParams.set('de', this.contactEmail)

    const payload = await this.limiter.run(
      (attemptSignal) =>
        fetchJson<unknown>(url.toString(), {
          headers: { Accept: 'application/json' },
          signal: attemptSignal,
          provider: this.id,
          timeoutMs: API_POLICY.translation.timeoutMs,
          maxRetries: API_POLICY.translation.maxRetries,
          retryBaseDelayMs: API_POLICY.translation.retryBaseDelayMs,
          ...(this.fetchImpl ? { fetchImpl: this.fetchImpl } : {}),
        }),
      signal,
    )

    const parsed = myMemoryResponseSchema.safeParse(payload)
    if (!parsed.success) {
      throw new ApiError(
        'invalid-response',
        'MyMemory returned an unexpected response.',
        { provider: this.id, cause: parsed.error },
      )
    }
    const body = parsed.data
    const status = Number(body.responseStatus)
    if (!Number.isFinite(status)) {
      throw new ApiError('invalid-response', 'MyMemory returned an invalid status.', {
        provider: this.id,
      })
    }
    const details =
      typeof body.responseDetails === 'string' ? body.responseDetails.trim() : ''

    const quotaReached =
      body.quotaFinished === true ||
      status === 429 ||
      (status !== 200 && QUOTA_MESSAGE_PATTERN.test(details)) ||
      QUOTA_MESSAGE_PATTERN.test(details)
    if (quotaReached) {
      throw new ApiError(
        'quota',
        details || 'The MyMemory daily quota has been reached.',
        { provider: this.id, status: status || undefined, code: 'quota' },
      )
    }
    if (status !== 200) {
      throw new ApiError(
        status === 400 || status === 401 || status === 403 ? 'config' : 'provider',
        details || `MyMemory returned status ${status}.`,
        { provider: this.id, status, code: 'provider-status' },
      )
    }
    const translatedText = body.responseData?.translatedText
    if (typeof translatedText !== 'string' || !translatedText.trim()) {
      throw new ApiError('invalid-response', 'MyMemory did not return translated text.', {
        provider: this.id,
      })
    }
    return translatedText
  }
}
