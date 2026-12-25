import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const PARSE_FIXTURES: Record<string, unknown> = {
  gehen: JSON.parse(
    readFileSync(
      `${process.cwd()}/src/tests/fixtures/wiktionary/parse-gehen.json`,
      'utf8',
    ),
  ) as unknown,
  geht: JSON.parse(
    readFileSync(
      `${process.cwd()}/src/tests/fixtures/wiktionary/parse-geht.json`,
      'utf8',
    ),
  ) as unknown,
}

async function mockWiktionary(page: Page) {
  await page.route(/^https:\/\/[a-z-]+\.wiktionary\.org\//, async (route) => {
    const url = new URL(route.request().url())
    const action = url.searchParams.get('action')
    if (action === 'opensearch') {
      const search = url.searchParams.get('search') ?? ''
      await route.fulfill({ json: [search, search ? [search] : []] })
      return
    }
    if (action === 'parse') {
      const pageTitle = url.searchParams.get('page') ?? ''
      const payload = PARSE_FIXTURES[pageTitle]
      if (payload) {
        await route.fulfill({ json: payload })
      } else {
        await route.fulfill({
          json: { error: { code: 'missingtitle', info: 'The page does not exist.' } },
        })
      }
      return
    }
    await route.fulfill({ status: 404, body: '' })
  })
}

async function mockMyMemory(page: Page, translations: Record<string, string>) {
  await page.route(/^https:\/\/api\.mymemory\.translated\.net\//, async (route) => {
    const url = new URL(route.request().url())
    const query = url.searchParams.get('q') ?? ''
    await route.fulfill({
      json: {
        responseStatus: 200,
        responseDetails: '',
        responseData: {
          translatedText: translations[query] ?? `translated:${query}`,
          match: 1,
        },
      },
    })
  })
}

async function analyzeAccessibility(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    results.violations,
    results.violations.map((violation) => `${violation.id}: ${violation.help}`).join('\n'),
  ).toEqual([])
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)
}

async function addFirstMatchingToTrainer(page: Page, pattern: RegExp) {
  const button = page.getByRole('button', { name: pattern }).first()
  await expect(button).toBeVisible()
  const before = await page.getByText('Added to trainer', { exact: true }).count()
  await button.click()
  await expect(page.getByText('Added to trainer', { exact: true })).toHaveCount(before + 1)
}

async function openGehenEntry(page: Page) {
  await mockWiktionary(page)
  await page.goto('/translate/german-english/gehen')
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
}

