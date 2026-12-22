import {
  DebridConfig,
  DebridServiceId,
  FloxProfile,
  IptvConfig,
  ReleaseNotification,
  ServerConnection,
  ServerType,
  SmtpConfig,
  StremioAddonConfig,
} from '../types';

// Config read from D:\FluxHub\FluxHub\app\google-services.json (project: my-streaming-apps-cloud)
const FIREBASE_API_KEY = 'AIzaSyDRQNzCNmPLCYGcYF9tptLIAbADYnHH49s';
const FIREBASE_PROJECT_ID = 'my-streaming-apps-cloud';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const RTDB_BASE = `https://${FIREBASE_PROJECT_ID}-default-rtdb.firebaseio.com`;

const MY_LIST_KEY = 'fluxhub_web_mylist_v1';
const SERVERS_KEY = 'fluxhub_web_servers_v1';
const IPTV_KEY = 'fluxhub_web_iptv_v1';
const ADDONS_KEY = 'fluxhub_web_stremio_addons_v1';
const DEBRID_KEY = 'fluxhub_web_debrid_v1';
const AUTH_KEY = 'fluxhub_web_fb_user_v1';

export interface FirebaseUser {
  uid: string;
  email: string;
  idToken: string;
}

const authListeners = new Set<(user: FirebaseUser | null) => void>();

export function loadLocalMyList(): string[] {
  try {
    const raw = localStorage.getItem(MY_LIST_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalMyList(ids: string[]) {
  try {
    localStorage.setItem(MY_LIST_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export function loadLocalServers(): Record<ServerType, ServerConnection> {
  const defaults: Record<ServerType, ServerConnection> = {
    silo: { type: 'silo', name: 'Silo', serverUrl: '', username: '', password: '', connected: false },
    jellyfin: { type: 'jellyfin', name: 'Jellyfin', serverUrl: '', username: '', password: '', connected: false },
    emby: { type: 'emby', name: 'Emby', serverUrl: '', username: '', password: '', connected: false },
    webdav: { type: 'webdav', name: 'WebDAV', serverUrl: '', username: '', password: '', connected: false },
  };
  try {
    const raw = localStorage.getItem(SERVERS_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<Record<ServerType, ServerConnection>>) };
  } catch {
    return defaults;
  }
}

export function saveLocalServers(servers: Record<ServerType, ServerConnection>) {
  try {
    localStorage.setItem(SERVERS_KEY, JSON.stringify(servers));
  } catch {
    // ignore
  }
}

export function loadLocalIptv(): IptvConfig {
  try {
    const raw = localStorage.getItem(IPTV_KEY);
    if (raw) return JSON.parse(raw) as IptvConfig;
  } catch {
    // ignore
  }
  return { mode: 'm3u', m3uUrl: '', xtreamHost: '', xtreamUser: '', xtreamPass: '' };
}

export function saveLocalIptv(cfg: IptvConfig) {
  try {
    localStorage.setItem(IPTV_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function loadLocalStremioAddons(): StremioAddonConfig[] {
  try {
    const raw = localStorage.getItem(ADDONS_KEY);
    if (raw) return JSON.parse(raw) as StremioAddonConfig[];
  } catch {
    // ignore
  }
  return [];
}

export function saveLocalStremioAddons(addons: StremioAddonConfig[]) {
  try {
    localStorage.setItem(ADDONS_KEY, JSON.stringify(addons));
  } catch {
    // ignore
  }
}

export function defaultDebridMap(): Record<DebridServiceId, DebridConfig> {
  return {
    real_debrid: { id: 'real_debrid', name: 'Real-Debrid', apiKey: '', enabled: false },
    torbox: { id: 'torbox', name: 'TorBox', apiKey: '', enabled: false },
    all_debrid: { id: 'all_debrid', name: 'AllDebrid', apiKey: '', enabled: false },
    premiumize: { id: 'premiumize', name: 'Premiumize', apiKey: '', enabled: false },
    easynews: { id: 'easynews', name: 'Easynews / Usenet', apiKey: '', enabled: false },
  };
}

export function loadLocalDebrid(): Record<DebridServiceId, DebridConfig> {
  const defaults = defaultDebridMap();
  try {
    const raw = localStorage.getItem(DEBRID_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<Record<DebridServiceId, DebridConfig>>) };
  } catch {
    return defaults;
  }
}

export function saveLocalDebrid(debrid: Record<DebridServiceId, DebridConfig>) {
  try {
    localStorage.setItem(DEBRID_KEY, JSON.stringify(debrid));
  } catch {
    // ignore
  }
}

function getStoredUser(): FirebaseUser | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    return raw ? (JSON.parse(raw) as FirebaseUser) : null;
  } catch {
    return null;
  }
}

function setStoredUser(user: FirebaseUser | null) {
  try {
    if (user) localStorage.setItem(AUTH_KEY, JSON.stringify(user));
    else localStorage.removeItem(AUTH_KEY);
  } catch {
    // ignore
  }
  authListeners.forEach((cb) => cb(user));
}

export function observeAuth(cb: (user: FirebaseUser | null) => void): () => void {
  authListeners.add(cb);
  cb(getStoredUser());
  return () => {
    authListeners.delete(cb);
  };
}

export async function firebaseSignIn(email: string, password: string): Promise<FirebaseUser> {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password, returnSecureToken: true }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'Sign-in failed');
  }
  const user: FirebaseUser = {
    uid: String(data.localId),
    email: String(data.email || email.trim()),
    idToken: String(data.idToken),
  };
  setStoredUser(user);
  return user;
}

export async function firebaseSignUp(email: string, password: string): Promise<FirebaseUser> {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password, returnSecureToken: true }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || 'Account creation failed');
  }
  const user: FirebaseUser = {
    uid: String(data.localId),
    email: String(data.email || email.trim()),
    idToken: String(data.idToken),
  };
  setStoredUser(user);
  return user;
}

export async function firebaseSignOut(): Promise<void> {
  setStoredUser(null);
}

/**
 * Exports master config JSON matching Android ConfigStorage.kt (schemaVersion 1).
 */
