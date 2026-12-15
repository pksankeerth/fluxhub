import React, { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Plus, Radio, Search, X } from 'lucide-react';
import { FloxProfile, IptvConfig, IptvVodItem, MediaItem } from '../types';
import { fetchIptvFullCatalog, testIptvConnection } from '../services/streamResolver';
import { filterIptvForProfile } from '../services/profileService';
import { PosterCard } from './PosterCard';

interface IptvVodViewProps {
  iptvConfig: IptvConfig;
  activeProfile: FloxProfile;
  pinUnlocked: boolean;
  watchlistIds: string[];
  onToggleWatchlist: (item: MediaItem) => void;
  onSaveIptv: (cfg: IptvConfig) => void;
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
  onSelectMedia,
  onPlayLiveChannel,
}) => {
  const [tab, setTab] = useState<'Live TV' | 'Movies' | 'Series'>('Movies');
  const [rawItems, setRawItems] = useState<IptvVodItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  // Top-right + Add Playlist modal (6 controls)
  const [showModal, setShowModal] = useState(false);
  const [mode, setMode] = useState<'m3u' | 'xtream'>(iptvConfig.mode);
  const [m3uUrl, setM3uUrl] = useState(iptvConfig.m3uUrl);
  const [xtreamHost, setXtreamHost] = useState(iptvConfig.xtreamHost);
  const [xtreamUser, setXtreamUser] = useState(iptvConfig.xtreamUser);
  const [xtreamPass, setXtreamPass] = useState(iptvConfig.xtreamPass);
  const [showPass, setShowPass] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    if (!iptvConfig.m3uUrl && !iptvConfig.xtreamHost) {
      setRawItems([]);
      return;
    }
    setLoading(true);
    fetchIptvFullCatalog(iptvConfig).then((items) => {
      if (!active) return;
      setRawItems(items);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [iptvConfig]);

  const safeItems = useMemo(
    () => filterIptvForProfile(rawItems, activeProfile, pinUnlocked),
    [rawItems, activeProfile, pinUnlocked]
  );

  const tabItems = useMemo(() => {
    return safeItems.filter((item) => {
      if (tab === 'Live TV') return Boolean(item.isLive);
      if (tab === 'Series') return item.isSeries;
      return !item.isSeries && !item.isLive;
    });
  }, [safeItems, tab]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(tabItems.map((i) => i.category))).slice(0, 14);
    return ['All', ...cats];
  }, [tabItems]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tabItems.filter((i) => {
      if (selectedCategory !== 'All' && i.category !== selectedCategory) return false;
      if (q && !i.title.toLowerCase().includes(q) && !i.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tabItems, selectedCategory, searchQuery]);

  const hasConfiguredPlaylist = Boolean(iptvConfig.m3uUrl.trim() || iptvConfig.xtreamHost.trim());

  return (
    <div className="flex h-full flex-col gap-4 overflow-hidden px-5 pt-4">
      {/* Header with Top-Right + Add Playlist */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Radio className="h-6 w-6 text-cyan-400" />
          <h1 className="text-2xl font-extrabold text-white">IPTV VOD</h1>
          <div className="ml-2 flex gap-1.5">
            {(['Live TV', 'Movies', 'Series'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTab(t);
                  setSelectedCategory('All');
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

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter channels & VOD..."
              className="w-40 bg-transparent text-xs text-white outline-none placeholder:text-slate-500"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setMode(iptvConfig.mode);
              setM3uUrl(iptvConfig.m3uUrl);
              setXtreamHost(iptvConfig.xtreamHost);
              setXtreamUser(iptvConfig.xtreamUser);
              setXtreamPass(iptvConfig.xtreamPass);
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

      {/* Category Pills */}
      {categories.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                selectedCategory === cat
                  ? 'bg-white text-slate-950'
                  : 'bg-white/10 text-slate-300 hover:bg-white/20'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Grid / Empty State */}
      <div className="flex-1 overflow-y-auto pb-12 no-scrollbar">
        {!hasConfiguredPlaylist ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-3xl border border-white/10 bg-white/5 p-8 text-center">
            <h2 className="text-xl font-extrabold text-white">No IPTV Playlist Configured</h2>
            <p className="max-w-md text-xs text-slate-400">
              Click <strong className="text-cyan-300">+ Add Playlist</strong> in the top-right corner to connect your M3U URL or Xtream Codes account.
            </p>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950"
            >
              + Add Playlist
            </button>
          </div>
        ) : loading ? (
          <p className="text-xs text-slate-300">Loading IPTV catalog...</p>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-slate-400">No {tab} entries found for the current filter.</p>
        ) : tab === 'Live TV' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {filtered.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onPlayLiveChannel(ch)}
                className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/5 p-3 text-left transition hover:border-cyan-400 hover:bg-white/10"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-900">
                  {ch.posterUrl ? (
                    <img src={ch.posterUrl} alt={ch.title} className="h-full w-full object-contain" />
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
            {filtered.map((vod) => {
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
      </div>

      {/* Top-Right + Add Playlist Setup Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveIptv({ mode, m3uUrl, xtreamHost, xtreamUser, xtreamPass });
              setShowModal(false);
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

            {mode === 'm3u' ? (
              <label className="text-xs font-semibold text-slate-300">
                M3U Server / Playlist URL
                <input
                  value={m3uUrl}
                  onChange={(e) => setM3uUrl(e.target.value)}
                  placeholder="https://.../playlist.m3u"
                  className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>
            ) : (
              <div className="flex flex-col gap-2.5">
                <label className="text-xs font-semibold text-slate-300">
                  Server URL
                  <input
                    value={xtreamHost}
                    onChange={(e) => setXtreamHost(e.target.value)}
                    placeholder="http://server:port"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-300">
                  Username
                  <input
                    value={xtreamUser}
                    onChange={(e) => setXtreamUser(e.target.value)}
                    placeholder="Username"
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
                      placeholder="Password"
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
              </div>
            )}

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
