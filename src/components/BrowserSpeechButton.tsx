import { useEffect, useMemo, useRef, useState } from 'react'
import type { Language } from '../data/languages'

export interface BrowserSpeechSupport {
  readonly supported: boolean
  cancel(): void
  speak(
    text: string,
    locale: string,
    handlers: { onEnd: () => void; onError: () => void },
  ): void
}

export interface BrowserSpeechButtonProps {
  readonly text: string
  readonly language: Language
  readonly label?: string
  readonly speechSupport?: BrowserSpeechSupport | null
}

function getDefaultSpeechSupport(): BrowserSpeechSupport | null {
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof window.speechSynthesis === 'undefined' ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    return null
  }
  const synthesis = window.speechSynthesis
  if (!synthesis || typeof synthesis.speak !== 'function') return null

  return {
    supported: true,
    cancel() {
      try {
        synthesis.cancel()
      } catch {
        return
      }
    },
    speak(text, locale, handlers) {
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = locale
      const voices =
        typeof synthesis.getVoices === 'function' ? synthesis.getVoices() : []
      const baseLocale = locale.toLowerCase().split('-')[0] ?? locale.toLowerCase()
      const matchingVoice =
        voices.find((voice) => voice.lang.toLowerCase() === locale.toLowerCase()) ??
        voices.find(
          (voice) => voice.lang.toLowerCase().split('-')[0] === baseLocale,
        )
      if (matchingVoice) utterance.voice = matchingVoice
      utterance.onend = handlers.onEnd
      utterance.onerror = handlers.onError
      try {
        synthesis.cancel()
      } catch {
        return
      }
      synthesis.speak(utterance)
    },
  }
}

export function isBrowserSpeechSupported(): boolean {
  return getDefaultSpeechSupport()?.supported === true
}

type SpeechStatus = 'idle' | 'speaking' | 'unavailable'

export function BrowserSpeechButton({
  text,
  language,
  label = 'Browser voice (fallback)',
  speechSupport,
}: BrowserSpeechButtonProps) {
  const defaultSupport = useMemo(
    () => (speechSupport === undefined ? getDefaultSpeechSupport() : null),
    [speechSupport],
  )
  const support = speechSupport === undefined ? defaultSupport : speechSupport
  const [status, setStatus] = useState<SpeechStatus>(
    support?.supported ? 'idle' : 'unavailable',
  )
  const speakingRef = useRef(false)

  useEffect(() => {
    return () => {
      if (speakingRef.current && support?.supported) {
        try {
          support.cancel()
        } catch {
          return
        }
      }
    }
  }, [support])

  if (!support || !support.supported || status === 'unavailable') {
    return (
      <span className="speech-unavailable" role="status">
        Browser speech is unavailable in this browser.
      </span>
    )
  }

  const handleClick = () => {
    if (status === 'speaking') {
      support.cancel()
      speakingRef.current = false
      setStatus('idle')
      return
    }
    try {
      support.speak(text, language.speechLocale, {
        onEnd: () => {
          speakingRef.current = false
          setStatus('idle')
        },
        onError: () => {
          speakingRef.current = false
          setStatus('unavailable')
        },
      })
      speakingRef.current = true
      setStatus('speaking')
    } catch {
      speakingRef.current = false
      setStatus('unavailable')
    }
  }

  return (
    <button
      type="button"
      className="speech-fallback"
      onClick={handleClick}
      title={`Use this device's speech synthesis for ${language.name}. This is not PONS audio.`}
    >
      {status === 'speaking' ? 'Stop browser voice' : label}
    </button>
  )
}
