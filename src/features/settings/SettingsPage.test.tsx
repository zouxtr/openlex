import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../../lib/db/database'
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
} from '../../lib/db/preferences'
import { renderApp } from '../../test/providers'

describe('settings page', () => {
  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await deleteOpenLexDatabase()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.removeAttribute('data-text-size')
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('covers appearance, default pair, daily goal, provider and local data, and persists changes', async () => {
    const user = userEvent.setup()
    const { unmount } = renderApp({ initialEntries: ['/settings'] })
    expect(
      screen.getByRole('heading', { level: 1, name: 'Settings' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Dark' }))
    await user.click(screen.getByRole('radio', { name: 'Large' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.dataset.textSize).toBe('large')

    await user.selectOptions(screen.getByLabelText('Default source language'), 'fr')
    await user.selectOptions(screen.getByLabelText('Default target language'), 'es')
    expect(screen.getByText('Default language pair saved in this browser.')).toBeInTheDocument()

    const goalInput = screen.getByLabelText('Daily review goal')
    await user.clear(goalInput)
    await user.type(goalInput, '35')
    await user.click(screen.getByRole('button', { name: 'Save daily goal' }))
    expect(screen.getByText('Daily goal saved as 35 reviews.')).toBeInTheDocument()

    expect(
      screen.getByText('Translation provider:', { exact: false }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Cache and storage' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Profile, backup and local data' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export JSON backup' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear cache' })).toBeInTheDocument()

    await waitFor(async () => {
      await expect(loadPreferences()).resolves.toMatchObject({
        theme: 'dark',
        textSize: 'large',
        pair: { source: 'fr', target: 'es' },
        dailyGoal: 35,
      })
    })

    unmount()
    renderApp({ initialEntries: ['/settings'] })
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked()
      expect(screen.getByRole('radio', { name: 'Large' })).toBeChecked()
      expect(screen.getByLabelText('Default source language')).toHaveValue('fr')
      expect(screen.getByLabelText('Default target language')).toHaveValue('es')
      expect(screen.getByLabelText('Daily review goal')).toHaveValue(35)
    })
  })

  it('validates daily goal whole-number bounds without saving invalid values', async () => {
    const user = userEvent.setup()
    renderApp({ initialEntries: ['/settings'] })
    const goalInput = screen.getByLabelText('Daily review goal')

    for (const invalid of ['0', '501', '1.5', '']) {
      await user.clear(goalInput)
      if (invalid) await user.type(goalInput, invalid)
      await user.click(screen.getByRole('button', { name: 'Save daily goal' }))
      expect(
        screen.getByText('Enter a whole number between 1 and 500 reviews.'),
      ).toBeInTheDocument()
      expect(goalInput).toHaveAttribute('aria-invalid', 'true')
    }
    await waitFor(async () => {
      await expect(loadPreferences()).resolves.toMatchObject({ dailyGoal: 20 })
    })

    await user.clear(goalInput)
    await user.type(goalInput, '1')
    await user.click(screen.getByRole('button', { name: 'Save daily goal' }))
    expect(screen.getByText('Daily goal saved as 1 review.')).toBeInTheDocument()
    expect(goalInput).not.toHaveAttribute('aria-invalid')
    await waitFor(async () => {
      await expect(loadPreferences()).resolves.toMatchObject({ dailyGoal: 1 })
    })
  })

  it('swaps the default pair when selecting the language already on the other side', async () => {
    const user = userEvent.setup()
    renderApp({ initialEntries: ['/settings'] })
    await waitFor(() => {
      expect(screen.getByLabelText('Default source language')).toHaveValue('en')
      expect(screen.getByLabelText('Default target language')).toHaveValue('de')
    })

    await user.selectOptions(screen.getByLabelText('Default target language'), 'en')
    expect(screen.getByLabelText('Default source language')).toHaveValue('de')
    expect(screen.getByLabelText('Default target language')).toHaveValue('en')
  })

  it('uses the configured daily goal in trainer statistics', async () => {
    await savePreferences({ ...DEFAULT_PREFERENCES, dailyGoal: 37 })
    renderApp({ initialEntries: ['/learn'] })

    expect(
      await screen.findByText(/Daily goal: 37 reviews\./),
    ).toBeInTheDocument()
  })
})
