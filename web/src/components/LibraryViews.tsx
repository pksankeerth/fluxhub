import React, { useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { ServerConnection, ServerType } from '../types';
import { authenticatePersonalServer, testPersonalServerConnection } from '../services/streamResolver';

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
  const [testedUserId, setTestedUserId] = useState<string | undefined>(initial.userId);
  const [testedServerInfo, setTestedServerInfo] = useState<string | undefined>(initial.serverInfo);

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
      if (res.userId) setTestedUserId(res.userId);
      const info = [res.serverName, res.version].filter(Boolean).join(' · ');
      if (info) setTestedServerInfo(info);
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
        userId: testedUserId,
        serverInfo: testedServerInfo,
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
            Server URL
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
