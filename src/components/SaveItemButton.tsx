import { useEffect, useState } from 'react'
import {
  buildSavedItemId,
  getSavedItem,
  saveItemLocally,
} from '../lib/db/savedItems'
import type { SavedItemSnapshot } from '../lib/db/schema'

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export interface SaveItemButtonProps {
  readonly snapshot: SavedItemSnapshot
  readonly ariaLabel?: string
}

export function SaveItemButton({ snapshot, ariaLabel }: SaveItemButtonProps) {
  const [status, setStatus] = useState<SaveStatus>('idle')
  const snapshotId = buildSavedItemId(snapshot)

  useEffect(() => {
    let cancelled = false
    setStatus('idle')
    void getSavedItem(snapshotId)
      .then((record) => {
        if (!cancelled && record) setStatus('saved')
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [snapshotId])

  const handleSave = async () => {
    if (status === 'saving' || status === 'saved') return
    setStatus('saving')
    try {
      await saveItemLocally(snapshot)
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }

  const label =
    status === 'saved'
      ? 'Saved'
      : status === 'saving'
        ? 'Saving to Saved words…'
        : 'Save to Saved words'

  const detail = ariaLabel ?? snapshot.kind
  const accessibleLabel = `${label}: ${detail}`

  return (
    <span className="save-control">
      <button
        type="button"
        className="save-button"
        disabled={status === 'saving' || status === 'saved'}
        aria-label={accessibleLabel}
        onClick={() => void handleSave()}
      >
        {label}
      </button>
      {status === 'error' ? (
        <span className="save-error" role="alert">
          Could not save in this browser.
        </span>
      ) : null}
    </span>
  )
}
