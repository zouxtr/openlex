import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { usePreferences } from '../../app/PreferencesProvider'
import { ConfirmAction } from '../../components/ConfirmAction'
import { Notice } from '../../components/Notice'
import {
  getLanguage,
  pairToSlug,
  type Language,
  type LanguagePair,
} from '../../data/languages'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { isApiError } from '../../lib/api/errors'
import {
  createCollection,
  deleteCollection,
  listCollections,
  renameCollection,
} from '../../lib/db/collections'
import {
  deleteSavedItem,
  filterSavedItems,
  listSavedItems,
  updateSavedItem,
} from '../../lib/db/savedItems'
import type {
  LocalProfile,
  SavedCollection,
  SavedItemKind,
  SavedItemRecord,
} from '../../lib/db/schema'
import { loadLocalProfile } from '../../lib/db/profile'
import { lookupPath } from '../dictionary/lookupPaths'
import { LocalDataSection } from './LocalDataSection'
import { ProfileSection } from './ProfileSection'

const KIND_LABELS: Record<SavedItemKind, string> = {
  sense: 'Sense',
  example: 'Example',
  phrase: 'Phrase',
}

function formatError(error: unknown, fallback: string): string {
  return isApiError(error) ? error.message : fallback
}

function languageFor(code: Language['code']): Language | undefined {
  return getLanguage(code)
}

function ItemLanguages({ pair }: { pair: LanguagePair }) {
  const source = languageFor(pair.source)
  const target = languageFor(pair.target)
  if (!source || !target) return null
  return (
    <>
      <span lang={source.code} dir={source.direction}>
        {source.name}
      </span>
      <span aria-hidden="true"> → </span>
      <span lang={target.code} dir={target.direction}>
        {target.name}
      </span>
    </>
  )
}

function CollectionRow({
  collection,
  assignedCount,
  onChanged,
  onStatus,
}: {
  collection: SavedCollection
  assignedCount: number
  onChanged: () => Promise<void>
  onStatus: (message: string) => void
}) {
  const inputId = useId()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(collection.name)
  const [error, setError] = useState('')

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    try {
      const updated = await renameCollection(collection.id, { name })
      setRenaming(false)
      onStatus(`Collection renamed to “${updated.name}”.`)
      await onChanged()
    } catch (caught) {
      setError(formatError(caught, 'The collection could not be renamed.'))
    }
  }

  return (
    <li className="collection-row">
      {renaming ? (
        <form
          className="collection-row__rename"
          aria-label={`Rename collection ${collection.name}`}
          onSubmit={(event) => void handleSave(event)}
        >
          <label htmlFor={inputId}>Collection name</label>
          <input
            id={inputId}
            type="text"
            value={name}
            maxLength={80}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
          <span className="collection-row__actions">
            <button type="submit" className="wiki-button">
              Save name
            </button>
            <button
              type="button"
              className="wiki-button wiki-button--quiet"
              onClick={() => {
                setName(collection.name)
                setRenaming(false)
                setError('')
              }}
            >
              Cancel
            </button>
          </span>
          {error ? (
            <span className="form-error" role="alert">
              {error}
            </span>
          ) : null}
        </form>
      ) : (
        <>
          <span className="collection-row__name">{collection.name}</span>
          <span className="collection-row__count">
            {assignedCount} {assignedCount === 1 ? 'saved word' : 'saved words'}
          </span>
          <span className="collection-row__actions">
            <button
              type="button"
              className="wiki-button wiki-button--quiet"
              onClick={() => {
                setName(collection.name)
                setRenaming(true)
                setError('')
              }}
            >
              Rename
            </button>
            <ConfirmAction
              label="Delete"
              ariaLabel={`Delete collection: ${collection.name}`}
              confirmLabel="Confirm delete"
              description={`Delete collection “${collection.name}”? Saved words in it are kept, but they will no longer belong to a collection.`}
              onConfirm={async () => {
                await deleteCollection(collection.id)
                onStatus(`Collection “${collection.name}” deleted. Saved words were kept.`)
                await onChanged()
              }}
            />
          </span>
        </>
      )}
    </li>
  )
}

