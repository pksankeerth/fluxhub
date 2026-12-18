import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Film, Play, Plus, Server, Tv } from 'lucide-react';
import {
  IptvConfig,
  MediaItem,
  ServerConnection,
  ServerType,
  StreamCandidate,
  StremioAddonConfig,
  XtreamEpisode,
} from '../types';
import {
  fetchXtreamSeriesInfo,
  fetchXtreamVodInfo,
  resolveStreamsForMedia,
} from '../services/streamResolver';
import { normalizePosterUrl } from '../services/catalogService';
import { fetchRichMediaDetails, RichMediaDetails } from '../services/discoverFilter';
import { PosterCard } from './PosterCard';

interface DetailsModalProps {
  item: MediaItem;
  inMyList: boolean;
  servers: Record<ServerType, ServerConnection>;
  iptvConfig?: IptvConfig;
  stremioAddons?: StremioAddonConfig[];
  catalog?: MediaItem[];
  onToggleMyList: (item: MediaItem) => void;
  onSelectSimilar?: (item: MediaItem) => void;
  onPlay: (candidate: StreamCandidate, queue: StreamCandidate[]) => void;
  onClose: () => void;
}

export const DetailsModal: React.FC<DetailsModalProps> = ({
  item,
  inMyList,
  servers,
  iptvConfig,
  stremioAddons = [],
  catalog = [],
  onToggleMyList,
  onSelectSimilar,
  onPlay,
  onClose,
}) => {
  const [candidates, setCandidates] = useState<StreamCandidate[]>([]);
  const [resolving, setResolving] = useState(true);
  const [season, setSeason] = useState(1);
  const [episode, setEpisode] = useState(1);
  const [xtreamEpisodes, setXtreamEpisodes] = useState<XtreamEpisode[]>([]);
  const [rich, setRich] = useState<RichMediaDetails | null>(null);

  const playBestRef = useRef<HTMLButtonElement | null>(null);
  const firstSourceRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let active = true;
    setRich(null);
    fetchRichMediaDetails(item).then((details) => {
      if (active) setRich(details);
    });
    return () => {
      active = false;
    };
  }, [item]);

  useEffect(() => {
    let active = true;
    if (item.xtreamSeriesId && iptvConfig) {
      fetchXtreamSeriesInfo(iptvConfig, item.xtreamSeriesId).then((eps) => {
        if (!active || eps.length === 0) return;
        setXtreamEpisodes(eps);
        setSeason(eps[0].season);
        setEpisode(eps[0].episodeNum);
      });
    } else {
      setXtreamEpisodes([]);
    }
    return () => {
      active = false;
    };
  }, [item.xtreamSeriesId, iptvConfig]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setResolving(true);
    const run = async () => {
      let queryItem = item;
      if (xtreamEpisodes.length > 0) {
        const matched =
          xtreamEpisodes.find((e) => e.season === season && e.episodeNum === episode) ||
          xtreamEpisodes[0];
        if (matched) {
          queryItem = {
            ...item,
            title: `${item.title} · S${matched.season}E${matched.episodeNum}`,
            streamUrl: matched.streamUrl,
          };
        }
      } else if (item.xtreamVodId && iptvConfig) {
        const direct = await fetchXtreamVodInfo(iptvConfig, item.xtreamVodId);
        if (direct) {
          queryItem = { ...item, streamUrl: direct };
        }
      }
      if (controller.signal.aborted) return;
      const res = await resolveStreamsForMedia(queryItem, servers, stremioAddons, season, episode, controller.signal);
      if (!active || controller.signal.aborted) return;
      setCandidates(res);
      setResolving(false);
    };
    run();
    return () => {
      active = false;
      controller.abort();
    };
  }, [item, servers, iptvConfig, stremioAddons, season, episode, xtreamEpisodes]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => {
      playBestRef.current?.focus();
    }, 60);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
    };
  }, [onClose]);

  const poster = normalizePosterUrl(item.posterUrl, item.backdropUrl, item.imdbId);
  const backdrop = rich?.backdropUrl || item.backdropUrl || poster;
  const displayGenres = rich?.genres?.length ? rich.genres : item.genres;
  const displayRuntime = rich?.runtimeMinutes || item.runtimeMinutes;

  const similarTitles = useMemo(() => {
    if (rich?.recommendations && rich.recommendations.length > 0) {
      return rich.recommendations;
    }
    const gSet = new Set(displayGenres.map((g) => g.toLowerCase()));
    return catalog
      .filter(
        (c) =>
          c.id !== item.id &&
          c.isSeries === item.isSeries &&
          c.genres.some((g) => gSet.has(g.toLowerCase()))
      )
      .slice(0, 10);
  }, [rich?.recommendations, catalog, item.id, item.isSeries, displayGenres]);

  const seasons = xtreamEpisodes.length > 0
    ? Array.from(new Set(xtreamEpisodes.map((e) => e.season)))
    : [1, 2, 3, 4, 5];
  const epsForSeason = xtreamEpisodes.length > 0
    ? xtreamEpisodes.filter((e) => e.season === season)
    : Array.from({ length: 12 }, (_, i) => ({
        id: String(i + 1),
        season,
        episodeNum: i + 1,
        title: `Episode ${i + 1}`,
        streamUrl: '',
      }));

  return (
    <div
      data-modal-root="true"
      className="fixed inset-0 z-40 flex flex-col bg-[#050912] md:flex-row"
    >
      {/* LEFT COLUMN: Scrollable Verified Sources / Addons / Releases */}
      <aside className="flex h-[42vh] w-full shrink-0 flex-col border-b border-white/10 bg-[#070c18]/95 p-5 md:h-full md:w-[42%] md:border-b-0 md:border-r">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              tabIndex={0}
              data-focusable="true"
              onClick={onClose}
              aria-label="Back"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white outline-none transition hover:bg-white/20 focus:ring-2 focus:ring-[#00E5FF]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h2 className="text-lg font-extrabold text-white">Sources</h2>
              <p className="text-[11px] font-semibold text-slate-400">
                {resolving ? 'Scanning enabled providers...' : `${candidates.length} verified stream${candidates.length === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>

          <span className="rounded-full border border-[#00E5FF]/40 bg-[#00E5FF]/15 px-3 py-1 text-[11px] font-extrabold text-[#00E5FF]">
            {item.isSeries ? `S${season} · E${episode}` : item.qualityBadge}
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1 no-scrollbar">
          {resolving && candidates.length === 0 ? (
            Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-16 animate-pulse rounded-2xl border border-white/10 bg-white/5"
              />
            ))
          ) : candidates.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 text-xs text-slate-300">
              <p className="text-sm font-extrabold text-white">No streams indexed yet</p>
              <p className="mt-1.5 leading-relaxed text-slate-400">
                Check your enabled Sources, Stremio Addons, Debrid keys, My Media Hub, or IPTV VOD playlists.
              </p>
            </div>
          ) : (
            candidates.map((c, idx) => (
              <button
                key={c.id}
                ref={idx === 0 ? firstSourceRef : undefined}
                type="button"
                tabIndex={0}
                data-focusable="true"
                onClick={() => onPlay(c, candidates)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3 text-left outline-none transition hover:border-[#00E5FF]/60 hover:bg-white/10 focus:border-[#00E5FF] focus:bg-[#00E5FF]/10 focus:ring-2 focus:ring-[#00E5FF]"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-white">{c.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                    <span className="rounded bg-[#00E5FF]/20 px-1.5 py-0.5 text-[#00E5FF]">
                      {c.qualityLabel}
                    </span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">
                      {c.editionLabel}
                    </span>
                    <span className="text-slate-300">{c.sourceName}</span>
                    <span className="text-slate-400">· {c.audioFormat} · {c.latencyMs}ms</span>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-[11px] font-extrabold text-white">
                  Play
                </span>
              </button>
            ))
          )}
        </div>
      </aside>

      {/* RIGHT COLUMN: Full-Bleed Backdrop, Metadata, Play best & FluxHub servers */}
      <section className="relative flex flex-1 flex-col overflow-y-auto no-scrollbar">
        {backdrop && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-80 overflow-hidden">
            <img src={backdrop} alt={item.title} decoding="async" className="h-full w-full object-cover opacity-45" />
            <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-[#050912]/80 to-[#050912]" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#050912]/85 via-transparent to-transparent" />
          </div>
        )}

        <div className="relative z-10 flex flex-col gap-5 p-6 md:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
            {poster && (
              <div className="aspect-[2/3] w-32 shrink-0 overflow-hidden rounded-2xl border border-white/20 bg-slate-900 shadow-2xl">
                <img src={poster} alt={item.title} decoding="async" className="h-full w-full object-cover" />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#00E5FF]/20 px-2.5 py-0.5 text-[10px] font-extrabold text-[#00E5FF]">
                  {item.sourceName}
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-slate-200">
                  {item.isSeries ? 'Series' : 'Movie'}
                </span>
                <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-300">
                  ★ {item.rating.toFixed(1)}
                </span>
              </div>

              <h1 className="text-3xl font-black tracking-tight text-white">{item.title}</h1>
              <p className="mt-1.5 text-xs font-medium text-slate-300">
                {item.year} · {displayRuntime}m · {displayGenres.join(' · ')}
              </p>
              <p className="mt-3 line-clamp-4 max-w-2xl text-sm leading-relaxed text-slate-200">
                {item.synopsis}
              </p>
            </div>
          </div>

          {/* Series Season / Episode Cyclers */}
          {item.isSeries && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                tabIndex={0}
                data-focusable="true"
                onClick={() => {
                  const idx = seasons.indexOf(season);
                  const nextS = seasons[(idx + 1) % seasons.length];
                  setSeason(nextS);
                  const firstEp = xtreamEpisodes.find((ep) => ep.season === nextS);
                  setEpisode(firstEp ? firstEp.episodeNum : 1);
                }}
                className="rounded-xl border border-white/15 bg-slate-900/90 px-3.5 py-2 text-xs font-bold text-white outline-none transition hover:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]"
              >
                Season {season} ▾
              </button>
              <button
                type="button"
                tabIndex={0}
                data-focusable="true"
                onClick={() => {
                  const idx = epsForSeason.findIndex((ep) => ep.episodeNum === episode);
                  const nextEp = epsForSeason[(idx + 1) % epsForSeason.length];
                  if (nextEp) setEpisode(nextEp.episodeNum);
                }}
                className="max-w-sm truncate rounded-xl border border-white/15 bg-slate-900/90 px-3.5 py-2 text-xs font-bold text-white outline-none transition hover:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]"
              >
                E{episode} · {epsForSeason.find((e) => e.episodeNum === episode)?.title || `Episode ${episode}`} ▾
              </button>
            </div>
          )}

          {/* Primary & Secondary Action Cluster */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              ref={playBestRef}
              type="button"
              tabIndex={0}
              data-details-play="true"
              data-focusable="true"
              onClick={() => {
                if (candidates.length > 0) {
                  onPlay(candidates[0], candidates);
                } else {
                  firstSourceRef.current?.focus();
                }
              }}
              className="flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-extrabold text-slate-950 outline-none shadow-lg transition hover:bg-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]"
            >
              <Play className="h-4 w-4 fill-slate-950" />
              <span>
                {resolving
                  ? 'Resolving best stream...'
                  : candidates.length > 0
                  ? `Play best (${candidates[0].qualityLabel})`
                  : 'No streams indexed yet'}
              </span>
            </button>

            <button
              type="button"
              tabIndex={0}
              data-focusable="true"
              onClick={() => firstSourceRef.current?.focus()}
              className="flex items-center justify-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-3 text-xs font-bold text-white outline-none transition hover:bg-white/20 focus:ring-2 focus:ring-[#00E5FF]"
            >
              <Server className="h-4 w-4 text-[#00E5FF]" />
              <span>FluxHub servers · {candidates.length}</span>
            </button>

            {rich?.trailerUrl && (
              <a
                href={rich.trailerUrl}
                target="_blank"
                rel="noreferrer"
                tabIndex={0}
                data-focusable="true"
                className="flex items-center justify-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-4 py-3 text-xs font-bold text-amber-200 outline-none hover:bg-amber-400/25 focus:ring-2 focus:ring-[#00E5FF]"
              >
                <Film className="h-4 w-4" />
                <span>Official Trailer</span>
              </a>
            )}

            <button
              type="button"
              tabIndex={0}
              data-focusable="true"
              onClick={() => onToggleMyList(item)}
              className={`flex items-center justify-center gap-1.5 rounded-full px-4 py-3 text-xs font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                inMyList
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/50'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              {inMyList ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>{inMyList ? 'In Watchlist' : 'Watchlist'}</span>
            </button>
          </div>

          {/* Watch Options */}
          {rich && rich.watchProviders.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
              <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Tv className="h-3.5 w-3.5 text-[#00E5FF]" />
                Watch Options:
              </span>
              {rich.watchProviders.map((wp) => (
                <span
                  key={wp}
                  className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200"
                >
                  {wp}
                </span>
              ))}
            </div>
          )}

          {/* Cast Row */}
          {rich && rich.cast.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Cast</p>
              <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                {rich.cast.map((c, idx) => (
                  <div
                    key={`${c.name}-${idx}`}
                    className="flex w-28 shrink-0 flex-col rounded-xl border border-white/10 bg-white/5 p-2"
                  >
                    <p className="truncate text-[11px] font-bold text-white">{c.name}</p>
                    {c.character && (
                      <p className="truncate text-[10px] text-slate-400">{c.character}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* More Like This Recommendations */}
          {similarTitles.length > 0 && (
            <div className="flex flex-col gap-2.5 border-t border-white/10 pt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                More Like This
              </p>
              <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
                {similarTitles.map((sim) => (
                  <PosterCard
                    key={`sim-${sim.id}`}
                    item={sim}
                    onSelect={(nextItem) => onSelectSimilar?.(nextItem)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
