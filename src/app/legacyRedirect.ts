export function legacyRedirectTarget(location: {
  pathname: string
  search: string
  hash: string
}): string | null {
  if (!location.search.startsWith('?/')) return null

  const raw = location.search.slice(2)
  const separatorIndex = raw.indexOf('&')
  const encodedRoute = separatorIndex === -1 ? raw : raw.slice(0, separatorIndex)
  const encodedQuery = separatorIndex === -1 ? '' : raw.slice(separatorIndex + 1)

  const decode = (value: string) => value.replace(/~and~/g, '&')
  const route = decode(encodedRoute).replace(/^\/+/, '')
  const base = location.pathname.endsWith('/')
    ? location.pathname.slice(0, -1)
    : location.pathname
  const path = route ? `${base}/${route}` : base || '/'
  const query = encodedQuery ? `?${decode(encodedQuery)}` : ''
  return `${path}${query}${location.hash}`
}

export function applyLegacyRedirect(): boolean {
  if (typeof window === 'undefined') return false
  const target = legacyRedirectTarget(window.location)
  if (!target) return false
  window.history.replaceState(null, '', target)
  return true
}
