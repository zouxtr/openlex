import { render } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryRouter,
  type InitialEntry,
} from 'react-router-dom'
import { vi } from 'vitest'
import { routes } from '../app/router'
import { ApiProvidersProvider } from '../app/ProviderContext'
import { PreferencesProvider } from '../app/PreferencesProvider'
import { PwaProvider } from '../app/PwaProvider'
import { createAppQueryClient } from '../app/queryClient'
import { ApiError } from '../lib/api/errors'
import type {
  LexicalProvider,
  TranslationProvider,
} from '../lib/api/providers'
import type { ApiProviders } from '../lib/api/runtime'

export interface MockProviderOverrides {
  readonly lexical?: Partial<LexicalProvider>
  readonly translation?: Partial<TranslationProvider>
}

export function createMockProviders(
  overrides: MockProviderOverrides = {},
): ApiProviders {
  const lexical: LexicalProvider = {
    id: 'mock-lexical',
    getEntry: vi.fn(async (term: string) => {
      throw new ApiError('not-found', `No mock dictionary entry for ${term}.`, {
        provider: 'mock-lexical',
      })
    }),
    getSuggestions: vi.fn(async () => []),
    getConjugation: vi.fn(async () => []),
    ...overrides.lexical,
  }

  const translation: TranslationProvider = {
    id: 'mock-translation',
    label: 'Mock Translate',
    attribution: {
      name: 'Mock Translation',
      url: 'https://example.test/translate',
      notice: 'Mock provider used for tests.',
    },
    limits: {
      maxRequestBytes: 500,
      note: 'Mock provider limits.',
    },
    translate: vi.fn(async () => 'mock translation'),
    ...overrides.translation,
  }

  return { lexical, translation }
}

export function renderApp({
  initialEntries = ['/'],
  providers = createMockProviders(),
}: {
  initialEntries?: InitialEntry[]
  providers?: ApiProviders
} = {}) {
  const queryClient = createAppQueryClient()
  const router = createMemoryRouter(routes, { initialEntries })
  const result = render(
    <QueryClientProvider client={queryClient}>
      <ApiProvidersProvider providers={providers}>
        <PreferencesProvider>
          <PwaProvider>
            <RouterProvider router={router} />
          </PwaProvider>
        </PreferencesProvider>
      </ApiProvidersProvider>
    </QueryClientProvider>,
  )
  return { ...result, router, queryClient, providers }
}
