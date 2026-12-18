import React, { useEffect, useMemo, useState } from 'react';
import { Check, Film, Play, Plus, Server, Tv, X } from 'lucide-react';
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
  const [showServers, setShowServers] = useState(false);
  const [season, setSeason] = useState(1);
  const [episode, setEpisode] = useState(1);
  const [xtreamEpisodes, setXtreamEpisodes] = useState<XtreamEpisode[]>([]);
  const [rich, setRich] = useState<RichMediaDetails | null>(null);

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
      const res = await resolveStreamsForMedia(queryItem, servers, stremioAddons, season, episode);
      if (!active) return;
      setCandidates(res);
      setResolving(false);
    };
    run();
    return () => {
      active = false;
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
      const playBtn = document.querySelector<HTMLElement>('[data-details-play="true"]');
      playBtn?.focus();
    }, 60);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
    };
  }, [onClose]);

  const poster = normalizePosterUrl(item.posterUrl, item.backdropUrl, item.imdbId);
  const backdrop = rich?.backdropUrl || item.backdropUrl;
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

  return (
    <div
      data-modal-root="true"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div className="relative flex max-h-[90vh] w-full max-w-3xl flex-col gap-4 overflow-y-auto rounded-3xl border border-white/15 bg-[#091122]/95 p-6 shadow-2xl no-scrollbar">
        {backdrop && (
          <div className="relative -mx-6 -mt-6 mb-1 h-44 overflow-hidden rounded-t-3xl">
            <img src={backdrop} alt={item.title} className="h-full w-full object-cover opacity-55" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#091122] via-[#091122]/60 to-transparent" />
          </div>
        )}
        <button
          type="button"
          data-focusable="true"
          onClick={onClose}
          className="absolute right-5 top-5 z-10 rounded-full bg-black/60 p-2 text-slate-200 backdrop-blur-md hover:bg-white/20 hover:text-white"
          aria-label="Close Details"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col gap-5 sm:flex-row">
          <div className="aspect-[2/3] w-36 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-slate-900">
            {poster ? (
              <img src={poster} alt={item.title} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center p-3 text-center text-xs font-bold text-slate-300">
                {item.title}
              </div>
            )}
          </div>

          <div className="flex flex-1 flex-col justify-between gap-3">
            <div>
              <div className="mb-1.5 flex items-center gap-2">
                <span className="rounded-full bg-cyan-400/20 px-2.5 py-0.5 text-[10px] font-extrabold text-cyan-300">
                  {item.sourceName}
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
                  {item.isSeries ? 'Series' : 'Movie'}
                </span>
              </div>
              <h2 className="pr-8 text-2xl font-extrabold text-white">{item.title}</h2>
              <p className="mt-1 text-xs text-slate-400">
                {item.year} · {displayRuntime}m · {displayGenres.join(' · ')} · ★ {item.rating.toFixed(1)} ·{' '}
                <span className="text-cyan-300">{item.qualityBadge}</span>
              </p>
              <p className="mt-3 line-clamp-4 text-sm leading-relaxed text-slate-200">
                {item.synopsis}
              </p>

              {item.isSeries && (() => {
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
                <div className="mt-3 flex flex-wrap items-center gap-2">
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
                    className="rounded-lg border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white outline-none transition hover:border-cyan-400 focus:ring-2 focus:ring-cyan-400"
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
                    className="max-w-xs truncate rounded-lg border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white outline-none transition hover:border-cyan-400 focus:ring-2 focus:ring-cyan-400"
                  >
                    E{episode} · {epsForSeason.find((e) => e.episodeNum === episode)?.title || `Episode ${episode}`} ▾
                  </button>
                </div>
                );
              })()}
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                data-details-play="true"
                data-focusable="true"
                disabled={resolving || candidates.length === 0}
                onClick={() => {
                  if (candidates.length > 0) onPlay(candidates[0], candidates);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-white py-2.5 text-sm font-extrabold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                <span>
                  {resolving
                    ? 'Resolving best stream...'
                    : candidates.length > 0
                    ? `▶ Play best (${candidates[0].qualityLabel})`
                    : 'No streams indexed yet'}
                </span>
              </button>

              {!resolving && candidates.length === 0 && (
                <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5 text-xs text-slate-300">
                  <p className="font-bold text-white">No streams indexed yet</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Check your enabled Sources, Stremio Addons, Debrid keys, My Media Hub, or IPTV VOD playlists.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => setShowServers(!showServers)}
                  className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/10 py-2 text-xs font-bold text-white hover:bg-white/20"
                >
                  <Server className="h-3.5 w-3.5 text-cyan-400" />
                  <span>FluxHub Servers · {candidates.length}</span>
                </button>

                {rich?.trailerUrl && (
                  <a
                    href={rich.trailerUrl}
                    target="_blank"
                    rel="noreferrer"
                    data-focusable="true"
                    className="flex items-center justify-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-400/25"
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Official Trailer</span>
                  </a>
                )}

                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => onToggleMyList(item)}
                  className={`flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                    inMyList
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/50'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {inMyList ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  <span>{inMyList ? '✓ In Watchlist' : '+ Watchlist'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Watch Options (TMDB watch/providers) */}
        {rich && rich.watchProviders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Tv className="h-3.5 w-3.5 text-cyan-400" />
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

        {showServers && (
          <div className="mt-2 flex flex-col gap-2 border-t border-white/10 pt-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Resolved Sources ({candidates.length})
            </p>
            {candidates.length === 0 && !resolving ? (
              <p className="text-xs text-slate-400">No streams indexed yet for this title.</p>
            ) : (
              candidates.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onPlay(c, candidates)}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-left transition hover:border-cyan-400 hover:bg-white/10"
                >
                  <div className="min-w-0 flex-1 pr-3">
                    <p className="truncate text-xs font-bold text-white">{c.title}</p>
                    <p className="text-[11px] text-cyan-300">
                      {c.sourceName} · {c.qualityLabel} · {c.editionLabel} · {c.latencyMs}ms
                    </p>
                  </div>
                  <span className="rounded-full bg-cyan-400/20 px-3 py-1 text-[11px] font-bold text-cyan-300">
                    Play
                  </span>
                </button>
              ))
            )}
          </div>
        )}
        {/* More Like This Recommendations Row */}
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
    </div>
  );
};
