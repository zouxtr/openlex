import type { LanguageCode } from '../../data/languages'
import { API_POLICY } from '../api/policy'
import { ApiError, cancelledError, toApiError } from '../api/errors'
import type { TranslationProvider } from '../api/providers'
import {
  DEFAULT_MAX_CHUNK_BYTES,
  chunkText,
  reconstructTranslatedText,
  type ChunkedText,
} from './chunking'
import {
  createIndexedDbTranslationCache,
  type TranslationCache,
} from './cache'

export interface TranslationProgress {
  readonly totalChunks: number
  readonly completedChunks: number
  readonly cachedChunks: number
  readonly providerChunks: number
}

export interface TranslationRunResult {
  readonly translatedText: string
  readonly translatedChunks: readonly string[]
  readonly chunked: ChunkedText
  readonly progress: TranslationProgress
  readonly sourceCharacters: number
  readonly providerCharacters: number
  readonly createdAt: number
}

export interface ChunkTranslationSessionOptions {
  readonly provider: TranslationProvider
  readonly source: LanguageCode
  readonly target: LanguageCode
  readonly text: string
  readonly maxChunkBytes?: number
  readonly maxConcurrent?: number
  readonly cache?: TranslationCache | null
  readonly now?: () => number
  readonly onProgress?: (progress: TranslationProgress) => void
}

function countCharacters(text: string): number {
  return Array.from(text).length
}

export class ChunkTranslationSession {
  readonly provider: TranslationProvider
  readonly source: LanguageCode
  readonly target: LanguageCode
  readonly text: string
  readonly chunked: ChunkedText
  readonly cache: TranslationCache | null

  private readonly maxConcurrent: number
  private readonly now: () => number
  private readonly onProgress?: (progress: TranslationProgress) => void
  private readonly translations: Array<string | undefined>
  private readonly fromProviderFlags: boolean[]
  private cachedChunks = 0
  private providerCharacters = 0
  private currentRun: Promise<TranslationRunResult> | null = null
  private activeController: AbortController | null = null
  private cancelRequested = false

  constructor(options: ChunkTranslationSessionOptions) {
    const maxConcurrent = options.maxConcurrent ?? API_POLICY.translation.maxConcurrent
    if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) {
      throw new ApiError('invalid-request', 'Translation concurrency must be a positive integer.', {
        code: 'invalid-concurrency',
        provider: options.provider.id,
      })
    }
    const requestedMaxBytes = options.maxChunkBytes ?? DEFAULT_MAX_CHUNK_BYTES
    const maxChunkBytes = Math.min(requestedMaxBytes, options.provider.limits.maxRequestBytes)
    if (!Number.isInteger(maxChunkBytes) || maxChunkBytes <= 0) {
      throw new ApiError('invalid-request', 'Translation chunk size must be a positive integer.', {
        code: 'invalid-chunk-size',
        provider: options.provider.id,
      })
    }

