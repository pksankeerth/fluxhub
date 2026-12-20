import {
  DebridServiceId,
  IptvConfig,
  IptvVodItem,
  MediaItem,
  ServerConnection,
  ServerLibraryView,
  StreamCandidate,
  StremioAddonConfig,
  WebDavEntry,
  XtreamEpisode,
} from '../types';
import { loadBuiltInSources, loadParallelGatherMode } from './sourcesRegistry';

function isLocalDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1';
}

function smartUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith('/api/proxy')) return url;
  return isLocalDevHost() ? `/api/proxy?url=${encodeURIComponent(url)}` : url;
}

function buildCorsProxyCandidates(url: string, hasAuthHeader: boolean): string[] {
  const candidates: string[] = [];
  if (typeof window !== 'undefined') {
    const customProxy = window.localStorage.getItem('fluxhub_cors_proxy')?.trim();
    if (customProxy) {
      candidates.push(
        customProxy.includes('{url}')
          ? customProxy.replace('{url}', encodeURIComponent(url))
          : `${customProxy}${customProxy.includes('?') ? '&' : '?'}url=${encodeURIComponent(url)}`
      );
    }
  }
  candidates.push(`https://corsproxy.io/?url=${encodeURIComponent(url)}`);
  if (!hasAuthHeader) {
    candidates.push(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`);
    candidates.push(`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`);
  }
  return candidates;
}

export async function smartFetch(url: string, init?: RequestInit): Promise<Response> {
  if (!url) throw new Error('Empty URL');
  if (url.startsWith('/api/proxy') || isLocalDevHost()) {
    return fetch(smartUrl(url), init);
  }

  const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const isHttpTarget = url.startsWith('http://');

  if (!isHttpTarget || !isHttpsPage) {
    try {
      return await fetch(url, init);
    } catch {
      // Direct fetch blocked by CORS or network — fall through to CORS proxy fallback
    }
  }

  const headersObj = new Headers(init?.headers || {});
  const hasAuthHeader = headersObj.has('Authorization') || headersObj.has('X-Emby-Token');
  const proxies = buildCorsProxyCandidates(url, hasAuthHeader);

  let lastErr: unknown = null;
  for (const proxyUrl of proxies) {
    try {
      const proxyRes = await fetch(proxyUrl, {
        ...init,
        signal: init?.signal || AbortSignal.timeout(15_000),
      });
      if (proxyRes.status === 502 || proxyRes.status === 503 || proxyRes.status === 504) {
        continue;
      }
      return proxyRes;
    } catch (e) {
      lastErr = e;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('CORS / Network proxy unreachable');
}

export function normalizeServerBase(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/\/(player_api|get|xmltv)\.php.*$/i, '')
    .replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  return `http://${trimmed}`;
}

export function resolveEpgUrl(cfg: IptvConfig): string {
  if (cfg.epgUrl?.trim()) return cfg.epgUrl.trim();
  if (cfg.mode === 'xtream' && cfg.xtreamHost.trim() && cfg.xtreamUser.trim()) {
    const base = normalizeServerBase(cfg.xtreamHost);
    return `${base}/xmltv.php?username=${encodeURIComponent(cfg.xtreamUser.trim())}&password=${encodeURIComponent(cfg.xtreamPass)}`;
  }
  return '';
}

export async function testPersonalServerConnection(conn: ServerConnection): Promise<{
  ok: boolean;
  serverName?: string;
  version?: string;
  token?: string;
  userId?: string;
  error?: string;
}> {
  const base = normalizeServerBase(conn.serverUrl);
  if (!base) return { ok: false, error: 'Enter a valid server address.' };

  if (conn.type === 'webdav') {
    try {
      const auth = btoa(`${conn.username}:${conn.password}`);
      const res = await fetch(smartUrl(base), {
        method: 'PROPFIND',
        headers: { Authorization: `Basic ${auth}`, Depth: '0' },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok || res.status === 207 || res.status === 405) {
        return { ok: true, serverName: 'WebDAV Server', version: `HTTP ${res.status}` };
      }
      return { ok: false, error: `WebDAV returned HTTP ${res.status}` };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'WebDAV unreachable' };
    }
  }

  if (conn.type === 'jellyfin' || conn.type === 'emby') {
    try {
      const authRes = await fetch(smartUrl(`${base}/Users/AuthenticateByName`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Emby-Authorization':
            'MediaBrowser Client="FluxHub Web", Device="Browser", DeviceId="fluxhub-web", Version="0.1.6"',
        },
        body: JSON.stringify({ Username: conn.username.trim(), Pw: conn.password }),
        signal: AbortSignal.timeout(5500),
      });
      if (!authRes.ok) {
        return { ok: false, error: `Authentication failed (HTTP ${authRes.status})` };
      }
      const authJson = await authRes.json();
      const token = authJson?.AccessToken ? String(authJson.AccessToken) : conn.password;
      const userId = authJson?.User?.Id ? String(authJson.User.Id) : undefined;
      let serverName = conn.type === 'jellyfin' ? 'Jellyfin' : 'Emby';
      let version = '';
      try {
        const infoRes = await fetch(smartUrl(`${base}/System/Info/Public`), {
          signal: AbortSignal.timeout(3500),
        });
        if (infoRes.ok) {
          const info = await infoRes.json();
          if (info?.ServerName) serverName = String(info.ServerName);
          if (info?.Version) version = String(info.Version);
        }
      } catch {
        // optional
      }
      return { ok: true, serverName, version, token, userId };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Server unreachable' };
    }
  }

  // Silo
  try {
    const headers: Record<string, string> = {};
    if (conn.username || conn.password) {
      headers['Authorization'] = `Basic ${btoa(`${conn.username}:${conn.password}`)}`;
    }
    const res = await fetch(smartUrl(base), { headers, signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      return { ok: true, serverName: 'Silo Node', version: `HTTP ${res.status}` };
    }
    return { ok: false, error: `Silo returned HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Silo server unreachable' };
  }
}

export async function testIptvConnection(cfg: IptvConfig): Promise<{
  ok: boolean;
  message: string;
}> {
  if (cfg.mode === 'm3u') {
    const rawM3u = cfg.m3uUrl.trim();
    if (!rawM3u) return { ok: false, message: 'Enter an M3U URL.' };
    const normalizedM3u =
      rawM3u.startsWith('http://') || rawM3u.startsWith('https://') ? rawM3u : `http://${rawM3u}`;
    try {
      const res = await smartFetch(normalizedM3u, {
        headers: { Accept: 'application/x-mpegURL, text/plain, */*' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { ok: false, message: `HTTP ${res.status} — check M3U URL or credentials` };
      const text = await res.text();
      const count = (text.match(/#EXTINF:/g) || []).length;
      if (count === 0 && !text.includes('#EXTM3U')) {
        return { ok: false, message: 'Response is not a valid M3U playlist' };
      }
      return { ok: true, message: `Connected · ${count} playlist entries found` };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : 'M3U fetch failed' };
    }
  }

  const base = normalizeServerBase(cfg.xtreamHost);
  if (!base || !cfg.xtreamUser.trim()) {
    return { ok: false, message: 'Enter Xtream server URL and username.' };
  }
  try {
    const res = await smartFetch(
      `${base}/player_api.php?username=${encodeURIComponent(cfg.xtreamUser.trim())}&password=${encodeURIComponent(
        cfg.xtreamPass
      )}`,
      {
        headers: { Accept: 'application/json, text/plain, */*' },
        signal: AbortSignal.timeout(15_000),
      }
    );
    if (!res.ok) return { ok: false, message: `HTTP ${res.status} — check server URL, port, or credentials` };
    const json = await res.json().catch(() => null);
    if (!json || typeof json !== 'object') {
      return { ok: false, message: 'Server did not return valid Xtream JSON' };
    }
    if (json?.user_info?.auth === 0) {
      return { ok: false, message: 'Invalid Xtream username or password' };
    }
    const status = json?.user_info?.status || 'Active';
    return { ok: true, message: `Connected · Account ${status}` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Xtream check failed' };
  }
}

export async function testStremioManifest(manifestUrl: string): Promise<{
  ok: boolean;
  name?: string;
  version?: string;
  error?: string;
}> {
  const clean = manifestUrl.trim();
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    return { ok: false, error: 'Enter a valid http(s):// manifest.json URL.' };
  }
  try {
    const res = await fetch(smartUrl(clean), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const json = await res.json();
    const name = String(json?.name || 'Stremio Addon');
    const version = String(json?.version || '1.0.0');
    return { ok: true, name, version };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Manifest fetch failed' };
  }
}

export async function testDebridApiKey(
  serviceId: DebridServiceId,
  apiKey: string
): Promise<{ ok: boolean; statusText: string }> {
  const key = apiKey.trim();
  if (!key) return { ok: false, statusText: 'Enter an API key / token.' };

  try {
    if (serviceId === 'real_debrid') {
      const res = await smartFetch('https://api.real-debrid.com/rest/v1/user', {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return { ok: false, statusText: `Invalid token (HTTP ${res.status})` };
      const json = await res.json();
      const tier = String(json?.type || 'premium');
      const label = tier.charAt(0).toUpperCase() + tier.slice(1);
      return {
        ok: true,
        statusText: `Active • ${json?.username ? `${json.username} · ` : ''}${label}`,
      };
    }
    if (serviceId === 'torbox') {
      const res = await smartFetch('https://api.torbox.app/v1/api/user/me', {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return { ok: false, statusText: `Invalid key (HTTP ${res.status})` };
      const json = await res.json();
      return {
        ok: true,
        statusText: `Active • ${json?.data?.email || 'TorBox Premium'}`,
      };
    }
    if (serviceId === 'all_debrid') {
      const res = await smartFetch(
        `https://api.alldebrid.com/v4/user?agent=fluxhub&apikey=${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(10_000) }
      );
      if (!res.ok) return { ok: false, statusText: `Invalid key (HTTP ${res.status})` };
      const json = await res.json();
      return json?.status === 'success'
        ? {
            ok: true,
            statusText: `Active • ${json?.data?.user?.username || 'Premium'}`,
          }
        : { ok: false, statusText: json?.error?.message || 'Invalid AllDebrid key' };
    }
    if (serviceId === 'premiumize') {
      const res = await smartFetch(
        `https://www.premiumize.me/api/account/info?apikey=${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(10_000) }
      );
      if (!res.ok) return { ok: false, statusText: `Invalid key (HTTP ${res.status})` };
      const json = await res.json();
      return json?.status === 'success'
        ? {
            ok: true,
            statusText: `Active • Customer ${json?.customer_id || 'Premium'}`,
          }
        : { ok: false, statusText: json?.message || 'Invalid Premiumize key' };
    }
    if (serviceId === 'easynews') {
      if (key.includes(':')) {
        const [u, p] = key.split(':', 2);
        const res = await smartFetch('https://members.easynews.com/2.0/api/dl-api.php', {
          headers: { Authorization: `Basic ${btoa(`${u}:${p}`)}` },
          signal: AbortSignal.timeout(10_000),
        });
        if (res.status === 401 || res.status === 403) {
          return { ok: false, statusText: `Invalid Easynews credentials (HTTP ${res.status})` };
        }
        return { ok: true, statusText: `Active • ${u}` };
      }
      return { ok: true, statusText: 'Active • Easynews Ready' };
    }
    return { ok: true, statusText: 'Active • Saved' };
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    const isCorsOrNetwork =
      e instanceof TypeError || /failed to fetch|networkerror|cors|load failed/i.test(msg);
    if (isCorsOrNetwork) {
      return {
        ok: true,
        statusText: 'Browser CORS blocked — key saved. Verify directly on Fire TV / Android.',
      };
    }
    return {
      ok: false,
      statusText: msg ? `${msg} (check key or CORS proxy)` : 'Verification failed',
    };
  }
}

export async function authenticatePersonalServer(
  conn: ServerConnection
): Promise<ServerConnection> {
  const base = normalizeServerBase(conn.serverUrl);
  if (!base) throw new Error('Enter a valid server address.');

  if (conn.type === 'jellyfin' || conn.type === 'emby') {
    try {
      const res = await fetch(smartUrl(`${base}/Users/AuthenticateByName`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Emby-Authorization':
            'MediaBrowser Client="FluxHub Web", Device="Browser", DeviceId="fluxhub-web", Version="0.1.6"',
        },
        body: JSON.stringify({
          Username: conn.username.trim(),
          Pw: conn.password,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const token = data?.AccessToken ? String(data.AccessToken) : conn.password;
        const userId = data?.User?.Id ? String(data.User.Id) : conn.userId;
        return { ...conn, serverUrl: base, token, userId, connected: true };
      }
    } catch {
      // Fallback to saving credentials
    }
  }

  return {
    ...conn,
    serverUrl: base,
    token: conn.password || conn.token,
    connected: true,
  };
}

function mapEmbyItem(
  it: Record<string, unknown>,
  base: string,
  token: string,
  prefix: string,
  serverLabel: string
): MediaItem {
  const id = String(it.Id || '');
  const rawType = String(it.Type || '');
  const isSeries = rawType.toLowerCase() === 'series' || rawType.toLowerCase() === 'episode';
  const isBoxSet = rawType.toLowerCase() === 'boxset';
  const genres = Array.isArray(it.Genres) ? it.Genres.map(String) : [isSeries ? 'Series' : 'Movie'];
  const userData = (it.UserData as Record<string, unknown> | undefined) || {};
  const progressPercent = Number(userData.PlayedPercentage) || undefined;
  const episodeLabel =
    rawType.toLowerCase() === 'episode' && it.ParentIndexNumber && it.IndexNumber
      ? `S${it.ParentIndexNumber} E${it.IndexNumber}`
      : undefined;
  const title =
    rawType.toLowerCase() === 'episode' && it.SeriesName
      ? `${String(it.SeriesName)} · ${String(it.Name || '')}`
      : String(it.Name || 'Untitled');

  const isPlayable = !isBoxSet && rawType.toLowerCase() !== 'series';
  const streamUrl = isPlayable
    ? smartUrl(`${base}/Videos/${id}/stream?static=true&api_key=${token}`)
    : undefined;

  return {
    id: `${prefix}-${id}`,
    title,
    year: Number(it.ProductionYear) || 2024,
    isSeries,
    isCollection: isBoxSet,
    genres,
    rating: Number(it.CommunityRating) || 7.5,
    votes: 1000,
    runtimeMinutes: isSeries ? 45 : 110,
    synopsis: String(it.Overview || `${serverLabel} library item`),
    posterUrl: smartUrl(`${base}/Items/${id}/Images/Primary?maxWidth=400&api_key=${token}`),
    backdropUrl: smartUrl(`${base}/Items/${id}/Images/Backdrop?maxWidth=1280&api_key=${token}`),
    sourceName: serverLabel,
    qualityBadge: '1080p',
    streamUrl,
    progressPercent,
    episodeLabel,
    dateAdded: it.DateCreated ? String(it.DateCreated) : undefined,
  };
}

async function resolveEmbyUserId(base: string, token: string, existingId?: string): Promise<string | null> {
  if (existingId) return existingId;
  try {
    const res = await fetch(smartUrl(`${base}/Users/Me`), {
      headers: { 'X-Emby-Token': token },
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.Id) return String(data.Id);
    }
  } catch {
    // try /Users
  }
  try {
    const res = await fetch(smartUrl(`${base}/Users`), {
      headers: { 'X-Emby-Token': token },
    });
    if (res.ok) {
      const arr = await res.json();
      if (Array.isArray(arr) && arr[0]?.Id) return String(arr[0].Id);
    }
  } catch {
    // ignore
  }
  return null;
}

export interface EmbyJellyfinHubData {
  serverName: string;
  views: ServerLibraryView[];
  continueWatching: MediaItem[];
  favourites: MediaItem[];
  collections: MediaItem[];
  latestByView: Array<{ view: ServerLibraryView; items: MediaItem[] }>;
  liveTvChannels: MediaItem[];
}

export async function fetchEmbyJellyfinHubData(conn: ServerConnection): Promise<EmbyJellyfinHubData | null> {
  if (!conn.connected || !conn.serverUrl || !conn.token) return null;
  if (conn.type !== 'jellyfin' && conn.type !== 'emby') return null;

  const base = normalizeServerBase(conn.serverUrl);
  const token = conn.token;
  const label = conn.type === 'jellyfin' ? 'Jellyfin' : 'Emby';
  const headers = { 'X-Emby-Token': token, Accept: 'application/json' };

  const userId = await resolveEmbyUserId(base, token, conn.userId);
  if (!userId) return null;

  let serverName = conn.name || label;
  try {
    const infoRes = await fetch(smartUrl(`${base}/System/Info/Public`));
    if (infoRes.ok) {
      const info = await infoRes.json();
      if (info?.ServerName) serverName = String(info.ServerName);
    }
  } catch {
    // ignore
  }

  const [viewsRes, resumeRes, favRes, colRes, liveRes, recRes] = await Promise.all([
    fetch(smartUrl(`${base}/Users/${userId}/Views`), { headers }).catch(() => null),
    fetch(smartUrl(`${base}/Users/${userId}/Items/Resume?Limit=20&Fields=Overview`), { headers }).catch(() => null),
    fetch(smartUrl(`${base}/Users/${userId}/Items?Filters=IsFavorite&Recursive=true&Limit=30&Fields=Overview`), { headers }).catch(() => null),
    fetch(smartUrl(`${base}/Users/${userId}/Items?IncludeItemTypes=BoxSet&Recursive=true&Limit=40&Fields=Overview`), { headers }).catch(() => null),
    fetch(smartUrl(`${base}/LiveTv/Channels?Limit=30`), { headers }).catch(() => null),
    fetch(smartUrl(`${base}/LiveTv/Recordings?Limit=20`), { headers }).catch(() => null),
  ]);

  const views: ServerLibraryView[] = [];
  if (viewsRes?.ok) {
    const vj = await viewsRes.json();
    const arr = Array.isArray(vj?.Items) ? vj.Items : [];
    for (const v of arr) {
      if (v.Id && v.Name) {
        views.push({
          id: String(v.Id),
          name: String(v.Name),
          collectionType: String(v.CollectionType || 'mixed'),
        });
      }
    }
  }

  const parseList = async (r: Response | null) => {
    if (!r?.ok) return [];
    const j = await r.json();
    const arr = Array.isArray(j?.Items) ? j.Items : Array.isArray(j) ? j : [];
    return arr
      .filter((x: Record<string, unknown>) => x.Id && x.Name)
      .map((x: Record<string, unknown>) => mapEmbyItem(x, base, token, conn.type, serverName));
  };

  const [continueWatching, favourites, collections, liveChannels, recordings] = await Promise.all([
    parseList(resumeRes),
    parseList(favRes),
    parseList(colRes),
    parseList(liveRes),
    parseList(recRes),
  ]);

  const latestByView = await Promise.all(
    views.slice(0, 8).map(async (view) => {
      try {
        const res = await fetch(
          smartUrl(`${base}/Users/${userId}/Items/Latest?ParentId=${view.id}&Limit=24&Fields=Overview`),
          { headers }
        );
        if (!res.ok) return { view, items: [] as MediaItem[] };
        const arr = await res.json();
        const items = Array.isArray(arr)
          ? arr
              .filter((x: Record<string, unknown>) => x.Id && x.Name)
              .map((x: Record<string, unknown>) => mapEmbyItem(x, base, token, conn.type, serverName))
          : [];
        return { view, items };
      } catch {
        return { view, items: [] as MediaItem[] };
      }
    })
  );

  return {
    serverName,
    views,
    continueWatching,
    favourites,
    collections,
    latestByView: latestByView.filter((x) => x.items.length > 0),
    liveTvChannels: [...liveChannels, ...recordings],
  };
}

export async function fetchEmbyJellyfinPaginatedItems(
  conn: ServerConnection,
  parentId: string,
  sortMode: 'Recently added' | 'A-Z' | 'Release date',
  startIndex = 0,
  limit = 100
): Promise<{ items: MediaItem[]; totalCount: number }> {
  if (!conn.connected || !conn.serverUrl || !conn.token) return { items: [], totalCount: 0 };
  const base = normalizeServerBase(conn.serverUrl);
  const token = conn.token;
  const userId = await resolveEmbyUserId(base, token, conn.userId);
  if (!userId) return { items: [], totalCount: 0 };

  const sortBy =
    sortMode === 'A-Z'
      ? 'SortName'
      : sortMode === 'Release date'
      ? 'PremiereDate'
      : 'DateCreated';
  const sortOrder = sortMode === 'A-Z' ? 'Ascending' : 'Descending';

  const rawParentId = parentId.replace(/^(emby|jellyfin)-/, '');
  const url = `${base}/Users/${userId}/Items?ParentId=${encodeURIComponent(
    rawParentId
  )}&Recursive=true&StartIndex=${startIndex}&Limit=${limit}&SortBy=${sortBy}&SortOrder=${sortOrder}&Fields=Overview,DateCreated,PremiereDate`;

  try {
    const res = await fetch(smartUrl(url), {
      headers: { 'X-Emby-Token': token, Accept: 'application/json' },
    });
    if (!res.ok) return { items: [], totalCount: 0 };
    const json = await res.json();
    const arr = Array.isArray(json?.Items) ? json.Items : [];
    const items = arr
      .filter((x: Record<string, unknown>) => x.Id && x.Name)
      .map((x: Record<string, unknown>) => mapEmbyItem(x, base, token, conn.type, conn.name));
    return { items, totalCount: Number(json?.TotalRecordCount) || items.length };
  } catch {
    return { items: [], totalCount: 0 };
  }
}

export async function fetchWebDavOrSiloEntries(
  conn: ServerConnection,
  subPath = ''
): Promise<WebDavEntry[]> {
  if (!conn.connected || !conn.serverUrl) return [];
  const base = normalizeServerBase(conn.serverUrl);
  const target = subPath ? `${base}/${subPath.replace(/^\/+/, '')}` : base;
  const headers: Record<string, string> = { Depth: '1' };
  if (conn.username || conn.password) {
    headers['Authorization'] = `Basic ${btoa(`${conn.username}:${conn.password}`)}`;
  }

  try {
    const res = await fetch(smartUrl(target), {
      method: 'PROPFIND',
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok && res.status !== 207) return [];
    const xml = await res.text();
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const responses = Array.from(doc.getElementsByTagNameNS('*', 'response'));
    const entries: WebDavEntry[] = [];

    for (let i = 1; i < responses.length; i++) {
      const resp = responses[i];
      const hrefEl = resp.getElementsByTagNameNS('*', 'href')[0];
      const href = hrefEl?.textContent?.trim() || '';
      if (!href) continue;

      const isCollection = resp.getElementsByTagNameNS('*', 'collection').length > 0 || href.endsWith('/');
      const decodedName = decodeURIComponent(href.replace(/\/+$/, '').split('/').pop() || href);
      const isMedia = /\.(mp4|mkv|m3u8|avi|mov|webm)$/i.test(decodedName);
      if (!isCollection && !isMedia) continue;

      const resolvedUrl = href.startsWith('http')
        ? href
        : `${new URL(base).origin}${href.startsWith('/') ? '' : '/'}${href}`;

      entries.push({
        name: decodedName,
        path: href,
        isFolder: isCollection,
        streamUrl: isCollection ? undefined : smartUrl(resolvedUrl),
      });
    }
    return entries;
  } catch {
    return [];
  }
}

export function classifyContentType(
  categoryName: string,
  title: string,
  isSeries: boolean,
  isLive = false
): 'Movies' | 'Series' | 'Shows' | 'Soaps' | 'Live TV' {
  if (isLive) return 'Live TV';
  const text = `${categoryName} ${title}`.toLowerCase();
  if (/soap|serial|telenovela|daily/i.test(text)) return 'Soaps';
  if (/show|reality|talk|variety|game show/i.test(text)) return 'Shows';
  if (isSeries || /series|season|s\d{2}/i.test(text)) return 'Series';
  return 'Movies';
}

export async function syncAllEmbyJellyfinItems(
  conn: ServerConnection,
  onProgress?: (loaded: number, total: number) => void
): Promise<MediaItem[]> {
  if (!conn.connected || !conn.serverUrl || !conn.token) return [];
  const base = normalizeServerBase(conn.serverUrl);
  const token = conn.token;
  const userId = await resolveEmbyUserId(base, token, conn.userId);
  if (!userId) return [];

  const all: MediaItem[] = [];
  let startIndex = 0;
  const pageSize = 500;
  let totalCount = Infinity;

  while (startIndex < totalCount) {
    const url = `${base}/Users/${userId}/Items?Recursive=true&IncludeItemTypes=Movie,Series,BoxSet&StartIndex=${startIndex}&Limit=${pageSize}&SortBy=SortName&SortOrder=Ascending&Fields=Overview,DateCreated,PremiereDate,Genres`;
    try {
      const res = await fetch(smartUrl(url), {
        headers: { 'X-Emby-Token': token, Accept: 'application/json' },
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) break;
      const json = await res.json();
      const arr = Array.isArray(json?.Items) ? json.Items : [];
      totalCount = Number(json?.TotalRecordCount) || arr.length;
      if (arr.length === 0) break;

      for (const x of arr as Array<Record<string, unknown>>) {
        if (!x.Id || !x.Name) continue;
        const mapped = mapEmbyItem(x, base, token, conn.type, conn.name);
        mapped.contentType = classifyContentType(
          mapped.genres.join(' '),
          mapped.title,
          mapped.isSeries,
          false
        );
        all.push(mapped);
      }

      startIndex += arr.length;
      onProgress?.(all.length, totalCount);
      if (arr.length < pageSize) break;
    } catch {
      break;
    }
  }

  return all;
}

export interface CatalogSyncProgress {
  categoriesCount: number;
  itemsCount: number;
  stage: string;
}

export async function fetchIptvFullCatalog(
  cfg: IptvConfig,
  onProgress?: (p: CatalogSyncProgress) => void
): Promise<IptvVodItem[]> {
  if (cfg.mode === 'm3u' && cfg.m3uUrl.trim()) {
    const rawM3u = cfg.m3uUrl.trim();
    const normalizedM3u =
      rawM3u.startsWith('http://') || rawM3u.startsWith('https://') ? rawM3u : `http://${rawM3u}`;
    onProgress?.({ categoriesCount: 0, itemsCount: 0, stage: 'Streaming M3U playlist...' });
    const res = await smartFetch(normalizedM3u, {
      headers: { Accept: 'application/x-mpegURL, text/plain, */*' },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      throw new Error(`M3U fetch failed (HTTP ${res.status})`);
    }

      const items: IptvVodItem[] = [];
      const categoriesSeen = new Set<string>();
      let currentTitle = '';
      let currentGroup = 'Live TV';
      let currentLogo: string | undefined;

      const processLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line) return;
        if (line.startsWith('#EXTINF:')) {
          const commaIdx = line.lastIndexOf(',');
          const tvgNameMatch = line.match(/tvg-name="([^"]*)"/i);
          currentTitle =
            (commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : '') ||
            tvgNameMatch?.[1] ||
            'IPTV Stream';
          const grpMatch = line.match(/group-title="([^"]*)"/i);
          currentGroup = grpMatch?.[1] || 'Live TV';
          categoriesSeen.add(currentGroup);
          const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
          currentLogo = logoMatch?.[1] || undefined;
        } else if (line.startsWith('http://') || line.startsWith('https://')) {
          const lower = `${currentGroup} ${currentTitle} ${line}`.toLowerCase();
          const hasExplicitVodExt = /\/movie\/|\/series\/|\.(mp4|mkv|avi|m4v|mov)(\?|$)/i.test(line);
          const isTsOrLiveUrl = /\.ts(\?|$)|\/live\//i.test(line);
          const isLiveGroup =
            /\b(live\s*tv|live\s*channels?|tv\s*channels?|24\/7|news|sports?|kids\s*tv|music\s*tv|entertainment\s*tv|regional\s*tv)\b/i.test(
              currentGroup
            );
          const isLive = isTsOrLiveUrl || (isLiveGroup && !hasExplicitVodExt);
          const isSeries = !isLive && /series|episode|s\d{2}|soap|serial|show/i.test(lower);
          const isVodMovie = !isLive && !isSeries && (/vod|movie|film|\.mp4|\.mkv/i.test(lower) || hasExplicitVodExt);
          const finalIsLive = isLive || (!isSeries && !isVodMovie);
          const contentType = classifyContentType(currentGroup, currentTitle, isSeries, finalIsLive);
          items.push({
            id: `iptv-${items.length}-${currentTitle.slice(0, 12)}`,
            title: currentTitle || `Stream ${items.length + 1}`,
            category: currentGroup,
            isSeries: !finalIsLive && (contentType === 'Series' || contentType === 'Shows' || contentType === 'Soaps'),
            isLive: finalIsLive,
            contentType,
            posterUrl: currentLogo,
            streamUrl: line,
          });
          currentTitle = '';
          if (items.length % 250 === 0) {
            onProgress?.({
              categoriesCount: categoriesSeen.size,
              itemsCount: items.length,
              stage: 'Streaming M3U...',
            });
          }
        }
      };

      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nlIdx = buffer.indexOf('\n');
          while (nlIdx !== -1) {
            processLine(buffer.slice(0, nlIdx));
            buffer = buffer.slice(nlIdx + 1);
            nlIdx = buffer.indexOf('\n');
          }
        }
        if (buffer.trim()) processLine(buffer);
      } else {
        const text = await res.text();
        text.split(/\r?\n/).forEach(processLine);
      }

      onProgress?.({
        categoriesCount: categoriesSeen.size,
        itemsCount: items.length,
        stage: 'Complete',
      });
      return items;
  }

  if (cfg.mode === 'xtream' && cfg.xtreamHost.trim() && cfg.xtreamUser.trim()) {
    const base = normalizeServerBase(cfg.xtreamHost);
    const u = encodeURIComponent(cfg.xtreamUser.trim());
    const p = encodeURIComponent(cfg.xtreamPass);
    const results: IptvVodItem[] = [];

    onProgress?.({ categoriesCount: 0, itemsCount: 0, stage: 'Fetching Xtream categories...' });
    const [liveCatRes, vodCatRes, seriesCatRes] = await Promise.all([
      smartFetch(`${base}/player_api.php?username=${u}&password=${p}&action=get_live_categories`, {
        headers: { Accept: 'application/json, text/plain, */*' },
        signal: AbortSignal.timeout(25_000),
      }).catch(() => null),
      smartFetch(`${base}/player_api.php?username=${u}&password=${p}&action=get_vod_categories`, {
        headers: { Accept: 'application/json, text/plain, */*' },
        signal: AbortSignal.timeout(25_000),
      }).catch(() => null),
      smartFetch(`${base}/player_api.php?username=${u}&password=${p}&action=get_series_categories`, {
        headers: { Accept: 'application/json, text/plain, */*' },
        signal: AbortSignal.timeout(25_000),
      }).catch(() => null),
    ]);

    const buildCatMap = async (r: Response | null): Promise<Map<string, string>> => {
      const m = new Map<string, string>();
      if (!r?.ok) return m;
      const arr = await r.json().catch(() => null);
      if (Array.isArray(arr)) {
        for (const c of arr as Array<Record<string, unknown>>) {
          if (c.category_id && c.category_name) {
            m.set(String(c.category_id), String(c.category_name));
          }
        }
      }
      return m;
    };

    const [liveCats, vodCats, seriesCats] = await Promise.all([
      buildCatMap(liveCatRes),
      buildCatMap(vodCatRes),
      buildCatMap(seriesCatRes),
    ]);

    const totalCats = liveCats.size + vodCats.size + seriesCats.size;
    onProgress?.({ categoriesCount: totalCats, itemsCount: 0, stage: 'Fetching full VOD, Series & Live streams...' });

    const [liveRes, vodRes, seriesRes] = await Promise.all([
      smartFetch(`${base}/player_api.php?username=${u}&password=${p}&action=get_live_streams`, {
        headers: { Accept: 'application/json, text/plain, */*' },
        signal: AbortSignal.timeout(60_000),
      }).catch(() => null),
      smartFetch(`${base}/player_api.php?username=${u}&password=${p}&action=get_vod_streams`, {
        headers: { Accept: 'application/json, text/plain, */*' },
        signal: AbortSignal.timeout(60_000),
      }).catch(() => null),
      smartFetch(`${base}/player_api.php?username=${u}&password=${p}&action=get_series`, {
        headers: { Accept: 'application/json, text/plain, */*' },
        signal: AbortSignal.timeout(60_000),
      }).catch(() => null),
    ]);

    if (!liveRes?.ok && !vodRes?.ok && !seriesRes?.ok) {
      const statusHint = liveRes?.status || vodRes?.status || seriesRes?.status || 'Network/CORS';
      throw new Error(`Xtream catalog fetch failed (${statusHint}) — verify server URL, port, or credentials.`);
    }

    if (liveRes?.ok) {
      const arr = await liveRes.json().catch(() => null);
      if (Array.isArray(arr)) {
        for (let idx = 0; idx < arr.length; idx++) {
          const ch = arr[idx] as Record<string, unknown>;
          const sid = String(ch.stream_id || idx);
          const catId = String(ch.category_id || '');
          const catName = liveCats.get(catId) || 'Live TV';
          results.push({
            id: `xtream-live-${sid}`,
            title: String(ch.name || `Channel ${idx + 1}`),
            category: catName,
            categoryId: catId,
            isSeries: false,
            isLive: true,
            contentType: 'Live TV',
            posterUrl: ch.stream_icon ? String(ch.stream_icon) : undefined,
            streamUrl: `${base}/live/${u}/${p}/${sid}.m3u8`,
          });
        }
      }
    }

    if (vodRes?.ok) {
      const arr = await vodRes.json().catch(() => null);
      if (Array.isArray(arr)) {
        for (let idx = 0; idx < arr.length; idx++) {
          const v = arr[idx] as Record<string, unknown>;
          const sid = String(v.stream_id || idx);
          const ext = String(v.container_extension || 'mp4');
          const catId = String(v.category_id || '');
          const catName = vodCats.get(catId) || 'Movies';
          const title = String(v.name || `Movie ${idx + 1}`);
          const contentType = classifyContentType(catName, title, false, false);
          results.push({
            id: `xtream-vod-${sid}`,
            title,
            category: catName,
            categoryId: catId,
            isSeries: contentType !== 'Movies',
            isLive: false,
            contentType,
            posterUrl: v.stream_icon ? String(v.stream_icon) : undefined,
            streamUrl: `${base}/movie/${u}/${p}/${sid}.${ext}`,
            xtreamVodId: sid,
          });
        }
      }
    }

    if (seriesRes?.ok) {
      const arr = await seriesRes.json().catch(() => null);
      if (Array.isArray(arr)) {
        for (let idx = 0; idx < arr.length; idx++) {
          const s = arr[idx] as Record<string, unknown>;
          const sid = String(s.series_id || idx);
          const catId = String(s.category_id || '');
          const catName = seriesCats.get(catId) || 'Series';
          const title = String(s.name || `Series ${idx + 1}`);
          const contentType = classifyContentType(catName, title, true, false);
          results.push({
            id: `xtream-series-${sid}`,
            title,
            category: catName,
            categoryId: catId,
            isSeries: true,
            isLive: false,
            contentType,
            posterUrl: s.cover ? String(s.cover) : undefined,
            streamUrl: `${base}/series/${u}/${p}/${sid}.mp4`,
            xtreamSeriesId: sid,
          });
        }
      }
    }

    onProgress?.({
      categoriesCount: totalCats,
      itemsCount: results.length,
      stage: 'Complete',
    });
    return results;
  }

  return [];
}

export async function fetchXtreamSeriesInfo(
  cfg: IptvConfig,
  seriesId: string
): Promise<XtreamEpisode[]> {
  if (cfg.mode !== 'xtream' || !cfg.xtreamHost.trim()) return [];
  const base = normalizeServerBase(cfg.xtreamHost);
  const u = encodeURIComponent(cfg.xtreamUser);
  const p = encodeURIComponent(cfg.xtreamPass);

  try {
    const res = await smartFetch(
      `${base}/player_api.php?username=${u}&password=${p}&action=get_series_info&series_id=${encodeURIComponent(seriesId)}`,
      { signal: AbortSignal.timeout(12_000) }
    );
    if (!res.ok) return [];
    const json = await res.json();
    const epsObj = json?.episodes;
    if (!epsObj || typeof epsObj !== 'object') return [];

    const episodes: XtreamEpisode[] = [];
    for (const [seasonKey, epList] of Object.entries(epsObj)) {
      if (!Array.isArray(epList)) continue;
      const seasonNum = parseInt(seasonKey, 10) || 1;
      for (const ep of epList as Array<Record<string, unknown>>) {
        const epId = String(ep.id || '');
        if (!epId) continue;
        const ext = String(ep.container_extension || 'mp4');
        episodes.push({
          id: epId,
          season: seasonNum,
          episodeNum: Number(ep.episode_num) || episodes.length + 1,
          title: String(ep.title || `Episode ${ep.episode_num || ''}`),
          streamUrl: `${base}/series/${u}/${p}/${epId}.${ext}`,
        });
      }
    }
    return episodes.sort((a, b) => a.season - b.season || a.episodeNum - b.episodeNum);
  } catch {
    return [];
  }
}

export async function fetchXtreamVodInfo(
  cfg: IptvConfig,
  vodId: string
): Promise<string | null> {
  if (cfg.mode !== 'xtream' || !cfg.xtreamHost.trim()) return null;
  const base = normalizeServerBase(cfg.xtreamHost);
  const u = encodeURIComponent(cfg.xtreamUser);
  const p = encodeURIComponent(cfg.xtreamPass);
  try {
    const res = await smartFetch(
      `${base}/player_api.php?username=${u}&password=${p}&action=get_vod_info&vod_id=${encodeURIComponent(vodId)}`,
      { signal: AbortSignal.timeout(10_000) }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const ext = json?.movie_data?.container_extension || 'mp4';
    return `${base}/movie/${u}/${p}/${vodId}.${ext}`;
  } catch {
    return null;
  }
}

async function resolveEmbyJellyfinStreams(
  item: MediaItem,
  conn: ServerConnection,
  season = 1,
  episode = 1,
  signal?: AbortSignal
): Promise<StreamCandidate[]> {
  if (signal?.aborted) return [];
  if (!conn.connected || !conn.serverUrl || !conn.token) return [];
  const base = normalizeServerBase(conn.serverUrl);
  const token = conn.token;
  const headers = { 'X-Emby-Token': token, Accept: 'application/json' };
  const userId = await resolveEmbyUserId(base, token, conn.userId);
  if (!userId) return [];

  let targetItemId = item.id.replace(/^(emby|jellyfin)-/, '');
  let displayTitle = item.title;

  // If Series item, resolve specific Episode ID for Season/Episode
  if (item.isSeries) {
    try {
      const epRes = await fetch(
        smartUrl(`${base}/Shows/${encodeURIComponent(targetItemId)}/Episodes?UserId=${encodeURIComponent(userId)}&Season=${season}&Limit=50`),
        { headers, signal: AbortSignal.timeout(8_000) }
      );
      if (epRes.ok) {
        const epJson = await epRes.json();
        const eps = Array.isArray(epJson?.Items) ? epJson.Items : [];
        const matched =
          eps.find((e: Record<string, unknown>) => Number(e.IndexNumber) === episode) || eps[0];
        if (matched?.Id) {
          targetItemId = String(matched.Id);
          displayTitle = `${item.title} · S${season}E${matched.IndexNumber || episode}`;
        }
      }
    } catch {
      // keep targetItemId
    }
  }

  let mediaSourceId = targetItemId;
  let playSessionId = `fh-${Date.now()}`;
  let isBrowserNative = false;

  try {
    const pbRes = await fetch(
      smartUrl(`${base}/Items/${encodeURIComponent(targetItemId)}/PlaybackInfo?UserId=${encodeURIComponent(userId)}&api_key=${encodeURIComponent(token)}`),
      { headers, signal: AbortSignal.timeout(8_000) }
    );
    if (pbRes.ok) {
      const pbJson = await pbRes.json();
      const ms = Array.isArray(pbJson?.MediaSources) ? pbJson.MediaSources[0] : null;
      if (ms?.Id) mediaSourceId = String(ms.Id);
      if (pbJson?.PlaySessionId) playSessionId = String(pbJson.PlaySessionId);

      const container = String(ms?.Container || '').toLowerCase();
      const streams = Array.isArray(ms?.MediaStreams) ? ms.MediaStreams : [];
      const vCodec = String(
        streams.find((s: Record<string, unknown>) => s.Type === 'Video')?.Codec || ''
      ).toLowerCase();
      const aCodec = String(
        streams.find((s: Record<string, unknown>) => s.Type === 'Audio')?.Codec || ''
      ).toLowerCase();
      isBrowserNative =
        (container === 'mp4' || container === 'webm' || container === 'm4v') &&
        (vCodec === 'h264' || vCodec === 'vp8' || vCodec === 'vp9') &&
        (aCodec === 'aac' || aCodec === 'mp3' || aCodec === 'opus' || aCodec === '');
    }
  } catch {
    // proceed with default mediaSourceId & playSessionId
  }

  const hlsUrl = `${base}/Videos/${encodeURIComponent(targetItemId)}/master.m3u8?MediaSourceId=${encodeURIComponent(
    mediaSourceId
  )}&PlaySessionId=${encodeURIComponent(playSessionId)}&VideoCodec=h264&AudioCodec=aac,mp3&TranscodingMaxAudioChannels=2&api_key=${encodeURIComponent(
    token
  )}`;

  const candidates: StreamCandidate[] = [
    {
      id: `${conn.type}-hls-${targetItemId}`,
      title: displayTitle,
      url: smartUrl(hlsUrl),
      sourceName: `${conn.name} (HLS)`,
      qualityLabel: item.qualityBadge === '4K UHD' ? '4K' : '1080p',
      editionLabel: 'HLS Transcode',
      audioFormat: 'AAC',
      fileSizeLabel: 'HLS',
      latencyMs: 35,
      isHls: true,
    },
  ];

  if (isBrowserNative) {
    const directUrl = `${base}/Videos/${encodeURIComponent(targetItemId)}/stream?Static=true&MediaSourceId=${encodeURIComponent(
      mediaSourceId
    )}&api_key=${encodeURIComponent(token)}`;
    candidates.push({
      id: `${conn.type}-direct-${targetItemId}`,
      title: displayTitle,
      url: smartUrl(directUrl),
      sourceName: `${conn.name} (Direct)`,
      qualityLabel: item.qualityBadge === '4K UHD' ? '4K' : '1080p',
      editionLabel: 'Direct Play',
      audioFormat: 'AAC',
      fileSizeLabel: 'MP4',
      latencyMs: 25,
      isHls: false,
    });
  }

  return candidates;
}

const JUNK_TITLE_KEYWORDS = [
  'review',
  'reaction',
  'trailer',
  'explained',
  'recap',
  'interview',
  'behind the scenes',
  'making of',
  'featurette',
  'promo',
  'teaser',
  'parody',
  'unboxing',
];

function normalizeStrictTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isJunkStreamTitle(streamTitle: string, requestedTitle: string): boolean {
  const sLower = streamTitle.toLowerCase();
  const rLower = requestedTitle.toLowerCase();
  return JUNK_TITLE_KEYWORDS.some((kw) => sLower.includes(kw) && !rLower.includes(kw));
}

export function matchesStrictMediaMetadata(
  streamTitle: string,
  item: MediaItem,
  season: number,
  episode: number,
  exactIdMatched: boolean
): boolean {
  if (isJunkStreamTitle(streamTitle, item.title)) return false;

  if (item.isSeries) {
    const seMatch = streamTitle.match(/s(\d{1,2})[\s._-]*e(\d{1,2})/i);
    if (seMatch) {
      const sNum = parseInt(seMatch[1], 10);
      const eNum = parseInt(seMatch[2], 10);
      if (sNum !== season || eNum !== episode) return false;
    }
  }

  if (exactIdMatched) return true;

  const normCand = normalizeStrictTitle(streamTitle);
  const normReq = normalizeStrictTitle(item.title);
  if (!normReq || normCand !== normReq) return false;

  const yearMatch = streamTitle.match(/\b(19\d{2}|20\d{2})\b/);
  if (yearMatch && item.year > 1900) {
    const candYear = parseInt(yearMatch[1], 10);
    if (Math.abs(candYear - item.year) > 1) return false;
  }

  return true;
}

export async function resolveStreamsForMedia(
  item: MediaItem,
  servers: Record<string, ServerConnection>,
  addons: StremioAddonConfig[] = [],
  season = 1,
  episode = 1,
  signal?: AbortSignal
): Promise<StreamCandidate[]> {
  if (signal?.aborted) return [];
  const parallelTimeoutMs = loadParallelGatherMode() ? 5000 : 12000;
  const candidates: StreamCandidate[] = [];

  // Pillar 5: Direct IPTV / VOD stream URL if already attached
  if (item.streamUrl) {
    if (isJunkStreamTitle(item.title, item.title)) return [];
    candidates.push({
      id: `direct-${item.id}`,
      title: item.title,
      url: smartUrl(item.streamUrl),
      sourceName: item.sourceName,
      qualityLabel: item.qualityBadge === '4K UHD' ? '4K' : item.qualityBadge === '1080p' ? '1080p' : '720p',
      editionLabel: 'Direct Play',
      audioFormat: 'AAC',
      fileSizeLabel: 'Stream',
      latencyMs: 45,
      isHls: item.streamUrl.toLowerCase().includes('.m3u8'),
    });
  }

  // Pillar 4: MyMedia Hub (Emby, Jellyfin, WebDAV)
  const runMyMediaPillar = async (): Promise<StreamCandidate[]> => {
    const found: StreamCandidate[] = [];
    if (item.id.startsWith('emby-') && servers.emby?.connected) {
      found.push(...(await resolveEmbyJellyfinStreams(item, servers.emby, season, episode).catch(() => [])));
    }
    if (item.id.startsWith('jellyfin-') && servers.jellyfin?.connected) {
      found.push(...(await resolveEmbyJellyfinStreams(item, servers.jellyfin, season, episode).catch(() => [])));
    }
    return found;
  };

  const type = item.isSeries ? 'series' : 'movie';
  const cleanTitle = item.title.replace(/\s*·\s*S\d+E\d+$/i, '').trim();
  const sPad = String(season).padStart(2, '0');
  const ePad = String(episode).padStart(2, '0');

  // Check cached IPTV VOD / Series items by normalized title + episode fallback when no direct streamUrl is attached
  if (!item.streamUrl && typeof window !== 'undefined' && cleanTitle) {
    try {
      const rawIptv = window.localStorage.getItem('fluxhub_web_iptv_cache_v1');
      if (rawIptv) {
        const parsed = JSON.parse(rawIptv) as { items?: Array<{ id: string; title: string; streamUrl: string; category?: string }> };
        const iptvList = Array.isArray(parsed?.items) ? parsed.items : [];
        const normTarget = normalizeStrictTitle(cleanTitle);
        for (const vod of iptvList) {
          if (!vod.streamUrl) continue;
          const normVod = normalizeStrictTitle(vod.title || '');
          if (normVod && (normVod === normTarget || normVod.includes(normTarget))) {
            candidates.push({
              id: `iptv-match-${vod.id}`,
              title: item.isSeries ? `${vod.title} · S${sPad}E${ePad}` : vod.title,
              url: smartUrl(vod.streamUrl),
              sourceName: `IPTV · ${vod.category || 'VOD'}`,
              qualityLabel: '1080p',
              editionLabel: 'IPTV VOD',
              audioFormat: 'AAC',
              fileSizeLabel: 'Stream',
              latencyMs: 60,
              isHls: vod.streamUrl.toLowerCase().includes('.m3u8'),
            });
            if (candidates.length >= 4) break;
          }
        }
      }
    } catch {
      // ignore malformed IPTV cache
    }
  }

  const exactId = item.imdbId
    ? item.isSeries
      ? `${item.imdbId}:${season}:${episode}`
      : item.imdbId
    : item.tmdbId
      ? item.isSeries
        ? `tmdb:${item.tmdbId}:${season}:${episode}`
        : `tmdb:${item.tmdbId}`
      : null;

  // Title + episode fallback ID when neither IMDb nor TMDB ID exists (e.g. brand-new regional shows)
  const fallbackTitleQuery = cleanTitle
    ? item.isSeries
      ? `${cleanTitle} S${sPad}E${ePad}`
      : cleanTitle
    : null;
  const queryId = exactId || fallbackTitleQuery;

  const builtInSources = loadBuiltInSources().filter((s) => s.enabled);
  const builtInActive = builtInSources.length > 0;

  // Pillar 1 (Built-in Sources 1-70) & Pillar 2 (Stremio Addons) & Pillar 3 (Debrid-ready endpoints)
  const customAddonEndpoints = queryId
    ? addons
        .filter((a) => a.enabled && a.manifestUrl)
        .map((a) => {
          const base = a.manifestUrl.trim().replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
          return {
            name: a.name,
            url: `${base}/stream/${type}/${encodeURIComponent(queryId)}.json`,
          };
        })
    : [];

  const builtInEndpoints =
    exactId && builtInActive
      ? [
          { name: 'FluxCloud-T1', url: `https://webstreamr.hayd.uk/stream/${type}/${encodeURIComponent(exactId)}.json` },
          { name: 'FluxCDN-T2', url: `https://nuvio-streams.vercel.app/stream/${type}/${encodeURIComponent(exactId)}.json` },
          { name: 'FluxMirror-T3', url: `https://stremify.elfhosted.com/stream/${type}/${encodeURIComponent(exactId)}.json` },
        ]
      : [];

  const fetchStremioEndpoint = async (ep: { name: string; url: string }): Promise<StreamCandidate[]> => {
    if (signal?.aborted) return [];
    const start = performance.now();
    const out: StreamCandidate[] = [];
    const epCtrl = new AbortController();
    const timeoutId = window.setTimeout(() => epCtrl.abort(), parallelTimeoutMs);
    const onCallerAbort = () => epCtrl.abort();
    signal?.addEventListener('abort', onCallerAbort, { once: true });
    try {
      const res = await smartFetch(ep.url, { signal: epCtrl.signal });
      if (!res.ok) return out;
      const json = await res.json();
      const streams = Array.isArray(json?.streams) ? json.streams : [];
      const latency = Math.max(1, Math.round(performance.now() - start));
      for (let i = 0; i < Math.min(streams.length, 6); i++) {
        const s = streams[i];
        const rawUrl = String(s.url || '').trim();
        if (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) continue;
        const title = String(s.title || s.name || item.title);
        if (!matchesStrictMediaMetadata(title, item, season, episode, true)) continue;
        const upper = title.toUpperCase();
        const qualityLabel: StreamCandidate['qualityLabel'] =
          upper.includes('2160') || upper.includes('4K')
            ? '4K'
            : upper.includes('1080')
            ? '1080p'
            : upper.includes('720')
            ? '720p'
            : '1080p';
        out.push({
          id: `${ep.name}-${i}-${rawUrl.slice(-12)}`,
          title,
          url: smartUrl(rawUrl),
          sourceName: ep.name,
          qualityLabel,
          editionLabel: upper.includes('BLURAY') ? 'BluRay' : 'WEB-DL',
          audioFormat: upper.includes('ATMOS') ? 'Atmos' : upper.includes('5.1') ? 'DDP 5.1' : 'AAC',
          fileSizeLabel: 'Direct HTTP',
          latencyMs: latency,
          isHls: rawUrl.toLowerCase().includes('.m3u8'),
        });
      }
    } catch {
      // isolated pillar failure — never blocks other pillars
    } finally {
      window.clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onCallerAbort);
    }
    return out;
  };

  const settled = await Promise.allSettled([
    runMyMediaPillar(),
    ...customAddonEndpoints.map(fetchStremioEndpoint),
    ...builtInEndpoints.map(fetchStremioEndpoint),
  ]);

  for (const res of settled) {
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      candidates.push(...res.value);
    }
  }

  const qualityRank = { '4K': 0, '1080p': 1, '720p': 2, SD: 3 };
  return candidates.sort(
    (a, b) => qualityRank[a.qualityLabel] - qualityRank[b.qualityLabel] || a.latencyMs - b.latencyMs
  );
}
