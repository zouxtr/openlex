import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createBackup, serializeBackup } from '../../lib/db/backup'
import { createCollection, listCollections } from '../../lib/db/collections'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../../lib/db/database'
import { listLookupHistory, recordLookupHistory } from '../../lib/db/lookupHistory'
import { resetMemoryStorage } from '../../lib/db/memoryStorage'
import { loadPreferences, savePreferences } from '../../lib/db/preferences'
import { loadLocalProfile, saveLocalProfile } from '../../lib/db/profile'
import { loadCustomProviderConfig, saveCustomProviderConfig } from '../../lib/db/providerSettings'
import { getApiCacheCount, putCachedResponse } from '../../lib/db/responseCache'
import {
  listSavedItems,
  saveItemLocally,
  updateSavedItem,
} from '../../lib/db/savedItems'
import type { SavedItemSnapshot } from '../../lib/db/schema'
import { saveTranslationHistory } from '../../lib/db/translationHistory'
import { renderApp } from '../../test/providers'

const SENSE: SavedItemSnapshot = {
  kind: 'sense',
  term: 'Haus',
  language: 'de',
  pair: { source: 'de', target: 'en' },
  partOfSpeech: 'Noun',
  senseId: 'sense-1',
  text: 'house; building',
  translation: 'home',
  labels: ['architecture'],
  sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Haus&oldid=123',
}

const EXAMPLE: SavedItemSnapshot = {
  kind: 'example',
  term: 'Haus',
  language: 'de',
  pair: { source: 'de', target: 'en' },
  partOfSpeech: 'Noun',
  senseId: 'sense-1-example-1',
  text: 'Das Haus ist groß.',
  translation: 'The house is big.',
  labels: [],
  sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Haus&oldid=123',
}

const PHRASE: SavedItemSnapshot = {
  kind: 'phrase',
  term: 'Hello.',
  language: 'en',
  pair: { source: 'en', target: 'de' },
  text: 'Hello.',
  translation: 'Hallo.',
  labels: ['phrasebook'],
  sourceUrl: 'https://github.com/zouxtr/openlex',
}

async function findItemList() {
  return (await screen.findByRole('heading', { name: 'Saved words' })).closest(
    'section',
  ) as HTMLElement
}

async function seedLibrary() {
  await saveLocalProfile({ displayName: 'Ada' }, 1_000)
  const travel = await createCollection({ name: 'Travel' }, 1_000)
  const sense = await saveItemLocally(SENSE, 2_000)
  const example = await saveItemLocally(EXAMPLE, 3_000)
  await updateSavedItem(
    sense.record.id,
    {
      favorite: true,
      tags: ['irregular', 'travel'],
      note: 'Remember the plural.',
      collectionId: travel.id,
    },
    4_000,
  )
  return { travel, sense, example }
}

const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')

