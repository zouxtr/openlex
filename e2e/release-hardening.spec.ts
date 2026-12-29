import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const appRelease = (
  JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as {
    version: string
  }
).version

const gehenFixture = JSON.parse(
  readFileSync(
    resolve(process.cwd(), 'src/tests/fixtures/wiktionary/parse-gehen.json'),
    'utf8',
  ),
) as unknown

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

async function readStoredPreferences(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('openlex')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise<Record<string, unknown> | null>((resolve, reject) => {
        const request = database
          .transaction('preferences', 'readonly')
          .objectStore('preferences')
          .get('current')
        request.onsuccess = () => {
          const record = request.result as { value?: Record<string, unknown> } | undefined
          resolve(record?.value ?? null)
        }
        request.onerror = () => reject(request.error)
      })
    } finally {
      database.close()
    }
  })
}

async function mockWiktionaryGehen(page: Page, counters?: { parse: number }) {
  await page.route(/^https:\/\/[a-z-]+\.wiktionary\.org\//, async (route) => {
    const url = new URL(route.request().url())
    const action = url.searchParams.get('action')
    if (action === 'opensearch') {
      const search = url.searchParams.get('search') ?? ''
      await route.fulfill({ json: [search, search ? [search] : []] })
      return
    }
    if (action === 'parse') {
      if (counters) counters.parse += 1
      await route.fulfill({ json: gehenFixture })
      return
    }
    await route.fulfill({ status: 404, body: '' })
  })
}

