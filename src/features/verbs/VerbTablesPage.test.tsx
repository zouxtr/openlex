import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/api/errors'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../../lib/db/database'
import { parseLexicalEntry, type NormalizedLexicalEntry } from '../../lib/lexical/models'
import { getLexicalFixture, makeArabicEntry } from '../../test/lexicalFixtures'
import { createMockProviders, renderApp } from '../../test/providers'

function cloneEntry(
  entry: NormalizedLexicalEntry,
  mutate: (copy: NormalizedLexicalEntry) => void,
): NormalizedLexicalEntry {
  const copy = JSON.parse(JSON.stringify(entry)) as NormalizedLexicalEntry
  mutate(copy)
  return parseLexicalEntry(copy)
}

describe('verb tables route', () => {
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

  it('offers a language chooser and a lookup form without fetching data', () => {
    const getEntry = vi.fn(async () => getLexicalFixture('de-gehen'))
    renderApp({
      initialEntries: ['/verb-tables'],
      providers: createMockProviders({ lexical: { getEntry } }),
    })

    expect(screen.getByRole('heading', { level: 1, name: 'Verb tables' })).toBeInTheDocument()
    expect(screen.getByLabelText('Verb language')).toHaveValue('en')
    expect(screen.getByLabelText('Verb or inflected form')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Choose a language' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'German' })).toHaveAttribute(
      'href',
      '/verb-tables/german',
    )
    expect(getEntry).not.toHaveBeenCalled()
  })

  it('searches and displays normalized conjugation tables with attribution', async () => {
    const user = userEvent.setup()
    const entry = getLexicalFixture('de-gehen')
    const getEntry = vi.fn(async () => entry)
    const { router } = renderApp({
      initialEntries: ['/verb-tables/german'],
      providers: createMockProviders({ lexical: { getEntry } }),
    })

    await user.type(screen.getByLabelText('Verb or inflected form'), 'gehen')
    await user.click(screen.getByRole('button', { name: 'Open verb tables' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/verb-tables/german/gehen')
    })
    expect(getEntry).toHaveBeenCalledWith('gehen', 'de', expect.any(AbortSignal))
    expect(
      await screen.findByRole('heading', { level: 2, name: 'gehen' }),
    ).toBeInTheDocument()

    const conjugationHeading = await screen.findByRole('heading', {
      level: 3,
      name: 'Conjugation',
    })
    expect(conjugationHeading).toBeInTheDocument()
    const region = screen.getByRole('region', {
      name: 'Conjugation table 1 for gehen',
    })
    expect(region).toHaveAttribute('tabindex', '0')
    const table = within(region).getByRole('table')
    expect(table).toHaveAttribute('lang', 'de')
    expect(table).toHaveAttribute('dir', 'ltr')
    expect(within(table).getAllByRole('rowheader').length).toBeGreaterThan(0)
    expect(
      within(table).getByRole('rowheader', { name: 'infinitive' }),
    ).toBeInTheDocument()
    expect(within(table).getByText('gehen')).toBeInTheDocument()

    expect(
      screen.getByRole('link', { name: /the Wiktionary entry/ }),
    ).toHaveAttribute('href', entry.source.url)
    expect(screen.getByText(/revision 93122342/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open gehen in the dictionary/ })).toHaveAttribute(
      'href',
      '/translate/german-english/gehen',
    )
  })

  it('changes language while preserving the requested verb', async () => {
    const user = userEvent.setup()
    const entry = getLexicalFixture('de-gehen')
    const getEntry = vi.fn(async () => entry)
    const { router } = renderApp({
      initialEntries: ['/verb-tables/german/gehen'],
      providers: createMockProviders({ lexical: { getEntry } }),
    })

    await screen.findByRole('heading', { level: 2, name: 'gehen' })
    await user.selectOptions(screen.getByLabelText('Verb language'), 'fr')

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/verb-tables/french/gehen')
    })
    expect(getEntry).toHaveBeenLastCalledWith('gehen', 'fr', expect.any(AbortSignal))
  })

  it('surfaces a form-of entry, links to its lemma and explains a missing table', async () => {
    const entry = getLexicalFixture('de-geht')
    const providers = createMockProviders({
      lexical: { getEntry: vi.fn(async () => entry) },
    })
    renderApp({
      initialEntries: ['/verb-tables/german/geht'],
      providers,
    })

    expect(await screen.findByText('Form of a verb or word')).toBeInTheDocument()
    const lemmaLink = screen.getByRole('link', { name: 'gehen' })
    expect(lemmaLink).toHaveAttribute('href', '/verb-tables/german/gehen')
    expect(
      screen.getByText(/No inflection tables found for “geht”/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('does not invent forms for an entry with no tables and keeps the source link', async () => {
    const entry = cloneEntry(getLexicalFixture('de-gehen'), (copy) => {
      copy.title = 'laufen'
      copy.source.pageTitle = 'laufen'
      copy.source.url = 'https://en.wiktionary.org/wiki/laufen'
      copy.inflections = []
    })
    renderApp({
      initialEntries: ['/verb-tables/german/laufen'],
      providers: createMockProviders({
        lexical: { getEntry: vi.fn(async () => entry) },
      }),
    })

    expect(
      await screen.findByText(/No inflection tables found for “laufen”/),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/No forms are invented here/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'original Wiktionary source entry' })).toHaveAttribute(
      'href',
      entry.source.url,
    )
  })

  it('renders right-to-left declension tables in a focusable scrolling region', async () => {
    const entry = makeArabicEntry()
    renderApp({
      initialEntries: ['/verb-tables/arabic/كتاب'],
      providers: createMockProviders({
        lexical: { getEntry: vi.fn(async () => entry) },
      }),
    })

    const title = await screen.findByRole('heading', { level: 2, name: 'كتاب' })
    expect(title).toHaveAttribute('lang', 'ar')
    expect(title).toHaveAttribute('dir', 'rtl')
    const region = await screen.findByRole('region', {
      name: 'Declension table 1 for كتاب',
    })
    expect(region).toHaveAttribute('tabindex', '0')
    expect(region).toHaveAttribute('dir', 'rtl')
    const table = within(region).getByRole('table')
    expect(table).toHaveAttribute('lang', 'ar')
    expect(table).toHaveAttribute('dir', 'rtl')
    expect(
      within(table).getByRole('columnheader', { name: 'singular' }),
    ).toBeInTheDocument()
    expect(
      within(table).getByRole('columnheader', { name: 'plural' }),
    ).toBeInTheDocument()
    expect(within(table).getByText('كتب')).toBeInTheDocument()
  })

  it('shows a missing-entry explanation with search and recovery actions', async () => {
    const getEntry = vi.fn(async () => {
      throw new ApiError('not-found', 'missing', { provider: 'mock' })
    })
    renderApp({
      initialEntries: ['/verb-tables/german/Unbekannt'],
      providers: createMockProviders({ lexical: { getEntry } }),
    })

    expect(await screen.findByText('No dictionary entry found')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Unbekannt' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Search Wiktionary' })).toHaveAttribute(
      'href',
      expect.stringContaining('en.wiktionary.org/w/index.php?search=Unbekannt'),
    )
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })
})
