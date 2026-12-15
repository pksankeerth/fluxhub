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
} from '../types';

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

function normalizeServerBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  return `http://${trimmed}`;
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
    if (!cfg.m3uUrl.trim()) return { ok: false, message: 'Enter an M3U URL.' };
    try {
      const res = await fetch(smartUrl(cfg.m3uUrl.trim()), { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
      const text = await res.text();
      const count = (text.match(/#EXTINF:/g) || []).length;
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
    const res = await fetch(
      smartUrl(
        `${base}/player_api.php?username=${encodeURIComponent(cfg.xtreamUser)}&password=${encodeURIComponent(
          cfg.xtreamPass
        )}`
      ),
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
    const json = await res.json();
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
      const res = await fetch(smartUrl('https://api.real-debrid.com/rest/v1/user'), {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return { ok: false, statusText: `Invalid token (HTTP ${res.status})` };
      const json = await res.json();
      return { ok: true, statusText: `Connected · ${json?.username || 'Active'} (${json?.type || 'premium'})` };
    }
    if (serviceId === 'torbox') {
      const res = await fetch(smartUrl('https://api.torbox.app/v1/api/user/me'), {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return { ok: false, statusText: `Invalid key (HTTP ${res.status})` };
      const json = await res.json();
      return { ok: true, statusText: `Connected · ${json?.data?.email || 'TorBox Active'}` };
    }
    if (serviceId === 'all_debrid') {
      const res = await fetch(
        smartUrl(`https://api.alldebrid.com/v4/user?agent=fluxhub&apikey=${encodeURIComponent(key)}`),
        { signal: AbortSignal.timeout(5000) }
      );
      if (!res.ok) return { ok: false, statusText: `HTTP ${res.status}` };
      const json = await res.json();
      return json?.status === 'success'
        ? { ok: true, statusText: `Connected · ${json?.data?.user?.username || 'Active'}` }
        : { ok: false, statusText: 'Invalid AllDebrid key' };
    }
    if (serviceId === 'premiumize') {
      const res = await fetch(
        smartUrl(`https://www.premiumize.me/api/account/info?apikey=${encodeURIComponent(key)}`),
        { signal: AbortSignal.timeout(5000) }
      );
      if (!res.ok) return { ok: false, statusText: `HTTP ${res.status}` };
      const json = await res.json();
      return json?.status === 'success'
        ? { ok: true, statusText: `Connected · Customer ${json?.customer_id || 'Active'}` }
        : { ok: false, statusText: 'Invalid Premiumize key' };
    }
    return { ok: true, statusText: 'Credentials saved' };
  } catch (e) {
    return { ok: false, statusText: e instanceof Error ? e.message : 'Verification failed' };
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

export async function fetchIptvFullCatalog(cfg: IptvConfig): Promise<IptvVodItem[]> {
  if (cfg.mode === 'm3u' && cfg.m3uUrl.trim()) {
    try {
      const res = await fetch(smartUrl(cfg.m3uUrl.trim()));
      if (!res.ok) return [];
      const text = await res.text();
      const lines = text.split(/\r?\n/);
      const items: IptvVodItem[] = [];
      let currentTitle = '';
      let currentGroup = 'Live TV';
      let currentLogo: string | undefined;

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line.startsWith('#EXTINF:')) {
          const commaIdx = line.lastIndexOf(',');
          currentTitle = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : 'IPTV Stream';
          const grpMatch = line.match(/group-title="([^"]*)"/i);
          currentGroup = grpMatch?.[1] || 'Live TV';
          const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
          currentLogo = logoMatch?.[1] || undefined;
        } else if (line.startsWith('http://') || line.startsWith('https://')) {
          const lower = `${currentGroup} ${currentTitle} ${line}`.toLowerCase();
          const isSeries = /series|episode|s\d{2}/i.test(lower);
          const isVodMovie = !isSeries && (/vod|movie|film|\.mp4|\.mkv/i.test(lower));
          items.push({
            id: `iptv-${items.length}-${currentTitle.slice(0, 12)}`,
            title: currentTitle || `Stream ${items.length + 1}`,
            category: currentGroup,
            isSeries,
            isLive: !isSeries && !isVodMovie,
            posterUrl: currentLogo,
            streamUrl: line,
          });
          currentTitle = '';
          if (items.length >= 300) break;
        }
      }
      return items;
    } catch {
      return [];
    }
  }

  if (cfg.mode === 'xtream' && cfg.xtreamHost.trim() && cfg.xtreamUser.trim()) {
    const base = normalizeServerBase(cfg.xtreamHost);
    const u = encodeURIComponent(cfg.xtreamUser);
    const p = encodeURIComponent(cfg.xtreamPass);
    const results: IptvVodItem[] = [];

    const [liveRes, vodRes, seriesRes] = await Promise.all([
      fetch(smartUrl(`${base}/player_api.php?username=${u}&password=${p}&action=get_live_streams`)).catch(() => null),
      fetch(smartUrl(`${base}/player_api.php?username=${u}&password=${p}&action=get_vod_streams`)).catch(() => null),
      fetch(smartUrl(`${base}/player_api.php?username=${u}&password=${p}&action=get_series`)).catch(() => null),
    ]);

    if (liveRes?.ok) {
      const arr = await liveRes.json();
      if (Array.isArray(arr)) {
        arr.slice(0, 100).forEach((ch: Record<string, unknown>, idx: number) => {
          const sid = String(ch.stream_id || idx);
          results.push({
            id: `xtream-live-${sid}`,
            title: String(ch.name || `Channel ${idx + 1}`),
            category: String(ch.category_id || 'Live TV'),
            isSeries: false,
            isLive: true,
            posterUrl: ch.stream_icon ? String(ch.stream_icon) : undefined,
            streamUrl: `${base}/live/${u}/${p}/${sid}.m3u8`,
          });
        });
      }
    }

    if (vodRes?.ok) {
      const arr = await vodRes.json();
      if (Array.isArray(arr)) {
        arr.slice(0, 120).forEach((v: Record<string, unknown>, idx: number) => {
          const sid = String(v.stream_id || idx);
          const ext = String(v.container_extension || 'mp4');
          results.push({
            id: `xtream-vod-${sid}`,
            title: String(v.name || `Movie ${idx + 1}`),
            category: String(v.category_id || 'Movies'),
            isSeries: false,
            isLive: false,
            posterUrl: v.stream_icon ? String(v.stream_icon) : undefined,
            streamUrl: `${base}/movie/${u}/${p}/${sid}.${ext}`,
          });
        });
      }
    }

    if (seriesRes?.ok) {
      const arr = await seriesRes.json();
      if (Array.isArray(arr)) {
        arr.slice(0, 80).forEach((s: Record<string, unknown>, idx: number) => {
          const sid = String(s.series_id || idx);
          results.push({
            id: `xtream-series-${sid}`,
            title: String(s.name || `Series ${idx + 1}`),
            category: String(s.category_id || 'Series'),
            isSeries: true,
            isLive: false,
            posterUrl: s.cover ? String(s.cover) : undefined,
            streamUrl: `${base}/series/${u}/${p}/${sid}.mp4`,
          });
        });
      }
    }

    return results;
  }

  return [];
}

export async function resolveStreamsForMedia(
  item: MediaItem,
  servers: Record<string, ServerConnection>,
  addons: StremioAddonConfig[] = []
): Promise<StreamCandidate[]> {
  if (item.streamUrl) {
    return [
      {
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
      },
    ];
  }

  const candidates: StreamCandidate[] = [];
  const imdb = item.imdbId;
  const type = item.isSeries ? 'series' : 'movie';

  const customAddonEndpoints = imdb
    ? addons
        .filter((a) => a.enabled && a.manifestUrl)
        .map((a) => {
          const base = a.manifestUrl.trim().replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
          return {
            name: a.name,
            url: `${base}/stream/${type}/${imdb}.json`,
          };
        })
    : [];

  const stremioEndpoints = imdb
    ? [
        ...customAddonEndpoints,
        { name: 'FluxCloud-T1', url: `https://webstreamr.hayd.uk/stream/${type}/${imdb}.json` },
        { name: 'FluxCDN-T2', url: `https://nuvio-streams.vercel.app/stream/${type}/${imdb}.json` },
        { name: 'FluxMirror-T3', url: `https://stremify.elfhosted.com/stream/${type}/${imdb}.json` },
      ]
    : [];

  await Promise.all([
    ...stremioEndpoints.map(async (ep) => {
      const start = performance.now();
      try {
        const res = await fetch(smartUrl(ep.url), { signal: AbortSignal.timeout(4500) });
        if (!res.ok) return;
        const json = await res.json();
        const streams = Array.isArray(json?.streams) ? json.streams : [];
        const latency = Math.max(1, Math.round(performance.now() - start));
        for (let i = 0; i < Math.min(streams.length, 5); i++) {
          const s = streams[i];
          const rawUrl = String(s.url || '').trim();
          if (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) continue;
          const title = String(s.title || s.name || item.title);
          const upper = title.toUpperCase();
          const qualityLabel: StreamCandidate['qualityLabel'] =
            upper.includes('2160') || upper.includes('4K')
              ? '4K'
              : upper.includes('1080')
              ? '1080p'
              : upper.includes('720')
              ? '720p'
              : '1080p';
          candidates.push({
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
        // ignore
      }
    }),
    (async () => {
      const start = performance.now();
      try {
        const q = encodeURIComponent(item.title.replace(/"/g, ''));
        const searchRes = await fetch(
          smartUrl(
            `https://archive.org/advancedsearch.php?q=title:(${q})+AND+mediatype:(movies)&fl[]=identifier,title&rows=2&output=json`
          ),
          { signal: AbortSignal.timeout(4000) }
        );
        if (!searchRes.ok) return;
        const searchJson = await searchRes.json();
        const docs = Array.isArray(searchJson?.response?.docs) ? searchJson.response.docs : [];
        for (const doc of docs.slice(0, 1)) {
          const id = String(doc.identifier || '');
          const docTitle = String(doc.title || '');
          if (!id || !docTitle.toLowerCase().includes(item.title.slice(0, 6).toLowerCase())) continue;
          const metaRes = await fetch(smartUrl(`https://archive.org/metadata/${id}`), {
            signal: AbortSignal.timeout(4000),
          });
          if (!metaRes.ok) continue;
          const metaJson = await metaRes.json();
          const files = Array.isArray(metaJson?.files) ? metaJson.files : [];
          const mp4 = files.find((f: Record<string, unknown>) =>
            String(f.name || '').toLowerCase().endsWith('.mp4')
          );
          if (mp4) {
            const rawUrl = `https://archive.org/download/${id}/${encodeURIComponent(String(mp4.name))}`;
            candidates.push({
              id: `archive-${id}`,
              title: `${docTitle} · ${String(mp4.name)}`,
              url: smartUrl(rawUrl),
              sourceName: 'FluxCloud-Archive',
              qualityLabel: '720p',
              editionLabel: 'Public MP4',
              audioFormat: 'AAC',
              fileSizeLabel: 'MP4',
              latencyMs: Math.max(1, Math.round(performance.now() - start)),
              isHls: false,
            });
          }
        }
      } catch {
        // ignore
      }
    })(),
  ]);

  const qualityRank = { '4K': 0, '1080p': 1, '720p': 2, SD: 3 };
  return candidates.sort(
    (a, b) => qualityRank[a.qualityLabel] - qualityRank[b.qualityLabel] || a.latencyMs - b.latencyMs
  );
}
