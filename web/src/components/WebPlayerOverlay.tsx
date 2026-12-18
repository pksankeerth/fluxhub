import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { ArrowLeft, Captions, ExternalLink, Maximize2, Music, Pause, Play, RotateCcw, RotateCw, Server } from 'lucide-react';
import { StreamCandidate, StremioAddonConfig } from '../types';
import {
  ExternalSubtitleTrack,
  fetchExternalSubtitles,
  loadSubtitleAsVttBlobUrl,
} from '../services/subtitleService';

export interface PlayerMediaContext {
  imdbId?: string;
  tmdbId?: number;
  isSeries?: boolean;
  season?: number;
  episode?: number;
  stremioAddons?: StremioAddonConfig[];
}

interface WebPlayerOverlayProps {
  title: string;
  initialCandidate: StreamCandidate;
  queue: StreamCandidate[];
  mediaContext?: PlayerMediaContext;
  onClose: () => void;
}

function formatWebPlaybackError(candidate: StreamCandidate, fallbackReason: string): string {
  const lowerUrl = candidate.url.toLowerCase();
  const lowerSource = candidate.sourceName.toLowerCase();
  const isHttpOrIptv =
    lowerUrl.startsWith('http://') ||
    lowerUrl.includes('http%3a%2f%2f') ||
    /\.ts(\?|$)|\.mkv(\?|$)/i.test(lowerUrl) ||
    lowerSource.includes('iptv') ||
    lowerSource.includes('live');
  if (isHttpOrIptv) {
    return "This stream format or HTTP source isn't supported in WebView/browser. Play it in the FluxHub Fire TV / Android app (native Media3 player).";
  }
  return fallbackReason;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const WebPlayerOverlay: React.FC<WebPlayerOverlayProps> = ({
  title,
  initialCandidate,
  queue,
  mediaContext,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [queueIndex, setQueueIndex] = useState(() =>
    Math.max(0, queue.findIndex((c) => c.id === initialCandidate.id))
  );
  const activeCandidate = queue[queueIndex] || initialCandidate;

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hudVisible, setHudVisible] = useState(true);
  const [centerFeedback, setCenterFeedback] = useState<string | null>(null);
  const [showStreamsMenu, setShowStreamsMenu] = useState(false);
  const [audioTracks, setAudioTracks] = useState<Array<{ id: number; name: string }>>([]);
  const [subtitleTracks, setSubtitleTracks] = useState<Array<{ id: number; name: string }>>([]);
  const [activeAudio, setActiveAudio] = useState<number>(-1);
  const [activeSub, setActiveSub] = useState<number>(-1);
  const [showTrackMenu, setShowTrackMenu] = useState<'audio' | 'sub' | null>(null);
  const [isBuffering, setIsBuffering] = useState(true);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [aspectMode, setAspectMode] = useState<'fit' | 'fill'>('fit');
  const [externalSubs, setExternalSubs] = useState<ExternalSubtitleTrack[]>([]);
  const [loadingExtSubs, setLoadingExtSubs] = useState(false);
  const [activeExtSubId, setActiveExtSubId] = useState<string | null>(null);
  const [loadingSubId, setLoadingSubId] = useState<string | null>(null);

  const hideTimerRef = useRef<number | null>(null);
  const stallTimerRef = useRef<number | null>(null);
  const extBlobUrlsRef = useRef<string[]>([]);

  const revealHud = () => {
    setHudVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (!showStreamsMenu && !showTrackMenu) {
        setHudVisible(false);
      }
    }, 3000);
  };

  useEffect(() => {
    revealHud();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [showStreamsMenu, showTrackMenu]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    hlsRef.current?.destroy();
    hlsRef.current = null;
    if (stallTimerRef.current) window.clearTimeout(stallTimerRef.current);

    setIsBuffering(true);
    setPlaybackError(null);
    video.muted = false;
    video.volume = 1;

    let started = false;
    const markStarted = () => {
      started = true;
      setIsBuffering(false);
      setPlaybackError(null);
      if (stallTimerRef.current) {
        window.clearTimeout(stallTimerRef.current);
        stallTimerRef.current = null;
      }
    };

    stallTimerRef.current = window.setTimeout(() => {
      if (!started) {
        setIsBuffering(false);
        setPlaybackError(
          formatWebPlaybackError(
            activeCandidate,
            'Playback stalled or timed out after 10 seconds.'
          )
        );
        setHudVisible(true);
      }
    }, 10_000);

    const onPlaying = () => markStarted();
    const onCanPlay = () => markStarted();
    video.addEventListener('playing', onPlaying);
    video.addEventListener('canplay', onCanPlay);

    const src = activeCandidate.url;
    if (Hls.isSupported() && (activeCandidate.isHls || src.toLowerCase().includes('.m3u8'))) {
      const hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.muted = false;
        video.play().catch(() => undefined);
        setAudioTracks(hls.audioTracks.map((t, i) => ({ id: i, name: t.name || t.lang || `Audio ${i + 1}` })));
        setSubtitleTracks(hls.subtitleTracks.map((t, i) => ({ id: i, name: t.name || t.lang || `Sub ${i + 1}` })));
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal) {
          if (queueIndex + 1 < queue.length) {
            setQueueIndex((prev) => prev + 1);
          } else {
            setIsBuffering(false);
            setPlaybackError(
              formatWebPlaybackError(
                activeCandidate,
                `HLS playback error (${data.details || 'stream failed'}).`
              )
            );
            setHudVisible(true);
          }
        }
      });
    } else {
      video.src = src;
      video.play().catch(() => undefined);
    }

    return () => {
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('canplay', onCanPlay);
      if (stallTimerRef.current) {
        window.clearTimeout(stallTimerRef.current);
        stallTimerRef.current = null;
      }
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [activeCandidate.url, activeCandidate.isHls, queueIndex, queue.length]);

  useEffect(() => {
    const hasEmbeddedSubs = subtitleTracks.length > 0;
    if (hasEmbeddedSubs || (!mediaContext?.imdbId && !mediaContext?.tmdbId)) {
      return;
    }
    const controller = new AbortController();
    setLoadingExtSubs(true);
    fetchExternalSubtitles({
      imdbId: mediaContext?.imdbId,
      tmdbId: mediaContext?.tmdbId,
      isSeries: mediaContext?.isSeries,
      season: mediaContext?.season,
      episode: mediaContext?.episode,
      addons: mediaContext?.stremioAddons,
      signal: controller.signal,
    })
      .then((tracks) => {
        if (!controller.signal.aborted) {
          setExternalSubs(tracks);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingExtSubs(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [
    subtitleTracks.length,
    mediaContext?.imdbId,
    mediaContext?.tmdbId,
    mediaContext?.isSeries,
    mediaContext?.season,
    mediaContext?.episode,
    mediaContext?.stremioAddons,
  ]);

  useEffect(() => {
    return () => {
      for (const u of extBlobUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
      extBlobUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !video.textTracks) return;
    const selectedTrack = externalSubs.find((t) => t.id === activeExtSubId);
    for (let i = 0; i < video.textTracks.length; i++) {
      const tt = video.textTracks[i];
      if (selectedTrack && tt.label === selectedTrack.label) {
        tt.mode = 'showing';
      } else {
        tt.mode = 'disabled';
      }
    }
  }, [activeExtSubId, externalSubs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const video = videoRef.current;
      if (!video) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (showStreamsMenu || showTrackMenu) {
          setShowStreamsMenu(false);
          setShowTrackMenu(null);
        } else if (hudVisible) {
          setHudVisible(false);
        } else {
          onClose();
        }
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - 10);
        setCenterFeedback('-10s');
        revealHud();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        video.currentTime = Math.min(video.duration || video.currentTime + 10, video.currentTime + 10);
        setCenterFeedback('+10s');
        revealHud();
      } else if (e.key === ' ' || e.key === 'Enter') {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        if (video.paused) {
          video.play().catch(() => undefined);
          setCenterFeedback('Playing');
        } else {
          video.pause();
          setCenterFeedback('Paused');
        }
        revealHud();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        revealHud();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hudVisible, showStreamsMenu, showTrackMenu, onClose]);

  useEffect(() => {
    if (!centerFeedback) return;
    const t = window.setTimeout(() => setCenterFeedback(null), 1000);
    return () => window.clearTimeout(t);
  }, [centerFeedback]);

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleSeekBy = (deltaSeconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const maxTime = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : video.currentTime + Math.max(0, deltaSeconds);
    video.currentTime = Math.max(0, Math.min(maxTime, video.currentTime + deltaSeconds));
    setCenterFeedback(deltaSeconds < 0 ? `${deltaSeconds}s` : `+${deltaSeconds}s`);
    revealHud();
  };

  const handleTogglePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => undefined);
      setCenterFeedback('Playing');
    } else {
      video.pause();
      setCenterFeedback('Paused');
    }
    revealHud();
  };

  const getDirectStreamUrl = (url: string): string => {
    if (url.startsWith('/api/proxy?url=')) {
      try {
        return decodeURIComponent(url.slice('/api/proxy?url='.length));
      } catch {
        return url;
      }
    }
    return url;
  };

  const handleOpenInVlc = () => {
    const directUrl = getDirectStreamUrl(activeCandidate.url);
    navigator.clipboard?.writeText(directUrl).catch(() => undefined);
    try {
      window.open(`vlc://${directUrl}`, '_blank');
    } catch {
      // Clipboard copy fallback already handled
    }
    setCenterFeedback('Opened in VLC · URL copied');
    revealHud();
  };

  const handleSelectExternalSub = async (track: ExternalSubtitleTrack) => {
    if (hlsRef.current) hlsRef.current.subtitleTrack = -1;
    setActiveSub(-1);
    if (track.blobUrl) {
      setActiveExtSubId(track.id);
      setShowTrackMenu(null);
      return;
    }
    setLoadingSubId(track.id);
    try {
      const blobUrl = await loadSubtitleAsVttBlobUrl(track.url);
      extBlobUrlsRef.current.push(blobUrl);
      setExternalSubs((prev) =>
        prev.map((t) => (t.id === track.id ? { ...t, blobUrl } : t))
      );
      setActiveExtSubId(track.id);
      setShowTrackMenu(null);
    } catch {
      setCenterFeedback('Failed to load subtitle');
    } finally {
      setLoadingSubId(null);
    }
  };

  return (
    <div
      data-player-overlay="true"
      data-hud-visible={hudVisible ? 'true' : 'false'}
      data-modal-root="true"
      onMouseMove={revealHud}
      onClick={revealHud}
      style={{ backgroundColor: '#000000' }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]"
    >
      <video
        ref={videoRef}
        autoPlay
        muted={false}
        playsInline
        controls={false}
        onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)}
        onLoadedMetadata={() => setDuration(videoRef.current?.duration || 0)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={() => {
          if (queueIndex + 1 < queue.length) {
            setQueueIndex((i) => i + 1);
          } else {
            setIsBuffering(false);
            setPlaybackError(
              formatWebPlaybackError(
                activeCandidate,
                'Unable to play this stream in WebView.'
              )
            );
            setHudVisible(true);
          }
        }}
        style={{ backgroundColor: '#000000' }}
        className={`h-full w-full bg-[#000000] ${
          aspectMode === 'fill' ? 'object-cover' : 'object-contain'
        }`}
      >
        {externalSubs
          .filter((t) => Boolean(t.blobUrl))
          .map((t) => (
            <track
              key={t.id}
              kind="subtitles"
              label={t.label}
              srcLang={t.lang}
              src={t.blobUrl}
              default={activeExtSubId === t.id}
            />
          ))}
      </video>

      {isBuffering && !playbackError && (
        <div className="pointer-events-none absolute flex items-center gap-2.5 rounded-full bg-black/80 px-5 py-2.5 text-xs font-bold text-cyan-300 backdrop-blur-md">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
          <span>Loading {activeCandidate.sourceName}...</span>
        </div>
      )}

      {playbackError && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute z-20 flex max-w-md flex-col items-center gap-3 rounded-3xl border border-white/15 bg-[#0b1324]/95 p-6 text-center shadow-2xl backdrop-blur-md"
        >
          <p className="text-base font-extrabold text-white">Playback Unavailable</p>
          <p className="text-xs text-slate-300">{playbackError}</p>
          <div className="mt-1 flex flex-wrap justify-center gap-2.5">
            {queue.length > 1 && (
              <button
                type="button"
                data-focusable="true"
                onClick={() => {
                  setPlaybackError(null);
                  setIsBuffering(true);
                  setQueueIndex((i) => (i + 1) % queue.length);
                }}
                className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950 hover:bg-cyan-300 focus:ring-2 focus:ring-cyan-400"
              >
                Try next server
              </button>
            )}
            <button
              type="button"
              data-focusable="true"
              onClick={handleOpenInVlc}
              className="rounded-full border border-cyan-400/50 bg-cyan-400/15 px-5 py-2 text-xs font-extrabold text-cyan-300 hover:bg-cyan-400/25 focus:ring-2 focus:ring-cyan-400"
            >
              Open in VLC
            </button>
            <button
              type="button"
              data-focusable="true"
              onClick={onClose}
              className="rounded-full bg-white/15 px-5 py-2 text-xs font-bold text-white hover:bg-white/25 focus:ring-2 focus:ring-cyan-400"
            >
              Back
            </button>
          </div>
        </div>
      )}

      {centerFeedback && !hudVisible && (
        <div className="pointer-events-none absolute flex items-center gap-2 rounded-full bg-black/70 px-5 py-2.5 text-sm font-bold text-white backdrop-blur-md">
          {centerFeedback === 'Paused' ? (
            <Pause className="h-4 w-4 text-cyan-400" />
          ) : (
            <Play className="h-4 w-4 text-cyan-400" />
          )}
          <span>{centerFeedback}</span>
        </div>
      )}

      {/* Center Transport Controls (-10s, Play/Pause, +10s) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute flex items-center gap-6 transition-opacity duration-300 ${
          hudVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSeekBy(-10)}
          aria-label="Rewind 10 seconds"
          className="flex h-14 w-14 flex-col items-center justify-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-md transition hover:scale-105 hover:border-cyan-400/70 hover:bg-black/75 focus:outline-none focus:ring-2 focus:ring-cyan-400"
        >
          <RotateCcw className="h-5 w-5" />
          <span className="mt-0.5 text-[10px] font-bold leading-none">-10s</span>
        </button>

        <button
          type="button"
          onClick={handleTogglePlayPause}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className="flex h-16 w-16 items-center justify-center rounded-full border border-cyan-300/40 bg-white/90 text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:scale-105 hover:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
        >
          {isPlaying ? <Pause className="h-7 w-7 fill-current" /> : <Play className="ml-0.5 h-7 w-7 fill-current" />}
        </button>

        <button
          type="button"
          onClick={() => handleSeekBy(10)}
          aria-label="Forward 10 seconds"
          className="flex h-14 w-14 flex-col items-center justify-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-md transition hover:scale-105 hover:border-cyan-400/70 hover:bg-black/75 focus:outline-none focus:ring-2 focus:ring-cyan-400"
        >
          <RotateCw className="h-5 w-5" />
          <span className="mt-0.5 text-[10px] font-bold leading-none">+10s</span>
        </button>
      </div>

      {/* Top Gradient HUD */}
      <div
        className={`absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/85 via-black/40 to-transparent px-6 py-5 transition-opacity duration-300 ${
          hudVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
            aria-label="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="text-base font-bold text-white">{title}</h2>
          <span className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-bold text-cyan-300">
            {activeCandidate.qualityLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowStreamsMenu(!showStreamsMenu)}
          className="flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
        >
          <Server className="h-3.5 w-3.5 text-cyan-300" />
          <span>{activeCandidate.sourceName}</span>
        </button>
      </div>

      {/* Bottom Gradient HUD */}
      <div
        className={`absolute inset-x-0 bottom-0 flex flex-col gap-3 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-6 py-5 transition-opacity duration-300 ${
          hudVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            if (videoRef.current && duration > 0) {
              videoRef.current.currentTime = ratio * duration;
            }
          }}
          className="h-1.5 w-full cursor-pointer overflow-hidden rounded-full bg-white/25"
        >
          <div
            style={{ width: `${progress}%` }}
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-white"
          />
        </div>

        <div className="flex items-center justify-between text-xs text-slate-200">
          <span className="font-medium">
            {formatTime(currentTime)} / {formatTime(duration)} · {isPlaying ? 'Playing' : 'Paused'}
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-focusable="true"
              onClick={() => setAspectMode((m) => (m === 'fit' ? 'fill' : 'fit'))}
              className="flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 font-semibold text-white hover:bg-white/25 focus:ring-2 focus:ring-cyan-400"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Aspect: {aspectMode === 'fit' ? 'Fit' : 'Fill'}</span>
            </button>
            <button
              type="button"
              data-focusable="true"
              onClick={handleOpenInVlc}
              className="flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 font-semibold text-white hover:bg-white/25 focus:ring-2 focus:ring-cyan-400"
            >
              <ExternalLink className="h-3.5 w-3.5 text-cyan-300" />
              <span>Open in VLC</span>
            </button>
            <button
              type="button"
              data-focusable="true"
              onClick={() => setShowTrackMenu(showTrackMenu === 'audio' ? null : 'audio')}
              className="flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 font-semibold text-white hover:bg-white/25 focus:ring-2 focus:ring-cyan-400"
            >
              <Music className="h-3.5 w-3.5" />
              <span>Audio</span>
            </button>
            <button
              type="button"
              data-focusable="true"
              onClick={() => setShowTrackMenu(showTrackMenu === 'sub' ? null : 'sub')}
              className="flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 font-semibold text-white hover:bg-white/25 focus:ring-2 focus:ring-cyan-400"
            >
              <Captions className="h-3.5 w-3.5" />
              <span>
                Subtitles
                {activeExtSubId || activeSub >= 0 ? ' · On' : ''}
              </span>
            </button>
          </div>
        </div>
      </div>

      {showStreamsMenu && (
        <div className="absolute right-6 top-16 w-72 rounded-2xl border border-white/15 bg-[#091122]/95 p-3 shadow-2xl backdrop-blur-xl">
          <p className="mb-2 text-xs font-bold text-slate-400">Switch Stream</p>
          <div className="flex max-h-60 flex-col gap-1 overflow-y-auto no-scrollbar">
            {queue.map((cand, i) => (
              <button
                key={cand.id}
                type="button"
                onClick={() => {
                  setQueueIndex(i);
                  setShowStreamsMenu(false);
                }}
                className={`rounded-lg px-3 py-2 text-left text-xs ${
                  i === queueIndex ? 'bg-cyan-400/20 text-cyan-300' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                {cand.sourceName} · {cand.qualityLabel}
              </button>
            ))}
          </div>
        </div>
      )}

      {showTrackMenu && (
        <div className="absolute bottom-20 right-6 w-60 rounded-2xl border border-white/15 bg-[#091122]/95 p-3 shadow-2xl backdrop-blur-xl">
          <p className="mb-2 text-xs font-bold text-slate-400">
            {showTrackMenu === 'audio' ? 'Audio Tracks' : 'Subtitles'}
          </p>
          {showTrackMenu === 'audio' ? (
            audioTracks.length === 0 ? (
              <p className="text-xs text-slate-400">Default stream audio</p>
            ) : (
              audioTracks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    if (hlsRef.current) hlsRef.current.audioTrack = t.id;
                    setActiveAudio(t.id);
                    setShowTrackMenu(null);
                  }}
                  className={`block w-full rounded-lg px-3 py-1.5 text-left text-xs ${
                    activeAudio === t.id ? 'bg-cyan-400/20 text-cyan-300' : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {t.name}
                </button>
              ))
            )
          ) : (
            <div className="flex max-h-60 flex-col gap-1 overflow-y-auto no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  if (hlsRef.current) hlsRef.current.subtitleTrack = -1;
                  setActiveSub(-1);
                  setActiveExtSubId(null);
                  setShowTrackMenu(null);
                }}
                className={`block w-full rounded-lg px-3 py-1.5 text-left text-xs ${
                  activeSub === -1 && !activeExtSubId
                    ? 'bg-cyan-400/20 text-cyan-300'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                Off
              </button>
              {subtitleTracks.map((t) => (
                <button
                  key={`emb-${t.id}`}
                  type="button"
                  onClick={() => {
                    if (hlsRef.current) hlsRef.current.subtitleTrack = t.id;
                    setActiveExtSubId(null);
                    setActiveSub(t.id);
                    setShowTrackMenu(null);
                  }}
                  className={`block w-full rounded-lg px-3 py-1.5 text-left text-xs ${
                    activeSub === t.id ? 'bg-cyan-400/20 text-cyan-300' : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {t.name}
                </button>
              ))}
              {loadingExtSubs && (
                <p className="px-3 py-1.5 text-[11px] text-cyan-300">
                  Fetching external subtitles...
                </p>
              )}
              {!loadingExtSubs && subtitleTracks.length === 0 && externalSubs.length === 0 && (
                <p className="px-3 py-1.5 text-[11px] text-slate-400">
                  No external subtitles found
                </p>
              )}
              {externalSubs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelectExternalSub(t)}
                  className={`block w-full rounded-lg px-3 py-1.5 text-left text-xs ${
                    activeExtSubId === t.id
                      ? 'bg-cyan-400/20 text-cyan-300'
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {loadingSubId === t.id ? `Loading ${t.label}...` : t.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
