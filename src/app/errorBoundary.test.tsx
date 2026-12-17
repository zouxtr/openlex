import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom'
import { AppErrorBoundary } from './AppErrorBoundary'
import { RouteErrorPage } from './RouteErrorPage'

function ThrowingPage(): never {
  throw new Error('private stack detail')
}

describe('error boundaries', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('replaces a crashing page with a recoverable notice and hides the error detail', () => {
    render(
      <MemoryRouter>
        <AppErrorBoundary>
          <ThrowingPage />
        </AppErrorBoundary>
      </MemoryRouter>,
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('This page could not be displayed')
    expect(screen.queryByText(/private stack detail/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Return to main page' })).toHaveAttribute('href', '/')
  })

  it('renders a route error page for loader failures without exposing the thrown error', async () => {
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: <div>Route content</div>,
          errorElement: <RouteErrorPage />,
          hydrateFallbackElement: <div>Loading</div>,
          loader: () => {
            throw new Error('secret loader detail')
          },
        },
      ],
      { initialEntries: ['/'] },
    )

    render(<RouterProvider router={router} />)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/secret loader detail/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Return to main page' })).toBeInTheDocument()
  })
})
