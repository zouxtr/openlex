import { describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getLanguage } from '../data/languages'
import {
  BrowserSpeechButton,
  type BrowserSpeechSupport,
} from './BrowserSpeechButton'

const GERMAN = getLanguage('de')!

describe('BrowserSpeechButton', () => {
  it('shows a graceful unavailable state when speech synthesis is unsupported', () => {
    render(
      <BrowserSpeechButton
        text="Haus"
        language={GERMAN}
        speechSupport={null}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      'Browser speech is unavailable in this browser.',
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('speaks with the language locale, toggles stop, and recovers from end/error events', async () => {
    const user = userEvent.setup()
    let handlers: { onEnd: () => void; onError: () => void } | undefined
    const support: BrowserSpeechSupport = {
      supported: true,
      cancel: vi.fn(),
      speak: vi.fn((_text, _locale, callbacks) => {
        handlers = callbacks
      }),
    }
    render(
      <BrowserSpeechButton text="Haus" language={GERMAN} speechSupport={support} />,
    )

    await user.click(screen.getByRole('button', { name: 'Browser voice (fallback)' }))
    expect(support.speak).toHaveBeenCalledWith(
      'Haus',
      'de-DE',
      expect.objectContaining({
        onEnd: expect.any(Function),
        onError: expect.any(Function),
      }),
    )
    expect(
      screen.getByRole('button', { name: 'Stop browser voice' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Stop browser voice' }))
    expect(support.cancel).toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: 'Browser voice (fallback)' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Browser voice (fallback)' }))
    await act(async () => {
      handlers?.onEnd()
    })
    expect(
      screen.getByRole('button', { name: 'Browser voice (fallback)' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Browser voice (fallback)' }))
    await act(async () => {
      handlers?.onError()
    })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Browser speech is unavailable in this browser.',
    )
  })

  it('shows unavailable when speech synthesis throws', async () => {
    const user = userEvent.setup()
    const support: BrowserSpeechSupport = {
      supported: true,
      cancel: vi.fn(),
      speak: vi.fn(() => {
        throw new Error('no voice')
      }),
    }
    render(
      <BrowserSpeechButton text="Haus" language={GERMAN} speechSupport={support} />,
    )
    await user.click(screen.getByRole('button', { name: 'Browser voice (fallback)' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Browser speech is unavailable in this browser.',
    )
  })
})
