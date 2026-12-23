import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteOpenLexDatabase } from '../../lib/db/database'
import {
  getLexicalFixture,
  makeArabicEntry,
} from '../../test/lexicalFixtures'
import {
  createMockProviders,
  renderApp,
} from '../../test/providers'

describe('foundation routes with the dictionary connected', () => {
  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await deleteOpenLexDatabase()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders the honest home page and submits a lookup to the dictionary route', async () => {
    const user = userEvent.setup()
    const providers = createMockProviders({
      lexical: {
        getEntry: vi.fn(async () => getLexicalFixture('de-gehen')),
      },
    })
    const { router } = renderApp({ initialEntries: ['/'], providers })

    expect(
      screen.getByRole('heading', { level: 1, name: 'Welcome to OpenLex' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Dictionary, verb tables, text translation and phrasebook available'),
    ).toBeInTheDocument()

    const heading = screen.getByRole('heading', { name: 'Look up a word' })
    const homeSearch = heading.closest('section')
    expect(homeSearch).not.toBeNull()
    if (!homeSearch) return

    await user.selectOptions(
      within(homeSearch).getByLabelText('Source language'),
      'de',
    )
    await user.selectOptions(
      within(homeSearch).getByLabelText('Target language'),
      'en',
    )
    const input = within(homeSearch).getByLabelText('Word or phrase to look up')
    await user.type(input, 'gehen')
    await user.click(within(homeSearch).getByRole('button', { name: 'Look up' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'gehen' }),
    ).toBeInTheDocument()
    expect(screen.getByText('English dictionary meanings')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/translate/german-english/gehen')
  })

  it('renders a not-found page for unknown routes', () => {
    renderApp({ initialEntries: ['/does-not-exist'] })

    expect(
      screen.getByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument()
    expect(screen.getByText('There is no page at this address')).toBeInTheDocument()
  })

  it('rejects an unknown language pair route without inventing an entry', () => {
    renderApp({ initialEntries: ['/translate/german-german/Haus'] })

    expect(
      screen.getByRole('heading', { level: 1, name: 'Language pair not found' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/german-german/)).toBeInTheDocument()
  })

  it('renders the live text translation workspace for a registered pair route', () => {
    renderApp({ initialEntries: ['/text/french-german'] })

    expect(
      screen.getByRole('heading', { level: 1, name: 'Text translation' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Not connected yet')).not.toBeInTheDocument()
    const workspace = within(screen.getByRole('main'))
    expect(workspace.getByLabelText('Source language')).toHaveValue('fr')
    expect(workspace.getByLabelText('Target language')).toHaveValue('de')
    expect(workspace.getByLabelText('Text to translate')).toBeInTheDocument()
  })

  it('shows a persistent warning and remains usable when IndexedDB is unavailable', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('indexedDB', undefined)
    try {
      renderApp({ initialEntries: ['/'] })

      expect(
        await screen.findByText('Browser storage unavailable'),
      ).toBeInTheDocument()
      expect(screen.getByText(/work in memory only for this visit and will disappear on\s+reload/)).toBeInTheDocument()
      expect(
        screen.getByRole('heading', { level: 1, name: 'Welcome to OpenLex' }),
      ).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /Appearance/ }))
      await user.click(screen.getByRole('radio', { name: 'Dark' }))
      expect(document.documentElement.dataset.theme).toBe('dark')
      expect(screen.getByText('Browser storage unavailable')).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
      document.documentElement.removeAttribute('data-theme')
      document.documentElement.removeAttribute('data-text-size')
    }
  })

  it('renders right-to-left entries with language and direction metadata', async () => {
    const providers = createMockProviders({
      lexical: {
        getEntry: vi.fn(async () => makeArabicEntry()),
      },
    })
    renderApp({
      initialEntries: ['/translate/arabic-english/كتاب'],
      providers,
    })

    const term = await screen.findByRole('heading', { level: 1, name: 'كتاب' })
    expect(term).toHaveAttribute('lang', 'ar')
    expect(term).toHaveAttribute('dir', 'rtl')
    expect((await screen.findAllByText('book')).length).toBeGreaterThan(0)
    expect(screen.getByRole('region', { name: 'Declension table 1 for كتاب' })).toHaveAttribute(
      'tabindex',
      '0',
    )
  })
})
