import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../../lib/db/database'
import { resetMemoryStorage } from '../../lib/db/memoryStorage'
import { saveItemLocally } from '../../lib/db/savedItems'
import type { SavedItemSnapshot } from '../../lib/db/schema'
import {
  createOrUpdateTrainerCard,
  listTrainerCards,
  listTrainerReviews,
} from '../../lib/db/trainer'
import { renderApp } from '../../test/providers'

const AUDIO = [
  {
    url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/De-Haus.ogg',
    mimeType: 'audio/ogg',
  },
]

const SENSE: SavedItemSnapshot = {
  kind: 'sense',
  term: 'Haus',
  language: 'de',
  pair: { source: 'de', target: 'en' },
  partOfSpeech: 'Noun',
  senseId: 'sense-1',
  text: 'house; building',
  translation: 'house',
  labels: ['architecture'],
  audio: AUDIO,
  sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Haus&oldid=123',
}

const PHRASE: SavedItemSnapshot = {
  kind: 'phrase',
  term: 'Hello.',
  language: 'en',
  pair: { source: 'en', target: 'de' },
  text: 'Hello.',
  translation: 'Hallo.',
  labels: ['phrasebook'],
  sourceUrl: 'https://github.com/zouxtr/openlex',
}

const DOOR: SavedItemSnapshot = {
  kind: 'sense',
  term: 'Tür',
  language: 'de',
  pair: { source: 'de', target: 'en' },
  partOfSpeech: 'Noun',
  senseId: 'sense-door',
  text: 'door',
  translation: 'door',
  labels: [],
  sourceUrl: 'https://en.wiktionary.org/w/index.php?title=T%C3%BCr&oldid=456',
}

const ACCENTED: SavedItemSnapshot = {
  kind: 'sense',
  term: 'Café',
  language: 'fr',
  pair: { source: 'fr', target: 'en' },
  partOfSpeech: 'Noun',
  senseId: 'sense-cafe',
  text: 'coffee house',
  translation: 'café',
  labels: [],
  sourceUrl: 'https://en.wiktionary.org/w/index.php?title=Caf%C3%A9&oldid=789',
}

const originalSpeechDescriptor = Object.getOwnPropertyDescriptor(
  window,
  'speechSynthesis',
)

function disableSpeech(): void {
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: undefined,
  })
}

function enableSpeech(speak = vi.fn()): void {
  class MockUtterance {
    text: string
    lang = ''
    voice: unknown = null
    onend: (() => void) | null = null
    onerror: (() => void) | null = null
    constructor(text: string) {
      this.text = text
    }
  }
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: { speak, cancel: vi.fn(), getVoices: () => [] },
  })
}

