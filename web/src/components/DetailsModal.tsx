import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Film, Play, Plus, Server, SlidersHorizontal, Tv, X } from 'lucide-react';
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
import { EpisodeMeta, fetchSeriesEpisodes, normalizePosterUrl, resolveExternalImdbId } from '../services/catalogService';
import { fetchRichMediaDetails, RichMediaDetails } from '../services/discoverFilter';
import { PosterCard } from './PosterCard';
import { loadUiPrefs, resolveSmartBestCandidate } from '../services/sourcesRegistry';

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

type QualityFilter = 'All' | '4K' | '1080p' | 'Cached Debrid';
type LanguageFilter = 'All' | 'English' | 'Hindi' | 'Telugu' | 'Tamil' | 'Multi';
type AudioFilter = 'All' | 'AAC' | 'AC3 / EAC3' | 'Atmos' | 'DTS';
type SizeFilter = 'All' | 'Under 2 GB' | '2 – 5 GB' | '5 – 15 GB' | '15 GB+';

interface StreamFilterState {
  quality: QualityFilter;
  language: LanguageFilter;
  audio: AudioFilter;
  size: SizeFilter;
  exactTitleOnly: boolean;
}

const DEFAULT_STREAM_FILTERS: StreamFilterState = {
  quality: 'All',
  language: 'All',
  audio: 'All',
  size: 'All',
  exactTitleOnly: false,
};

