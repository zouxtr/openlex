import { createContext, useContext, type ReactNode } from 'react'
import {
  getRuntimeApiProviders,
  type ApiProviders,
} from '../lib/api/runtime'

const ApiProvidersContext = createContext<ApiProviders | null>(null)

export function ApiProvidersProvider({
  providers,
  children,
}: {
  providers: ApiProviders
  children: ReactNode
}) {
  return (
    <ApiProvidersContext.Provider value={providers}>
      {children}
    </ApiProvidersContext.Provider>
  )
}

export function useApiProviders(): ApiProviders {
  return useContext(ApiProvidersContext) ?? getRuntimeApiProviders()
}
