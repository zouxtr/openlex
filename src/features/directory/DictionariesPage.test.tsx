import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../../lib/db/database'
import { listSupportedLanguagePairs } from '../../data/directory'
import { LANGUAGES } from '../../data/languages'
import { createMockProviders, renderApp } from '../../test/providers'

describe('dictionary pair directory', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('lists only supported distinct language pairs with coverage and limits', async () => {
    const user = userEvent.setup()
    const { container } = renderApp({
      initialEntries: ['/dictionaries'],
      providers: createMockProviders(),
    })

    expect(
      screen.getByRole('heading', { level: 1, name: 'Browse dictionaries' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Not connected yet')).not.toBeInTheDocument()

    const supportedPairs = listSupportedLanguagePairs()
    const englishSourcePairs = supportedPairs.filter((pair) => pair.source === 'en')
    const englishTargetOnlyPairs = supportedPairs.filter(
      (pair) => pair.source !== 'en' && pair.target === 'en',
    )
    const otherSources = new Set(
      supportedPairs
        .filter((pair) => pair.source !== 'en' && pair.target !== 'en')
        .map((pair) => pair.source),
    )
    expect(container.querySelectorAll('.pair-directory__link')).toHaveLength(
      englishSourcePairs.length + englishTargetOnlyPairs.length,
    )
    expect(container.querySelectorAll('details.pair-group')).toHaveLength(
      otherSources.size,
    )
    expect(screen.queryByRole('link', { name: /German → German/ })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: /Klingon/ }),
    ).not.toBeInTheDocument()

    expect(
      screen.getByRole('link', { name: 'German → English' }),
    ).toHaveAttribute('href', '/translate/german-english')
    const germanGroup = container.querySelector(
      'details[data-source-language="de"] > summary',
    )
    expect(germanGroup).not.toBeNull()
    if (!germanGroup) return
    await user.click(germanGroup)
    expect(
      screen.getByRole('link', { name: 'German → French' }),
    ).toHaveAttribute('href', '/translate/german-french')
    expect(screen.queryByRole('link', { name: /German → German/ })).not.toBeInTheDocument()
    const expectedGermanPairs = supportedPairs.filter(
      (pair) => pair.source === 'de' && pair.target !== 'en',
    )
    expect(
      container.querySelector('details.pair-group[open] .pair-directory__grid')
        ?.querySelectorAll('.pair-directory__link'),
    ).toHaveLength(expectedGermanPairs.length)
    expect(
      screen.getByRole('heading', { name: /English to other languages/ }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: /Other languages to English/ }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: /Pairs without English/ }),
    ).toBeInTheDocument()
    expect(screen.getAllByText(/Limits/).length).toBeGreaterThanOrEqual(3)
    expect(screen.getAllByText(/machine translation/i).length).toBeGreaterThan(0)
    expect(
      screen.getByText(new RegExp(`${supportedPairs.length} pairs are available`)),
    ).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`${LANGUAGES.length} registered languages`))).toBeInTheDocument()
  })

  it('preserves a term across pair links and reverse-pair links safely', async () => {
    const user = userEvent.setup()
    const { container, router } = renderApp({
      initialEntries: ['/dictionaries?term=Haus'],
      providers: createMockProviders(),
    })

    expect(
      screen.getByRole('link', { name: 'Open current pair for Haus' }),
    ).toHaveAttribute('href', '/translate/english-german/Haus')
    expect(
      screen.getByRole('link', { name: /Reverse pair: German → English/ }),
    ).toHaveAttribute('href', '/translate/german-english/Haus')
    expect(
      screen.queryByRole('link', { name: 'German → French: Haus' }),
    ).not.toBeInTheDocument()
    const germanSummary = container.querySelector(
      'details[data-source-language="de"] > summary',
    )
    expect(germanSummary).not.toBeNull()
    if (!germanSummary) return
    const user2 = userEvent.setup()
    await user2.click(germanSummary)
    expect(
      screen.getByRole('link', { name: 'German → French: Haus' }),
    ).toHaveAttribute('href', '/translate/german-french/Haus')

    await user.click(
      screen.getByRole('link', { name: /Reverse pair: German → English/ }),
    )
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/translate/german-english/Haus')
    })
  })

  it('updates pair links from the optional term field and can clear it', async () => {
    const user = userEvent.setup()
    const { router } = renderApp({
      initialEntries: ['/dictionaries'],
      providers: createMockProviders(),
    })

    const input = screen.getByLabelText('Term to preserve in pair links')
    await user.type(input, 'zur Verfügung')
    await user.click(screen.getByRole('button', { name: 'Update pair links' }))

    await waitFor(() => {
      expect(router.state.location.search).toBe('?term=zur+Verf%C3%BCgung')
    })
    expect(
      screen.getByRole('link', { name: /Reverse pair: German → English/ }),
    ).toHaveAttribute('href', '/translate/german-english/zur%20Verf%C3%BCgung')
    expect(
      screen.getByText(/Pair links currently preserve the term “zur Verfügung”/),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear term' }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('')
    })
    expect(
      screen.getByRole('link', { name: 'Reverse pair: German → English' }),
    ).toHaveAttribute('href', '/translate/german-english')
    expect(screen.queryByText(/Pair links currently preserve/)).not.toBeInTheDocument()
  })

  it('links from the current pair to verb tables without claiming every entry has tables', () => {
    const { container } = renderApp({
      initialEntries: ['/dictionaries'],
      providers: createMockProviders(),
    })
    const currentPair = container.querySelector('.request-summary')
    expect(currentPair).not.toBeNull()
    if (!currentPair) return
    expect(currentPair).toHaveTextContent('English → German')
    expect(
      screen.getByRole('link', { name: 'Verb tables in English' }),
    ).toHaveAttribute('href', '/verb-tables/english')
  })
})
