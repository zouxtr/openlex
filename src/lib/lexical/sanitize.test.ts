import { describe, expect, it } from 'vitest'
import {
  isTrustedWikimediaMediaUrl,
  resolveTrustedMediaUrl,
  sanitizeRemoteHtml,
} from './sanitize'

function parseBody(html: string): HTMLElement {
  return new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html').body
}

describe('trusted media URLs', () => {
  it('accepts only HTTPS media on trusted Wikimedia hosts without credentials or odd ports', () => {
    expect(
      resolveTrustedMediaUrl('//upload.wikimedia.org/wikipedia/commons/a%20b.png'),
    ).toBe('https://upload.wikimedia.org/wikipedia/commons/a%20b.png')
    expect(
      resolveTrustedMediaUrl('https://upload.wikimedia.org/wikipedia/commons/a.ogg'),
    ).toBe('https://upload.wikimedia.org/wikipedia/commons/a.ogg')
    expect(
      resolveTrustedMediaUrl('https://commons.wikimedia.org/wiki/File:Example.ogg'),
    ).toBe('https://commons.wikimedia.org/wiki/File:Example.ogg')

    expect(resolveTrustedMediaUrl('http://upload.wikimedia.org/a.png')).toBeNull()
    expect(resolveTrustedMediaUrl('https://evil.example/a.png')).toBeNull()
    expect(resolveTrustedMediaUrl('https://upload.wikimedia.org.evil.example/a.png')).toBeNull()
    expect(resolveTrustedMediaUrl('https://user@upload.wikimedia.org/a.png')).toBeNull()
    expect(resolveTrustedMediaUrl('https://upload.wikimedia.org:444/a.png')).toBeNull()
    expect(resolveTrustedMediaUrl('data:image/png;base64,AAAA')).toBeNull()
    expect(resolveTrustedMediaUrl('blob:https://example.test/id')).toBeNull()
    expect(resolveTrustedMediaUrl('javascript:alert(1)')).toBeNull()
    expect(resolveTrustedMediaUrl('')).toBeNull()
    expect(resolveTrustedMediaUrl(null)).toBeNull()
    expect(isTrustedWikimediaMediaUrl('https://upload.wikimedia.org/a.png')).toBe(true)
    expect(isTrustedWikimediaMediaUrl('https://example.test/a.png')).toBe(false)
  })
})

