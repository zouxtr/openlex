import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/errors'
import type { TranslationProvider } from '../api/providers'
import { createMemoryTranslationCache } from './cache'
import { ChunkTranslationSession } from './session'

function makeProvider(
  translate: TranslationProvider['translate'],
  maxRequestBytes = 450,
): TranslationProvider {
  return {
    id: 'test-provider',
    label: 'Test provider',
    attribution: {
      name: 'Test Translation',
      url: 'https://example.test/translate',
      notice: 'Test provider notice.',
    },
    limits: { maxRequestBytes, note: 'Test limits.' },
    translate,
  }
}

describe('ChunkTranslationSession', () => {
  it('reuses cached segments and reports them separately from provider usage', async () => {
    const cache = createMemoryTranslationCache()
    await cache.set('Hello world.', 'Bonjour le monde.')
    const translate = vi.fn<TranslationProvider['translate']>(async (text) => {
      if (text !== 'Goodbye world.') throw new Error(`unexpected request: ${text}`)
      return 'Au revoir le monde.'
    })
    const provider = makeProvider(translate)
    const progressEvents: number[] = []
    const session = new ChunkTranslationSession({
      provider,
      source: 'en',
      target: 'fr',
      text: 'Hello world.\nGoodbye world.',
      cache,
      onProgress: (progress) => progressEvents.push(progress.completedChunks),
    })

    const result = await session.run()
    expect(translate).toHaveBeenCalledTimes(1)
    expect(translate.mock.calls[0]?.[0]).toBe('Goodbye world.')
    expect(translate.mock.calls[0]?.[1]).toBe('en')
    expect(translate.mock.calls[0]?.[2]).toBe('fr')
    expect(translate.mock.calls[0]?.[3]).toBeInstanceOf(AbortSignal)
    expect(result.translatedText).toBe('Bonjour le monde.\nAu revoir le monde.')
    expect(result.translatedChunks).toEqual(['Bonjour le monde.', 'Au revoir le monde.'])
    expect(result.progress).toEqual({
      totalChunks: 2,
      completedChunks: 2,
      cachedChunks: 1,
      providerChunks: 1,
    })
    expect(result.providerCharacters).toBe('Goodbye world.'.length)
    expect(result.sourceCharacters).toBe('Hello world.\nGoodbye world.'.length)
    expect(progressEvents).toContain(2)
    await expect(cache.get('Goodbye world.')).resolves.toBe('Au revoir le monde.')

    const secondProvider = makeProvider(vi.fn(async () => 'should not be used'))
    const second = new ChunkTranslationSession({
      provider: secondProvider,
      source: 'en',
      target: 'fr',
      text: 'Hello world.\nGoodbye world.',
      cache,
    })
    const secondResult = await second.run()
    expect(secondProvider.translate).not.toHaveBeenCalled()
    expect(secondResult.translatedText).toBe('Bonjour le monde.\nAu revoir le monde.')
    expect(secondResult.progress.cachedChunks).toBe(2)
    expect(secondResult.progress.providerChunks).toBe(0)
    expect(secondResult.providerCharacters).toBe(0)
  })

  it('resumes only unfinished chunks after a retryable provider failure', async () => {
    let shouldFail = true
    const translate = vi.fn<TranslationProvider['translate']>(async (text) => {
      if (text === 'Second line.' && shouldFail) {
        shouldFail = false
        throw new ApiError('network', 'Temporary network failure.', {
          provider: 'test-provider',
          retryable: true,
        })
      }
      return text === 'First line.' ? 'Première ligne.' : 'Deuxième ligne.'
    })
    const session = new ChunkTranslationSession({
      provider: makeProvider(translate),
      source: 'en',
      target: 'fr',
      text: 'First line.\nSecond line.',
      maxConcurrent: 1,
      cache: createMemoryTranslationCache(),
    })

    await expect(session.run()).rejects.toMatchObject({ kind: 'network' })
    expect(translate).toHaveBeenCalledTimes(2)
    expect(session.progress.completedChunks).toBe(1)

    const result = await session.run()
    expect(translate).toHaveBeenCalledTimes(3)
    expect(translate.mock.calls.map((call) => call[0])).toEqual([
      'First line.',
      'Second line.',
      'Second line.',
    ])
    expect(result.translatedText).toBe('Première ligne.\nDeuxième ligne.')
    expect(result.progress.providerChunks).toBe(2)
    expect(result.providerCharacters).toBe('First line.Second line.'.length)
  })

  it('does not retry quota failures in the session', async () => {
    const translate = vi.fn<TranslationProvider['translate']>(async () => {
      throw new ApiError('quota', 'Daily limit reached.', {
        provider: 'test-provider',
        status: 429,
      })
    })
    const session = new ChunkTranslationSession({
      provider: makeProvider(translate),
      source: 'en',
      target: 'de',
      text: 'One sentence.',
      cache: createMemoryTranslationCache(),
    })
    await expect(session.run()).rejects.toMatchObject({ kind: 'quota', status: 429 })
    expect(translate).toHaveBeenCalledTimes(1)
    expect(session.progress.completedChunks).toBe(0)
  })

  it('cancels in-flight provider requests and aborts their signals', async () => {
    let startRequest: (() => void) | undefined
    const started = new Promise<void>((resolve) => {
      startRequest = resolve
    })
    let aborted = false
    const translate = vi.fn<TranslationProvider['translate']>(
      (_text, _source, _target, signal) =>
        new Promise<string>((_resolve, reject) => {
          startRequest?.()
          signal?.addEventListener(
            'abort',
            () => {
              aborted = true
              reject(new DOMException('Aborted', 'AbortError'))
            },
            { once: true },
          )
        }),
    )
    const session = new ChunkTranslationSession({
      provider: makeProvider(translate),
      source: 'en',
      target: 'de',
      text: 'Pending sentence.',
      cache: createMemoryTranslationCache(),
    })
    const runPromise = session.run()
    await started
    expect(session.isRunning).toBe(true)
    session.cancel()
    await expect(runPromise).rejects.toMatchObject({ kind: 'cancelled' })
    expect(aborted).toBe(true)
    expect(session.isRunning).toBe(false)
    expect(session.progress.completedChunks).toBe(0)
  })

  it('rejects duplicate overlapping runs and bounds chunk concurrency', async () => {
    let active = 0
    let maxActive = 0
    const translate = vi.fn<TranslationProvider['translate']>(async (text) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => window.setTimeout(resolve, 5))
      active -= 1
      return `T:${text}`
    })
    const session = new ChunkTranslationSession({
      provider: makeProvider(translate),
      source: 'en',
      target: 'de',
      text: 'One.\nTwo.\nThree.\nFour.',
      maxConcurrent: 2,
      cache: createMemoryTranslationCache(),
    })
    const runPromise = session.run()
    await expect(session.run()).rejects.toMatchObject({
      kind: 'invalid-request',
      code: 'duplicate-translation-job',
    })
    const result = await runPromise
    expect(maxActive).toBe(2)
    expect(result.progress.totalChunks).toBe(4)
    expect(result.progress.providerChunks).toBe(4)
    expect(result.translatedText).toBe('T:One.\nT:Two.\nT:Three.\nT:Four.')
  })

  it('rejects empty input and invalid provider responses', async () => {
    const unused = vi.fn<TranslationProvider['translate']>(async () => 'unused')
    const empty = new ChunkTranslationSession({
      provider: makeProvider(unused),
      source: 'en',
      target: 'de',
      text: '   ',
      cache: createMemoryTranslationCache(),
    })
    await expect(empty.run()).rejects.toMatchObject({ code: 'empty-text' })
    expect(unused).not.toHaveBeenCalled()

    const blankResponse = new ChunkTranslationSession({
      provider: makeProvider(async () => '   '),
      source: 'en',
      target: 'de',
      text: 'Hello.',
      cache: createMemoryTranslationCache(),
    })
    await expect(blankResponse.run()).rejects.toMatchObject({ kind: 'invalid-response' })
  })

  it('caps chunks to the provider request byte limit', async () => {
    const translate = vi.fn<TranslationProvider['translate']>(async (text) => text)
    const provider = makeProvider(translate, 20)
    const session = new ChunkTranslationSession({
      provider,
      source: 'en',
      target: 'de',
      text: 'Alpha beta gamma delta.',
      cache: createMemoryTranslationCache(),
    })
    expect(session.chunked.chunks.length).toBeGreaterThan(1)
    for (const chunk of session.chunked.chunks) {
      expect(new TextEncoder().encode(chunk.text).byteLength).toBeLessThanOrEqual(20)
    }
    const result = await session.run()
    expect(result.translatedText).toBe('Alpha beta gamma delta.')
  })
})
