import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../../lib/db/database'
import {
  listLookupHistory,
  recordLookupHistory,
} from '../../lib/db/lookupHistory'
import { listSavedItems, saveItemLocally } from '../../lib/db/savedItems'
import type { SavedItemSnapshot } from '../../lib/db/schema'
import { saveTranslationHistory } from '../../lib/db/translationHistory'
import { getLexicalFixture } from '../../test/lexicalFixtures'
import { createMockProviders, renderApp } from '../../test/providers'

const SNAPSHOT: SavedItemSnapshot = {
  kind: 'sense',
  term: 'Haus',
  language: 'de',
  pair: { source: 'de', target: 'en' },
  partOfSpeech: 'Noun',
  senseId: 'sense-1',
  text: 'house; building',
  labels: [],
  sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Haus&oldid=1',
}

async function seedHistory() {
  await recordLookupHistory(
    { term: 'Haus', language: 'de', pair: { source: 'de', target: 'en' } },
    1_000,
  )
  await recordLookupHistory(
    { term: 'gehen', language: 'de', pair: { source: 'de', target: 'fr' } },
    2_000,
  )
  await saveTranslationHistory(
    {
      pair: { source: 'en', target: 'de' },
      sourceText: 'Hello there.',
      translatedText: 'Hallo zusammen.',
      providerId: 'mymemory',
      providerLabel: 'MyMemory',
      providerAttributionName: 'MyMemory',
      chunkCount: 1,
      cachedChunks: 0,
      providerChunks: 1,
      sourceCharacters: 12,
      providerCharacters: 16,
    },
    3_000,
  )
}

describe('Recent lookups page', () => {
  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await deleteOpenLexDatabase()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('lists lookup and translation history with fresh-link actions and honest labels', async () => {
    await seedHistory()
    const { router } = renderApp({ initialEntries: ['/recent'] })

    expect(
      screen.getByRole('heading', { level: 1, name: 'Recent lookups' }),
    ).toBeInTheDocument()
    expect(
      await screen.findByText(/2 dictionary lookups and 1 text translation stored/),
    ).toBeInTheDocument()

    const lookupList = screen.getByRole('heading', { name: 'Dictionary lookups' })
      .closest('section') as HTMLElement
    expect(within(lookupList).getByRole('link', { name: 'Open lookup for Haus' })).toHaveAttribute(
      'href',
      '/translate/german-english/Haus',
    )
    expect(within(lookupList).getByRole('link', { name: 'Open lookup for gehen' })).toHaveAttribute(
      'href',
      '/translate/german-french/gehen',
    )

    const translationSection = screen
      .getByRole('heading', { name: 'Text translations' })
      .closest('section') as HTMLElement
    expect(within(translationSection).getByText('Machine translation')).toBeInTheDocument()
    expect(within(translationSection).getByText('Hello there.')).toBeInTheDocument()
    expect(within(translationSection).getByText('Hallo zusammen.')).toBeInTheDocument()
    expect(
      within(translationSection).getByRole('link', {
        name: 'Open text translator for Hello there.',
      }),
    ).toHaveAttribute(
      'href',
      `/text/english-german?text=${encodeURIComponent('Hello there.')}`,
    )

    const entry = screen
      .getByRole('link', { name: 'Open lookup for Haus' })
      .closest('li') as HTMLElement
    await userEvent.setup().click(
      within(entry).getByRole('link', { name: 'Open lookup for Haus' }),
    )
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/translate/german-english/Haus'),
    )
  })

  it('opens a fresh lookup request rather than reusing the history record', async () => {
    await recordLookupHistory(
      { term: 'Haus', language: 'de', pair: { source: 'de', target: 'en' } },
      1_000,
    )
    const fixture = JSON.parse(
      JSON.stringify(getLexicalFixture('de-gehen')),
    ) as ReturnType<typeof getLexicalFixture>
    fixture.title = 'Haus'
    const getEntry = vi.fn(async () => fixture)
    const providers = createMockProviders({ lexical: { getEntry } })
    renderApp({ initialEntries: ['/recent'], providers })

    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('link', { name: 'Open lookup for Haus' }),
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'Haus' })).toBeInTheDocument()
    expect(getEntry).toHaveBeenCalledWith('Haus', 'de', expect.any(AbortSignal))
  })

  it('deletes one history entry and keeps saved words and translations', async () => {
    await seedHistory()
    await saveItemLocally(SNAPSHOT, 1_000)
    renderApp({ initialEntries: ['/recent'] })
    const user = userEvent.setup()

    await user.click(
      await screen.findByRole('button', { name: 'Delete dictionary lookup for Haus' }),
    )
    expect(
      await screen.findByText('Deleted dictionary lookup “Haus” from history.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Haus', { selector: '.history-entry__title' })).not.toBeInTheDocument()
    expect(await listLookupHistory()).toHaveLength(1)
    expect(screen.getByText(/text translation stored/)).toBeInTheDocument()
  })

  it('requires explicit confirmation before clearing all history and preserves other local data', async () => {
    await seedHistory()
    await saveItemLocally(SNAPSHOT, 1_000)
    renderApp({ initialEntries: ['/recent'] })
    const user = userEvent.setup()

    const trigger = await screen.findByRole('button', { name: 'Clear all history' })
    await user.click(trigger)
    expect(
      screen.getByText(/Delete all 2 dictionary lookups and 1 text translation from this browser\? Saved words, collections, preferences and cached responses are kept\. This cannot be undone\./),
    ).toBeInTheDocument()
    expect(await listLookupHistory()).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await listLookupHistory()).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Confirm clear history' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear all history' }))
    await user.click(screen.getByRole('button', { name: 'Confirm clear history' }))
    expect(
      await screen.findByText(/Cleared history: removed 2 dictionary lookups and 1 text translation\. Saved words, collections, preferences and cached responses were kept\./),
    ).toBeInTheDocument()
    expect(await listLookupHistory()).toEqual([])
    expect(await listSavedItems()).toHaveLength(1)
    expect(screen.getByText(/0 dictionary lookups and 0 text translations stored/)).toBeInTheDocument()
  })

  it('shows an empty state for a new browser', async () => {
    renderApp({ initialEntries: ['/recent'] })
    expect(await screen.findByText('No history yet')).toBeInTheDocument()
    expect(screen.getByText(/No successful dictionary lookups recorded yet/)).toBeInTheDocument()
    expect(screen.getByText(/No successful text translations recorded yet/)).toBeInTheDocument()
  })
})
