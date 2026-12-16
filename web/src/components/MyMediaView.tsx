import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Folder,
  FolderHeart,
  Key,
  Layers,
  Plus,
  Puzzle,
  Radio,
  RefreshCw,
  Settings,
} from 'lucide-react';
import {
  DebridConfig,
  DebridServiceId,
  FloxProfile,
  MediaItem,
  ServerConnection,
  ServerLibraryView,
  ServerType,
  StremioAddonConfig,
  WebDavEntry,
} from '../types';
import {
  EmbyJellyfinHubData,
  fetchEmbyJellyfinHubData,
  fetchEmbyJellyfinPaginatedItems,
  fetchWebDavOrSiloEntries,
  syncAllEmbyJellyfinItems,
} from '../services/streamResolver';
import {
  loadServerCatalogFromDb,
  saveServerCatalogToDb,
} from '../services/indexedCatalogDb';
import { filterMediaForProfile, isRestrictedMode } from '../services/profileService';
import {
  applyMultiDiscoverFilters,
  DEFAULT_MULTI_DISCOVER_FILTER,
  getDiscoverGenreOptions,
  MultiDiscoverFilterState,
} from '../services/discoverFilter';
import { CompactFilterBar } from './CompactFilterBar';
import { ServerLoginModal } from './LibraryViews';
import { PosterShelf } from './PosterShelf';
import { PosterCard } from './PosterCard';

const SOURCE_ORDER: Array<{ id: ServerType; label: string }> = [
  { id: 'emby', label: 'Emby' },
  { id: 'jellyfin', label: 'Jellyfin' },
  { id: 'silo', label: 'Silo' },
  { id: 'webdav', label: 'WebDAV' },
];

type SortMode = 'Recently added' | 'A-Z' | 'Release date';

