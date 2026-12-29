import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { TranslationProvider } from '../../lib/api/providers'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../../lib/db/database'
import { getSavedItemCount, listSavedItems } from '../../lib/db/savedItems'
import { listTrainerCards } from '../../lib/db/trainer'
import { createMockProviders, renderApp } from '../../test/providers'

describe('phrasebook workspace', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('shows categories, phrase packs, attribution and AGPL licence details', async () => {
    const user = userEvent.setup()
    const { router } = renderApp({
      initialEntries: ['/phrasebook/english-german'],
      providers: createMockProviders(),
    })

    expect(screen.getByRole('heading', { level: 1, name: 'Phrasebook' })).toBeInTheDocument()
    expect(screen.getByText('English source phrases')).toBeInTheDocument()
    expect(screen.getByText(/OpenLex English phrasebook source pack/)).toBeInTheDocument()
    const licence = screen.getByRole('link', {
      name: 'GNU Affero General Public License v3.0 or later',
    })
    expect(licence).toHaveAttribute('href', 'https://www.gnu.org/licenses/agpl-3.0.html')
    expect(
      screen.getByText(/The original source phrases are licensed under the GNU Affero General Public License/),
    ).toBeInTheDocument()
    expect(screen.getByText(/not PONS content/)).toBeInTheDocument()

    const categories = screen.getByRole('navigation', { name: 'Phrasebook categories' })
    expect(within(categories).getAllByRole('button')).toHaveLength(6)
    expect(within(categories).getByRole('button', { name: 'Greetings and introductions' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(
      screen.getByRole('heading', { level: 2, name: 'Greetings and introductions' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Hello.' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Good morning.' })).toBeInTheDocument()

    await user.click(within(categories).getByRole('button', { name: 'Travel and transport' }))
    expect(
      screen.getByRole('heading', { level: 2, name: 'Travel and transport' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Where is the train station?' })).toBeInTheDocument()
    expect(screen.queryByRole('article', { name: 'Hello.' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Swap source and target' }))
    expect(router.state.location.pathname).toBe('/phrasebook/german-english')
    const workspace = within(screen.getByRole('main'))
    expect(workspace.getByLabelText('Source language')).toHaveValue('de')
    expect(workspace.getByLabelText('Target language')).toHaveValue('en')
    expect(screen.getByText('German source phrases')).toBeInTheDocument()
    await user.click(within(categories).getByRole('button', { name: 'Greetings and introductions' }))
    expect(screen.getByRole('article', { name: 'Hallo.' })).toBeInTheDocument()
  })

  it('does not invent phrases for unsupported source languages and links to supported packs', async () => {
    const user = userEvent.setup()
    const { router, container } = renderApp({
      initialEntries: ['/phrasebook/french-german'],
      providers: createMockProviders(),
    })

    expect(
      screen.getByText('No phrasebook source pack for French yet'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/curated source phrase packs for English and German only/),
    ).toBeInTheDocument()
    expect(container.querySelectorAll('.phrase-card')).toHaveLength(0)
    const englishPack = screen.getByRole('link', { name: 'English phrases to German' })
    expect(englishPack).toHaveAttribute('href', '/phrasebook/english-german')
    expect(
      screen.getByRole('link', { name: 'German phrases to French' }),
    ).toHaveAttribute('href', '/phrasebook/german-french')
    expect(screen.getByRole('link', { name: 'Open text translation' })).toHaveAttribute(
      'href',
      '/text/french-german',
    )

    await user.click(englishPack)
    expect(router.state.location.pathname).toBe('/phrasebook/english-german')
    expect(screen.getByRole('article', { name: 'Hello.' })).toBeInTheDocument()
  })

  it('translates a phrase on demand, labels it as machine output, caches it and supports actions without duplication', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const utterances: Array<{ text: string; lang: string }> = []
    const speak = vi.fn((utterance: { text: string; lang: string }) => {
      utterances.push(utterance)
    })
    const cancel = vi.fn()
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
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { speak, cancel, getVoices: () => [] },
    })

    const translate = vi.fn<TranslationProvider['translate']>(async (text) =>
      text === 'Hello.' ? 'Hallo.' : `de:${text}`,
    )
    const providers = createMockProviders({ translation: { translate } })
    const first = renderApp({
      initialEntries: ['/phrasebook/english-german'],
      providers,
    })

    let card = screen.getByRole('article', { name: 'Hello.' })
    expect(within(card).queryByText('Hallo.')).not.toBeInTheDocument()
    expect(translate).not.toHaveBeenCalled()

    await user.click(within(card).getByRole('button', { name: 'Translate to German' }))
    expect(await within(card).findByText('Hallo.')).toBeInTheDocument()
    expect(translate).toHaveBeenCalledTimes(1)
    expect(translate).toHaveBeenCalledWith('Hello.', 'en', 'de', expect.any(AbortSignal))
    expect(within(card).getByText('Machine translation')).toBeInTheDocument()
    expect(within(card).getByText(/Machine translation by/)).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Mock Translation' })).toHaveAttribute(
      'href',
      'https://example.test/translate',
    )
    expect(
      within(card).getByText(/This is a machine translation, not an editorial or native-speaker translation/),
    ).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Copy translation' }))
    expect(writeText).toHaveBeenCalledWith('Hallo.')
    expect(within(card).getByText('Copied to clipboard.')).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Speak translation' }))
    expect(speak).toHaveBeenCalledTimes(1)
    expect(utterances[0]).toMatchObject({ text: 'Hallo.', lang: 'de-DE' })
    await user.click(within(card).getByRole('button', { name: 'Stop browser voice' }))
    expect(cancel).toHaveBeenCalled()

    await user.click(
      within(card).getByRole('button', { name: 'Save to Saved words: phrasebook phrase “Hello.”' }),
    )
    await waitFor(async () => expect(await getSavedItemCount()).toBe(1))
    expect(
      within(card).getByRole('button', { name: 'Saved: phrasebook phrase “Hello.”' }),
    ).toBeDisabled()

    const addButton = within(card).getByRole('button', {
      name: 'Add to trainer: phrasebook phrase “Hello.”',
    })
    await user.click(addButton)
    await waitFor(() =>
      expect(
        within(card).getByRole('button', {
          name: 'Added to trainer: phrasebook phrase “Hello.”',
        }),
      ).toBeDisabled(),
    )
    expect(await getSavedItemCount()).toBe(1)
    expect(await listSavedItems()).toEqual([
      expect.objectContaining({
        kind: 'phrase',
        term: 'Hello.',
        language: 'en',
        pair: { source: 'en', target: 'de' },
        text: 'Hello.',
        translation: 'Hallo.',
        labels: ['phrasebook', 'Greetings and introductions'],
        sourceUrl: 'https://github.com/zouxtr/openlex',
        destinations: ['library', 'trainer'],
      }),
    ])
    const phraseCards = await listTrainerCards()
    expect(phraseCards).toHaveLength(1)
    expect(phraseCards[0]).toMatchObject({
      deckId: 'trainer-default-deck',
      front: 'Hello.',
      back: 'Hallo.',
      audio: [],
    })

    first.unmount()
    renderApp({
      initialEntries: ['/phrasebook/english-german'],
      providers,
    })
    card = screen.getByRole('article', { name: 'Hello.' })
    await user.click(within(card).getByRole('button', { name: 'Translate to German' }))
    expect(await within(card).findByText('Hallo.')).toBeInTheDocument()
    expect(translate).toHaveBeenCalledTimes(1)
    expect(
      within(card).getByText(/This result came from the local translation cache, not a new provider request\./),
    ).toBeInTheDocument()
  })

  it('uses the active custom provider for phrase translation and updates after clearing it', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ translatedText: 'Hallo.' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    renderApp({
      initialEntries: ['/phrasebook/english-german'],
      providers: createMockProviders(),
    })

    await user.click(screen.getByText(/Translation provider:/))
    await user.type(screen.getByLabelText('Custom endpoint URL'), 'https://translate.example/api')
    await user.type(screen.getByLabelText('API key (optional)'), 'secret-key')
    await user.click(screen.getByRole('button', { name: 'Save provider' }))
    expect(
      await screen.findByText('Custom engine saved. Translations now use the configured endpoint.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Current provider:/)).toHaveTextContent(
      'Configured LibreTranslate-compatible endpoint',
    )
    expect(screen.getByText(/Translation provider:/)).toHaveTextContent(
      'Configured LibreTranslate-compatible endpoint (custom engine)',
    )

    const card = screen.getByRole('article', { name: 'Hello.' })
    await user.click(within(card).getByRole('button', { name: 'Translate to German' }))
    expect(await within(card).findByText('Hallo.')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [input, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ]
    expect(String(input)).toBe('https://translate.example/api/translate')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({
      q: 'Hello.',
      source: 'en',
      target: 'de',
      format: 'text',
      api_key: 'secret-key',
    })
    expect(within(card).getByRole('link', {
      name: 'Configured LibreTranslate-compatible endpoint',
    })).toHaveAttribute('href', 'https://libretranslate.com/')

    await user.click(screen.getByRole('button', { name: 'Use MyMemory' }))
    expect(
      await screen.findByText('Custom engine cleared. Translations now use MyMemory.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Current provider:/)).toHaveTextContent('MyMemory')
  })
})