test('creates cards from dictionary senses and examples, manages decks and keeps state after reload', async ({
  page,
}) => {
  await openGehenEntry(page)
  await addFirstMatchingToTrainer(page, /^Add to trainer: sense:/)
  await addFirstMatchingToTrainer(page, /^Add to trainer: example:/)

  await page.goto('/learn')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Vocabulary trainer' }),
  ).toBeVisible()
  await expect(page.getByText('Browser storage unavailable')).toHaveCount(0)
  const defaultRow = page.locator('li.trainer-deck', { hasText: 'Default deck' })
  await expect(defaultRow).toContainText('0 due')
  await expect(defaultRow).toContainText('2 new')
  await expect(defaultRow).toContainText('2 total')

  await page.getByLabel('New deck name').fill('Study')
  await page.getByRole('button', { name: 'Create deck' }).click()
  await expect(page.getByText('Deck “Study” created.')).toBeVisible()
  const studyRow = page.locator('li.trainer-deck', { hasText: 'Study' })
  await expect(studyRow).toBeVisible()

  await page.getByLabel('Deck for new cards').selectOption({ label: 'Study' })
  await page.getByRole('button', { name: /^Move to deck: sense / }).first().click()
  await expect(page.getByText(/Moved sense .* to “Study”\./)).toBeVisible()
  await expect(page.getByRole('button', { name: /^In this deck: sense / }).first()).toBeDisabled()
  await expect(studyRow).toContainText('0 due')
  await expect(studyRow).toContainText('1 new')
  await expect(studyRow).toContainText('1 total')
  await expect(defaultRow).toContainText('1 new')
  await expect(defaultRow).toContainText('1 total')

  await page.getByRole('link', { name: 'Open deck: Study' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Study' })).toBeVisible()
  const cardRow = page.locator('li.trainer-card-row')
  await expect(cardRow).toHaveCount(1)
  await expect(cardRow).toContainText(/1 retained audio file|2 retained audio files/)
  await expect(cardRow).toContainText('Answer:')
  await expect(cardRow).toContainText('Context:')

  await page.getByLabel('Deck name').fill('Travel')
  await page.getByRole('button', { name: 'Save deck name' }).click()
  await expect(page.getByText('Deck renamed to “Travel”.')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Travel' })).toBeVisible()

  await page.getByRole('button', { name: /^Suspend card:/ }).click()
  await expect(page.getByText(/Suspended card “gehen”\./)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Resume card:/ })).toBeVisible()
  await expect(page.locator('article.trainer-page')).toContainText('1 suspended')

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Travel' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Resume card:/ })).toBeVisible()
  await expect(page.locator('article.trainer-page')).toContainText('1 suspended')

  await page.getByRole('button', { name: /^Resume card:/ }).click()
  await expect(page.getByText(/Resumed card “gehen”\./)).toBeVisible()
  await page.getByRole('button', { name: /^Delete card:/ }).click()
  await expect(page.getByText(/Delete the card “gehen”/)).toBeVisible()
  await page.getByRole('button', { name: 'Confirm delete' }).click()
  await expect(page.getByText('Deleted card “gehen”.')).toBeVisible()
  await expect(page.getByText(/No cards in this deck yet/)).toBeVisible()

  await page.goto('/learn')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Vocabulary trainer' }),
  ).toBeVisible()
  await expect(page.locator('li.trainer-deck', { hasText: 'Travel' })).toContainText('0 total')
  await analyzeAccessibility(page)
  await expectNoHorizontalOverflow(page)
})

