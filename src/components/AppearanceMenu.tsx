import { useEffect, useId, useRef, useState } from 'react'
import { AppearanceIcon } from './Icons'
import { usePreferences } from '../app/PreferencesProvider'
import type { TextSizePreference, ThemePreference } from '../lib/db/preferences'

const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Automatic' },
]

const TEXT_SIZE_OPTIONS: readonly { value: TextSizePreference; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'standard', label: 'Standard' },
  { value: 'large', label: 'Large' },
]

export function AppearanceMenu() {
  const { preferences, setTheme, setTextSize } = usePreferences()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const themeGroupName = useId()
  const textSizeGroupName = useId()

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div className="appearance" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="icon-button appearance__trigger"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        <AppearanceIcon />
        <span className="appearance__label">Appearance</span>
      </button>
      <div id={panelId} className="appearance__panel" hidden={!open}>
        <p className="appearance__title">Appearance</p>
        <fieldset className="appearance__group">
          <legend>Theme</legend>
          <div className="appearance__options">
            {THEME_OPTIONS.map((option) => (
              <label className="appearance-choice" key={option.value}>
                <input
                  type="radio"
                  name={themeGroupName}
                  value={option.value}
                  checked={preferences.theme === option.value}
                  onChange={() => setTheme(option.value)}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="appearance__group">
          <legend>Text size</legend>
          <div className="appearance__options">
            {TEXT_SIZE_OPTIONS.map((option) => (
              <label className="appearance-choice" key={option.value}>
                <input
                  type="radio"
                  name={textSizeGroupName}
                  value={option.value}
                  checked={preferences.textSize === option.value}
                  onChange={() => setTextSize(option.value)}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="appearance__hint">Appearance is saved in this browser only.</p>
      </div>
    </div>
  )
}
