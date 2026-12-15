import {
  DebridServiceId,
  IptvConfig,
  IptvVodItem,
  MediaItem,
  ServerConnection,
  StreamCandidate,
  StremioAddonConfig,
} from '../types';

function proxied(url: string): string {
  return `/api/proxy?url=${encodeURIComponent(url)}`;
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
  error?: string;
}> {
  const base = normalizeServerBase(conn.serverUrl);
  if (!base) return { ok: false, error: 'Enter a valid server address.' };

  if (conn.type === 'webdav') {
    try {
      const auth = btoa(`${conn.username}:${conn.password}`);
      const res = await fetch(proxied(base), {
        method: 'GET',
        headers: { Authorization: `Basic ${auth}` },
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
      const authRes = await fetch(proxied(`${base}/Users/AuthenticateByName`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Emby-Authorization':
            'MediaBrowser Client="FluxHub Web", Device="Browser", DeviceId="fluxhub-web", Version="0.1.2"',
        },
        body: JSON.stringify({ Username: conn.username.trim(), Pw: conn.password }),
        signal: AbortSignal.timeout(5500),
      });
      if (!authRes.ok) {
        return { ok: false, error: `Authentication failed (HTTP ${authRes.status})` };
      }
      const authJson = await authRes.json();
      const token = authJson?.AccessToken ? String(authJson.AccessToken) : conn.password;
      let serverName = conn.type === 'jellyfin' ? 'Jellyfin' : 'Emby';
      let version = '';
      try {
        const infoRes = await fetch(proxied(`${base}/System/Info/Public`), {
          signal: AbortSignal.timeout(3500),
        });
        if (infoRes.ok) {
          const info = await infoRes.json();
          if (info?.ServerName) serverName = String(info.ServerName);
          if (info?.Version) version = String(info.Version);
        }
      } catch {
        // optional public info
      }
      return { ok: true, serverName, version, token };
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
    const res = await fetch(proxied(base), { headers, signal: AbortSignal.timeout(5000) });
    if (res.ok || res.status === 401 || res.status === 403) {
      return res.ok
        ? { ok: true, serverName: 'Silo Node', version: `HTTP ${res.status}` }
        : { ok: false, error: `Auth rejected (HTTP ${res.status})` };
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
      const res = await fetch(proxied(cfg.m3uUrl.trim()), { signal: AbortSignal.timeout(6000) });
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
      proxied(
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
    const res = await fetch(proxied(clean), { signal: AbortSignal.timeout(5000) });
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
      const res = await fetch(proxied('https://api.real-debrid.com/rest/v1/user'), {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return { ok: false, statusText: `Invalid token (HTTP ${res.status})` };
      const json = await res.json();
      return { ok: true, statusText: `Connected · ${json?.username || 'Active'} (${json?.type || 'premium'})` };
    }
    if (serviceId === 'torbox') {
      const res = await fetch(proxied('https://api.torbox.app/v1/api/user/me'), {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return { ok: false, statusText: `Invalid key (HTTP ${res.status})` };
      const json = await res.json();
      return { ok: true, statusText: `Connected · ${json?.data?.email || 'TorBox Active'}` };
    }
    if (serviceId === 'all_debrid') {
      const res = await fetch(
        proxied(`https://api.alldebrid.com/v4/user?agent=fluxhub&apikey=${encodeURIComponent(key)}`),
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
        proxied(`https://www.premiumize.me/api/account/info?apikey=${encodeURIComponent(key)}`),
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
      const res = await fetch(proxied(`${base}/Users/AuthenticateByName`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Emby-Authorization':
            'MediaBrowser Client="FluxHub Web", Device="Browser", DeviceId="fluxhub-web", Version="0.1.0"',
        },
        body: JSON.stringify({
          Username: conn.username.trim(),
          Pw: conn.password,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const token = data?.AccessToken ? String(data.AccessToken) : conn.password;
        return { ...conn, serverUrl: base, token, connected: true };
      }
    } catch {
      // Fallback to saving credentials if server is temporarily unreachable
    }
  }

  return {
    ...conn,
    serverUrl: base,
    token: conn.password || conn.token,
    connected: true,
  };
}

export async function fetchPersonalServerLibrary(conn: ServerConnection): Promise<MediaItem[]> {
  if (!conn.connected || !conn.serverUrl || !conn.token) return [];
  if (conn.type !== 'jellyfin' && conn.type !== 'emby') return [];

  const base = normalizeServerBase(conn.serverUrl);
  const label = conn.type === 'jellyfin' ? 'Jellyfin' : 'Emby';
  try {
    const res = await fetch(
      proxied(`${base}/Items?IncludeItemTypes=Movie,Series&Recursive=true&Fields=Overview&Limit=40`),
      {
        headers: {
          'X-Emby-Token': conn.token,
          Accept: 'application/json',
        },
      }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data?.Items) ? data.Items : [];
    return items
      .filter((it: Record<string, unknown>) => it.Id && it.Name)
      .map((it: Record<string, unknown>) => {
        const id = String(it.Id);
        const isSeries = String(it.Type || '').toLowerCase() === 'series';
        return {
          id: `${conn.type}-${id}`,
          title: String(it.Name),
          year: Number(it.ProductionYear) || 2024,
          isSeries,
          genres: [isSeries ? 'Series' : 'Movie'],
          rating: Number(it.CommunityRating) || 7.5,
          votes: 1000,
          runtimeMinutes: isSeries ? 45 : 110,
          synopsis: String(it.Overview || `${label} library item`),
          posterUrl: proxied(`${base}/Items/${id}/Images/Primary?maxWidth=400&api_key=${conn.token}`),
          backdropUrl: proxied(`${base}/Items/${id}/Images/Backdrop?maxWidth=1280&api_key=${conn.token}`),
          sourceName: label,
          qualityBadge: '1080p',
          streamUrl: !isSeries ? proxied(`${base}/Videos/${id}/stream?static=true&api_key=${conn.token}`) : undefined,
        } satisfies MediaItem;
      });
  } catch {
    return [];
  }
}

export async function fetchIptvVodItems(cfg: IptvConfig): Promise<IptvVodItem[]> {
  if (cfg.mode === 'm3u' && cfg.m3uUrl.trim()) {
    try {
      const res = await fetch(proxied(cfg.m3uUrl.trim()));
      if (!res.ok) return [];
      const text = await res.text();
      const lines = text.split(/\r?\n/);
      const items: IptvVodItem[] = [];
      let currentTitle = '';
      let currentGroup = 'VOD';
      let currentLogo: string | undefined;

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line.startsWith('#EXTINF:')) {
          const commaIdx = line.lastIndexOf(',');
          currentTitle = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : 'IPTV Stream';
          const grpMatch = line.match(/group-title="([^"]*)"/i);
          currentGroup = grpMatch?.[1] || 'VOD';
          const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
          currentLogo = logoMatch?.[1] || undefined;
        } else if (line.startsWith('http://') || line.startsWith('https://')) {
          const isSeries = /series|episode|s\d{2}/i.test(`${currentGroup} ${currentTitle}`);
          items.push({
            id: `iptv-${items.length}-${currentTitle.slice(0, 12)}`,
            title: currentTitle || `Stream ${items.length + 1}`,
            category: currentGroup,
            isSeries,
            posterUrl: currentLogo,
            streamUrl: line,
          });
          currentTitle = '';
          if (items.length >= 200) break;
        }
      }
      return items;
    } catch {
      return [];
    }
  }

  if (cfg.mode === 'xtream' && cfg.xtreamHost.trim() && cfg.xtreamUser.trim()) {
    const base = normalizeServerBase(cfg.xtreamHost);
    try {
      const res = await fetch(
        proxied(
          `${base}/player_api.php?username=${encodeURIComponent(cfg.xtreamUser)}&password=${encodeURIComponent(
            cfg.xtreamPass
          )}&action=get_vod_streams`
        )
      );
      if (!res.ok) return [];
      const arr = await res.json();
      if (!Array.isArray(arr)) return [];
      return arr.slice(0, 150).map((v: Record<string, unknown>, idx: number) => {
        const streamId = String(v.stream_id || idx);
        const ext = String(v.container_extension || 'mp4');
        return {
          id: `xtream-vod-${streamId}`,
          title: String(v.name || `VOD ${idx + 1}`),
          category: 'Movies',
          isSeries: false,
          posterUrl: v.stream_icon ? String(v.stream_icon) : undefined,
          streamUrl: `${base}/movie/${encodeURIComponent(cfg.xtreamUser)}/${encodeURIComponent(
            cfg.xtreamPass
          )}/${streamId}.${ext}`,
        };
      });
    } catch {
      return [];
    }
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
        url: item.streamUrl.startsWith('/api/proxy') ? item.streamUrl : proxied(item.streamUrl),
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
        const res = await fetch(proxied(ep.url), { signal: AbortSignal.timeout(4500) });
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
            url: proxied(rawUrl),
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
        // ignore failed resolver
      }
    }),
    (async () => {
      const start = performance.now();
      try {
        const q = encodeURIComponent(item.title.replace(/"/g, ''));
        const searchRes = await fetch(
          proxied(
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
          const metaRes = await fetch(proxied(`https://archive.org/metadata/${id}`), {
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
              url: proxied(rawUrl),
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

  // Also query connected personal Jellyfin / Emby servers
  for (const srv of Object.values(servers)) {
    if (!srv.connected || !srv.token || (srv.type !== 'jellyfin' && srv.type !== 'emby')) continue;
    const base = normalizeServerBase(srv.serverUrl);
    try {
      const res = await fetch(
        proxied(`${base}/Items?SearchTerm=${encodeURIComponent(item.title)}&Recursive=true&IncludeItemTypes=Movie,Episode&Limit=4`),
        { headers: { 'X-Emby-Token': srv.token } }
      );
      if (!res.ok) continue;
      const data = await res.json();
      const hits = Array.isArray(data?.Items) ? data.Items : [];
      for (const h of hits) {
        const hid = String(h.Id || '');
        if (!hid) continue;
        candidates.push({
          id: `${srv.type}-${hid}`,
          title: String(h.Name || item.title),
          url: proxied(`${base}/Videos/${hid}/stream?static=true&api_key=${srv.token}`),
          sourceName: srv.name,
          qualityLabel: '1080p',
          editionLabel: 'Personal Server',
          audioFormat: 'Direct Play',
          fileSizeLabel: 'LAN/HTTPS',
          latencyMs: 35,
          isHls: false,
        });
      }
    } catch {
      // ignore
    }
  }

  const qualityRank = { '4K': 0, '1080p': 1, '720p': 2, SD: 3 };
  return candidates.sort(
    (a, b) => qualityRank[a.qualityLabel] - qualityRank[b.qualityLabel] || a.latencyMs - b.latencyMs
  );
}