function CollectionsSection({
  collections,
  items,
  onChanged,
  onStatus,
}: {
  collections: readonly SavedCollection[]
  items: readonly SavedItemRecord[]
  onChanged: () => Promise<void>
  onStatus: (message: string) => void
}) {
  const nameId = useId()
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    try {
      const collection = await createCollection({ name })
      setName('')
      onStatus(`Collection “${collection.name}” created.`)
      await onChanged()
    } catch (caught) {
      setError(formatError(caught, 'The collection could not be created.'))
    }
  }

  return (
    <section className="library-section" aria-labelledby="collections-heading">
      <h2 id="collections-heading">Collections</h2>
      <p className="library-section__hint">
        Group saved words for filtering. Collections are stored only in this browser.
      </p>
      <form className="library-inline-form" onSubmit={(event) => void handleCreate(event)}>
        <div className="form-field form-field--grow">
          <label htmlFor={nameId}>New collection name</label>
          <input
            id={nameId}
            type="text"
            value={name}
            maxLength={80}
            placeholder="e.g. Travel, Work, Chapter 1"
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <button type="submit" className="wiki-button">
          Create collection
        </button>
      </form>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {collections.length === 0 ? (
        <p className="muted-note">No collections yet.</p>
      ) : (
        <ul className="collection-list">
          {collections.map((collection) => (
            <CollectionRow
              key={collection.id}
              collection={collection}
              assignedCount={
                items.filter((item) => item.collectionId === collection.id).length
              }
              onChanged={onChanged}
              onStatus={onStatus}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function SavedItemCard({
  item,
  collections,
  onChanged,
  onStatus,
}: {
  item: SavedItemRecord
  collections: readonly SavedCollection[]
  onChanged: () => Promise<void>
  onStatus: (message: string) => void
}) {
  const headingId = useId()
  const noteId = useId()
  const tagsId = useId()
  const collectionId = useId()
  const source = getLanguage(item.pair.source)
  const target = getLanguage(item.pair.target)
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState(item.note)
  const [tagsInput, setTagsInput] = useState(item.tags.join(', '))
  const [selectedCollection, setSelectedCollection] = useState(item.collectionId)
  const [error, setError] = useState('')

  useEffect(() => {
    if (editing) return
    setNote(item.note)
    setTagsInput(item.tags.join(', '))
    setSelectedCollection(item.collectionId)
  }, [editing, item.note, item.tags, item.collectionId])

  const toggleFavorite = async () => {
    setError('')
    try {
      const updated = await updateSavedItem(item.id, { favorite: !item.favorite })
      onStatus(
        updated.favorite
          ? `Marked “${item.term}” as a favorite.`
          : `Removed “${item.term}” from favorites.`,
      )
      await onChanged()
    } catch (caught) {
      setError(formatError(caught, 'The favorite could not be updated.'))
    }
  }

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    try {
      await updateSavedItem(item.id, {
        note,
        tags: tagsInput
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
        collectionId: selectedCollection,
      })
      setEditing(false)
      onStatus(`Saved edits for “${item.term}”.`)
      await onChanged()
    } catch (caught) {
      setError(formatError(caught, 'The saved word could not be updated.'))
    }
  }

  const isMachineTranslation = item.labels.includes('phrasebook')
  const textLanguageProps =
    item.kind === 'sense' || !source
      ? {}
      : { lang: source.code, dir: source.direction }

  return (
    <article className="saved-item" aria-labelledby={headingId}>
      <header className="saved-item__header">
        <h3 id={headingId} className="saved-item__title">
          <span lang={source?.code} dir={source?.direction}>
            {item.term}
          </span>{' '}
          <span className="saved-item__kind">{KIND_LABELS[item.kind]}</span>
        </h3>
        <p className="saved-item__meta">
          <ItemLanguages pair={item.pair} />
          {item.partOfSpeech ? (
            <>
              <span aria-hidden="true"> · </span>
              <span>{item.partOfSpeech}</span>
            </>
          ) : null}
          {item.labels.length > 0 ? (
            <>
              <span aria-hidden="true"> · </span>
              {item.labels.map((label) => (
                <span className="label-tag" key={label}>
                  {label}
                </span>
              ))}
            </>
          ) : null}
        </p>
      </header>

      <p className="saved-item__text" {...textLanguageProps}>
        {item.text}
      </p>
      {item.translation ? (
        <p className="saved-item__translation">
          <span className="evidence-badge">
            {isMachineTranslation ? 'Machine translation' : 'Translation'}
          </span>{' '}
          <span lang={target?.code} dir={target?.direction}>
            {item.translation}
          </span>
        </p>
      ) : null}

      {item.tags.length > 0 ? (
        <ul className="saved-item__tags" aria-label="Tags">
          {item.tags.map((tag) => (
            <li key={tag}>#{tag}</li>
          ))}
        </ul>
      ) : null}
      {item.note ? (
        <p className="saved-item__note">
          <strong>Note:</strong> {item.note}
        </p>
      ) : null}

      {editing ? (
        <form
          className="saved-item__edit"
          aria-label={`Edit saved word ${item.term}`}
          onSubmit={(event) => void handleSave(event)}
        >
          <div className="form-field">
            <label htmlFor={noteId}>Note</label>
            <textarea
              id={noteId}
              rows={3}
              value={note}
              maxLength={2000}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={tagsId}>Tags (comma separated)</label>
            <input
              id={tagsId}
              type="text"
              value={tagsInput}
              placeholder="e.g. irregular, travel"
              onChange={(event) => setTagsInput(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={collectionId}>Collection</label>
            <select
              id={collectionId}
              value={selectedCollection}
              onChange={(event) => setSelectedCollection(event.target.value)}
            >
              <option value="">No collection</option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </select>
          </div>
          <div className="button-row">
            <button type="submit" className="wiki-button">
              Save changes
            </button>
            <button
              type="button"
              className="wiki-button wiki-button--quiet"
              onClick={() => {
                setEditing(false)
                setError('')
              }}
            >
              Cancel edit
            </button>
          </div>
        </form>
      ) : null}

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="saved-item__actions">
        <button
          type="button"
          className={
            item.favorite
              ? 'wiki-button wiki-button--quiet saved-item__favorite is-active'
              : 'wiki-button wiki-button--quiet saved-item__favorite'
          }
          aria-label={
            item.favorite ? `Remove favorite: ${item.term}` : `Add favorite: ${item.term}`
          }
          aria-pressed={item.favorite}
          onClick={() => void toggleFavorite()}
        >
          {item.favorite ? 'Remove favorite' : 'Add favorite'}
        </button>
        <button
          type="button"
          className="wiki-button wiki-button--quiet"
          aria-label={`Edit saved word: ${item.term}`}
          onClick={() => {
            setEditing((current) => !current)
            setError('')
          }}
        >
          Edit
        </button>
        <Link
          className="wiki-button wiki-button--quiet"
          to={lookupPath(item.pair, item.term)}
          aria-label={`Open fresh lookup for ${item.term}`}
        >
          Open fresh lookup
        </Link>
        <a
          className="saved-item__source"
          href={item.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Source for ${item.term}`}
        >
          Source
        </a>
        <ConfirmAction
          label="Delete"
          ariaLabel={`Delete saved word: ${item.term}`}
          confirmLabel="Confirm delete"
          description={`Delete “${item.term}” (${KIND_LABELS[item.kind].toLowerCase()}) from saved words? This cannot be undone.`}
          onConfirm={async () => {
            await deleteSavedItem(item.id)
            onStatus(`Deleted saved word “${item.term}”.`)
            await onChanged()
          }}
        />
      </div>
    </article>
  )
}

export function LibraryPage() {
  useDocumentTitle('Saved library')
  const { preferences } = usePreferences()
  const [items, setItems] = useState<SavedItemRecord[]>([])
  const [collections, setCollections] = useState<SavedCollection[]>([])
  const [profile, setProfile] = useState<LocalProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  const [query, setQuery] = useState('')
  const [kindFilter, setKindFilter] = useState<SavedItemKind | 'all'>('all')
  const [collectionFilter, setCollectionFilter] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [favoriteOnly, setFavoriteOnly] = useState(false)

  const searchId = useId()
  const kindId = useId()
  const collectionFilterId = useId()
  const tagFilterId = useId()
  const favoriteId = useId()

  const reload = useCallback(async () => {
    try {
      const [saved, cols, profile] = await Promise.all([
        listSavedItems(),
        listCollections(),
        loadLocalProfile(),
      ])
      setItems(saved)
      setCollections(cols)
      setProfile(profile)
      setError('')
    } catch {
      setError('Saved words could not be loaded from this browser.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const allTags = useMemo(() => {
    const tags = new Set<string>()
    for (const item of items) {
      for (const tag of item.tags) tags.add(tag)
    }
    return [...tags].sort((left, right) => left.localeCompare(right))
  }, [items])

  useEffect(() => {
    if (tagFilter && !allTags.some((tag) => tag.toLocaleLowerCase() === tagFilter.toLocaleLowerCase())) {
      setTagFilter('')
    }
  }, [allTags, tagFilter])

  useEffect(() => {
    if (collectionFilter && !collections.some((collection) => collection.id === collectionFilter)) {
      setCollectionFilter('')
    }
  }, [collections, collectionFilter])

  const visibleItems = useMemo(
    () =>
      filterSavedItems(items, {
        query,
        kind: kindFilter,
        favoriteOnly,
        collectionId: collectionFilter,
        tag: tagFilter,
      }),
    [items, query, kindFilter, favoriteOnly, collectionFilter, tagFilter],
  )

  const hasFilters =
    query.trim() !== '' ||
    kindFilter !== 'all' ||
    favoriteOnly ||
    collectionFilter !== '' ||
    tagFilter !== ''

  const clearFilters = () => {
    setQuery('')
    setKindFilter('all')
    setFavoriteOnly(false)
    setCollectionFilter('')
    setTagFilter('')
  }

  const collectionOptions = collections
  return (
    <article className="wiki-page library-page">
      <header className="page-header">
        <h1 className="page-title">Saved library</h1>
        <p className="page-lede">
          Saved senses, examples and phrases with your own favorites, collections, tags and notes.
          To add an item, open a dictionary entry or phrasebook translation and choose{' '}
          <strong>Save to Saved words</strong>. Everything here is stored only in this browser
          profile; there is no sign-in, account recovery or cross-device sync.
        </p>
      </header>

      {profile ? (
        <p className="library-profile-line">
          Local profile: <strong>{profile.displayName}</strong> — shown only in this browser.{' '}
          <a href="#local-profile">Edit local profile</a>
        </p>
      ) : (
        <p className="library-profile-line">
          No optional local profile is set.{' '}
          <a href="#local-profile">Set a local profile</a> or manage backup and data settings below.
        </p>
      )}

      {status ? (
        <p className="form-status" role="status">
          {status}
        </p>
      ) : null}
      {error ? (
        <Notice tone="error" title="Saved words unavailable" role="alert">
          <p>{error}</p>
        </Notice>
      ) : null}

      {loading ? (
        <p className="lookup-status" role="status">
          Loading saved words…
        </p>
      ) : (
        <>
          <CollectionsSection
            collections={collections}
            items={items}
            onChanged={reload}
            onStatus={setStatus}
          />

          <section className="library-section" aria-labelledby="saved-words-heading">
            <h2 id="saved-words-heading">Saved words</h2>
            {items.length === 0 ? (
              <Notice tone="info" title="No saved words yet">
                <p>
                  Use <strong>Save</strong> on a dictionary sense, example or phrase to keep it
                  here. You can also{' '}
                  <Link to={`/translate/${pairToSlug(preferences.pair)}`}>
                    look up a word
                  </Link>{' '}
                  or <Link to="/phrasebook">browse the phrasebook</Link>.
                </p>
              </Notice>
            ) : (
              <>
                <div className="saved-filters" role="group" aria-label="Filter saved words">
                  <div className="form-field form-field--grow">
                    <label htmlFor={searchId}>Filter saved words</label>
                    <input
                      id={searchId}
                      type="search"
                      value={query}
                      placeholder="Search term, text, note or tag"
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor={kindId}>Kind</label>
                    <select
                      id={kindId}
                      value={kindFilter}
                      onChange={(event) => {
                        const value = event.target.value
                        if (value === 'all' || value === 'sense' || value === 'example' || value === 'phrase') {
                          setKindFilter(value)
                        }
                      }}
                    >
                      <option value="all">All kinds</option>
                      <option value="sense">Senses</option>
                      <option value="example">Examples</option>
                      <option value="phrase">Phrases</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor={collectionFilterId}>Collection</label>
                    <select
                      id={collectionFilterId}
                      value={collectionFilter}
                      onChange={(event) => setCollectionFilter(event.target.value)}
                    >
                      <option value="">All collections</option>
                      {collectionOptions.map((collection) => (
                        <option key={collection.id} value={collection.id}>
                          {collection.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor={tagFilterId}>Tag</label>
                    <select
                      id={tagFilterId}
                      value={tagFilter}
                      onChange={(event) => setTagFilter(event.target.value)}
                    >
                      <option value="">All tags</option>
                      {allTags.map((tag) => (
                        <option key={tag} value={tag}>
                          {tag}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="checkbox-field" htmlFor={favoriteId}>
                    <input
                      id={favoriteId}
                      type="checkbox"
                      checked={favoriteOnly}
                      onChange={(event) => setFavoriteOnly(event.target.checked)}
                    />
                    <span>Favorites only</span>
                  </label>
                  <button
                    type="button"
                    className="wiki-button wiki-button--quiet"
                    disabled={!hasFilters}
                    onClick={clearFilters}
                  >
                    Clear filters
                  </button>
                </div>
                <p className="saved-count" role="status">
                  Showing {visibleItems.length} of {items.length} saved{' '}
                  {items.length === 1 ? 'word' : 'words'}.
                </p>
                {visibleItems.length === 0 ? (
                  <p className="muted-note">No saved words match these filters.</p>
                ) : (
                  <div className="saved-items">
                    {visibleItems.map((item) => (
                      <SavedItemCard
                        key={item.id}
                        item={item}
                        collections={collections}
                        onChanged={reload}
                        onStatus={setStatus}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          <ProfileSection
            profile={profile}
            onChanged={reload}
            onStatus={setStatus}
          />

          <LocalDataSection onChanged={reload} />
        </>
      )}
    </article>
  )
}