function parseSizeGb(label: string): number | null {
  const m = label.match(/(\d+(?:\.\d+)?)\s*(gb|mb|tb)/i);
  if (!m) return null;
  const val = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === 'tb') return val * 1024;
  if (unit === 'mb') return val / 1024;
  return val;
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
  const [seriesSeasons, setSeriesSeasons] = useState<number[]>([]);
  const [episodesBySeason, setEpisodesBySeason] = useState<Record<number, EpisodeMeta[]>>({});
  const [rich, setRich] = useState<RichMediaDetails | null>(null);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [streamFilters, setStreamFilters] = useState<StreamFilterState>(DEFAULT_STREAM_FILTERS);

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
    const controller = new AbortController();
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

    if (item.isSeries) {
      setSeriesSeasons([]);
      setEpisodesBySeason({});
      fetchSeriesEpisodes({
        imdbId: item.imdbId,
        tmdbId: item.tmdbId,
        title: item.title,
        signal: controller.signal,
      }).then((res) => {
        if (!active || controller.signal.aborted) return;
        if (res.seasons.length > 0) {
          setSeriesSeasons(res.seasons);
          setEpisodesBySeason(res.episodesBySeason);
          if (!res.seasons.includes(1)) {
            setSeason(res.seasons[0]);
            const firstEp = res.episodesBySeason[res.seasons[0]]?.[0];
            if (firstEp) setEpisode(firstEp.episode);
          }
        }
      });
    }

    return () => {
      active = false;
      controller.abort();
    };
  }, [item.isSeries, item.imdbId, item.tmdbId, item.title, item.xtreamSeriesId, iptvConfig]);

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
      if (!queryItem.imdbId?.startsWith('tt') && !queryItem.streamUrl) {
        const resolvedImdb = await resolveExternalImdbId(queryItem, controller.signal);
        if (resolvedImdb) {
          queryItem = { ...queryItem, imdbId: resolvedImdb };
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
        if (showFilterModal) {
          setShowFilterModal(false);
        } else {
          onClose();
        }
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
  }, [onClose, showFilterModal]);

  const poster = normalizePosterUrl(item.posterUrl, item.backdropUrl, item.imdbId);
  const backdrop = rich?.backdropUrl || item.backdropUrl || poster;
  const displayGenres = rich?.genres?.length ? rich.genres : item.genres;
  const displayRuntime = rich?.runtimeMinutes || item.runtimeMinutes;

  const activeFilterCount =
    (streamFilters.quality !== 'All' ? 1 : 0) +
    (streamFilters.language !== 'All' ? 1 : 0) +
    (streamFilters.audio !== 'All' ? 1 : 0) +
    (streamFilters.size !== 'All' ? 1 : 0) +
    (streamFilters.exactTitleOnly ? 1 : 0);

  const filteredCandidates = useMemo(() => {
    const normTitle = item.title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    return candidates.filter((c) => {
      const hay = `${c.title} ${c.sourceName} ${c.editionLabel} ${c.audioFormat}`.toLowerCase();

      if (streamFilters.quality === '4K' && c.qualityLabel !== '4K') return false;
      if (streamFilters.quality === '1080p' && c.qualityLabel !== '1080p') return false;
      if (
        streamFilters.quality === 'Cached Debrid' &&
        !/(cached|debrid|real-debrid|torbox|alldebrid|premiumize|\[\s*rd\s*\+\s*\]|\[\s*tb\s*\+\s*\])/i.test(
          hay
        )
      ) {
        return false;
      }

      if (streamFilters.language !== 'All') {
        const langMap: Record<Exclude<LanguageFilter, 'All'>, RegExp> = {
          English: /\b(eng|english)\b/i,
          Hindi: /\b(hin|hindi)\b/i,
          Telugu: /\b(tel|telugu)\b/i,
          Tamil: /\b(tam|tamil)\b/i,
          Multi: /\b(multi|dual[\s.-]?audio)\b/i,
        };
        if (!langMap[streamFilters.language].test(hay)) return false;
      }

      if (streamFilters.audio !== 'All') {
        const audioMap: Record<Exclude<AudioFilter, 'All'>, RegExp> = {
          AAC: /\b(aac)\b/i,
          'AC3 / EAC3': /\b(ac3|eac3|ddp|dd\+)\b/i,
          Atmos: /\b(atmos)\b/i,
          DTS: /\b(dts|dts-hd|truehd)\b/i,
        };
        if (!audioMap[streamFilters.audio].test(hay)) return false;
      }

      if (streamFilters.size !== 'All') {
        const gb = parseSizeGb(c.fileSizeLabel || c.title);
        if (gb === null) return false;
        if (streamFilters.size === 'Under 2 GB' && gb >= 2) return false;
        if (streamFilters.size === '2 – 5 GB' && (gb < 2 || gb > 5)) return false;
        if (streamFilters.size === '5 – 15 GB' && (gb <= 5 || gb > 15)) return false;
        if (streamFilters.size === '15 GB+' && gb <= 15) return false;
      }

      if (streamFilters.exactTitleOnly && normTitle) {
        const normCand = c.title
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!normCand.includes(normTitle)) return false;
      }

      return true;
    });
  }, [candidates, streamFilters, item.title]);

  const smartBest = useMemo(() => {
    const prefs = loadUiPrefs();
    const isWebContext = prefs.playerEngine === 'web' || typeof (window as unknown as { FluxHubAndroid?: unknown }).FluxHubAndroid === 'undefined';
    return resolveSmartBestCandidate(filteredCandidates, prefs.smartPlayBest, isWebContext);
  }, [filteredCandidates]);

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

  const seasons = useMemo(() => {
    if (xtreamEpisodes.length > 0) {
      return Array.from(new Set(xtreamEpisodes.map((e) => e.season))).sort((a, b) => a - b);
    }
    if (seriesSeasons.length > 0) return seriesSeasons;
    return [1, 2, 3, 4, 5];
  }, [xtreamEpisodes, seriesSeasons]);

  const epsForSeason = useMemo(() => {
    if (xtreamEpisodes.length > 0) {
      return xtreamEpisodes
        .filter((e) => e.season === season)
        .map((e) => ({
          id: e.id,
          season: e.season,
          episodeNum: e.episodeNum,
          title: e.title,
          overview: undefined as string | undefined,
          thumbnailUrl: undefined as string | undefined,
          airDate: undefined as string | undefined,
        }));
    }
    const fetched = episodesBySeason[season];
    if (fetched && fetched.length > 0) {
      return fetched.map((ep) => ({
        id: `s${ep.season}-e${ep.episode}`,
        season: ep.season,
        episodeNum: ep.episode,
        title: ep.title,
        overview: ep.overview,
        thumbnailUrl: ep.thumbnailUrl,
        airDate: ep.airDate,
      }));
    }
    return Array.from({ length: 12 }, (_, i) => ({
      id: String(i + 1),
      season,
      episodeNum: i + 1,
      title: `Episode ${i + 1}`,
      overview: undefined as string | undefined,
      thumbnailUrl: undefined as string | undefined,
      airDate: undefined as string | undefined,
    }));
  }, [xtreamEpisodes, episodesBySeason, season]);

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
                {resolving
                  ? 'Scanning enabled providers...'
                  : `${filteredCandidates.length} verified stream${filteredCandidates.length === 1 ? '' : 's'}${
                      activeFilterCount > 0 ? ` (of ${candidates.length})` : ''
                    }`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              tabIndex={0}
              data-focusable="true"
              onClick={() => setShowFilterModal(true)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-extrabold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                activeFilterCount > 0
                  ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF]'
                  : 'border-white/20 bg-white/10 text-white hover:border-[#00E5FF]'
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
            <span className="rounded-full border border-[#00E5FF]/40 bg-[#00E5FF]/15 px-3 py-1 text-[11px] font-extrabold text-[#00E5FF]">
              {item.isSeries ? `S${season} · E${episode}` : item.qualityBadge}
            </span>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1 no-scrollbar">
          {resolving && candidates.length === 0 ? (
            Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-16 animate-pulse rounded-2xl border border-white/10 bg-white/5"
              />
            ))
          ) : filteredCandidates.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 text-xs text-slate-300">
              <p className="text-sm font-extrabold text-white">
                {activeFilterCount > 0 ? 'No streams match your filters' : 'No streams indexed yet'}
              </p>
              <p className="mt-1.5 leading-relaxed text-slate-400">
                {activeFilterCount > 0
                  ? 'Try resetting one or more stream filters to see all verified sources.'
                  : 'Check your enabled Sources, Stremio Addons, Debrid keys, My Media Hub, or IPTV VOD playlists.'}
              </p>
            </div>
          ) : (
            filteredCandidates.map((c, idx) => (
              <button
                key={c.id}
                ref={idx === 0 ? firstSourceRef : undefined}
                type="button"
                tabIndex={0}
                data-focusable="true"
                onClick={() => onPlay(c, filteredCandidates)}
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
                if (smartBest.candidate) {
                  onPlay(smartBest.candidate, filteredCandidates);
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
                  : smartBest.candidate
                  ? `Play best (${smartBest.cappedLabel || smartBest.candidate.qualityLabel})`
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
              <span>OmiaHub servers · {filteredCandidates.length}</span>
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

          {/* Seasons Pills + Visual Episode Selector Carousel */}
          {item.isSeries && (
            <div className="flex flex-col gap-3 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                  Seasons &amp; Episodes
                </p>
                <span className="text-[11px] font-bold text-[#00E5FF]">
                  S{String(season).padStart(2, '0')} · E{String(episode).padStart(2, '0')}
                </span>
              </div>

              {/* Horizontal Seasons Pills */}
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {seasons.map((sNum) => {
                  const isActive = sNum === season;
                  return (
                    <button
                      key={`season-pill-${sNum}`}
                      type="button"
                      tabIndex={0}
                      data-focusable="true"
                      onClick={() => {
                        setSeason(sNum);
                        const firstInSeason =
                          xtreamEpisodes.find((ep) => ep.season === sNum)?.episodeNum ??
                          episodesBySeason[sNum]?.[0]?.episode ??
                          1;
                        setEpisode(firstInSeason);
                      }}
                      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-extrabold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                        isActive
                          ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF]'
                          : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/30 hover:text-white'
                      }`}
                    >
                      {isActive && <Check className="h-3.5 w-3.5" />}
                      <span>Season {sNum}</span>
                    </button>
                  );
                })}
              </div>

              {/* Horizontal Episodes Carousel */}
              <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
                {epsForSeason.map((ep) => {
                  const isSelected = ep.episodeNum === episode;
                  const thumb = ep.thumbnailUrl || backdrop || poster;
                  const codeLabel = `S${String(season).padStart(2, '0')} E${String(ep.episodeNum).padStart(2, '0')}`;
                  return (
                    <button
                      key={`ep-card-${season}-${ep.episodeNum}`}
                      type="button"
                      tabIndex={0}
                      data-focusable="true"
                      onClick={() => setEpisode(ep.episodeNum)}
                      className={`group flex w-60 shrink-0 flex-col overflow-hidden rounded-2xl border text-left outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                        isSelected
                          ? 'border-2 border-[#00E5FF] bg-[#00E5FF]/10 shadow-lg shadow-cyan-500/15'
                          : 'border-white/10 bg-white/[0.04] hover:border-white/30 hover:bg-white/10'
                      }`}
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                        {thumb && (
                          <img
                            src={thumb}
                            alt={ep.title}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        )}
                        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/90 via-black/40 to-transparent px-2.5 pb-1.5 pt-4">
                          <span className="rounded bg-[#00E5FF] px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                            {codeLabel}
                          </span>
                          {ep.airDate && (
                            <span className="text-[10px] font-semibold text-slate-200">
                              {ep.airDate}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-1 flex-col gap-1 p-3">
                        <p className="line-clamp-1 text-xs font-bold text-white">{ep.title}</p>
                        {ep.overview && (
                          <p className="line-clamp-2 text-[11px] leading-snug text-slate-400 group-hover:text-slate-200 group-focus:text-slate-200">
                            {ep.overview}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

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

      {showFilterModal && (
        <div
          onClick={() => setShowFilterModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-lg flex-col gap-4 rounded-3xl border border-white/15 bg-[#091122] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#00E5FF]" />
                <h3 className="text-base font-extrabold text-white">Filter Streams</h3>
              </div>
              <button
                type="button"
                data-focusable="true"
                onClick={() => setShowFilterModal(false)}
                aria-label="Close Filter Modal"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white focus:ring-2 focus:ring-[#00E5FF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3">
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Quality &amp; Cache
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(['All', '4K', '1080p', 'Cached Debrid'] as QualityFilter[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      data-focusable="true"
                      onClick={() => setStreamFilters((f) => ({ ...f, quality: opt }))}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                        streamFilters.quality === opt
                          ? 'bg-[#00E5FF] text-slate-950'
                          : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Language
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(['All', 'English', 'Hindi', 'Telugu', 'Tamil', 'Multi'] as LanguageFilter[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      data-focusable="true"
                      onClick={() => setStreamFilters((f) => ({ ...f, language: opt }))}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                        streamFilters.language === opt
                          ? 'bg-[#00E5FF] text-slate-950'
                          : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Audio
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(['All', 'AAC', 'AC3 / EAC3', 'Atmos', 'DTS'] as AudioFilter[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      data-focusable="true"
                      onClick={() => setStreamFilters((f) => ({ ...f, audio: opt }))}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                        streamFilters.audio === opt
                          ? 'bg-[#00E5FF] text-slate-950'
                          : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Size
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(['All', 'Under 2 GB', '2 – 5 GB', '5 – 15 GB', '15 GB+'] as SizeFilter[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      data-focusable="true"
                      onClick={() => setStreamFilters((f) => ({ ...f, size: opt }))}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                        streamFilters.size === opt
                          ? 'bg-[#00E5FF] text-slate-950'
                          : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                data-focusable="true"
                onClick={() =>
                  setStreamFilters((f) => ({ ...f, exactTitleOnly: !f.exactTitleOnly }))
                }
                className="flex items-center justify-between rounded-2xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white outline-none transition hover:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]"
              >
                <span>Exact title match only</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                    streamFilters.exactTitleOnly
                      ? 'bg-[#00E5FF] text-slate-950'
                      : 'bg-white/15 text-slate-300'
                  }`}
                >
                  {streamFilters.exactTitleOnly ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            <div className="mt-1 flex items-center justify-end gap-2.5 border-t border-white/10 pt-3">
              <button
                type="button"
                data-focusable="true"
                onClick={() => setStreamFilters(DEFAULT_STREAM_FILTERS)}
                className="rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-slate-200 outline-none hover:bg-white/20 focus:ring-2 focus:ring-[#00E5FF]"
              >
                Reset all
              </button>
              <button
                type="button"
                data-focusable="true"
                onClick={() => setShowFilterModal(false)}
                className="rounded-full bg-[#00E5FF] px-5 py-2 text-xs font-extrabold text-slate-950 outline-none hover:bg-cyan-300 focus:ring-2 focus:ring-[#00E5FF]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
