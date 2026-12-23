import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../lib/db/database'
import { resetMemoryStorage } from '../lib/db/memoryStorage'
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
    resetMemoryStorage()
  })

  it('saves one normalized snapshot and disables repeat clicks', async () => {
    const user = userEvent.setup()
    render(<SaveItemButton snapshot={SNAPSHOT} ariaLabel="sense house" />)

    const button = screen.getByRole('button', { name: 'Save to Saved words: sense house' })
    expect(button).toHaveTextContent('Save to Saved words')
    await user.click(button)
    await waitFor(() => expect(button).toHaveTextContent(/^Saved$/))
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
      <SaveItemButton snapshot={SNAPSHOT} ariaLabel="sense house" />,
    )
    await user.click(screen.getByRole('button', { name: 'Save to Saved words: sense house' }))
    await screen.findByText('Saved')
    first.unmount()

    render(<SaveItemButton snapshot={SNAPSHOT} ariaLabel="sense house again" />)
    await waitFor(() => {
      const saved = screen.getByText('Saved')
      expect(saved.closest('button')).toBeDisabled()
    })
    expect(screen.getByText('Saved').closest('button')).toHaveAccessibleName(
      'Saved: sense house again',
    )
  })

  it('saves in memory when IndexedDB is unavailable and reports the in-memory state', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('indexedDB', undefined)
    try {
      render(<SaveItemButton snapshot={SNAPSHOT} ariaLabel="sense house" />)
      const button = screen.getByRole('button', { name: 'Save to Saved words: sense house' })
      await user.click(button)
      await waitFor(() => expect(button).toHaveTextContent(/^Saved$/))
      expect(button).toBeDisabled()
      await expect(getSavedItemCount()).resolves.toBe(1)
      expect(screen.queryByText('Could not save in this browser.')).not.toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
