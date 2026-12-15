import React, { useEffect, useState } from 'react';
import { Cloud, Eye, EyeOff, Folder, Radio, X } from 'lucide-react';
import { IptvConfig, IptvVodItem, MediaItem, ServerConnection, ServerType } from '../types';
import {
  authenticatePersonalServer,
  fetchIptvVodItems,
  fetchPersonalServerLibrary,
  testIptvConnection,
  testPersonalServerConnection,
} from '../services/streamResolver';
import { PosterShelf } from './PosterShelf';

export const BringYourOwnLibraryHero: React.FC<{
  servers: Record<ServerType, ServerConnection>;
  highlighted?: ServerType;
  onOpenModal: (type: ServerType) => void;
}> = ({ servers, highlighted, onOpenModal }) => {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-2xl font-extrabold text-white">Bring your own library</h2>
        <p className="text-xs text-slate-400">
          Connect your personal media server to stream Movies, Series, and Continue Watching.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Silo Card */}
        <button
          type="button"
          onClick={() => onOpenModal('silo')}
          className={`flex h-36 flex-col justify-between rounded-2xl border bg-gradient-to-br from-amber-500/35 via-amber-700/20 to-slate-900/90 p-5 text-left transition hover:scale-[1.03] focus:outline-none focus:ring-2 focus:ring-amber-400 ${
            highlighted === 'silo' ? 'border-amber-400' : 'border-white/15'
          }`}
        >
          <div className="flex w-full items-center justify-between">
            <svg viewBox="0 0 24 24" className="h-8 w-8">
              <polygon points="6,4 19,12 6,20 10,12" fill="#FBBF24" />
            </svg>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-slate-200">
              {servers.silo.connected ? 'Connected' : 'Optional'}
            </span>
          </div>
          <div>
            <p className="text-lg font-extrabold text-white">Silo</p>
            <p className="text-xs text-slate-300">Address and login</p>
          </div>
        </button>

        {/* Jellyfin Card */}
        <button
          type="button"
          onClick={() => onOpenModal('jellyfin')}
          className={`flex h-36 flex-col justify-between rounded-2xl border bg-gradient-to-br from-violet-500/35 via-indigo-700/20 to-slate-900/90 p-5 text-left transition hover:scale-[1.03] focus:outline-none focus:ring-2 focus:ring-violet-400 ${
            highlighted === 'jellyfin' ? 'border-violet-400' : 'border-white/15'
          }`}
        >
          <div className="flex w-full items-center justify-between">
            <svg viewBox="0 0 24 24" className="h-8 w-8">
              <polygon points="12,3 21,20 3,20" fill="#A78BFA" />
              <polygon points="12,9 16,17 8,17" fill="#1E1B4B" />
            </svg>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-slate-200">
              {servers.jellyfin.connected ? 'Connected' : 'Optional'}
            </span>
          </div>
          <div>
            <p className="text-lg font-extrabold text-white">Jellyfin</p>
            <p className="text-xs text-slate-300">Address, login or Quick Connect</p>
          </div>
        </button>

        {/* Emby Card */}
        <button
          type="button"
          onClick={() => onOpenModal('emby')}
          className={`flex h-36 flex-col justify-between rounded-2xl border bg-gradient-to-br from-emerald-500/35 via-teal-700/20 to-slate-900/90 p-5 text-left transition hover:scale-[1.03] focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
            highlighted === 'emby' ? 'border-emerald-400' : 'border-white/15'
          }`}
        >
          <div className="flex w-full items-center justify-between">
            <svg viewBox="0 0 24 24" className="h-8 w-8">
              <polygon points="12,2 22,12 12,22 2,12" fill="#34D399" />
              <polygon points="10,8 17,12 10,16" fill="#022C22" />
            </svg>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-slate-200">
              {servers.emby.connected ? 'Connected' : 'Optional'}
            </span>
          </div>
          <div>
            <p className="text-lg font-extrabold text-white">Emby</p>
            <p className="text-xs text-slate-300">Address and login</p>
          </div>
        </button>
      </div>
    </div>
  );
};

