import { useEffect, useId, useState, type FormEvent } from 'react'
import { useApiProviders, useSetTranslationProvider } from '../app/ProviderContext'
import { isApiError } from '../lib/api/errors'
import { LibreTranslateProvider } from '../lib/api/libreTranslate'
import { createDefaultTranslationProvider } from '../lib/api/runtime'
import {
  clearCustomProviderConfig,
  loadCustomProviderConfig,
  saveCustomProviderConfig,
} from '../lib/db/providerSettings'

type FormStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'success'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string }

export function ProviderSettingsForm() {
  const { translation } = useApiProviders()
  const setTranslationProvider = useSetTranslationProvider()
  const endpointId = useId()
  const apiKeyId = useId()
  const [endpoint, setEndpoint] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState<FormStatus>({ kind: 'idle' })

  useEffect(() => {
    let cancelled = false
    void loadCustomProviderConfig()
      .then((config) => {
        if (cancelled || !config) return
        setEndpoint(config.endpoint)
        setApiKey(config.apiKey ?? '')
      })
      .catch(() => {
        // A storage failure leaves the default MyMemory provider usable.
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setStatus({ kind: 'idle' })
    try {
      const saved = await saveCustomProviderConfig({ endpoint, apiKey })
      setTranslationProvider(new LibreTranslateProvider(saved))
      setEndpoint(saved.endpoint)
      setApiKey(saved.apiKey ?? '')
      setStatus({
        kind: 'success',
        message: 'Custom engine saved. Translations now use the configured endpoint.',
      })
    } catch (error) {
      setStatus({
        kind: 'error',
        message: isApiError(error)
          ? error.message
          : 'The custom provider settings could not be saved.',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleClear = async () => {
    if (saving) return
    setSaving(true)
    setStatus({ kind: 'idle' })
    try {
      await clearCustomProviderConfig()
      setEndpoint('')
      setApiKey('')
      setTranslationProvider(createDefaultTranslationProvider())
      setStatus({ kind: 'success', message: 'Custom engine cleared. Translations now use MyMemory.' })
    } catch {
      setStatus({
        kind: 'error',
        message: 'The custom provider settings could not be cleared in this browser.',
      })
    } finally {
      setSaving(false)
    }
  }

  const configured = translation.id === 'libretranslate'

  return (
    <details id="provider-settings" className="provider-settings">
      <summary>
        Translation provider: <strong>{translation.attribution.name}</strong>
        {configured ? ' (custom engine)' : ' (default)'}
      </summary>
      <div className="provider-settings__body">
        <p>
          MyMemory is the default free machine-translation provider. You can optionally configure
          a LibreTranslate-compatible endpoint that allows CORS requests from this site.
        </p>
        <form className="provider-settings__form" noValidate onSubmit={(event) => void handleSave(event)}>
          <div className="provider-settings__field">
            <label htmlFor={endpointId}>Custom endpoint URL</label>
            <input
              id={endpointId}
              type="url"
              value={endpoint}
              onChange={(event) => setEndpoint(event.target.value)}
              placeholder="https://translate.example/api"
              autoComplete="off"
              spellCheck={false}
              disabled={saving}
            />
          </div>
          <div className="provider-settings__field">
            <label htmlFor={apiKeyId}>API key (optional)</label>
            <input
              id={apiKeyId}
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              autoComplete="off"
              disabled={saving}
            />
          </div>
          <p className="provider-settings__note">
            The endpoint must use HTTPS, except for localhost development servers. The endpoint
            and optional key are stored only in this browser profile and are visible to anyone
            with access to it. The key is sent only in the request body to the endpoint you
            configure, never in a URL.
          </p>
          <div className="button-row">
            <button type="submit" className="wiki-button" disabled={saving}>
              {saving ? 'Saving provider…' : 'Save provider'}
            </button>
            <button
              type="button"
              className="wiki-button wiki-button--quiet"
              disabled={saving}
              onClick={() => void handleClear()}
            >
              Use MyMemory
            </button>
          </div>
          {status.kind === 'success' ? (
            <p className="provider-settings__status" role="status">
              {status.message}
            </p>
          ) : null}
          {status.kind === 'error' ? (
            <p className="provider-settings__error" role="alert">
              {status.message}
            </p>
          ) : null}
        </form>
      </div>
    </details>
  )
}
