import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  getRuntimeApiProviders,
  loadConfiguredTranslationProvider,
  type ApiProviders,
} from '../lib/api/runtime'
import type { TranslationProvider } from '../lib/api/providers'

interface ApiProvidersContextValue {
  readonly providers: ApiProviders
  readonly setTranslationProvider: (provider: TranslationProvider) => void
}

const ApiProvidersContext = createContext<ApiProvidersContextValue | null>(null)

export function ApiProvidersProvider({
  providers: initialProviders,
  manageTranslationConfig = false,
  children,
}: {
  providers: ApiProviders
  manageTranslationConfig?: boolean
  children: ReactNode
}) {
  const [providers, setProviders] = useState<ApiProviders>(initialProviders)

  useEffect(() => {
    if (!manageTranslationConfig) return
    let cancelled = false
    void loadConfiguredTranslationProvider().then((provider) => {
      if (cancelled) return
      setProviders((current) => {
        if (
          current.translation.id === provider.id &&
          current.translation.cacheNamespace === provider.cacheNamespace
        ) {
          return current
        }
        return { ...current, translation: provider }
      })
    })
    return () => {
      cancelled = true
    }
  }, [manageTranslationConfig])

  const setTranslationProvider = useCallback((provider: TranslationProvider) => {
    setProviders((current) => ({ ...current, translation: provider }))
  }, [])

  const value = useMemo<ApiProvidersContextValue>(
    () => ({ providers, setTranslationProvider }),
    [providers, setTranslationProvider],
  )

  return (
    <ApiProvidersContext.Provider value={value}>{children}</ApiProvidersContext.Provider>
  )
}

export function useApiProviders(): ApiProviders {
  return useContext(ApiProvidersContext)?.providers ?? getRuntimeApiProviders()
}

export function useSetTranslationProvider(): (provider: TranslationProvider) => void {
  const context = useContext(ApiProvidersContext)
  return context?.setTranslationProvider ?? noopSetTranslationProvider
}

function noopSetTranslationProvider(): void {
  return
}
