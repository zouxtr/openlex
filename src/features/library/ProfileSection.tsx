import { useEffect, useId, useState, type FormEvent } from 'react'
import { ConfirmAction } from '../../components/ConfirmAction'
import { isApiError } from '../../lib/api/errors'
import { clearLocalProfile, saveLocalProfile } from '../../lib/db/profile'
import type { LocalProfile } from '../../lib/db/schema'

function describeError(error: unknown, fallback: string): string {
  return isApiError(error) ? error.message : fallback
}

export function ProfileSection({
  profile,
  onChanged,
  onStatus,
}: {
  readonly profile: LocalProfile | null
  readonly onChanged: () => Promise<void>
  readonly onStatus: (message: string) => void
}) {
  const inputId = useId()
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '')
  const [error, setError] = useState('')

  useEffect(() => {
    setDisplayName(profile?.displayName ?? '')
  }, [profile?.displayName])

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    try {
      const saved = await saveLocalProfile({ displayName })
      setDisplayName(saved.displayName)
      onStatus(`Local profile saved as “${saved.displayName}”.`)
      await onChanged()
    } catch (caught) {
      setError(describeError(caught, 'The local profile could not be saved.'))
    }
  }

  return (
    <section id="local-profile" className="library-section library-profile" aria-labelledby="local-profile-heading">
      <h2 id="local-profile-heading">Local profile</h2>
      <p className="library-section__hint">
        An optional display name stored only in this browser profile. There is no sign-in, account
        recovery or cross-device sync, and OpenLex never sends this name to a server.
      </p>
      <form className="library-inline-form" aria-label="Local profile" onSubmit={(event) => void handleSave(event)}>
        <div className="form-field form-field--grow">
          <label htmlFor={inputId}>Display name</label>
          <input
            id={inputId}
            type="text"
            value={displayName}
            maxLength={80}
            autoComplete="off"
            placeholder="Optional name for this browser"
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </div>
        <button type="submit" className="wiki-button">
          Save local profile
        </button>
        {profile ? (
          <ConfirmAction
            label="Remove profile"
            confirmLabel="Confirm remove profile"
            description={`Remove the local profile “${profile.displayName}”? Saved words, collections, history and appearance preferences are kept.`}
            onConfirm={async () => {
              await clearLocalProfile()
              onStatus('Local profile removed from this browser.')
              await onChanged()
            }}
          />
        ) : null}
      </form>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  )
}
