import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  RouterProvider,
  createMemoryRouter,
} from 'react-router-dom'
import { ApiProvidersProvider } from '../app/ProviderContext'
import { PreferencesProvider } from '../app/PreferencesProvider'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../lib/db/database'
import { createMockProviders } from '../test/providers'
import { SearchForm } from './SearchForm'

function renderSearch(providers = createMockProviders()) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <SearchForm variant="home" /> },
      { path: '/translate/:pair/:term', element: <div>Entry destination</div> },
    ],
    { initialEntries: ['/'] },
  )
  render(
    <ApiProvidersProvider providers={providers}>
      <PreferencesProvider>
        <RouterProvider router={router} />
      </PreferencesProvider>
    </ApiProvidersProvider>,
  )
  return { router, providers }
}

describe('SearchForm suggestions', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('shows debounced source-language suggestions and supports keyboard selection', async () => {
    const user = userEvent.setup()
    const getSuggestions = vi.fn(async () => ['Haus', 'haust', 'Häuser'])
    const providers = createMockProviders({ lexical: { getSuggestions } })
    const { router } = renderSearch(providers)

    const input = screen.getByRole('combobox', { name: 'Word or phrase to look up' })
    await user.type(input, 'Hau')

    const option = await screen.findByRole('option', { name: 'Haus' })
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(getSuggestions).toHaveBeenCalledWith('Hau', 'en', expect.any(AbortSignal))
    expect(screen.getByRole('listbox', { name: 'Dictionary suggestions in English' })).toBeInTheDocument()

    await user.keyboard('{ArrowDown}')
    expect(option).toHaveAttribute('aria-selected', 'true')
    expect(input).toHaveAttribute('aria-activedescendant', option.id)

    await user.keyboard('{Enter}')
    expect(await screen.findByText('Entry destination')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/translate/english-german/Haus')
  })

  it('closes suggestions with Escape and reopens them with the arrow keys', async () => {
    const user = userEvent.setup()
    const providers = createMockProviders({
      lexical: { getSuggestions: vi.fn(async () => ['Haus', 'haust']) },
    })
    renderSearch(providers)

    const input = screen.getByRole('combobox', { name: 'Word or phrase to look up' })
    await user.type(input, 'Hau')
    await screen.findByRole('option', { name: 'Haus' })

    await user.keyboard('{Escape}')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('option', { name: 'Haus' })).not.toBeInTheDocument()

    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('option', { name: 'Haus' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })
})

describe('SearchForm pair switching', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('preserves an active term while changing source, target or swapping pairs', async () => {
    const user = userEvent.setup()
    const router = createMemoryRouter(
      [{ path: '/translate/:pair/:term', element: <SearchForm variant="home" /> }],
      { initialEntries: ['/translate/english-german/Haus'] },
    )
    render(
      <ApiProvidersProvider providers={createMockProviders()}>
        <PreferencesProvider>
          <RouterProvider router={router} />
        </PreferencesProvider>
      </ApiProvidersProvider>,
    )

    await user.selectOptions(screen.getByLabelText('Target language'), 'fr')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/translate/english-french/Haus')
    })

    await user.selectOptions(screen.getByLabelText('Source language'), 'de')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/translate/german-french/Haus')
    })

    await user.click(screen.getByRole('button', { name: 'Swap languages' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/translate/french-german/Haus')
    })
  })
})
