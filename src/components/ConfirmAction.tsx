import { useEffect, useId, useRef, useState } from 'react'

export interface ConfirmActionProps {
  readonly label: string
  readonly confirmLabel: string
  readonly description: string
  readonly onConfirm: () => Promise<void> | void
  readonly busyLabel?: string
  readonly ariaLabel?: string
  readonly disabled?: boolean
  readonly tone?: 'default' | 'danger'
}

export function ConfirmAction({
  label,
  confirmLabel,
  description,
  onConfirm,
  busyLabel = 'Working…',
  ariaLabel,
  disabled = false,
  tone = 'danger',
}: ConfirmActionProps) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const groupId = useId()

  useEffect(() => {
    if (confirming) confirmRef.current?.focus()
  }, [confirming])

  const cancel = () => {
    setConfirming(false)
    setError('')
    window.setTimeout(() => triggerRef.current?.focus(), 0)
  }

  const confirm = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onConfirm()
      setConfirming(false)
    } catch {
      setError('The action could not be completed in this browser.')
    } finally {
      setBusy(false)
    }
  }

  if (!confirming) {
    return (
      <button
        ref={triggerRef}
        type="button"
        className={
          tone === 'danger'
            ? 'wiki-button wiki-button--quiet confirm-action__trigger confirm-action__trigger--danger'
            : 'wiki-button wiki-button--quiet confirm-action__trigger'
        }
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          setError('')
          setConfirming(true)
        }}
      >
        {label}
      </button>
    )
  }

  return (
    <span
      id={groupId}
      className="confirm-action"
      role="group"
      aria-label={`Confirm ${label}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          cancel()
        }
      }}
    >
      <span className="confirm-action__description">{description}</span>
      <span className="confirm-action__buttons">
        <button
          ref={confirmRef}
          type="button"
          className="wiki-button confirm-action__confirm"
          disabled={busy}
          onClick={() => void confirm()}
        >
          {busy ? busyLabel : confirmLabel}
        </button>
        <button
          type="button"
          className="wiki-button wiki-button--quiet"
          disabled={busy}
          onClick={cancel}
        >
          Cancel
        </button>
      </span>
      {error ? (
        <span className="confirm-action__error" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  )
}