export function exportMasterConfigJson(
  servers: Record<ServerType, ServerConnection>,
  iptv: IptvConfig,
  addons: StremioAddonConfig[],
  debrid: Record<DebridServiceId, DebridConfig>
): string {
  const providers: Array<Record<string, unknown>> = [];
  const secrets: Record<string, string> = {};

  const serverMap: Array<[ServerType, string, string]> = [
    ['jellyfin', 'jellyfin-1', 'JELLYFIN'],
    ['emby', 'emby-1', 'EMBY'],
    ['silo', 'silo-1', 'SILO'],
    ['webdav', 'webdav-1', 'WEBDAV'],
  ];

  for (const [key, id, androidType] of serverMap) {
    const s = servers[key];
    if (s.serverUrl) {
      providers.push({
        id,
        name: s.name,
        type: androidType,
        baseUrl: s.serverUrl,
        enabled: s.connected,
        statusText: s.connected ? 'Configured' : 'Saved',
      });
      if (s.token || s.password) {
        secrets[id] = s.token || `${s.username}:${s.password}`;
      }
    }
  }

  const debridIdMap: Record<DebridServiceId, [string, string]> = {
    real_debrid: ['rd-1', 'REAL_DEBRID'],
    torbox: ['tb-1', 'TORBOX'],
    all_debrid: ['ad-1', 'ALL_DEBRID'],
    premiumize: ['pm-1', 'PREMIUMIZE'],
    easynews: ['en-1', 'EASYNEWS'],
  };

  for (const d of Object.values(debrid)) {
    const [androidId, androidType] = debridIdMap[d.id];
    if (d.apiKey) {
      providers.push({
        id: androidId,
        name: d.name,
        type: androidType,
        baseUrl: 'https://api.debrid.local',
        enabled: d.enabled,
        statusText: d.statusText || 'Configured',
      });
      secrets[androidId] = d.apiKey;
    }
  }

  for (const addon of addons) {
    providers.push({
      id: addon.id,
      name: addon.name,
      type: 'STREMIO_ADDON',
      baseUrl: addon.manifestUrl,
      enabled: addon.enabled,
      statusText: addon.version || 'Manifest',
    });
  }

  if (iptv.m3uUrl) {
    secrets['iptv_m3u_url'] = iptv.m3uUrl;
  }
  if (iptv.xtreamHost) {
    secrets['xtream_host'] = iptv.xtreamHost;
    secrets['xtream_user'] = iptv.xtreamUser;
    secrets['xtream_pass'] = iptv.xtreamPass;
  }
  if (iptv.epgUrl) {
    secrets['iptv_epg_url'] = iptv.epgUrl;
  }

  return JSON.stringify(
    {
      schemaVersion: 1,
      profileId: 'default',
      updatedAtMs: Date.now(),
      providers,
      secrets,
    },
    null,
    2
  );
}

export function importMasterConfigJson(
  rawJson: string,
  currentServers: Record<ServerType, ServerConnection>,
  currentIptv: IptvConfig,
  currentAddons: StremioAddonConfig[],
  currentDebrid: Record<DebridServiceId, DebridConfig>
): {
  servers: Record<ServerType, ServerConnection>;
  iptv: IptvConfig;
  addons: StremioAddonConfig[];
  debrid: Record<DebridServiceId, DebridConfig>;
  importedCount: number;
} {
  const parsed = JSON.parse(rawJson) as {
    providers?: Array<Record<string, unknown>>;
    secrets?: Record<string, string>;
  };
  const providers = Array.isArray(parsed.providers) ? parsed.providers : [];
  const secrets = parsed.secrets || {};

  const nextServers = { ...currentServers };
  const nextDebrid = { ...currentDebrid };
  const nextAddons = [...currentAddons];
  const nextIptv = { ...currentIptv };
  let count = 0;

  for (const p of providers) {
    const id = String(p.id || '');
    const type = String(p.type || '').toUpperCase();
    const baseUrl = String(p.baseUrl || '');
    const enabled = Boolean(p.enabled ?? true);
    const secret = secrets[id] || '';

    if (type === 'JELLYFIN' || type === 'EMBY' || type === 'SILO' || type === 'WEBDAV') {
      const sType = type.toLowerCase() as ServerType;
      const [u, pw] = secret.includes(':') ? secret.split(':', 2) : ['', secret];
      nextServers[sType] = {
        ...nextServers[sType],
        type: sType,
        name: String(p.name || nextServers[sType].name),
        serverUrl: baseUrl,
        username: u,
        password: pw,
        token: secret || undefined,
        connected: Boolean(baseUrl) && !baseUrl.includes('.example.internal'),
      };
      count++;
    } else if (type === 'STREMIO_ADDON' && baseUrl) {
      if (!nextAddons.some((a) => a.manifestUrl === baseUrl)) {
        nextAddons.push({
          id: id || `addon-${Date.now()}`,
          name: String(p.name || 'Stremio Addon'),
          manifestUrl: baseUrl,
          enabled,
        });
        count++;
      }
    } else if (type === 'REAL_DEBRID' || type === 'TORBOX' || type === 'ALL_DEBRID' || type === 'PREMIUMIZE' || type === 'EASYNEWS') {
      const dMap: Record<string, DebridServiceId> = {
        REAL_DEBRID: 'real_debrid',
        TORBOX: 'torbox',
        ALL_DEBRID: 'all_debrid',
        PREMIUMIZE: 'premiumize',
        EASYNEWS: 'easynews',
      };
      const dId = dMap[type];
      if (dId && secret) {
        nextDebrid[dId] = { ...nextDebrid[dId], apiKey: secret, enabled };
        count++;
      }
    }
  }

  if (secrets['iptv_m3u_url']) {
    nextIptv.mode = 'm3u';
    nextIptv.m3uUrl = secrets['iptv_m3u_url'];
    count++;
  }
  if (secrets['xtream_host']) {
    nextIptv.mode = 'xtream';
    nextIptv.xtreamHost = secrets['xtream_host'];
    nextIptv.xtreamUser = secrets['xtream_user'] || '';
    nextIptv.xtreamPass = secrets['xtream_pass'] || '';
    count++;
  }
  if (secrets['iptv_epg_url']) {
    nextIptv.epgUrl = secrets['iptv_epg_url'];
  }

  return { servers: nextServers, iptv: nextIptv, addons: nextAddons, debrid: nextDebrid, importedCount: count };
}

function toFirestoreValue(val: unknown): Record<string, unknown> {
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'number') return { integerValue: String(Math.round(val)) };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFirestoreValue) } };
  if (val && typeof val === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}