export const MyMediaView: React.FC<{
  servers: Record<ServerType, ServerConnection>;
  activeProfile: FloxProfile;
  pinUnlocked: boolean;
  watchlistIds: string[];
  onToggleWatchlist: (item: MediaItem) => void;
  onSaveServer: (conn: ServerConnection) => void;
  onSelectMedia: (item: MediaItem) => void;
}> = ({ servers, activeProfile, pinUnlocked, watchlistIds, onToggleWatchlist, onSaveServer, onSelectMedia }) => {
  // Exact top-left source pills defaulting to Emby
  const [activeSource, setActiveSource] = useState<ServerType>('emby');
  const [modalTarget, setModalTarget] = useState<ServerType | null>(null);
  const [loading, setLoading] = useState(false);

  // Emby / Jellyfin real server state
  const [hubData, setHubData] = useState<EmbyJellyfinHubData | null>(null);
  const [drillDown, setDrillDown] = useState<{
    parentId: string;
    title: string;
    items: MediaItem[];
    totalCount: number;
    sortMode: SortMode;
  } | null>(null);
  const [showLiveTvGrid, setShowLiveTvGrid] = useState(false);
  const [fullCatalogItems, setFullCatalogItems] = useState<MediaItem[]>([]);
  const [fullSyncProgress, setFullSyncProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [contentTypeFilter, setContentTypeFilter] = useState<'All' | 'Movies' | 'Series' | 'Shows' | 'Soaps'>('All');
  const [fullGridLimit, setFullGridLimit] = useState(100);
  const [showCategorySidebar, setShowCategorySidebar] = useState(true);
  const [libraryCategorySearch, setLibraryCategorySearch] = useState('');
  const [filterState, setFilterState] = useState<MultiDiscoverFilterState>(DEFAULT_MULTI_DISCOVER_FILTER);
  const allowAdultGenres = !isRestrictedMode(activeProfile, pinUnlocked);

  // Silo / WebDAV folder browsing state
  const [dirPath, setDirPath] = useState<string>('');
  const [dirEntries, setDirEntries] = useState<WebDavEntry[]>([]);
  const [dirSort, setDirSort] = useState<SortMode>('A-Z');

  const conn = servers[activeSource];
  const sourceLabel = SOURCE_ORDER.find((s) => s.id === activeSource)?.label || 'Emby';

  const loadSourceData = async (target: ServerType, currentConn: ServerConnection) => {
    setDrillDown(null);
    setShowLiveTvGrid(false);
    if (!currentConn.connected || !currentConn.serverUrl) {
      setHubData(null);
      setDirEntries([]);
      return;
    }

    setLoading(true);
    if (target === 'emby' || target === 'jellyfin') {
      const [data, cachedFull] = await Promise.all([
        fetchEmbyJellyfinHubData(currentConn),
        loadServerCatalogFromDb(target),
      ]);
      setHubData(data);
      setFullCatalogItems(cachedFull.items);
    } else {
      const entries = await fetchWebDavOrSiloEntries(currentConn, dirPath);
      setDirEntries(entries);
    }
    setLoading(false);
  };

  const handleSyncFullServerCatalog = async () => {
    if (activeSource !== 'emby' && activeSource !== 'jellyfin') return;
    setLoading(true);
    setFullSyncProgress({ loaded: 0, total: 0 });
    const items = await syncAllEmbyJellyfinItems(conn, (loaded, total) => {
      setFullSyncProgress({ loaded, total });
    });
    setFullCatalogItems(items);
    await saveServerCatalogToDb(activeSource, items);
    setFullSyncProgress(null);
    setLoading(false);
  };

  useEffect(() => {
    loadSourceData(activeSource, conn);
  }, [activeSource, conn.connected, conn.serverUrl, conn.token, dirPath]);

  const openDrillDown = async (
    parentId: string,
    title: string,
    sortMode: SortMode = 'Recently added'
  ) => {
    setLoading(true);
    const res = await fetchEmbyJellyfinPaginatedItems(conn, parentId, sortMode, 0, 100);
    setDrillDown({
      parentId,
      title,
      items: filterMediaForProfile(res.items, activeProfile, pinUnlocked),
      totalCount: res.totalCount,
      sortMode,
    });
    setLoading(false);
  };

  const loadMoreDrillDown = async () => {
    if (!drillDown) return;
    setLoading(true);
    const res = await fetchEmbyJellyfinPaginatedItems(
      conn,
      drillDown.parentId,
      drillDown.sortMode,
      drillDown.items.length,
      100
    );
    setDrillDown({
      ...drillDown,
      items: [
        ...drillDown.items,
        ...filterMediaForProfile(res.items, activeProfile, pinUnlocked),
      ],
      totalCount: res.totalCount,
    });
    setLoading(false);
  };

  const handleCardSelect = (item: MediaItem) => {
    if (item.isCollection) {
      openDrillDown(item.id, item.title);
    } else {
      onSelectMedia(item);
    }
  };

  useEffect(() => {
    const allowed = getDiscoverGenreOptions(allowAdultGenres);
    if (!allowed.includes(filterState.genre)) {
      setFilterState((prev) => ({ ...prev, genre: 'All Genres' }));
    }
  }, [allowAdultGenres, filterState.genre]);

  const safeFilter = (list: MediaItem[]) =>
    applyMultiDiscoverFilters(
      filterMediaForProfile(list, activeProfile, pinUnlocked),
      filterState,
      { allowAdult: allowAdultGenres }
    );

  const sortedDirEntries = [...dirEntries]
    .filter((entry) => {
      if (entry.isFolder) return true;
      if (filterState.genre !== 'All Genres') {
        if (!entry.name.toLowerCase().includes(filterState.genre.toLowerCase())) return false;
      }
      if (filterState.language !== 'All Languages') {
        if (!entry.name.toLowerCase().includes(filterState.language.toLowerCase())) return false;
      }
      if (filterState.year !== 'All Years') {
        const yMatch = entry.name.match(/\b(19\d{2}|20\d{2})\b/);
        const y = yMatch ? parseInt(yMatch[1], 10) : 2025;
        if (filterState.year === '2026' && y !== 2026) return false;
        if (filterState.year === '2025' && y !== 2025) return false;
        if (filterState.year === '2020–2024' && (y < 2020 || y > 2024)) return false;
        if (filterState.year === '2010s' && (y < 2010 || y > 2019)) return false;
        if (filterState.year === '2000s' && (y < 2000 || y > 2009)) return false;
        if (filterState.year === 'Classic' && y >= 2000) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      if (filterState.sort === 'A–Z' || dirSort === 'A-Z') return a.name.localeCompare(b.name);
      return b.name.localeCompare(a.name);
    });

  return (
    <div className="flex h-full flex-col gap-5 overflow-hidden px-5 pt-4">
      {/* Header: Top-Left Source Pills (Emby -> Jellyfin -> Silo -> WebDAV) + Top-Right + Add/Configure */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <FolderHeart className="mr-1 h-5 w-5 text-cyan-400" />
          {SOURCE_ORDER.map((src) => {
            const active = activeSource === src.id;
            const isConn = servers[src.id].connected;
            return (
              <button
                key={src.id}
                type="button"
                onClick={() => {
                  setDirPath('');
                  setActiveSource(src.id);
                }}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-cyan-400 text-slate-950'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                <span>{src.label}</span>
                {isConn && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      active ? 'bg-slate-950' : 'bg-emerald-400'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Contextual Top-Right + Add / Configure Server Button */}
        <div className="flex items-center gap-2">
          {conn.connected && (activeSource === 'emby' || activeSource === 'jellyfin') && (
            <button
              type="button"
              disabled={loading}
              onClick={handleSyncFullServerCatalog}
              className="flex items-center gap-1.5 rounded-full border border-cyan-400/50 bg-cyan-400/15 px-3.5 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-400/25 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>
                {fullSyncProgress
                  ? `Syncing (${fullSyncProgress.loaded}/${fullSyncProgress.total || '?'})`
                  : 'Sync Full Catalog'}
              </span>
            </button>
          )}
          {conn.connected && (
            <button
              type="button"
              onClick={() => loadSourceData(activeSource, conn)}
              className="rounded-full bg-white/10 p-2 text-slate-200 hover:bg-white/20"
              title="Refresh Library"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setModalTarget(activeSource)}
            className="flex items-center gap-1.5 rounded-full bg-cyan-400 px-4 py-1.5 text-xs font-extrabold text-slate-950 shadow-lg hover:bg-cyan-300"
          >
            {conn.connected ? <Settings className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{conn.connected ? `Configure ${sourceLabel}` : `+ Add ${sourceLabel} Server`}</span>
          </button>
        </div>
      </div>

      {/* Screen-Top Compact Filter Bar across Emby, Jellyfin, Silo & WebDAV */}
      {conn.connected && (
        <CompactFilterBar
          filterState={filterState}
          onFilterChange={(next) => {
            setFilterState(next);
            setFullGridLimit(100);
          }}
          showSource={false}
          allowAdultGenres={allowAdultGenres}
          onReset={() => setFullGridLimit(100)}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto pb-12 no-scrollbar">
        {!conn.connected ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-3xl border border-white/10 bg-white/5 p-8 text-center">
            <h2 className="text-xl font-extrabold text-white">Connect your {sourceLabel} Server</h2>
            <p className="max-w-md text-xs text-slate-400">
              Click <strong className="text-cyan-300">+ Add {sourceLabel} Server</strong> in the top-right corner to enter your server URL, username, and password to load your real libraries.
            </p>
            <button
              type="button"
              onClick={() => setModalTarget(activeSource)}
              className="mt-1 rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950"
            >
              + Add {sourceLabel} Server
            </button>
          </div>
        ) : activeSource === 'emby' || activeSource === 'jellyfin' ? (
          drillDown ? (
            /* Paginated Drill-Down Grid for any Library View or Collection */
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setDrillDown(null)}
                    className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back
                  </button>
                  <h2 className="text-lg font-extrabold text-white">
                    {drillDown.title} ({drillDown.totalCount})
                  </h2>
                </div>

                <div className="flex gap-1.5">
                  {(['Recently added', 'A-Z', 'Release date'] as SortMode[]).map((sm) => (
                    <button
                      key={sm}
                      type="button"
                      onClick={() => openDrillDown(drillDown.parentId, drillDown.title, sm)}
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        drillDown.sortMode === sm
                          ? 'bg-white text-slate-950'
                          : 'bg-white/10 text-slate-300 hover:bg-white/20'
                      }`}
                    >
                      {sm}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {drillDown.items.map((item) => (
                  <PosterCard
                    key={`dd-${item.id}`}
                    item={item}
                    showTypeBadge
                    inWatchlist={watchlistIds.includes(item.id)}
                    onToggleWatchlist={onToggleWatchlist}
                    onSelect={handleCardSelect}
                  />
                ))}
              </div>

              {drillDown.items.length < drillDown.totalCount && (
                <div className="flex justify-center pt-4">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={loadMoreDrillDown}
                    className="rounded-full bg-cyan-400 px-6 py-2 text-xs font-extrabold text-slate-950 disabled:opacity-50"
                  >
                    {loading ? 'Loading...' : `Load More (${drillDown.items.length} / ${drillDown.totalCount})`}
                  </button>
                </div>
              )}
            </div>
          ) : hubData ? (
            <div className="flex items-start gap-4">
              {showCategorySidebar ? (
                <aside className="sticky top-0 flex max-h-[calc(100vh-12rem)] w-64 shrink-0 flex-col gap-2 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                      Libraries ({hubData.views.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowCategorySidebar(false)}
                      title="Collapse libraries"
                      className="rounded-lg bg-white/10 p-1 text-slate-300 hover:bg-white/20 hover:text-white"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <input
                    value={libraryCategorySearch}
                    onChange={(e) => setLibraryCategorySearch(e.target.value)}
                    placeholder="Filter libraries..."
                    className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
                  />

                  <div className="flex flex-1 flex-col gap-1 overflow-y-auto pr-1 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setShowLiveTvGrid(false)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                        !showLiveTvGrid
                          ? 'bg-cyan-400 text-slate-950'
                          : 'text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <span>All Shelves</span>
                    </button>

                    {hubData.liveTvChannels.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowLiveTvGrid(!showLiveTvGrid)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                          showLiveTvGrid
                            ? 'bg-emerald-400 text-slate-950'
                            : 'text-emerald-300 hover:bg-emerald-500/15'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <Radio className="h-3.5 w-3.5" />
                          Live TV
                        </span>
                        <span className="rounded-full bg-black/20 px-2 py-0.5 text-[10px] font-bold">
                          {hubData.liveTvChannels.length}
                        </span>
                      </button>
                    )}

                    {hubData.views
                      .filter(
                        (v) =>
                          !libraryCategorySearch.trim() ||
                          v.name.toLowerCase().includes(libraryCategorySearch.trim().toLowerCase())
                      )
                      .map((view: ServerLibraryView) => (
                        <button
                          key={view.id}
                          type="button"
                          onClick={() => openDrillDown(view.id, view.name)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
                        >
                          <span className="break-words leading-snug">{view.name}</span>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        </button>
                      ))}

                    {hubData.collections.length > 0 && (
                      <>
                        <div className="mt-2 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Collections ({hubData.collections.length})
                        </div>
                        {hubData.collections
                          .filter(
                            (c) =>
                              !libraryCategorySearch.trim() ||
                              c.title.toLowerCase().includes(libraryCategorySearch.trim().toLowerCase())
                          )
                          .map((col) => (
                            <button
                              key={`col-side-${col.id}`}
                              type="button"
                              onClick={() => handleCardSelect(col)}
                              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-[11px] font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
                            >
                              <span className="break-words leading-snug">{col.title}</span>
                            </button>
                          ))}
                      </>
                    )}
                  </div>
                </aside>
              ) : null}

              <div className="min-w-0 flex-1 flex flex-col gap-6">
                {!showCategorySidebar && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowCategorySidebar(true)}
                      className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold text-cyan-300 hover:bg-white/20"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                      <span>Show Libraries ({hubData.views.length})</span>
                    </button>
                  </div>
                )}

              {showLiveTvGrid && hubData.liveTvChannels.length > 0 && (
                <PosterShelf
                  title={`${hubData.serverName} · Live TV & Recordings`}
                  items={safeFilter(hubData.liveTvChannels)}
                  onSelect={handleCardSelect}
                />
              )}

              {/* Continue Watching with Episode & Progress */}
              {hubData.continueWatching.length > 0 && (
                <section className="flex flex-col gap-2.5">
                  <h2 className="text-base font-bold text-white">Continue Watching</h2>
                  <div className="flex gap-4 overflow-x-auto pb-2 no-scrollbar">
                    {safeFilter(hubData.continueWatching).map((item) => (
                      <div key={`cw-${item.id}`} className="flex flex-col gap-1">
                        <PosterCard item={item} onSelect={handleCardSelect} />
                        {(item.episodeLabel || item.progressPercent) && (
                          <div className="w-36">
                            <div className="h-1 w-full overflow-hidden rounded-full bg-white/20">
                              <div
                                style={{ width: `${Math.min(100, item.progressPercent || 15)}%` }}
                                className="h-full bg-cyan-400"
                              />
                            </div>
                            {item.episodeLabel && (
                              <p className="mt-0.5 text-[10px] font-bold text-cyan-300">
                                {item.episodeLabel}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Favourites */}
              {hubData.favourites.length > 0 && (
                <PosterShelf
                  title="Favourites"
                  items={safeFilter(hubData.favourites)}
                  watchlistIds={watchlistIds}
                  onToggleWatchlist={onToggleWatchlist}
                  onSelect={handleCardSelect}
                />
              )}

              {/* Collections in <Server Name> */}
              {hubData.collections.length > 0 && (
                <PosterShelf
                  title={`Collections in ${hubData.serverName}`}
                  items={safeFilter(hubData.collections)}
                  watchlistIds={watchlistIds}
                  onToggleWatchlist={onToggleWatchlist}
                  onSelect={handleCardSelect}
                />
              )}

              {/* Recently Added per Library View */}
              {hubData.latestByView.map(({ view, items }) => {
                const filtered = safeFilter(items);
                if (filtered.length === 0) return null;
                return (
                  <PosterShelf
                    key={`latest-${view.id}`}
                    title={`Recently Added · ${view.name}`}
                    items={filtered}
                    watchlistIds={watchlistIds}
                    onToggleWatchlist={onToggleWatchlist}
                    onSelect={handleCardSelect}
                  />
                );
              })}

              {/* Full IndexedDB Server Catalog (Movies, Series, Shows, Soaps) */}
              {fullCatalogItems.length > 0 && (() => {
                const safeFull = safeFilter(fullCatalogItems).filter((i) => {
                  if (contentTypeFilter === 'All') return true;
                  const ct = i.contentType || (i.isSeries ? 'Series' : 'Movies');
                  return ct === contentTypeFilter;
                });
                const pagedFull = safeFull.slice(0, fullGridLimit);
                return (
                  <section className="flex flex-col gap-3 pt-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-white">
                        Full Library Index ({safeFull.length.toLocaleString()})
                      </h2>
                      <div className="flex flex-wrap gap-1.5">
                        {(['All', 'Movies', 'Series', 'Shows', 'Soaps'] as const).map((ct) => (
                          <button
                            key={ct}
                            type="button"
                            onClick={() => {
                              setContentTypeFilter(ct);
                              setFullGridLimit(100);
                            }}
                            className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                              contentTypeFilter === ct
                                ? 'bg-cyan-400 text-slate-950'
                                : 'bg-white/10 text-slate-300 hover:bg-white/20'
                            }`}
                          >
                            {ct}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                      {pagedFull.map((item) => (
                        <PosterCard
                          key={`full-${item.id}`}
                          item={item}
                          showTypeBadge
                          inWatchlist={watchlistIds.includes(item.id)}
                          onToggleWatchlist={onToggleWatchlist}
                          onSelect={handleCardSelect}
                        />
                      ))}
                    </div>

                    {fullGridLimit < safeFull.length && (
                      <div className="flex justify-center pt-2">
                        <button
                          type="button"
                          onClick={() => setFullGridLimit((v) => v + 100)}
                          className="rounded-full bg-cyan-400 px-6 py-2 text-xs font-extrabold text-slate-950"
                        >
                          Load More ({pagedFull.length.toLocaleString()} / {safeFull.length.toLocaleString()})
                        </button>
                      </div>
                    )}
                  </section>
                );
              })()}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-xs text-slate-300">
              {loading
                ? `Loading ${sourceLabel} libraries...`
                : `Connected to ${conn.serverUrl}. No libraries returned yet — check server permissions or Test Connection in Configure ${sourceLabel}.`}
            </div>
          )
        ) : (
          /* Silo / WebDAV Real Directory Browsing */
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-300">
                <button
                  type="button"
                  onClick={() => setDirPath('')}
                  className="rounded-full bg-white/10 px-3 py-1 font-bold text-white hover:bg-white/20"
                >
                  Root
                </button>
                {dirPath && (
                  <>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                    <span className="truncate font-semibold text-cyan-300">{dirPath}</span>
                  </>
                )}
              </div>

              <div className="flex gap-1.5">
                {(['A-Z', 'Recently added'] as SortMode[]).map((sm) => (
                  <button
                    key={sm}
                    type="button"
                    onClick={() => setDirSort(sm)}
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      dirSort === sm ? 'bg-white text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {sm}
                  </button>
                ))}
              </div>
            </div>

            {sortedDirEntries.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-xs text-slate-300">
                {loading
                  ? `Browsing ${sourceLabel} directory...`
                  : `No media files or folders found at ${conn.serverUrl}${dirPath ? `/${dirPath}` : ''}.`}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {sortedDirEntries.map((entry) =>
                  entry.isFolder ? (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => setDirPath(entry.path.replace(/^\/+|\/+$/g, ''))}
                      className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-white/15 bg-white/5 p-4 text-left transition hover:border-cyan-400"
                    >
                      <Folder className="h-7 w-7 text-amber-300" />
                      <p className="line-clamp-2 text-xs font-bold text-white">{entry.name}</p>
                    </button>
                  ) : (
                    <PosterCard
                      key={entry.path}
                      item={{
                        id: `${activeSource}-${entry.path}`,
                        title: entry.name,
                        year: 2025,
                        isSeries: /s\d{2}e\d{2}/i.test(entry.name),
                        genres: [sourceLabel],
                        rating: 7.5,
                        votes: 100,
                        runtimeMinutes: 100,
                        synopsis: `${sourceLabel} media file`,
                        sourceName: sourceLabel,
                        qualityBadge: /2160|4k/i.test(entry.name) ? '4K UHD' : '1080p',
                        streamUrl: entry.streamUrl,
                      }}
                      showTypeBadge
                      onSelect={onSelectMedia}
                    />
                  )
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {modalTarget && (
        <ServerLoginModal
          serverType={modalTarget}
          initial={servers[modalTarget]}
          onSave={(updated) => {
            onSaveServer(updated);
            setActiveSource(updated.type);
          }}
          onClose={() => setModalTarget(null)}
        />
      )}
    </div>
  );
};

export const MediaHubView: React.FC<{
  stremioAddons: StremioAddonConfig[];
  debridConfigs: Record<DebridServiceId, DebridConfig>;
  onOpenSettingsTab: (tab: 'stremio' | 'debrid' | 'byol') => void;
}> = ({ stremioAddons, debridConfigs, onOpenSettingsTab }) => {
  const activeAddons = stremioAddons.filter((a) => a.enabled);
  const activeDebrid = Object.values(debridConfigs).filter((d) => d.enabled && d.apiKey);

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
      <div className="flex items-center gap-3">
        <Layers className="h-6 w-6 text-cyan-400" />
        <div>
          <h1 className="text-2xl font-extrabold text-white">MediaHUB</h1>
          <p className="text-xs text-slate-400">
            Built-In 52-Source Waterfall Engine + Optional Add-ons & Debrid Resolvers
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">Built-In Engine</p>
          <p className="mt-1 text-2xl font-black text-white">52 Sources Active</p>
          <p className="mt-1 text-xs text-slate-300">
            Zero-setup HTTP waterfall active out-of-the-box for ▶ Play best.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenSettingsTab('stremio')}
          className="rounded-2xl border border-white/15 bg-white/5 p-5 text-left transition hover:border-cyan-400"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">Stremio Add-ons</span>
            <Puzzle className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="mt-1 text-2xl font-black text-white">{activeAddons.length} Active</p>
          <p className="mt-1 text-xs text-slate-400">Manage manifest.json add-ons in Settings</p>
        </button>

        <button
          type="button"
          onClick={() => onOpenSettingsTab('debrid')}
          className="rounded-2xl border border-white/15 bg-white/5 p-5 text-left transition hover:border-cyan-400"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-300">Debrid & Usenet</span>
            <Key className="h-4 w-4 text-amber-300" />
          </div>
          <p className="mt-1 text-2xl font-black text-white">{activeDebrid.length} Connected</p>
          <p className="mt-1 text-xs text-slate-400">Real-Debrid, TorBox, AllDebrid, Premiumize</p>
        </button>
      </div>
    </div>
  );
};
