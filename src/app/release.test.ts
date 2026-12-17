import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_RELEASE } from './release'

describe('app release identifier', () => {
  it('matches the package version used for release-scoped caches', () => {
    const packageJson = JSON.parse(
      readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'),
    ) as { version: string }
    expect(APP_RELEASE).toBe(process.env.OPENLEX_BUILD_ID ?? packageJson.version)
    expect(APP_RELEASE.length).toBeGreaterThan(0)
  })
})
