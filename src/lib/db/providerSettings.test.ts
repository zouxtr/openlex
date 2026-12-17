import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  clearCustomProviderConfig,
  loadCustomProviderConfig,
  saveCustomProviderConfig,
} from './providerSettings'
import {
  closeOpenLexDatabase,
  deleteOpenLexDatabase,
  getOpenLexDatabase,
} from './database'

describe('custom translation provider settings', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('returns null when no custom provider is configured', async () => {
    await expect(loadCustomProviderConfig()).resolves.toBeNull()
  })

  it('normalizes, stores and loads the endpoint and key locally', async () => {
    const saved = await saveCustomProviderConfig({
      endpoint: ' https://translate.example/api/ ',
      apiKey: '  secret-key  ',
    })
    expect(saved).toEqual({
      endpoint: 'https://translate.example/api',
      apiKey: 'secret-key',
    })
    await expect(loadCustomProviderConfig()).resolves.toEqual(saved)

    const database = await getOpenLexDatabase()
    const record = await database.get('providerSettings', 'custom')
    expect(record).toEqual({
      version: 1,
      endpoint: 'https://translate.example/api',
      apiKey: 'secret-key',
    })
  })

  it('omits a blank key from storage and clears settings', async () => {
    const saved = await saveCustomProviderConfig({
      endpoint: 'http://localhost:5000',
      apiKey: '   ',
    })
    expect(saved).toEqual({ endpoint: 'http://localhost:5000' })
    const database = await getOpenLexDatabase()
    const record = await database.get('providerSettings', 'custom')
    expect(record?.apiKey).toBeUndefined()

    await clearCustomProviderConfig()
    await expect(loadCustomProviderConfig()).resolves.toBeNull()
  })

  it('rejects invalid settings before writing anything', async () => {
    for (const invalid of [
      { endpoint: 'http://translate.example' },
      { endpoint: 'https://translate.example/?key=secret' },
      { endpoint: 'https://user:pass@translate.example' },
      { endpoint: 'not a url' },
      { endpoint: 'https://translate.example', apiKey: 42 },
    ]) {
      await expect(saveCustomProviderConfig(invalid)).rejects.toMatchObject({ kind: 'config' })
    }
    const database = await getOpenLexDatabase()
    await expect(database.get('providerSettings', 'custom')).resolves.toBeUndefined()
  })

  it('returns null for a malformed stored record rather than trusting it', async () => {
    const database = await getOpenLexDatabase()
    await database.put(
      'providerSettings',
      {
        version: 1,
        endpoint: 'https://translate.example/?key=leaked',
      },
      'custom',
    )
    await expect(loadCustomProviderConfig()).resolves.toBeNull()
  })
})
