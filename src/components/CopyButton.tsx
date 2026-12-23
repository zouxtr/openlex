import { useEffect, useState } from 'react'

type CopyStatus = 'idle' | 'copied' | 'error'

export interface CopyButtonProps {
  readonly text: string
  readonly label?: string
  readonly className?: string
}

export function CopyButton({
  text,
  label = 'Copy',
  className = 'wiki-button wiki-button--quiet',
}: CopyButtonProps) {
  const [status, setStatus] = useState<CopyStatus>('idle')

  useEffect(() => {
    setStatus('idle')
  }, [text])

  useEffect(() => {
    if (status !== 'copied') return
    const timeout = window.setTimeout(() => setStatus('idle'), 2000)
    return () => window.clearTimeout(timeout)
  }, [status])

  const handleCopy = async () => {
    if (!text.trim()) {
      setStatus('error')
      return
    }
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('Clipboard API unavailable')
      }
      await navigator.clipboard.writeText(text)
      setStatus('copied')
    } catch {
      setStatus('error')
    }
  }

  return (
    <span className="copy-control">
      <button
        type="button"
        className={className}
        onClick={() => void handleCopy()}
      >
        {status === 'copied' ? 'Copied' : label}
      </button>
      {status === 'copied' ? (
        <span className="copy-control__status" role="status">
          Copied to clipboard.
        </span>
      ) : null}
      {status === 'error' ? (
        <span className="copy-control__error" role="alert">
          Copy is unavailable. Select the text and copy it manually.
        </span>
      ) : null}
    </span>
  )
}
