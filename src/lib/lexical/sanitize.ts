import DOMPurify from 'dompurify'

export type RewrittenLink =
  | { readonly kind: 'internal'; readonly href: string }
  | { readonly kind: 'external'; readonly href: string }

export interface SanitizeRemoteHtmlOptions {
  readonly baseUrl?: string
  readonly linkRewriter?: (
    href: string,
    text: string,
    anchor: HTMLAnchorElement,
  ) => RewrittenLink | null | undefined
  readonly removeSelectors?: readonly string[]
  readonly externalLinkLabel?: string
}

const DEFAULT_BASE_URL = 'https://en.wiktionary.org'

const TRUSTED_MEDIA_HOSTS = new Set(['upload.wikimedia.org', 'commons.wikimedia.org'])

const ALLOWED_TAGS = [
  'a',
  'abbr',
  'b',
  'bdi',
  'bdo',
  'blockquote',
  'br',
  'caption',
  'cite',
  'code',
  'col',
  'colgroup',
  'dd',
  'del',
  'dfn',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'li',
  'mark',
  'ol',
  'p',
  'pre',
  'q',
  'rp',
  'rt',
  'ruby',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
  'wbr',
] as const

const ALLOWED_ATTR = [
  'abbr',
  'alt',
  'colspan',
  'dir',
  'headers',
  'height',
  'href',
  'lang',
  'reversed',
  'rowspan',
  'scope',
  'src',
  'start',
  'title',
  'value',
  'width',
] as const

const DEFAULT_REMOVE_SELECTORS = [
  '.mw-editsection',
  '.toc',
  '.toctitle',
  '#toc',
  '.mw-jump-link',
  'style',
  'script',
] as const

function hasUnsafeUrlCharacters(value: string): boolean {
  return /[\u0000-\u001f\u007f]/.test(value)
}

export function resolveTrustedMediaUrl(
  value: string | null | undefined,
  baseUrl = DEFAULT_BASE_URL,
): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed || hasUnsafeUrlCharacters(trimmed)) return null
  try {
    const url = new URL(trimmed, baseUrl)
    if (url.protocol !== 'https:') return null
    if (url.username || url.password) return null
    if (url.port && url.port !== '443') return null
    if (!TRUSTED_MEDIA_HOSTS.has(url.hostname.toLowerCase())) return null
    return url.href
  } catch {
    return null
  }
}

export function isTrustedWikimediaMediaUrl(
  value: string | null | undefined,
  baseUrl = DEFAULT_BASE_URL,
): boolean {
  return resolveTrustedMediaUrl(value, baseUrl) !== null
}

function isSafeInternalHref(href: string): boolean {
  return (
    href.startsWith('/') &&
    !href.startsWith('//') &&
    !href.includes('\\') &&
    !hasUnsafeUrlCharacters(href)
  )
}

function resolveExternalHref(href: string, baseUrl: string): string | null {
  const trimmed = href.trim()
  if (!trimmed || hasUnsafeUrlCharacters(trimmed)) return null
  try {
    const url = new URL(trimmed, baseUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.href
  } catch {
    return null
  }
}

function unwrapAnchor(anchor: HTMLAnchorElement): void {
  anchor.replaceWith(...Array.from(anchor.childNodes))
}

function applyExternalAnchor(
  anchor: HTMLAnchorElement,
  href: string,
  label: string,
): void {
  anchor.setAttribute('href', href)
  anchor.setAttribute('target', '_blank')
  anchor.setAttribute('rel', 'noopener noreferrer nofollow')
  anchor.setAttribute('data-external', 'true')
  anchor.classList.add('external-link')
  if (!anchor.querySelector(':scope > .external-link-note')) {
    const note = anchor.ownerDocument.createElement('span')
    note.className = 'external-link-note'
    note.textContent = label
    anchor.append(note)
  }
}

function removeExternalAttributes(anchor: HTMLAnchorElement): void {
  anchor.removeAttribute('target')
  anchor.removeAttribute('rel')
  anchor.removeAttribute('data-external')
  anchor.classList.remove('external-link')
  anchor.querySelectorAll(':scope > .external-link-note').forEach((note) => note.remove())
}

export function sanitizeRemoteHtml(
  html: string,
  options: SanitizeRemoteHtmlOptions = {},
): string {
  if (!html) return ''

  const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
  const externalLinkLabel = options.externalLinkLabel ?? ' (opens in a new tab)'
  const removeSelectors = options.removeSelectors ?? DEFAULT_REMOVE_SELECTORS

  const sourceDocument = new DOMParser().parseFromString(
    `<!doctype html><html><body>${html}</body></html>`,
    'text/html',
  )
  for (const selector of removeSelectors) {
    sourceDocument.body.querySelectorAll(selector).forEach((element) => element.remove())
  }

  const purified = DOMPurify.sanitize(sourceDocument.body.innerHTML, {
    ALLOWED_TAGS: [...ALLOWED_TAGS],
    ALLOWED_ATTR: [...ALLOWED_ATTR],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|ftp):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  })

  const outputDocument = new DOMParser().parseFromString(
    `<!doctype html><html><body><div id="openlex-root">${purified}</div></body></html>`,
    'text/html',
  )
  const root = outputDocument.getElementById('openlex-root')
  if (!root) return ''

  for (const image of Array.from(root.querySelectorAll('img'))) {
    const resolved = resolveTrustedMediaUrl(image.getAttribute('src'), baseUrl)
    if (!resolved) {
      image.remove()
      continue
    }
    image.setAttribute('src', resolved)
    image.setAttribute('loading', 'lazy')
    image.setAttribute('decoding', 'async')
    const width = image.getAttribute('width')
    const height = image.getAttribute('height')
    if (width && !/^\d{1,4}$/.test(width)) image.removeAttribute('width')
    if (height && !/^\d{1,4}$/.test(height)) image.removeAttribute('height')
  }

  for (const anchor of Array.from(root.querySelectorAll('a'))) {
    const href = anchor.getAttribute('href')
    if (!href) {
      unwrapAnchor(anchor)
      continue
    }
    const trimmedHref = href.trim()
    if (trimmedHref.startsWith('#')) {
      unwrapAnchor(anchor)
      continue
    }

    const rewritten = options.linkRewriter?.(
      trimmedHref,
      anchor.textContent?.trim() ?? '',
      anchor,
    )

    if (rewritten?.kind === 'internal') {
      if (isSafeInternalHref(rewritten.href)) {
        removeExternalAttributes(anchor)
        anchor.setAttribute('href', rewritten.href)
      } else {
        unwrapAnchor(anchor)
      }
      continue
    }

    let externalHref: string | null
    if (rewritten?.kind === 'external') {
      externalHref = resolveExternalHref(rewritten.href, baseUrl)
    } else {
      externalHref = resolveExternalHref(trimmedHref, baseUrl)
    }

    if (!externalHref) {
      unwrapAnchor(anchor)
      continue
    }
    applyExternalAnchor(anchor, externalHref, externalLinkLabel)
  }

  return root.innerHTML
}