function fromFirestoreValue(v: Record<string, unknown> | undefined): unknown {
  if (!v) return undefined;
  if ('stringValue' in v) return String(v.stringValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('arrayValue' in v) {
    const vals = (v.arrayValue as { values?: Array<Record<string, unknown>> })?.values || [];
    return vals.map(fromFirestoreValue);
  }
  if ('mapValue' in v) {
    const fields = (v.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(val);
    }
    return out;
  }
  return undefined;
}

export async function syncWithFirebase(
  user: FirebaseUser,
  localMyList: string[],
  localServers: Record<ServerType, ServerConnection>,
  localIptv: IptvConfig,
  localAddons: StremioAddonConfig[],
  localDebrid: Record<DebridServiceId, DebridConfig>
): Promise<{
  myList: string[];
  servers: Record<ServerType, ServerConnection>;
  iptv: IptvConfig;
  addons: StremioAddonConfig[];
  debrid: Record<DebridServiceId, DebridConfig>;
}> {
  let mergedList = [...localMyList];
  let mergedServers = { ...localServers };
  let mergedIptv = { ...localIptv };
  let mergedAddons = [...localAddons];
  let mergedDebrid = { ...localDebrid };

  try {
    const headers = { Authorization: `Bearer ${user.idToken}` };
    const [appRes, sharedRes] = await Promise.all([
      fetch(`${FIRESTORE_BASE}/users/${user.uid}/apps/fluxhub`, { headers }),
      fetch(`${FIRESTORE_BASE}/users/${user.uid}/shared_connections/default`, { headers }),
    ]);

    if (appRes.ok) {
      const appJson = await appRes.json();
      const remoteList = fromFirestoreValue(appJson?.fields?.myListIds);
      if (Array.isArray(remoteList)) {
        mergedList = Array.from(new Set([...remoteList.map(String), ...localMyList]));
      }
    }

    if (sharedRes.ok) {
      const sharedJson = await sharedRes.json();
      const masterRaw = fromFirestoreValue(sharedJson?.fields?.masterConfigJson);
      if (typeof masterRaw === 'string' && masterRaw.trim().startsWith('{')) {
        const imported = importMasterConfigJson(masterRaw, mergedServers, mergedIptv, mergedAddons, mergedDebrid);
        mergedServers = imported.servers;
        mergedIptv = imported.iptv;
        mergedAddons = imported.addons;
        mergedDebrid = imported.debrid;
      }

      const mediaServers = fromFirestoreValue(sharedJson?.fields?.mediaServers);
      if (Array.isArray(mediaServers)) {
        for (const ms of mediaServers as Array<Record<string, unknown>>) {
          const t = String(ms.type || '').toLowerCase() as ServerType;
          if (t in mergedServers && !mergedServers[t].connected && ms.hostUrl) {
            mergedServers[t] = {
              type: t,
              name: String(ms.name || mergedServers[t].name),
              serverUrl: String(ms.hostUrl || ''),
              username: String(ms.username || ''),
              password: String(ms.password || ''),
              token: ms.apiKey ? String(ms.apiKey) : undefined,
              connected: Boolean(ms.hostUrl),
            };
          }
        }
      }
    }
  } catch {
    // Keep local offline cache
  }

  saveLocalMyList(mergedList);
  saveLocalServers(mergedServers);
  saveLocalIptv(mergedIptv);
  saveLocalStremioAddons(mergedAddons);
  saveLocalDebrid(mergedDebrid);

  await pushToFirebase(user, mergedList, mergedServers, mergedIptv, mergedAddons, mergedDebrid).catch(() => undefined);
  return {
    myList: mergedList,
    servers: mergedServers,
    iptv: mergedIptv,
    addons: mergedAddons,
    debrid: mergedDebrid,
  };
}

export async function pushToFirebase(
  user: FirebaseUser,
  myList: string[],
  servers: Record<ServerType, ServerConnection>,
  iptv: IptvConfig,
  addons: StremioAddonConfig[],
  debrid: Record<DebridServiceId, DebridConfig>
): Promise<void> {
  const mediaServers = Object.values(servers)
    .filter((s) => s.connected && s.serverUrl)
    .map((s) => ({
      name: s.name,
      type: s.type,
      hostUrl: s.serverUrl,
      username: s.username,
      password: s.password,
      apiKey: s.token || '',
    }));

  const iptvPlaylists =
    iptv.m3uUrl || iptv.xtreamHost
      ? [
          {
            name: 'FluxHub IPTV',
            mode: iptv.mode,
            m3uUrl: iptv.m3uUrl,
            xtreamHost: iptv.xtreamHost,
            xtreamUsername: iptv.xtreamUser,
            xtreamPassword: iptv.xtreamPass,
            epgUrl: iptv.epgUrl || '',
          },
        ]
      : [];

  const debridMap = {
    realDebridApiKey: debrid.real_debrid.apiKey || '',
    torboxApiKey: debrid.torbox.apiKey || '',
    allDebridApiKey: debrid.all_debrid.apiKey || '',
    premiumizeApiKey: debrid.premiumize.apiKey || '',
  };

  const masterConfigJson = exportMasterConfigJson(servers, iptv, addons, debrid);

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${user.idToken}`,
  };

  await Promise.all([
    fetch(`${FIRESTORE_BASE}/users/${user.uid}/apps/fluxhub`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        fields: {
          myListIds: toFirestoreValue(myList),
          updatedAt: toFirestoreValue(Date.now()),
        },
      }),
    }),
    fetch(`${FIRESTORE_BASE}/users/${user.uid}/shared_connections/default`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        fields: {
          mediaServers: toFirestoreValue(mediaServers),
          iptvPlaylists: toFirestoreValue(iptvPlaylists),
          debrid: toFirestoreValue(debridMap),
          masterConfigJson: toFirestoreValue(masterConfigJson),
          updatedAt: toFirestoreValue(Date.now()),
        },
      }),
    }),
  ]);
}

export interface TvTransferPayload {
  profiles: FloxProfile[];
  activeProfileId: string;
  servers: Record<ServerType, ServerConnection>;
  iptv: IptvConfig;
  stremioAddons: StremioAddonConfig[];
  debridConfigs: Record<DebridServiceId, DebridConfig>;
  watchlistIds: string[];
  syncId?: string;
  smtp?: SmtpConfig;
  downloaderCode?: string;
}

let cachedAnonToken: { token: string; expiresAt: number } | null = null;

async function ensureFirebaseAuthToken(): Promise<string | null> {
  const stored = getStoredUser();
  if (stored?.idToken) return stored.idToken;
  if (cachedAnonToken && Date.now() < cachedAnonToken.expiresAt) {
    return cachedAnonToken.token;
  }
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ returnSecureToken: true }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { idToken?: string; expiresIn?: string };
    if (data.idToken) {
      const ttlMs = (Number(data.expiresIn) || 3600) * 1000;
      cachedAnonToken = { token: data.idToken, expiresAt: Date.now() + ttlMs - 60_000 };
      return data.idToken;
    }
  } catch {
    // ignore anonymous auth fallback failure
  }
  return null;
}

export async function createTvTransferSession(): Promise<string> {
  const pin6 = Math.floor(100000 + Math.random() * 900000).toString();
  const token = await ensureFirebaseAuthToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const fsRes = await fetch(`${FIRESTORE_BASE}/tv_transfer/${pin6}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      fields: {
        status: toFirestoreValue('waiting'),
        createdAt: toFirestoreValue(Date.now()),
      },
    }),
  });
  if (fsRes.status === 403 || fsRes.status === 401) {
    throw new Error('Sign in under Settings → Account to authorize TV transfer (HTTP ' + fsRes.status + ').');
  }
  if (!fsRes.ok) {
    throw new Error(`Unable to initialize TV transfer code (HTTP ${fsRes.status})`);
  }
  return pin6;
}

