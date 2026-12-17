import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../lib/db/database'
import {
  buildSavedItemId,
  getSavedItem,
  getSavedItemCount,
} from '../lib/db/savedItems'
import type { SavedItemSnapshot } from '../lib/db/schema'
import { SaveItemButton } from './SaveItemButton'

const SNAPSHOT: SavedItemSnapshot = {
  kind: 'sense',
  term: 'Haus',
  language: 'de',
  pair: { source: 'de', target: 'en' },
  partOfSpeech: 'Noun',
  senseId: 'sense-1',
  text: 'house; building',
  labels: ['architecture'],
  sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Haus&oldid=123',
}

describe('SaveItemButton', () => {
  beforeEach(async () => {
    vi.unstubAllGlobals()
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('saves one normalized snapshot and disables repeat clicks', async () => {
    const user = userEvent.setup()
    render(<SaveItemButton snapshot={SNAPSHOT} ariaLabel="Save sense house" />)

    const button = screen.getByRole('button', { name: 'Save sense house' })
    await user.click(button)
    await waitFor(() => expect(button).toHaveTextContent('Saved'))
    expect(button).toBeDisabled()
    await expect(getSavedItemCount()).resolves.toBe(1)
    await expect(getSavedItem(buildSavedItemId(SNAPSHOT))).resolves.toMatchObject({
      ...SNAPSHOT,
      destinations: ['library', 'trainer'],
      createdAt: expect.any(Number),
      updatedAt: expect.any(Number),
    })

    await user.click(button)
    await expect(getSavedItemCount()).resolves.toBe(1)
  })

  it('shows Saved immediately for a snapshot already stored on this device', async () => {
    const user = userEvent.setup()
    const first = render(
      <SaveItemButton snapshot={SNAPSHOT} ariaLabel="Save sense house" />,
    )
    await user.click(screen.getByRole('button', { name: 'Save sense house' }))
    await screen.findByText('Saved')
    first.unmount()

    render(<SaveItemButton snapshot={SNAPSHOT} ariaLabel="Save sense house again" />)
    await waitFor(() => {
      const saved = screen.getByText('Saved')
      expect(saved.closest('button')).toBeDisabled()
    })
    expect(screen.getByText('Saved').closest('button')).toHaveAccessibleName(
      'Saved Save sense house again',
    )
  })

  it('reports a local save failure when storage is unavailable', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('indexedDB', undefined)
    try {
      render(<SaveItemButton snapshot={SNAPSHOT} ariaLabel="Save sense house" />)
      const button = screen.getByRole('button', { name: 'Save sense house' })
      await user.click(button)
      expect(
        await screen.findByText('Could not save in this browser.'),
      ).toBeInTheDocument()
      expect(button).toBeEnabled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
