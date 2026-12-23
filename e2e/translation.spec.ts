import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

async function mockMyMemory(
  page: Page,
  translations: Record<string, string>,
): Promise<string[]> {
  const requests: string[] = []
  await page.route(/^https:\/\/api\.mymemory\.translated\.net\//, async (route) => {
    const url = new URL(route.request().url())
    const query = url.searchParams.get('q') ?? ''
    requests.push(query)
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
  return requests
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)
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

test('text translation supports pair controls and confirms auto-detected sources before sending', async ({
  page,
}) => {
  const requests = await mockMyMemory(page, {})
  await page.goto('/text/english-german')
  const workspace = page.locator('.text-translation-page')

  const hasVoiceRecognition = await page.evaluate(
    () => 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window,
  )
  if (hasVoiceRecognition) {
    await expect(workspace.getByRole('button', { name: 'Start voice input' })).toBeVisible()
  } else {
    await expect(workspace.getByRole('button', { name: 'Start voice input' })).toHaveCount(0)
  }

  await workspace.getByLabel('Target language').selectOption('fr')
  await expect(page).toHaveURL(/\/text\/english-french$/)
  await workspace.getByRole('button', { name: 'Swap languages' }).click()
  await expect(page).toHaveURL(/\/text\/french-english$/)
  await expect(workspace.getByLabel('Source language', { exact: true })).toHaveValue('fr')
  await expect(workspace.getByLabel('Target language')).toHaveValue('en')

  const frenchText = 'Bonjour, comment allez-vous aujourd’hui ?'
  const textarea = workspace.getByLabel('Text to translate')
  await textarea.fill(frenchText)
  await expect(workspace.locator('.text-translation__count')).toHaveText(
    `${Array.from(frenchText).length} characters`,
  )
  await workspace.getByLabel(/Auto-detect source language before translating/).check()
  await workspace.getByRole('button', { name: 'Translate' }).click()
  await expect(workspace.getByText('Confirm detected source language')).toBeVisible()
  await expect(
    workspace.getByText('Detected French. Confirm it or choose the source language manually.'),
  ).toBeVisible()
  expect(requests).toHaveLength(0)

  await workspace.getByRole('button', { name: 'Use French as source' }).click()
  await expect(workspace.locator('.text-translation__output')).toHaveText(
    `translated:${frenchText}`,
  )
  expect(requests).toEqual([frenchText])

  await workspace.getByRole('button', { name: 'Clear' }).click()
  await expect(textarea).toHaveValue('')
  await expect(workspace.locator('.text-translation__output')).toHaveCount(0)
  await expect(workspace.locator('.text-translation__count')).toHaveText('0 characters')
  await expect(workspace.getByRole('button', { name: 'Clear' })).toBeDisabled()
  await expectNoHorizontalOverflow(page)
})

test('text translation translates chunks, reuses cached chunks, and adapts its pane layout', async ({
  page,
}, testInfo) => {
  const requests = await mockMyMemory(page, {
    'Hello.': 'Hallo.',
    'Thank you.': 'Danke.',
  })
  await page.goto('/text/english-german')
  const workspace = page.locator('.text-translation-page')

  await expect(
    page.getByRole('heading', { level: 1, name: 'Text translation' }),
  ).toBeVisible()
  const textarea = workspace.getByLabel('Text to translate')
  await textarea.fill('Hello.\nThank you.')
  await workspace.getByRole('button', { name: 'Translate' }).click()

  const output = workspace.locator('.text-translation__output')
  await expect(output).toHaveText('Hallo.\nDanke.')
  await expect(workspace.getByText('Machine translation', { exact: true })).toBeVisible()
  await expect(workspace.locator('.translation-disclaimer')).toContainText(
    'not an editorial or native-speaker translation',
  )
  await expect(workspace.getByText(/Local usage estimate:/)).toBeVisible()
  await expect(workspace.getByText(/local and non-authoritative/)).toBeVisible()
  await expect(workspace.getByRole('button', { name: 'Copy translation' })).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(new Set(requests)).toEqual(new Set(['Hello.', 'Thank you.']))

  const inputPane = workspace.locator('.text-pane--input')
  const outputPane = workspace.locator('.text-pane--output')
  const inputBox = await inputPane.boundingBox()
  const outputBox = await outputPane.boundingBox()
  expect(inputBox).not.toBeNull()
  expect(outputBox).not.toBeNull()
  if (!inputBox || !outputBox) return
  if (testInfo.project.name === 'desktop') {
    expect(Math.abs(inputBox.y - outputBox.y)).toBeLessThan(4)
    expect(outputBox.x).toBeGreaterThanOrEqual(inputBox.x + inputBox.width - 2)
  } else {
    expect(outputBox.y).toBeGreaterThanOrEqual(inputBox.y + inputBox.height - 2)
    expect(Math.abs(inputBox.x - outputBox.x)).toBeLessThan(4)
  }
  await expectNoHorizontalOverflow(page)

  if (testInfo.project.name === 'desktop') {
    await analyzeAccessibility(page)
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  const screenshotPath = testInfo.outputPath(
    `text-translation-${testInfo.project.name}.png`,
  )
  await page.screenshot({ path: screenshotPath, fullPage: true })
  await testInfo.attach(`text-translation-${testInfo.project.name}`, {
    path: screenshotPath,
    contentType: 'image/png',
  })

  await workspace.getByRole('button', { name: 'Clear' }).click()
  await expect(output).toHaveCount(0)
  await workspace.getByLabel('Text to translate').fill('Hello.\nThank you.')
  await workspace.getByRole('button', { name: 'Translate' }).click()
  await expect(workspace.locator('.text-translation__output')).toHaveText('Hallo.\nDanke.')
  expect(requests).toHaveLength(2)
  await expect(
    workspace.getByText(/0 chunks from provider, 2 cached of 2 total/),
  ).toBeVisible()
})

test('phrasebook shows attribution, translates on demand, caches after reload and deduplicates saves', async ({
  page,
}, testInfo) => {
  const requests = await mockMyMemory(page, { 'Hello.': 'Hallo.' })
  await page.goto('/phrasebook/english-german')

  await expect(page.getByRole('heading', { level: 1, name: 'Phrasebook' })).toBeVisible()
  await expect(page.getByText('English source phrases')).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'CC0 1.0 Universal (Public Domain Dedication)' }),
  ).toHaveAttribute('href', 'https://creativecommons.org/publicdomain/zero/1.0/')
  await expect(page.getByText(/not PONS content/)).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Phrasebook categories' })).toBeVisible()

  let card = page.getByRole('article', { name: 'Hello.' })
  await expect(card).toBeVisible()
  await expect(card.getByText('Hallo.')).toHaveCount(0)
  await card.getByRole('button', { name: 'Translate to German' }).click()
  await expect(card.getByText('Hallo.', { exact: true })).toBeVisible()
  expect(requests).toHaveLength(1)
  await expect(card.getByText('Machine translation', { exact: true })).toBeVisible()
  await expect(card.getByText(/not an editorial or native-speaker translation/)).toBeVisible()
  await expect(card.getByRole('link', { name: 'MyMemory' })).toBeVisible()

  await card.getByRole('button', { name: 'Save to Saved words: phrasebook phrase “Hello.”', exact: true }).click()
  await expect(card.getByRole('button', { name: 'Saved: phrasebook phrase “Hello.”', exact: true })).toBeDisabled()
  await card
    .getByRole('button', { name: 'Add to trainer: phrasebook phrase “Hello.”' })
    .click()
  await expect(
    card.getByRole('button', { name: 'Added to trainer: phrasebook phrase “Hello.”' }),
  ).toBeDisabled()
  await expectNoHorizontalOverflow(page)

  if (testInfo.project.name === 'desktop') {
    await analyzeAccessibility(page)
  }

  await page.reload()
  card = page.getByRole('article', { name: 'Hello.' })
  await card.getByRole('button', { name: 'Translate to German' }).click()
  await expect(card.getByText('Hallo.', { exact: true })).toBeVisible()
  expect(requests).toHaveLength(1)
  await expect(
    card.getByText(/This result came from the local translation cache/),
  ).toBeVisible()
  await expect(card.getByRole('button', { name: 'Saved: phrasebook phrase “Hello.”', exact: true })).toBeDisabled()
  await expect(
    card.getByRole('button', { name: 'Added to trainer: phrasebook phrase “Hello.”' }),
  ).toBeDisabled()
  await expectNoHorizontalOverflow(page)
})