describe('sanitizeRemoteHtml', () => {
  it('removes scripts, styles, forms, frames, event handlers and unsafe links', () => {
    const malicious = `
      <div class="mw-parser-output">
        <script>window.__xss = 1</script>
        <style>.x { background: url(javascript:alert(1)); }</style>
        <div class="mw-editsection"><a href="/w/index.php?title=Haus&action=edit">edit</a></div>
        <div class="toc"><h2>Contents</h2></div>
        <p id="clobber" onclick="alert(1)" style="color:red">Safe <b>text</b></p>
        <a href="javascript:alert(1)" target="_blank">bad link</a>
        <a href="/wiki/Haus">Haus</a>
        <a href="https://example.org/page" onmouseover="alert(1)">external</a>
        <a href="#English">jump</a>
        <iframe src="https://evil.example"></iframe>
        <form action="https://evil.example"><input name="x"></form>
        <img src="https://evil.example/a.png" onerror="alert(1)" alt="evil">
        <img src="//upload.wikimedia.org/wikipedia/commons/a.png" width="220" alt="good" style="x">
        <img src="data:image/png;base64,AAAA" alt="data">
        <svg onload="alert(1)"><circle /></svg>
        <math><mtext>x</mtext></math>
      </div>
    `
    const sanitized = sanitizeRemoteHtml(malicious)
    const body = parseBody(sanitized)

    expect(body.querySelector('script, style, iframe, form, input, svg, math')).toBeNull()
    expect(body.innerHTML).not.toMatch(/onclick|onerror|onmouseover|javascript:|__xss/i)
    expect(body.querySelector('[style], [id], [onclick]')).toBeNull()
    expect(body.textContent).toContain('Safe text')
    expect(body.textContent).toContain('bad link')
    expect(body.textContent).toContain('jump')
    expect(body.textContent).not.toContain('Contents')

    const links = Array.from(body.querySelectorAll('a'))
    expect(links).toHaveLength(2)
    expect(links[0]?.getAttribute('href')).toBe('https://en.wiktionary.org/wiki/Haus')
    expect(links[0]?.getAttribute('target')).toBe('_blank')
    expect(links[0]?.getAttribute('rel')).toBe('noopener noreferrer nofollow')
    expect(links[0]?.getAttribute('data-external')).toBe('true')
    expect(links[0]?.textContent).toContain('(opens in a new tab)')
    expect(links[1]?.getAttribute('href')).toBe('https://example.org/page')
    expect(links[1]?.getAttribute('target')).toBe('_blank')
    expect(links[1]?.getAttribute('rel')).toContain('noopener')
    expect(links[1]?.getAttribute('rel')).toContain('noreferrer')

    const images = Array.from(body.querySelectorAll('img'))
    expect(images).toHaveLength(1)
    expect(images[0]?.getAttribute('src')).toBe(
      'https://upload.wikimedia.org/wikipedia/commons/a.png',
    )
    expect(images[0]?.getAttribute('loading')).toBe('lazy')
    expect(images[0]?.getAttribute('decoding')).toBe('async')
    expect(images[0]?.getAttribute('width')).toBe('220')
    expect(images[0]?.hasAttribute('style')).toBe(false)
  })

  it('rewrites valid internal links, labels external links and unwraps unsafe results', () => {
    const html = `
      <p>
        <a href="/wiki/Haus">Haus</a>
        <a href="https://example.org/path">Example</a>
        <a href="javascript:alert(1)">Bad</a>
        <a href="#section">Jump</a>
        <a href="/wiki/Haus">Bad internal</a>
        <a href="/wiki/Haus">Bad external</a>
      </p>
    `
    const sanitized = sanitizeRemoteHtml(html, {
      externalLinkLabel: ' ↗',
      linkRewriter: (href, text) => {
        if (href === '/wiki/Haus' && text === 'Haus') {
          return { kind: 'internal', href: '/translate/german-english/Haus' }
        }
        if (href === '/wiki/Haus' && text === 'Bad internal') {
          return { kind: 'internal', href: '//evil.example/translate' }
        }
        if (href === '/wiki/Haus' && text === 'Bad external') {
          return { kind: 'external', href: 'javascript:alert(1)' }
        }
        if (href === 'https://example.org/path') {
          return { kind: 'external', href: 'https://example.org/path' }
        }
        return null
      },
    })
    const body = parseBody(sanitized)
    const links = Array.from(body.querySelectorAll('a'))

    expect(links).toHaveLength(2)
    expect(links[0]).toMatchObject({ textContent: 'Haus' })
    expect(links[0]?.getAttribute('href')).toBe('/translate/german-english/Haus')
    expect(links[0]?.hasAttribute('target')).toBe(false)
    expect(links[0]?.hasAttribute('rel')).toBe(false)
    expect(links[0]?.hasAttribute('data-external')).toBe(false)

    expect(links[1]?.getAttribute('href')).toBe('https://example.org/path')
    expect(links[1]?.getAttribute('target')).toBe('_blank')
    expect(links[1]?.getAttribute('rel')).toBe('noopener noreferrer nofollow')
    expect(links[1]?.textContent).toBe('Example ↗')

    const text = body.textContent ?? ''
    expect(text).toContain('Bad')
    expect(text).toContain('Jump')
    expect(text).toContain('Bad internal')
    expect(text).toContain('Bad external')
    expect(text).not.toContain('javascript:')
  })

  it('returns an empty string for empty input', () => {
    expect(sanitizeRemoteHtml('')).toBe('')
  })
})
