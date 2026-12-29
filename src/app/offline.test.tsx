import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import { deleteOpenLexDatabase } from '../lib/db/database'
import { renderApp } from '../test/providers'

describe('offline status shell', () => {
  const originalOnline = navigator.onLine

  afterEach(async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnline })
    await deleteOpenLexDatabase()
    vi.restoreAllMocks()
  })

  it('shows a truthful offline banner while offline and removes it on reconnect', async () => {
    await deleteOpenLexDatabase()
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
    renderApp({ initialEntries: ['/'] })

    expect(screen.queryByText('You are offline')).not.toBeInTheDocument()
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })
    expect(await screen.findByText('You are offline')).toBeInTheDocument()
    expect(
      screen.getByText(/Previously cached dictionary entries and translations can still be read/),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Live lookups, suggestions and uncached translations need a connection/),
    ).toBeInTheDocument()

    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByText('You are offline')).not.toBeInTheDocument()
  })
})
