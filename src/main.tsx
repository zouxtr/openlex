import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createBrowserRouter } from 'react-router-dom'
import { ApiProvidersProvider } from './app/ProviderContext'
import { PreferencesProvider } from './app/PreferencesProvider'
import { PwaProvider } from './app/PwaProvider'
import { applyLegacyRedirect } from './app/legacyRedirect'
import { appQueryClient } from './app/queryClient'
import { routes } from './app/router'
import { getRuntimeApiProviders } from './lib/api/runtime'
import './styles/index.css'

applyLegacyRedirect()

const router = createBrowserRouter(routes)
const rootElement = document.getElementById('root')

if (!rootElement) throw new Error('Root element was not found')

const runtimeProviders = getRuntimeApiProviders()

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={appQueryClient}>
      <ApiProvidersProvider providers={runtimeProviders} manageTranslationConfig>
        <PreferencesProvider>
          <PwaProvider>
            <RouterProvider router={router} />
          </PwaProvider>
        </PreferencesProvider>
      </ApiProvidersProvider>
    </QueryClientProvider>
  </StrictMode>,
)