describe('vocabulary trainer pages', () => {
  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await deleteOpenLexDatabase()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    resetMemoryStorage()
    if (originalSpeechDescriptor) {
      Object.defineProperty(window, 'speechSynthesis', originalSpeechDescriptor)
    } else {
      Reflect.deleteProperty(window, 'speechSynthesis')
    }
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
    resetMemoryStorage()
  })

  it('creates decks, adds saved words to chosen and default decks, and manages cards', async () => {
    await saveItemLocally(SENSE, 1_000)
    await saveItemLocally(PHRASE, 2_000)
    const user = userEvent.setup()
    renderApp({ initialEntries: ['/learn'] })

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Vocabulary trainer' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Reviews today').nextElementSibling).toHaveTextContent('0 / 20')

    await user.type(screen.getByLabelText('New deck name'), 'Study')
    await user.click(screen.getByRole('button', { name: 'Create deck' }))
    expect(await screen.findByText('Deck “Study” created.')).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: 'Study' }),
    ).toBeInTheDocument()

    await user.selectOptions(
      screen.getByLabelText('Deck for new cards'),
      screen.getByRole('option', { name: 'Study' }),
    )
    await user.click(screen.getByRole('button', { name: /^Add to deck: sense/ }))
    expect(await screen.findByText(/Added sense .* to “Study”\./)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /^In this deck: sense/ }),
    ).toBeDisabled()
    const studyRow = screen.getByRole('heading', { name: 'Study' }).closest('li')!
    expect(studyRow).toHaveTextContent('0 due')
    expect(studyRow).toHaveTextContent('1 new')
    expect(studyRow).toHaveTextContent('1 total')

    await user.selectOptions(
      screen.getByLabelText('Deck for new cards'),
      screen.getByRole('option', { name: 'Default deck' }),
    )
    await user.click(screen.getByRole('button', { name: /^Add to deck: phrase/ }))
    expect(await screen.findByText(/Added phrase .* to “Default deck”\./)).toBeInTheDocument()
    expect(await listTrainerCards()).toHaveLength(2)

    await user.click(screen.getByRole('link', { name: 'Open deck: Study' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Study' }),
    ).toBeInTheDocument()

    const nameInput = screen.getByLabelText('Deck name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Study renamed')
    await user.click(screen.getByRole('button', { name: 'Save deck name' }))
    expect(await screen.findByText('Deck renamed to “Study renamed”.')).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Study renamed' }),
    ).toBeInTheDocument()

    const cardRow = screen
      .getByRole('heading', { level: 3, name: 'Haus' })
      .closest('li') as HTMLElement
    expect(within(cardRow).getByText(/1 retained audio file/)).toBeInTheDocument()
    expect(cardRow).toHaveTextContent('Answer: house')
    expect(cardRow).toHaveTextContent('Context: Noun · house; building · architecture')

    await user.click(within(cardRow).getByRole('button', { name: 'Suspend card: Haus' }))
    expect(await screen.findByText('Suspended card “Haus”.')).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: 'Resume card: Haus' }),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('article')).toHaveTextContent('1 suspended'),
    )

    await user.click(screen.getByRole('button', { name: 'Resume card: Haus' }))
    expect(await screen.findByText('Resumed card “Haus”.')).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: 'Suspend card: Haus' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Delete card: Haus' }))
    expect(
      screen.getByText(/Delete the card “Haus” \(answer: “house”\) from this deck\?/),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }))
    expect(await screen.findByText('Deleted card “Haus”.')).toBeInTheDocument()
    expect(await screen.findByText(/No cards in this deck yet/)).toBeInTheDocument()
    expect(await listTrainerCards()).toHaveLength(1)
  })

  it('runs keyboard flashcard review, persists stats across reload and resets progress', async () => {
    await createOrUpdateTrainerCard(SENSE, { now: 5_000 })
    const user = userEvent.setup()
    const first = renderApp({
      initialEntries: ['/learn/review?deckId=trainer-default-deck&mode=flashcard'],
    })

    expect(await screen.findByText('Card 1 of 1 · New card')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Review session' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Haus')).toBeInTheDocument()
    expect(screen.queryByText('Answer', { selector: '.trainer-review-card__label' })).not.toBeInTheDocument()

    await user.keyboard(' ')
    expect(await screen.findByRole('button', { name: /^Again/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Hard/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Good/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Easy/ })).toBeInTheDocument()
    expect(screen.getByText('house')).toBeInTheDocument()

    await user.keyboard('3')
    expect(
      await screen.findByRole('heading', { name: 'Review session complete' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/You reviewed 1 card in flashcard mode\./)).toBeInTheDocument()
    expect(screen.getByText(/Good 1, Easy 0\./)).toBeInTheDocument()
    await expect(listTrainerReviews()).resolves.toEqual([
      expect.objectContaining({
        cardId: expect.stringMatching(/^trainer-card-/),
        deckId: 'trainer-default-deck',
        mode: 'flashcard',
        rating: 'good',
        wasNew: true,
        correct: true,
      }),
    ])

    await user.click(
      screen.getByRole('link', { name: 'Back to vocabulary trainer' }),
    )
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Vocabulary trainer' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Reviews today').nextElementSibling).toHaveTextContent('1 / 20')
    expect(screen.getByText('Streak').nextElementSibling).toHaveTextContent('1 day')
    expect(screen.getByText('Total reviews').nextElementSibling).toHaveTextContent('1')
    expect(screen.getByText('Recall accuracy').nextElementSibling).toHaveTextContent('100%')
    const deckRow = screen.getByRole('heading', { name: 'Default deck' }).closest('li')!
    expect(deckRow).toHaveTextContent('0 due')
    expect(deckRow).toHaveTextContent('0 new')
    expect(deckRow).toHaveTextContent('1 total')

    first.unmount()
    const second = renderApp({ initialEntries: ['/learn'] })
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Vocabulary trainer' }),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByText('Reviews today').nextElementSibling).toHaveTextContent('1 / 20'),
    )
    expect(screen.getByText('Streak').nextElementSibling).toHaveTextContent('1 day')
    expect(
      screen.getByRole('heading', { name: 'Default deck' }).closest('li'),
    ).toHaveTextContent('0 due')
    second.unmount()

    renderApp({ initialEntries: ['/learn/decks/trainer-default-deck'] })
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Default deck' }),
    ).toBeInTheDocument()
    const resetButton = await screen.findByRole('button', {
      name: 'Reset progress: Haus',
    })
    expect(resetButton).toBeEnabled()
    await user.click(resetButton)
    expect(await screen.findByText('Reset progress for “Haus”.')).toBeInTheDocument()
    expect(await screen.findByText(/New card — due now/)).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: 'Reset progress: Haus' }),
    ).toBeDisabled()
  })

  it('runs multiple-choice review from local distractors and handles insufficient cards', async () => {
    await createOrUpdateTrainerCard(SENSE, { now: 1_000 })
    await createOrUpdateTrainerCard(DOOR, { now: 2_000 })
    const user = userEvent.setup()
    const multiple = renderApp({
      initialEntries: [
        '/learn/review?deckId=trainer-default-deck&mode=multiple-choice',
      ],
    })

    expect(await screen.findByText('Choose the answer')).toBeInTheDocument()
    expect(screen.getByText('Card 1 of 2 · New card')).toBeInTheDocument()
    expect(screen.getByText('Haus')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'house' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'door' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'door' }))
    expect(
      screen.getByText('Incorrect — the correct answer is “house”.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByText('Card 2 of 2 · New card')).toBeInTheDocument()
    expect(await screen.findByText('Tür')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'door' }))
    expect(screen.getByText('Correct.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(
      await screen.findByRole('heading', { name: 'Review session complete' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/You reviewed 2 cards in multiple choice mode\./),
    ).toBeInTheDocument()
    const reviews = await listTrainerReviews()
    expect(reviews.map((review) => review.rating)).toEqual(['again', 'good'])
    expect(reviews.every((review) => review.mode === 'multiple-choice')).toBe(true)
    multiple.unmount()

    await deleteOpenLexDatabase()
    await createOrUpdateTrainerCard(SENSE, { now: 1_000 })
    const single = renderApp({
      initialEntries: [
        '/learn/review?deckId=trainer-default-deck&mode=multiple-choice',
      ],
    })
    expect(
      await screen.findByText('Not enough distractors for multiple choice'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/needs at least one other saved card with a different answer/),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Switch to flashcard review' }),
    )
    await waitFor(() =>
      expect(single.router.state.location.search).toContain('mode=flashcard'),
    )
    expect(await screen.findByText('Prompt')).toBeInTheDocument()
  })

  it('checks typed answers explicitly without treating accent near misses as identical', async () => {
    await createOrUpdateTrainerCard(ACCENTED, { now: 1_000 })
    const user = userEvent.setup()
    renderApp({
      initialEntries: ['/learn/review?deckId=trainer-default-deck&mode=typed'],
    })

    expect(await screen.findByText('Type the answer')).toBeInTheDocument()
    const input = screen.getByLabelText('Your answer')
    await user.type(input, 'cafe')
    await user.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(
      screen.getByText('Almost — check the accent marks or diacritics.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Expected answer:/)).toHaveTextContent('Expected answer: café')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(
      await screen.findByRole('heading', { name: 'Review session complete' }),
    ).toBeInTheDocument()
    await expect(listTrainerReviews()).resolves.toEqual([
      expect.objectContaining({
        mode: 'typed',
        rating: 'again',
        correct: false,
      }),
    ])
  })

  it('offers listening only with retained audio or labelled speech fallback and blocks it otherwise', async () => {
    disableSpeech()
    await createOrUpdateTrainerCard(PHRASE, { now: 1_000 })
    const unavailable = renderApp({
      initialEntries: ['/learn/review?deckId=trainer-default-deck&mode=listening'],
    })
    expect(
      await screen.findByText('Listening review unavailable'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /None of the due cards in this deck has retained playable audio and this browser does not support speech synthesis/i,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Listening' })).toBeDisabled()
    unavailable.unmount()

    await deleteOpenLexDatabase()
    await createOrUpdateTrainerCard(SENSE, { now: 1_000 })
    const retained = renderApp({
      initialEntries: ['/learn/review?deckId=trainer-default-deck&mode=listening'],
    })
    expect(await screen.findByText('Listen and recall')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Play retained pronunciation' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Play browser voice \(fallback\)/)).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Show answer' }))
    expect(screen.getByText('house')).toBeInTheDocument()
    retained.unmount()

    await deleteOpenLexDatabase()
    await createOrUpdateTrainerCard(PHRASE, { now: 1_000 })
    const speak = vi.fn()
    enableSpeech(speak)
    renderApp({
      initialEntries: ['/learn/review?deckId=trainer-default-deck&mode=listening'],
    })
    expect(await screen.findByText('Listen and recall')).toBeInTheDocument()
    const fallback = screen.getByRole('button', {
      name: 'Play browser voice (fallback)',
    })
    expect(
      screen.getByText(/Browser voice is a fallback generated on this device, not retained card audio or PONS audio\./),
    ).toBeInTheDocument()
    await userEvent.setup().click(fallback)
    expect(speak).toHaveBeenCalledTimes(1)
  })

  it('remains usable in memory with a visible warning when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined)
    resetMemoryStorage()
    const user = userEvent.setup()
    renderApp({ initialEntries: ['/learn'] })

    expect(await screen.findByText('Browser storage unavailable')).toBeInTheDocument()
    expect(
      screen.getByText(/trainer decks, cards, reviews and history changes work in memory only/),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Vocabulary trainer' }),
    ).toBeInTheDocument()
    await user.type(screen.getByLabelText('New deck name'), 'Memory deck')
    await user.click(screen.getByRole('button', { name: 'Create deck' }))
    expect(await screen.findByText('Deck “Memory deck” created.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Memory deck' })).toBeInTheDocument()
    expect(screen.getByText('Browser storage unavailable')).toBeInTheDocument()
  })
})
