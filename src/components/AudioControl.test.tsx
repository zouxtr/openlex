import { describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  AudioControl,
  type AudioPlayback,
} from './AudioControl'
import type { MediaReference } from '../lib/lexical/models'

function trustedAudio(url = 'https://upload.wikimedia.org/a.ogg'): MediaReference[] {
  return [{ kind: 'audio', url, mimeType: 'audio/ogg' }]
}

function mockPlayback(options: { fail?: boolean } = {}) {
  const listeners: Record<string, (() => void) | undefined> = {}
  const playback: AudioPlayback = {
    play: vi.fn(async () => {
      if (options.fail) throw new Error('playback failed')
    }),
    pause: vi.fn(),
    addEventListener: vi.fn((type, listener) => {
      listeners[type] = listener
    }),
    removeEventListener: vi.fn(),
  }
  return { playback, listeners }
}

describe('AudioControl', () => {
  it('shows a graceful unavailable state when no trusted audio is present', () => {
    const { rerender } = render(<AudioControl audio={[]} />)
    expect(screen.getByRole('status')).toHaveTextContent('Audio is unavailable for this entry.')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()

    rerender(
      <AudioControl
        audio={[
          { kind: 'audio', url: 'https://evil.example/a.ogg' },
          { kind: 'image', url: 'https://upload.wikimedia.org/a.png' },
        ]}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Audio is unavailable for this entry.')
  })

  it('plays a trusted source, toggles to stop, and handles a finished playback', async () => {
    const user = userEvent.setup()
    const { playback, listeners } = mockPlayback()
    const createPlayback = vi.fn(() => playback)
    render(
      <AudioControl audio={trustedAudio()} createPlayback={createPlayback} />,
    )

    await user.click(screen.getByRole('button', { name: 'Play pronunciation' }))
    expect(createPlayback).toHaveBeenCalledWith('https://upload.wikimedia.org/a.ogg')
    expect(playback.play).toHaveBeenCalledTimes(1)
    expect(
      await screen.findByRole('button', { name: 'Stop pronunciation' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Stop pronunciation' }))
    expect(playback.pause).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Play pronunciation' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Play pronunciation' }))
    await act(async () => {
      listeners.ended?.()
    })
    expect(screen.getByRole('button', { name: 'Play pronunciation' })).toBeInTheDocument()
  })

  it('shows an unavailable message when playback rejects or emits an error', async () => {
    const user = userEvent.setup()
    const failing = mockPlayback({ fail: true })
    const { unmount } = render(
      <AudioControl audio={trustedAudio()} createPlayback={() => failing.playback} />,
    )
    await user.click(screen.getByRole('button', { name: 'Play pronunciation' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Audio could not be played. Try the original source link.',
    )
    expect(screen.getByRole('button', { name: 'Play pronunciation' })).toBeDisabled()
    expect(failing.playback.pause).toHaveBeenCalled()
    unmount()

    const errored = mockPlayback()
    render(
      <AudioControl audio={trustedAudio()} createPlayback={() => errored.playback} />,
    )
    await user.click(screen.getByRole('button', { name: 'Play pronunciation' }))
    await act(async () => {
      errored.listeners.error?.()
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Audio could not be played. Try the original source link.',
    )
    expect(errored.playback.removeEventListener).toHaveBeenCalled()
  })
})