async function mockMyMemory(page: Page, translations: Record<string, string>, counters?: { calls: number }) {
  await page.route(/^https:\/\/api\.mymemory\.translated\.net\//, async (route) => {
    if (counters) counters.calls += 1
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

test('about, sources and settings pass accessibility and narrow/text-resize checks', async ({
  page,
}, testInfo) => {
  const routes = [
    ['/about', 'About OpenLex'],
    ['/sources', 'Sources and licences'],
    ['/settings', 'Settings'],
  ] as const

  for (const [path, heading] of routes) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await analyzeAccessibility(page)
  }

  if (testInfo.project.name === 'mobile') {
    await page.setViewportSize({ width: 320, height: 820 })
    await page.goto('/settings')
    const large = page.getByRole('radio', { name: 'Large' })
    await large.check()
    await expect(page.locator('html')).toHaveAttribute('data-text-size', 'large')
    await expectNoHorizontalOverflow(page)
    await analyzeAccessibility(page)

    const dark = page.getByRole('radio', { name: 'Dark' })
    await dark.focus()
    await page.keyboard.press('Space')
    await expect(dark).toBeChecked()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

    for (const [path] of routes.slice(0, 2)) {
      await page.goto(path)
      await expectNoHorizontalOverflow(page)
    }
  }
})

test('settings validate and persist appearance, default pair, daily goal and provider settings', async ({
  page,
}) => {
  await page.goto('/settings')
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()

  await page.getByRole('radio', { name: 'Dark' }).check()
  await page.getByRole('radio', { name: 'Large' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'large')

  await page.getByLabel('Default source language').selectOption('fr')
  await page.getByLabel('Default target language').selectOption('es')
  await expect(
    page.getByText('Default language pair saved in this browser.'),
  ).toBeVisible()

  const goalInput = page.getByLabel('Daily review goal')
  await goalInput.fill('0')
  await page.getByRole('button', { name: 'Save daily goal' }).click()
  await expect(
    page.getByText('Enter a whole number between 1 and 500 reviews.'),
  ).toBeVisible()
  await expect(goalInput).toHaveAttribute('aria-invalid', 'true')

  await goalInput.fill('37')
  await page.getByRole('button', { name: 'Save daily goal' }).click()
  await expect(page.getByText('Daily goal saved as 37 reviews.')).toBeVisible()
  await expect(goalInput).not.toHaveAttribute('aria-invalid')

  await page.locator('#provider-settings > summary').click()
  await expect(page.getByText(/Translation provider:/)).toBeVisible()
  await page.getByLabel('Custom endpoint URL').fill('http://insecure.example/api')
  await page.getByRole('button', { name: 'Save provider' }).click()
  await expect(
    page.getByText(/Translation endpoints must use HTTPS, except for localhost development servers/),
  ).toBeVisible()
  await page.getByLabel('Custom endpoint URL').fill('https://translate.example/api')
  await page.getByLabel('API key (optional)').fill('secret-key')
  await page.getByRole('button', { name: 'Save provider' }).click()
  await expect(
    page.getByText('Custom engine saved. Translations now use the configured endpoint.'),
  ).toBeVisible()
  await expect(page.locator('#provider-settings > summary')).toContainText(
    'Configured LibreTranslate-compatible endpoint',
  )

  await expect(page.getByRole('heading', { name: 'Cache and storage' })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Profile, backup and local data' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export JSON backup' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Clear cache' })).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await analyzeAccessibility(page)

  await expect
    .poll(async () => {
      const value = await readStoredPreferences(page)
      const pair = value?.pair as { source?: string; target?: string } | undefined
      return `${value?.theme}:${value?.textSize}:${pair?.source}-${pair?.target}:${value?.dailyGoal}`
    })
    .toBe('dark:large:fr-es:37')

  await page.reload()
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Large' })).toBeChecked()
  await expect(page.getByLabel('Default source language')).toHaveValue('fr')
  await expect(page.getByLabel('Default target language')).toHaveValue('es')
  await expect(page.getByLabel('Daily review goal')).toHaveValue('37')
  await expect(page.locator('#provider-settings > summary')).toContainText(
    'Configured LibreTranslate-compatible endpoint',
  )

  await page.goto('/learn')
  await expect(page.getByText(/Daily goal: 37 reviews\./)).toBeVisible()
})

test('offline shell keeps cached entries readable and reports offline live actions', async ({
  page,
  context,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Service worker offline check runs once')
  test.setTimeout(60_000)

  await mockWiktionaryGehen(page)
  await mockMyMemory(page, { 'Hello.': 'Hallo.' })

  await page.goto('/')
  await page.evaluate(async () => {
    const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 8000))
    await Promise.race([navigator.serviceWorker.ready, timeout])
  })
  await page.reload()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  const cacheNames = await page.evaluate(() => caches.keys())
  expect(cacheNames.some((name) => name.startsWith(`openlex-${appRelease}`))).toBe(true)

  await page.goto('/translate/german-english/gehen')
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()

  await page.goto('/text/english-german?text=Hello.')
  await page.getByRole('button', { name: 'Translate' }).click()
  await expect(page.locator('.text-translation__output')).toHaveText('Hallo.')

  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await context.setOffline(true)
  await expect(page.getByText('You are offline').first()).toBeVisible()

  await page.goto('/translate/german-english/gehen')
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  await expect(page.getByText('You are offline').first()).toBeVisible()

  await page.goto('/text/english-german?text=Hello.')
  await page.getByRole('button', { name: 'Translate' }).click()
  await expect(page.locator('.text-translation__output')).toHaveText('Hallo.')

  await page.goto('/translate/german-english/offline-uncached')
  await expect(page.getByText(/not available in the local cache/)).toBeVisible()

  await page.goto('/text/english-german?text=Good%20morning.')
  await page.getByRole('button', { name: 'Translate' }).click()
  await expect(
    page.getByText(/Reconnect and retry to resume unfinished chunks/),
  ).toBeVisible()

  await page.goto('/settings')
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()

  await context.setOffline(false)
  await expect(page.getByText('You are offline')).toHaveCount(0)
})

test('request audit keeps repeat lookups cached and avoids third-party calls', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Network audit runs once on desktop')
  const requests: string[] = []
  const counters = { parse: 0, calls: 0 }
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url())
  })
  await mockWiktionaryGehen(page, counters)
  await mockMyMemory(page, { 'Hello.': 'Hallo.' }, counters)

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome to OpenLex' })).toBeVisible()

  await page.goto('/translate/german-english/gehen')
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  expect(counters.parse).toBe(1)
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  expect(counters.parse).toBe(1)

  await page.goto('/text/english-german?text=Hello.')
  await page.getByRole('button', { name: 'Translate' }).click()
  await expect(page.locator('.text-translation__output')).toHaveText('Hallo.')
  expect(counters.calls).toBe(1)
  await page.reload()
  await page.getByRole('button', { name: 'Translate' }).click()
  await expect(page.locator('.text-translation__output')).toHaveText('Hallo.')
  expect(counters.calls).toBe(1)

  for (const url of requests) {
    const parsed = new URL(url)
    const allowed =
      parsed.origin === 'http://127.0.0.1:4173' ||
      parsed.origin === 'https://api.mymemory.translated.net' ||
      parsed.hostname.endsWith('.wiktionary.org')
    expect(allowed, url).toBe(true)
    expect(url).not.toMatch(/fonts\.googleapis|fonts\.gstatic|google-analytics|doubleclick/i)
  }
})