export function subscribeTvTransferSession(
  pin6: string,
  onReady: (payload: TvTransferPayload) => void
): () => void {
  let closed = false;
  let handled = false;

  const cleanup = () => {
    closed = true;
    window.clearInterval(pollTimer);
  };

  const pollTimer = window.setInterval(async () => {
    if (closed || handled) return;
    try {
      const token = await ensureFirebaseAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${FIRESTORE_BASE}/tv_transfer/${encodeURIComponent(pin6)}`, {
        headers,
      });
      if (!res.ok) return;
      const doc = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
      const status = fromFirestoreValue(doc?.fields?.status);
      const payloadRaw = fromFirestoreValue(doc?.fields?.payloadJson);
      if (status === 'ready' && typeof payloadRaw === 'string') {
        const parsed = JSON.parse(payloadRaw) as TvTransferPayload;
        handled = true;
        // Delete tv_transfer/{pin6} immediately for security
        fetch(`${FIRESTORE_BASE}/tv_transfer/${encodeURIComponent(pin6)}`, {
          method: 'DELETE',
          headers,
        }).catch(() => undefined);
        onReady(parsed);
        cleanup();
      }
    } catch {
      // retry next tick
    }
  }, 2000);

  return cleanup;
}

export async function sendTvTransferPayload(
  pin6: string,
  payload: TvTransferPayload
): Promise<void> {
  const cleanPin = pin6.replace(/\D/g, '').slice(0, 6);
  if (cleanPin.length !== 6) {
    throw new Error('Enter the exact 6-digit code shown on your TV.');
  }

  const token = await ensureFirebaseAuthToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${FIRESTORE_BASE}/tv_transfer/${encodeURIComponent(cleanPin)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      fields: {
        status: toFirestoreValue('ready'),
        payloadJson: toFirestoreValue(JSON.stringify(payload)),
        sentAt: toFirestoreValue(Date.now()),
      },
    }),
  });
  if (res.status === 403 || res.status === 401) {
    throw new Error('Sign in under Settings → Account to authorize TV transfer (HTTP ' + res.status + ').');
  }
  if (!res.ok) {
    throw new Error(`Failed to send setup to TV (HTTP ${res.status})`);
  }
}

export async function pushUserVault(params: {
  user: FirebaseUser;
  profiles: FloxProfile[];
  activeProfileId: string;
  servers: Record<ServerType, ServerConnection>;
  iptv: IptvConfig;
  addons: StremioAddonConfig[];
  debrid: Record<DebridServiceId, DebridConfig>;
}): Promise<string> {
  const nowStr = new Date().toLocaleTimeString();
  const masterConfigJson = exportMasterConfigJson(
    params.servers,
    params.iptv,
    params.addons,
    params.debrid
  );
  const res = await fetch(`${FIRESTORE_BASE}/users/${params.user.uid}/vault/default`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.user.idToken}`,
    },
    body: JSON.stringify({
      fields: {
        profilesJson: toFirestoreValue(JSON.stringify(params.profiles)),
        activeProfileId: toFirestoreValue(params.activeProfileId),
        masterConfigJson: toFirestoreValue(masterConfigJson),
        updatedAt: toFirestoreValue(Date.now()),
      },
    }),
  });
  if (res.status === 401) {
    throw new Error('Session expired (HTTP 401). Please Sign In again.');
  }
  if (!res.ok) {
    throw new Error(`Push to Cloud failed (HTTP ${res.status})`);
  }
  localStorage.setItem(LAST_PUSHED_KEY, nowStr);
  return nowStr;
}

export interface VaultSummary {
  profileCount: number;
  serverCount: number;
  addonCount: number;
  debridCount: number;
  hasIptv: boolean;
  hasConfigData: boolean;
  isEmpty: boolean;
}

export function summarizeVaultData(params: {
  profiles?: FloxProfile[];
  servers: Record<ServerType, ServerConnection>;
  iptv: IptvConfig;
  addons: StremioAddonConfig[];
  debrid: Record<DebridServiceId, DebridConfig>;
}): VaultSummary {
  const profileCount = Array.isArray(params.profiles) ? params.profiles.length : 0;
  const serverCount = Object.values(params.servers).filter((s) => Boolean(s.serverUrl?.trim())).length;
  const addonCount = params.addons.length;
  const debridCount = Object.values(params.debrid).filter((d) => Boolean(d.apiKey?.trim())).length;
  const hasIptv = Boolean(params.iptv.m3uUrl?.trim() || params.iptv.xtreamHost?.trim());
  const hasConfigData = serverCount + addonCount + debridCount + (hasIptv ? 1 : 0) > 0;
  const isEmpty = profileCount === 0 && !hasConfigData;
  return {
    profileCount,
    serverCount,
    addonCount,
    debridCount,
    hasIptv,
    hasConfigData,
    isEmpty,
  };
}

