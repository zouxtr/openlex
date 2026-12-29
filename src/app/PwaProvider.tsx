import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { registerSW } from 'virtual:pwa-register'
import { Notice } from '../components/Notice'

interface PwaContextValue {
  readonly updateAvailable: boolean
  readonly applyingUpdate: boolean
  readonly applyUpdate: () => Promise<void>
  readonly dismissUpdate: () => void
}

const PwaContext = createContext<PwaContextValue | null>(null)

export function PwaProvider({ children }: { readonly children: ReactNode }) {
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const [applyingUpdate, setApplyingUpdate] = useState(false)
  const updateServiceWorkerRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null)

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    let active = true
    updateServiceWorkerRef.current = registerSW({
      immediate: true,
      onNeedRefresh() {
        if (active) setUpdateAvailable(true)
      },
      onRegisterError() {
        if (active) setUpdateAvailable(false)
      },
    })
    return () => {
      active = false
    }
  }, [])

  const applyUpdate = useCallback(async () => {
    if (applyingUpdate) return
    setApplyingUpdate(true)
    try {
      const updateServiceWorker = updateServiceWorkerRef.current
      if (updateServiceWorker) {
        await updateServiceWorker(true)
      } else {
        setUpdateAvailable(false)
      }
    } finally {
      setApplyingUpdate(false)
    }
  }, [applyingUpdate])

  const dismissUpdate = useCallback(() => {
    setUpdateAvailable(false)
  }, [])

  const value = useMemo<PwaContextValue>(
    () => ({ updateAvailable, applyingUpdate, applyUpdate, dismissUpdate }),
    [updateAvailable, applyingUpdate, applyUpdate, dismissUpdate],
  )

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>
}

export function usePwaUpdate(): PwaContextValue {
  const value = useContext(PwaContext)
  if (!value) throw new Error('usePwaUpdate must be used inside PwaProvider')
  return value
}

export function UpdateAvailableNotice({
  applying,
  onUpdate,
  onDismiss,
}: {
  readonly applying: boolean
  readonly onUpdate: () => void
  readonly onDismiss: () => void
}) {
  return (
    <Notice tone="info" title="A new version of OpenLex is available" role="status">
      <p>
        Reload to activate the update. Until you choose to reload, this version keeps running and
        your local data stays in this browser.
      </p>
      <div className="button-row">
        <button
          type="button"
          className="wiki-button"
          disabled={applying}
          onClick={onUpdate}
        >
          {applying ? 'Updating…' : 'Reload to update'}
        </button>
        <button
          type="button"
          className="wiki-button wiki-button--quiet"
          disabled={applying}
          onClick={onDismiss}
        >
          Later
        </button>
      </div>
    </Notice>
  )
}

export function PwaUpdateNotice() {
  const { updateAvailable, applyingUpdate, applyUpdate, dismissUpdate } = usePwaUpdate()
  if (!updateAvailable) return null
  return (
    <UpdateAvailableNotice
      applying={applyingUpdate}
      onUpdate={() => void applyUpdate()}
      onDismiss={dismissUpdate}
    />
  )
}
