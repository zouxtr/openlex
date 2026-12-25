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

test('saved library edits profile, collections, notes, tags and favorites, persists after reload and deletes with confirmation', async ({
  page,
}) => {
  await mockWiktionary(page)
  await page.goto('/translate/german-english/gehen')
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  await page.locator('.save-button').first().click()
  await expect(page.locator('.save-button').first()).toHaveText('Saved')

  await page.goto('/saved')
  await expect(page.getByRole('heading', { level: 1, name: 'Saved library' })).toBeVisible()
  await expect(page.getByText('No optional local profile is set.')).toBeVisible()

  await page.getByLabel('Display name').fill('Ada')
  await page.getByRole('button', { name: 'Save local profile' }).click()
  await expect(page.getByText('Local profile saved as “Ada”.')).toBeVisible()
  await expect(page.getByText(/Local profile: Ada/)).toBeVisible()

  const collections = page.locator('section', { has: page.getByRole('heading', { name: 'Collections' }) })
  await collections.getByLabel('New collection name').fill('Travel')
  await collections.getByRole('button', { name: 'Create collection' }).click()
  await expect(page.getByText('Collection “Travel” created.')).toBeVisible()

  const card = page.locator('article.saved-item', { hasText: 'gehen' })
  await expect(card.getByRole('heading', { level: 3, name: /gehen Sense/ })).toBeVisible()
  await card.getByRole('button', { name: 'Edit saved word: gehen' }).click()
  await card.getByLabel('Note').fill('Remember the plural.')
  await card.getByLabel('Tags (comma separated)').fill('irregular, travel')
  await card.getByLabel('Collection').selectOption({ label: 'Travel' })
  await card.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved edits for “gehen”.')).toBeVisible()

  await card.getByRole('button', { name: 'Add favorite: gehen' }).click()
  await expect(page.getByText('Marked “gehen” as a favorite.')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Remove favorite: gehen' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  await page.reload()
  await expect(page.getByText(/Local profile: Ada/)).toBeVisible()
  const reloadedCard = page.locator('article.saved-item', { hasText: 'gehen' })
  await expect(reloadedCard).toBeVisible()
  await expect(reloadedCard.getByText('Remember the plural.')).toBeVisible()
  await expect(reloadedCard.getByText('#irregular')).toBeVisible()
  await expect(reloadedCard.getByText('#travel')).toBeVisible()
  await expect(reloadedCard.getByRole('button', { name: 'Remove favorite: gehen' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(reloadedCard.getByRole('link', { name: 'Open fresh lookup for gehen' })).toHaveAttribute(
    'href',
    '/translate/german-english/gehen',
  )

  const savedSection = page.locator('section', { has: page.getByRole('heading', { name: 'Saved words' }) })
  await savedSection.getByLabel('Collection').selectOption({ label: 'Travel' })
  await expect(reloadedCard).toBeVisible()
  await savedSection.getByLabel('Tag', { exact: true }).selectOption('travel')
  await savedSection.getByLabel('Favorites only').check()
  await expect(savedSection.getByText(/Showing 1 of 1 saved word/)).toBeVisible()

  await reloadedCard.getByRole('button', { name: 'Delete saved word: gehen' }).click()
  await expect(
    page.getByText(/Delete “gehen” \(sense\) from saved words\? This cannot be undone\./),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(reloadedCard).toBeVisible()

  await reloadedCard.getByRole('button', { name: 'Delete saved word: gehen' }).click()
  await page.getByRole('button', { name: 'Confirm delete' }).click()
  await expect(page.getByText('Deleted saved word “gehen”.')).toBeVisible()
  await expect(page.getByText('No saved words yet')).toBeVisible()

  const travelRow = collections.locator('li.collection-row', { hasText: 'Travel' })
  await travelRow.getByRole('button', { name: 'Delete collection: Travel' }).click()
  await page.getByRole('button', { name: 'Confirm delete' }).click()
  await expect(page.getByText('Collection “Travel” deleted. Saved words were kept.')).toBeVisible()
  await expect(collections.getByText('No collections yet.')).toBeVisible()
  await analyzeAccessibility(page)
  await expectNoHorizontalOverflow(page)
})

test('lookup history deduplicates refreshes, opens fresh lookups and clears only with confirmation', async ({
  page,
}) => {
  await mockWiktionary(page)
  await page.goto('/translate/german-english/gehen')
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'gehen' })).toBeVisible()

  await page.goto('/translate/german-english/geht')
  await expect(page.getByText(/English dictionary meanings|German dictionary meanings/).first()).toBeVisible()

  await page.goto('/recent')
  await expect(page.getByRole('heading', { level: 1, name: 'Recent lookups' })).toBeVisible()
  await expect(page.getByText(/2 dictionary lookups and 0 text translations stored\./)).toBeVisible()
  await analyzeAccessibility(page)
  const gehenEntry = page.locator('li.history-entry', { hasText: 'gehen' })
  await expect(gehenEntry.getByRole('link', { name: 'Open lookup for gehen' })).toHaveAttribute(
    'href',
    '/translate/german-english/gehen',
  )
  await expect(page.locator('li.history-entry', { hasText: 'geht' })).toHaveCount(1)

  await gehenEntry.getByRole('link', { name: 'Open lookup for gehen' }).click()
  await expect(page).toHaveURL(/\/translate\/german-english\/gehen$/)
  await expect(page.getByRole('heading', { level: 1, name: 'gehen' })).toBeVisible()

  await page.goto('/recent')
  await page.getByRole('button', { name: 'Delete dictionary lookup for geht' }).click()
  await expect(page.getByText('Deleted dictionary lookup “geht” from history.')).toBeVisible()
  await expect(page.getByText(/1 dictionary lookup and 0 text translations stored\./)).toBeVisible()

  await page.getByRole('button', { name: 'Clear all history' }).click()
  await expect(
    page.getByText(
      /Delete all 1 dictionary lookup and 0 text translations from this browser\? Saved words, collections, preferences and cached responses are kept\. This cannot be undone\./,
    ),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('li.history-entry')).toHaveCount(1)

  await page.getByRole('button', { name: 'Clear all history' }).click()
  await page.getByRole('button', { name: 'Confirm clear history' }).click()
  await expect(
    page.getByText(/Cleared history: removed 1 dictionary lookup and 0 text translations\. Saved words, collections, preferences and cached responses were kept\./),
  ).toBeVisible()
  await expect(page.getByText('No history yet')).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('backup export is versioned, malformed imports preserve data and conflicts are reported explicitly', async ({
  page,
}) => {
  await mockWiktionary(page)
  await page.goto('/translate/german-english/gehen')
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  await page.locator('.save-button').first().click()
  await expect(page.locator('.save-button').first()).toHaveText('Saved')

  await page.goto('/saved')
  await expect(page.getByRole('heading', { level: 1, name: 'Saved library' })).toBeVisible()
  await page.getByLabel('Display name').fill('Backup user')
  await page.getByRole('button', { name: 'Save local profile' }).click()
  await expect(page.getByText('Local profile saved as “Backup user”.')).toBeVisible()

  const collections = page.locator('section', { has: page.getByRole('heading', { name: 'Collections' }) })
  await collections.getByLabel('New collection name').fill('Travel')
  await collections.getByRole('button', { name: 'Create collection' }).click()
  await expect(page.getByText('Collection “Travel” created.')).toBeVisible()

  const card = page.locator('article.saved-item', { hasText: 'gehen' })
  await card.getByRole('button', { name: 'Edit saved word: gehen' }).click()
  await card.getByLabel('Note').fill('Current note')
  await card.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved edits for “gehen”.')).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON backup' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^openlex-backup-\d{4}-\d{2}-\d{2}\.json$/)
  const downloadPath = await download.path()
  expect(downloadPath).toBeTruthy()
  const exportedRaw = readFileSync(downloadPath as string, 'utf8')
  const exported = JSON.parse(exportedRaw) as {
    format: string
    version: number
    profile: { displayName: string }
    collections: Array<{ id: string; name: string }>
    savedItems: Array<{ note: string; tags: string[]; id: string }>
    lookupHistory: unknown[]
  }
  expect(exported.format).toBe('openlex-backup')
  expect(exported.version).toBe(3)
  expect(exported.profile.displayName).toBe('Backup user')
  expect(exported.savedItems).toHaveLength(1)
  expect(exported.savedItems[0]!.note).toBe('Current note')
  expect(exported.lookupHistory).toHaveLength(1)
  expect(exportedRaw).not.toMatch(/apiKey|providerSettings|apiCache|sourceCharacters/)
  await expect(
    page.getByText(/It includes only user-owned records and normalized lexical snapshots; cached responses and custom provider endpoints or API keys are excluded\./),
  ).toBeVisible()

  const fileInput = page.getByLabel('Backup JSON file')
  await fileInput.setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{not valid json'),
  })
  await page.getByRole('button', { name: 'Import backup' }).click()
  await expect(page.getByRole('alert')).toContainText(
    'Existing local data was left unchanged.',
  )
  await expect(card.getByText('Current note')).toBeVisible()
  await expect(collections.locator('li.collection-row', { hasText: 'Travel' })).toHaveCount(1)

  const incoming = structuredClone(exported) as typeof exported & {
    savedItems: Array<{ note: string; tags: string[]; id: string }>
  }
  incoming.savedItems[0]!.note = 'Backup note'
  incoming.savedItems[0]!.tags = ['backup']
  incoming.collections.push({
    id: 'collection-imported',
    name: 'Imported',
    createdAt: 1,
    updatedAt: 1,
  } as (typeof incoming.collections)[number])
  const backupBuffer = Buffer.from(JSON.stringify(incoming), 'utf8')

  await fileInput.setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: backupBuffer,
  })
  await page.getByRole('button', { name: 'Import backup' }).click()
  await expect(
    page.getByText(
      /Imported backup: added 1, replaced 0 and skipped 3 conflicting records\. Existing records were kept on conflict\./,
    ),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Import report' })).toBeVisible()
  await expect(page.getByText(/Collections: 1 added, 0 replaced, 1 skipped\./)).toBeVisible()
  await expect(page.getByText(/Saved words: 0 added, 0 replaced, 1 skipped\./)).toBeVisible()
  await expect(page.getByText(/Dictionary lookups: 0 added, 0 replaced, 1 skipped\./)).toBeVisible()
  await expect(collections.locator('li.collection-row', { hasText: 'Imported' })).toHaveCount(1)
  await expect(card.getByText('Current note')).toBeVisible()
  await expect(card.getByText('#backup')).toHaveCount(0)

  await page.getByLabel('When a record already exists').selectOption('replace')
  await fileInput.setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: backupBuffer,
  })
  await page.getByRole('button', { name: 'Import backup' }).click()
  await expect(
    page.getByText(
      /Imported backup: added 0, replaced 4 and skipped 0 conflicting records\. Existing records were replaced when identifiers matched\./,
    ),
  ).toBeVisible()
  await expect(card.getByText('Backup note')).toBeVisible()
  await expect(card.getByText('#backup')).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('destructive local data clears are separate, confirmed and describe exactly what is kept', async ({
  page,
}) => {
  await mockWiktionary(page)
  await page.goto('/translate/german-english/gehen')
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  await page.locator('.save-button').first().click()
  await expect(page.locator('.save-button').first()).toHaveText('Saved')

  await page.goto('/saved')
  await expect(page.getByRole('heading', { level: 1, name: 'Saved library' })).toBeVisible()
  const dataSection = page.locator('section', { has: page.getByRole('heading', { name: 'Profile, backup and local data' }) })
  await expect(dataSection.getByLabel('Stored local data counts')).toBeVisible()

  await dataSection.getByRole('button', { name: 'Clear history' }).click()
  await expect(
    dataSection.getByText(
      /Delete 1 dictionary lookup and 0 text translation entries from this browser\? Saved words, collections, preferences and cached responses are kept\. This cannot be undone\./,
    ),
  ).toBeVisible()
  await dataSection.getByRole('button', { name: 'Confirm clear history' }).click()
  await expect(
    dataSection.getByText(
      /Cleared history: removed 1 dictionary lookup and 0 text translation entries\. Saved words, collections, preferences and cached responses were kept\./,
    ),
  ).toBeVisible()
  await expect(page.locator('article.saved-item', { hasText: 'gehen' })).toBeVisible()

  await dataSection.getByRole('button', { name: 'Clear all local data' }).click()
  await expect(
    dataSection.getByText(
      /Delete everything OpenLex stores in this browser: preferences including appearance and language pair, optional local profile, saved words and snapshots, collections, trainer decks, cards and review history, lookup and text translation history, cached responses, and custom translation provider settings including any stored API key\. This cannot be undone\./,
    ),
  ).toBeVisible()
  await dataSection.getByRole('button', { name: 'Confirm clear all local data' }).click()
  await expect(
    dataSection.getByText(
      /Cleared all OpenLex local data in this browser, including preferences, profile, saved words, collections, trainer decks, cards and reviews, history, cached responses and custom provider settings\. Appearance and language pair were reset to defaults\./,
    ),
  ).toBeVisible()
  await expect(page.getByText('No saved words yet', { exact: true })).toBeVisible()
  await expect(dataSection.getByRole('button', { name: 'Clear history' })).toBeDisabled()
  await expect(dataSection.getByRole('button', { name: 'Clear all local data' })).toBeDisabled()
  await expectNoHorizontalOverflow(page)
})

test('storage-unavailable mode warns clearly and remains usable in memory until reload', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      value: undefined,
    })
  })
  await page.goto('/saved')

  await expect(page.getByText('Browser storage unavailable')).toBeVisible()
  await expect(
    page.getByText(/work in memory only for this visit and will disappear on\s+reload/),
  ).toBeVisible()

  const collections = page.locator('section', { has: page.getByRole('heading', { name: 'Collections' }) })
  await collections.getByLabel('New collection name').fill('Memory only')
  await collections.getByRole('button', { name: 'Create collection' }).click()
  await expect(page.getByText('Collection “Memory only” created.')).toBeVisible()
  await expect(collections.locator('li.collection-row', { hasText: 'Memory only' })).toHaveCount(1)

  await page.reload()
  await expect(page.getByText('Browser storage unavailable')).toBeVisible()
  await expect(collections.getByText('No collections yet.')).toBeVisible()
  await expectNoHorizontalOverflow(page)
})
