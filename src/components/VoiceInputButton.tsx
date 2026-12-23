import { useEffect, useMemo, useRef, useState } from 'react'
import type { Language } from '../data/languages'

export interface BrowserVoiceInputHandlers {
  readonly onTranscript: (transcript: string, isFinal: boolean) => void
  readonly onError: (message: string) => void
  readonly onEnd: () => void
}

export interface BrowserVoiceInputSupport {
  readonly supported: boolean
  start(locale: string, handlers: BrowserVoiceInputHandlers): void
  stop(): void
}

export interface VoiceInputButtonProps {
  readonly language: Language
  readonly onTranscript: (transcript: string, isFinal: boolean) => void
  readonly support?: BrowserVoiceInputSupport | null
}

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean
  readonly length: number
  readonly [index: number]: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number
  readonly results: {
    readonly length: number
    readonly [index: number]: SpeechRecognitionResultLike
  }
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives?: number
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort?(): void
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

function voiceErrorMessage(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was denied or browser voice input is unavailable.'
    case 'no-speech':
      return 'No speech was detected. Try voice input again.'
    case 'audio-capture':
      return 'No microphone is available for browser voice input.'
    case 'network':
      return 'Browser voice input could not reach its recognition service.'
    case 'aborted':
      return 'Browser voice input was stopped.'
    default:
      return 'Browser voice input failed. You can type the text instead.'
  }
}

function getDefaultVoiceSupport(): BrowserVoiceInputSupport | null {
  if (typeof window === 'undefined') return null
  const globalWindow = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
  const RecognitionConstructor =
    globalWindow.SpeechRecognition ?? globalWindow.webkitSpeechRecognition
  if (typeof RecognitionConstructor !== 'function') return null

  let active: SpeechRecognitionLike | null = null

  return {
    supported: true,
    start(locale, handlers) {
      try {
        active?.abort?.()
        const recognition = new RecognitionConstructor()
        active = recognition
        recognition.lang = locale
        recognition.continuous = false
        recognition.interimResults = true
        recognition.maxAlternatives = 1
        recognition.onresult = (event) => {
          for (let index = event.resultIndex; index < event.results.length; index += 1) {
            const result = event.results[index]
            const transcript = result?.[0]?.transcript
            if (transcript) handlers.onTranscript(transcript, result?.isFinal ?? false)
          }
        }
        recognition.onerror = (event) => {
          active = null
          handlers.onError(voiceErrorMessage(event.error))
        }
        recognition.onend = () => {
          active = null
          handlers.onEnd()
        }
        recognition.start()
      } catch {
        active = null
        handlers.onError('Browser voice input could not start in this browser.')
      }
    },
    stop() {
      const recognition = active
      active = null
      if (!recognition) return
      try {
        recognition.stop()
      } catch {
        return
      }
    },
  }
}

export function VoiceInputButton({
  language,
  onTranscript,
  support,
}: VoiceInputButtonProps) {
  const defaultSupport = useMemo(
    () => (support === undefined ? getDefaultVoiceSupport() : null),
    [support],
  )
  const resolvedSupport = support === undefined ? defaultSupport : support
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const listeningRef = useRef(false)
  const handlersRef = useRef({ onTranscript })

  useEffect(() => {
    handlersRef.current = { onTranscript }
  }, [onTranscript])

  useEffect(() => {
    return () => {
      if (listeningRef.current && resolvedSupport?.supported) {
        try {
          resolvedSupport.stop()
        } catch {
          return
        }
      }
    }
  }, [resolvedSupport])

  if (!resolvedSupport?.supported) return null

  const handleClick = () => {
    if (listening) {
      resolvedSupport.stop()
      listeningRef.current = false
      setListening(false)
      return
    }
    setError('')
    listeningRef.current = true
    setListening(true)
    try {
      resolvedSupport.start(language.speechLocale, {
        onTranscript: (transcript, isFinal) => {
          handlersRef.current.onTranscript(transcript, isFinal)
        },
        onError: (message) => {
          listeningRef.current = false
          setListening(false)
          setError(message)
        },
        onEnd: () => {
          listeningRef.current = false
          setListening(false)
        },
      })
    } catch {
      listeningRef.current = false
      setListening(false)
      setError('Browser voice input could not start in this browser.')
    }
  }

  return (
    <span className="voice-input">
      <button
        type="button"
        className="wiki-button wiki-button--quiet voice-input__button"
        aria-pressed={listening}
        onClick={handleClick}
      >
        {listening ? 'Stop voice input' : 'Start voice input'}
      </button>
      {listening ? (
        <span className="voice-input__hint" role="status">
          Listening with {language.name} browser speech recognition…
        </span>
      ) : null}
      {error ? (
        <span className="voice-input__error" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  )
}