test('production build serves a valid manifest, icons, controlled service worker and static fallbacks', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Artifact inspection runs once on desktop')
  await page.goto('/')

  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href')
  expect(manifestHref).toBeTruthy()
  const manifestUrl = new URL(manifestHref ?? '/manifest.webmanifest', page.url()).href
  const manifestResponse = await request.get(manifestUrl)
  expect(manifestResponse.ok()).toBe(true)
  const manifest = (await manifestResponse.json()) as {
    name: string
    short_name: string
    description: string
    display: string
    start_url: string
    scope: string
    icons: { src: string; sizes: string; type: string; purpose?: string }[]
  }
  expect(manifest).toMatchObject({
    name: 'OpenLex',
    short_name: 'OpenLex',
    display: 'standalone',
    start_url: '/',
    scope: '/',
  })
  expect(manifest.description.length).toBeGreaterThan(10)
  expect(manifest.icons.length).toBeGreaterThanOrEqual(3)
  const iconSizes = manifest.icons.map((icon) => `${icon.sizes}:${icon.purpose ?? 'any'}`)
  expect(iconSizes).toContain('192x192:any')
  expect(iconSizes).toContain('512x512:any')
  expect(iconSizes).toContain('512x512:maskable')

  for (const icon of manifest.icons) {
    const iconResponse = await request.get(new URL(icon.src, manifestUrl).href)
    expect(iconResponse.ok(), icon.src).toBe(true)
    expect(iconResponse.headers()['content-type']).toContain('image/png')
    const bytes = await iconResponse.body()
    expect([...bytes.subarray(0, 4)]).toEqual([137, 80, 78, 71])
  }

  const serviceWorkerResponse = await request.get(new URL('/sw.js', page.url()).href)
  expect(serviceWorkerResponse.ok()).toBe(true)
  const serviceWorkerText = await serviceWorkerResponse.text()
  expect(serviceWorkerText).toContain(`openlex-${appRelease}`)
  expect(serviceWorkerText).toContain('SKIP_WAITING')
  expect(serviceWorkerText).not.toContain('clients.claim()')
  expect(serviceWorkerText.match(/self\.skipWaiting\(\)/g)?.length ?? 0).toBeLessThanOrEqual(1)

  const redirectsResponse = await request.get(new URL('/_redirects', page.url()).href)
  expect(redirectsResponse.ok()).toBe(true)
  expect(await redirectsResponse.text()).toContain('/* /index.html 200')

  const fourOhFourResponse = await request.get(new URL('/404.html', page.url()).href)
  expect(fourOhFourResponse.ok()).toBe(true)
  expect(await fourOhFourResponse.text()).toContain('segmentsToKeep')

  const deepLinkResponse = await request.get(
    new URL('/release-artifact-deep-link', page.url()).href,
  )
  expect(deepLinkResponse.ok()).toBe(true)
  expect(await deepLinkResponse.text()).toContain('<div id="root">')

  const serviceWorkerState = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return null
    const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 8000))
    const registration = await Promise.race([navigator.serviceWorker.ready, timeout])
    return registration
      ? { active: Boolean(registration.active), waiting: Boolean(registration.waiting) }
      : null
  })
  expect(serviceWorkerState).toEqual({ active: true, waiting: false })
  await expect(page.getByText('A new version of OpenLex is available')).toHaveCount(0)
})