test('runs keyboard flashcard review, persists statistics and resets card progress', async ({
  page,
}) => {
  await openGehenEntry(page)
  await addFirstMatchingToTrainer(page, /^Add to trainer: sense:/)

  await page.goto('/learn/review?deckId=trainer-default-deck&mode=flashcard')
  await expect(page.getByText('Card 1 of 1 · New card')).toBeVisible()
  await expect(page.getByText('Prompt', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Review session' })).toBeVisible()

  await page.keyboard.press('Space')
  await expect(page.locator('.trainer-review-card__label', { hasText: 'Answer' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Again/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Hard/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Good/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Easy/ })).toBeVisible()

  await page.keyboard.press('3')
  await expect(
    page.getByRole('heading', { name: 'Review session complete' }),
  ).toBeVisible()
  await expect(page.getByText(/You reviewed 1 card in flashcard mode\./)).toBeVisible()

  await page.getByRole('link', { name: 'Back to vocabulary trainer' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Vocabulary trainer' }),
  ).toBeVisible()
  const stats = page.locator('.trainer-stats__grid')
  await expect(stats.locator('div', { hasText: 'Reviews today' })).toContainText('1 / 20')
  await expect(stats.locator('div', { hasText: 'Streak' })).toContainText('1 day')
  await expect(stats.locator('div', { hasText: 'Total reviews' })).toContainText('1')
  await expect(stats.locator('div', { hasText: 'Recall accuracy' })).toContainText('100%')
  const defaultRow = page.locator('li.trainer-deck', { hasText: 'Default deck' })
  await expect(defaultRow).toContainText('0 due')
  await expect(defaultRow).toContainText('0 new')
  await expect(defaultRow).toContainText('1 total')
  await analyzeAccessibility(page)
  await expectNoHorizontalOverflow(page)

  await page.reload()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Vocabulary trainer' }),
  ).toBeVisible()
  await expect(
    page.locator('.trainer-stats__grid div', { hasText: 'Reviews today' }),
  ).toContainText('1 / 20')
  await expect(
    page.locator('.trainer-stats__grid div', { hasText: 'Streak' }),
  ).toContainText('1 day')

  await page.goto('/learn/decks/trainer-default-deck')
  await expect(page.getByRole('heading', { level: 1, name: 'Default deck' })).toBeVisible()
  const resetButton = page.getByRole('button', { name: /^Reset progress:/ })
  await expect(resetButton).toBeEnabled()
  await resetButton.click()
  await expect(page.getByText(/Reset progress for “gehen”\./)).toBeVisible()
  await expect(page.getByText(/New card — due now/)).toBeVisible()
  await expect(resetButton).toBeDisabled()
})

test('multiple-choice review uses unique local distractors and completes the session', async ({
  page,
}) => {
  await openGehenEntry(page)
  await addFirstMatchingToTrainer(page, /^Add to trainer: sense:/)
  await addFirstMatchingToTrainer(page, /^Add to trainer: example:/)

  await page.goto('/learn/review?deckId=trainer-default-deck&mode=multiple-choice')
  await expect(page.getByText('Choose the answer')).toBeVisible()
  await expect(page.getByText('Card 1 of 2 · New card')).toBeVisible()
  const options = page.locator('.trainer-option')
  await expect(options.first()).toBeVisible()
  expect(await options.count()).toBeGreaterThanOrEqual(2)
  const optionTexts = (await options.allTextContents()).map((text) =>
    text.replace(/^\s*\d+\s*/, '').trim(),
  )
  expect(new Set(optionTexts).size).toBe(optionTexts.length)

  await page.keyboard.press('1')
  await expect(page.locator('.trainer-feedback')).toContainText(/Correct|Incorrect/)
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(page.getByText('Card 2 of 2 · New card')).toBeVisible()
  await expect(page.locator('.trainer-option').first()).toBeVisible()
  await page.locator('.trainer-option').first().click()
  await expect(page.locator('.trainer-feedback')).toContainText(/Correct|Incorrect/)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(
    page.getByRole('heading', { name: 'Review session complete' }),
  ).toBeVisible()
  await expect(
    page.getByText(/You reviewed 2 cards in multiple choice mode\./),
  ).toBeVisible()
})

test('typed review normalizes answers without flattering near misses as exact', async ({
  page,
}) => {
  await openGehenEntry(page)
  await addFirstMatchingToTrainer(page, /^Add to trainer: sense:/)

  await page.goto('/learn/review?deckId=trainer-default-deck&mode=typed')
  await expect(page.getByText('Type the answer')).toBeVisible()
  await expect(page.getByLabel('Accent marks')).toHaveValue('required')
  await page.getByLabel('Your answer').fill('definitely not the definition')
  await page.getByRole('button', { name: 'Check answer' }).click()
  await expect(page.locator('.trainer-feedback')).toHaveText(
    'Incorrect — the answer does not match.',
  )
  await expect(page.locator('.trainer-review-card__back')).toContainText('Expected answer:')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(
    page.getByRole('heading', { name: 'Review session complete' }),
  ).toBeVisible()
})

test('listening review offers retained card audio and reveals the answer', async ({ page }) => {
  await openGehenEntry(page)
  await addFirstMatchingToTrainer(page, /^Add to trainer: sense:/)

  await page.goto('/learn/review?deckId=trainer-default-deck&mode=listening')
  await expect(page.getByText('Listen and recall')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play retained pronunciation' })).toBeVisible()
  await expect(page.getByText(/Retained pronunciation audio saved with this card/)).toBeVisible()
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.locator('.trainer-review-card__back')).toBeVisible()
  await expect(page.locator('.trainer-review-card__answer')).toContainText('Answer')
})

test('listening review is clearly blocked when no audio or speech fallback exists', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: undefined,
    })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: undefined,
    })
  })
  await mockMyMemory(page, { 'Hello.': 'Hallo.' })
  await page.goto('/phrasebook/english-german')
  const card = page.getByRole('article', { name: 'Hello.' })
  await card.getByRole('button', { name: 'Translate to German' }).click()
  await expect(card.getByText('Hallo.', { exact: true })).toBeVisible()
  await card
    .getByRole('button', { name: 'Add to trainer: phrasebook phrase “Hello.”' })
    .click()
  await expect(
    card.getByRole('button', { name: 'Added to trainer: phrasebook phrase “Hello.”' }),
  ).toBeDisabled()

  await page.goto('/learn/review?deckId=trainer-default-deck&mode=listening')
  await expect(page.getByText('Listening review unavailable')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Listening' })).toBeDisabled()
  await expect(
    page.getByText(/retained playable audio.*does not support speech synthesis/i),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /browser voice/ })).toHaveCount(0)
})