describe('Saved library page', () => {
  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await deleteOpenLexDatabase()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    if (originalCreateObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL)
    } else {
      Reflect.deleteProperty(URL, 'createObjectURL')
    }
    if (originalRevokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL)
    } else {
      Reflect.deleteProperty(URL, 'revokeObjectURL')
    }
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.removeAttribute('data-text-size')
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
    resetMemoryStorage()
  })

  it('shows normalized language, sense, example and translation snapshots with fresh lookup links', async () => {
    const { travel } = await seedLibrary()
    await saveItemLocally(PHRASE, 5_000)
    const phrase = (await listSavedItems()).find((item) => item.kind === 'phrase')!
    await updateSavedItem(phrase.id, { collectionId: travel.id }, 6_000)

    renderApp({ initialEntries: ['/saved'] })

    expect(
      screen.getByRole('heading', { level: 1, name: 'Saved library' }),
    ).toBeInTheDocument()
    expect(await screen.findByText(/Local profile:/)).toHaveTextContent(
      'Local profile: Ada — shown only in this browser.',
    )
    expect(screen.getByRole('link', { name: 'Edit local profile' })).toHaveAttribute(
      'href',
      '#local-profile',
    )

    const list = await findItemList()
    expect(within(list).getByText(/Showing 3 of 3 saved words/)).toBeInTheDocument()

    const senseHeading = within(list).getByRole('heading', { level: 3, name: /Haus Sense/ })
    const senseCard = senseHeading.closest('article') as HTMLElement
    expect(within(senseCard).getByText('Haus')).toHaveAttribute('lang', 'de')
    expect(within(senseCard).getByText('Haus')).toHaveAttribute('dir', 'ltr')
    expect(within(senseCard).getByText('German')).toBeInTheDocument()
    expect(within(senseCard).getByText('English')).toBeInTheDocument()
    expect(within(senseCard).getByText('Noun')).toBeInTheDocument()
    expect(within(senseCard).getByText('house; building')).toBeInTheDocument()
    expect(within(senseCard).getByText('home')).toHaveAttribute('lang', 'en')
    expect(within(senseCard).getByText('#irregular')).toBeInTheDocument()
    expect(within(senseCard).getByText('Remember the plural.')).toBeInTheDocument()
    expect(
      within(senseCard).getByRole('link', { name: 'Open fresh lookup for Haus' }),
    ).toHaveAttribute('href', '/translate/german-english/Haus')
    expect(within(senseCard).getByRole('link', { name: 'Source for Haus' })).toHaveAttribute(
      'href',
      SENSE.sourceUrl,
    )

    const exampleHeading = within(list).getByRole('heading', {
      level: 3,
      name: /Haus Example/,
    })
    const exampleCard = exampleHeading.closest('article') as HTMLElement
    expect(within(exampleCard).getByText('Das Haus ist groß.')).toHaveAttribute('lang', 'de')
    expect(within(exampleCard).getByText('The house is big.')).toHaveAttribute('lang', 'en')
    expect(within(exampleCard).getByText('Translation')).toBeInTheDocument()

    const phraseHeading = within(list).getByRole('heading', {
      level: 3,
      name: /Hello\. Phrase/,
    })
    const phraseCard = phraseHeading.closest('article') as HTMLElement
    expect(within(phraseHeading).getByText('Hello.')).toHaveAttribute('lang', 'en')
    expect(phraseCard.querySelector('.saved-item__text')).toHaveTextContent('Hello.')
    expect(phraseCard.querySelector('.saved-item__text')).toHaveAttribute('lang', 'en')
    expect(within(phraseCard).getByText('Machine translation')).toBeInTheDocument()
    expect(within(phraseCard).getByText('Hallo.')).toHaveAttribute('lang', 'de')
    const collectionsSection = screen
      .getByRole('heading', { name: 'Collections' })
      .closest('section') as HTMLElement
    const travelRow = within(collectionsSection).getByText('Travel').closest('li') as HTMLElement
    expect(within(travelRow).getByText('2 saved words')).toBeInTheDocument()
    expect(travel.name).toBe('Travel')
  })

  it('filters by query, kind, collection, tag and favorite, then clears filters', async () => {
    const { travel } = await seedLibrary()
    const user = userEvent.setup()
    renderApp({ initialEntries: ['/saved'] })
    const list = await findItemList()
    expect(await within(list).findByText(/Showing 2 of 2 saved words/)).toBeInTheDocument()

    const search = within(list).getByRole('searchbox', { name: 'Filter saved words' })
    await user.type(search, 'plural')
    expect(within(list).getByText(/Showing 1 of 2 saved words/)).toBeInTheDocument()
    expect(within(list).queryByText('Das Haus ist groß.')).not.toBeInTheDocument()

    await user.clear(search)
    await user.selectOptions(within(list).getByLabelText('Kind'), 'example')
    expect(within(list).getByText(/Showing 1 of 2 saved words/)).toBeInTheDocument()
    expect(within(list).getByText('Das Haus ist groß.')).toBeInTheDocument()

    await user.selectOptions(within(list).getByLabelText('Collection'), travel.id)
    expect(within(list).getByText('No saved words match these filters.')).toBeInTheDocument()

    await user.click(within(list).getByRole('button', { name: 'Clear filters' }))
    await user.selectOptions(within(list).getByLabelText('Tag'), 'travel')
    expect(within(list).getByText(/Showing 1 of 2 saved words/)).toBeInTheDocument()
    await user.click(within(list).getByRole('button', { name: 'Clear filters' }))
    await user.click(within(list).getByLabelText('Favorites only'))
    expect(within(list).getByText(/Showing 1 of 2 saved words/)).toBeInTheDocument()
    expect(within(list).getByText('Remember the plural.')).toBeInTheDocument()
  })

  it('creates, renames and deletes collections and edits saved items with confirmation', async () => {
    await saveLocalProfile({ displayName: 'Ada' }, 1_000)
    await saveItemLocally(SENSE, 2_000)
    renderApp({ initialEntries: ['/saved'] })
    const user = userEvent.setup()
    const list = await findItemList()
    await within(list).findByText(/Showing 1 of 1 saved word/)

    const collectionsSection = screen
      .getByRole('heading', { name: 'Collections' })
      .closest('section') as HTMLElement
    await user.type(within(collectionsSection).getByLabelText('New collection name'), 'Travel')
    await user.click(within(collectionsSection).getByRole('button', { name: 'Create collection' }))
    expect(await screen.findByText('Collection “Travel” created.')).toBeInTheDocument()
    expect((await listCollections())[0]!.name).toBe('Travel')

    const collectionRow = within(collectionsSection).getByText('Travel').closest('li') as HTMLElement
    await user.click(within(collectionRow).getByRole('button', { name: 'Rename' }))
    const nameInput = within(collectionRow).getByLabelText('Collection name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Work')
    await user.click(within(collectionRow).getByRole('button', { name: 'Save name' }))
    expect(await screen.findByText('Collection renamed to “Work”.')).toBeInTheDocument()
    expect((await listCollections())[0]!.name).toBe('Work')

    const card = within(list)
      .getByRole('heading', { level: 3, name: /Haus Sense/ })
      .closest('article') as HTMLElement
    await user.click(within(card).getByRole('button', { name: 'Edit saved word: Haus' }))
    await user.type(within(card).getByLabelText('Note'), 'Plural is Häuser.')
    await user.type(within(card).getByLabelText('Tags (comma separated)'), 'plural, irregular')
    await user.selectOptions(within(card).getByLabelText('Collection'), 'Work')
    await user.click(within(card).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Saved edits for “Haus”.')).toBeInTheDocument()
    const stored = await listSavedItems()
    const workCollection = (await listCollections())[0]!
    expect(stored[0]).toMatchObject({
      note: 'Plural is Häuser.',
      tags: ['plural', 'irregular'],
      collectionId: workCollection.id,
    })
    expect(await screen.findByText('1 saved word')).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Add favorite: Haus' }))
    expect(await screen.findByText('Marked “Haus” as a favorite.')).toBeInTheDocument()
    expect(
      await within(card).findByRole('button', { name: 'Remove favorite: Haus' }),
    ).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(card).getByRole('button', { name: 'Delete saved word: Haus' }))
    expect(
      screen.getByText(/Delete “Haus” \(sense\) from saved words\? This cannot be undone\./),
    ).toBeInTheDocument()
    expect(await listSavedItems()).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))
    expect(await screen.findByText('Deleted saved word “Haus”.')).toBeInTheDocument()
    expect(await screen.findByText('No saved words yet')).toBeInTheDocument()
    expect(await listSavedItems()).toEqual([])

    const collectionAfterRename = within(collectionsSection)
      .getByText('Work')
      .closest('li') as HTMLElement
    await user.click(
      within(collectionAfterRename).getByRole('button', {
        name: 'Delete collection: Work',
      }),
    )
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))
    expect(await screen.findByText('Collection “Work” deleted. Saved words were kept.')).toBeInTheDocument()
    expect(await listCollections()).toEqual([])
  })

  it('stores an optional local profile in this browser only', async () => {
    renderApp({ initialEntries: ['/saved'] })
    const user = userEvent.setup()
    expect(await screen.findByText(/No optional local profile is set/)).toBeInTheDocument()
    expect(await screen.findByText(/there is no sign-in, account/)).toBeInTheDocument()

    await user.type(await screen.findByLabelText('Display name'), '  Grace  ')
    await user.click(screen.getByRole('button', { name: 'Save local profile' }))
    expect(await screen.findByText('Local profile saved as “Grace”.')).toBeInTheDocument()
    expect((await loadLocalProfile())?.displayName).toBe('Grace')
    expect(screen.getByText(/Local profile:/)).toHaveTextContent('Grace')

    await user.click(screen.getByRole('button', { name: 'Remove profile' }))
    expect(screen.getByText(/Remove the local profile “Grace”\?/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirm remove profile' }))
    expect(await screen.findByText('Local profile removed from this browser.')).toBeInTheDocument()
    expect(await loadLocalProfile()).toBeNull()
  })

  it('exports version 3 backups, rejects malformed imports without changes, and reports conflicts', async () => {
    const { travel } = await seedLibrary()
    await savePreferences({
      theme: 'dark',
      textSize: 'large',
      pair: { source: 'fr', target: 'de' },
      railCollapsed: false,
    })
    await saveCustomProviderConfig({
      endpoint: 'https://translate.example/api',
      apiKey: 'ui-secret-key',
    })
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:openlex-backup')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectURL,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectURL,
    })
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    renderApp({ initialEntries: ['/saved'] })
    const user = userEvent.setup()
    await screen.findByText(/Local profile:/)

    await user.click(screen.getByRole('button', { name: 'Export JSON backup' }))
    expect(
      await screen.findByText(/Exported openlex-backup-\d{4}-\d{2}-\d{2}\.json \(backup format version 3\)/),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/only user-owned records and normalized lexical snapshots; cached responses and custom provider endpoints or API keys are excluded/),
    ).toBeInTheDocument()
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    const blob = createObjectURL.mock.calls[0]![0]
    expect(blob.type).toContain('application/json')
    expect(clickSpy).toHaveBeenCalledTimes(1)

    const fileInput = screen.getByLabelText('Backup JSON file') as HTMLInputElement
    await user.upload(
      fileInput,
      new File(['{not valid json'], 'broken.json', { type: 'application/json' }),
    )
    await user.click(screen.getByRole('button', { name: 'Import backup' }))
    expect(
      await screen.findByText(/Existing local data was left unchanged\./),
    ).toBeInTheDocument()
    expect(await listSavedItems()).toHaveLength(2)
    expect((await loadLocalProfile())?.displayName).toBe('Ada')
    expect((await loadPreferences()).theme).toBe('dark')

    const incomingSaved = {
      ...(await listSavedItems())[0]!,
      note: 'Incoming note should be skipped',
      collectionId: 'collection-imported',
    }
    const backup = createBackup({
      preferences: {
        theme: 'light',
        textSize: 'small',
        pair: { source: 'es', target: 'it' },
        railCollapsed: true,
        dailyGoal: 30,
      },
      profile: { version: 1, displayName: 'Backup profile', updatedAt: 9_000 },
      collections: [
        {
          id: 'collection-imported',
          name: 'Imported',
          createdAt: 9_000,
          updatedAt: 9_000,
        },
      ],
      savedItems: [incomingSaved],
      lookupHistory: [],
      translationHistory: [],
    }, '2026-12-20T00:00:00.000Z')
    await user.upload(
      fileInput,
      new File([serializeBackup(backup)], 'backup.json', { type: 'application/json' }),
    )
    await user.click(screen.getByRole('button', { name: 'Import backup' }))
    expect(
      await screen.findByText(
        /Imported backup: added 1, replaced 0 and skipped 1 conflicting record\. Existing records were kept on conflict\./,
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Import report')).toBeInTheDocument()
    expect(screen.getByText(/Collections: 1 added, 0 replaced, 0 skipped\./)).toBeInTheDocument()
    expect(screen.getByText(/Saved words: 0 added, 0 replaced, 1 skipped\./)).toBeInTheDocument()
    expect((await loadLocalProfile())?.displayName).toBe('Backup profile')
    expect((await listSavedItems()).find((item) => item.id === incomingSaved.id)?.note).not.toBe(
      'Incoming note should be skipped',
    )
    expect((await listCollections()).map((entry) => entry.name)).toContain('Imported')
    expect(travel.name).toBe('Travel')
  })

  it('asks for confirmation and separates clear history, clear cache and clear all local data', async () => {
    await seedLibrary()
    await savePreferences({
      theme: 'dark',
      textSize: 'large',
      pair: { source: 'fr', target: 'de' },
      railCollapsed: false,
    })
    await recordLookupHistory(
      { term: 'Haus', language: 'de', pair: { source: 'de', target: 'en' } },
      1_000,
    )
    await saveTranslationHistory(
      {
        pair: { source: 'en', target: 'de' },
        sourceText: 'Hello.',
        translatedText: 'Hallo.',
        providerId: 'mymemory',
        providerLabel: 'MyMemory',
        providerAttributionName: 'MyMemory',
        chunkCount: 1,
        cachedChunks: 0,
        providerChunks: 1,
        sourceCharacters: 6,
        providerCharacters: 6,
      },
      1_000,
    )
    await putCachedResponse(
      {
        provider: 'wiktionary',
        category: 'entry',
        sourceLanguage: 'de',
        input: 'Haus',
      },
      { title: 'Haus' },
      { now: 1_000 },
    )
    await saveCustomProviderConfig({
      endpoint: 'https://translate.example/api',
      apiKey: 'must-be-cleared',
    })

    renderApp({ initialEntries: ['/saved'] })
    const user = userEvent.setup()
    const dataSection = (await screen.findByRole('heading', {
      name: 'Profile, backup and local data',
    })).closest('section') as HTMLElement
    const summary = await within(dataSection).findByLabelText('Stored local data counts')

    await user.click(within(dataSection).getByRole('button', { name: 'Clear history' }))
    expect(
      within(dataSection).getByText(
        /Delete 1 dictionary lookup and 1 text translation entry from this browser\? Saved words, collections, preferences and cached responses are kept\. This cannot be undone\./,
      ),
    ).toBeInTheDocument()
    expect(await listLookupHistory()).toHaveLength(1)
    await user.click(within(dataSection).getByRole('button', { name: 'Confirm clear history' }))
    expect(
      await within(dataSection).findByText(
        /Cleared history: removed 1 dictionary lookup and 1 text translation entry\. Saved words, collections, preferences and cached responses were kept\./,
      ),
    ).toBeInTheDocument()
    expect(await listLookupHistory()).toEqual([])
    expect(await listSavedItems()).toHaveLength(2)
    expect(await getApiCacheCount()).toBe(1)

    await user.click(within(dataSection).getByRole('button', { name: 'Clear cache' }))
    expect(
      within(dataSection).getByText(
        /Delete 1 cached dictionary or translation response from this browser\? Saved words, collections, history and preferences are kept\. This cannot be undone\./,
      ),
    ).toBeInTheDocument()
    await user.click(within(dataSection).getByRole('button', { name: 'Confirm clear cache' }))
    expect(
      await within(dataSection).findByText(
        /Cleared response cache: removed 1 cached response\. Saved words, collections, history and preferences were kept\./,
      ),
    ).toBeInTheDocument()
    expect(await getApiCacheCount()).toBe(0)
    expect(await listSavedItems()).toHaveLength(2)

    await user.click(
      within(dataSection).getByRole('button', { name: 'Clear all local data' }),
    )
    expect(
      within(dataSection).getByText(
        /Delete everything OpenLex stores in this browser: preferences including appearance and language pair, optional local profile, saved words and snapshots, collections, trainer decks, cards and review history, lookup and text translation history, cached responses, and custom translation provider settings including any stored API key\. This cannot be undone\./,
      ),
    ).toBeInTheDocument()
    await user.click(
      within(dataSection).getByRole('button', { name: 'Confirm clear all local data' }),
    )
    expect(
      await within(dataSection).findByText(
        /Cleared all OpenLex local data in this browser, including preferences, profile, saved words, collections, trainer decks, cards and reviews, history, cached responses and custom provider settings\. Appearance and language pair were reset to defaults\./,
      ),
    ).toBeInTheDocument()
    expect(await listSavedItems()).toEqual([])
    expect(await listCollections()).toEqual([])
    expect(await loadLocalProfile()).toBeNull()
    expect(await loadPreferences()).toMatchObject({ theme: 'system', textSize: 'standard' })
    expect(await loadCustomProviderConfig()).toBeNull()
    expect(within(summary).getByText('Local profile').nextElementSibling).toHaveTextContent(
      'Not set',
    )
    expect(
      within(summary).getByText('Custom provider settings').nextElementSibling,
    ).toHaveTextContent('Not set')
  })

  it('remains usable in memory with a visible warning when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined)
    renderApp({ initialEntries: ['/saved'] })
    const user = userEvent.setup()
    expect(
      await screen.findByText('Browser storage unavailable'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/work in memory only for this visit and will disappear on\s+reload/),
    ).toBeInTheDocument()

    const collectionsSection = (await screen.findByRole('heading', {
      name: 'Collections',
    })).closest('section') as HTMLElement
    await user.type(within(collectionsSection).getByLabelText('New collection name'), 'Visit')
    await user.click(within(collectionsSection).getByRole('button', { name: 'Create collection' }))
    expect(await screen.findByText('Collection “Visit” created.')).toBeInTheDocument()
    expect(within(collectionsSection).getByText('Visit')).toBeInTheDocument()
    expect(await listCollections()).toHaveLength(1)
  })
})