export const ServerLoginModal: React.FC<{
  serverType: ServerType;
  initial: ServerConnection;
  onSave: (conn: ServerConnection) => void;
  onClose: () => void;
}> = ({ serverType, initial, onSave, onClose }) => {
  const [serverUrl, setServerUrl] = useState(
    initial.serverUrl || (serverType === 'webdav' ? 'https://' : 'http://192.168.1.20:8096')
  );
  const [username, setUsername] = useState(initial.username || '');
  const [password, setPassword] = useState(initial.password || '');
  const [showPass, setShowPass] = useState(false);
  const [testing, setTesting] = useState(false);
  const [working, setWorking] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testedToken, setTestedToken] = useState<string | undefined>(initial.token);

  const label = serverType === 'webdav' ? 'WebDAV' : serverType.charAt(0).toUpperCase() + serverType.slice(1);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testPersonalServerConnection({
      ...initial,
      type: serverType,
      name: label,
      serverUrl,
      username,
      password,
    });
    setTesting(false);
    if (res.ok) {
      if (res.token) setTestedToken(res.token);
      const info = [res.serverName, res.version].filter(Boolean).join(' · ');
      setTestResult({ ok: true, text: `Connected: ${info || 'Server reachable'}` });
    } else {
      setTestResult({ ok: false, text: res.error || 'Connection failed' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorking(true);
    try {
      const updated = await authenticatePersonalServer({
        ...initial,
        type: serverType,
        name: label,
        serverUrl,
        username,
        password,
        token: testedToken,
      });
      onSave(updated);
      onClose();
    } catch (err) {
      setTestResult({ ok: false, text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0b1324] p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-white">{label} Server Configuration</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/10 p-1.5 text-slate-300 hover:bg-white/20"
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <label className="text-xs font-semibold text-slate-300">
            Web Server URL
            <input
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://192.168.1.20:8096 or https://..."
              className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
            />
          </label>

          <label className="text-xs font-semibold text-slate-300">
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username"
              className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
            />
          </label>

          <label className="text-xs font-semibold text-slate-300">
            Password
            <div className="relative mt-1">
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password or API key"
                className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 pr-10 text-sm text-white outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          {testResult && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                testResult.ok
                  ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                  : 'border border-rose-400/30 bg-rose-500/15 text-rose-300'
              }`}
            >
              {testResult.text}
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="rounded-full border border-cyan-400/60 bg-cyan-400/10 px-4 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-400/20 disabled:opacity-60"
            >
              {testing ? 'Testing...' : 'Test Connection'}
            </button>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-white/20"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={working}
                className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
              >
                {working ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

export const PersonalLibraryView: React.FC<{
  serverType: 'silo' | 'jellyfin' | 'emby';
  servers: Record<ServerType, ServerConnection>;
  catalog: MediaItem[];
  onSaveServer: (conn: ServerConnection) => void;
  onSelectMedia: (item: MediaItem) => void;
}> = ({ serverType, servers, catalog, onSaveServer, onSelectMedia }) => {
  const [modalTarget, setModalTarget] = useState<ServerType | null>(null);
  const [remoteItems, setRemoteItems] = useState<MediaItem[]>([]);
  const conn = servers[serverType];

  useEffect(() => {
    if (conn.connected && (serverType === 'jellyfin' || serverType === 'emby')) {
      fetchPersonalServerLibrary(conn).then((items) => setRemoteItems(items));
    }
  }, [conn, serverType]);

  const label = serverType.charAt(0).toUpperCase() + serverType.slice(1);
  const items = remoteItems.length > 0 ? remoteItems : catalog;

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
      {!conn.connected ? (
        <BringYourOwnLibraryHero
          servers={servers}
          highlighted={serverType}
          onOpenModal={(t) => setModalTarget(t)}
        />
      ) : (
        <>
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-extrabold text-white">{label} Library</h1>
              <p className="text-xs text-slate-400">{conn.serverUrl}</p>
            </div>
            <button
              type="button"
              onClick={() => setModalTarget(serverType)}
              className="rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/20"
            >
              Configure Server
            </button>
          </div>
          <PosterShelf title="Continue Watching" items={items.slice(0, 10)} onSelect={onSelectMedia} />
          <PosterShelf title={`${label} · Movies`} items={items.filter((i) => !i.isSeries)} onSelect={onSelectMedia} />
          <PosterShelf title={`${label} · Series`} items={items.filter((i) => i.isSeries)} onSelect={onSelectMedia} />
        </>
      )}

      {modalTarget && (
        <ServerLoginModal
          serverType={modalTarget}
          initial={servers[modalTarget]}
          onSave={onSaveServer}
          onClose={() => setModalTarget(null)}
        />
      )}
    </div>
  );
};

export const WebDavView: React.FC<{
  conn: ServerConnection;
  catalog: MediaItem[];
  onSaveServer: (conn: ServerConnection) => void;
  onSelectMedia: (item: MediaItem) => void;
}> = ({ conn, catalog, onSaveServer, onSelectMedia }) => {
  const [showModal, setShowModal] = useState(false);
  const [folder, setFolder] = useState<'Movies' | 'Series'>('Movies');

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Cloud className="h-7 w-7 text-cyan-400" />
          <div>
            <h1 className="text-2xl font-extrabold text-white">WebDAV Library</h1>
            <p className="text-xs text-slate-400">
              {conn.connected ? `Connected · ${conn.serverUrl}` : 'Connect your WebDAV media share'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="rounded-full bg-cyan-400 px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
        >
          {conn.connected ? 'Configure WebDAV' : 'Connect WebDAV'}
        </button>
      </div>

      <div className="flex gap-2">
        {(['Movies', 'Series'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFolder(f)}
            className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold ${
              folder === f ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-300 hover:bg-white/20'
            }`}
          >
            <Folder className="h-3.5 w-3.5" /> /{f}
          </button>
        ))}
      </div>

      <PosterShelf
        title={`WebDAV · /${folder}`}
        items={catalog.filter((i) => (folder === 'Movies' ? !i.isSeries : i.isSeries))}
        onSelect={onSelectMedia}
      />

      {showModal && (
        <ServerLoginModal
          serverType="webdav"
          initial={conn}
          onSave={onSaveServer}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
};

export const IptvVodView: React.FC<{
  iptvConfig: IptvConfig;
  catalog: MediaItem[];
  onSaveIptv: (cfg: IptvConfig) => void;
  onSelectMedia: (item: MediaItem) => void;
}> = ({ iptvConfig, catalog, onSaveIptv, onSelectMedia }) => {
  const [tab, setTab] = useState<'Movies' | 'Series'>('Movies');
  const [vodItems, setVodItems] = useState<IptvVodItem[]>([]);
  const [showImport, setShowImport] = useState(false);
  const [mode, setMode] = useState<'m3u' | 'xtream'>(iptvConfig.mode);
  const [m3uUrl, setM3uUrl] = useState(iptvConfig.m3uUrl);
  const [xtreamHost, setXtreamHost] = useState(iptvConfig.xtreamHost);
  const [xtreamUser, setXtreamUser] = useState(iptvConfig.xtreamUser);
  const [xtreamPass, setXtreamPass] = useState(iptvConfig.xtreamPass);

  useEffect(() => {
    fetchIptvVodItems(iptvConfig).then(setVodItems);
  }, [iptvConfig]);

  const mapped: MediaItem[] =
    vodItems.length > 0
      ? vodItems
          .filter((v) => (tab === 'Series' ? v.isSeries : !v.isSeries))
          .map((v) => ({
            id: v.id,
            title: v.title,
            year: 2025,
            isSeries: v.isSeries,
            genres: [v.category],
            rating: 7.5,
            votes: 100,
            runtimeMinutes: 95,
            synopsis: `IPTV VOD · ${v.category}`,
            posterUrl: v.posterUrl,
            sourceName: 'IPTV VOD',
            qualityBadge: '1080p',
            streamUrl: v.streamUrl,
          }))
      : catalog.filter((i) => (tab === 'Movies' ? !i.isSeries : i.isSeries));

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto px-5 pb-12 pt-5 no-scrollbar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Radio className="h-6 w-6 text-cyan-400" />
          <h1 className="text-2xl font-extrabold text-white">IPTV VOD</h1>
          <div className="ml-2 flex gap-2">
            {(['Movies', 'Series'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-full px-4 py-1 text-xs font-bold ${
                  tab === t ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-slate-300'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowImport(true)}
          className="rounded-full bg-cyan-400 px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
        >
          + Import M3U / Xtream
        </button>
      </div>

      <PosterShelf title={`IPTV VOD · ${tab} (${mapped.length})`} items={mapped} onSelect={onSelectMedia} />

      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveIptv({ mode, m3uUrl, xtreamHost, xtreamUser, xtreamPass });
              setShowImport(false);
            }}
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0b1324] p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">Import IPTV VOD</h3>
              <button type="button" onClick={() => setShowImport(false)} className="text-slate-400 hover:text-white">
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
              <input
                value={m3uUrl}
                onChange={(e) => setM3uUrl(e.target.value)}
                placeholder="https://.../playlist.m3u"
                className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
              />
            ) : (
              <div className="flex flex-col gap-2.5">
                <input
                  value={xtreamHost}
                  onChange={(e) => setXtreamHost(e.target.value)}
                  placeholder="http://server:port"
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
                <input
                  value={xtreamUser}
                  onChange={(e) => setXtreamUser(e.target.value)}
                  placeholder="Username"
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
                <input
                  type="password"
                  value={xtreamPass}
                  onChange={(e) => setXtreamPass(e.target.value)}
                  placeholder="Password"
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950"
              >
                Save & Sync
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