export function formatVaultCounts(summary: VaultSummary): string {
  const parts: string[] = [];
  if (summary.profileCount > 0) {
    parts.push(`${summary.profileCount} ${summary.profileCount === 1 ? 'profile' : 'profiles'}`);
  }
  if (summary.serverCount > 0) {
    parts.push(`${summary.serverCount} ${summary.serverCount === 1 ? 'server' : 'servers'}`);
  }
  if (summary.hasIptv) {
    parts.push('IPTV');
  }
  if (summary.addonCount > 0) {
    parts.push(`${summary.addonCount} ${summary.addonCount === 1 ? 'add-on' : 'add-ons'}`);
  }
  if (summary.debridCount > 0) {
    parts.push(`${summary.debridCount} Debrid ${summary.debridCount === 1 ? 'key' : 'keys'}`);
  }
  return parts.length > 0 ? parts.join(', ') : '0 items';
}

function emptyServerMap(): Record<ServerType, ServerConnection> {
  return {
    emby: { type: 'emby', name: 'Emby', serverUrl: '', username: '', password: '', connected: false },
    jellyfin: { type: 'jellyfin', name: 'Jellyfin', serverUrl: '', username: '', password: '', connected: false },
    silo: { type: 'silo', name: 'Silo', serverUrl: '', username: '', password: '', connected: false },
    webdav: { type: 'webdav', name: 'WebDAV', serverUrl: '', username: '', password: '', connected: false },
  };
}

function emptyIptvConfig(): IptvConfig {
  return { mode: 'm3u', m3uUrl: '', xtreamHost: '', xtreamUser: '', xtreamPass: '', epgUrl: '' };
}

function emptyDebridMap(): Record<DebridServiceId, DebridConfig> {
  return {
    real_debrid: { id: 'real_debrid', name: 'Real-Debrid', apiKey: '', enabled: false },
    torbox: { id: 'torbox', name: 'TorBox', apiKey: '', enabled: false },
    all_debrid: { id: 'all_debrid', name: 'AllDebrid', apiKey: '', enabled: false },
    premiumize: { id: 'premiumize', name: 'Premiumize', apiKey: '', enabled: false },
    easynews: { id: 'easynews', name: 'Easynews', apiKey: '', enabled: false },
  };
}

export async function peekUserVaultSummary(
  user: FirebaseUser
): Promise<VaultSummary & { exists: boolean }> {
  const res = await fetch(`${FIRESTORE_BASE}/users/${user.uid}/vault/default`, {
    headers: {
      Authorization: `Bearer ${user.idToken}`,
    },
  });
  if (res.status === 401) {
    throw new Error('Session expired (HTTP 401). Please Sign In again.');
  }
  if (res.status === 404) {
    return {
      exists: false,
      profileCount: 0,
      serverCount: 0,
      addonCount: 0,
      debridCount: 0,
      hasIptv: false,
      hasConfigData: false,
      isEmpty: true,
    };
  }
  if (!res.ok) {
    throw new Error(`Cloud vault check failed (HTTP ${res.status})`);
  }
  const doc = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  const fields = doc.fields || {};
  const masterJson = String(fromFirestoreValue(fields.masterConfigJson) || '');
  const profilesRaw = String(fromFirestoreValue(fields.profilesJson) || '');
  let profiles: FloxProfile[] | undefined;
  if (profilesRaw) {
    try {
      profiles = JSON.parse(profilesRaw) as FloxProfile[];
    } catch {
      profiles = undefined;
    }
  }
  const parsed = masterJson
    ? importMasterConfigJson(masterJson, emptyServerMap(), emptyIptvConfig(), [], emptyDebridMap())
    : { servers: emptyServerMap(), iptv: emptyIptvConfig(), addons: [], debrid: emptyDebridMap() };
  const summary = summarizeVaultData({
    profiles,
    servers: parsed.servers,
    iptv: parsed.iptv,
    addons: parsed.addons,
    debrid: parsed.debrid,
  });
  return { exists: true, ...summary };
}

export async function pullUserVault(params: {
  user: FirebaseUser;
  currentServers: Record<ServerType, ServerConnection>;
  currentIptv: IptvConfig;
  currentAddons: StremioAddonConfig[];
  currentDebrid: Record<DebridServiceId, DebridConfig>;
}): Promise<{
  profiles?: FloxProfile[];
  activeProfileId?: string;
  servers: Record<ServerType, ServerConnection>;
  iptv: IptvConfig;
  addons: StremioAddonConfig[];
  debrid: Record<DebridServiceId, DebridConfig>;
  pulledAt: string;
  isEmpty: boolean;
  summary: VaultSummary;
}> {
  const res = await fetch(`${FIRESTORE_BASE}/users/${params.user.uid}/vault/default`, {
    headers: {
      Authorization: `Bearer ${params.user.idToken}`,
    },
  });
  if (res.status === 401) {
    throw new Error('Session expired (HTTP 401). Please Sign In again.');
  }
  if (res.status === 404) {
    const emptySummary: VaultSummary = {
      profileCount: 0,
      serverCount: 0,
      addonCount: 0,
      debridCount: 0,
      hasIptv: false,
      hasConfigData: false,
      isEmpty: true,
    };
    return {
      servers: params.currentServers,
      iptv: params.currentIptv,
      addons: params.currentAddons,
      debrid: params.currentDebrid,
      pulledAt: getLastPulledLabel(),
      isEmpty: true,
      summary: emptySummary,
    };
  }
  if (!res.ok) {
    throw new Error(`Pull from Cloud failed (HTTP ${res.status})`);
  }
  const doc = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  const fields = doc.fields || {};
  const masterJson = String(fromFirestoreValue(fields.masterConfigJson) || '');
  const profilesRaw = String(fromFirestoreValue(fields.profilesJson) || '');
  const activeId = String(fromFirestoreValue(fields.activeProfileId) || '');
  let profiles: FloxProfile[] | undefined;
  if (profilesRaw) {
    try {
      profiles = JSON.parse(profilesRaw) as FloxProfile[];
    } catch {
      // ignore malformed profiles JSON
    }
  }
  const remoteParsed = masterJson
    ? importMasterConfigJson(masterJson, emptyServerMap(), emptyIptvConfig(), [], emptyDebridMap())
    : { servers: emptyServerMap(), iptv: emptyIptvConfig(), addons: [], debrid: emptyDebridMap() };
  const summary = summarizeVaultData({
    profiles,
    servers: remoteParsed.servers,
    iptv: remoteParsed.iptv,
    addons: remoteParsed.addons,
    debrid: remoteParsed.debrid,
  });
  if (summary.isEmpty) {
    return {
      servers: params.currentServers,
      iptv: params.currentIptv,
      addons: params.currentAddons,
      debrid: params.currentDebrid,
      pulledAt: getLastPulledLabel(),
      isEmpty: true,
      summary,
    };
  }
  const imported = masterJson
    ? importMasterConfigJson(
        masterJson,
        params.currentServers,
        params.currentIptv,
        params.currentAddons,
        params.currentDebrid
      )
    : {
        servers: params.currentServers,
        iptv: params.currentIptv,
        addons: params.currentAddons,
        debrid: params.currentDebrid,
      };
  const nowStr = new Date().toLocaleTimeString();
  localStorage.setItem(LAST_PULLED_KEY, nowStr);
  return {
    profiles,
    activeProfileId: activeId || undefined,
    servers: imported.servers,
    iptv: imported.iptv,
    addons: imported.addons,
    debrid: imported.debrid,
    pulledAt: nowStr,
    isEmpty: false,
    summary,
  };
}

