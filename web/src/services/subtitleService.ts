import { StremioAddonConfig } from '../types';
import { smartFetch } from './streamResolver';

export interface ExternalSubtitleTrack {
  id: string;
  lang: string;
  label: string;
  url: string;
  source: string;
  blobUrl?: string;
}

const LANGUAGE_NAMES: Record<string, string> = {
  eng: 'English',
  en: 'English',
  hin: 'Hindi',
  hi: 'Hindi',
  tel: 'Telugu',
  te: 'Telugu',
  tam: 'Tamil',
  ta: 'Tamil',
  mal: 'Malayalam',
  ml: 'Malayalam',
  kan: 'Kannada',
  kn: 'Kannada',
  spa: 'Spanish',
  es: 'Spanish',
  fra: 'French',
  fr: 'French',
  deu: 'German',
  de: 'German',
  jpn: 'Japanese',
  ja: 'Japanese',
  kor: 'Korean',
  ko: 'Korean',
  por: 'Portuguese',
  pt: 'Portuguese',
  ita: 'Italian',
  it: 'Italian',
  ara: 'Arabic',
  ar: 'Arabic',
  zho: 'Chinese',
  zh: 'Chinese',
};

function formatLangLabel(rawLang: string): string {
  const key = rawLang.trim().toLowerCase();
  return LANGUAGE_NAMES[key] || (rawLang ? rawLang.toUpperCase() : 'Unknown');
}

export function srtToVtt(rawText: string): string {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (cleaned.startsWith('WEBVTT')) {
    return cleaned;
  }
  const converted = cleaned.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    '$1.$2 --> $3.$4'
  );
  return `WEBVTT\n\n${converted}\n`;
}

export async function fetchExternalSubtitles(params: {
  imdbId?: string;
  tmdbId?: number;
  isSeries?: boolean;
  season?: number;
  episode?: number;
  addons?: StremioAddonConfig[];
  signal?: AbortSignal;
}): Promise<ExternalSubtitleTrack[]> {
  const { imdbId, tmdbId, isSeries = false, season = 1, episode = 1, addons = [], signal } = params;
  if (signal?.aborted) return [];

  const type = isSeries ? 'series' : 'movie';
  const exactId = imdbId
    ? isSeries
      ? `${imdbId}:${season}:${episode}`
      : imdbId
    : tmdbId
      ? isSeries
        ? `tmdb:${tmdbId}:${season}:${episode}`
        : `tmdb:${tmdbId}`
      : null;

  if (!exactId) return [];

  const endpoints: Array<{ name: string; url: string }> = addons
    .filter((a) => a.enabled && a.manifestUrl)
    .map((a) => {
      const base = a.manifestUrl.trim().replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
      return {
        name: a.name,
        url: `${base}/subtitles/${type}/${encodeURIComponent(exactId)}.json`,
      };
    });

  // Always include OpenSubtitles Stremio v3 public subtitle endpoint
  endpoints.push({
    name: 'OpenSubtitles',
    url: `https://opensubtitles-v3.strem.io/subtitles/${type}/${encodeURIComponent(exactId)}.json`,
  });

  const results = await Promise.allSettled(
    endpoints.map(async (ep) => {
      if (signal?.aborted) return [] as ExternalSubtitleTrack[];
      const res = await smartFetch(ep.url, { signal });
      if (!res.ok) return [] as ExternalSubtitleTrack[];
      const json = (await res.json()) as { subtitles?: Array<Record<string, unknown>> };
      const list = Array.isArray(json?.subtitles) ? json.subtitles : [];
      return list
        .map((sub, idx) => {
          const url = String(sub.url || '').trim();
          const lang = String(sub.lang || 'eng').trim();
          if (!url.startsWith('http://') && !url.startsWith('https://')) return null;
          return {
            id: `${ep.name}-${lang}-${idx}`,
            lang,
            label: `${formatLangLabel(lang)} (${ep.name})`,
            url,
            source: ep.name,
          } as ExternalSubtitleTrack;
        })
        .filter((x): x is ExternalSubtitleTrack => Boolean(x));
    })
  );

  const seenUrls = new Set<string>();
  const merged: ExternalSubtitleTrack[] = [];
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const track of r.value) {
      if (seenUrls.has(track.url)) continue;
      seenUrls.add(track.url);
      merged.push(track);
    }
  }

  // Prioritize English and Indian languages first, keep up to 16 tracks
  const priority = ['eng', 'en', 'hin', 'hi', 'tel', 'te', 'tam', 'ta', 'spa', 'es'];
  merged.sort((a, b) => {
    const ai = priority.indexOf(a.lang.toLowerCase());
    const bi = priority.indexOf(b.lang.toLowerCase());
    const pa = ai === -1 ? 99 : ai;
    const pb = bi === -1 ? 99 : bi;
    return pa - pb;
  });

  return merged.slice(0, 16);
}

export async function loadSubtitleAsVttBlobUrl(
  url: string,
  signal?: AbortSignal
): Promise<string> {
  const res = await smartFetch(url, { signal });
  if (!res.ok) {
    throw new Error(`Subtitle fetch failed (HTTP ${res.status})`);
  }
  const raw = await res.text();
  const vtt = srtToVtt(raw);
  const blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' });
  return URL.createObjectURL(blob);
}
