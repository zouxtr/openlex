import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/api/errors'
import type { TranslationProvider } from '../../lib/api/providers'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../../lib/db/database'
import { loadCustomProviderConfig } from '../../lib/db/providerSettings'
import {
  getTranslationHistoryCount,
  listTranslationHistory,
} from '../../lib/db/translationHistory'
import { createMockProviders, renderApp } from '../../test/providers'

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

describe('text translation workspace', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('supports pair selection, swap, clear, character count and detection confirmation', async () => {
    const user = userEvent.setup()
    const translate = vi.fn<TranslationProvider['translate']>(
      async (text, source, target) => `[${source}->${target}] ${text}`,
    )
    const providers = createMockProviders({ translation: { translate } })
    const { router } = renderApp({ initialEntries: ['/text/english-german'], providers })
    const workspace = within(screen.getByRole('main'))

    expect(screen.getByRole('heading', { level: 1, name: 'Text translation' })).toBeInTheDocument()
    const sourceSelect = workspace.getByLabelText('Source language')
    const targetSelect = workspace.getByLabelText('Target language')
    const textarea = workspace.getByLabelText('Text to translate')
    expect(sourceSelect).toHaveValue('en')
    expect(targetSelect).toHaveValue('de')

    await user.type(textarea, 'Haus 😀')
    expect(screen.getByText('6 characters')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(textarea).toHaveValue('')
    expect(screen.getByText('0 characters')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled()

    await user.type(textarea, 'Hallo')
    await user.click(workspace.getByRole('button', { name: 'Swap languages' }))
    expect(router.state.location.pathname).toBe('/text/german-english')
    expect(workspace.getByLabelText('Source language')).toHaveValue('de')
    expect(workspace.getByLabelText('Target language')).toHaveValue('en')
    expect(workspace.getByLabelText('Text to translate')).toHaveValue('Hallo')

    await user.selectOptions(workspace.getByLabelText('Target language'), 'fr')
    expect(router.state.location.pathname).toBe('/text/german-french')
    await user.selectOptions(workspace.getByLabelText('Target language'), 'en')
    expect(router.state.location.pathname).toBe('/text/german-english')

    await user.click(
      workspace.getByLabelText(/Auto-detect source language before translating/),
    )
    const frenchText = 'Bonjour, comment allez-vous aujourd’hui ?'
    await user.clear(workspace.getByLabelText('Text to translate'))
    await user.type(workspace.getByLabelText('Text to translate'), frenchText)
    await user.click(workspace.getByRole('button', { name: 'Translate' }))
    expect(translate).not.toHaveBeenCalled()
    expect(screen.getByText('Confirm detected source language')).toBeInTheDocument()
    expect(screen.getByText('Detected French. Confirm it or choose the source language manually.')).toBeInTheDocument()
    expect(screen.getByText('French', { selector: '.notice strong' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Use French as source' }))
    await waitFor(() => expect(translate).toHaveBeenCalledTimes(1))
    expect(translate.mock.calls[0]?.slice(0, 3)).toEqual([frenchText, 'fr', 'en'])
    expect(await screen.findByText(`[fr->en] ${frenchText}`)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/text/french-english')

    await user.click(workspace.getByLabelText(/Auto-detect source language before translating/))
    await user.click(workspace.getByLabelText(/Auto-detect source language before translating/))
    await user.clear(workspace.getByLabelText('Text to translate'))
    await user.type(workspace.getByLabelText('Text to translate'), 'Haus')
    await user.click(workspace.getByRole('button', { name: 'Translate' }))
    expect(screen.getByText(/Type more text or choose the source language manually/)).toBeInTheDocument()
    expect(translate).toHaveBeenCalledTimes(1)
  })

  it('shows progress, blocks duplicate jobs, cancels in-flight requests and resumes', async () => {
    const user = userEvent.setup()
    const pendingRequests: Array<{
      text: string
      resolve: (value: string) => void
    }> = []
    const signals: AbortSignal[] = []
    const translate = vi.fn<TranslationProvider['translate']>(
      (text, _source, _target, signal) =>
        new Promise<string>((resolve, reject) => {
          if (signal) {
            signals.push(signal)
            signal.addEventListener(
              'abort',
              () => reject(new DOMException('Aborted', 'AbortError')),
              { once: true },
            )
          }
          pendingRequests.push({ text, resolve })
        }),
    )
    const providers = createMockProviders({ translation: { translate } })
    const { container } = renderApp({ initialEntries: ['/text/english-german'], providers })

    await user.type(screen.getByLabelText('Text to translate'), 'First line.\nSecond line.')
    await user.click(screen.getByRole('button', { name: 'Translate' }))
    await waitFor(() => expect(translate).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('button', { name: 'Translating…' })).toBeDisabled()
    expect(screen.getByText(/Translating 2 chunks: 0 complete, 0 cached, 0 from provider\./)).toBeInTheDocument()

    const form = container.querySelector('form.text-translation__form')
    expect(form).not.toBeNull()
    if (form) fireEvent.submit(form)
    expect(translate).toHaveBeenCalledTimes(2)

    await user.click(screen.getByRole('button', { name: 'Cancel translation' }))
    expect(await screen.findByText('Translation was cancelled')).toBeInTheDocument()
    expect(signals).toHaveLength(2)
    expect(signals.every((signal) => signal.aborted)).toBe(true)
    expect(await getTranslationHistoryCount()).toBe(0)
    expect(screen.getByRole('button', { name: 'Resume translation' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Resume translation/ }))
    await waitFor(() => expect(translate).toHaveBeenCalledTimes(4))
    const resumed = pendingRequests.slice(2)
    expect(resumed.map((request) => request.text)).toEqual(['First line.', 'Second line.'])
    for (const request of resumed) {
      request.resolve(request.text === 'First line.' ? 'Erste Zeile.' : 'Zweite Zeile.')
    }
    await waitFor(() =>
      expect(container.querySelector('.text-translation__output')?.textContent).toBe(
        'Erste Zeile.\nZweite Zeile.',
      ),
    )
    await waitFor(async () => expect(await getTranslationHistoryCount()).toBe(1))
  })

  it('retries only unfinished chunks on network errors and never retries quota failures', async () => {
    const user = userEvent.setup()
    let failSecond = true
    const translate = vi.fn<TranslationProvider['translate']>(async (text) => {
      if (text === 'Second line.' && failSecond) {
        failSecond = false
        throw new ApiError('network', 'offline', {
          provider: 'mock-translation',
          retryable: true,
        })
      }
      return text === 'First line.' ? 'Erste Zeile.' : 'Zweite Zeile.'
    })
    const firstProviders = createMockProviders({ translation: { translate } })
    const first = renderApp({ initialEntries: ['/text/english-german'], providers: firstProviders })

    await user.type(screen.getByLabelText('Text to translate'), 'First line.\nSecond line.')
    await user.click(screen.getByRole('button', { name: 'Translate' }))
    expect(await screen.findByText('Translation service unreachable')).toBeInTheDocument()
    expect(await getTranslationHistoryCount()).toBe(0)
    expect(translate).toHaveBeenCalledTimes(2)

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() =>
      expect(first.container.querySelector('.text-translation__output')?.textContent).toBe(
        'Erste Zeile.\nZweite Zeile.',
      ),
    )
    expect(translate).toHaveBeenCalledTimes(3)
    expect(translate.mock.calls.map((call) => call[0])).toEqual([
      'First line.',
      'Second line.',
      'Second line.',
    ])
    await waitFor(async () => expect(await getTranslationHistoryCount()).toBe(1))
    first.unmount()

    const quotaTranslate = vi.fn<TranslationProvider['translate']>(async () => {
      throw new ApiError('quota', 'Daily limit reached.', { provider: 'mock-translation' })
    })
    const quotaProviders = createMockProviders({ translation: { translate: quotaTranslate } })
    renderApp({ initialEntries: ['/text/english-german'], providers: quotaProviders })
    await user.type(screen.getByLabelText('Text to translate'), 'One sentence.')
    await user.click(screen.getByRole('button', { name: 'Translate' }))
    expect(await screen.findByText('Translation limit reached')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(quotaTranslate).toHaveBeenCalledTimes(1)
    expect(await getTranslationHistoryCount()).toBe(1)
  })

  it('shows copy, speech, provider attribution, non-authoritative usage and successful history', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async (text: string) => {
      void text
    })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const utterances: Array<{
      text: string
      lang: string
      onend?: (() => void) | null
    }> = []
    class MockUtterance {
      text: string
      lang = ''
      voice: unknown = null
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    }
    const speak = vi.fn((utterance: MockUtterance) => {
      utterances.push(utterance)
    })
    const cancel = vi.fn()
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { speak, cancel, getVoices: () => [] },
    })

    const translate = vi.fn<TranslationProvider['translate']>(async () => 'Haus')
    const providers = createMockProviders({ translation: { translate } })
    renderApp({ initialEntries: ['/text/english-german'], providers })

    await user.type(screen.getByLabelText('Text to translate'), 'house')
    await user.click(screen.getByRole('button', { name: 'Translate' }))
    const result = (await screen.findByText('Haus')).closest('.text-translation__result')
    expect(result).not.toBeNull()
    if (!result) return
    const scope = within(result as HTMLElement)
    expect(scope.getByText('Machine translation')).toBeInTheDocument()
    expect(scope.getByRole('link', { name: 'Mock Translation' })).toHaveAttribute(
      'href',
      'https://example.test/translate',
    )
    expect(scope.getByText(/This is a machine translation/)).toBeInTheDocument()
    const usage = result.querySelector('.text-translation__usage')
    expect(usage).not.toBeNull()
    expect(usage?.textContent).toContain(
      'Local usage estimate: about 5 source characters sent to Mock Translation in this job (1 chunk from provider, 0 cached of 1 total). The full source text has 5 characters.',
    )
    expect(usage?.textContent).toContain('local and non-authoritative')

    await user.click(scope.getByRole('button', { name: 'Copy translation' }))
    expect(writeText).toHaveBeenCalledWith('Haus')
    expect(scope.getByText('Copied to clipboard.')).toBeInTheDocument()

    await user.click(scope.getByRole('button', { name: 'Speak translation (browser fallback)' }))
    expect(speak).toHaveBeenCalledTimes(1)
    expect(utterances[0]?.text).toBe('Haus')
    expect(utterances[0]?.lang).toBe('de-DE')
    cancel.mockClear()
    await user.click(scope.getByRole('button', { name: 'Stop browser voice' }))
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(
      scope.getByRole('button', { name: 'Speak translation (browser fallback)' }),
    ).toBeInTheDocument()

    await waitFor(async () => {
      const history = await listTranslationHistory()
      expect(history).toHaveLength(1)
      expect(history[0]).toMatchObject({
        pair: { source: 'en', target: 'de' },
        sourceText: 'house',
        translatedText: 'Haus',
        providerId: 'mock-translation',
        providerLabel: 'Mock Translate',
        providerAttributionName: 'Mock Translation',
        chunkCount: 1,
        cachedChunks: 0,
        providerChunks: 1,
        sourceCharacters: 5,
        providerCharacters: 5,
      })
    })
  })

  it('shows a graceful speech fallback and optional browser voice input when supported', async () => {
    const user = userEvent.setup()
    const providers = createMockProviders()
    const fallback = renderApp({ initialEntries: ['/text/english-german'], providers })
    await user.type(screen.getByLabelText('Text to translate'), 'Hello.')
    await user.click(screen.getByRole('button', { name: 'Translate' }))
    expect(
      await screen.findByText('Browser speech is unavailable in this browser.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start voice input' })).not.toBeInTheDocument()
    fallback.unmount()

    const instances: MockRecognition[] = []
    class MockRecognition {
      lang = ''
      continuous = false
      interimResults = false
      maxAlternatives = 0
      onresult: ((event: unknown) => void) | null = null
      onerror: ((event: { error: string }) => void) | null = null
      onend: (() => void) | null = null
      start = vi.fn()
      stop = vi.fn()
      constructor() {
        instances.push(this)
      }
    }
    Object.defineProperty(window, 'SpeechRecognition', {
      configurable: true,
      value: MockRecognition,
    })
    renderApp({ initialEntries: ['/text/english-german'], providers })
    const voiceButton = await screen.findByRole('button', { name: 'Start voice input' })
    await user.click(voiceButton)
    expect(screen.getByText('Listening with English browser speech recognition…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop voice input' })).toBeInTheDocument()
    const recognition = instances[0]
    expect(recognition).toBeDefined()
    expect(recognition?.lang).toBe('en-US')
    recognition?.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: { isFinal: true, length: 1, 0: { transcript: 'Good morning' } },
      },
    })
    recognition?.onend?.()
    expect(await screen.findByLabelText('Text to translate')).toHaveValue('Good morning')

    await user.click(screen.getByRole('button', { name: 'Start voice input' }))
    instances[1]?.onerror?.({ error: 'not-allowed' })
    expect(
      await screen.findByText(
        'Microphone permission was denied or browser voice input is unavailable.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start voice input' })).toBeInTheDocument()
  })

  it('validates and applies local custom provider settings', async () => {
    const user = userEvent.setup()
    renderApp({
      initialEntries: ['/text/english-german'],
      providers: createMockProviders(),
    })
    await user.click(screen.getByText(/Translation provider:/))
    const endpoint = screen.getByLabelText('Custom endpoint URL')
    const key = screen.getByLabelText('API key (optional)')
    await user.type(endpoint, 'http://translate.example')
    await user.click(screen.getByRole('button', { name: 'Save provider' }))
    expect(
      await screen.findByText(
        'Translation endpoints must use HTTPS, except for localhost development servers.',
      ),
    ).toBeInTheDocument()
    await expect(loadCustomProviderConfig()).resolves.toBeNull()

    await user.clear(endpoint)
    await user.type(endpoint, 'https://translate.example/api')
    await user.type(key, ' secret-key ')
    await user.click(screen.getByRole('button', { name: 'Save provider' }))
    expect(
      await screen.findByText(
        'Custom engine saved. Translations now use the configured endpoint.',
      ),
    ).toBeInTheDocument()
    expect(await loadCustomProviderConfig()).toEqual({
      endpoint: 'https://translate.example/api',
      apiKey: 'secret-key',
    })
    expect(screen.getByText(/Current provider:/)).toHaveTextContent(
      'Configured LibreTranslate-compatible endpoint',
    )
    expect(screen.getByText(/Translation provider:/)).toHaveTextContent(
      'Configured LibreTranslate-compatible endpoint (custom engine)',
    )

    await user.click(screen.getByRole('button', { name: 'Use MyMemory' }))
    expect(
      await screen.findByText('Custom engine cleared. Translations now use MyMemory.'),
    ).toBeInTheDocument()
    await expect(loadCustomProviderConfig()).resolves.toBeNull()
    expect(screen.getByText(/Current provider:/)).toHaveTextContent('MyMemory')
  })

  it('shows a recoverable progress state and eventual success after a slow provider', async () => {
    const user = userEvent.setup()
    const translate = vi.fn<TranslationProvider['translate']>(async (text) => {
      await delay(5)
      return `translated:${text}`
    })
    renderApp({
      initialEntries: ['/text/english-german'],
      providers: createMockProviders({ translation: { translate } }),
    })
    await user.type(screen.getByLabelText('Text to translate'), 'Slow sentence.')
    await user.click(screen.getByRole('button', { name: 'Translate' }))
    expect(await screen.findByText('translated:Slow sentence.')).toBeInTheDocument()
    expect(screen.getByText('Machine translation')).toBeInTheDocument()
  })
})