export async function pushPairingSessionToTv(pin: string, masterConfigJson: string): Promise<void> {
  const cleanPin = pin.trim().toUpperCase();
  if (!cleanPin) throw new Error('Enter the TV pairing code.');

  const payload = {
    app: 'fluxhub',
    masterConfigJson,
    pushedAt: Date.now(),
  };

  const [rtdbRes, fsRes] = await Promise.allSettled([
    fetch(`${RTDB_BASE}/link_sessions/${encodeURIComponent(cleanPin)}.json`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
    fetch(`${FIRESTORE_BASE}/link_sessions/${encodeURIComponent(cleanPin)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          app: toFirestoreValue('fluxhub'),
          masterConfigJson: toFirestoreValue(masterConfigJson),
          pushedAt: toFirestoreValue(Date.now()),
        },
      }),
    }),
  ]);

  const rtdbOk = rtdbRes.status === 'fulfilled' && rtdbRes.value.ok;
  const fsOk = fsRes.status === 'fulfilled' && fsRes.value.ok;
  if (!rtdbOk && !fsOk) {
    throw new Error('Could not reach pairing session. Verify the code and connection.');
  }
}

export async function createWebPairingSession(
  masterConfigJson: string,
  preferredPin?: string
): Promise<string> {
  const pin = preferredPin?.trim().toUpperCase() || Math.floor(100000 + Math.random() * 900000).toString();
  await Promise.allSettled([
    fetch(`${RTDB_BASE}/link_sessions/${encodeURIComponent(pin)}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app: 'fluxhub-web', masterConfigJson, createdAt: Date.now() }),
    }),
    fetch(`${FIRESTORE_BASE}/link_sessions/${encodeURIComponent(pin)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          app: toFirestoreValue('fluxhub-web'),
          masterConfigJson: toFirestoreValue(masterConfigJson),
          createdAt: toFirestoreValue(Date.now()),
        },
      }),
    }),
  ]);
  return pin;
}

export async function pullPairingSession(pin: string): Promise<string | null> {
  const cleanPin = pin.trim().toUpperCase();
  if (!cleanPin) return null;
  try {
    const rtdbRes = await fetch(`${RTDB_BASE}/link_sessions/${encodeURIComponent(cleanPin)}.json`);
    if (rtdbRes.ok) {
      const data = await rtdbRes.json();
      if (data?.masterConfigJson) return String(data.masterConfigJson);
    }
  } catch {
    // try firestore
  }
  try {
    const fsRes = await fetch(`${FIRESTORE_BASE}/link_sessions/${encodeURIComponent(cleanPin)}`);
    if (fsRes.ok) {
      const data = await fsRes.json();
      const val = fromFirestoreValue(data?.fields?.masterConfigJson);
      if (typeof val === 'string') return val;
    }
  } catch {
    // ignore
  }
  return null;
}

const SYNC_ID_KEY = 'fluxhub_web_cloud_sync_id_v1';
const LAST_PUSHED_KEY = 'fluxhub_web_last_pushed_v1';
const LAST_PULLED_KEY = 'fluxhub_web_last_pulled_v1';
const SMTP_KEY = 'fluxhub_web_smtp_v1';
const DOWNLOADER_CODE_KEY = 'fluxhub_web_downloader_code_v1';

export function loadLocalDownloaderCode(): string {
  return localStorage.getItem(DOWNLOADER_CODE_KEY) || '';
}

export function saveLocalDownloaderCode(code: string) {
  localStorage.setItem(DOWNLOADER_CODE_KEY, code.trim());
}
const LAST_SEEN_VERSION_KEY = 'fluxhub_web_last_seen_version_v1';

export function getCloudSyncId(): string {
  return localStorage.getItem(SYNC_ID_KEY) || '';
}

export function setCloudSyncId(id: string) {
  localStorage.setItem(SYNC_ID_KEY, id.trim().toUpperCase());
}

export function generateNewCloudSyncId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'FH-';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  setCloudSyncId(code);
  return code;
}

export function getLastPushedLabel(): string {
  return localStorage.getItem(LAST_PUSHED_KEY) || 'Never';
}

export function getLastPulledLabel(): string {
  return localStorage.getItem(LAST_PULLED_KEY) || 'Never';
}

export function loadLocalSmtp(): SmtpConfig {
  try {
    const raw = localStorage.getItem(SMTP_KEY);
    if (raw) return JSON.parse(raw) as SmtpConfig;
  } catch {
    // ignore
  }
  return {
    host: '',
    port: 587,
    username: '',
    password: '',
    sender: '',
    recipient: '',
    relayUrl: 'https://flox-smtp-relay.workers.dev/send-otp',
  };
}

export function saveLocalSmtp(cfg: SmtpConfig) {
  try {
    localStorage.setItem(SMTP_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export async function sendTestSmtpEmail(cfg: SmtpConfig): Promise<{ ok: boolean; message: string }> {
  const targetEmail = cfg.recipient.trim() || cfg.sender.trim();
  if (!targetEmail) {
    return { ok: false, message: 'Enter a Recipient Email address first.' };
  }
  const relay = cfg.relayUrl.trim() || 'https://flox-smtp-relay.workers.dev/send-otp';
  try {
    const res = await fetch(relay, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: targetEmail,
        app: 'FluxHub',
        subject: 'FluxHub SMTP Test Notification',
        message: 'Your FluxHub SMTP / Release notification hook is active.',
        smtpHost: cfg.host,
        smtpPort: cfg.port,
        smtpUser: cfg.username,
      }),
    });
    if (res.ok) {
      return { ok: true, message: `Test notification sent to ${targetEmail}.` };
    }
    return { ok: false, message: `SMTP relay returned HTTP ${res.status}. Settings saved locally.` };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? `SMTP relay unreachable (${e.message}). Settings saved.` : 'Relay unreachable.',
    };
  }
}

export async function pushCloudSyncVault(params: {
  syncId: string;
  profiles: FloxProfile[];
  activeProfileId: string;
  servers: Record<ServerType, ServerConnection>;
  iptv: IptvConfig;
  addons: StremioAddonConfig[];
  debrid: Record<DebridServiceId, DebridConfig>;
  smtp: SmtpConfig;
  firebaseUser?: FirebaseUser | null;
}): Promise<string> {
  const cleanId = params.syncId.trim().toUpperCase();
  if (!cleanId) throw new Error('Generate or enter a Cloud Sync ID first.');

  const nowStr = new Date().toLocaleTimeString();
  const masterConfigJson = exportMasterConfigJson(
    params.servers,
    params.iptv,
    params.addons,
    params.debrid
  );
  const profilesJson = JSON.stringify(params.profiles);
  const smtpJson = JSON.stringify(params.smtp);
  const downloaderCode = loadLocalDownloaderCode();

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.firebaseUser?.idToken) {
    headers['Authorization'] = `Bearer ${params.firebaseUser.idToken}`;
  }

  const res = await fetch(`${FIRESTORE_BASE}/cloud_sync_vaults/${encodeURIComponent(cleanId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      fields: {
        syncId: toFirestoreValue(cleanId),
        app: toFirestoreValue('fluxhub'),
        activeProfileId: toFirestoreValue(params.activeProfileId),
        profilesJson: toFirestoreValue(profilesJson),
        masterConfigJson: toFirestoreValue(masterConfigJson),
        smtpJson: toFirestoreValue(smtpJson),
        downloaderCode: toFirestoreValue(downloaderCode),
        updatedAt: toFirestoreValue(Date.now()),
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Cloud Push failed (HTTP ${res.status})`);
  }

  if (params.firebaseUser) {
    const active = params.profiles.find((p) => p.id === params.activeProfileId);
    await pushToFirebase(
      params.firebaseUser,
      active?.watchlistIds || [],
      params.servers,
      params.iptv,
      params.addons,
      params.debrid
    ).catch(() => undefined);
  }

  localStorage.setItem(LAST_PUSHED_KEY, nowStr);
  return nowStr;
}

export async function pullCloudSyncVault(params: {
  syncId: string;
  currentServers: Record<ServerType, ServerConnection>;
  currentIptv: IptvConfig;
  currentAddons: StremioAddonConfig[];
  currentDebrid: Record<DebridServiceId, DebridConfig>;
  firebaseUser?: FirebaseUser | null;
}): Promise<{
  profiles?: FloxProfile[];
  activeProfileId?: string;
  servers: Record<ServerType, ServerConnection>;
  iptv: IptvConfig;
  addons: StremioAddonConfig[];
  debrid: Record<DebridServiceId, DebridConfig>;
  smtp?: SmtpConfig;
  pulledAt: string;
}> {
  const cleanId = params.syncId.trim().toUpperCase();
  if (!cleanId) throw new Error('Enter a Cloud Sync ID first.');

  const headers: Record<string, string> = {};
  if (params.firebaseUser?.idToken) {
    headers['Authorization'] = `Bearer ${params.firebaseUser.idToken}`;
  }

  const res = await fetch(`${FIRESTORE_BASE}/cloud_sync_vaults/${encodeURIComponent(cleanId)}`, {
    headers,
  });
  if (!res.ok) {
    throw new Error(`Cloud Pull failed (HTTP ${res.status})`);
  }

  const json = await res.json();
  const fields = json?.fields || {};
  const profilesRaw = fromFirestoreValue(fields.profilesJson);
  const masterRaw = fromFirestoreValue(fields.masterConfigJson);
  const smtpRaw = fromFirestoreValue(fields.smtpJson);
  const activeProfileId = fromFirestoreValue(fields.activeProfileId);
  const pulledDownloaderCode = fromFirestoreValue(fields.downloaderCode);

  if (typeof pulledDownloaderCode === 'string' && pulledDownloaderCode.trim()) {
    saveLocalDownloaderCode(pulledDownloaderCode);
  }

  let profiles: FloxProfile[] | undefined;
  if (typeof profilesRaw === 'string' && profilesRaw.trim().startsWith('[')) {
    profiles = JSON.parse(profilesRaw) as FloxProfile[];
  }

  let smtp: SmtpConfig | undefined;
  if (typeof smtpRaw === 'string' && smtpRaw.trim().startsWith('{')) {
    smtp = JSON.parse(smtpRaw) as SmtpConfig;
    saveLocalSmtp(smtp);
  }

  let servers = params.currentServers;
  let iptv = params.currentIptv;
  let addons = params.currentAddons;
  let debrid = params.currentDebrid;

  if (typeof masterRaw === 'string' && masterRaw.trim().startsWith('{')) {
    const imported = importMasterConfigJson(masterRaw, servers, iptv, addons, debrid);
    servers = imported.servers;
    iptv = imported.iptv;
    addons = imported.addons;
    debrid = imported.debrid;
    saveLocalServers(servers);
    saveLocalIptv(iptv);
    saveLocalStremioAddons(addons);
    saveLocalDebrid(debrid);
  }

  const nowStr = new Date().toLocaleTimeString();
  localStorage.setItem(LAST_PULLED_KEY, nowStr);

  return {
    profiles,
    activeProfileId: typeof activeProfileId === 'string' ? activeProfileId : undefined,
    servers,
    iptv,
    addons,
    debrid,
    smtp,
    pulledAt: nowStr,
  };
}

const DEFAULT_LATEST_APK_URL =
  'https://github.com/pksankeerth/fluxhub/releases/latest/download/fluxhub-release.apk';

export interface ReleaseCheckContext {
  nativeVersion?: string;
  nativeBuild?: number;
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^[^0-9]*/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^[^0-9]*/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function isSameMajorMinor(a: string, b: string): boolean {
  const pa = a.replace(/^[^0-9]*/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^[^0-9]*/, '').split('.').map((n) => parseInt(n, 10) || 0);
  return (pa[0] || 0) === (pb[0] || 0) && (pa[1] || 0) === (pb[1] || 0);
}

function isNewerVersionOrBuild(
  remoteVersion: string,
  remoteBuild: number | undefined,
  baselineVersion: string,
  baselineBuild: number | undefined
): boolean {
  const cmp = compareSemver(remoteVersion, baselineVersion);
  if (cmp > 0) return true;
  if (cmp < 0) return false;
  if (typeof remoteBuild === 'number' && typeof baselineBuild === 'number') {
    return remoteBuild > baselineBuild;
  }
  return false;
}

function readInstalledAndroidVersion(): { version?: string; build?: number } {
  if (typeof window === 'undefined') return {};
  try {
    const win = window as unknown as {
      FluxHubAndroid?: { getAppVersion?: () => string };
      FluxHubBridge?: { getAppVersion?: () => string };
    };
    const raw = (win.FluxHubAndroid || win.FluxHubBridge)?.getAppVersion?.();
    if (!raw || typeof raw !== 'string') return {};
    const verMatch = raw.match(/(\d+\.\d+\.\d+)/);
    const buildMatch = raw.match(/build\s*(\d+)/i);
    return {
      version: verMatch ? verMatch[1] : undefined,
      build: buildMatch ? parseInt(buildMatch[1], 10) : undefined,
    };
  } catch {
    return {};
  }
}

export async function checkReleaseNotification(
  localVersion: string,
  context?: ReleaseCheckContext
): Promise<ReleaseNotification | null> {
  const lastSeen = localStorage.getItem(LAST_SEEN_VERSION_KEY);
  const defaultHighlights = [
    '8-item streamlined TV & Desktop navigation rail + Switch Profile anchor',
    'Multi-user Profiles with 4-digit PIN lock & strict Kids/Restricted filtering',
    'Cloud Sync ID (Push & Pull) + SMTP release notification hooks',
    'Multi-platform release pipeline for Web, Mobile, Fire TV, Android TV & Google TV',
  ];

  const installedNative = readInstalledAndroidVersion();
  const nativeBaselineVersion = installedNative.version || context?.nativeVersion;
  const nativeBaselineBuild =
    typeof installedNative.build === 'number' ? installedNative.build : context?.nativeBuild;

  // Check hosted version.json (tracks Fire TV / native release version & build number)
  if (typeof window !== 'undefined' && window.location.hostname !== 'fluxhub.local') {
    try {
      const vjRes = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      });
      if (vjRes.ok) {
        const vj = (await vjRes.json()) as {
          version?: string;
          build?: number;
          apkUrl?: string;
        };
        const remoteVer = typeof vj.version === 'string' ? vj.version.trim() : '';
        const remoteBuild = typeof vj.build === 'number' ? vj.build : undefined;
        const apkUrl =
          typeof vj.apkUrl === 'string' && vj.apkUrl.startsWith('https://')
            ? vj.apkUrl
            : DEFAULT_LATEST_APK_URL;
        if (
          remoteVer &&
          nativeBaselineVersion &&
          isNewerVersionOrBuild(remoteVer, remoteBuild, nativeBaselineVersion, nativeBaselineBuild)
        ) {
          return {
            version: remoteVer,
            title: `Update Available · v${remoteVer}`,
            highlights: defaultHighlights,
            apkUrl,
            isUpdateAvailable: true,
          };
        }
      }
    } catch {
      // fallback to Firestore / GitHub
    }
  }

  // Check Firestore app_releases/fluxhub_web
  try {
    const fsRes = await fetch(`${FIRESTORE_BASE}/app_releases/fluxhub_web`, {
      signal: AbortSignal.timeout(4000),
    });
    if (fsRes.ok) {
      const data = await fsRes.json();
      const fields = data?.fields || {};
      const remoteVersion = String(fromFirestoreValue(fields.version) || '');
      const rawBuild = Number(fromFirestoreValue(fields.build));
      const remoteBuild = Number.isFinite(rawBuild) && rawBuild > 0 ? rawBuild : undefined;
      const remoteNotes = fromFirestoreValue(fields.highlights);
      const isNativeLine =
        Boolean(nativeBaselineVersion) &&
        (remoteBuild !== undefined ||
          isSameMajorMinor(remoteVersion, nativeBaselineVersion || ''));
      const isNewer = remoteVersion
        ? isNativeLine && nativeBaselineVersion
          ? isNewerVersionOrBuild(
              remoteVersion,
              remoteBuild,
              nativeBaselineVersion,
              nativeBaselineBuild
            )
          : compareSemver(remoteVersion, localVersion) > 0
        : false;
      if (isNewer) {
        return {
          version: remoteVersion,
          title: `Update Available · v${remoteVersion}`,
          highlights: Array.isArray(remoteNotes) ? remoteNotes.map(String) : defaultHighlights,
          apkUrl: DEFAULT_LATEST_APK_URL,
          isUpdateAvailable: true,
        };
      }
    }
  } catch {
    // fallback to GitHub
  }

  // Check latest GitHub release tag (web-v* compares with web version; v* compares with aligned native version)
  try {
    const ghRes = await fetch('https://api.github.com/repos/pksankeerth/fluxhub/releases/latest', {
      signal: AbortSignal.timeout(4000),
    });
    if (ghRes.ok) {
      const gh = await ghRes.json();
      const rawTag = String(gh.tag_name || '');
      const isWebTag = /^web-v/i.test(rawTag);
      const tag = rawTag.replace(/^(web-)?v/i, '');
      const isNewer = tag
        ? isWebTag || !nativeBaselineVersion
          ? compareSemver(tag, localVersion) > 0
          : compareSemver(tag, nativeBaselineVersion) > 0
        : false;
      if (isNewer) {
        return {
          version: tag,
          title: `New Release Available · v${tag}`,
          highlights: defaultHighlights,
          publishedAt: gh.published_at,
          apkUrl: DEFAULT_LATEST_APK_URL,
          isUpdateAvailable: true,
        };
      }
    }
  } catch {
    // ignore offline
  }

  // Freshly updated local version notification
  if (lastSeen !== localVersion) {
    return {
      version: localVersion,
      title: `Updated to OmiaHub v${localVersion}`,
      highlights: defaultHighlights,
      isUpdateAvailable: false,
    };
  }
  return null;
}

export function markReleaseSeen(version: string) {
  localStorage.setItem(LAST_SEEN_VERSION_KEY, version);
}
