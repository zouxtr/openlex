import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/api/errors'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../../lib/db/database'
import { listLookupHistory } from '../../lib/db/lookupHistory'
import { listSavedItems } from '../../lib/db/savedItems'
import { listTrainerCards } from '../../lib/db/trainer'
import { parseLexicalEntry, type NormalizedLexicalEntry } from '../../lib/lexical/models'
import {
  getLexicalFixture,
  makeArabicEntry,
} from '../../test/lexicalFixtures'
import {
  createMockProviders,
  renderApp,
} from '../../test/providers'

function cloneEntry(
  entry: NormalizedLexicalEntry,
  mutate: (copy: NormalizedLexicalEntry) => void,
): NormalizedLexicalEntry {
  const copy = JSON.parse(JSON.stringify(entry)) as NormalizedLexicalEntry
  mutate(copy)
  return parseLexicalEntry(copy)
}

describe('dictionary entry experience', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('shows a valid dictionary landing with a search form when no term is selected', () => {
    const providers = createMockProviders()
    renderApp({ initialEntries: ['/translate/german-english'], providers })

    expect(screen.getByRole('heading', { level: 1, name: 'Dictionary' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Look up a word in German' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/English pairs, dictionary translations/)).toBeInTheDocument()
    expect(screen.getByText(/Current pair:/)).toHaveTextContent('German → English')
    expect(providers.lexical.getEntry).not.toHaveBeenCalled()
  })

  it('renders a German-to-English entry with direct dictionary evidence, relations, tables and attribution', async () => {
    const entry = getLexicalFixture('de-gehen')
    const getEntry = vi.fn(async () => entry)
    const providers = createMockProviders({ lexical: { getEntry } })
    const { router } = renderApp({
      initialEntries: ['/translate/german-english/gehen'],
      providers,
    })

    await screen.findByRole('heading', { name: 'English dictionary meanings' })
    const title = screen.getByRole('heading', { level: 1, name: 'gehen' })
    expect(title).toHaveAttribute('lang', 'de')
    expect(title).toHaveAttribute('dir', 'ltr')
    expect(getEntry).toHaveBeenCalledWith('gehen', 'de', expect.any(AbortSignal))
    expect(router.state.location.pathname).toBe('/translate/german-english/gehen')

    expect(screen.getByText('English dictionary meanings')).toBeInTheDocument()
    expect(screen.getByText('English dictionary glosses from the Wiktionary source entry.', { exact: false })).toBeInTheDocument()
    expect(screen.getAllByText(/to go/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText('intransitive').length).toBeGreaterThan(0)

    expect(
      screen.getByText(/Lass uns beide mit dem Hund/, { selector: 'i' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Let's both walk the dog together/, {
        selector: '.example-translation',
      }),
    ).toBeInTheDocument()

    const antonyms = screen.getByRole('heading', { name: 'Antonyms' })
    expect(antonyms).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'kommen' })).toHaveAttribute(
      'href',
      '/translate/german-english/kommen',
    )
    expect(screen.getByRole('heading', { name: 'Derived terms' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'abgehen' })).toHaveAttribute(
      'href',
      '/translate/german-english/abgehen',
    )

    const conjugationHeading = screen.getByRole('heading', {
      level: 2,
      name: 'Conjugation',
    })
    expect(conjugationHeading).toBeInTheDocument()
    const region = screen.getByRole('region', { name: 'Conjugation table 1 for gehen' })
    expect(region).toHaveAttribute('tabindex', '0')
    const table = within(region).getByRole('table')
    expect(table).toHaveAttribute('lang', 'de')
    expect(within(table).getAllByRole('rowheader').length).toBeGreaterThan(0)
    expect(within(table).getAllByText('gehen').length).toBeGreaterThan(0)

    const fallbackHeading = screen.getByRole('heading', {
      name: 'Additional content from Wiktionary',
    })
    const fallbackSection = fallbackHeading.closest('section')
    expect(fallbackSection).not.toBeNull()
    if (fallbackSection) {
      expect(
        within(fallbackSection).getByRole('heading', { name: 'Alternative forms' }),
      ).toBeInTheDocument()
      expect(fallbackSection.innerHTML).not.toMatch(/<script/i)
    }

    expect(screen.getByRole('link', { name: /the Wiktionary entry/ })).toHaveAttribute(
      'href',
      entry.source.url,
    )
    expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-sa/4.0/',
    )
    expect(screen.getByText(/revision 93122342/)).toBeInTheDocument()
    expect(screen.getByText(/not affiliated with PONS or Wikimedia/)).toBeInTheDocument()
  })

  it('switches between bilingual and monolingual views without losing the term or pair', async () => {
    const user = userEvent.setup()
    const entry = getLexicalFixture('de-gehen')
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry) },
    })
    const { router } = renderApp({
      initialEntries: ['/translate/german-english/gehen'],
      providers,
    })

    await screen.findByRole('heading', { name: 'English dictionary meanings' })
    expect(screen.getByRole('heading', { level: 1, name: 'gehen' })).toHaveAttribute(
      'lang',
      'de',
    )
    expect(screen.getByText(/Let's both walk the dog together/, {
        selector: '.example-translation',
      }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Monolingual' }))
    expect(router.state.location.pathname).toBe('/translate/german-english/gehen')
    expect(router.state.location.search).toBe('?view=monolingual')
    expect(screen.getByText('Monolingual view')).toBeInTheDocument()
    expect(
      screen.getByText(/not PONS's learner's dictionary and not an official spelling authority/),
    ).toBeInTheDocument()
    expect(screen.queryByText('English dictionary meanings')).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Let's both walk the dog together/, {
        selector: '.example-translation',
      }),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/Lass uns beide mit dem Hund/, { selector: 'i' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /the Wiktionary entry/ })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Bilingual' }))
    expect(router.state.location.search).toBe('')
    expect(screen.getByText('English dictionary meanings')).toBeInTheDocument()
  })

  it('renders dictionary translations for English-to-German with reversed term links and no machine request', async () => {
    const entry = getLexicalFixture('en-house')
    const translate = vi.fn(async () => 'should not run')
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry) },
      translation: { translate },
    })
    renderApp({
      initialEntries: ['/translate/english-german/house'],
      providers,
    })

    await screen.findByRole('heading', { name: 'Dictionary translations' })
    const title = screen.getByRole('heading', { level: 1, name: 'house' })
    expect(title).toHaveAttribute('lang', 'en')

    expect(screen.getByRole('heading', { name: 'Dictionary translations' })).toBeInTheDocument()
    expect(screen.getByText('Wiktionary dictionary evidence')).toBeInTheDocument()
    expect(screen.getByText(/Matched glosses stay with their numbered sense/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Translations by sense' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Unmatched gloss translations' })).toBeInTheDocument()
    expect(
      screen.getAllByText(/Archetypal|A structure built or serving as an abode/).length,
    ).toBeGreaterThan(0)

    const hausLinks = screen.getAllByRole('link', { name: 'Haus' })
    expect(hausLinks.length).toBeGreaterThan(0)
    expect(hausLinks[0]).toHaveAttribute('href', '/translate/german-english/Haus')
    expect(hausLinks[0]).toHaveAttribute('lang', 'de')
    expect(hausLinks[0]).toHaveAttribute('dir', 'ltr')
    expect(
      screen.getAllByText('dynasty, familiar descendance').length,
    ).toBeGreaterThan(0)
    expect(screen.getAllByRole('heading', { name: 'Noun' }).length).toBeGreaterThanOrEqual(1)
    expect(translate).not.toHaveBeenCalled()
  })

  it('shows a labelled machine translation for non-English pairs and keeps the dictionary entry visible', async () => {
    const entry = getLexicalFixture('de-gehen')
    const translate = vi.fn(async () => 'aller')
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry) },
      translation: { translate },
    })
    renderApp({
      initialEntries: ['/translate/german-french/gehen'],
      providers,
    })

    await screen.findByRole('heading', { name: 'Machine translation' })
    expect(screen.getByRole('heading', { level: 1, name: 'gehen' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Machine translation' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'aller' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'aller' })).toHaveAttribute(
      'href',
      '/translate/french-german/aller',
    )
    expect(screen.getByRole('link', { name: 'aller' })).toHaveAttribute('lang', 'fr')
    expect(translate).toHaveBeenCalledWith('gehen', 'de', 'fr', expect.any(AbortSignal))
    expect(await screen.findByText(/not a dictionary sense/i)).toBeInTheDocument()
    expect(screen.getAllByText(/Mock Translation/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/to go/i).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { level: 2, name: 'Conjugation' })).toBeInTheDocument()
  })

  it('opens the flipped language pair when the machine translation result is clicked', async () => {
    const user = userEvent.setup()
    const entry = getLexicalFixture('de-gehen')
    const allerEntry = cloneEntry(entry, (copy) => {
      copy.title = 'aller'
    })
    const getEntry = vi.fn(async (term: string) =>
      term === 'aller' ? allerEntry : entry,
    )
    const providers = createMockProviders({
      lexical: { getEntry },
      translation: { translate: vi.fn(async () => 'aller') },
    })
    const { router } = renderApp({
      initialEntries: ['/translate/german-french/gehen'],
      providers,
    })

    const resultLink = await screen.findByRole('link', { name: 'aller' })
    await user.click(resultLink)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/translate/french-german/aller')
    })
    expect(getEntry).toHaveBeenCalledWith('aller', 'fr', expect.any(AbortSignal))
  })

  it('shows an explicit loading state while a machine translation is pending and keeps the entry visible', async () => {
    const entry = getLexicalFixture('de-gehen')
    let resolveTranslation!: (value: string) => void
    const pending = new Promise<string>((resolve) => {
      resolveTranslation = resolve
    })
    const translate = vi.fn(() => pending)
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry) },
      translation: { translate },
    })
    renderApp({
      initialEntries: ['/translate/german-french/gehen'],
      providers,
    })

    expect(
      await screen.findByText('Translating the headword with Mock Translate…'),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'gehen' })).toBeInTheDocument()
    expect(screen.getAllByText(/to go/i).length).toBeGreaterThan(0)

    await act(async () => {
      resolveTranslation('aller')
    })
    expect(await screen.findByRole('link', { name: 'aller' })).toBeInTheDocument()
  })

  it('recovers from a translation network error without hiding the dictionary entry', async () => {
    const user = userEvent.setup()
    const entry = getLexicalFixture('de-gehen')
    const translate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('network', 'offline', { provider: 'mock-translation' }))
      .mockResolvedValueOnce('aller')
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry) },
      translation: { translate },
    })
    renderApp({
      initialEntries: ['/translate/german-french/gehen'],
      providers,
    })

    expect(await screen.findByRole('heading', { level: 1, name: 'gehen' })).toBeInTheDocument()
    expect(await screen.findByText('Translation service unreachable')).toBeInTheDocument()
    expect(screen.getByText(/You may be offline/)).toBeInTheDocument()
    expect(screen.getAllByText(/to go/i).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'aller' })).toBeInTheDocument()
    expect(translate).toHaveBeenCalledTimes(2)
  })

  it('shows a quota state without retry and keeps the dictionary entry visible', async () => {
    const entry = getLexicalFixture('de-gehen')
    const translate = vi.fn(async () => {
      throw new ApiError('quota', 'limit', { provider: 'mock-translation' })
    })
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry) },
      translation: { translate },
    })
    renderApp({
      initialEntries: ['/translate/german-french/gehen'],
      providers,
    })

    expect(await screen.findByText('Translation limit reached')).toBeInTheDocument()
    expect(screen.getByText(/rate or daily limit/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'gehen' })).toBeInTheDocument()
    expect(screen.getAllByText(/to go/i).length).toBeGreaterThan(0)
    expect(translate).toHaveBeenCalledTimes(1)
  })

  it('shows a missing dictionary-translation state for English pairs with no target terms', async () => {
    const house = getLexicalFixture('en-house')
    const withoutTranslations = cloneEntry(house, (copy) => {
      for (const part of copy.partsOfSpeech) {
        part.translationGroups = []
        for (const sense of part.senses) sense.translations = []
      }
    })
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => withoutTranslations) },
    })
    renderApp({
      initialEntries: ['/translate/english-german/house'],
      providers,
    })

    expect(
      await screen.findByText('No German dictionary translations found'),
    ).toBeInTheDocument()
    expect(screen.getByText(/source entry remains available below/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'house' })).toBeInTheDocument()
  })

  it('renders form-of entries, links the lemma and shows trusted audio control', async () => {
    const entry = getLexicalFixture('de-geht')
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry) },
    })
    renderApp({
      initialEntries: ['/translate/german-english/geht'],
      providers,
    })

    expect(await screen.findByText('Word form')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'geht' })).toBeInTheDocument()
    expect(screen.getByText('Word form')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'gehen' })).toHaveAttribute(
      'href',
      '/translate/german-english/gehen',
    )
    expect(screen.getAllByText(/ɡeːt/).length).toBeGreaterThan(0)
    expect(
      screen.getByRole('button', { name: 'Play pronunciation' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Browser speech is unavailable in this browser.')).not.toBeInTheDocument()
  })

  it('shows the labelled browser-speech fallback when Wikimedia audio is not available', async () => {
    const entry = getLexicalFixture('de-gehen')
    const withoutAudio = cloneEntry(entry, (copy) => {
      copy.pronunciations = copy.pronunciations
        .filter((pronunciation) => pronunciation.ipa)
        .map((pronunciation) => ({ ...pronunciation, audio: [] }))
    })
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => withoutAudio) },
    })
    renderApp({
      initialEntries: ['/translate/german-english/gehen'],
      providers,
    })

    expect((await screen.findAllByText(/ɡeːən/)).length).toBeGreaterThan(0)
    expect(
      screen.getByText('Browser speech is unavailable in this browser.'),
    ).toBeInTheDocument()
  })

  it('saves normalized sense, example and phrase snapshots for local library and trainer use', async () => {
    const user = userEvent.setup()
    const entry = cloneEntry(getLexicalFixture('de-gehen'), (copy) => {
      const verb = copy.partsOfSpeech.find((part) => part.name === 'Verb')
      if (verb) {
        verb.phrases.push({ text: 'nach Hause gehen', labels: [] })
      }
    })
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry) },
    })
    renderApp({
      initialEntries: ['/translate/german-english/gehen'],
      providers,
    })

    const senseButton = (
      await screen.findAllByRole('button', { name: /^Save to Saved words: sense:/ })
    )[0]!
    await user.click(senseButton)
    await waitFor(() => expect(senseButton).toHaveTextContent(/^Saved$/))
    expect(senseButton).toBeDisabled()
    await user.click(senseButton)

    const exampleButton = screen.getAllByRole('button', { name: /^Save to Saved words: example:/ })[0]!
    await user.click(exampleButton)
    await waitFor(() => expect(exampleButton).toHaveTextContent(/^Saved$/))

    const phraseButton = screen.getByRole('button', { name: 'Save to Saved words: phrase: nach Hause gehen' })
    await user.click(phraseButton)
    await waitFor(() => expect(phraseButton).toHaveTextContent(/^Saved$/))

    const saved = await listSavedItems()
    expect(saved).toHaveLength(3)
    expect(saved.map((item) => item.kind).sort()).toEqual(['example', 'phrase', 'sense'])
    expect(saved.every((item) => item.sourceUrl === entry.source.url)).toBe(true)
    expect(saved.every((item) => item.destinations.includes('library'))).toBe(true)
    expect(saved.every((item) => item.destinations.includes('trainer'))).toBe(true)
    expect(saved.find((item) => item.kind === 'phrase')?.text).toBe('nach Hause gehen')
    expect(saved.find((item) => item.kind === 'example')?.translation).toContain('walk')
    expect(saved.find((item) => item.kind === 'sense')?.senseId).toBe('sense-1')
    expect(saved.every((item) => (item.audio?.length ?? 0) > 0)).toBe(true)

    const senseAdd = screen.getAllByRole('button', {
      name: /^Add to trainer: sense:/,
    })[0]!
    await user.click(senseAdd)
    await waitFor(() => expect(senseAdd).toHaveTextContent(/^Added to trainer$/))
    await user.click(
      screen.getAllByRole('button', { name: /^Add to trainer: example:/ })[0]!,
    )
    await user.click(
      screen.getByRole('button', { name: 'Add to trainer: phrase: nach Hause gehen' }),
    )
    await waitFor(async () => expect(await listTrainerCards()).toHaveLength(3))
    const cards = await listTrainerCards()
    expect(cards.map((card) => card.source.kind).sort()).toEqual([
      'example',
      'phrase',
      'sense',
    ])
    expect(cards.every((card) => card.deckId === 'trainer-default-deck')).toBe(true)
    expect(cards.every((card) => card.audio.length > 0)).toBe(true)
    expect(cards.every((card) => card.front && card.back && card.context)).toBe(true)
  })

  it('shows helpful missing-entry, retryable dictionary and no-structured-content states', async () => {
    const user = userEvent.setup()
    const missingProviders = createMockProviders({
      lexical: {
        getEntry: vi.fn(async () => {
          throw new ApiError('not-found', 'missing', { provider: 'mock' })
        }),
      },
    })
    const missing = renderApp({
      initialEntries: ['/translate/german-english/Unbekannt'],
      providers: missingProviders,
    })
    expect(await screen.findByText('No dictionary entry found')).toBeInTheDocument()
    expect(screen.getByText(/German entry for “Unbekannt”/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Search Wiktionary' })).toHaveAttribute(
      'href',
      expect.stringContaining('en.wiktionary.org/w/index.php?search=Unbekannt'),
    )
    missing.unmount()

    const entry = getLexicalFixture('de-gehen')
    const retryGetEntry = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('network', 'offline', { provider: 'mock' }))
      .mockResolvedValueOnce(entry)
    const retryProviders = createMockProviders({ lexical: { getEntry: retryGetEntry } })
    const retry = renderApp({
      initialEntries: ['/translate/german-english/gehen'],
      providers: retryProviders,
    })
    expect(await screen.findByText('Could not reach Wiktionary')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'gehen' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('English dictionary meanings')).toBeInTheDocument()
    expect(retryGetEntry).toHaveBeenCalledTimes(2)
    retry.unmount()

    const fallbackOnly = cloneEntry(entry, (copy) => {
      copy.partsOfSpeech = []
      copy.inflections = []
      copy.relations = []
      copy.phrases = []
      copy.derivedTerms = []
      copy.fallbackSections = [{ title: 'See also', text: ['Related extra content'] }]
    })
    const fallbackProviders = createMockProviders({
      lexical: { getEntry: vi.fn(async () => fallbackOnly) },
    })
    renderApp({
      initialEntries: ['/translate/german-english/gehen'],
      providers: fallbackProviders,
    })
    expect(await screen.findByText('Structured senses were not available')).toBeInTheDocument()
    expect(screen.getByText('Related extra content')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /the Wiktionary entry/ })).toBeInTheDocument()
  })

  it('shows nearby edition titles only when the provider returns them', async () => {
    const entry = getLexicalFixture('de-gehen')
    const getNearbyTitles = vi.fn(async () => ['gehend', 'Geest'])
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry), getNearbyTitles },
    })
    const first = renderApp({
      initialEntries: ['/translate/german-english/gehen'],
      providers,
    })

    expect(
      await screen.findByRole('heading', { name: 'Nearby titles in German' }),
    ).toBeInTheDocument()
    expect(getNearbyTitles).toHaveBeenCalledWith(
      'gehen',
      'de',
      expect.any(AbortSignal),
    )
    const nearbyLink = screen.getByRole('link', { name: 'gehend' })
    expect(nearbyLink).toHaveAttribute('href', '/translate/german-english/gehend')
    expect(nearbyLink).toHaveAttribute('lang', 'de')
    expect(screen.getByText(/not translations, synonyms or related words/)).toBeInTheDocument()
    first.unmount()

    const emptyNearby = vi.fn(async () => [])
    const second = renderApp({
      initialEntries: ['/translate/german-english/gehen'],
      providers: createMockProviders({
        lexical: { getEntry: vi.fn(async () => entry), getNearbyTitles: emptyNearby },
      }),
    })
    await waitFor(() => {
      expect(emptyNearby).toHaveBeenCalledTimes(1)
    })
    expect(
      screen.queryByRole('heading', { name: /Nearby titles/ }),
    ).not.toBeInTheDocument()
    second.unmount()

    const third = renderApp({
      initialEntries: ['/translate/german-english/gehen'],
      providers: createMockProviders({
        lexical: { getEntry: vi.fn(async () => entry) },
      }),
    })
    expect(
      screen.queryByRole('heading', { name: /Nearby titles/ }),
    ).not.toBeInTheDocument()
    third.unmount()
  })

  it('updates the URL when Wiktionary returns a canonical redirect title', async () => {
    const entry = getLexicalFixture('de-gehen')
    const getEntry = vi.fn(
      async (_term: string, _language: string, _signal?: AbortSignal) => entry,
    )
    const providers = createMockProviders({ lexical: { getEntry } })
    const { router } = renderApp({
      initialEntries: ['/translate/german-english/gehn'],
      providers,
    })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/translate/german-english/gehen')
    })
    await screen.findByRole('heading', { name: 'English dictionary meanings' })
    expect(screen.getByRole('heading', { level: 1, name: 'gehen' })).toBeInTheDocument()
    expect(getEntry.mock.calls.some((call) => call[0] === 'gehn')).toBe(true)
  })

  it('preserves case and displays noun gender from the Buch entry', async () => {
    const entry = getLexicalFixture('de-buch')
    const getEntry = vi.fn(async () => entry)
    const providers = createMockProviders({ lexical: { getEntry } })
    renderApp({
      initialEntries: ['/translate/german-english/Buch'],
      providers,
    })

    await screen.findByRole('heading', { name: 'English dictionary meanings' })
    const title = screen.getByRole('heading', { level: 1, name: 'Buch' })
    expect(title).toHaveTextContent('Buch')
    expect(title).not.toHaveTextContent('buch')
    expect(getEntry).toHaveBeenCalledWith('Buch', 'de', expect.any(AbortSignal))
    expect(screen.getAllByText('neuter').length).toBeGreaterThan(0)
  })

  it('renders RTL metadata, keyboard-scrollable tables and right-to-left table direction for Arabic entries', async () => {
    const entry = makeArabicEntry()
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry) },
    })
    renderApp({
      initialEntries: ['/translate/arabic-english/كتاب'],
      providers,
    })

    const title = await screen.findByRole('heading', { level: 1, name: 'كتاب' })
    expect(title).toHaveAttribute('lang', 'ar')
    expect(title).toHaveAttribute('dir', 'rtl')
    expect((await screen.findAllByText('book')).length).toBeGreaterThan(0)
    const region = screen.getByRole('region', { name: 'Declension table 1 for كتاب' })
    expect(region).toHaveAttribute('tabindex', '0')
    const table = within(region).getByRole('table')
    expect(table).toHaveAttribute('dir', 'rtl')
    expect(table).toHaveAttribute('lang', 'ar')
    expect(within(region).getByText('كتب')).toBeInTheDocument()
  })
  it('records successful lookups once per refresh and ignores failed lookups', async () => {
    const entry = cloneEntry(getLexicalFixture('de-gehen'), (copy) => {
      copy.title = 'Haus'
    })
    const getEntry = vi.fn(async (term: string) => {
      if (term === 'Haus') return entry
      throw new ApiError('not-found', `No mock entry for ${term}.`)
    })
    const providers = createMockProviders({ lexical: { getEntry } })
    const hausHistory = async () =>
      (await listLookupHistory()).filter((record) => record.term === 'Haus')

    const first = renderApp({
      initialEntries: ['/translate/german-english/Haus'],
      providers,
    })
    await screen.findByRole('heading', { name: 'English dictionary meanings' })
    await waitFor(async () => {
      await expect(hausHistory()).resolves.toHaveLength(1)
    })
    const recorded = (await hausHistory())[0]!
    expect(recorded).toMatchObject({
      term: 'Haus',
      language: 'de',
      pair: { source: 'de', target: 'en' },
    })
    first.unmount()

    const second = renderApp({
      initialEntries: ['/translate/german-english/Haus'],
      providers,
    })
    await screen.findByRole('heading', { name: 'English dictionary meanings' })
    await waitFor(async () => {
      const history = await hausHistory()
      expect(history).toHaveLength(1)
      expect(history[0]!.updatedAt).toBeGreaterThanOrEqual(recorded.updatedAt)
    })
    second.unmount()

    const failed = renderApp({
      initialEntries: ['/translate/german-english/Fehlt'],
      providers,
    })
    expect(await screen.findByText('No dictionary entry found')).toBeInTheDocument()
    await expect(hausHistory()).resolves.toHaveLength(1)
    failed.unmount()
  })

})
