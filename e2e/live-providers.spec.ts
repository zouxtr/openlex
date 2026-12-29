import { expect, test } from '@playwright/test'

test.describe('live provider CORS proof', { tag: '@live' }, () => {
  test.describe.configure({ mode: 'serial' })
  test.skip(
    process.env.OPENLEX_LIVE !== '1',
    'Set OPENLEX_LIVE=1 or run npm run test:e2e:live',
  )
  test.skip(({ browserName }) => browserName !== 'chromium', 'Chromium is the live smoke target')
  test('Wiktionary and MyMemory can be called from the app origin without a proxy', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Live smoke runs once on desktop')

    await page.goto('/')
    const result = await page.evaluate(async () => {
      const out: {
        suggestions?: {
          ok: boolean
          type: string
          status: number
          titles?: string[]
          error?: string
        }
        parse?: {
          ok: boolean
          type: string
          status: number
          title?: string
          revid?: number
          error?: string
        }
        myMemory?: {
          ok: boolean
          type: string
          status: number
          responseStatus?: number
          translatedText?: string
          error?: string
        }
      } = {}

      try {
        const response = await fetch(
          'https://en.wiktionary.org/w/api.php?action=opensearch&search=Haus&limit=3&namespace=0&format=json&origin=*',
        )
        const body = (await response.json()) as [string, string[]]
        out.suggestions = {
          ok: response.ok,
          type: response.type,
          status: response.status,
          titles: Array.isArray(body[1]) ? body[1] : [],
        }
      } catch (error) {
        out.suggestions = {
          ok: false,
          type: 'none',
          status: 0,
          error: String(error),
        }
      }

      try {
        const response = await fetch(
          'https://en.wiktionary.org/w/api.php?action=parse&page=Haus&prop=text%7Crevid&format=json&origin=*&redirects=1',
        )
        const body = (await response.json()) as {
          parse?: { title?: string; revid?: number; text?: { '*'?: string } }
        }
        out.parse = {
          ok: response.ok,
          type: response.type,
          status: response.status,
          title: body.parse?.title,
          revid: body.parse?.revid,
        }
      } catch (error) {
        out.parse = {
          ok: false,
          type: 'none',
          status: 0,
          error: String(error),
        }
      }

      try {
        const response = await fetch(
          'https://api.mymemory.translated.net/get?q=house&langpair=en%7Cde',
        )
        const body = (await response.json()) as {
          responseStatus?: number
          responseData?: { translatedText?: string }
        }
        out.myMemory = {
          ok: response.ok,
          type: response.type,
          status: response.status,
          responseStatus: body.responseStatus,
          translatedText: body.responseData?.translatedText,
        }
      } catch (error) {
        out.myMemory = {
          ok: false,
          type: 'none',
          status: 0,
          error: String(error),
        }
      }

      return out
    })

    expect(result.suggestions).toMatchObject({ ok: true, type: 'cors', status: 200 })
    expect(result.suggestions?.titles).toContain('Haus')
    expect(result.parse).toMatchObject({ ok: true, type: 'cors', status: 200, title: 'Haus' })
    expect(result.parse?.revid).toBeGreaterThan(0)
    expect(result.myMemory).toMatchObject({
      ok: true,
      type: 'cors',
      status: 200,
      responseStatus: 200,
    })
    expect(result.myMemory?.translatedText?.trim().length).toBeGreaterThan(0)
  })

  test('app performs a real dictionary lookup and MyMemory translation without a backend', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Live smoke runs once on desktop')
    const sameOriginApiRequests: string[] = []
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (
        url.origin === 'http://127.0.0.1:4173' &&
        (request.resourceType() === 'fetch' || request.resourceType() === 'xhr')
      ) {
        sameOriginApiRequests.push(request.url())
      }
    })

    await page.goto('/translate/german-english/gehen')
    await expect(page.getByRole('heading', { level: 1, name: 'gehen' })).toBeVisible({
      timeout: 30_000,
    })
    await expect(
      page.getByRole('heading', { name: 'English dictionary meanings' }),
    ).toBeVisible({ timeout: 30_000 })

    await page.goto('/text/english-german')
    await page.getByLabel('Text to translate').fill('house')
    await page.getByRole('button', { name: 'Translate' }).click()
    await expect(page.locator('.text-translation__output')).toBeVisible({
      timeout: 30_000,
    })
    expect((await page.locator('.text-translation__output').innerText()).trim().length).toBeGreaterThan(0)
    expect(sameOriginApiRequests).toEqual([])
  })
})
