import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, FolderOpen, Plus, Radio, RefreshCw, Search, X } from 'lucide-react';
import { FloxProfile, IptvConfig, IptvVodItem, MediaItem } from '../types';
import {
  CatalogSyncProgress,
  fetchIptvFullCatalog,
  resolveEpgUrl,
  testIptvConnection,
} from '../services/streamResolver';
import {
  loadIptvCatalogFromDb,
  saveIptvCatalogToDb,
} from '../services/indexedCatalogDb';
import { filterIptvForProfile, isRestrictedMode } from '../services/profileService';
import {
  applyMultiDiscoverFilters,
  DEFAULT_MULTI_DISCOVER_FILTER,
  getDiscoverGenreOptions,
  MultiDiscoverFilterState,
} from '../services/discoverFilter';
import { CompactFilterBar } from './CompactFilterBar';
import { PosterCard } from './PosterCard';

type IptvTab = 'All' | 'Movies' | 'Series' | 'Shows' | 'Soaps' | 'Live TV';
const IPTV_TABS: IptvTab[] = ['All', 'Movies', 'Series', 'Shows', 'Soaps', 'Live TV'];

interface IptvVodViewProps {
  iptvConfig: IptvConfig;
  activeProfile: FloxProfile;
  pinUnlocked: boolean;
  watchlistIds: string[];
  onToggleWatchlist: (item: MediaItem) => void;
  onSaveIptv: (cfg: IptvConfig) => void;
  onCatalogSynced?: (items: IptvVodItem[]) => void;
  onSelectMedia: (item: MediaItem) => void;
  onPlayLiveChannel: (channel: IptvVodItem) => void;
}

