import { useEffect, useState } from 'react'
import {
  addItemToTrainer,
  buildSavedItemId,
  getSavedItem,
} from '../lib/db/savedItems'
import type { SavedItemSnapshot } from '../lib/db/schema'

type TrainerSaveStatus = 'idle' | 'saving' | 'added' | 'error'

export interface AddToTrainerButtonProps {
  readonly snapshot: SavedItemSnapshot
  readonly ariaLabel?: string
}

export function AddToTrainerButton({ snapshot, ariaLabel }: AddToTrainerButtonProps) {
  const [status, setStatus] = useState<TrainerSaveStatus>('idle')
  const snapshotId = buildSavedItemId(snapshot)

  useEffect(() => {
    let cancelled = false
    setStatus('idle')
    void getSavedItem(snapshotId)
      .then((record) => {
        if (!cancelled && record?.destinations.includes('trainer')) setStatus('added')
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [snapshotId])

  const handleAdd = async () => {
    if (status === 'saving' || status === 'added') return
    setStatus('saving')
    try {
      await addItemToTrainer(snapshot)
      setStatus('added')
    } catch {
      setStatus('error')
    }
  }

  const label =
    status === 'added' ? 'Added to trainer' : status === 'saving' ? 'Adding…' : 'Add to trainer'
  const baseLabel = ariaLabel ?? 'phrase'
  const accessibleLabel =
    status === 'added'
      ? `Added to trainer: ${baseLabel}`
      : status === 'saving'
        ? `Adding to trainer… ${baseLabel}`
        : `Add to trainer: ${baseLabel}`

  return (
    <span className="trainer-save-control">
      <button
        type="button"
        className="save-button"
        disabled={status === 'saving' || status === 'added'}
        aria-label={accessibleLabel}
        onClick={() => void handleAdd()}
      >
        {label}
      </button>
      {status === 'error' ? (
        <span className="save-error" role="alert">
          Could not add this item to the trainer in this browser.
        </span>
      ) : null}
    </span>
  )
}
