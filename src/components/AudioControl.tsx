import { useEffect, useRef, useState } from 'react'
import type { MediaReference } from '../lib/lexical/models'
import { resolveTrustedMediaUrl } from '../lib/lexical/sanitize'

export interface AudioPlayback {
  play(): Promise<void>
  pause(): void
  addEventListener(type: 'ended' | 'error', listener: () => void): void
  removeEventListener(type: 'ended' | 'error', listener: () => void): void
}

export interface AudioControlProps {
  readonly audio: readonly MediaReference[]
  readonly label?: string
  readonly createPlayback?: (url: string) => AudioPlayback
}

type AudioStatus = 'idle' | 'loading' | 'playing' | 'unavailable'

function defaultCreatePlayback(url: string): AudioPlayback {
  const element = new Audio(url)
  return {
    play: () => element.play(),
    pause: () => element.pause(),
    addEventListener: (type, listener) => element.addEventListener(type, listener),
    removeEventListener: (type, listener) => element.removeEventListener(type, listener),
  }
}

function trustedAudioUrls(audio: readonly MediaReference[]): string[] {
  const urls: string[] = []
  const sorted = [...audio].sort((left, right) => {
    const leftPreferred = left.mimeType === 'audio/mpeg' ? 0 : 1
    const rightPreferred = right.mimeType === 'audio/mpeg' ? 0 : 1
    return leftPreferred - rightPreferred
  })
  for (const item of sorted) {
    if (item.kind !== 'audio') continue
    const resolved = resolveTrustedMediaUrl(item.url)
    if (resolved && !urls.includes(resolved)) urls.push(resolved)
  }
  return urls
}

export function AudioControl({
  audio,
  label = 'Play pronunciation',
  createPlayback,
}: AudioControlProps) {
  const urls = trustedAudioUrls(audio)
  const [status, setStatus] = useState<AudioStatus>(urls.length > 0 ? 'idle' : 'unavailable')
  const [message, setMessage] = useState(
    urls.length > 0 ? '' : 'Audio is unavailable for this entry.',
  )
  const playbackRef = useRef<AudioPlayback | null>(null)
  const listenersRef = useRef<{
    playback: AudioPlayback
    onEnded: () => void
    onError: () => void
  } | null>(null)

  const cleanupPlayback = () => {
    const current = listenersRef.current
    if (current) {
      current.playback.removeEventListener('ended', current.onEnded)
      current.playback.removeEventListener('error', current.onError)
      current.playback.pause()
      listenersRef.current = null
    }
    playbackRef.current = null
  }

  useEffect(() => {
    return () => cleanupPlayback()
  }, [])

  if (urls.length === 0) {
    return (
      <span className="audio-unavailable" role="status">
        Audio is unavailable for this entry.
      </span>
    )
  }

  const showUnavailable = (reason: string) => {
    cleanupPlayback()
    setStatus('unavailable')
    setMessage(reason)
  }

  const handleClick = async () => {
    if (status === 'playing' || status === 'loading') {
      cleanupPlayback()
      setStatus('idle')
      setMessage('')
      return
    }
    if (status === 'unavailable') return

    const source = urls[0]
    if (!source) {
      showUnavailable('Audio is unavailable for this entry.')
      return
    }
    const buildPlayback = createPlayback ?? defaultCreatePlayback
    if (!createPlayback && typeof Audio === 'undefined') {
      showUnavailable('Audio playback is not supported in this browser.')
      return
    }

    try {
      const playback = buildPlayback(source)
      playbackRef.current = playback
      const onEnded = () => {
        cleanupPlayback()
        setStatus('idle')
      }
      const onError = () => {
        showUnavailable('Audio could not be played. Try the original source link.')
      }
      listenersRef.current = { playback, onEnded, onError }
      playback.addEventListener('ended', onEnded)
      playback.addEventListener('error', onError)
      setStatus('loading')
      setMessage('')
      await playback.play()
      if (playbackRef.current === playback) setStatus('playing')
    } catch {
      showUnavailable('Audio could not be played. Try the original source link.')
    }
  }

  return (
    <span className="audio-control">
      <button
        type="button"
        className="audio-control__button"
        onClick={() => void handleClick()}
        disabled={status === 'unavailable'}
      >
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          {status === 'playing' || status === 'loading' ? (
            <rect x="3.5" y="3.5" width="9" height="9" rx="1" fill="currentColor" />
          ) : (
            <path d="M4 2.8v10.4L12.8 8 4 2.8Z" fill="currentColor" />
          )}
        </svg>
        <span>
          {status === 'loading'
            ? 'Loading audio…'
            : status === 'playing'
              ? 'Stop pronunciation'
              : label}
        </span>
      </button>
      {status === 'unavailable' ? (
        <span className="audio-control__message" role="status">
          {message}
        </span>
      ) : null}
    </span>
  )
}