    this.provider = options.provider
    this.source = options.source
    this.target = options.target
    this.text = options.text
    this.maxConcurrent = maxConcurrent
    this.now = options.now ?? Date.now
    this.onProgress = options.onProgress
    this.chunked = chunkText(options.text, maxChunkBytes)
    this.cache =
      options.cache === undefined
        ? createIndexedDbTranslationCache(options.provider, options.source, options.target)
        : options.cache
    this.translations = this.chunked.chunks.map(() => undefined)
    this.fromProviderFlags = this.chunked.chunks.map(() => false)
  }

  get isRunning(): boolean {
    return this.currentRun !== null
  }

  get progress(): TranslationProgress {
    let completedChunks = 0
    let providerChunks = 0
    for (const [index, translation] of this.translations.entries()) {
      if (translation !== undefined) completedChunks += 1
      if (this.fromProviderFlags[index]) providerChunks += 1
    }
    return {
      totalChunks: this.chunked.chunks.length,
      completedChunks,
      cachedChunks: this.cachedChunks,
      providerChunks,
    }
  }

  cancel(): void {
    this.cancelRequested = true
    this.activeController?.abort()
  }

  run(): Promise<TranslationRunResult> {
    if (this.currentRun) {
      return Promise.reject(
        new ApiError('invalid-request', 'A translation job is already running.', {
          code: 'duplicate-translation-job',
          provider: this.provider.id,
        }),
      )
    }
    if (this.chunked.chunks.length === 0) {
      return Promise.reject(
        new ApiError('invalid-request', 'Enter some text to translate.', {
          code: 'empty-text',
          provider: this.provider.id,
        }),
      )
    }

    const controller = new AbortController()
    this.activeController = controller
    this.cancelRequested = false
    const promise = this.execute(controller)
      .finally(() => {
        if (this.activeController === controller) this.activeController = null
        this.currentRun = null
      })
    this.currentRun = promise
    return promise
  }

  private emitProgress(): void {
    this.onProgress?.(this.progress)
  }

  private buildResult(): TranslationRunResult {
    const translatedChunks = this.translations.map((value) => value ?? '')
    return {
      translatedText: reconstructTranslatedText(this.chunked, translatedChunks),
      translatedChunks,
      chunked: this.chunked,
      progress: this.progress,
      sourceCharacters: countCharacters(this.text),
      providerCharacters: this.providerCharacters,
      createdAt: this.now(),
    }
  }

  private async loadCachedTranslations(
    pending: readonly number[],
    signal: AbortSignal,
  ): Promise<void> {
    if (!this.cache) return
    const cache = this.cache
    await Promise.all(
      pending.map(async (index) => {
        if (signal.aborted) return
        const chunk = this.chunked.chunks[index]
        if (!chunk || this.translations[index] !== undefined) return
        try {
          const hit = await cache.get(chunk.text)
          if (hit === null || !hit.trim()) return
          if (this.translations[index] !== undefined) return
          this.translations[index] = hit
          this.cachedChunks += 1
        } catch {
          // A cache read failure must not prevent the provider translation.
        }
      }),
    )
    this.emitProgress()
  }

  private async execute(controller: AbortController): Promise<TranslationRunResult> {
    const signal = controller.signal
    const pendingBeforeCache = this.translations
      .map((value, index) => (value === undefined ? index : -1))
      .filter((index) => index >= 0)

    await this.loadCachedTranslations(pendingBeforeCache, signal)
    if (this.cancelRequested || signal.aborted) {
      throw cancelledError(this.provider.id, signal.reason)
    }

    const pending = pendingBeforeCache.filter(
      (index) => this.translations[index] === undefined,
    )
    if (pending.length === 0) {
      return this.buildResult()
    }

    let fatalError: unknown = null
    let cursor = 0
    const workers = Math.min(this.maxConcurrent, pending.length)

    const processChunk = async (index: number): Promise<void> => {
      const chunk = this.chunked.chunks[index]
      if (!chunk) return
      try {
        const translated = await this.provider.translate(
          chunk.text,
          this.source,
          this.target,
          signal,
        )
        if (typeof translated !== 'string' || !translated.trim()) {
          throw new ApiError(
            'invalid-response',
            'The translation provider did not return translated text.',
            { provider: this.provider.id },
          )
        }
        if (this.translations[index] === undefined) {
          this.translations[index] = translated
          this.fromProviderFlags[index] = true
          this.providerCharacters += countCharacters(chunk.text)
          this.emitProgress()
          if (this.cache) {
            try {
              await this.cache.set(chunk.text, translated)
            } catch {
              // Cache quota or validation issues must not discard a successful result.
            }
          }
        }
      } catch (error) {
        const apiError = toApiError(error, this.provider.id)
        if (apiError.kind === 'cancelled' || signal.aborted) {
          throw apiError
        }
        if (!fatalError) {
          fatalError = apiError
          controller.abort(apiError)
        }
        throw apiError
      }
    }

    const worker = async (): Promise<void> => {
      while (true) {
        if (signal.aborted) {
          if (this.cancelRequested) throw cancelledError(this.provider.id, signal.reason)
          if (fatalError) throw fatalError
          return
        }
        const index = pending[cursor]
        cursor += 1
        if (index === undefined) return
        await processChunk(index)
      }
    }

    const settled = await Promise.allSettled(
      Array.from({ length: workers }, () => worker()),
    )

    if (this.cancelRequested) {
      throw cancelledError(this.provider.id, signal.reason)
    }
    if (fatalError) {
      throw fatalError
    }
    const unexpected = settled.find((result) => result.status === 'rejected')
    if (unexpected && unexpected.status === 'rejected') {
      throw unexpected.reason
    }
    if (this.translations.some((value) => value === undefined)) {
      throw new ApiError('provider', 'The translation job ended with missing chunks.', {
        provider: this.provider.id,
      })
    }
    return this.buildResult()
  }
}
