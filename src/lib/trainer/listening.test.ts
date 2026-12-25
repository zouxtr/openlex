import { describe, expect, it } from 'vitest'
import { getListeningCapability } from './listening'

const audio = [
  {
    url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/De-Haus.ogg',
    mimeType: 'audio/ogg',
  },
]

describe('listening capability', () => {
  it('offers retained audio when present and labels it separately from speech fallback', () => {
    expect(
      getListeningCapability({ audio }, { speechSupported: false }),
    ).toMatchObject({
      available: true,
      source: 'retained-audio',
      retainedAudio: audio,
    })
    expect(getListeningCapability({ audio }, { speechSupported: true })).toMatchObject({
      available: true,
      source: 'retained-audio-and-speech',
    })
  })

  it('labels browser speech as a fallback only when supported and no retained audio exists', () => {
    expect(
      getListeningCapability({ audio: [] }, { speechSupported: true }),
    ).toMatchObject({
      available: true,
      source: 'browser-speech',
      label: expect.stringMatching(/fallback/i),
    })
  })

  it('blocks listening clearly when neither retained audio nor speech is available', () => {
    expect(
      getListeningCapability({ audio: [] }, { speechSupported: false }),
    ).toMatchObject({
      available: false,
      reason: expect.stringMatching(/unavailable/i),
    })
  })

  it('filters untrusted retained audio before offering listening', () => {
    expect(
      getListeningCapability(
        {
          audio: [
            { url: 'https://example.test/audio.mp3' },
            { url: 'javascript:alert(1)' },
          ],
        },
        { speechSupported: false },
      ),
    ).toMatchObject({ available: false })
  })
})