test('phrasebook shows an honest unsupported-source notice', async ({ page }) => {
  await page.goto('/phrasebook/french-german')

  await expect(page.getByText('No phrasebook source pack for French yet')).toBeVisible()
  await expect(page.locator('.phrase-card')).toHaveCount(0)
  await expect(
    page.getByRole('link', { name: 'English phrases to German' }),
  ).toHaveAttribute('href', '/phrasebook/english-german')
  await expect(page.getByRole('link', { name: 'Open text translation' })).toHaveAttribute(
    'href',
    '/text/french-german',
  )
  await expectNoHorizontalOverflow(page)
})

test('custom LibreTranslate endpoint settings drive translation and keep the key out of the URL', async ({
  page,
}) => {
  const bodies: Record<string, string>[] = []
  await page.route('https://translate.example/api/translate', async (route) => {
    const body = route.request().postDataJSON() as Record<string, string>
    bodies.push(body)
    await route.fulfill({ json: { translatedText: 'Hallo.' } })
  })

  await page.goto('/text/english-german')
  const workspace = page.locator('.text-translation-page')
  await workspace.locator('.provider-settings > summary').click()
  await workspace.getByLabel('Custom endpoint URL').fill('https://translate.example/api')
  await workspace.getByLabel('API key (optional)').fill('secret-key')
  await workspace.getByRole('button', { name: 'Save provider' }).click()
  await expect(
    workspace.getByText('Custom engine saved. Translations now use the configured endpoint.'),
  ).toBeVisible()
  await expect(workspace.getByText(/Current provider:/)).toContainText(
    'Configured LibreTranslate-compatible endpoint',
  )

  await workspace.getByLabel('Text to translate').fill('Hello.')
  await workspace.getByRole('button', { name: 'Translate' }).click()
  await expect(workspace.locator('.text-translation__output')).toHaveText('Hallo.')
  expect(bodies).toEqual([
    {
      q: 'Hello.',
      source: 'en',
      target: 'de',
      format: 'text',
      api_key: 'secret-key',
    },
  ])
  await expect(page).not.toHaveURL(/secret-key/)
  await expectNoHorizontalOverflow(page)

  await workspace.getByRole('button', { name: 'Use MyMemory' }).click()
  await expect(
    workspace.getByText('Custom engine cleared. Translations now use MyMemory.'),
  ).toBeVisible()
  await expect(workspace.getByText(/Current provider:/)).toContainText('MyMemory')
})