export const IptvVodView: React.FC<IptvVodViewProps> = ({
  iptvConfig,
  activeProfile,
  pinUnlocked,
  watchlistIds,
  onToggleWatchlist,
  onSaveIptv,
  onCatalogSynced,
  onSelectMedia,
  onPlayLiveChannel,
}) => {
  const [tab, setTab] = useState<IptvTab>('All');
  const [rawItems, setRawItems] = useState<IptvVodItem[]>([]);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState<CatalogSyncProgress | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categorySearch, setCategorySearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [showCategorySidebar, setShowCategorySidebar] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [filterState, setFilterState] = useState<MultiDiscoverFilterState>(DEFAULT_MULTI_DISCOVER_FILTER);
  const allowAdultGenres = !isRestrictedMode(activeProfile, pinUnlocked);

  // Top-right + Add Playlist modal (4-field setup + Test/Save/Cancel)
  const [showModal, setShowModal] = useState(false);
  const [mode, setMode] = useState<'m3u' | 'xtream'>(iptvConfig.mode);
  const [m3uUrl, setM3uUrl] = useState(iptvConfig.m3uUrl);
  const [xtreamHost, setXtreamHost] = useState(iptvConfig.xtreamHost);
  const [xtreamUser, setXtreamUser] = useState(iptvConfig.xtreamUser);
  const [xtreamPass, setXtreamPass] = useState(iptvConfig.xtreamPass);
  const [epgUrl, setEpgUrl] = useState(iptvConfig.epgUrl || '');
  const [showPass, setShowPass] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  const runFullSync = async (cfg: IptvConfig) => {
    if (!cfg.m3uUrl.trim() && !cfg.xtreamHost.trim()) return;
    setSyncing(true);
    setSyncError(null);
    setProgress({ categoriesCount: 0, itemsCount: 0, stage: 'Starting sync...' });
    try {
      const items = await fetchIptvFullCatalog(cfg, (p) => setProgress(p));
      setRawItems(items);
      const now = Date.now();
      setSyncedAt(now);
      await saveIptvCatalogToDb(items);
      onCatalogSynced?.(items);
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : 'IPTV catalog sync failed');
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    let active = true;
    loadIptvCatalogFromDb().then((cached) => {
      if (!active) return;
      if (cached.items.length > 0) {
        setRawItems(cached.items);
        setSyncedAt(cached.syncedAt);
      } else if (iptvConfig.m3uUrl.trim() || iptvConfig.xtreamHost.trim()) {
        runFullSync(iptvConfig);
      }
    });
    return () => {
      active = false;
    };
  }, [iptvConfig.m3uUrl, iptvConfig.xtreamHost, iptvConfig.xtreamUser]);

  const safeItems = useMemo(
    () => filterIptvForProfile(rawItems, activeProfile, pinUnlocked),
    [rawItems, activeProfile, pinUnlocked]
  );

  const tabItems = useMemo(() => {
    if (tab === 'All') return safeItems;
    return safeItems.filter((item) => {
      if (tab === 'Live TV') {
        return Boolean(item.isLive) || item.contentType === 'Live TV';
      }
      if (item.isLive || item.contentType === 'Live TV') return false;
      const ct = item.contentType || (item.isSeries ? 'Series' : 'Movies');
      return ct === tab;
    });
  }, [safeItems, tab]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of tabItems) {
      counts.set(item.category, (counts.get(item.category) || 0) + 1);
    }
    const q = categorySearch.trim().toLowerCase();
    return Array.from(counts.entries())
      .filter(([name]) => !q || name.toLowerCase().includes(q))
      .sort((a, b) => b[1] - a[1]);
  }, [tabItems, categorySearch]);

  useEffect(() => {
    const allowed = getDiscoverGenreOptions(allowAdultGenres);
    if (!allowed.includes(filterState.genre)) {
      setFilterState((prev) => ({ ...prev, genre: 'All Genres' }));
    }
  }, [allowAdultGenres, filterState.genre]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = tabItems.filter((i) => {
      if (selectedCategory !== 'All' && i.category !== selectedCategory) return false;
      if (q && !i.title.toLowerCase().includes(q) && !i.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const byId = new Map<string, IptvVodItem>();
    const asMedia: MediaItem[] = base.map((vod) => {
      byId.set(vod.id, vod);
      const yearMatch = vod.title.match(/\b(19\d{2}|20\d{2})\b/);
      return {
        id: vod.id,
        title: vod.title,
        year: yearMatch ? parseInt(yearMatch[1], 10) : 2025,
        isSeries: vod.isSeries,
        genres: [vod.category],
        language: `${vod.category} ${vod.title}`,
        rating: 7.5,
        votes: 100,
        runtimeMinutes: 95,
        synopsis: `IPTV VOD · ${vod.category}`,
        posterUrl: vod.posterUrl,
        sourceName: 'IPTV VOD',
        qualityBadge: '1080p',
        streamUrl: vod.streamUrl,
        contentType: vod.contentType,
        xtreamSeriesId: vod.xtreamSeriesId,
        xtreamVodId: vod.xtreamVodId,
      };
    });

    return applyMultiDiscoverFilters(asMedia, filterState, { allowAdult: allowAdultGenres })
      .map((m) => byId.get(m.id))
      .filter((x): x is IptvVodItem => Boolean(x));
  }, [tabItems, selectedCategory, searchQuery, filterState, allowAdultGenres]);

  const paged = filtered.slice(0, visibleLimit);
  const hasConfiguredPlaylist = Boolean(iptvConfig.m3uUrl.trim() || iptvConfig.xtreamHost.trim());

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-hidden px-5 pt-4">
      {/* Header with Top-Level Content Tabs + Sync Full Catalog + + Add Playlist */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Radio className="h-6 w-6 text-cyan-400" />
          <h1 className="text-2xl font-extrabold text-white">IPTV VOD</h1>
          <div className="ml-1 flex flex-wrap gap-1.5">
            {IPTV_TABS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTab(t);
                  setSelectedCategory('All');
                  setVisibleLimit(100);
                }}
                className={`rounded-full px-3.5 py-1 text-xs font-bold transition ${
                  tab === t ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-300 hover:bg-white/20'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(100);
              }}
              placeholder="Search titles..."
              className="w-36 bg-transparent text-xs text-white outline-none placeholder:text-slate-500"
            />
          </div>

          {hasConfiguredPlaylist && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => runFullSync(iptvConfig)}
              className="flex items-center gap-1.5 rounded-full border border-cyan-400/50 bg-cyan-400/15 px-3.5 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-400/25 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Sync Full Catalog'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMode(iptvConfig.mode);
              setM3uUrl(iptvConfig.m3uUrl);
              setXtreamHost(iptvConfig.xtreamHost);
              setXtreamUser(iptvConfig.xtreamUser);
              setXtreamPass(iptvConfig.xtreamPass);
              setEpgUrl(iptvConfig.epgUrl || '');
              setTestResult(null);
              setShowModal(true);
            }}
            className="flex items-center gap-1.5 rounded-full bg-cyan-400 px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>+ Add Playlist</span>
          </button>
        </div>
      </div>

      {/* Sync Progress, EPG Info & Last-Synced Bar */}
      {(syncing || syncedAt || syncError) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            {syncError ? (
              <span className="font-semibold text-rose-300">{syncError}</span>
            ) : syncing && progress ? (
              `${progress.stage} · Loaded ${progress.categoriesCount} categories / ${progress.itemsCount.toLocaleString()} titles`
            ) : (
              `Indexed ${safeItems.length.toLocaleString()} titles across ${categoryCounts.length} categories`
            )}
          </span>
          <div className="flex items-center gap-3">
            {hasConfiguredPlaylist && !showCategorySidebar && (
              <button
                type="button"
                onClick={() => setShowCategorySidebar(true)}
                className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300 hover:bg-white/20"
              >
                <FolderOpen className="h-3 w-3" />
                <span>Show Categories</span>
              </button>
            )}
            {syncedAt && (
              <span>Last synced: {new Date(syncedAt).toLocaleTimeString()}</span>
            )}
          </div>
        </div>
      )}

      {/* Screen-Top Compact Filter Bar */}
      {hasConfiguredPlaylist && safeItems.length > 0 && (
        <CompactFilterBar
          filterState={filterState}
          onFilterChange={(next) => {
            setFilterState(next);
            setVisibleLimit(100);
          }}
          showSource={false}
          allowAdultGenres={allowAdultGenres}
          onReset={() => setVisibleLimit(100)}
        />
      )}

      {/* Main Split Area: Collapsible Vertical Category Sidebar + Poster/Channel Grid */}
      <div className="flex min-h-0 flex-1 gap-4 overflow-hidden">
        {hasConfiguredPlaylist && safeItems.length > 0 && showCategorySidebar && (
          <aside className="flex w-64 shrink-0 flex-col gap-2 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                Categories ({categoryCounts.length})
              </span>
              <button
                type="button"
                onClick={() => setShowCategorySidebar(false)}
                title="Collapse categories"
                className="rounded-lg bg-white/10 p-1 text-slate-300 hover:bg-white/20 hover:text-white"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
            </div>

            <input
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.target.value)}
              placeholder="Filter categories..."
              className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
            />

            <div className="flex flex-1 flex-col gap-1 overflow-y-auto pr-1 no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setVisibleLimit(100);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                  selectedCategory === 'All'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <span className="truncate">All</span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    selectedCategory === 'All' ? 'bg-slate-950/20 text-slate-950' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {tabItems.length.toLocaleString()}
                </span>
              </button>

              {categoryCounts.map(([cat, count]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setVisibleLimit(100);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                    selectedCategory === cat
                      ? 'bg-white text-slate-950'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="break-words leading-snug">{cat}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      selectedCategory === cat ? 'bg-slate-950/15 text-slate-950' : 'bg-white/10 text-slate-400'
                    }`}
                  >
                    {count.toLocaleString()}
                  </span>
                </button>
              ))}
            </div>
          </aside>
        )}

        {/* Incremental 100-Item Batched Grid */}
        <div className="min-w-0 flex-1 overflow-y-auto pb-12 no-scrollbar">
          {!hasConfiguredPlaylist && showCategorySidebar ? null : null}
          {hasConfiguredPlaylist && !showCategorySidebar && safeItems.length > 0 && (
            <div className="mb-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCategorySidebar(true)}
                className="flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold text-slate-200 hover:border-cyan-400"
              >
                <ChevronRight className="h-3.5 w-3.5 text-cyan-400" />
                <span>{selectedCategory}</span>
              </button>
            </div>
          )}
        {!hasConfiguredPlaylist ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-3xl border border-white/10 bg-white/5 p-8 text-center">
            <h2 className="text-xl font-extrabold text-white">No IPTV Playlist Configured</h2>
            <p className="max-w-md text-xs text-slate-400">
              Click <strong className="text-cyan-300">+ Add Playlist</strong> in the top-right corner to connect PrimeHub, PrimeServe, M3U, or Xtream Codes.
            </p>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950"
            >
              + Add Playlist
            </button>
          </div>
        ) : syncing && rawItems.length === 0 ? (
          <p className="text-xs text-slate-300">
            {progress?.stage || 'Fetching full catalog...'}
          </p>
        ) : paged.length === 0 ? (
          <p className="text-xs text-slate-400">No {tab} entries found for the current filter.</p>
        ) : tab === 'Live TV' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {paged.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onPlayLiveChannel(ch)}
                className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/5 p-3 text-left transition hover:border-cyan-400 hover:bg-white/10"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-900">
                  {ch.posterUrl ? (
                    <img src={ch.posterUrl} alt={ch.title} loading="lazy" decoding="async" className="h-full w-full object-contain" />
                  ) : (
                    <Radio className="h-5 w-5 text-cyan-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-white">{ch.title}</p>
                  <p className="truncate text-[11px] text-cyan-300">{ch.category}</p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {paged.map((vod) => {
              const vodId = vod.id;
              return (
                <PosterCard
                  key={vodId}
                  item={{
                    id: vodId,
                    title: vod.title,
                    year: 2025,
                    isSeries: vod.isSeries,
                    genres: [vod.category],
                    rating: 7.5,
                    votes: 100,
                    runtimeMinutes: 95,
                    synopsis: `IPTV VOD · ${vod.category}`,
                    posterUrl: vod.posterUrl,
                    sourceName: 'IPTV VOD',
                    qualityBadge: '1080p',
                    streamUrl: vod.streamUrl,
                    contentType: vod.contentType,
                    xtreamSeriesId: vod.xtreamSeriesId,
                    xtreamVodId: vod.xtreamVodId,
                  }}
                  showTypeBadge
                  inWatchlist={watchlistIds.includes(vodId)}
                  onToggleWatchlist={onToggleWatchlist}
                  onSelect={onSelectMedia}
                />
              );
            })}
          </div>
        )}

        {visibleLimit < filtered.length && (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => setVisibleLimit((v) => v + 100)}
              className="rounded-full bg-cyan-400 px-6 py-2 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
            >
              Load More ({paged.length.toLocaleString()} / {filtered.length.toLocaleString()})
            </button>
          </div>
        )}
        </div>
      </div>

      {/* Top-Right + Add Playlist Setup Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const resolvedEpg =
                epgUrl.trim() ||
                resolveEpgUrl({
                  mode,
                  m3uUrl,
                  xtreamHost,
                  xtreamUser,
                  xtreamPass,
                  epgUrl,
                });
              const nextCfg: IptvConfig = {
                mode,
                m3uUrl,
                xtreamHost,
                xtreamUser,
                xtreamPass,
                epgUrl: resolvedEpg,
              };
              onSaveIptv(nextCfg);
              setShowModal(false);
              runFullSync(nextCfg);
            }}
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0b1324] p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">IPTV Playlist Configuration</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-full bg-white/10 p-1.5 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-3 flex gap-2">
              {(['m3u', 'xtream'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    mode === m ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {m === 'm3u' ? 'M3U URL' : 'Xtream Codes'}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2.5">
              {mode === 'm3u' ? (
                <label className="text-xs font-semibold text-slate-300">
                  Server / M3U Playlist URL
                  <input
                    value={m3uUrl}
                    onChange={(e) => setM3uUrl(e.target.value)}
                    placeholder="https://.../playlist.m3u"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </label>
              ) : (
                <label className="text-xs font-semibold text-slate-300">
                  Server URL
                  <input
                    value={xtreamHost}
                    onChange={(e) => setXtreamHost(e.target.value)}
                    placeholder="http://server:port"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </label>
              )}

              <label className="text-xs font-semibold text-slate-300">
                Username
                <input
                  value={xtreamUser}
                  onChange={(e) => setXtreamUser(e.target.value)}
                  placeholder={mode === 'm3u' ? 'Username (optional for M3U)' : 'Username'}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>

              <label className="text-xs font-semibold text-slate-300">
                Password
                <div className="relative mt-1">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={xtreamPass}
                    onChange={(e) => setXtreamPass(e.target.value)}
                    placeholder={mode === 'm3u' ? 'Password (optional for M3U)' : 'Password'}
                    className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 pr-10 text-sm text-white outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              <label className="text-xs font-semibold text-slate-300">
                EPG URL (Optional)
                <input
                  value={epgUrl}
                  onChange={(e) => setEpgUrl(e.target.value)}
                  placeholder={
                    mode === 'xtream'
                      ? 'Auto: /xmltv.php?username=...&password=...'
                      : 'https://.../epg.xml'
                  }
                  className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>
            </div>

            {testResult && (
              <div
                className={`mt-3 rounded-xl px-3 py-2 text-xs font-semibold ${
                  testResult.ok
                    ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                    : 'border border-rose-400/30 bg-rose-500/15 text-rose-300'
                }`}
              >
                {testResult.text}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={testing}
                onClick={async () => {
                  setTesting(true);
                  const res = await testIptvConnection({
                    mode,
                    m3uUrl,
                    xtreamHost,
                    xtreamUser,
                    xtreamPass,
                    epgUrl,
                  });
                  setTesting(false);
                  setTestResult({ ok: res.ok, text: res.message });
                }}
                className="rounded-full border border-cyan-400/60 bg-cyan-400/10 px-4 py-2 text-xs font-bold text-cyan-300"
              >
                {testing ? 'Testing...' : 'Test Connection'}
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950"
                >
                  Save
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
