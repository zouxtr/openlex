import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { usePreferences } from './PreferencesProvider'
import { AppErrorBoundary } from './AppErrorBoundary'
import { AppearanceMenu } from '../components/AppearanceMenu'
import { Brand } from '../components/Brand'
import { CloseIcon, MenuIcon } from '../components/Icons'
import { Notice } from '../components/Notice'
import { SearchForm } from '../components/SearchForm'
import { parsePairSlug, pairToSlug } from '../data/languages'
import {
  NAVIGATION_GROUPS,
  isSectionPlanned,
  resolveNavigationHref,
} from '../data/navigation'
import { useMediaQuery } from '../hooks/useMediaQuery'

const DESKTOP_QUERY = '(min-width: 900px)'

export function AppShell() {
  const location = useLocation()
  const isDesktop = useMediaQuery(DESKTOP_QUERY)
  const {
    preferences,
    loaded,
    storageAvailable,
    announcement,
    setPair,
    toggleRail,
  } = usePreferences()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const wasMobileOpen = useRef(false)
  const pairSlug = pairToSlug(preferences.pair)
  const mobileDrawerOpen = !isDesktop && mobileNavOpen
  const navigationExpanded = isDesktop ? !preferences.railCollapsed : mobileNavOpen
  const railCollapsed = isDesktop && preferences.railCollapsed

  useEffect(() => {
    setMobileNavOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    if (isDesktop) setMobileNavOpen(false)
  }, [isDesktop])

  useEffect(() => {
    if (!loaded) return
    const segments = location.pathname.split('/').filter(Boolean)
    const section = segments[0]
    if (section !== 'translate' && section !== 'text' && section !== 'phrasebook') return
    const parsed = parsePairSlug(segments[1] ?? '')
    if (
      parsed &&
      (parsed.source !== preferences.pair.source || parsed.target !== preferences.pair.target)
    ) {
      setPair(parsed)
    }
  }, [
    loaded,
    location.pathname,
    preferences.pair.source,
    preferences.pair.target,
    setPair,
  ])

  useEffect(() => {
    if (isDesktop) {
      wasMobileOpen.current = false
      return
    }
    if (mobileNavOpen && !wasMobileOpen.current) {
      wasMobileOpen.current = true
      closeButtonRef.current?.focus()
    } else if (!mobileNavOpen && wasMobileOpen.current) {
      wasMobileOpen.current = false
      menuButtonRef.current?.focus()
    }
  }, [mobileNavOpen, isDesktop])

  useEffect(() => {
    if (!mobileDrawerOpen) return
    document.body.classList.add('nav-open')
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.classList.remove('nav-open')
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [mobileDrawerOpen])

  const handleNavigationToggle = () => {
    if (isDesktop) {
      toggleRail()
    } else {
      setMobileNavOpen((current) => !current)
    }
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className="site-header">
        <div className="site-header__bar">
          <button
            ref={menuButtonRef}
            type="button"
            className="icon-button nav-toggle"
            aria-expanded={navigationExpanded}
            aria-controls="site-navigation"
            aria-label={navigationExpanded ? 'Hide navigation' : 'Show navigation'}
            onClick={handleNavigationToggle}
          >
            <MenuIcon />
          </button>
          <Brand />
          <div className="site-header__search">
            <SearchForm collapsiblePairs />
          </div>
          <div className="site-header__actions">
            <AppearanceMenu />
          </div>
        </div>
      </header>

      <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <div className={`layout${railCollapsed ? ' layout--rail-collapsed' : ''}`}>
        <div
          className={`sidebar-overlay${mobileDrawerOpen ? ' is-open' : ''}`}
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
        <aside
          id="site-navigation"
          className={`sidebar${mobileNavOpen ? ' is-open' : ''}`}
          aria-label="Site navigation"
          inert={!isDesktop && !mobileNavOpen ? true : undefined}
        >
          <div className="sidebar__mobile-head">
            <span>Navigation</span>
            <button
              ref={closeButtonRef}
              type="button"
              className="icon-button"
              aria-label="Close navigation"
              onClick={() => setMobileNavOpen(false)}
            >
              <CloseIcon />
            </button>
          </div>
          {NAVIGATION_GROUPS.map((group, groupIndex) => {
            const headingId = `nav-group-${groupIndex}`
            return (
              <nav key={group.title} className="sidebar__group" aria-labelledby={headingId}>
                <h2 id={headingId} className="sidebar__heading">
                  {group.title}
                </h2>
                <ul className="sidebar__list">
                  {group.items.map((item) => {
                    const to = resolveNavigationHref(item.to, pairSlug)
                    const planned = isSectionPlanned(item.id)
                    return (
                      <li key={item.id}>
                        <NavLink
                          to={to}
                          end={to === '/'}
                          className={({ isActive }) =>
                            isActive ? 'nav-link is-active' : 'nav-link'
                          }
                        >
                          <span>{item.label}</span>
                          {planned ? <span className="nav-link__status">planned</span> : null}
                        </NavLink>
                      </li>
                    )
                  })}
                </ul>
              </nav>
            )
          })}
        </aside>

        <div
          className="layout-main"
          inert={mobileDrawerOpen ? true : undefined}
        >
          <main id="main-content" className="content" tabIndex={-1}>
            {loaded && !storageAvailable ? (
              <Notice
                tone="warning"
                title="Preferences are not being saved"
                role="status"
              >
                This browser is blocking local storage, so appearance and language changes will
                apply for this visit only. Saved words and training data will not persist here.
              </Notice>
            ) : null}
            <AppErrorBoundary resetKey={location.pathname}>
              <Outlet />
            </AppErrorBoundary>
            <footer className="site-footer">
              <p>
                OpenLex is an independent open-data project. It is not affiliated with PONS or
                Wikipedia.
              </p>
              <ul>
                <li>
                  <Link to="/about">About</Link>
                </li>
                <li>
                  <Link to="/sources">Sources and licences</Link>
                </li>
                <li>
                  <Link to="/settings">Settings</Link>
                </li>
              </ul>
            </footer>
          </main>
        </div>
      </div>
    </div>
  )
}