test('trainer warns visibly and works in memory when IndexedDB is unavailable', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      value: undefined,
    })
  })
  await page.goto('/learn')
  await expect(page.getByText('Browser storage unavailable')).toBeVisible()
  await expect(
    page.getByText(/trainer decks, cards, reviews and history changes work in memory only/),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Vocabulary trainer' }),
  ).toBeVisible()

  await page.getByLabel('New deck name').fill('Memory deck')
  await page.getByRole('button', { name: 'Create deck' }).click()
  await expect(page.getByText('Deck “Memory deck” created.')).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 3, name: 'Memory deck' }),
  ).toBeVisible()

  await page.reload()
  await expect(
    page.getByRole('heading', { level: 3, name: 'Memory deck' }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('heading', { level: 3, name: 'Default deck' }),
  ).toBeVisible()
})

test('version 3 backup round-trips trainer cards and repeated imports do not duplicate them', async ({
  page,
}) => {
  await openGehenEntry(page)
  await addFirstMatchingToTrainer(page, /^Add to trainer: sense:/)

  await page.goto('/saved')
  await expect(page.getByRole('heading', { level: 1, name: 'Saved library' })).toBeVisible()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON backup' }).click()
  const download = await downloadPromise
  const downloadPath = await download.path()
  expect(downloadPath).toBeTruthy()
  const exported = JSON.parse(readFileSync(downloadPath as string, 'utf8')) as {
    version: number
    trainerCards: unknown[]
    trainerDecks: unknown[]
  }
  expect(exported.version).toBe(3)
  expect(exported.trainerCards).toHaveLength(1)
  expect(exported.trainerDecks.length).toBeGreaterThanOrEqual(1)
  await expect(page.getByText(/backup format version 3/)).toBeVisible()

  const fileInput = page.getByLabel('Backup JSON file')
  await fileInput.setInputFiles(downloadPath as string)
  await page.getByRole('button', { name: 'Import backup' }).click()
  await expect(page.getByText('Import report')).toBeVisible()
  await expect(
    page.getByText(/Trainer cards: 0 added, 0 replaced, 1 skipped\./),
  ).toBeVisible()

  await page.reload()
  await page.getByLabel('Backup JSON file').setInputFiles(downloadPath as string)
  await page.getByRole('button', { name: 'Import backup' }).click()
  await expect(page.getByText('Import report')).toBeVisible()
  await expect(
    page.getByText(/Trainer cards: 0 added, 0 replaced, 1 skipped\./),
  ).toBeVisible()

  await page.goto('/learn')
  const defaultRow = page.locator('li.trainer-deck', { hasText: 'Default deck' })
  await expect(defaultRow).toContainText('1 total')
  await page.getByRole('link', { name: 'Open deck: Default deck' }).click()
  await expect(page.locator('li.trainer-card-row')).toHaveCount(1)
})
